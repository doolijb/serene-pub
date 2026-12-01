/**
 * 🚧 **A routine group has one set of settings** (owner ruling RN3,
 * 2026-11-18): routines that were stored one by one — each with its own
 * cadence options, cadence swap, `allow_stacking`, `caps`, `when` and cadence
 * state — and are now declared one routine group are folded into the group.
 *
 * The rule, per session and per administrator's preset, for each effective
 * group (`mergeGroupLayers`) and its members (the effective registrations
 * whose `group` is its key, in `order` then key):
 *
 *  - **State** (session only): the group's session row takes the cadence
 *    state of the first member that has one, only if the group has none; every
 *    member's state is cleared.
 *  - **Fields** (`cadence_options`, the `trigger_ref` swap as `cadence_id`,
 *    `allow_stacking`, `caps`, `when`; a preset: the last three): the first
 *    member's change row gives each to the group's row where it states it and
 *    the group's row does not (the group's own value stands). Where the first
 *    member has no row the declaration stands. Every member's value is cleared;
 *    a later member's value that differs from what the group ends with is set
 *    aside. A registering row's own `trigger_ref` and `cadence_options` are
 *    never touched, and a preset's cadence is never moved (a preset retiming a
 *    group is RGN2's question).
 *  - A member's change row left saying nothing is deleted.
 *  - One routine-log line per session says the members now run together with
 *    the first member's settings (and which were set aside); a fold that moved
 *    only state writes none.
 *
 * The fold never writes a row the projection owns: at a preset whose group row
 * is the projection's (origin `preset` or `package:<id>`) it touches nothing —
 * the admin's member rows keep their values and the report counts it as `left`.
 *
 * Idempotent: a second boot finds no member carrying state or a movable field
 * and writes nothing, so no second line. Cost: with no group declared at
 * genre or preset scope, no statement; otherwise two (the member keys, then
 * the member rows that carry anything), and past those only the sessions and
 * presets that carry something. One transaction per session and per preset;
 * one unit failing never stops the others.
 */
import { and, eq, inArray, isNotNull, or } from "drizzle-orm"
import type { EffectiveRegistration } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import { ADMIN_PRESET_ORIGINS } from "$lib/server/pipelines/registrations/presetRows"
import { scopeColumns, type RegistrationRow } from "$lib/server/pipelines/registrations/rows"
import {
	invalidateRegistrations,
	mergeGroupLayers,
	effectiveRegistrations,
	presetRegistrations
} from "$lib/server/pipelines/registrations/resolve"
import { upsertGroupRow, type RoutineGroupRow, type RoutineGroupInsert } from "$lib/server/pipelines/registrations/groupRows"
import { ROUTINE_STATE_ORIGIN } from "$lib/server/pipelines/routines/state"
import { routineLine } from "$lib/server/pipelines/routines/run"

/** What one boot's fold did. */
export interface RoutineGroupFoldReport {
	/** Sessions whose rows the fold wrote. */
	sessions: number
	/** Administrator presets whose rows the fold wrote. */
	presets: number
	/** Fields given to a group's row. */
	moved: number
	/** Later members whose values were set aside (counted once per member and group). */
	dropped: number
	/** Groups that took a member's cadence state. */
	states: number
	/** Routine-log lines written. */
	lines: number
	/** Preset groups whose admin member values were left as they are, the preset's group row being the projection's. */
	left: number
}

const zero = (): RoutineGroupFoldReport => ({ sessions: 0, presets: 0, moved: 0, dropped: 0, states: 0, lines: 0, left: 0 })

type GroupColumn = "cadenceId" | "cadenceOptions" | "allowStacking" | "caps" | "when"
type MemberColumn = "triggerRef" | "cadenceOptions" | "allowStacking" | "caps" | "when"
type Kind = "session" | "preset"

/** A member's column, the group column it moves to, and whether a preset moves it. */
const FIELDS: ReadonlyArray<{ member: MemberColumn; group: GroupColumn; preset: boolean }> = [
	{ member: "cadenceOptions", group: "cadenceOptions", preset: false },
	{ member: "triggerRef", group: "cadenceId", preset: false },
	{ member: "allowStacking", group: "allowStacking", preset: true },
	{ member: "caps", group: "caps", preset: true },
	{ member: "when", group: "when", preset: true }
]

const fieldsOf = (kind: Kind) => FIELDS.filter((f) => kind === "session" || f.preset)

/** A value that says something: not null, not an empty object. */
const has = (v: unknown): boolean =>
	v != null && !(typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0)

/** Stringify with object keys sorted at every depth. */
const canon = (v: unknown): string =>
	JSON.stringify(v ?? null, (_k, x) =>
		x && typeof x === "object" && !Array.isArray(x)
			? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
			: x
	)

/** A change row: neither a registration nor a drop. */
const isChangeRow = (r: RegistrationRow): boolean => !r.triggerFamily && !r.dropped

/** Does this row carry something the fold moves or clears? */
function carries(r: RegistrationRow, kind: Kind): boolean {
	if (kind === "session" && r.state != null) return true
	return isChangeRow(r) && fieldsOf(kind).some((f) => r[f.member] != null)
}

/** A change row that says nothing at all. */
const saysNothing = (r: RegistrationRow): boolean =>
	isChangeRow(r) &&
	r.values == null &&
	r.mode == null &&
	r.when == null &&
	r.allowStacking == null &&
	r.minAge == null &&
	r.caps == null &&
	r.order == null &&
	r.label == null &&
	r.cadenceOptions == null &&
	r.triggerRef == null &&
	r.state == null &&
	!r.isDefault &&
	!r.groupKey &&
	!r.specSlug

interface Plan {
	/** The columns the group's row is given. */
	given: Partial<Pick<RoutineGroupInsert, GroupColumn | "state">>
	moved: number
	state: boolean
	/** Member keys whose values were set aside. */
	setAside: string[]
	/** Per member key, the stored values set aside, by member column, exactly as stored. */
	setAsideValues: Record<string, Record<string, unknown>>
	/** The first member, and the origin its row carries. */
	first: EffectiveRegistration
	firstOrigin: string | null
	updates: Array<{ id: number; set: Record<string, unknown> }>
	deletes: number[]
}

/** The group's value of a column, as the effective group states it — what a later member's value is compared with. */
function effectiveOf(g: { cadence: { id: string; options?: unknown }; allowStacking?: boolean; caps?: unknown; when?: unknown }, c: GroupColumn): unknown {
	switch (c) {
		case "cadenceId":
			return g.cadence.id
		case "cadenceOptions":
			return g.cadence.options ?? {}
		case "allowStacking":
			return g.allowStacking ?? false
		case "caps":
			return g.caps ?? null
		case "when":
			return g.when ?? null
	}
}

/** What the fold does for one group in one session or preset; null when it has nothing to do. */
function planGroup(
	kind: Kind,
	g: Parameters<typeof effectiveOf>[0],
	members: readonly EffectiveRegistration[],
	rowOf: (key: string) => RegistrationRow | undefined,
	own: RoutineGroupRow | undefined
): Plan | null {
	const first = members[0]
	if (!first) return null
	const firstRow = rowOf(first.key)
	const firstChange = firstRow && isChangeRow(firstRow) ? firstRow : undefined
	const given: Plan["given"] = {}
	const setAside = new Set<string>()
	const setAsideValues: Plan["setAsideValues"] = {}
	let moved = 0
	for (const f of fieldsOf(kind)) {
		const mine = firstChange?.[f.member]
		let final: unknown = null
		if (has(own?.[f.group])) final = own![f.group]
		else if (has(mine)) {
			final = mine
			;(given as Record<string, unknown>)[f.group] = mine
			moved++
		}
		const ends = has(final) ? final : effectiveOf(g, f.group)
		for (const m of members.slice(1)) {
			const v = rowOf(m.key)?.[f.member]
			const row = rowOf(m.key)
			if (row && isChangeRow(row) && has(v) && canon(v) !== canon(ends)) {
				setAside.add(m.key)
				setAsideValues[m.key] = { ...setAsideValues[m.key], [f.member]: v }
			}
		}
	}
	let state = false
	if (kind === "session" && own?.state == null) {
		const holder = members.map((m) => rowOf(m.key)).find((r) => r?.state != null)
		if (holder) {
			given.state = holder.state as Record<string, unknown>
			state = true
		}
	}
	const updates: Plan["updates"] = []
	const deletes: number[] = []
	for (const m of members) {
		const row = rowOf(m.key)
		if (!row) continue
		const set: Record<string, unknown> = {}
		if (kind === "session" && row.state != null) set.state = null
		if (isChangeRow(row)) for (const f of fieldsOf(kind)) if (row[f.member] != null) set[f.member] = null
		if (!Object.keys(set).length) continue
		if (saysNothing({ ...row, ...set } as RegistrationRow)) deletes.push(row.id)
		else updates.push({ id: row.id, set })
	}
	if (!moved && !state && !updates.length && !deletes.length) return null
	return {
		given,
		moved,
		state,
		setAside: [...setAside],
		setAsideValues,
		first,
		firstOrigin: firstChange?.origin ?? null,
		updates,
		deletes
	}
}

/** A registration's name: its own label, else its pipeline's name, else its id. */
async function nameOf(db: Db, reg: EffectiveRegistration): Promise<string> {
	const own = reg.label as unknown
	if (typeof own === "string" && own.trim()) return own
	const en = (own as { en?: unknown } | null | undefined)?.en
	if (typeof en === "string" && en.trim()) return en
	try {
		const [row] = await db
			.select({ name: schema.pipelineSpecs.name })
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, reg.pipeline))
			.limit(1)
		if (row?.name) return row.name
	} catch {
		// The id says it.
	}
	return reg.pipeline
}

/** The routine-log sentence of one group. */
async function sentenceOf(db: Db, members: readonly EffectiveRegistration[], plan: Plan): Promise<string> {
	const names = new Map<string, string>()
	for (const m of members) names.set(m.key, await nameOf(db, m))
	const first = names.get(plan.first.key)!
	const others = members.slice(1).map((m) => names.get(m.key)!)
	let out = `“${first}” and “${others.join("”, “")}” now run together, with the settings of “${first}”.`
	if (plan.setAside.length)
		out += ` The settings of “${plan.setAside.map((k) => names.get(k)!).join("”, “")}” were set aside.`
	return out
}

const routineMembers = (regs: readonly EffectiveRegistration[], key: string): EffectiveRegistration[] =>
	regs.filter((r) => (r as { group?: string }).group === key && r.trigger.family === "routine")

/** Fold the members' settings into their routine groups — see the header. Never throws. */
export async function routineGroupFold(db: Db, groupRows: readonly RoutineGroupRow[]): Promise<RoutineGroupFoldReport> {
	const report = zero()
	if (!groupRows.some((r) => !r.isChange && (r.scopeKind === "genre" || r.scopeKind === "preset"))) return report
	try {
		const grouped = await db
			.select({ key: schema.registrations.key })
			.from(schema.registrations)
			.where(isNotNull(schema.registrations.groupKey))
		const memberKeys = [...new Set(grouped.map((r) => r.key))]
		if (!memberKeys.length) return report
		const found = (await db
			.select()
			.from(schema.registrations)
			.where(
				and(
					inArray(schema.registrations.key, memberKeys),
					or(
						eq(schema.registrations.scopeKind, "session"),
						and(
							eq(schema.registrations.scopeKind, "preset"),
							inArray(schema.registrations.origin, [...ADMIN_PRESET_ORIGINS])
						)
					)
				)
			)
			.orderBy(schema.registrations.id)) as RegistrationRow[]
		const sessionRows = new Map<number, RegistrationRow[]>()
		const presetRows = new Map<number, RegistrationRow[]>()
		for (const r of found) {
			if (r.scopeKind === "session" && r.sessionId != null && carries(r, "session"))
				sessionRows.set(r.sessionId, [...(sessionRows.get(r.sessionId) ?? []), r])
			else if (r.scopeKind === "preset" && r.presetId != null && carries(r, "preset"))
				presetRows.set(r.presetId, [...(presetRows.get(r.presetId) ?? []), r])
		}
		const atGenre = (genreId: string) => groupRows.filter((r) => r.scopeKind === "genre" && r.scopeRef === genreId)
		const atPreset = (presetId: number) =>
			groupRows.filter((r) => r.scopeKind === "preset" && r.scopeRef === String(presetId))
		const atSession = (sessionId: number) =>
			groupRows.filter((r) => r.scopeKind === "session" && r.scopeRef === String(sessionId))

		for (const [sessionId, rows] of sessionRows) {
			try {
				const resolved = await effectiveRegistrations(db, sessionId)
				if (!resolved) continue
				const mine = atSession(sessionId)
				const groups = mergeGroupLayers({
					genre: atGenre(resolved.genreId),
					preset: resolved.presetId != null ? atPreset(resolved.presetId) : [],
					session: mine
				})
				const byKey = new Map(rows.map((r) => [r.key, r]))
				const sentences: string[] = []
				const keptAside: Record<string, Record<string, unknown>> = {}
				let line: EffectiveRegistration | null = null
				let wrote = false
				for (const g of groups) {
					const members = routineMembers(resolved.effective, g.key)
					const own = mine.find((r) => r.key === g.key)
					const plan = planGroup("session", g, members, (k) => byKey.get(k), own)
					if (!plan) continue
					await db.transaction(async (tx) => {
						const t = tx as unknown as Db
						if (plan.moved || plan.state)
							await upsertGroupRow(t, {
								...scopeColumns({ kind: "session", sessionId }),
								key: g.key,
								isChange: true,
								origin: own?.origin ?? (plan.moved ? plan.firstOrigin : null) ?? ROUTINE_STATE_ORIGIN,
								...plan.given
							})
						for (const u of plan.updates)
							await tx
								.update(schema.registrations)
								.set({ ...u.set, updatedAt: new Date() })
								.where(eq(schema.registrations.id, u.id))
						if (plan.deletes.length)
							await tx.delete(schema.registrations).where(inArray(schema.registrations.id, plan.deletes))
					})
					wrote = true
					report.moved += plan.moved
					report.dropped += plan.setAside.length
					if (plan.state) report.states++
					if ((plan.moved || plan.setAside.length) && members.length > 1) {
						sentences.push(await sentenceOf(db, members, plan))
						Object.assign(keptAside, plan.setAsideValues)
						line ??= plan.first
					}
				}
				if (!wrote) continue
				invalidateRegistrations()
				report.sessions++
				if (line) {
					await routineLine(db, {
						firing: { sessionId, registrationKey: line.key, pipeline: line.pipeline },
						kind: "remarked",
						forPeople: true,
						reason: sentences.join(" "),
						...(Object.keys(keptAside).length ? { meta: { setAside: keptAside } } : {})
					})
					report.lines++
				}
			} catch (err) {
				console.warn(`[pipelines] the routine group fold skipped session ${sessionId}:`, err)
			}
		}

		if (presetRows.size) {
			const presets = await db
				.select({
					id: schema.sessionPresets.id,
					name: schema.sessionPresets.name,
					genreId: schema.sessionPresets.genreId
				})
				.from(schema.sessionPresets)
				.where(inArray(schema.sessionPresets.id, [...presetRows.keys()]))
			for (const preset of presets) {
				try {
					const resolved = await presetRegistrations(db, preset.id)
					if (!resolved) continue
					const mine = atPreset(preset.id)
					const groups = mergeGroupLayers({ genre: atGenre(preset.genreId), preset: mine, session: [] })
					const byKey = new Map(presetRows.get(preset.id)!.map((r) => [r.key, r]))
					let wrote = false
					for (const g of groups) {
						const members = routineMembers(resolved.offered, g.key)
						const own = mine.find((r) => r.key === g.key)
						const plan = planGroup("preset", g, members, (k) => byKey.get(k), own)
						if (!plan) continue
						if (own && !(ADMIN_PRESET_ORIGINS as readonly string[]).includes(own.origin)) {
							report.left++
							continue
						}
						await db.transaction(async (tx) => {
							const t = tx as unknown as Db
							if (plan.moved)
								await upsertGroupRow(t, {
									...scopeColumns({ kind: "preset", presetId: preset.id }),
									key: g.key,
									isChange: own ? own.isChange : true,
									origin: own?.origin ?? plan.firstOrigin ?? "admin",
									...plan.given
								})
							for (const u of plan.updates)
								await tx
									.update(schema.registrations)
									.set({ ...u.set, updatedAt: new Date() })
									.where(eq(schema.registrations.id, u.id))
							if (plan.deletes.length)
								await tx.delete(schema.registrations).where(inArray(schema.registrations.id, plan.deletes))
						})
						wrote = true
						report.moved += plan.moved
						report.dropped += plan.setAside.length
						// The only record an administrator can read for a preset: the boot log.
						if (plan.setAside.length)
							console.warn(
								`[pipelines] the routine group “${g.key}” of the preset “${preset.name}” runs with the settings of “${plan.first.key}”; set aside: ${canon(plan.setAsideValues)}`
							)
					}
					if (wrote) {
						invalidateRegistrations()
						report.presets++
					}
				} catch (err) {
					console.warn(`[pipelines] the routine group fold skipped preset ${preset.id}:`, err)
				}
			}
		}
	} catch (err) {
		console.warn("[pipelines] the routine group fold failed:", err)
	}
	return report
}
