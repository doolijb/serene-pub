/**
 * ⏳ **The turn controls stored-data pass** — the one-time mapping of every
 * stored turn-control value still in an old shape into the new shapes.
 *
 * **Purpose.** A session, an administrator's preset and an administrator's
 * genre defaults stored a turn order as a rebind of the genre's strategy node,
 * a `turnMode` genre field, preset swaps and per-event value rows, and
 * Auto-advance as `off` · `next` · `round`. This writes what each came to
 * under the turn order option (`sessions.turn_order_option`, a preset's
 * default option), the Auto-advance switch and its extent, and the option's own
 * value rows, then deletes the old rows.
 *
 * **Why it exists.** 0.6 is in users' hands: no existing session may behave
 * differently. The target is the bridge's reading (`turnControlsMapping.ts`)
 * taken before any write: per session the turn order it runs and its
 * Auto-advance reading; the pass writes whatever stored values reproduce that
 * reading under the same reader, never a field-by-field mapping. A session
 * whose reading the new shapes cannot reproduce is left exactly as it is, and
 * named. Two rulings change a reading, each with an upgrade note in the same
 * transaction. TCP1: a session on Manual below an Auto-advance `true` that its
 * preset or genre locks takes the lock (it auto-advances), and its turn order
 * goes to the column. TCP3: the genre's extent wins: a session's or an
 * administrator's preset's own `round` where the genre pins `next` becomes the
 * switch it means (on), stores no extent, and runs to the next turn; a preset
 * converts with the sessions under it.
 *
 * **Owns.** The rewrite of the rows named above, the Story upgrade note for a
 * session that played an administrator's Scripted turn order, the upgrade note
 * for a Manual session whose preset or genre locks Auto-advance on, and the
 * notes for a session or preset whose own extent the genre does not offer.
 *
 * **Does NOT own.** The bridge's readers (`turnControlsMapping.ts`), the boot
 * wiring, plugin presets (`owner_plugin_id` set: never read or written here,
 * nor their registration rows), a rebind naming a task this pass does not know
 * (a plugin's: never deleted), a registration row that registers a pipeline at
 * an old key, and `dropped` rows at old keys (the new shape cannot say them).
 *
 * **Idempotent without a ledger.** A pass finds rows by their old shape and
 * removes it: a second run reads, writes nothing.
 *
 * **Cost.** Nothing old: four reads, no write. One Chat session with its own
 * `round` under a genre that pins `next`, a value row and a rebind: 17
 * statements on the boot that converts it, then four reads and no write on
 * each later boot.
 *
 * Two readings are equal when `option`, `drops` and `on` are equal, and `runs`
 * is equal when `on` is true: while Auto-advance is off nothing fires, and the
 * form replaces an old extent on the first switch-on, so the extent while off
 * is not behaviour.
 *
 * Every read happens before the first write. `db` is a parameter.
 */
import { and, asc, eq, inArray, like, notLike, or, sql } from "drizzle-orm"
import { CORE_EVENTS, eventIdOf, registrationKeyOf } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import { writeUpgradeNotes, type UpgradeNote } from "$lib/server/attic/notes"
import { writeGenreFields } from "$lib/server/sessions/settingsWrite"
import {
	autoAdvanceInNewShape,
	autoAdvanceOf,
	OLD_STRATEGY_NODES,
	OLD_TURN_MODE_FIELD,
	oldTurnOrderValues,
	turnOrderOfOldShape,
	type AutoAdvanceRuns,
	type TurnOrderChoices
} from "$lib/server/sessions/turnControlsMapping"
import {
	baseKeyOf,
	genreChangeKey,
	registers,
	rowOfChange,
	type RegistrationInsert,
	type RegistrationRow
} from "$lib/server/pipelines/registrations/rows"
import { STANDARD_GENRE_ID } from "$lib/shared/sessions/standardGenre"
import { storedSwapsOf } from "$lib/shared/swaps"

export interface TurnControlsPassReport {
	/** Sessions whose stored values were rewritten. */
	sessions: number
	/** Administrators' presets rewritten (settings, swaps, or their registration rows). */
	presets: number
	/** Genres whose administrator's genre-scope rows were rewritten. */
	genres: number
	/** Old turn-order rebind rows deleted. */
	rebindsDeleted: number
	/** Old per-event turn-order value rows deleted (after their values were carried). */
	valueRowsDeleted: number
	/** Upgrade notes written: TN3's (a Scripted session), TCP1's (a Manual session under a locked Auto-advance) and TCP3's (a session or preset whose extent the genre does not offer). */
	notes: number
	left: {
		/**
		 * Sessions listed because something stays in the old shape. A session whose reading the new shapes cannot reproduce
		 * is left exactly as it was; a session whose only unconvertible part is its own Auto-advance string (one no extent rule reads) keeps that string
		 * and is converted in all else (column, rebinds, value rows). Their ids.
		 */
		sessions: number[]
		/** Administrators' presets whose settings or swaps were left in the old shape. Their ids. */
		presets: number[]
		/** Rebind rows naming a task this pass does not know (a plugin's): never touched. */
		pluginRebinds: number
		/** Rows at an old per-event key that register a pipeline (a trigger): never touched. */
		registeringRows: number
	}
	/** `dropped` rows at old turn-order keys, left alone (the new shape cannot say them). */
	oldDropped: number
}

/** The upgrade note's sentence for a Story session that played an administrator's Scripted turn order (★, one line to change). */
export const SCRIPTED_SESSION_NOTE: (sessionName: string) => string = (name) =>
	`The session "${name}" took turns by an administrator's script on the Scripted turn order; Scripted is not a turn order option, so the session takes turns in order (Round robin) and the script does not run.`

/** The upgrade note's sentence for a session on Manual turns whose preset or genre locks Auto-advance on (TCP1, ★, one line to change). */
export const MANUAL_UNDER_LOCK_NOTE: (sessionName: string, lockedBy: "preset" | "genre") => string = (name, lockedBy) =>
	`The session "${name}" was on Manual turns under ${lockedBy === "genre" ? "a genre" : "a preset"} that locks Auto-advance on; the lock applies, so the session auto-advances.`

/** The upgrade note's sentence for a session whose own Auto-advance extent its genre does not offer (★, one line to change). */
export const SESSION_EXTENT_PINNED_NOTE: (sessionName: string, genreName: string) => string = (name, genre) =>
	`The session "${name}" ran Auto-advance for the whole round, which ${genre} does not offer; it runs to the next turn.`

/** The upgrade note's sentence for a preset whose own Auto-advance extent its genre does not offer (★, one line to change). */
export const PRESET_EXTENT_PINNED_NOTE: (presetName: string, genreName: string) => string = (name, genre) =>
	`The session preset "${name}" ran Auto-advance for the whole round, which ${genre} does not offer; its sessions run to the next turn.`

/** The app's label for a session with no name. */
const UNNAMED_SESSION = "Untitled session"

/** The logbook event this pass's notes carry: the version the data came from, as `upgrade:0.5.3` names its source (this is pr-8's data, not the version that ran the pass). */
export const TURN_CONTROLS_NOTE_EVENT = "upgrade:0.6.0-pr-8"

/** The speaker rebind's old homes — core's two respond specs (§7), node `speaker`. */
const SPEAKER_REBIND_SPECS = ["core:spec/story-respond", "core:spec/guide-respond"]

/** The two shared turn-order specs A6 shipped and the modder pass retired (R27), node `strategy`. */
const RETIRED_TURN_ORDER_SPECS = ["core:spec/turn-order", "core:spec/turn-order-narrator"]

/** The strategy tasks an old rebind could name; any other task is a plugin's. */
const KNOWN_TASKS: readonly string[] = [
	"core:task/turn-round-robin",
	"core:task/turn-user-split",
	"core:task/turn-random",
	"core:task/turn-narrator",
	"core:task/turn-manual",
	"core:task/turn-none",
	"core:task/turn-scripted"
]

const ORACLE = "core:oracle/turn-advise"
const SCRIPTED = "core:task/turn-scripted"
/** The origin of the session and preset rows this pass writes: a boot pass is not a person (`ADMIN_PRESET_ORIGINS` includes it, so the preset editor owns them). */
const UPGRADE_ORIGIN = "upgrade"
const ASK = eventIdOf(CORE_EVENTS.turnOrderAsked)

const bare = (id: string): string => id.replace(/(@\d+)+$/, "")
const isRecord = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === "object" && !Array.isArray(v)
/** A preset entry's value: a plain value, or the `value` of its `{ value, lock?, askAtStart? }` wrapper. */
const valueOf = (v: unknown): unknown => (isRecord(v) && "value" in v ? v.value : v)
const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

const askKeyOf = (spec: string): string => registrationKeyOf({ family: "event", event: ASK }, spec)
/** A handle's old-key suffix, as `oldTurnOrderValues` computes it. */
const suffixOf = (spec: string): string =>
	registrationKeyOf({ family: "event", event: "core:event/x@1" }, spec).replace(/^[^→]*/, "")

/** An old per-event key of this handle: its suffix, not the ask's key, no action identity. */
const isOldKey = (handle: Pick<TurnOrderChoices, "spec">, key: string): boolean => {
	const base = baseKeyOf(key)
	return base.endsWith(suffixOf(handle.spec)) && base !== askKeyOf(handle.spec) && !base.includes("#")
}

/** A row that registers, or could: never deleted. */
const isRegistering = (r: RegistrationRow): boolean => !!r.triggerFamily || !!r.specSlug

/** The turn-order swap entries of a preset's `defaults.swaps` for this handle. */
const isTurnOrderSwap = (handle: TurnOrderChoices | null, entry: unknown): boolean => {
	const s = storedSwapsOf([entry])[0]
	return !!handle && !!s && s.spec === handle.spec && (OLD_STRATEGY_NODES as readonly string[]).includes(s.node)
}

interface Candidate {
	key: string
	strategy: string
	isDefault: boolean
}

/** Per genre: what the reading needs from its declaration and its genre layer. */
interface GenreCtx {
	/** The genre's display name, for a sentence a person reads. */
	genreName: string
	handle: TurnOrderChoices | null
	declared: Record<string, { default?: unknown }>
	pins: Record<string, unknown>
	pinsNoCarry: Record<string, unknown>
	runsDeclared: boolean
	switchDeclared: boolean
	pinnedRuns: unknown
	hasOracle: boolean
}

interface State {
	fields: Record<string, unknown>
	column: string | null
	rebind: string | null
	presetSettings: Record<string, unknown> | null
	defaultKey: string | null
}

interface Reading {
	option: string | null
	drops: string
	on: boolean
	runs: AutoAdvanceRuns | null
	turnMode: unknown
	/** The session reads the old Manual turn order (no column, no boolean own Auto-advance). */
	manual: boolean
}

const sameReading = (a: Reading, b: Reading): boolean =>
	a.option === b.option && a.drops === b.drops && a.on === b.on && (!a.on || a.runs === b.runs)

interface SessionRow {
	id: number
	name: string | null
	genreId: string | null
	presetId: number | null
	genreFields: unknown
	turnOrderOption: string | null
}

interface PresetRow {
	id: number
	name: string
	genreId: string
	settings: Record<string, unknown> | null
	defaults: Record<string, unknown> | null
	ownerPluginId: number | null
}

interface RebindRow {
	id: number
	scopeId: number
	nodeKey: string
	slug: string
	definitionId: string
}

interface SessionInfo {
	row: SessionRow
	/** The session's genre: its own, or Story when it has none. */
	genreId: string
	ctx: GenreCtx
	candidates: Candidate[]
	dropsSig: string
	rows: RegistrationRow[]
	rebinds: RebindRow[]
	before: State
	target: Reading
}

interface PresetProposal {
	settings: Record<string, unknown>
	defaults: Record<string, unknown> | null
	foldKey: string | null
	/** Something was left in the old shape. */
	left: boolean
	/** The preset's own extent differed from the one its genre pins: it took the boolean it means, and the genre's extent applies. */
	pinWon: boolean
	changed: boolean
}

interface SessionPlan {
	fields: Record<string, unknown>
	column: string | null
	/** The session's own extent differed from the one its genre pins: it took the boolean it means, and the genre's extent applies. */
	pinWon: boolean
}

/** The reading of one session in one state: the bridge's, over data already read. */
function readState(ctx: GenreCtx, info: Pick<SessionInfo, "candidates" | "dropsSig">, st: State, cascade: typeof import("$lib/server/pipelines/entities/sessionGenres").cascadeFields): Reading {
	const { handle } = ctx
	const turnMode = ctx.hasOracle
		? cascade({
				declared: { turnMode: OLD_TURN_MODE_FIELD },
				pinned: ctx.pinsNoCarry,
				preset: st.presetSettings,
				stored: st.fields
			}).turnMode
		: undefined
	let option: string | null
	let drops = ""
	if (st.column) option = info.candidates.some((c) => c.key === st.column) ? st.column : st.defaultKey
	else if (!handle) option = st.defaultKey
	else {
		drops = info.dropsSig
		if (handle.options.length < 2) option = st.defaultKey
		else {
			const mapped = turnOrderOfOldShape({ rebind: st.rebind, turnMode }, info.candidates).option
			option = mapped && info.candidates.some((c) => c.key === mapped) ? mapped : st.defaultKey
		}
	}
	const manual =
		!!handle &&
		!st.column &&
		typeof st.fields.autoAdvance !== "boolean" &&
		turnOrderOfOldShape(
			{ rebind: st.rebind, turnMode },
			handle.options.map((o) => ({ key: o.spec, strategy: o.strategy }))
		).manual
	const c = cascade({ declared: ctx.declared, pinned: ctx.pins, preset: st.presetSettings, stored: st.fields })
	const { on, runs } = autoAdvanceOf(c.autoAdvance, c.autoAdvanceRuns, { manual })
	return { option, drops, on, runs, turnMode, manual }
}

/**
 * The pin wins: a record's old `next` / `round` where the genre pins the other extent, written as the switch it
 * means with no extent stored (the genre's applies). Null unless the string is `round` and the genre pins `next`
 * (the sentence the note says is about the whole round).
 */
const pinWinsOf = (record: Readonly<Record<string, unknown>>, ctx: GenreCtx): Record<string, unknown> | null => {
	if (ctx.runsDeclared || valueOf(record.autoAdvance) !== "round" || ctx.pinnedRuns !== "next") return null
	return autoAdvanceInNewShape(record, { runsDeclared: false, pinnedRuns: "round" })
}

/** The first rebind on the handle's spec, read in `OLD_STRATEGY_NODES` order, among the rows `keep` accepts. */
const oneOf = (
	rows: readonly RebindRow[],
	handle: TurnOrderChoices,
	keep: (r: RebindRow) => boolean
): RebindRow | undefined =>
	OLD_STRATEGY_NODES.map((n) => rows.find((r) => r.slug === handle.spec && r.nodeKey === n && keep(r))).find(Boolean)

/**
 * The boot pass. Returns what it did; a second run on its own output reports
 * zeros (apart from rows it leaves by rule) and writes nothing.
 */
export async function turnControlsPass(db: Db): Promise<TurnControlsPassReport> {
	const report: TurnControlsPassReport = {
		sessions: 0,
		presets: 0,
		genres: 0,
		rebindsDeleted: 0,
		valueRowsDeleted: 0,
		notes: 0,
		left: { sessions: [], presets: [], pluginRebinds: 0, registeringRows: 0 },
		oldDropped: 0
	}
	const { TURN_ORDER_BY_GENRE, storyGenre } = await import("@serene-pub/core-catalog")
	const handles = TURN_ORDER_BY_GENRE as unknown as readonly TurnOrderChoices[]
	const handleOf = (genreId: string | null | undefined): TurnOrderChoices | null =>
		handles.find((h) => h.genre.id === genreId) ?? null
	/** An old per-event key of any genre's handle: a row at another handle's key is read by nothing. */
	const isOldKeyOfAny = (key: string): boolean => handles.some((h) => isOldKey(h, key))
	const knownTask = (definitionId: string): boolean => {
		const id = bare(definitionId)
		return KNOWN_TASKS.includes(id) || handles.some((h) => h.options.some((o) => bare(o.strategy) === id))
	}
	const { ADMIN_PRESET_ORIGINS } = await import("$lib/server/pipelines/registrations/presetRows")
	const adminOrigin = (origin: string): boolean => (ADMIN_PRESET_ORIGINS as readonly string[]).includes(origin)

	// ── The four reads ──────────────────────────────────────────────────────
	const oldSessions = (await db
		.select({
			id: schema.sessions.id,
			name: schema.sessions.name,
			genreId: schema.sessions.genreId,
			presetId: schema.sessions.presetId,
			genreFields: schema.sessions.genreFields,
			turnOrderOption: schema.sessions.turnOrderOption
		})
		.from(schema.sessions)
		.where(
			sql`jsonb_typeof(${schema.sessions.genreFields}::jsonb -> 'autoAdvance') = 'string' or (${schema.sessions.genreFields}::jsonb -> 'turnMode') is not null`
		)) as SessionRow[]

	const rebindRows = (await db
		.select({
			id: schema.pipelineNodeRebinds.id,
			scopeId: schema.pipelineNodeRebinds.scopeId,
			nodeKey: schema.pipelineNodeRebinds.nodeKey,
			slug: schema.pipelineSpecs.slug,
			definitionId: schema.pipelineNodeRebinds.definitionId
		})
		.from(schema.pipelineNodeRebinds)
		.innerJoin(schema.pipelineSpecs, eq(schema.pipelineSpecs.id, schema.pipelineNodeRebinds.specId))
		.where(
			and(
				eq(schema.pipelineNodeRebinds.scopeKind, "session"),
				or(
					and(
						inArray(schema.pipelineSpecs.slug, handles.map((h) => h.spec)),
						inArray(schema.pipelineNodeRebinds.nodeKey, [...OLD_STRATEGY_NODES])
					),
					and(
						eq(schema.pipelineNodeRebinds.nodeKey, "speaker"),
						inArray(schema.pipelineSpecs.slug, SPEAKER_REBIND_SPECS)
					),
					and(
						eq(schema.pipelineNodeRebinds.nodeKey, "strategy"),
						inArray(schema.pipelineSpecs.slug, RETIRED_TURN_ORDER_SPECS)
					)
				)
			)
		)
		.orderBy(asc(schema.pipelineNodeRebinds.id))) as RebindRow[]

	const askTrigger = askKeyOf("x").split("→")[0]
	const oldKeyRows = (await db
		.select()
		.from(schema.registrations)
		.where(
			and(
				or(...handles.map((h) => like(schema.registrations.key, `%${suffixOf(h.spec)}`))),
				notLike(schema.registrations.key, `${askTrigger}→%`)
			)
		)
		.orderBy(asc(schema.registrations.id))) as RegistrationRow[]

	const oldPresets = (await db
		.select({
			id: schema.sessionPresets.id,
			genreId: schema.sessionPresets.genreId,
			settings: schema.sessionPresets.settings,
			defaults: schema.sessionPresets.defaults
		})
		.from(schema.sessionPresets)
		.where(
			sql`${schema.sessionPresets.ownerPluginId} is null and (jsonb_typeof(${schema.sessionPresets.settings}::jsonb -> 'autoAdvance') = 'string' or jsonb_typeof(${schema.sessionPresets.settings}::jsonb -> 'autoAdvance' -> 'value') = 'string' or (${schema.sessionPresets.settings}::jsonb -> 'turnMode') is not null or (${schema.sessionPresets.defaults}::jsonb -> 'swaps') is not null)`
		)) as Array<Pick<PresetRow, "id" | "genreId" | "settings" | "defaults">>

	// ── What is old ─────────────────────────────────────────────────────────
	const oldRows = oldKeyRows.filter((r) => {
		if (r.key.includes("#") || !isOldKeyOfAny(r.key)) return false
		if (r.dropped) {
			report.oldDropped++
			return false
		}
		return (
			r.scopeKind === "session" ||
			(r.scopeKind === "preset" && adminOrigin(r.origin)) ||
			(r.scopeKind === "genre" && r.origin === "admin")
		)
	})
	const keptPresets = oldPresets.filter((p) => {
		const handle = handleOf(p.genreId)
		const settings = isRecord(p.settings) ? p.settings : {}
		return (
			typeof valueOf(settings.autoAdvance) === "string" ||
			"turnMode" in settings ||
			(isRecord(p.defaults) && storedSwapsOf(p.defaults.swaps).some((s) => isTurnOrderSwap(handle, s)))
		)
	})
	const oldGenreIds = new Set(oldRows.filter((r) => r.scopeKind === "genre").map((r) => r.scopeRef))
	const oldPresetRowPresetIds = new Set(
		oldRows.filter((r) => r.scopeKind === "preset" && r.presetId != null).map((r) => r.presetId!)
	)
	const wantedSessionIds = new Set<number>([
		...oldSessions.map((s) => s.id),
		...rebindRows.map((r) => r.scopeId),
		...oldRows.filter((r) => r.scopeKind === "session" && r.sessionId != null).map((r) => r.sessionId!)
	])
	const keptPresetIds = new Set(keptPresets.map((p) => p.id))
	if (!wantedSessionIds.size && !keptPresetIds.size && !oldPresetRowPresetIds.size && !oldGenreIds.size) return report

	// ── Everything else, read before the first write ────────────────────────
	const sessionById = new Map<number, SessionRow>(oldSessions.map((s) => [s.id, s]))
	const sessionWhere = [
		wantedSessionIds.size ? inArray(schema.sessions.id, [...wantedSessionIds]) : undefined,
		keptPresetIds.size ? inArray(schema.sessions.presetId, [...keptPresetIds]) : undefined
	].filter((c) => c !== undefined)
	for (const s of (sessionWhere.length
		? await db
		.select({
			id: schema.sessions.id,
			name: schema.sessions.name,
			genreId: schema.sessions.genreId,
			presetId: schema.sessions.presetId,
			genreFields: schema.sessions.genreFields,
			turnOrderOption: schema.sessions.turnOrderOption
		})
		.from(schema.sessions)
		.where(or(...sessionWhere))
		: []) as SessionRow[])
		sessionById.set(s.id, s)
	const sessions = [...sessionById.values()].sort((a, b) => a.id - b.id)

	const presetIds = new Set<number>([
		...keptPresetIds,
		...oldPresetRowPresetIds,
		...sessions.flatMap((s) => (s.presetId != null ? [s.presetId] : []))
	])
	const presetById = new Map<number, PresetRow>()
	if (presetIds.size)
		for (const p of await db
			.select({
				id: schema.sessionPresets.id,
				name: schema.sessionPresets.name,
				genreId: schema.sessionPresets.genreId,
				settings: schema.sessionPresets.settings,
				defaults: schema.sessionPresets.defaults,
				ownerPluginId: schema.sessionPresets.ownerPluginId
			})
			.from(schema.sessionPresets)
			.where(inArray(schema.sessionPresets.id, [...presetIds])))
			presetById.set(p.id, p as PresetRow)

	const [{ getSessionGenre, cascadeFields }, { genreLayerValues }, { effectiveRegistrations, invalidateRegistrations }, { rowsAt }] =
		await Promise.all([
			import("$lib/server/pipelines/entities/sessionGenres"),
			import("$lib/server/sessions/exposure"),
			import("$lib/server/pipelines/registrations/resolve"),
			import("$lib/server/pipelines/registrations/write")
		])

	const ctxCache = new Map<string, GenreCtx>()
	const genreCtx = async (genreId: string): Promise<GenreCtx> => {
		const hit = ctxCache.get(genreId)
		if (hit) return hit
		const genre = await getSessionGenre(db, genreId)
		const handle = handleOf(genreId)
		const declared = ((genre?.shape as { fields?: Record<string, { default?: unknown }> } | undefined)?.fields ?? {}) as GenreCtx["declared"]
		const pins = await genreLayerValues(genreId, genre?.settings)
		const ctx: GenreCtx = {
			genreName: genre?.name || "its genre",
			handle,
			declared,
			pins,
			pinsNoCarry: await genreLayerValues(genreId, undefined),
			runsDeclared: "autoAdvanceRuns" in declared,
			switchDeclared: "autoAdvance" in declared,
			pinnedRuns: valueOf(pins.autoAdvanceRuns),
			hasOracle: !!handle?.options.some((o) => bare(o.strategy) === ORACLE)
		}
		ctxCache.set(genreId, ctx)
		return ctx
	}

	const rebindsOf = new Map<number, RebindRow[]>()
	for (const r of rebindRows) rebindsOf.set(r.scopeId, [...(rebindsOf.get(r.scopeId) ?? []), r])

	const infos: SessionInfo[] = []
	const goneSessionIds = new Set<number>()
	for (const row of sessions) {
		const genreId = row.genreId ?? STANDARD_GENRE_ID
		const resolved = await effectiveRegistrations(db, row.id)
		if (!resolved) {
			goneSessionIds.add(row.id)
			continue
		}
		const ctx = await genreCtx(genreId)
		const handle = ctx.handle
		const candidates: Candidate[] = resolved.effective.flatMap((r) => {
			if (r.trigger.family !== "event" || r.trigger.event !== ASK) return []
			const o = handle?.options.find((x) => x.spec === r.pipeline)
			return o ? [{ key: r.key, strategy: o.strategy, isDefault: r.default === true }] : []
		})
		const genreChanges = resolved.rows.genre.filter((r) => !registers(r)).map((r) => ({ ...r, key: baseKeyOf(r.key) }))
		const dropsSig = handle
			? [...resolved.rows.session, ...resolved.rows.preset, ...genreChanges]
					.filter((r) => r.dropped && isOldKey(handle, r.key))
					.map((r) => r.key)
					.sort()
					.join("|")
			: ""
		const mine = rebindsOf.get(row.id) ?? []
		let rebind: string | null = null
		if (handle) {
			rebind = oneOf(mine, handle, () => true)?.definitionId ?? null
			if (rebind === null && handle.options.length > 1)
				rebind =
					mine.find((r) => SPEAKER_REBIND_SPECS.includes(r.slug) || RETIRED_TURN_ORDER_SPECS.includes(r.slug))?.definitionId ??
					null
		}
		const preset = row.presetId != null ? presetById.get(row.presetId) : undefined
		const before: State = {
			fields: isRecord(row.genreFields) ? row.genreFields : {},
			column: row.turnOrderOption ?? null,
			rebind,
			presetSettings: isRecord(preset?.settings) ? (preset!.settings as Record<string, unknown>) : null,
			defaultKey: candidates.find((c) => c.isDefault)?.key ?? null
		}
		const info = { candidates, dropsSig }
		infos.push({
			row,
			genreId,
			ctx,
			candidates,
			dropsSig,
			rows: resolved.rows.session,
			rebinds: mine,
			before,
			target: readState(ctx, info, before, cascadeFields)
		})
	}

	// A rebind has no foreign key to its session: a known-task row of a session that does not exist is read by nothing.
	const goneRebindIds = rebindRows
		.filter((r) => knownTask(r.definitionId) && (!sessionById.has(r.scopeId) || goneSessionIds.has(r.scopeId)))
		.map((r) => r.id)

	// Rows of the presets and genres this pass may write. A preset of a genre with no handle gets its old rows deleted, no copies.
	const presetRowsOf = new Map<number, RegistrationRow[]>()
	const presetsToProcess = new Set<number>([...keptPresetIds, ...oldPresetRowPresetIds])
	for (const id of presetsToProcess) {
		const p = presetById.get(id)
		if (!p || p.ownerPluginId != null) {
			presetsToProcess.delete(id)
			continue
		}
		presetRowsOf.set(id, await rowsAt(db, { kind: "preset", presetId: id }))
		await genreCtx(p.genreId)
	}
	const genreRowsOf = new Map<string, RegistrationRow[]>()
	for (const genreId of oldGenreIds) {
		genreRowsOf.set(genreId, await rowsAt(db, { kind: "genre", genreId }))
	}

	// TN3: the layers an administrator places a script in, read only for a Story session that played Scripted.
	const storyHandle = handleOf(storyGenre.id)
	const scriptedCandidate = (i: SessionInfo): boolean =>
		i.genreId === storyGenre.id &&
		!i.before.column &&
		!!i.before.rebind &&
		bare(i.before.rebind) === SCRIPTED &&
		!(i.ctx.hasOracle && i.target.turnMode === "model")
	const scriptCandidates = storyHandle ? infos.filter(scriptedCandidate) : []
	const hasScript = (values: unknown): boolean =>
		isRecord(values) &&
		OLD_STRATEGY_NODES.some((n) => {
			const node = values[n]
			const scripts = isRecord(node) ? node.scripts : undefined
			const select = isRecord(scripts) ? scripts.select : undefined
			return Array.isArray(select) && select.length > 0
		})
	let storyLayerScript = false
	const presetScript = new Map<number, boolean>()
	if (storyHandle && scriptCandidates.length) {
		const suffix = suffixOf(storyHandle.spec)
		const atSuffix = (r: RegistrationRow) => baseKeyOf(r.key).endsWith(suffix)
		const genreRows = genreRowsOf.get(storyGenre.id) ?? (await rowsAt(db, { kind: "genre", genreId: storyGenre.id }))
		storyLayerScript = genreRows.some((r) => r.origin === "admin" && atSuffix(r) && hasScript(r.values))
		const [spec] = await db
			.select({ instanceValues: schema.pipelineSpecs.instanceValues })
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, storyHandle.spec))
			.limit(1)
		storyLayerScript = storyLayerScript || hasScript(spec?.instanceValues)
		for (const id of new Set(scriptCandidates.flatMap((i) => (i.row.presetId != null ? [i.row.presetId] : [])))) {
			const p = presetById.get(id)
			if (!p || p.ownerPluginId != null) continue
			const rows = presetRowsOf.get(id) ?? (await rowsAt(db, { kind: "preset", presetId: id }))
			presetScript.set(id, rows.some((r) => adminOrigin(r.origin) && atSuffix(r) && hasScript(r.values)))
		}
	}
	const scriptedNoteFor = (i: SessionInfo): UpgradeNote | null => {
		if (!storyHandle || !scriptedCandidate(i)) return null
		const suffix = suffixOf(storyHandle.spec)
		const placed =
			i.rows.some((r) => baseKeyOf(r.key).endsWith(suffix) && hasScript(r.values)) ||
			(i.row.presetId != null && presetScript.get(i.row.presetId) === true) ||
			storyLayerScript
		if (!placed) return null
		const name = i.row.name ?? UNNAMED_SESSION
		return { topic: "wiring", objectLabel: name, summary: SCRIPTED_SESSION_NOTE(name) }
	}

	// ── Presets: the proposed after-state ───────────────────────────────────
	const proposalOf = (preset: PresetRow, rows: readonly RegistrationRow[]): PresetProposal | null => {
		const ctx = ctxCache.get(preset.genreId)!
		const handle = ctx.handle
		let settings: Record<string, unknown> = isRecord(preset.settings) ? { ...preset.settings } : {}
		let defaults: Record<string, unknown> | null = isRecord(preset.defaults) ? { ...preset.defaults } : null
		let left = false
		let pinWon = false
		if (typeof valueOf(settings.autoAdvance) === "string") {
			const converted = autoAdvanceInNewShape(settings, { runsDeclared: ctx.runsDeclared, pinnedRuns: ctx.pinnedRuns })
			if (converted) settings = converted
			else {
				const pinned = pinWinsOf(settings, ctx)
				if (pinned) {
					settings = pinned
					pinWon = true
				} else left = true
			}
		}
		const oracle = handle?.options.find((o) => bare(o.strategy) === ORACLE)
		let foldKey: string | null = null
		if ("turnMode" in settings && valueOf(settings.turnMode) === "model" && oracle) foldKey = askKeyOf(oracle.spec)

		const rawSwaps = defaults && Array.isArray(defaults.swaps) ? (defaults.swaps as unknown[]) : []
		// The create path's reading of swaps: one entry per node (the last wins), the last turn-order entry decides.
		const byNode = new Map(storedSwapsOf(rawSwaps).map((s) => [`${s.spec}#${s.node}`, s] as const))
		let swapOption: string | null = null
		let swapManual = false
		for (const swap of byNode.values()) {
			if (!isTurnOrderSwap(handle, swap)) continue
			const mapped = turnOrderOfOldShape(
				{ rebind: swap.definition },
				handle!.options.map((o) => ({ key: askKeyOf(o.spec), strategy: o.strategy }))
			)
			swapOption = mapped.option
			swapManual = mapped.manual
		}
		if (swapOption) foldKey = swapOption

		if (foldKey) {
			const existing = rows.find((r) => r.key === foldKey)
			if (
				rows.some((r) => r.isDefault && r.key !== foldKey) ||
				(existing && (existing.dropped || !adminOrigin(existing.origin)))
			) {
				left = true
				foldKey = null
				// A preset left for its fold keeps its own string: the pin converts only a preset that is converted whole.
				if (pinWon) {
					settings = { ...settings, autoAdvance: preset.settings!.autoAdvance }
					pinWon = false
				}
				return {
					settings,
					defaults,
					foldKey,
					left,
					pinWon,
					changed: !sameJson(settings, preset.settings ?? {}) || !sameJson(defaults, preset.defaults)
				}
			}
		}
		delete settings.turnMode
		if (swapManual) {
			const aa = settings.autoAdvance
			if (!(isRecord(aa) && aa.lock === true))
				settings.autoAdvance = isRecord(aa) && aa.askAtStart === true ? { value: false, askAtStart: true } : false
		}
		if (defaults && "swaps" in defaults) {
			const rest = rawSwaps.filter((e) => !isTurnOrderSwap(handle, e))
			if (rest.length) defaults.swaps = rest
			else {
				const { swaps: _removed, ...others } = defaults
				defaults = others
			}
		}
		return {
			settings,
			defaults,
			foldKey,
			left,
			pinWon,
			changed: !sameJson(settings, preset.settings ?? {}) || !sameJson(defaults, preset.defaults)
		}
	}
	const proposals = new Map<number, PresetProposal>()
	for (const p of keptPresets) {
		const preset = presetById.get(p.id)
		if (!preset || !presetsToProcess.has(p.id) || !handleOf(preset.genreId)) continue
		const proposal = proposalOf(preset, presetRowsOf.get(p.id) ?? [])
		if (proposal) proposals.set(p.id, proposal)
	}

	// ── Sessions: the proposed after-state, grouped by preset ───────────────
	const leftPresets = new Set<number>()
	const leftSessions = new Set<number>()
	const plans = new Map<number, SessionPlan>()
	const acceptedPresets = new Set<number>()

	const planSession = (
		i: SessionInfo,
		presetSettings: Record<string, unknown> | null,
		defaultKey: string | null,
		opts: { target?: Reading; column?: string; presetPinWon?: boolean; lockWins?: boolean } = {}
	): SessionPlan | null => {
		const { ctx } = i
		const handle = ctx.handle
		let fields: Record<string, unknown> = { ...i.before.fields }
		delete fields.turnMode
		let pinWon = false
		if (typeof fields.autoAdvance === "string") {
			const converted = autoAdvanceInNewShape(fields, { runsDeclared: ctx.runsDeclared, pinnedRuns: ctx.pinnedRuns })
			if (converted) fields = converted
			else {
				// A Manual session with its own string stays left unless the lock converts it (TCP1): the lock reads strictly `true`, the genre's pin (TCP3) says the extent.
				const pinned = i.target.manual && !opts.lockWins ? null : pinWinsOf(fields, ctx)
				if (pinned) {
					fields = pinned
					pinWon = true
				}
			}
		}
		const rebind = handle ? (oneOf(i.rebinds, handle, (r) => !knownTask(r.definitionId))?.definitionId ?? null) : null
		let column = opts.column ?? i.before.column
		const read = () => readState(ctx, i, { fields, column, rebind, presetSettings, defaultKey }, cascadeFields)
		let after = read()
		let target = opts.target ?? i.target
		// Where the genre pins the extent, the pinned extent is the reading of a session whose own or whose preset's extent it overrides.
		if ((pinWon || opts.presetPinWon) && target.on && (ctx.pinnedRuns === "next" || ctx.pinnedRuns === "round"))
			target = { ...target, runs: ctx.pinnedRuns }
		if ((after.option !== target.option || after.drops !== target.drops) && column === null && target.option !== null) {
			column = target.option
			after = read()
		}
		if (after.on !== target.on && ctx.switchDeclared) {
			fields.autoAdvance = target.on
			after = read()
		}
		if (target.on && after.runs !== target.runs && target.runs !== null && ctx.runsDeclared) {
			fields.autoAdvanceRuns = target.runs
			after = read()
		}
		return sameReading(after, target) ? { fields, column, pinWon } : null
	}

	/** TCP1: a Manual session under an Auto-advance `true` that its preset or genre locks takes the lock; its turn order goes to the column. */
	const lockWinsPlanOf = (
		i: SessionInfo,
		presetSettings: Record<string, unknown> | null,
		defaultKey: string | null
	): { plan: SessionPlan; lockedBy: "preset" | "genre" } | null => {
		if (!i.target.manual || i.target.on || i.target.option === null) return null
		const { ctx } = i
		const cascadeOf = (preset: Record<string, unknown> | null, stored: Record<string, unknown>) =>
			cascadeFields({ declared: ctx.declared, pinned: ctx.pins, preset, stored })
		const c = cascadeOf(presetSettings, i.before.fields)
		if (c.autoAdvance !== true) return null
		if (cascadeOf(presetSettings, { ...i.before.fields, autoAdvance: false }).autoAdvance !== true) return null
		const lockedBy = cascadeOf(null, { ...i.before.fields, autoAdvance: false }).autoAdvance === true ? "genre" : "preset"
		const target: Reading = { ...i.target, on: true, runs: autoAdvanceOf(c.autoAdvance, c.autoAdvanceRuns).runs }
		const plan = planSession(i, presetSettings, defaultKey, { target, column: i.target.option, lockWins: true })
		if (!plan || typeof plan.fields.autoAdvance === "string") return null
		return { plan, lockedBy }
	}
	const lockWon = new Map<number, "preset" | "genre">()

	const groups = new Map<number | null, SessionInfo[]>()
	for (const i of infos) groups.set(i.row.presetId, [...(groups.get(i.row.presetId) ?? []), i])
	for (const [presetId, group] of groups) {
		const preset = presetId != null ? presetById.get(presetId) : undefined
		const stored = isRecord(preset?.settings) ? (preset!.settings as Record<string, unknown>) : null
		const proposal = presetId != null ? proposals.get(presetId) : undefined
		if (presetId != null && proposal) {
			const attempt = group.map((i) => ({
				i,
				plan: planSession(i, proposal.settings, proposal.foldKey ?? i.before.defaultKey, { presetPinWon: proposal.pinWon })
			}))
			if (attempt.every((a) => a.plan)) {
				for (const a of attempt) plans.set(a.i.row.id, a.plan!)
				acceptedPresets.add(presetId)
				if (proposal.left) leftPresets.add(presetId)
				continue
			}
			leftPresets.add(presetId)
		}
		for (const i of group) {
			const plan = planSession(i, stored, i.before.defaultKey)
			if (plan) {
				plans.set(i.row.id, plan)
				continue
			}
			const won = lockWinsPlanOf(i, stored, i.before.defaultKey)
			if (won) {
				plans.set(i.row.id, won.plan)
				lockWon.set(i.row.id, won.lockedBy)
			} else leftSessions.add(i.row.id)
		}
	}
	// A session whose own Auto-advance string cannot be said in the new shape keeps it, and is listed.
	for (const [id, plan] of plans) if (typeof plan.fields.autoAdvance === "string") leftSessions.add(id)
	// A kept preset with no session of its own still takes its proposal.
	for (const [id, proposal] of proposals) {
		if (groups.has(id)) continue
		acceptedPresets.add(id)
		if (proposal.left) leftPresets.add(id)
	}

	// ── Values: always exact, per layer that has old rows ───────────────────
	interface PresetWrite {
		settings?: Record<string, unknown>
		defaults?: Record<string, unknown> | null
		inserts: RegistrationInsert[]
		defaultRowIds: number[]
		deleteIds: number[]
		note: UpgradeNote | null
	}
	const presetWrites = new Map<number, PresetWrite>()
	for (const id of presetsToProcess) {
		const preset = presetById.get(id)!
		const handle = handleOf(preset.genreId)
		const rows = presetRowsOf.get(id) ?? []
		const proposal = acceptedPresets.has(id) ? proposals.get(id) : undefined
		const write: PresetWrite = {
			inserts: [],
			defaultRowIds: [],
			deleteIds: [],
			note: proposal?.pinWon
				? {
						topic: "wiring",
						objectLabel: preset.name,
						summary: PRESET_EXTENT_PINNED_NOTE(preset.name, ctxCache.get(preset.genreId)!.genreName)
					}
				: null
		}
		if (proposal?.changed) {
			if (!sameJson(proposal.settings, preset.settings ?? {})) write.settings = proposal.settings
			if (!sameJson(proposal.defaults, preset.defaults)) write.defaults = proposal.defaults
		}
		for (const o of handle?.options ?? []) {
			const key = askKeyOf(o.spec)
			if (rows.some((r) => r.key === key)) continue
			const values = oldTurnOrderValues(rows, { handle: handle!, ownKey: key, advise: o.strategy.startsWith(ORACLE) })
			if (values) write.inserts.push(rowOfChange({ key, values: values as never }, { kind: "preset", presetId: id }, UPGRADE_ORIGIN))
		}
		if (proposal?.foldKey) {
			const existing = rows.find((r) => r.key === proposal.foldKey)
			if (existing) {
				if (!existing.isDefault) write.defaultRowIds.push(existing.id)
			} else {
				const at = write.inserts.findIndex((r) => r.key === proposal.foldKey)
				if (at >= 0) write.inserts[at] = { ...write.inserts[at]!, isDefault: true }
				else write.inserts.push(rowOfChange({ key: proposal.foldKey, default: true }, { kind: "preset", presetId: id }, UPGRADE_ORIGIN))
			}
		}
		for (const r of rows)
			if (isOldKeyOfAny(r.key) && !r.dropped && adminOrigin(r.origin) && !isRegistering(r)) write.deleteIds.push(r.id)
		for (const r of rows)
			if (isOldKeyOfAny(r.key) && !r.dropped && adminOrigin(r.origin) && isRegistering(r)) report.left.registeringRows++
		if (write.settings || write.defaults !== undefined || write.inserts.length || write.defaultRowIds.length || write.deleteIds.length || write.note)
			presetWrites.set(id, write)
	}

	interface GenreWrite {
		inserts: RegistrationInsert[]
		deleteIds: number[]
	}
	const genreWrites = new Map<string, GenreWrite>()
	for (const [genreId, rows] of genreRowsOf) {
		const handle = handleOf(genreId)
		const changes = rows.filter((r) => !registers(r)).map((r) => ({ ...r, key: baseKeyOf(r.key) }))
		const write: GenreWrite = { inserts: [], deleteIds: [] }
		for (const o of handle?.options ?? []) {
			const key = askKeyOf(o.spec)
			if (changes.some((r) => r.key === key)) continue
			const values = oldTurnOrderValues(changes, { handle: handle!, ownKey: key, advise: o.strategy.startsWith(ORACLE) })
			if (values) write.inserts.push(rowOfChange({ key: genreChangeKey(key), values: values as never }, { kind: "genre", genreId }, "admin"))
		}
		for (const r of rows) {
			if (r.origin !== "admin" || r.dropped || !isOldKeyOfAny(r.key)) continue
			if (isRegistering(r)) report.left.registeringRows++
			else write.deleteIds.push(r.id)
		}
		if (write.inserts.length || write.deleteIds.length) genreWrites.set(genreId, write)
	}

	// ── Writes ──────────────────────────────────────────────────────────────
	let registrationWritten = false

	for (const [, write] of genreWrites) {
		await db.transaction(async (tx) => {
			const t = tx as unknown as Db
			if (write.inserts.length) await t.insert(schema.registrations).values(write.inserts)
			if (write.deleteIds.length)
				await t.delete(schema.registrations).where(inArray(schema.registrations.id, write.deleteIds))
		})
		report.genres++
		report.valueRowsDeleted += write.deleteIds.length
		registrationWritten = true
	}

	if (goneRebindIds.length) {
		await db.transaction(async (tx) => {
			await (tx as unknown as Db)
				.delete(schema.pipelineNodeRebinds)
				.where(inArray(schema.pipelineNodeRebinds.id, goneRebindIds))
		})
		report.rebindsDeleted += goneRebindIds.length
	}

	for (const i of infos)
		report.left.registeringRows += i.rows.filter((r) => isOldKeyOfAny(r.key) && !r.dropped && isRegistering(r)).length

	interface SessionWrite {
		id: number
		fields: Record<string, unknown> | null
		column: string | null | undefined
		insertRow: RegistrationInsert | null
		deleteValueIds: number[]
		deleteRebinds: number[]
		notes: UpgradeNote[]
	}
	const sessionWriteOf = (i: SessionInfo): SessionWrite | null => {
		const plan = plans.get(i.row.id)
		const handle = i.ctx.handle
		const oldValueRows = i.rows.filter((r) => isOldKeyOfAny(r.key) && !r.dropped)
		if (!plan) return null
		const target = i.target.option
		const insertRow: RegistrationInsert | null = (() => {
			if (!handle || !target || i.rows.some((r) => r.key === target)) return null
			const advise = i.candidates.some((c) => c.key === target && c.strategy.startsWith(ORACLE))
			const values = oldTurnOrderValues(i.rows, { handle, ownKey: target, advise })
			return values
				? rowOfChange({ key: target, values: values as never }, { kind: "session", sessionId: i.row.id }, UPGRADE_ORIGIN)
				: null
		})()
		const deleteValueIds = oldValueRows.filter((r) => !isRegistering(r)).map((r) => r.id)
		const deleteRebinds = i.rebinds.filter((r) => knownTask(r.definitionId)).map((r) => r.id)
		const fieldsChanged = !sameJson(plan.fields, i.row.genreFields ?? {})
		const columnChanged = plan.column !== (i.row.turnOrderOption ?? null)
		const lockedBy = lockWon.get(i.row.id)
		const name = i.row.name || UNNAMED_SESSION
		const notes: UpgradeNote[] = [
			scriptedNoteFor(i) ??
				(lockedBy ? { topic: "wiring", objectLabel: name, summary: MANUAL_UNDER_LOCK_NOTE(name, lockedBy) } : null),
			plan.pinWon ? { topic: "wiring", objectLabel: name, summary: SESSION_EXTENT_PINNED_NOTE(name, i.ctx.genreName) } : null
		].filter((n): n is UpgradeNote => n !== null)
		if (!fieldsChanged && !columnChanged && !deleteRebinds.length && !insertRow && !deleteValueIds.length && !notes.length) return null
		return {
			id: i.row.id,
			fields: fieldsChanged ? plan.fields : null,
			column: columnChanged ? plan.column : undefined,
			insertRow,
			deleteValueIds,
			deleteRebinds,
			notes
		}
	}
	const runSessionWrite = async (t: Db, w: SessionWrite): Promise<void> => {
		if (w.fields) await writeGenreFields(t, w.id, () => w.fields!)
		if (w.column !== undefined) await t.update(schema.sessions).set({ turnOrderOption: w.column }).where(eq(schema.sessions.id, w.id))
		if (w.insertRow) await t.insert(schema.registrations).values(w.insertRow)
		if (w.deleteValueIds.length)
			await t.delete(schema.registrations).where(inArray(schema.registrations.id, w.deleteValueIds))
		if (w.deleteRebinds.length)
			await t.delete(schema.pipelineNodeRebinds).where(inArray(schema.pipelineNodeRebinds.id, w.deleteRebinds))
		if (w.notes.length) await writeUpgradeNotes(t, w.notes, TURN_CONTROLS_NOTE_EVENT)
	}
	const countSessionWrite = (w: SessionWrite): void => {
		report.sessions++
		report.rebindsDeleted += w.deleteRebinds.length
		report.valueRowsDeleted += w.deleteValueIds.length
		report.notes += w.notes.length
		if (w.insertRow || w.deleteValueIds.length) registrationWritten = true
	}

	// A converted preset and the sessions under it commit together: those sessions' own values compensate for the preset's new settings.
	const withPreset = new Set<number>()
	for (const [id, write] of presetWrites) {
		const compensating = acceptedPresets.has(id)
			? infos.flatMap((i) => (i.row.presetId === id ? [sessionWriteOf(i)] : [])).filter((w) => w !== null)
			: []
		await db.transaction(async (tx) => {
			const t = tx as unknown as Db
			if (write.settings || write.defaults !== undefined)
				await t
					.update(schema.sessionPresets)
					.set({
						...(write.settings ? { settings: write.settings } : {}),
						...(write.defaults !== undefined ? { defaults: write.defaults } : {})
					})
					.where(eq(schema.sessionPresets.id, id))
			if (write.inserts.length) await t.insert(schema.registrations).values(write.inserts)
			if (write.defaultRowIds.length)
				await t
					.update(schema.registrations)
					.set({ isDefault: true, updatedAt: new Date() })
					.where(inArray(schema.registrations.id, write.defaultRowIds))
			if (write.deleteIds.length)
				await t.delete(schema.registrations).where(inArray(schema.registrations.id, write.deleteIds))
			for (const w of compensating) await runSessionWrite(t, w)
			if (write.note) await writeUpgradeNotes(t, [write.note], TURN_CONTROLS_NOTE_EVENT)
		})
		report.presets++
		if (write.note) report.notes++
		report.valueRowsDeleted += write.deleteIds.length
		if (write.inserts.length || write.defaultRowIds.length || write.deleteIds.length) registrationWritten = true
		for (const w of compensating) {
			withPreset.add(w.id)
			countSessionWrite(w)
		}
	}

	for (const i of infos) {
		if (withPreset.has(i.row.id)) continue
		const w = sessionWriteOf(i)
		if (!w) continue
		await db.transaction(async (tx) => {
			await runSessionWrite(tx as unknown as Db, w)
		})
		countSessionWrite(w)
	}
	if (registrationWritten) invalidateRegistrations()

	report.left.sessions = [...leftSessions].sort((a, b) => a - b)
	report.left.presets = [...leftPresets].sort((a, b) => a - b)
	report.left.pluginRebinds = rebindRows.filter((r) => !knownTask(r.definitionId)).length

	if (report.sessions || report.presets || report.genres)
		console.log(
			`[pipelines] turn controls: ${report.sessions} session(s), ${report.presets} preset(s), ${report.genres} genre(s) rewritten; ${report.rebindsDeleted} rebind(s) and ${report.valueRowsDeleted} value row(s) deleted; ${report.notes} note(s)`
		)
	if (report.left.sessions.length || report.left.presets.length)
		console.warn(
			`[pipelines] turn controls left in their old shape: sessions [${report.left.sessions.join(", ")}], presets [${report.left.presets.join(", ")}]`
		)
	return report
}
