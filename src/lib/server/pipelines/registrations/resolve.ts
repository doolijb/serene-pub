/**
 * 🚧 **The one resolver** (PLAN-layering D7, R2, R24, R33, A11; 2026-10-20):
 * which registrations a session has — the genre's defaults ⊕ its preset's
 * changes ⊕ its own rows, merged by the SDK's pure `effectiveRegistrations`,
 * read here from the `registrations` table and judged against what this
 * instance has published.
 *
 * It replaces the bindings resolvers (`resolveSessionEventVerdict`,
 * `resolveSubjectVerdict`'s layers), the action layering (`listSessionFunctions`,
 * `presetActionsFor`, the companion rule), the preset's bindings and the
 * pub-level rows (R33, retired). Those names survive as thin readers of this
 * one answer, so every caller asks the same question of the same rows.
 *
 * ## A registration that does not resolve falls back, out loud
 *
 * The 2026-09-10 ruling stands (A11): an upgrade or an uninstall must never
 * stop a session working. A registration whose pipeline is not published here
 * is **stale**: it is left out, and on an event the layer below answers in
 * its place — the genre's defaults under a preset's registration, the
 * preset's under a session's. A preset's stale registration is reported as a
 * `PresetFallback` (the receipt, the session banner, the boot's
 * `session_preset_notices`, the admin list all say it). 🚧 A registration
 * the registration door's last re-check found broken (A11 — fit, values or
 * envoys, `fit.ts`) is left out the same way, its sentence the door's; the
 * check itself runs at boot and on install, update, disable and publish,
 * never here.
 *
 * ## Many per event (R24)
 *
 * An event may carry several registrations: each runs, in `order` then key,
 * each its own run, when its `when` holds over the session's published values
 * (`evaluateCondition`, R31 — absent is always). `registrationsOn` answers
 * which run and which were skipped.
 *
 * ## Cached
 *
 * Per database handle and session, until anything it read changes: a
 * registrations write, a preset or session preset change, a spec published
 * or withdrawn (`invalidateRegistrations`), or the session's preset pointer
 * moving (read on every call — the one query a hit costs). Off under Vitest
 * unless a test asks for it (`setRegistrationCacheEnabled`), so a fixture
 * written straight to the tables is always what resolves.
 */
import { STANDARD_GENRE_ID } from "$lib/shared/sessions/standardGenre"
import {
	CORE_EVENTS,
	coreCadences,
	effectiveRegistrations as mergeRegistrations,
	effectiveRoutineGroups,
	eventById,
	eventIdOf,
	evaluateCondition,
	type CadenceRef,
	type ConditionDecl,
	type EffectiveRegistration,
	type RegistrationDecl,
	type RoutineCaps,
	type RoutineGroupDecl
} from "@serene-pub/sdk"
import { and, eq, inArray, or } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { ADMIN_PRESET_ORIGINS } from "$lib/server/pipelines/registrations/presetRows"
import {
	baseKeyOf,
	declOfRow,
	presetChangesOfRows,
	registers,
	registrationScopeWhere,
	sessionRowsOf,
	type RegistrationRow
} from "$lib/server/pipelines/registrations/rows"
import {
	genreLayerGroups,
	presetGroupChangesOfRows,
	routineGroupScopeWhere,
	sessionGroupChangesOfRows,
	type RoutineGroupRow
} from "$lib/server/pipelines/registrations/groupRows"
import { brokenReason } from "$lib/server/pipelines/registrations/fit"
import { declaredGenreDefaults } from "$lib/server/pipelines/registrations/genreDefaults"

/**
 * A preset registration that does not resolve, in the shape every surface
 * repeats it in (the receipt, the banner, the notice, the admin list).
 */
export interface PresetFallback {
	presetId: number
	/** The preset's name, because that is what an administrator recognises. */
	preset: string
	event: string
	/** The pipeline the preset still names. */
	bound: string
	/** Why it does not resolve, as a sentence. */
	reason: string
}

/** A registration left out because its pipeline is not published here. */
export interface StaleRegistration {
	registration: EffectiveRegistration
	reason: string
	/** What answers its event instead, when it was on an event; null = nothing serves. */
	fallback: string | null
}

/**
 * Who brought a turn order option into a session: the genre itself (whatever
 * that genre's origin, a genre made on this pub included), a plugin (its id,
 * never shown), or this pub (an administrator's preset row only). The layer
 * that first offers the option decides. It names no one for a reader; the
 * settings form turns it into a heading.
 */
export type TurnOrderOptionBringer = { by: "genre" } | { by: "plugin"; pluginId: string } | { by: "pub" }

/**
 * The bringer of the option `key`, read from the stored rows, lowest layer
 * first: the genre's registering row (origin `package:<id>` is a plugin, any
 * other the genre), else the preset's (an administrator's origins are this
 * pub, any other the genre), else the genre. Pure; it reads no table.
 */
export function turnOrderOptionBringerOf(rows: SessionRegistrations["rows"], key: string): TurnOrderOptionBringer {
	const genre = rows.genre.find((r) => r.key === key && registers(r))
	if (genre) {
		if (genre.origin.startsWith("package:")) return { by: "plugin", pluginId: genre.origin.slice("package:".length) }
		return { by: "genre" }
	}
	const preset = rows.preset.find((r) => r.key === key && registers(r))
	if (preset) return (ADMIN_PRESET_ORIGINS as readonly string[]).includes(preset.origin) ? { by: "pub" } : { by: "genre" }
	return { by: "genre" }
}

/** What one session runs, with where each registration came from. */
export interface SessionRegistrations {
	sessionId: number
	genreId: string
	presetId: number | null
	presetName: string | null
	/** genre ⊕ preset ⊕ session — what runs. Published pipelines only; ordered (R24). */
	effective: EffectiveRegistration[]
	/** genre ⊕ preset — what the preset offers, before the session's own rows. */
	offered: EffectiveRegistration[]
	/** The genre's defaults alone. */
	defaults: EffectiveRegistration[]
	/** The rows each layer holds, as stored. */
	rows: { genre: RegistrationRow[]; preset: RegistrationRow[]; session: RegistrationRow[] }
	/** Every registration left out as stale, across the three merges. */
	stale: StaleRegistration[]
	/** The preset's stale event registrations, said out loud. */
	fallbacks: PresetFallback[]
	/** The option the session stored on a runs-one event, as its row said at the latest read. */
	turnOrderOption?: string | null
}

/** The sentence a stale registration carries — the one the bindings' refusal said. */
export const unpublishedReason = (slug: string): string =>
	`'${slug}' is not published on this pub — it was removed, retired, or never installed here.`

const byOrder = (a: EffectiveRegistration, b: EffectiveRegistration) =>
	(a.order ?? 0) - (b.order ?? 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)

const eventOfReg = (r: RegistrationDecl): string | null =>
	r.trigger.family === "event" ? r.trigger.event : null

/** The spec ids among `slugs` whose active version is published. */
export async function publishedSpecs(db: Db, slugs: Iterable<string>): Promise<Set<string>> {
	const list = [...new Set(slugs)].filter(Boolean)
	if (!list.length) return new Set()
	const rows = await db
		.select({
			slug: schema.pipelineSpecs.slug,
			activeVersionId: schema.pipelineSpecs.activeVersionId,
			versionId: schema.pipelineSpecVersions.id,
			status: schema.pipelineSpecVersions.status
		})
		.from(schema.pipelineSpecs)
		.innerJoin(
			schema.pipelineSpecVersions,
			eq(schema.pipelineSpecVersions.id, schema.pipelineSpecs.activeVersionId)
		)
		.where(inArray(schema.pipelineSpecs.slug, list))
	return new Set(
		rows
			.filter((r) => r.activeVersionId === r.versionId && r.status === "published")
			.map((r) => r.slug)
	)
}

/**
 * One merge, judged: the published registrations, and for a stale one on an
 * event the layer `below`'s registrations on that event in its place (unless
 * another registration on the event still answers).
 */
function judged(
	list: readonly EffectiveRegistration[],
	below: readonly EffectiveRegistration[] | null,
	published: ReadonlySet<string>,
	stale: StaleRegistration[],
	broken: (r: EffectiveRegistration) => string | null = () => null
): EffectiveRegistration[] {
	// 🚧 A11: a registration the last fit check found broken is left out
	// exactly as an unpublished one is, its sentence the door's.
	const fits = (r: EffectiveRegistration) => published.has(r.pipeline) && !broken(r)
	const out = list.filter(fits)
	for (const r of list) {
		if (fits(r)) continue
		const event = eventOfReg(r)
		let fallback: string | null = null
		if (event && below && !out.some((x) => eventOfReg(x) === event)) {
			const subs = below.filter(
				(b) => eventOfReg(b) === event && published.has(b.pipeline) && !out.some((o) => o.key === b.key)
			)
			out.push(...subs)
			fallback = subs[0]?.pipeline ?? null
		} else if (event) {
			fallback = out.find((x) => eventOfReg(x) === event)?.pipeline ?? null
		}
		if (!stale.some((s) => s.registration.key === r.key))
			stale.push({
				registration: r,
				reason: (published.has(r.pipeline) ? broken(r) : null) ?? unpublishedReason(r.pipeline),
				fallback
			})
	}
	return out.sort(byOrder)
}

/**
 * 🚧 The one cadence swap an owner may make (R52, 2026-10-21; lane F1): a
 * routine that runs **after each turn** or **after each round** runs on
 * whichever of the two its session picks — "When it runs" on the routine's
 * row (Story's reckoning: default after each round). Any other cadence change
 * is a different registration (A8) or an administrator's options (R36).
 */
export const TURN_OR_ROUND_CADENCES: readonly string[] = Object.freeze([
	coreCadences.afterEachTurn.id,
	coreCadences.afterEachRound.id
])

/**
 * 🚧 A session's change of a routine's cadence: a change row whose
 * `cadence_options` is set merges over the effective routine's options
 * (R36: an administrator, in their own session), and one whose `trigger_ref`
 * names the other of after-each-turn / after-each-round runs it on that one
 * (R52, `TURN_OR_ROUND_CADENCES`) — either way the registration's identity
 * (its key, A8) is unchanged, so its values and its queue survive.
 */
export function withSessionCadences(
	effective: EffectiveRegistration[],
	sessionRows: readonly RegistrationRow[]
): EffectiveRegistration[] {
	const changed = sessionRows.filter((r) => !r.dropped && !r.triggerFamily && (r.cadenceOptions || r.triggerRef))
	if (!changed.length) return effective
	return effective.map((r) => {
		const row = r.trigger.family === "routine" ? changed.find((c) => c.key === r.key) : undefined
		if (!row || r.trigger.family !== "routine") return r
		return {
			...r,
			trigger: { family: "routine", cadence: sessionCadenceOf(r.trigger.cadence, row.triggerRef, row.cadenceOptions) }
		} as EffectiveRegistration
	})
}

/**
 * The cadence a session's change gives a routine or a routine group: `swapTo`
 * names the other of after-each-turn / after-each-round (the only swap,
 * `TURN_OR_ROUND_CADENCES`; any other id is ignored) and starts from no
 * options (the two take none); `options` merge over the result. The one rule
 * for a routine's change row and a group's session row.
 */
export function sessionCadenceOf(
	cadence: CadenceRef,
	swapTo: string | null | undefined,
	options: Record<string, unknown> | null | undefined
): CadenceRef {
	const swap =
		swapTo &&
		swapTo !== cadence.id &&
		TURN_OR_ROUND_CADENCES.includes(swapTo) &&
		TURN_OR_ROUND_CADENCES.includes(cadence.id)
			? swapTo
			: null
	return Object.freeze({
		id: swap ?? cadence.id,
		// The two take no options: a swap starts from none.
		options: Object.freeze({
			...(swap ? {} : cadence.options),
			...(options ?? {})
		})
	}) as CadenceRef
}

/**
 * The effective routine groups of three layers' rows, by the SDK's rule
 * (`effectiveRoutineGroups`): the genre's declarations with its `admin:`
 * changes, the preset's changes then its declarations, then a session's
 * other fields; a session row that states a cadence swap or options gets them
 * by `sessionCadenceOf`, as a routine's change row does. An administrator
 * changes a preset's routine group by duplicating the preset (RGN8). Pure.
 */
export function mergeGroupLayers(rows: {
	genre: readonly RoutineGroupRow[]
	preset: readonly RoutineGroupRow[]
	session: readonly RoutineGroupRow[]
}): ReturnType<typeof effectiveRoutineGroups> {
	const groups = effectiveRoutineGroups(
		genreLayerGroups(rows.genre),
		presetGroupChangesOfRows(rows.preset),
		sessionGroupChangesOfRows(rows.session)
	)
	return groups.map((g) => {
		const row = rows.session.find((r) => baseKeyOf(r.key) === g.key && (r.cadenceId || r.cadenceOptions))
		return row
			? { ...g, cadence: sessionCadenceOf(g.cadence, row.cadenceId, row.cadenceOptions) }
			: g
	})
}

/**
 * The one function that gives a session's effective routine groups: the
 * genre's, a preset's and the session's own layers, merged by
 * `mergeGroupLayers`. Null when the session does not exist. Cached per
 * database handle and session like `effectiveRegistrations` (same
 * generation, same switch), valid while the session's genre and preset are
 * the ones it was read for. `known` — the genre and preset a caller's
 * resolution already read from the session row — spares the session read: a
 * hit costs no statement. A miss reads the three scopes' rows in one.
 */
export async function sessionRoutineGroups(
	db: Db,
	sessionId: number,
	known?: { genreId: string; presetId: number | null }
): Promise<SessionRoutineGroups | null> {
	let genreId: string
	let presetId: number | null
	if (known) {
		genreId = known.genreId
		presetId = known.presetId
	} else {
		const [session] = await db
			.select({ genreId: schema.sessions.genreId, presetId: schema.sessions.presetId })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, sessionId))
			.limit(1)
		if (!session) return null
		genreId = session.genreId ?? STANDARD_GENRE_ID
		presetId = session.presetId ?? null
	}
	const perDb = cacheEnabled ? (groupsCache.get(db as object) ?? new Map()) : null
	if (perDb) {
		const hit = perDb.get(sessionId)
		if (hit && hit.gen === generation && hit.presetId === presetId && hit.genreId === genreId) return hit.value
	}
	const clauses = [routineGroupScopeWhere({ kind: "genre", genreId })]
	if (presetId != null) clauses.push(routineGroupScopeWhere({ kind: "preset", presetId }))
	clauses.push(routineGroupScopeWhere({ kind: "session", sessionId }))
	const rows = (await db
		.select()
		.from(schema.routineGroups)
		.where(or(...clauses))
		.orderBy(schema.routineGroups.id)) as RoutineGroupRow[]
	const groups = mergeGroupLayers({
		genre: rows.filter((r) => r.scopeKind === "genre"),
		preset: rows.filter((r) => r.scopeKind === "preset"),
		session: rows.filter((r) => r.scopeKind === "session")
	})
	const value = { genreId, presetId, groups, rows }
	if (perDb) {
		perDb.set(sessionId, { gen: generation, presetId, genreId, value })
		groupsCache.set(db as object, perDb)
	}
	return value
}

/**
 * A routine group's effective `caps`, `allowStacking` and `when` (RN3, the
 * first routine's settings win): for each, the first member in `order` then
 * key that carries a value gives it; where none does, the group's own value
 * stands. Members carry these only on rows the fold left alone.
 */
export function groupSettingsOf(
	group: Pick<RoutineGroupDecl, "caps" | "allowStacking" | "when">,
	members: ReadonlyArray<Pick<EffectiveRegistration, "caps" | "allowStacking" | "when">>
): { caps?: RoutineCaps; allowStacking: boolean; when?: ConditionDecl } {
	const first = <K extends "caps" | "allowStacking" | "when">(k: K) => {
		for (const m of members) if (m[k] !== undefined && m[k] !== null) return m[k]
		return group[k]
	}
	const caps = first("caps")
	const when = first("when")
	return {
		...(caps != null ? { caps } : {}),
		allowStacking: first("allowStacking") ?? false,
		...(when != null ? { when } : {})
	}
}

/**
 * The three merges over a layer's rows. Pure apart from the published set handed in.
 * 🚧 `rulesActions` (PLAN-rulesets-functions D6): the session's ruleset's
 * action registrations (`rulesActionRegistrations`), in the genre's layer —
 * so a preset's or a session's change drops one by key like any other.
 */
export function mergeLayers(
	rows: { genre: readonly RegistrationRow[]; preset: readonly RegistrationRow[]; session: readonly RegistrationRow[] },
	published: ReadonlySet<string>,
	preset: { id: number; name: string } | null,
	rulesActions: readonly RegistrationDecl[] = [],
	defaultKeys: ReadonlySet<string> = new Set()
): Pick<SessionRegistrations, "effective" | "offered" | "defaults" | "stale" | "fallbacks"> {
	// The genre's defaults: the projection's registrations, with any change
	// an administrator made at genre scope over them (A15 — "edit the genre's
	// defaults"), merged into one layer.
	// The `default` mark is the row's own (`is_default`, read by `declOfRow`) or the genre's declaration of the key (`defaultKeys`); either marks it.
	const projected = [
		...rows.genre
			.filter(registers)
			.map(declOfRow)
			.filter((d): d is RegistrationDecl => !!d)
			.map((d) => (defaultKeys.has(d.key) ? (Object.freeze({ ...d, default: true }) as RegistrationDecl) : d)),
		...rulesActions
	]
	const genreChanges = rows.genre.filter((r) => !registers(r)).map((r) => ({ ...r, key: baseKeyOf(r.key) }))
	const genreDecls: RegistrationDecl[] = genreChanges.length
		? mergeRegistrations(projected, presetChangesOfRows(genreChanges)).map(
				({ origin: _o, changedBy: _c, ...d }) => d as RegistrationDecl
			)
		: projected
	const changes = presetChangesOfRows(rows.preset)
	const stale: StaleRegistration[] = []
	/** The broken verdict (A11) of the registering row a merge's registration came from. */
	const brokenIn =
		(...layers: Array<readonly RegistrationRow[]>) =>
		(r: EffectiveRegistration): string | null => {
			for (const list of layers) {
				const row = list.find((x) => registers(x) && x.key === r.key)
				if (row) return brokenReason(row.scopeKind, row.scopeRef, r.key)
			}
			return null
		}
	const defaults = judged(mergeRegistrations(genreDecls), null, published, stale, brokenIn(rows.genre))
	const offered = judged(
		mergeRegistrations(genreDecls, changes),
		defaults,
		published,
		stale,
		brokenIn(rows.preset, rows.genre)
	)
	const effective = withSessionCadences(
		judged(
			mergeRegistrations(genreDecls, changes, sessionRowsOf(rows.session)),
			offered,
			published,
			stale,
			brokenIn(rows.session, rows.preset, rows.genre)
		),
		rows.session
	)
	const fallbacks: PresetFallback[] = preset
		? stale
				.filter((s) => s.registration.origin === "preset" && eventOfReg(s.registration))
				.map((s) => ({
					presetId: preset.id,
					preset: preset.name,
					event: eventOfReg(s.registration)!,
					bound: s.registration.pipeline,
					reason: s.reason
				}))
		: []
	return { effective, offered, defaults, stale, fallbacks }
}

// ── Cache ───────────────────────────────────────────────────────────────────

let generation = 0
let cacheEnabled = !(typeof process !== "undefined" && process.env?.VITEST)
const cache = new WeakMap<
	object,
	Map<number, { gen: number; presetId: number | null; genreId: string; ruleset: string | null; value: SessionRegistrations }>
>()

/** What `sessionRoutineGroups` answers. */
export interface SessionRoutineGroups {
	genreId: string
	presetId: number | null
	groups: ReturnType<typeof effectiveRoutineGroups>
	rows: RoutineGroupRow[]
}

const groupsCache = new WeakMap<
	object,
	Map<number, { gen: number; presetId: number | null; genreId: string; value: SessionRoutineGroups }>
>()

const listeners = new Set<() => void>()

/** Hear every invalidation — a cache that reads registrations (the envoys') forgets with this one. */
export function onRegistrationsChanged(fn: () => void): void {
	listeners.add(fn)
}

/** Forget every cached resolution — a registration, preset, session or published spec changed. */
export function invalidateRegistrations(): void {
	generation++
	for (const fn of listeners) fn()
}

/** Tests: turn the cache on (it is off under Vitest). */
export function setRegistrationCacheEnabled(on: boolean): void {
	cacheEnabled = on
	generation++
}

/** The rows of the three layers for one (genre, preset, session). */
async function layerRows(
	db: Db,
	genreId: string,
	presetId: number | null,
	sessionId: number | null
): Promise<SessionRegistrations["rows"]> {
	const clauses = [registrationScopeWhere({ kind: "genre", genreId })]
	if (presetId != null) clauses.push(registrationScopeWhere({ kind: "preset", presetId }))
	if (sessionId != null) clauses.push(registrationScopeWhere({ kind: "session", sessionId }))
	const rows = (await db
		.select()
		.from(schema.registrations)
		.where(or(...clauses))
		.orderBy(schema.registrations.id)) as RegistrationRow[]
	return {
		genre: rows.filter((r) => r.scopeKind === "genre"),
		preset: rows.filter((r) => r.scopeKind === "preset"),
		session: rows.filter((r) => r.scopeKind === "session")
	}
}

const pipelinesOf = (rows: SessionRegistrations["rows"]): string[] =>
	[...rows.genre, ...rows.preset, ...rows.session].map((r) => r.specSlug).filter((s): s is string => !!s)

/** 🚧 A ruleset's action registrations (D6), by its id; none when it is not installed. */
async function rulesActionDeclsOf(rulesetId: string | null): Promise<RegistrationDecl[]> {
	if (!rulesetId) return []
	const { getRuleset } = await import("@serene-pub/sdk")
	const decl = getRuleset(rulesetId)
	if (!decl) return []
	const { rulesActionRegistrations } = await import("$lib/server/rulesets/rulesActions")
	return rulesActionRegistrations(decl)
}

/** The keys a genre's declaration marks `default: true`. In memory: no statement. */
async function declaredDefaultKeys(genreId: string): Promise<ReadonlySet<string>> {
	const decls = (await declaredGenreDefaults(genreId)) ?? []
	return new Set(decls.filter((d) => d.default === true).map((d) => d.key))
}

/**
 * **The session's registrations** — the one resolver (D7). Null when the
 * session does not exist. Never throws on a stale row: it is left out and
 * said (`stale`, `fallbacks`).
 */
export async function effectiveRegistrations(db: Db, sessionId: number): Promise<SessionRegistrations | null> {
	const [session] = await db
		.select({
			genreId: schema.sessions.genreId,
			presetId: schema.sessions.presetId,
			primaryRuleset: schema.sessions.primaryRuleset,
			turnOrderOption: schema.sessions.turnOrderOption
		})
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	if (!session) return null
	const turnOrderOption = session.turnOrderOption ?? null
	const genreId = session.genreId ?? STANDARD_GENRE_ID
	const presetId = session.presetId ?? null
	const ruleset = session.primaryRuleset ?? null

	const perDb = cacheEnabled ? (cache.get(db as object) ?? new Map()) : null
	if (perDb) {
		const hit = perDb.get(sessionId)
		if (hit && hit.gen === generation && hit.presetId === presetId && hit.genreId === genreId && hit.ruleset === ruleset) {
			// The cache keeps one object per session; the stored option is the row's, set on every read.
			hit.value.turnOrderOption = turnOrderOption
			return hit.value
		}
	}

	let preset: { id: number; name: string } | null = null
	if (presetId != null) {
		const [row] = await db
			.select({ id: schema.sessionPresets.id, name: schema.sessionPresets.name })
			.from(schema.sessionPresets)
			.where(eq(schema.sessionPresets.id, presetId))
			.limit(1)
		preset = row ?? null
	}
	// A preset that was deleted leaves the session on its genre's defaults
	// ("sessions born from it keep running; they simply reference nothing").
	const rows = await layerRows(db, genreId, preset?.id ?? null, sessionId)
	// 🚧 D6: each invokable function of the session's ruleset, an action of the rules-action pipeline.
	const rulesActions = await rulesActionDeclsOf(ruleset)
	const published = await publishedSpecs(db, [...pipelinesOf(rows), ...rulesActions.map((r) => r.pipeline)])
	const value: SessionRegistrations = {
		sessionId,
		genreId,
		presetId: preset?.id ?? null,
		presetName: preset?.name ?? null,
		rows,
		turnOrderOption,
		...mergeLayers(rows, published, preset, rulesActions, await declaredDefaultKeys(genreId))
	}
	if (perDb) {
		perDb.set(sessionId, { gen: generation, presetId, genreId, ruleset, value })
		cache.set(db as object, perDb)
	}
	return value
}

/** A genre's defaults with a preset's changes — for a preset with no session in hand (the reconcile, the admin list). */
export async function presetRegistrations(
	db: Db,
	presetId: number
): Promise<Omit<SessionRegistrations, "sessionId"> | null> {
	const [preset] = await db
		.select({ id: schema.sessionPresets.id, name: schema.sessionPresets.name, genreId: schema.sessionPresets.genreId })
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.id, presetId))
		.limit(1)
	if (!preset) return null
	const rows = await layerRows(db, preset.genreId, preset.id, null)
	const published = await publishedSpecs(db, pipelinesOf(rows))
	return {
		genreId: preset.genreId,
		presetId: preset.id,
		presetName: preset.name,
		rows,
		...mergeLayers(rows, published, { id: preset.id, name: preset.name }, [], await declaredDefaultKeys(preset.genreId))
	}
}

/** The genre's defaults alone — for a caller with no session and no preset in hand. */
export async function genreRegistrations(db: Db, genreId: string): Promise<EffectiveRegistration[]> {
	const rows = await layerRows(db, genreId, null, null)
	const published = await publishedSpecs(db, pipelinesOf(rows))
	return mergeLayers(rows, published, null, [], await declaredDefaultKeys(genreId)).defaults
}

/** Registrations on one event, from a resolution — ordered (R24). */
export const onEvent = (regs: readonly EffectiveRegistration[], event: string): EffectiveRegistration[] =>
	regs.filter((r) => r.trigger.family === "event" && r.trigger.event === event)

/** The registration of one action identity, from a resolution. */
export const onAction = (regs: readonly EffectiveRegistration[], identity: string): EffectiveRegistration | undefined =>
	regs.find((r) => r.trigger.family === "action" && r.trigger.action === identity)

/** Every path a condition reads starts with `event.` (walks `all` / `any` / `not`; a leaf's `on` and `equalsPath`). */
function readsOnlyEvent(c: unknown, depth = 0): boolean {
	if (depth > 32 || !c || typeof c !== "object") return false
	const o = c as Record<string, unknown>
	if (Array.isArray(o.all)) return o.all.every((x) => readsOnlyEvent(x, depth + 1))
	if (Array.isArray(o.any)) return o.any.every((x) => readsOnlyEvent(x, depth + 1))
	if ("not" in o) return readsOnlyEvent(o.not, depth + 1)
	const starts = (p: unknown) => typeof p === "string" && p.startsWith("event.")
	return starts(o.on) && (o.equalsPath === undefined || starts(o.equalsPath))
}

let warnedEventClash = false

/**
 * Which of `regs` hold their `when` now (R31) over the session's published
 * values — read once, and only when one of them states a `when`.
 *
 * **An event registration's `when` may read the event's payload under the
 * reserved name `event`** (`event.asked`): with `eventPayload` given the
 * document is the published values plus `{ event: eventPayload }`. When every
 * `when` among `regs` reads only `event.*` paths, the published values are not
 * read at all (no statement). A published value of its own named `event`
 * loses to the payload, once-warned. Only event registrations are judged with
 * a payload; an action's or a routine's `when` reads no `event`.
 */
export async function whenHolds(
	db: Db,
	sessionId: number,
	regs: readonly EffectiveRegistration[],
	values?: unknown,
	eventPayload?: unknown
): Promise<{ run: EffectiveRegistration[]; skipped: EffectiveRegistration[] }> {
	if (!regs.some((r) => r.when)) return { run: [...regs], skipped: [] }
	let doc = values
	if (eventPayload !== undefined && regs.every((r) => !r.when || readsOnlyEvent(r.when))) {
		doc = { event: eventPayload }
	} else {
		if (doc === undefined) {
			const { publishedValues } = await import("$lib/server/pipelines/entities/publishedValues")
			doc = await publishedValues(db, sessionId)
		}
		if (eventPayload !== undefined) {
			if (doc && typeof doc === "object" && "event" in (doc as object) && !warnedEventClash) {
				warnedEventClash = true
				console.warn(
					"[registrations] a published value is named `event`; a registration's `when` reads the event's payload there, so the value is hidden from it."
				)
			}
			doc = { ...(doc && typeof doc === "object" ? (doc as object) : {}), event: eventPayload }
		}
	}
	const run: EffectiveRegistration[] = []
	const skipped: EffectiveRegistration[] = []
	for (const r of regs) (evaluateCondition(r.when as ConditionDecl | undefined, doc) ? run : skipped).push(r)
	return { run, skipped }
}

/**
 * **The one registration that runs** on an event where one runs (`runsOne`):
 * the one whose key is `stored` (the session's choice), else the one marked
 * `default`, else none. The choice is made over every registration on the
 * event, before any `when` is judged. `missing` is `stored` when it was set
 * and no registration on the event carries it — the default ran in its place.
 * A non-empty list that chooses nothing is an anomaly `registrationsOn` names
 * (`none`): `"no-default"` (nothing stored, none marked) or
 * `"gone-no-default"` (the stored key is gone and none is marked).
 */
export function oneToRun(
	regs: readonly EffectiveRegistration[],
	stored: string | null
): { chosen: EffectiveRegistration | null; missing?: string } {
	const hit = stored ? regs.find((r) => r.key === stored) : undefined
	if (hit) return { chosen: hit }
	const chosen = regs.find((r) => r.default === true) ?? null
	return { chosen, ...(stored ? { missing: stored } : {}) }
}

/**
 * The option key a session stored for a runs-one event, or null. The one place
 * the stored choice is read. `off` says no option runs at all.
 *
 * ⏳ On Turn order asked, a session that stored no option in a genre with more
 * than one option (Story) is read through its old shapes — the rebind of the
 * strategy node and the genre field `turnMode` — mapped to the option they
 * meant (`turnControlsMapping.ts`); Manual runs the default option, and its
 * Auto-advance reads off. A session, preset or genre layer that dropped the
 * genre's old turn-order registration of the asking event runs no option.
 * The stored-data pass (`pipelines/boot/turnControlsPass.ts`) maps what it
 * can; the old-shape branch stays for the sessions it leaves and lists, the
 * `turnMode` cascade for a plugin preset's settings (projected as declared,
 * never touched by the pass), and the drop check because the pass counts
 * `dropped` old-key rows and never deletes them.
 */
async function storedChoiceOf(
	db: Db,
	sessionId: number,
	event: string,
	ctx: { resolved: SessionRegistrations; candidates: readonly EffectiveRegistration[]; payload?: unknown }
): Promise<{ stored: string | null; off?: true }> {
	if (event !== eventIdOf(CORE_EVENTS.turnOrderAsked)) return { stored: null }
	const readRow = async () =>
		(
			await db
				.select({
					turnOrderOption: schema.sessions.turnOrderOption,
					genreId: schema.sessions.genreId,
					presetId: schema.sessions.presetId,
					genreFields: schema.sessions.genreFields
				})
				.from(schema.sessions)
				.where(eq(schema.sessions.id, sessionId))
				.limit(1)
		)[0]
	// The resolution carries the stored option from the session row it was read with; the row itself is read only for the old shapes below.
	let row = ctx.resolved.turnOrderOption === undefined ? await readRow() : undefined
	const given = ctx.resolved.turnOrderOption === undefined ? row?.turnOrderOption : ctx.resolved.turnOrderOption
	if (given) return { stored: given }
	if (ctx.resolved.turnOrderOption === undefined && !row) return { stored: null }
	const { turnOrderChoicesOf, droppedOldTurnOrder, oldTurnOrderShapeOf, turnOrderOfOldShape } = await import(
		"$lib/server/sessions/turnControlsMapping"
	)
	const handle = await turnOrderChoicesOf(ctx.resolved.genreId)
	if (!handle) return { stored: null }
	const asked = (ctx.payload as { asked?: unknown } | undefined)?.asked
	const genreChanges = ctx.resolved.rows.genre.filter((r) => !registers(r)).map((r) => ({ ...r, key: baseKeyOf(r.key) }))
	if (
		typeof asked === "string" &&
		droppedOldTurnOrder([ctx.resolved.rows.session, ctx.resolved.rows.preset, genreChanges], handle, asked)
	)
		return { stored: null, off: true }
	if (handle.options.length < 2) return { stored: null }
	const options = ctx.candidates.flatMap((c) => {
		const o = handle.options.find((x) => x.spec === c.pipeline)
		return o ? [{ key: c.key, strategy: o.strategy }] : []
	})
	row ??= await readRow()
	if (!row) return { stored: null }
	const mapped = turnOrderOfOldShape(await oldTurnOrderShapeOf(db, { sessionId, session: row, handle }), options)
	return { stored: mapped.option }
}

/**
 * **What runs on an event in a session** (R24): every registration on it
 * whose `when` holds, in order; those skipped; and the preset's fallback when
 * its registration on this event went stale. `opts.resolved` is a resolution
 * already in hand (no second read). On an event where one registration runs
 * (`runsOne`), the choice is made first over every registration on the event
 * — the session's stored choice, else the default (`oneToRun`) — and only then
 * is the chosen one's `when` judged. `run` holds it when it holds, else it is
 * empty with no `skipped` entry (a declared gate declining its cause is
 * normal). Given no payload there is nothing to judge a `when` by: `run` holds
 * the chosen one unjudged ("which would run"). `choice` says what the session stored, whether it is gone, and
 * (`none`) why a non-empty event chose nothing; `candidates` lists them.
 *
 * `opts.payload` is the event's payload: an event registration's `when` may
 * read it under the reserved name `event` (`whenHolds`), on every dispatch of
 * the event. Actions' and routines' `when` read no `event`.
 */
export async function registrationsOn(
	db: Db,
	sessionId: number,
	event: string,
	opts: { values?: unknown; resolved?: SessionRegistrations; payload?: unknown } = {}
): Promise<{
	run: EffectiveRegistration[]
	skipped: EffectiveRegistration[]
	fallback?: PresetFallback
	choice?: {
		stored: string | null
		missing?: string
		none?: "no-default" | "gone-no-default"
		candidates?: Array<{ spec: string; key: string }>
	}
}> {
	const resolved =
		opts.resolved && opts.resolved.sessionId === sessionId
			? opts.resolved
			: await effectiveRegistrations(db, sessionId)
	if (!resolved) return { run: [], skipped: [] }
	const fallback = resolved.fallbacks.find((f) => f.event === event)
	if (eventById(event)?.runsOne === true) {
		const candidates = onEvent(resolved.effective, event)
		// The stored choice: read here, and only here.
		const { stored, off } = await storedChoiceOf(db, sessionId, event, {
			resolved,
			candidates,
			payload: opts.payload
		})
		if (off) return { run: [], skipped: [], ...(fallback ? { fallback } : {}), choice: { stored: null } }
		const { chosen, missing } = oneToRun(candidates, stored)
		const none = !chosen && candidates.length ? (stored ? ("gone-no-default" as const) : ("no-default" as const)) : undefined
		// With no payload the ask is "which would run": the chosen one, its `when` not judged (it reads the payload).
		const run = chosen
			? opts.payload === undefined
				? [chosen]
				: (await whenHolds(db, sessionId, [chosen], opts.values, opts.payload)).run
			: []
		return {
			run,
			skipped: [],
			...(fallback ? { fallback } : {}),
			choice: {
				stored,
				...(missing ? { missing } : {}),
				...(none ? { none, candidates: candidates.map((c) => ({ spec: c.pipeline, key: c.key })) } : {})
			}
		}
	}
	const { run, skipped } = await whenHolds(db, sessionId, onEvent(resolved.effective, event), opts.values, opts.payload)
	return { run, skipped, ...(fallback ? { fallback } : {}) }
}

/**
 * 🚧 Pipeline → the one genre whose defaults register it (PLAN-layering D3).
 * A pipeline registrations mount carries no lock, so no `taxonomy.genre`;
 * what a list that mixes genres shows beside its name comes from here. A
 * pipeline two genres register is shared and absent from the map.
 */
export async function soleRegisteringGenres(db: Db): Promise<Map<string, string>> {
	const seen = new Map<string, Set<string>>()
	for (const g of await db
		.select({ slug: schema.registrations.specSlug, genreId: schema.registrations.scopeRef })
		.from(schema.registrations)
		.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.dropped, false)))) {
		if (!g.slug) continue
		const set = seen.get(g.slug) ?? new Set<string>()
		set.add(g.genreId)
		seen.set(g.slug, set)
	}
	const out = new Map<string, string>()
	for (const [slug, set] of seen) if (set.size === 1) out.set(slug, [...set][0]!)
	return out
}
