/**
 * The **attic wiring** — the end of the 0.5.3 upgrade, run by the `pipelines`
 * startup task once `bootstrapPipelines` has seeded the specs, presets and
 * templates the wiring writes against (plan §4.1 part C).
 *
 * By the time this runs, `migrateLegacyToPipelines` has brought every 0.5.3
 * config's prompt text across from the attic, idempotent by its marker. What
 * is left here:
 *
 *   · a chat's reply strategy, when it was not the default, becomes its
 *     session's turn order option (D8): `userSplit` → the option that runs the
 *     user-split strategy, where its genre offers one; `manual` is Auto-advance
 *     off on its session's genre fields (the default option runs) and says so in
 *     a note;
 *     `ordered` and none are the default option and write nothing;
 *   · a chat's own sampling config becomes its session's sampling pick, the
 *     config's live id read through the restore's id map: in the session's
 *     registration values, on the `sampling` slot of each text-writing step
 *     its pipelines run on the Reply loadout;
 *   · a chat that ignored retrieval (`metadata.ragIgnored`, which switched
 *     0.5.3's RAG off for that chat) gets search-by-meaning **off** in its
 *     registration values, on every pipeline it runs that has the switch; the
 *     flag stays, since the session page's notice still reads it;
 *   · a chat's own prompt config ("AI Override"), which 0.5.3 stored and never
 *     read, is said in a note — it is a configuration of its own already, and
 *     selecting it would change what that chat sends (owner ruling M5);
 *   · the proof that the wiring finished: every prompt-bearing config a person
 *     wrote in 0.5.3 has its migrated row, or a note saying why it has none
 *     (context configs are not carried — `etl/configs.ts` notes them);
 *   · dropping the attic, which is what marks the upgrade done.
 *
 * Anything thrown here leaves the attic in place, and the next start runs the
 * wiring again; every step of it is idempotent.
 */
import { CORE_EVENTS, eventIdOf, registrationKeyOf } from "@serene-pub/sdk"
import { eq, inArray, isNotNull, isNull } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { atticExists, atticRestoredAt, dropAttic } from "./index"
import * as attic from "./tables"
import { UpgradeNotes, countUpgradeNotes, writeUpgradeNotes } from "./notes"

/** 0.5.3's group reply strategies that are not round robin. */
export const STRATEGY_REBINDS: Record<string, string> = {
	manual: "core:task/turn-manual@1",
	userSplit: "core:task/turn-user-split@1"
}

/** The 0.5.3 config tables `migrateLegacy` brings across, by name. */
const TABLES = {
	prompt_configs: attic.promptConfigs,
	narrator_prompt_configs: attic.narratorPromptConfigs,
	world_summarize_configs: attic.worldSummarizeConfigs,
	character_summarize_configs: attic.characterSummarizeConfigs,
	scene_summarize_configs: attic.sceneSummarizeConfigs,
	graph_build_configs: attic.graphBuildConfigs
} as const

export interface AtticWiringReport {
	rebinds: number
	/** Sessions given their chat's sampling config as their sampling pick. */
	sampling: number
	/** Sessions whose search by meaning was switched off (`ragIgnored`). */
	searchOff: number
	notes: number
}

export async function finishAtticUpgrade(
	db: Db
): Promise<AtticWiringReport | null> {
	if (!(await atticExists(db))) return null
	if (!(await atticRestoredAt(db)))
		throw new Error(
			"0.5.3 upgrade: the attic has not been restored yet, so its configurations cannot be wired; the `attic` startup task runs first."
		)

	const notes = new UpgradeNotes()
	const rebinds = await rebindStrategies(db, notes)
	await adoptStoryMinimalPreset(db)
	// Before the two session values below: they write the same session
	// registration rows, and the carry's inserts skip a row that exists.
	await carryIntoRegistrations(db)
	const sampling = await carryChatSampling(db, notes)
	const searchOff = await switchOffIgnoredRetrieval(db, notes)
	await noteChatPromptOverrides(db, notes)
	await assertWiring(db, notes)
	const written = await writeUpgradeNotes(db, notes.list)
	// The summary and the notification come last, so they count every note
	// the upgrade wrote — the restore's and these — this one included.
	const total = (await countUpgradeNotes(db)) + 1
	await writeUpgradeNotes(db, [
		{
			topic: "summary",
			objectLabel: "0.5.3 → 0.6",
			summary: `Your 0.5.3 data was upgraded to 0.6 with ${total} note(s), this one included; the pre-upgrade backup is in the data folder's backups.`
		}
	])
	await dropAttic(db)
	await announce(db, total)
	return { rebinds, sampling, searchOff, notes: written + 1 }
}

/**
 * 🚧 The selections the wiring above wrote, carried into registrations
 * (PLAN-layering D7): the 0108 data upgrade ran with the migrations, before
 * this attic wiring existed, so a 0.5.3 database's per-session picks — the
 * admin's reply prompt, 0.5.3's shipped one on everyone else's — would
 * otherwise sit in `pipeline_config_selections`, which a run never reads
 * (a run reads registrations). The same conversion, run again: it is
 * idempotent (every insert `ON CONFLICT DO NOTHING`), in one transaction.
 */
async function carryIntoRegistrations(db: Db): Promise<void> {
	const { layeringUpgrade } = await import(
		"$lib/server/db/dataUpgrades/0108_layering_registrations"
	)
	const { followUpsUpgrade } = await import(
		"$lib/server/db/dataUpgrades/0110_layering_follow_ups"
	)
	await db.transaction(async (tx) => {
		await layeringUpgrade(tx as never, { shippedHashes: new Set() })
		// 🚧 R50 (lane F1): the pub's selections the attic wrote → instance values.
		await followUpsUpgrade(tx as never, { shippedHashes: new Set() })
	})
	const { invalidateRegistrations } = await import(
		"$lib/server/pipelines/registrations/resolve"
	)
	invalidateRegistrations()
}

/** One notification to every admin, after the commit. */
/**
 * Restored 0.5.3 chats are Story sessions with no preset; once the pipelines
 * bootstrap has seeded Story's presets, they adopt **Minimal** (ruled
 * 2026-10-19: one call per turn, nothing moves unless you move it — what a
 * 0.5.3 chat was). A session that already names a preset is left alone.
 */
async function adoptStoryMinimalPreset(db: Db): Promise<number> {
	const { and, eq, isNull, like, sql } = await import("drizzle-orm")
	const [minimal] = await db
		.select({ id: schema.sessionPresets.id })
		.from(schema.sessionPresets)
		.where(like(schema.sessionPresets.seedKey, "%story-minimal"))
		.limit(1)
	if (!minimal) return 0
	const rows = await db
		.update(schema.sessions)
		.set({ presetId: minimal.id })
		.where(and(eq(schema.sessions.genreId, "core:genre/story"), isNull(schema.sessions.presetId), sql`${schema.sessions.id} IN (SELECT id FROM ${sql.raw("attic_0_5_3")}.chats)`))
		.returning({ id: schema.sessions.id })
	return rows.length
}

async function announce(db: Db, notes: number): Promise<void> {
	try {
		const { eq } = await import("drizzle-orm")
		const admins = await db
			.select({ id: schema.users.id })
			.from(schema.users)
			.where(eq(schema.users.isAdmin, true))
		const { raiseNotification } = await import("$lib/server/notifications/store")
		const { DATA_UPGRADE_DONE, regardingFor } = await import(
			"$lib/shared/notifications/kinds"
		)
		await raiseNotification(
			{
				userIds: admins.map((a) => a.id),
				kind: DATA_UPGRADE_DONE.id,
				regarding: regardingFor.dataUpgrade(),
				href: "/admin/history?type=data-upgrade",
				vars: { notes }
			},
			db
		)
	} catch (err) {
		console.warn("[attic] the upgrade finished but its notification could not be raised:", err)
	}
}


async function rebindStrategies(db: Db, notes: UpgradeNotes): Promise<number> {
	const chats = await db
		.select({
			id: attic.chats.id,
			name: attic.chats.name,
			userId: attic.chats.userId,
			strategy: attic.chats.groupReplyStrategy
		})
		.from(attic.chats)
		.where(inArray(attic.chats.groupReplyStrategy, Object.keys(STRATEGY_REBINDS)))
	if (!chats.length) return 0

	const [{ setTurnOrderOption }, { turnOrderOfOldShape }, { TURN_ORDER_BY_GENRE }] = await Promise.all([
		import("$lib/server/sessions/settings"),
		import("$lib/server/sessions/turnControlsMapping"),
		import("@serene-pub/core-catalog")
	])
	const askedKey = eventIdOf(CORE_EVENTS.turnOrderAsked)
	let written = 0
	for (const c of chats) {
		const [session] = await db
			.select({ genreId: schema.sessions.genreId, userId: schema.sessions.userId })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, c.id))
			.limit(1)
		if (!session) continue
		const turnOrder = TURN_ORDER_BY_GENRE.find((t) => t.genre.id === session.genreId)
		// The session's turn order option is the one running the strategy 0.5.3 named;
		// Manual writes Auto-advance off instead (the default option runs), and a
		// genre with no such option writes nothing.
		const mapped = turnOrder
			? turnOrderOfOldShape(
					{ rebind: STRATEGY_REBINDS[c.strategy!] },
					turnOrder.options.map((o) => ({
						key: registrationKeyOf({ family: "event", event: askedKey }, o.spec),
						strategy: o.strategy
					}))
				)
			: null
		if (mapped?.manual) {
			const { writeGenreFields } = await import("$lib/server/sessions/settingsWrite")
			await db.transaction(async (tx) => {
				await writeGenreFields(tx as unknown as Db, c.id, (cur) => ({ ...cur, autoAdvance: false }))
			})
			notes.add({
				topic: "wiring",
				objectLabel: c.name ?? `chat ${c.id}`,
				summary: `The chat "${c.name ?? c.id}" took turns "manual" in 0.5.3; its session has Auto-advance off, so nothing replies until you press Continue or pick who speaks.`
			})
			written++
			continue
		}
		const result = !turnOrder
			? { error: "its genre has no turn order to set" }
			: mapped?.option
				? await setTurnOrderOption(db, c.id, mapped.option)
				: { error: "its genre has no such turn order option" }
		if (result.error)
			notes.add({
				topic: "wiring",
				objectLabel: c.name ?? `chat ${c.id}`,
				summary: `The chat "${c.name ?? c.id}" took turns "${c.strategy}" in 0.5.3, but its session could not be set to the same (${result.error}); it takes turns in order until changed in its settings.`
			})
		else written++
	}
	return written
}

/**
 * Leave this key alone? Yes when the run already reads a value of the
 * session's own layer for `key` at this address (`sessionLayerAt`, the one
 * "would the run use it" rule), or when writing `value` there would change
 * another address of that layer (`addsOnlyAt`).
 */
async function sessionLayerHolds(
	db: Db,
	sessionId: number,
	spec: { specId: number; slug: string },
	key: string,
	at: { nodeKey: string; slot: string; path: string },
	value: unknown
): Promise<boolean> {
	const [{ referenceSlotsOf, sessionLayerAt, addsOnlyAt }, { declarationsAndVariableKeys }, { valuesWith }] =
		await Promise.all([
			import("$lib/server/pipelines/registrations/values"),
			import("$lib/server/pipelines/config/panel/declarations"),
			import("$lib/server/sessions/settingsForm")
		])
	const [{ activeVersionId }] = await db
		.select({ activeVersionId: schema.pipelineSpecs.activeVersionId })
		.from(schema.pipelineSpecs)
		.where(eq(schema.pipelineSpecs.id, spec.specId))
		.limit(1)
	const { decls, variableKeys } = activeVersionId
		? await declarationsAndVariableKeys(db, activeVersionId)
		: { decls: [], variableKeys: [] }
	const kinds = referenceSlotsOf(decls, variableKeys)
	const { values, reading } = await sessionLayerAt(db, {
		specId: spec.specId,
		specSlug: spec.slug,
		sessionId,
		key,
		decls,
		kinds,
		at
	})
	if (reading) return true
	return !addsOnlyAt(values, valuesWith(values, at, value), decls, at, value)
}

/**
 * Write `value` at an address of the session's registration values, on every
 * key of the registrations in force that run the pipeline, wherever that key's
 * own session layer holds nothing there. A pipeline the session does not run
 * has no layer to hold it: nothing is written. `wrote`: a key took the value
 * now; `held`: the session has a layer for it (the value is there).
 */
async function setSessionValue(
	db: Db,
	sessionId: number,
	spec: { specId: number; slug: string },
	at: { nodeKey: string; slot: string; path: string },
	value: unknown
): Promise<{ wrote: boolean; held: boolean }> {
	const [{ sessionRegistrationKeys }, { patchSessionRow, valuesWith }] =
		await Promise.all([
			import("$lib/server/pipelines/registrations/values"),
			import("$lib/server/sessions/settingsForm")
		])
	let wrote = false
	const keys = await sessionRegistrationKeys(db, sessionId, spec.slug)
	for (const key of keys) {
		if (await sessionLayerHolds(db, sessionId, spec, key, at, value)) continue
		await patchSessionRow(
			db,
			sessionId,
			key,
			(row) => ({ values: valuesWith(row.values, at, value) as never }),
			"upgrade"
		)
		wrote = true
	}
	return { wrote, held: keys.length > 0 }
}

/**
 * A chat's sampling config, as its session's sampling pick: the id at each
 * text reply step's `sampling` address (`textSamplingSlots`) in the session's
 * registration values — the one session layer the Pipelines card shows and the
 * run reads, one write per key of the registrations that run that pipeline. A
 * value already at that address stays; a pipeline the session does not run
 * gets nothing.
 */
async function carryChatSampling(
	db: Db,
	notes: UpgradeNotes
): Promise<number> {
	const chats = await db
		.select({
			id: attic.chats.id,
			name: attic.chats.name,
			samplingConfigId: attic.chats.samplingConfigId
		})
		.from(attic.chats)
		.where(isNotNull(attic.chats.samplingConfigId))
	if (!chats.length) return 0

	// The live id: the restore's id map where the config moved, else its own.
	const moved = new Map(
		(
			await db
				.select({ oldId: attic.idmap.oldId, newId: attic.idmap.newId })
				.from(attic.idmap)
				.where(eq(attic.idmap.tableName, "sampling_configs"))
		).map((r) => [r.oldId, r.newId])
	)
	const live = new Set(
		(
			await db
				.select({ id: schema.samplingConfigs.id })
				.from(schema.samplingConfigs)
		).map((r) => r.id)
	)
	const slots = await textSamplingSlots(db)

	let sessions = 0
	for (const c of chats) {
		const label = c.name ?? `chat ${c.id}`
		const samplingId = moved.get(c.samplingConfigId!) ?? c.samplingConfigId!
		const [session] = await db
			.select({ id: schema.sessions.id })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, c.id))
			.limit(1)
		if (!session) continue
		if (!live.has(samplingId) || !slots.length) {
			notes.add({
				topic: "wiring",
				objectLabel: label,
				summary: `The chat "${label}" had its own sampling config in 0.5.3, and its session could not be given it; its replies use the default sampling until one is chosen in its Pipelines settings.`
			})
			continue
		}
		let wrote = false
		let held = false
		for (const s of slots) {
			const r = await setSessionValue(
				db,
				session.id,
				s,
				{ nodeKey: s.nodeKey, slot: s.slot, path: "" },
				samplingId
			)
			wrote ||= r.wrote
			held ||= r.held
		}
		if (wrote) sessions++
		if (!held)
			notes.add({
				topic: "wiring",
				objectLabel: label,
				summary: `The chat "${label}" had its own sampling config in 0.5.3, and its session could not be given it; its replies use the default sampling until one is chosen in its Pipelines settings.`
			})
	}
	return sessions
}

/**
 * Every pipeline's reply-step `sampling` slot whose step writes text: the
 * steps it runs on the **Reply** loadout (`replyLoadoutSteps`, read off the
 * active version's document — Story's `reply.prose.generate` and
 * `reply.changes.generate`, Guide's `generate`), each whose connection slot
 * requires `text->text`, or names no transform and a text shape or none —
 * the same reading `world.ts` gives the oracle's capability.
 */
async function textSamplingSlots(
	db: Db
): Promise<Array<{ specId: number; slug: string; nodeKey: string; slot: string }>> {
	const [
		{ declarations },
		{ loadDocument },
		{ replyLoadoutSteps },
		{ TEXT_CAPABILITY },
		{ capabilityForSamplingShape },
		{ isTransformId }
	] = await Promise.all([
		import("$lib/server/pipelines/config/panel"),
		import("$lib/server/pipelines/boot/store"),
		import("$lib/server/pipelines/runtime/specShape"),
		import("$lib/server/connections/capabilityTarget"),
		import("$lib/shared/capabilities/samplingShape"),
		import("@serene-pub/sdk")
	])
	const specs = await db.select().from(schema.pipelineSpecs)
	const out: Array<{ specId: number; slug: string; nodeKey: string; slot: string }> = []
	for (const spec of specs) {
		if (spec.activeVersionId == null) continue
		const steps = replyLoadoutSteps(await loadDocument(db, spec.activeVersionId))
		if (!steps.length) continue
		const all = await declarations(db, spec.activeVersionId)
		for (const nodeKey of steps) {
			const decls = all.filter((d) => d.nodeKey === nodeKey)
			const sampling = decls.find(
				(d) => d.control === "sampling-ref" && d.slot === "sampling" && !d.path
			)
			if (!sampling) continue
			const connection = decls.find((d) => d.control === "connection-ref")
			const capability =
				connection?.requires?.find(isTransformId) ??
				capabilityForSamplingShape(connection?.shape)
			if (capability !== TEXT_CAPABILITY) continue
			out.push({ specId: spec.id, slug: spec.slug, nodeKey, slot: sampling.slot })
		}
	}
	return out
}

/** The value of `searchByMeaning` that never searches. */
export const SEARCH_BY_MEANING_OFF = "off"

/**
 * A chat that ignored retrieval: search-by-meaning **off** at each pipeline
 * step's `params.searchByMeaning` in the session's registration values, on
 * every key of the registrations that run that pipeline. A value already
 * there stays; a pipeline the session does not run gets nothing.
 */
async function switchOffIgnoredRetrieval(
	db: Db,
	notes: UpgradeNotes
): Promise<number> {
	const chats = (
		await db
			.select({
				id: attic.chats.id,
				name: attic.chats.name,
				metadata: attic.chats.metadata
			})
			.from(attic.chats)
	).filter((c) => (c.metadata as { ragIgnored?: unknown } | null)?.ragIgnored === true)
	if (!chats.length) return 0

	const { declarations } = await import("$lib/server/pipelines/config/panel")
	const specs = await db.select().from(schema.pipelineSpecs)
	const switches: Array<{ specId: number; slug: string; nodeKey: string; path: string }> = []
	for (const spec of specs) {
		if (spec.activeVersionId == null) continue
		for (const d of await declarations(db, spec.activeVersionId))
			if (d.slot === "params" && d.path === "searchByMeaning")
				switches.push({ specId: spec.id, slug: spec.slug, nodeKey: d.nodeKey, path: d.path })
	}

	let sessions = 0
	for (const c of chats) {
		const [session] = await db
			.select({ id: schema.sessions.id })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, c.id))
			.limit(1)
		if (!session) continue
		let wrote = false
		let held = false
		for (const s of switches) {
			const r = await setSessionValue(
				db,
				session.id,
				s,
				{ nodeKey: s.nodeKey, slot: "params", path: s.path },
				SEARCH_BY_MEANING_OFF
			)
			wrote ||= r.wrote
			held ||= r.held
		}
		if (wrote) sessions++
		// Said only when the session runs a pipeline with the switch.
		if (held)
			notes.add({
				topic: "search-by-meaning",
				objectLabel: c.name ?? `chat ${c.id}`,
				summary: `The chat "${c.name ?? c.id}" ignored retrieval in 0.5.3, so its session has search by meaning switched off; turn it back on in the session's pipeline settings.`
			})
	}
	return sessions
}

async function noteChatPromptOverrides(db: Db, notes: UpgradeNotes): Promise<void> {
	const chats = await db
		.select({
			id: attic.chats.id,
			name: attic.chats.name,
			promptConfigId: attic.chats.promptConfigId
		})
		.from(attic.chats)
		.where(isNotNull(attic.chats.promptConfigId))
	if (!chats.length) return
	const configs = new Map(
		(
			await db
				.select({
					id: attic.promptConfigs.id,
					name: attic.promptConfigs.name,
					seedKey: attic.promptConfigs.seedKey
				})
				.from(attic.promptConfigs)
		).map((c) => [c.id, c])
	)
	for (const c of chats) {
		const label = c.name ?? `chat ${c.id}`
		const config = configs.get(c.promptConfigId!)
		const name = config?.name ?? `prompt config ${c.promptConfigId}`
		const where = config?.seedKey
			? `"${name}" is one of the prompts 0.6 ships`
			: `"${name}" is kept as a configuration`
		notes.add({
			topic: "prompt-override",
			objectLabel: label,
			summary: `The chat "${label}" named "${name}" as its own prompt config ("AI Override"), which 0.5.3 stored but never used — its replies were written with its owner's active prompt config, and still are. ${where}; the session is not switched to it.`
		})
	}
}

/**
 * Every prompt-bearing config a person wrote in 0.5.3 arrived: a prompt,
 * narrator, summarize or graph-build config has a `migrated:<spec>:<id>`
 * configuration for each pipeline it feeds. A pipeline this build does not
 * publish is the one reason a config may have none, and that is said in a
 * note. Anything else refuses, so the attic stays and the wiring runs again.
 */
async function assertWiring(db: Db, notes: UpgradeNotes): Promise<void> {
	const { SOURCES_BY_TABLE } = await import(
		"$lib/server/pipelines/migrate/migrateLegacy"
	)
	const missing: string[] = []
	for (const [table, specs] of Object.entries(SOURCES_BY_TABLE)) {
		const source = TABLES[table as keyof typeof TABLES]
		if (!source) continue
		const rows = await db
			.select({ id: source.id, name: source.name })
			.from(source)
			.where(isNull(source.seedKey))
		for (const specSlug of specs) {
			const [spec] = await db
				.select()
				.from(schema.pipelineSpecs)
				.where(eq(schema.pipelineSpecs.slug, specSlug))
				.limit(1)
			if (!spec?.activeVersionId) {
				for (const r of rows)
					notes.add({
						topic: "wiring",
						objectLabel: r.name,
						summary: `"${r.name}" (${table}) was not brought into the ${specSlug} pipeline: this build does not publish it. The text is in the pre-upgrade backup.`
					})
				continue
			}
			for (const r of rows) {
				const [config] = await db
					.select({ id: schema.pipelineConfigs.id })
					.from(schema.pipelineConfigs)
					.where(eq(schema.pipelineConfigs.seedKey, `migrated:${specSlug}:${r.id}`))
					.limit(1)
				if (!config) missing.push(`${table} ${r.id} → ${specSlug}`)
			}
		}
	}

	if (missing.length)
		throw new Error(
			`0.5.3 upgrade: these configurations were not brought across, so the upgrade will be finished at the next start:\n · ${missing.join("\n · ")}`
		)
}
