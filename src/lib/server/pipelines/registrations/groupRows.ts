/**
 * 🚧 **Routine groups as rows** (RG1, RG2, RN1) — a `routine_groups` row read
 * as the SDK's shapes, the SDK's shapes written as rows, and every write to
 * the table. Nothing else writes `routine_groups`; every write that changes
 * a row invalidates the resolver's cache (`invalidateRegistrations`) — except
 * the cadence state writer (`saveGroupState`), which invalidates nothing: the
 * state is the routine runtime's, not part of what the resolver merges.
 *
 * One row is a **declaration** (`is_change` false: `RoutineGroupDecl`, the
 * whole group) or a **change** (`is_change` true: `RoutineGroupChange`, the
 * fields it states patch the group below; ignored where no group of that key
 * stands below). A routine group cannot be dropped.
 */
import { and, eq, inArray } from "drizzle-orm"
import {
	type CadenceRef,
	type PresetRegistrationChanges,
	type RoutineCaps,
	type RoutineGroupChange,
	type RoutineGroupDecl
} from "@serene-pub/sdk"
import type { SQL } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { invalidateRegistrations } from "$lib/server/pipelines/registrations/resolve"
import { baseKeyOf, scopeColumns, type RegistrationScope } from "$lib/server/pipelines/registrations/rows"

export type RoutineGroupRow = typeof schema.routineGroups.$inferSelect
export type RoutineGroupInsert = typeof schema.routineGroups.$inferInsert

/** The rows at one scope: `scope_kind` and `scope_ref` as `scopeColumns(scope)` derives them. */
export function routineGroupScopeWhere(scope: RegistrationScope): SQL {
	const c = scopeColumns(scope)
	return and(
		eq(schema.routineGroups.scopeKind, c.scopeKind!),
		eq(schema.routineGroups.scopeRef, c.scopeRef!)
	)!
}

const RUNS: ReadonlySet<string> = new Set(["sequential", "parallel"])
const runOf = (raw: unknown): RoutineGroupDecl["run"] | undefined =>
	typeof raw === "string" && RUNS.has(raw) ? (raw as RoutineGroupDecl["run"]) : undefined

const cadenceOf = (row: Pick<RoutineGroupRow, "cadenceId" | "cadenceOptions">): CadenceRef | null =>
	row.cadenceId
		? (Object.freeze({
				id: row.cadenceId,
				options: Object.freeze({ ...((row.cadenceOptions ?? {}) as Record<string, unknown>) })
			}) as CadenceRef)
		: null

/** The fields a row states besides its key and cadence, as the SDK spells them. */
function statedFields(row: RoutineGroupRow): Omit<RoutineGroupChange, "key" | "cadence"> {
	return {
		...(row.label != null ? { label: row.label as RoutineGroupChange["label"] } : {}),
		...(row.when ? { when: row.when as unknown as RoutineGroupChange["when"] } : {}),
		...(row.allowStacking != null ? { allowStacking: row.allowStacking } : {}),
		...(row.caps ? { caps: row.caps as RoutineCaps } : {}),
		...(runOf(row.run) ? { run: runOf(row.run) } : {})
	}
}

/** A declaring row as the SDK's declaration; null for a change or a row with no cadence. */
export function groupDeclOfRow(row: RoutineGroupRow): RoutineGroupDecl | null {
	if (row.isChange) return null
	const cadence = cadenceOf(row)
	if (!cadence) return null
	return Object.freeze({ key: row.key, cadence, ...statedFields(row) }) as RoutineGroupDecl
}

/** A row as the SDK's change: the key without a genre-scope prefix, a cadence only when the row sets one. */
export function groupChangeOfRow(row: RoutineGroupRow): RoutineGroupChange {
	const cadence = cadenceOf(row)
	return Object.freeze({
		key: baseKeyOf(row.key),
		...(cadence ? { cadence } : {}),
		...statedFields(row)
	}) as RoutineGroupChange
}

/**
 * A session's rows as changes without a cadence: the rows that state at least
 * one of `label`, `when`, `allowStacking`, `caps`, `run`. The session's
 * cadence swap and options are the resolver's, by the registrations' rule.
 */
export function sessionGroupChangesOfRows(rows: readonly RoutineGroupRow[]): RoutineGroupChange[] {
	const out: RoutineGroupChange[] = []
	for (const row of rows) {
		const fields = statedFields(row)
		if (Object.keys(fields).length) out.push(Object.freeze({ key: baseKeyOf(row.key), ...fields }) as RoutineGroupChange)
	}
	return out
}

const cadenceColumns = (c: CadenceRef | undefined): Pick<RoutineGroupInsert, "cadenceId" | "cadenceOptions"> =>
	c ? { cadenceId: c.id, cadenceOptions: { ...(c.options ?? {}) } } : { cadenceId: null, cadenceOptions: null }

const fieldColumns = (
	d: Omit<RoutineGroupChange, "key" | "cadence">
): Pick<RoutineGroupInsert, "label" | "when" | "allowStacking" | "caps" | "run"> => ({
	label: d.label ?? null,
	when: (d.when as unknown as RoutineGroupInsert["when"]) ?? null,
	allowStacking: d.allowStacking ?? null,
	caps: (d.caps as RoutineGroupInsert["caps"]) ?? null,
	run: d.run ?? null
})

/** A routine group's declaration, as a row at `scope`. */
export function rowOfGroupDecl(g: RoutineGroupDecl, scope: RegistrationScope, origin: string): RoutineGroupInsert {
	return {
		...scopeColumns(scope),
		key: g.key,
		isChange: false,
		...cadenceColumns(g.cadence),
		...fieldColumns(g),
		origin
	}
}

/** A change to the routine group of `c.key`, as a row at `scope`. */
export function rowOfGroupChange(c: RoutineGroupChange, scope: RegistrationScope, origin: string): RoutineGroupInsert {
	return {
		...scopeColumns(scope),
		key: c.key,
		isChange: true,
		...cadenceColumns(c.cadence),
		...fieldColumns(c),
		origin
	}
}

/** A preset's groups and changes as rows — one row per key, the first of two wins: declarations, then changes for keys not taken. */
export function presetGroupRowsOf(
	changes: PresetRegistrationChanges,
	scope: RegistrationScope,
	origin: string
): RoutineGroupInsert[] {
	const out = new Map<string, RoutineGroupInsert>()
	for (const g of changes.groups ?? []) if (!out.has(g.key)) out.set(g.key, rowOfGroupDecl(g, scope, origin))
	for (const c of changes.changeGroups ?? []) if (!out.has(c.key)) out.set(c.key, rowOfGroupChange(c, scope, origin))
	return [...out.values()]
}

/** A preset's rows as its groups and changes; a key is absent when it holds none. */
export function presetGroupChangesOfRows(rows: readonly RoutineGroupRow[]): {
	groups?: RoutineGroupDecl[]
	changeGroups?: RoutineGroupChange[]
} {
	const groups: RoutineGroupDecl[] = []
	const changeGroups: RoutineGroupChange[] = []
	for (const row of rows) {
		if (row.isChange) changeGroups.push(groupChangeOfRow(row))
		else {
			const decl = groupDeclOfRow(row)
			if (decl) groups.push(decl)
		}
	}
	return {
		...(groups.length ? { groups } : {}),
		...(changeGroups.length ? { changeGroups } : {})
	}
}

/** A genre scope's routine groups: its declarations. Only a declaration is written at a genre scope. */
export function genreLayerGroups(genreRows: readonly RoutineGroupRow[]): RoutineGroupDecl[] {
	return genreRows.filter((r) => !r.isChange).map(groupDeclOfRow).filter((d): d is RoutineGroupDecl => !!d)
}

/** The whole table, oldest first — one statement, the boot's one read. */
export async function allGroupRows(db: Db): Promise<RoutineGroupRow[]> {
	return (await db.select().from(schema.routineGroups).orderBy(schema.routineGroups.id)) as RoutineGroupRow[]
}

/** The rows at one scope, oldest first. */
export async function groupRowsAt(db: Db, scope: RegistrationScope): Promise<RoutineGroupRow[]> {
	return (await db
		.select()
		.from(schema.routineGroups)
		.where(routineGroupScopeWhere(scope))
		.orderBy(schema.routineGroups.id)) as RoutineGroupRow[]
}

/** Stringify with object keys sorted at every depth; arrays keep their order. */
const sortedJson = (v: unknown): string =>
	JSON.stringify(v ?? null, (_k, x) =>
		x && typeof x === "object" && !Array.isArray(x)
			? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
			: x
	)

const comparable = (r: Partial<RoutineGroupInsert>) =>
	JSON.stringify([
		r.key,
		!!r.isChange,
		r.cadenceId ?? null,
		sortedJson(r.cadenceOptions),
		sortedJson(r.label),
		sortedJson(r.when),
		r.allowStacking ?? null,
		sortedJson(r.caps),
		r.run ?? null,
		r.origin
	])

/**
 * Make the rows of `origins` at `scope` exactly `rows` — a projection's
 * re-sync. Rows of other origins at the scope are left alone, and a row of
 * theirs under a key `rows` also names wins (it is somebody's). Unchanged
 * rows are not rewritten, and an update keeps the row's `state`. `stored` is
 * the rows at this scope as the caller already read them: given, nothing is
 * read; absent, `groupRowsAt` reads them. Nothing to do runs no statement.
 * Returns whether anything changed and the scope's rows after the write.
 */
export async function replaceGroupRows(
	db: Db,
	scope: RegistrationScope,
	rows: readonly RoutineGroupInsert[],
	origins: readonly string[],
	stored?: readonly RoutineGroupRow[]
): Promise<{ changed: boolean; rows: RoutineGroupRow[] }> {
	const existing = stored ? [...stored] : await groupRowsAt(db, scope)
	const owned = existing.filter((r) => origins.includes(r.origin))
	const foreignKeys = new Set(existing.filter((r) => !origins.includes(r.origin)).map((r) => r.key))
	const want = rows.filter((r) => !foreignKeys.has(r.key))
	const byKey = new Map(owned.map((r) => [r.key, r]))
	const result = new Map(existing.map((r) => [r.id, r]))
	let changed = false
	const keep = new Set<string>()
	const inserts: RoutineGroupInsert[] = []
	for (const row of want) {
		keep.add(row.key)
		const had = byKey.get(row.key)
		if (had && comparable(had) === comparable(row)) continue
		changed = true
		if (had) {
			const [updated] = await db
				.update(schema.routineGroups)
				.set({ ...row, state: had.state, updatedAt: new Date() })
				.where(eq(schema.routineGroups.id, had.id))
				.returning()
			result.set(had.id, updated as RoutineGroupRow)
		} else inserts.push(row)
	}
	// The new rows in one statement, in the order `rows` gave them.
	if (inserts.length) {
		const made = (await db.insert(schema.routineGroups).values(inserts).returning()) as RoutineGroupRow[]
		for (const r of made) result.set(r.id, r)
	}
	const gone = owned.filter((r) => !keep.has(r.key)).map((r) => r.id)
	if (gone.length) {
		changed = true
		await db.delete(schema.routineGroups).where(inArray(schema.routineGroups.id, gone))
		for (const id of gone) result.delete(id)
	}
	if (changed) invalidateRegistrations()
	return { changed, rows: [...result.values()].sort((a, b) => a.id - b.id) }
}

/** Write one row at its scope by key — insert, or update the row under that key with the columns `row` states. */
export async function upsertGroupRow(db: Db, row: RoutineGroupInsert): Promise<RoutineGroupRow> {
	const [had] = await db
		.select({ id: schema.routineGroups.id })
		.from(schema.routineGroups)
		.where(
			and(
				eq(schema.routineGroups.scopeKind, row.scopeKind),
				eq(schema.routineGroups.scopeRef, row.scopeRef),
				eq(schema.routineGroups.key, row.key)
			)
		)
		.limit(1)
	const [out] = had
		? await db
				.update(schema.routineGroups)
				.set({ ...row, updatedAt: new Date() })
				.where(eq(schema.routineGroups.id, had.id))
				.returning()
		: await db.insert(schema.routineGroups).values(row).returning()
	invalidateRegistrations()
	return out as RoutineGroupRow
}

/**
 * Keep a routine group's cadence state on the session's own row (`state`) —
 * one statement: insert a change row that says nothing else, or set `state`
 * on the row already under that key. Invalidates nothing: the state is the
 * routine runtime's, read through its in-memory copy (`routines/state.ts`).
 */
export async function saveGroupState(
	db: Db,
	sessionId: number,
	key: string,
	state: Record<string, unknown>,
	origin: string
): Promise<void> {
	await db
		.insert(schema.routineGroups)
		.values({ ...scopeColumns({ kind: "session", sessionId }), key, isChange: true, origin, state })
		.onConflictDoUpdate({
			target: [schema.routineGroups.scopeKind, schema.routineGroups.scopeRef, schema.routineGroups.key],
			set: { state, updatedAt: new Date() }
		})
}

/** Remove every row at `scope`. */
export async function clearGroupScope(db: Db, scope: RegistrationScope): Promise<void> {
	await db.delete(schema.routineGroups).where(routineGroupScopeWhere(scope))
	invalidateRegistrations()
}

/** A genre's routine groups as stored: its declarations with an administrator's changes over them. */
export async function genreRoutineGroupsOf(db: Db, genreId: string): Promise<RoutineGroupDecl[]> {
	return genreLayerGroups(await groupRowsAt(db, { kind: "genre", genreId }))
}
