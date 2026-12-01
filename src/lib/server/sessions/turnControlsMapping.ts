/**
 * The one reading of a session's turn-order choice in the stored shapes that
 * came before turn order options: a session-scope rebind of its genre's
 * turn-order strategy node, and the genre field `turnMode`. The reader in
 * `registrations/resolve.ts`, the importers and the create path all read an old
 * shape through `turnOrderOfOldShape`, so no session changes behaviour.
 * The stored-data pass (`pipelines/boot/turnControlsPass.ts`) rewrites every
 * old shape it can into the new ones.
 *
 * `turnOrderOfOldShape` is pure. Below it are the readers of the stored old
 * shapes (⏳ transitional: they stay for what the pass leaves by rule — a
 * session whose reading the new shapes cannot reproduce, named in its report,
 * and a plugin preset's `turnMode` and swaps, which `registrations/project.ts`
 * does not yet map). An old Manual turn order runs the default
 * option, and its other half is Auto-advance off: `autoAdvanceOf` is the one
 * reading of Auto-advance in either shape, and `oldManualOf` says whether a
 * session is on the old Manual.
 */
import { and, eq, inArray } from "drizzle-orm"
import { CORE_EVENTS, eventIdOf, registrationKeyOf } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"

/** One turn order option as the mapping sees it: its registration key and the strategy definition its pipeline runs. */
export interface TurnOrderOptionStrategy {
	key: string
	strategy: string
}

/** A session's turn-order choice in the stored shapes before turn order options. */
export interface OldTurnOrderShape {
	rebind?: string | null
	turnMode?: unknown
}

/** What an old shape means now: the option to run (null = the default), and whether the session is on Manual. */
export interface MappedTurnOrder {
	option: string | null
	manual: boolean
}

const ORACLE = "core:oracle/turn-advise"
const MANUAL = ["core:task/turn-manual", "core:task/turn-none"]
const ROUND_ROBIN = ["core:task/turn-round-robin", "core:task/turn-scripted"]

/** A definition id without any trailing `@<n>` version. */
const bare = (id: string): string => id.replace(/(@\d+)+$/, "")

/**
 * Rules in order: the model path wins over any rebind; Manual and `turn-none`
 * are Manual; round robin and Scripted (with no script) are the default; any
 * other rebind is the option that runs that strategy, else the default.
 */
export function turnOrderOfOldShape(
	old: OldTurnOrderShape,
	options: readonly TurnOrderOptionStrategy[]
): MappedTurnOrder {
	const byStrategy = (strategy: string) => options.find((o) => bare(o.strategy) === strategy)
	if (old.turnMode === "model") {
		const advise = byStrategy(ORACLE)
		if (advise) return { option: advise.key, manual: false }
	}
	const rebind = typeof old.rebind === "string" && old.rebind ? bare(old.rebind) : null
	if (!rebind) return { option: null, manual: false }
	if (MANUAL.includes(rebind)) return { option: null, manual: true }
	if (ROUND_ROBIN.includes(rebind)) return { option: null, manual: false }
	return { option: byStrategy(rebind)?.key ?? null, manual: false }
}

// ── Auto-advance: the switch and how far it runs ────────────────────────────

/** How far Auto-advance runs once it is on: the next turn, or the whole round. */
export type AutoAdvanceRuns = "next" | "round"

/** A session's Auto-advance as the reader sees it: the switch, and how far it runs (null: the genre states no extent). */
export interface AutoAdvanceSetting {
	on: boolean
	runs: AutoAdvanceRuns | null
}

/**
 * The one reading of Auto-advance, in the stored shape (`autoAdvance` a
 * boolean, `autoAdvanceRuns` how far) and in ⏳ the old one (`autoAdvance` one
 * of `off` · `next` · `round`), over the cascaded values. Rules in order: an
 * old string `next` or `round` is on and says how far, over any
 * `autoAdvanceRuns`; `true` is on and `autoAdvanceRuns` says how far; anything
 * else (`off`, `false`, nothing: a genre that does not declare the switch) is
 * off. An old Manual turn order (`manual`) is off whatever the value says.
 * ⏳ The string branch stays for a plugin preset's settings (projected as
 * declared; the stored-data pass never touches plugin rows) and for a session
 * the pass leaves with its own string.
 */
export function autoAdvanceOf(value: unknown, runs: unknown, opts: { manual?: boolean } = {}): AutoAdvanceSetting {
	if (value === "next" || value === "round") return { on: !opts.manual, runs: value }
	const extent = runs === "next" || runs === "round" ? runs : null
	return { on: value === true && !opts.manual, runs: extent }
}

/**
 * A stored layer's Auto-advance in the old shape written in the new one, through `autoAdvanceOf`: `autoAdvance`
 * `off` · `next` · `round` (a plain value, or a preset's `{ value, lock?, askAtStart? }`) becomes the switch, and
 * `next` / `round` also becomes `autoAdvanceRuns` at the same layer, locked when the switch was. Where the genre
 * pins its extent (`runsDeclared` false), the extent is not written, and an old extent that differs from the
 * pinned one (`pinnedRuns`) cannot be said: null. Null too when the record holds no old string. Never mutates.
 */
export function autoAdvanceInNewShape(
	record: Readonly<Record<string, unknown>>,
	opts: { runsDeclared: boolean; pinnedRuns?: unknown }
): Record<string, unknown> | null {
	const raw = record.autoAdvance
	const wrapper = !!raw && typeof raw === "object" && !Array.isArray(raw) && "value" in raw
	const wrapped = wrapper ? (raw as Record<string, unknown>) : null
	const v = wrapped ? wrapped.value : raw
	if (v !== "off" && v !== "next" && v !== "round") return null
	const s = autoAdvanceOf(v, undefined)
	if (s.on && !opts.runsDeclared && opts.pinnedRuns !== s.runs) return null
	const lock = wrapped?.lock === true
	const askAtStart = wrapped?.askAtStart === true
	const out: Record<string, unknown> = { ...record }
	out.autoAdvance =
		lock || askAtStart
			? { value: s.on, ...(lock ? { lock: true } : {}), ...(askAtStart ? { askAtStart: true } : {}) }
			: s.on
	if (s.on && opts.runsDeclared) out.autoAdvanceRuns = lock ? { value: s.runs, lock: true } : s.runs
	return out
}

// ── ⏳ Readers of the stored old shapes ─────────────────────────────────────

/** The one turn order a genre registers: its default option's spec id, and every option it offers. */
export interface TurnOrderChoices {
	genre: { id: string; shape?: unknown }
	spec: string
	options: ReadonlyArray<{ spec: string; strategy: string }>
}

/**
 * A genre's turn order handle, from the catalogue's declaration (in memory:
 * no statement), or null for a genre with none.
 */
export async function turnOrderChoicesOf(genreId: string): Promise<TurnOrderChoices | null> {
	const { TURN_ORDER_BY_GENRE } = await import("@serene-pub/core-catalog")
	return TURN_ORDER_BY_GENRE.find((t) => t.genre.id === genreId) ?? null
}

/**
 * ⏳ The node keys an old strategy rebind sits at on the handle's `spec`, in
 * the order they are read: the rules strategy of the options' pipelines, then
 * the one the retired pipelines carried.
 */
export const OLD_STRATEGY_NODES = ["decide.rules.strategy", "strategy"] as const

/** ⏳ The old turn-order values' node keys an option reads, and the one renamed for the model option. */
const OLD_VALUE_NODES = ["pool", "mentioned", "voices", "unprompted", "history"] as const
const OLD_ADVISE_NODE = "decide.model.advise"

/**
 * ⏳ The old shapes of one session's turn order: its session-scope rebind of
 * the handle's strategy node (one select, joined on the spec's slug) and the
 * genre field `turnMode` (the one cascade, only when the genre declares it).
 * Read only for a session that stored no option, in a genre with more than
 * one option. Still needed for the sessions the stored-data pass leaves and
 * lists, and for a `turnMode` a plugin preset declares.
 */
export async function oldTurnOrderShapeOf(
	db: Db,
	opts: {
		sessionId: number
		session: { genreId: string | null; presetId: number | null; genreFields: unknown }
		handle: TurnOrderChoices
	}
): Promise<OldTurnOrderShape> {
	const rows = await db
		.select({ nodeKey: schema.pipelineNodeRebinds.nodeKey, definitionId: schema.pipelineNodeRebinds.definitionId })
		.from(schema.pipelineNodeRebinds)
		.innerJoin(schema.pipelineSpecs, eq(schema.pipelineSpecs.id, schema.pipelineNodeRebinds.specId))
		.where(
			and(
				eq(schema.pipelineSpecs.slug, opts.handle.spec),
				eq(schema.pipelineNodeRebinds.scopeKind, "session"),
				eq(schema.pipelineNodeRebinds.scopeId, opts.sessionId),
				inArray(schema.pipelineNodeRebinds.nodeKey, [...OLD_STRATEGY_NODES])
			)
		)
	const rebind = OLD_STRATEGY_NODES.map((n) => rows.find((r) => r.nodeKey === n)?.definitionId).find(Boolean) ?? null
	let turnMode: unknown
	if (opts.handle.options.some((o) => bare(o.strategy) === ORACLE)) {
		const { cascadeSessionFields } = await import("$lib/server/pipelines/entities/sessionGenres")
		turnMode = (await cascadeSessionFields(db, opts.session, { shape: { fields: { turnMode: OLD_TURN_MODE_FIELD } } } as never))
			.turnMode
	}
	return { rebind, turnMode }
}

/**
 * ⏳ The genre field `turnMode` as the cascade read it while a genre declared
 * it: an owner's enum, `rules` by default. Read only by `oldTurnOrderShapeOf`,
 * so a stored `turnMode` still cascades as it did (a lock above the session
 * wins; the session's value over the preset's and the genre's).
 */
export const OLD_TURN_MODE_FIELD = { type: "enum", of: ["rules", "model"], default: "rules", reach: "owner" } as const

/**
 * ⏳ Is the session on the old Manual turn order? Its session-scope rebind of
 * the genre's turn-order strategy node is Manual or `turn-none`, it stored no
 * turn order option, it is not on the model path, and its own row states no
 * Auto-advance in the stored shape (a boolean the session wrote is its switch).
 * `pipelines` is the settings document's (`resolveSessionSettings`): with it, a
 * session with no Manual rebind costs no statement and one with it reads its
 * row; without it, the row and the rebind are read. Still needed: a Manual
 * session under a locked Auto-advance that the stored-data pass cannot
 * convert (its column would bypass `dropped` old rows, or its own string
 * cannot be said) keeps its Manual rebind, and reads off through this.
 */
export async function oldManualOf(
	db: Db,
	opts: {
		sessionId: number
		genreId: string
		pipelines?: Readonly<Record<string, { rebinds?: Readonly<Record<string, string>> } | undefined>>
	}
): Promise<boolean> {
	const handle = await turnOrderChoicesOf(opts.genreId)
	if (!handle) return false
	if (opts.pipelines) {
		const rebinds = opts.pipelines[handle.spec]?.rebinds ?? {}
		const rebind = OLD_STRATEGY_NODES.map((n) => rebinds[n]).find(Boolean)
		if (!rebind || !MANUAL.includes(bare(rebind))) return false
	}
	const [row] = await db
		.select({
			turnOrderOption: schema.sessions.turnOrderOption,
			genreId: schema.sessions.genreId,
			presetId: schema.sessions.presetId,
			genreFields: schema.sessions.genreFields
		})
		.from(schema.sessions)
		.where(eq(schema.sessions.id, opts.sessionId))
		.limit(1)
	if (!row || row.turnOrderOption) return false
	if (typeof (row.genreFields as Record<string, unknown> | null)?.autoAdvance === "boolean") return false
	const shape = await oldTurnOrderShapeOf(db, { sessionId: opts.sessionId, session: row, handle })
	return turnOrderOfOldShape(
		shape,
		handle.options.map((o) => ({ key: o.spec, strategy: o.strategy }))
	).manual
}

/**
 * ⏳ Did a layer drop the old turn-order registration of the ask's cause? The
 * old key is `<the cause's trigger key>→<the handle's spec key>`; a `dropped`
 * row at it in the session's or the preset's rows had switched the turn order
 * off for that event. Still needed: the stored-data pass counts these rows
 * and never deletes them (the new shape cannot say them).
 */
export function droppedOldTurnOrder(
	layers: ReadonlyArray<ReadonlyArray<{ key: string; dropped: boolean }>>,
	handle: Pick<TurnOrderChoices, "spec">,
	asked: string
): boolean {
	const key = registrationKeyOf({ family: "event", event: asked }, handle.spec)
	return layers.some((rows) => rows.some((r) => r.dropped && r.key === key))
}

/**
 * ⏳ A layer's values written under the per-event turn-order keys, as the
 * option's own values: the first non-dropped row at `<event key>→<the
 * handle's spec key>` (any event but the ask — the settings form wrote them
 * equal, A9) that states values, its node keys `pool`, `mentioned`, `voices`,
 * `unprompted`, `history` kept, and `decide.model.advise` read as `advise` for
 * the model option. In memory, over rows already read.
 */
export function oldTurnOrderValues(
	rows: ReadonlyArray<{ key: string; dropped: boolean; values: unknown }>,
	opts: { handle: Pick<TurnOrderChoices, "spec">; ownKey: string; advise: boolean }
): Record<string, Record<string, unknown>> | null {
	const suffix = registrationKeyOf({ family: "event", event: "core:event/x@1" }, opts.handle.spec).replace(/^[^→]*/, "")
	const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
	// The ask's key at the handle's spec is the default option's own key in the stored shape: another option never reads it.
	const askKey = registrationKeyOf({ family: "event", event: eventIdOf(CORE_EVENTS.turnOrderAsked) }, opts.handle.spec)
	for (const row of rows) {
		if (row.dropped || row.key === opts.ownKey || row.key === askKey || !row.key.endsWith(suffix) || row.key.includes("#")) continue
		if (!plain(row.values)) continue
		const out: Record<string, Record<string, unknown>> = {}
		for (const node of OLD_VALUE_NODES) if (plain(row.values[node])) out[node] = row.values[node]
		if (opts.advise && plain(row.values[OLD_ADVISE_NODE])) out.advise = row.values[OLD_ADVISE_NODE]
		if (Object.keys(out).length) return out
	}
	return null
}
