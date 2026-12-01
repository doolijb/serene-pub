/**
 * The chain applier — core's half of the executor's script seam (18 §4a, §5).
 *
 * The executor owns *where* chains apply; this owns *how*: dereference the id
 * list into rows, run each link in the sandbox, and keep the law set —
 *
 *  - **transforms fold, in order** (18 §5): each link's declared outs merge
 *    onto the flowing value, everything else passes through;
 *  - **verdicts reduce**: every stop link evaluates independently against the
 *    same text and the earliest index wins — order-free, which is what makes
 *    merging chains from several sources well-defined with no precedence rule;
 *  - **a failing link degrades, S2**: skipped with `result: 'err'` and the
 *    reason, and the chain continues. A slop filter with a typo must never
 *    cost somebody their reply, and must never vanish silently either;
 *  - **every link is recorded** (S5), including the skipped and the failed.
 *
 * ## Randomness is per-link, not per-run
 *
 * Each link gets its own stream, seeded from the run seed plus the link's own
 * address. Deliberate: parallel blocks apply chains concurrently, and a single
 * shared stream would make draw order — and therefore every roll — depend on
 * scheduling. Per-link seeding makes each link's rolls a pure function of the
 * run seed and its address, whatever ran beside it (18 §6, F26 in spirit).
 */

import { eq, inArray } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { cardsNow } from "$lib/server/cast/seatedCast"
import {
	cardsAsSeatsRead,
	seatCardsAsRead
} from "$lib/server/pipelines/prompt/seatCards"
import type {
	ScriptChainApplier,
	ScriptHookSite,
	ScriptApplicationRecord,
	SessionSettingsV1
} from "@serene-pub/sdk"
import { seamAddressOf, splitCandidates, withBandIntents } from "@serene-pub/sdk"

/**
 * The seam address a site names. The executor sets `at` on every site it
 * builds; a hand-built site (tests, a host-side probe) may carry only the
 * older `phase` + `port`, and those spell the same address.
 */
const seamOf = (site: Pick<ScriptHookSite, "at" | "phase" | "port">): string =>
	site.at ?? seamAddressOf({ port: site.port, phase: site.phase })
import {
	scriptTypeInfos,
	type ScriptTypeInfo
} from "$lib/server/pipelines/entities/scripts"
import { runScriptSource } from "$lib/server/pipelines/scripts/host"
import type { PluginHookDispatch } from "$lib/server/pipelines/scripts/pluginDispatch"

/**
 * The `params` field a step with a `scripts` slot may declare to set how long
 * each of its links may run (`core:task/run-script@1`'s, plan 2026-10-12 §5).
 * The host reads it — the binding never sees the chain it bounds.
 */
export const SCRIPT_BUDGET_PARAM = "budgetMs"

/**
 * 🚧 The **script step** (`core:task/run-script@1`): a node whose answer IS
 * its script's. A link that fails there halts the step with its reason —
 * never the hook rule of handing the value on unchanged, which for this
 * step hands the step's own INPUT downstream as if the script had answered
 * (the 2026-10-19 walk: an interview answer judged by nobody wrote nothing
 * and was marked answered; a story turn whose books never opened told
 * "the Planner is silent"). PLAN-dc-after-walk2 Q0-1/Q0-3.
 */
const SCRIPT_STEP_DEFINITION = "core:task/run-script@1"

/** A connection's attached stop guards, as the applier evaluates them (18 §4b). */
export interface ConnectionStops {
	connectionId: number
	connectionName: string
	rows: Array<{
		id: number
		name: string
		typeId: string
		enabled: boolean
		source: string
		varsIn: string[]
	}>
}

export interface ScriptApplierOptions {
	/** The run seed — link streams derive from it (see header). */
	seed: string
	/** What `Date.now()` answers inside every script — the run's start. */
	nowMs: number
	/** Values for declared hook extras — speaker name, cast names. */
	extras?: Record<string, unknown>
	/**
	 * 🚧 Extras read only when a link asks for them — the session's state
	 * for a `select` script (`state`, the `session-state@1` document), which
	 * is a whole resolution no other link should pay for. Read at the moment
	 * of the application, so a link sees the state as it stands then.
	 */
	lazyExtras?: Record<string, () => Promise<unknown>>
	/** The seam default: how long one link may run (250 ms when unset). */
	timeoutMs?: number
	/**
	 * Per step, the time limit its own `params.budgetMs` sets
	 * (`scriptBudgetsByNode`, `runSeams.ts`) — wins over `timeoutMs` for every
	 * link at that step's seams. A step absent here takes the seam default.
	 */
	budgetMsByNode?: Record<string, number>
	/**
	 * The run's connection and its attached stop guards (18 §4b). Evaluated
	 * into the same min-reduction as any hook that accepts `text/stop` — legal
	 * precisely because verdicts are order-free, so the union across sources
	 * needs no precedence rule. Each application records `via` so the receipt
	 * says which side supplied the guard (18 §4c).
	 */
	connectionStops?: ConnectionStops
	/**
	 * The same, per node: the guards of the connection THAT node runs on.
	 * A configuration may give a step a connection other than the instance
	 * default, and a guard from a connection the step is not using is worse
	 * than none — the receipt would say a guard was in play. A node present
	 * here (even as `undefined`) reads its own entry; any other falls back
	 * to `connectionStops`.
	 */
	connectionStopsByNode?: Record<string, ConnectionStops | undefined>
	/**
	 * The extension-hook executor, present only when plugins are enabled and the
	 * sandbox is ready. A chain link whose type is plugin-owned
	 * (`transport: 'process'`) is routed here instead of the in-process Scripts
	 * sandbox; both feed the same fold. Absent, such links are absorbed as a
	 * skip — the pipeline runs exactly as it did before extensions existed.
	 */
	pluginDispatch?: PluginHookDispatch
	/** The pipeline run id, threaded to the plugin sandbox's invocation log. */
	runId?: string
	/** Who triggered the run — for the plugin log and the account-visibility view. */
	user?: string
}

/** What a transform is allowed to hand back, per content scope. */
function validShape(content: string, v: unknown): string | null {
	if (content === "text")
		return typeof v === "string" ? null : "a string was expected"
	if (content === "messages" || content === "candidates")
		return Array.isArray(v) ? null : "an array was expected"
	if (content === "context" || content === "cast")
		return v && typeof v === "object" && !Array.isArray(v)
			? null
			: "an object was expected"
	return null
}

const sizeOf = (v: unknown): number => {
	try {
		return Buffer.byteLength(JSON.stringify(v) ?? "", "utf8")
	} catch {
		return Number.MAX_SAFE_INTEGER
	}
}

/** The script kind a turn-order `select` point accepts. */
const TURN_SELECT_KIND = "core:script:turn/select@1"

/**
 * 🚧 The extras a site is handed: its own and the ambient set, as the
 * executor names them — and, at a `select` point, the session's **state**
 * (PLAN-sheet §17, audit A8: a round script reads fates off the state rows,
 * not an annex copy). ⏳ Host-side until the SDK names `state` among the
 * point's extras.
 */
export const siteExtrasOf = (site: { extras: readonly string[]; accepts: readonly string[] }): string[] =>
	site.accepts.includes(TURN_SELECT_KIND) && !site.extras.includes("state") ? [...site.extras, "state"] : [...site.extras]

/** One extra's value: the run's, else a lazy one read now, else null. */
async function extraValue(opts: ScriptApplierOptions, name: string): Promise<unknown> {
	const given = (opts.extras ?? {})[name]
	if (given !== undefined && given !== null) return given
	const lazy = opts.lazyExtras?.[name]
	if (!lazy) return null
	try {
		return (await lazy()) ?? null
	} catch (e) {
		console.warn(`[scripts] the '${name}' extra could not be read:`, e)
		return null
	}
}

export function makeScriptApplier(
	db: Db,
	opts: ScriptApplierOptions
): ScriptChainApplier {
	// Both caches live for the applier — one run — never longer. A row edited
	// mid-run not being observed is the *correct* reading: the chain a run
	// applies is the chain that was resolved when it started.
	let typesPromise: Promise<Map<string, ScriptTypeInfo>> | null = null
	const types = () =>
		(typesPromise ??= scriptTypeInfos(db).then(
			(list) => new Map(list.map((t) => [t.typeId, t]))
		))
	const rowCache = new Map<number, any>()

	async function rowsFor(ids: number[]): Promise<Map<number, any>> {
		const missing = ids.filter((id) => !rowCache.has(id))
		if (missing.length) {
			const fetched = await db
				.select()
				.from(schema.pipelineScripts)
				.where(inArray(schema.pipelineScripts.id, missing))
			for (const r of fetched as any[]) rowCache.set(r.id, r)
		}
		return rowCache
	}

	return async (site: ScriptHookSite, chain: unknown, value: unknown) => {
		/**
		 * Band intents (R-7 P5) never reach a script. A `candidates/filter`
		 * or `candidates/rescore` link is written against candidates — an
		 * intent has no id, no tokens and no signals, and a filter keeping
		 * "everything that scored" would drop a band's declaration with it —
		 * so they are lifted off the value here and put back on whatever the
		 * chain returns. The chain cannot see, drop or invent one.
		 */
		const intents = Array.isArray(value)
			? splitCandidates(value).intents
			: []
		if (!intents.length) return await fold(site, chain, value)
		const applied = await fold(
			site,
			chain,
			splitCandidates(value as unknown[]).items
		)
		if (Array.isArray(applied.value))
			return {
				...applied,
				value: withBandIntents(intents, applied.value as unknown[])
			}
		/**
		 * The chain handed back something that is not a list. Every link
		 * that could do that is already refused by `validShape` and its value
		 * kept, so this is a shape no link is allowed to return arriving
		 * anyway — and the one thing that must not happen is the intents
		 * going with it: a band whose declaration is lost runs on the
		 * ranker's fallback silently. The value the chain was handed is what
		 * goes on, intents and all, and the receipt says so (U3b review S2).
		 */
		return {
			...applied,
			value,
			notes: [
				`scripts at ${seamOf(site)} (${site.slot} on ${site.port}) returned a non-list where candidates were expected — value kept, band intents kept`
			]
		}
	}

	async function fold(site: ScriptHookSite, chain: unknown, value: unknown) {
		const applications: ScriptApplicationRecord[] = []
		const record = (
			r: Omit<ScriptApplicationRecord, "phase" | "appliedBy">
		) => {
			// Where the link ran, as the seam address (PLAN-script-placement
			// D1) — the one spelling the panel, the script map and the
			// inspector share. `slot`/`port`/`phase` stay beside it for one
			// release (⏳), so a reader of an older receipt still finds them.
			const placed: ScriptApplicationRecord & {
				at: string
				slot: string
				port: string
			} = {
				...r,
				at: site.at,
				slot: site.slot,
				port: site.port,
				phase: site.phase,
				// Substrate hooks and binding-invoked interior points (18 §4e)
				// share the applier; the site says which one asked.
				appliedBy: site.origin ?? "substrate"
			}
			applications.push(placed)
		}

		const ids = (Array.isArray(chain) ? chain : []).filter(
			(v): v is number => typeof v === "number"
		)
		// The connection's guards apply whether or not the pipeline configured
		// a chain of its own (18 §4b) — an empty chain and an absent one both
		// still carry the endpoint's model knowledge.
		const conn =
			opts.connectionStopsByNode &&
			Object.hasOwn(opts.connectionStopsByNode, site.nodeKey)
				? opts.connectionStopsByNode[site.nodeKey]
				: opts.connectionStops
		const connApplies =
			!!conn?.rows.length &&
			site.accepts.includes("core:script:text/stop@1") &&
			typeof value === "string"
		if (!ids.length && !connApplies) return { value, applications }

		// Each link's time limit: the step's own `params.budgetMs` where its
		// definition declares one (the script step), else the seam default.
		const linkTimeoutMs =
			opts.budgetMsByNode?.[site.nodeKey] ?? opts.timeoutMs ?? 250

		const [typeMap, rows] = [await types(), await rowsFor(ids)]

		let current = value
		/** Verdicts, collected across every stop link for the min-reduction. */
		const verdicts: Array<{ index: number; at: number }> = []

		for (let i = 0; i < ids.length; i++) {
			const id = ids[i]!
			const row = rows.get(id)
			if (!row) {
				record({
					scriptId: id,
					name: `#${id}`,
					scriptKind: "",
					result: "skip",
					reason: "no longer exists — remove it from this chain"
				})
				continue
			}
			const base = { scriptId: id, name: row.name, scriptKind: row.typeId }
			if (!site.accepts.includes(row.typeId)) {
				record({
					...base,
					result: "skip",
					reason: "a kind this hook does not accept"
				})
				continue
			}
			if (!row.enabled) {
				record({ ...base, result: "skip", reason: "disabled" })
				continue
			}
			const type = typeMap.get(row.typeId)
			if (!type) {
				record({
					...base,
					result: "skip",
					reason: "its type is not registered on this build"
				})
				continue
			}

			// The subject: the type's first in-port is what flows through the
			// hook. Declared ins narrow what is serialized in (18 §6a — least
			// privilege at the data level); extras arrive on ctx, read-only.
			const subject = type.varsIn[0] ?? "value"
			const declaredIns = new Set(
				((row.varsIn ?? []) as string[]).length
					? ((row.varsIn ?? []) as string[])
					: type.varsIn
			)
			const vars: Record<string, unknown> = {}
			if (declaredIns.has(subject)) vars[subject] = current
			const extras: Record<string, unknown> = {}
			for (const name of siteExtrasOf(site))
				if (declaredIns.has(name)) extras[name] = await extraValue(opts, name)

			// One address for the per-link stream, whichever executor runs it,
			// so a chain replays the same whether a link is core's or a
			// plugin's. The PRNG lives inside the sandbox; only the label crosses.
			const seedLabel = `${opts.seed}:scripts:${site.nodeKey}:${site.slot}:${i}:${id}`

			// The single dispatch fork. A plugin-owned type (`transport:
			// 'process'`) runs out-of-process through the injected port; core's
			// own runs in the in-process sandbox. Both hand back one
			// `ScriptRunResult`, so everything below — verdict, inject,
			// transform — is applied identically and never learns which ran.
			let res: Awaited<ReturnType<typeof runScriptSource>>
			if (type.transport === "process") {
				if (!opts.pluginDispatch || type.ownerPluginId == null) {
					record({
						...base,
						result: "skip",
						reason: "extensions are disabled on this pub"
					})
					continue
				}
				res = await opts.pluginDispatch.runHook({
					ownerPluginId: type.ownerPluginId,
					typeId: row.typeId,
					value: declaredIns.has(subject) ? current : null,
					extras,
					seedLabel,
					nowMs: opts.nowMs,
					timeoutMs: linkTimeoutMs,
					runId: opts.runId,
					user: opts.user
				})
			} else {
				res = await runScriptSource({
					source: row.source ?? "",
					vars,
					extras,
					seedLabel,
					nowMs: opts.nowMs,
					timeoutMs: linkTimeoutMs
				})
			}

			if (!res.ok) {
				record({
					...base,
					result: "err",
					reason: res.reason,
					logs: res.logs,
					durationMs: res.durationMs
				})
				continue
			}

			if (type.semantics === "verdict") {
				const v = res.value
				if (typeof v === "number" && Number.isFinite(v)) {
					const len =
						typeof current === "string"
							? current.length
							: Number.MAX_SAFE_INTEGER
					const index = Math.max(0, Math.min(Math.floor(v), len))
					verdicts.push({ index, at: applications.length })
					record({
						...base,
						result: "ok",
						verdict: index,
						logs: res.logs,
						durationMs: res.durationMs
					})
				} else if (v === undefined) {
					record({
						...base,
						result: "ok",
						logs: res.logs,
						durationMs: res.durationMs
					})
				} else {
					record({
						...base,
						result: "err",
						reason: "a stop script returns an index, or nothing",
						logs: res.logs,
						durationMs: res.durationMs
					})
				}
				continue
			}

			// Inject — additive-only, and *positional data*, never a splice.
			// The ruling of 2026-08-23: an injection is a statement about where
			// in the rendered conversation something lands, and position
			// belongs to the template (§20). So the entries append onto
			// `context.injections`; the assemble step resolves depths to
			// message indexes beside `postHistory.targetIndex`; and the
			// template's own loop renders them — visible, movable, restylable
			// by whoever owns the template, and checkable by the corpus.
			if (type.operation === "inject") {
				if (res.value === undefined) {
					record({
						...base,
						result: "ok",
						changed: false,
						logs: res.logs,
						durationMs: res.durationMs
					})
					continue
				}
				const entries = Array.isArray(res.value) ? res.value : null
				const valid =
					entries &&
					entries.length <= 32 &&
					entries.every(
						(e: any) =>
							e &&
							typeof e === "object" &&
							["user", "system", "assistant"].includes(e.role) &&
							typeof e.content === "string" &&
							e.content.length > 0 &&
							sizeOf(e.content) <= 64 * 1024 &&
							Number.isInteger(e.depth) &&
							e.depth >= 0
					)
				if (!valid) {
					record({
						...base,
						result: "err",
						reason:
							"an inject script returns up to 32 entries of " +
							"{role: user|system|assistant, content, depth ≥ 0} — nothing was added",
						logs: res.logs,
						durationMs: res.durationMs
					})
					continue
				}
				const ctx = current as Record<string, unknown>
				current = {
					...ctx,
					injections: [
						...((ctx.injections as unknown[]) ?? []),
						...entries.map((e: any) => ({
							role: e.role,
							content: e.content,
							depth: e.depth
						}))
					]
				}
				record({
					...base,
					result: "ok",
					changed: entries.length > 0,
					logs: res.logs,
					durationMs: res.durationMs
				})
				continue
			}

			// Transform. Returning nothing is passthrough; a script whose
			// declared outs do not include the subject cannot rewrite it —
			// in-but-not-out is read-only, mechanically (18 §6a).
			if (res.value === undefined) {
				record({
					...base,
					result: "ok",
					changed: false,
					logs: res.logs,
					durationMs: res.durationMs
				})
				continue
			}
			const outs = (row.varsOut ?? []) as string[]
			if (!outs.includes(subject)) {
				record({
					...base,
					result: "ok",
					changed: false,
					reason: `declares no rewrite of '${subject}' — read-only, value kept`,
					logs: res.logs,
					durationMs: res.durationMs
				})
				continue
			}
			const shapeErr = validShape(type.content, res.value)
			if (shapeErr) {
				record({
					...base,
					result: "err",
					reason: `returned a value where ${shapeErr} — value kept`,
					logs: res.logs,
					durationMs: res.durationMs
				})
				continue
			}
			const cap = Math.max(4 * sizeOf(current), 64 * 1024)
			if (sizeOf(res.value) > cap) {
				record({
					...base,
					result: "err",
					reason: `output exceeds ${cap} bytes — value kept`,
					logs: res.logs,
					durationMs: res.durationMs
				})
				continue
			}
			const changed =
				typeof res.value === "string" && typeof current === "string"
					? res.value !== current
					: JSON.stringify(res.value) !== JSON.stringify(current)
			current = res.value
			record({
				...base,
				result: "ok",
				changed,
				logs: res.logs,
				durationMs: res.durationMs
			})
		}

		// The connection's own stop guards join here (18 §4b): every pipeline
		// running against the connection inherits them with no wiring — the
		// plugin author never knew the model echoes names, and their pipeline
		// doesn't suffer it. Only at hooks that accept `text/stop`, only rows
		// of that type, each recorded with `via` so the receipt names the side
		// that supplied the guard (18 §4c).
		if (
			conn?.rows.length &&
			site.accepts.includes("core:script:text/stop@1") &&
			typeof current === "string"
		) {
			for (let i = 0; i < conn.rows.length; i++) {
				const row = conn.rows[i]!
				// `via` says which SIDE supplied the guard (18 §4c), and the
				// side is what the receipt reader needs; WHICH connection it
				// was is identity. Receipts are admin-only today
				// (`receiptsAdminOnly`, `sockets/pipelines.ts`) — a member
				// sees only the progress card's explanation — but the side
				// still stays in the string and the name in `connectionName`,
				// a key `withoutConnectionIdentity` removes, so the record is
				// safe on any surface a receipt may yet reach.
				const base = {
					scriptId: row.id,
					name: row.name,
					scriptKind: row.typeId,
					via: "connection",
					connectionName: conn.connectionName
				}
				if (row.typeId !== "core:script:text/stop@1") {
					record({
						...base,
						result: "skip",
						reason: "not a stop script — how did it get attached?"
					})
					continue
				}
				if (!row.enabled) {
					record({ ...base, result: "skip", reason: "disabled" })
					continue
				}
				const declaredIns = new Set(
					(row.varsIn ?? []).length ? row.varsIn : ["text"]
				)
				const vars: Record<string, unknown> = {}
				if (declaredIns.has("text")) vars.text = current
				const extras: Record<string, unknown> = {}
				for (const name of site.extras)
					if (declaredIns.has(name))
						extras[name] = (opts.extras ?? {})[name] ?? null

				const res = await runScriptSource({
					source: row.source ?? "",
					vars,
					extras,
					seedLabel: `${opts.seed}:scripts:connection:${conn.connectionId}:${i}:${row.id}`,
					nowMs: opts.nowMs,
					timeoutMs: linkTimeoutMs
				})
				if (!res.ok) {
					record({
						...base,
						result: "err",
						reason: res.reason,
						logs: res.logs,
						durationMs: res.durationMs
					})
					continue
				}
				const v = res.value
				if (typeof v === "number" && Number.isFinite(v)) {
					const index = Math.max(
						0,
						Math.min(Math.floor(v), current.length)
					)
					verdicts.push({ index, at: applications.length })
					record({
						...base,
						result: "ok",
						verdict: index,
						logs: res.logs,
						durationMs: res.durationMs
					})
				} else if (v === undefined) {
					record({
						...base,
						result: "ok",
						logs: res.logs,
						durationMs: res.durationMs
					})
				} else {
					record({
						...base,
						result: "err",
						reason: "a stop script returns an index, or nothing",
						logs: res.logs,
						durationMs: res.durationMs
					})
				}
			}
		}

		// The min-reduction (18 §5): earliest verdict wins, marked so the
		// receipt answers "why did my reply cut off" from a row (S4).
		if (verdicts.length && typeof current === "string") {
			const winner = verdicts.reduce((a, b) =>
				b.index < a.index ? b : a
			)
			applications[winner.at]!.won = true
			current = current.slice(0, winner.index)
		}

		const broken =
			site.definitionId === SCRIPT_STEP_DEFINITION
				? applications.find((a) => a.result === "err")
				: undefined
		if (broken)
			return {
				value: current,
				applications,
				halt: { reason: `the script '${broken.name}' failed: ${broken.reason ?? "no reason given"}` }
			}
		return { value: current, applications }
	}
}

/**
 * The values for the write hook's declared extras, read once per run.
 *
 * Best-effort on purpose: extras are nullable in the contract and a script
 * must tolerate absence — a failed lookup costs the extras, never the turn.
 *
 * ## The new-name fact (ruling 2026-09-07)
 *
 * `speakerName`, `speakerCharacterId` and `speakerIsKnown` are what
 * `core:inlet/side-character-turn@1` declares on its scripts hook, and this is
 * where they get values. `speakerIsKnown: false` means a free-form name matched
 * nothing in the session's lorebook — the fact a script needs to offer adding
 * them. Core supplies the fact and the hook and stops there: it does not
 * suggest, notify, or write.
 *
 * ⚠ **Through the applier, not beside it.** The extras reach a link the same
 * way every other extra does — `site.extras` narrows what is serialized, the
 * one dispatch fork routes core scripts and extension hooks alike, and both
 * hand back one `ScriptRunResult`. There is deliberately no second path from
 * here to a script.
 *
 * The speaker is passed in rather than looked up: the trigger resolved it once,
 * before the run, and re-deriving "does the lorebook know this name" here would
 * be a second implementation of the rule free to disagree with the first.
 */
export async function scriptExtras(
	db: Db,
	scope: {
		sessionId?: number
		currentCharacterId?: number | null
		speaker?: {
			name: string
			characterId: number | null
			known: boolean
		} | null
		/**
		 * The settings document (PLAN-turn-order §4.12, way 3): every
		 * script point declares `session` as an extra, and this is its
		 * value — resolved once by `runSpec`, never re-read here.
		 */
		session?: SessionSettingsV1 | null
	}
): Promise<Record<string, unknown>> {
	const out: Record<string, unknown> = {}
	if (scope.session) out.session = scope.session
	if (scope.speaker) {
		out.speakerName = scope.speaker.name
		out.speakerCharacterId = scope.speaker.characterId
		out.speakerIsKnown = scope.speaker.known
	}
	try {
		// The cast member's name, when the trigger did not already name a
		// speaker. Ordered this way rather than the reverse because a
		// side-character turn's speaker is the trigger's, and a free-form name
		// has no row to look up at all — reading the character row second would
		// overwrite a typed name with whoever the scope happened to carry.
		//
		// Names are the cast member's own (seat-cast S2): the member the seat
		// seats, read over the card the seat holds. The plain name, never the
		// nickname-first form the prompt shows.
		const speakerId =
			scope.currentCharacterId != null && out.speakerName == null
				? scope.currentCharacterId
				: null
		// One card read serves the speaker and the seated cast. A failed
		// seat read costs the cast, never the speaker's name.
		let rows: { castMemberId: number | null; id: number }[] | undefined
		let seatReadFailed = false
		if (scope.sessionId != null) {
			try {
				rows = await db
					.select({
						castMemberId: schema.sessionCharacters.castMemberId,
						id: schema.characters.id
					})
					.from(schema.sessionCharacters)
					.innerJoin(
						schema.characters,
						eq(
							schema.sessionCharacters.characterId,
							schema.characters.id
						)
					)
					.where(eq(schema.sessionCharacters.sessionId, scope.sessionId))
			} catch {
				seatReadFailed = true
			}
		}
		const cards = await cardsNow(db, [
			...(speakerId != null ? [speakerId] : []),
			...(rows ?? []).map((r) => r.id)
		])
		if (speakerId != null) {
			const card = cards.get(speakerId)
			const read =
				scope.sessionId == null || !card
					? card
					: (await cardsAsSeatsRead(db, scope.sessionId, [card]))[0]
			const shown = read?.name ?? ""
			if (shown) out.speakerName = shown
		}
		if (scope.sessionId != null && rows && !seatReadFailed) {
			const seats = await seatCardsAsRead(
				db,
				scope.sessionId,
				rows.flatMap((r) => {
					const card = cards.get(r.id)
					return card
						? [{ castMemberId: r.castMemberId, character: card }]
						: []
				})
			)
			out.castNames = seats
				.map((r) => (r.character as { name: string }).name)
				.filter(Boolean)
		}
	} catch {
		// Extras are conveniences; the turn is not.
	}
	return out
}

/**
 * The run's connection and its stop guards, by the one rule the runtime uses:
 * the step's configured connection (tier 2) over the instance's registered
 * `text->text` default — the same resolution dispatch makes for the generate
 * step. Until 2026-10-10 this passed no tier 2, so a configuration naming
 * another connection for the reply step ran under the DEFAULT's guards. Best-effort like `scriptExtras`: no default,
 * no rows, or a failed read means no guards, never a failed turn.
 *
 * ⚠ It read `system_settings.default_connection_id` directly until 0181, which
 * is why this docblock named a column. `connection_defaults` is the only store
 * now, and the read goes through `resolveCapabilityTarget` rather than the table
 * so this and the generate step cannot end up guarding different connections —
 * a stop guard attached to the connection the run is NOT using is worse than no
 * guard, because the receipt says a guard was in play.
 */
export async function connectionStopsFor(
	db: Db,
	/**
	 * What the pipeline's configuration selected for the step the guards
	 * join — the same tier-2 candidate `dispatch.ts` hands the resolver for
	 * that step (`connectionId`/`connectionModelId` off its `connection`
	 * slot). Absent or null: the instance default, as before.
	 */
	pipelineConfig?: {
		connectionId?: number | null
		connectionModelId?: number | null
	} | null
): Promise<ConnectionStops | undefined> {
	try {
		const { resolveCapabilityTarget, TEXT_CAPABILITY } = await import(
			"$lib/server/connections/capabilityTarget"
		)
		const target = await resolveCapabilityTarget(db, {
			capability: TEXT_CAPABILITY,
			// Only when the configuration named something: a lookup with no
			// tier 2 is the instance default's, as it always was.
			...(pipelineConfig &&
			(pipelineConfig.connectionId != null ||
				pipelineConfig.connectionModelId != null)
				? {
						pipelineConfig: {
							connectionId: pipelineConfig.connectionId ?? null,
							connectionModelId: pipelineConfig.connectionModelId ?? null
						}
					}
				: {})
		})
		// The refusal sentence is deliberately dropped rather than surfaced.
		// Nothing here is the run: the turn fails (or doesn't) at dispatch, with
		// that same sentence, and raising it from a guard lookup would report a
		// missing default twice and from the wrong place.
		if (!target.ok) return undefined
		const conn = target.connection
		const { listConnectionScripts } = await import(
			"$lib/server/pipelines/entities/scripts"
		)
		const rows = await listConnectionScripts(db, conn.id)
		if (!rows.length) return undefined
		return {
			connectionId: conn.id,
			connectionName: conn.name,
			rows: rows.map((r) => ({
				id: r.id,
				name: r.name,
				typeId: r.typeId,
				enabled: r.enabled,
				source: r.source,
				varsIn: r.varsIn
			}))
		}
	} catch {
		return undefined
	}
}

/**
 * The kill switch (18 §10). Off means the host supplies no engine at all —
 * every spec runs exactly as before scripts existed, chains and attachments
 * kept in place, waiting. Default on: nothing executes until an admin authors
 * or imports a script, so the switch is a recovery lever rather than a gate.
 */
export async function scriptsEnabledFor(db: Db): Promise<boolean> {
	try {
		const [settings] = await db
			.select({ scriptsEnabled: schema.systemSettings.scriptsEnabled })
			.from(schema.systemSettings)
			.where(eq(schema.systemSettings.id, 1))
			.limit(1)
		return settings?.scriptsEnabled !== false
	} catch {
		return true
	}
}
