/**
 * Guard 1 of 2 — `characters/versions.ts` is the one writer of three tables.
 *
 * > "A module owns its data and every write to it; peers use its contract
 * > (events, sockets, SDK ports), never its tables or internals. Two writers of
 * > one thing is a bug."  (P2)
 *
 * `lorebook_bindings`, `characters` and `character_versions` hold one thing — a
 * card or cast member and every version of it — and since S4 stage 1 only
 * `src/lib/server/characters/versions.ts` may INSERT into them. A second insert
 * site is how a card ends up with a current-version row that the version table
 * never heard of. The attic (`src/lib/server/attic/`) is exempt: it replays
 * 0.5.3 data and predates the module.
 *
 * The seven Memory columns of `character_versions` are guarded for updates
 * too: no `.set(...)` outside `versions.ts` may set one, or take an argument
 * the scan cannot see into (not an object literal, or one with a spread).
 * Three further cases count: raw SQL text `UPDATE character_versions` that names a
 * Memory column, a computed key / method / accessor in the `.set({...})` object,
 * and an update chain held in a variable (resolved to its table, or opaque when
 * its table cannot be resolved).
 *
 * ## What this asserts
 *
 *   - no call `<anything>.insert(<ref>)` where `<ref>` resolves to
 *     `lorebookBindings`, `characters` or `characterVersions`;
 *   - no string or template literal containing `INSERT INTO` + one of
 *     `lorebook_bindings`, `characters`, `character_versions` (quoted or not,
 *     any case).
 *
 * Both outside `versions.ts`. A table reference is resolved SYNTACTICALLY, per
 * file (see `guardScan.ts`): a namespace import of `db/schema`, a named import,
 * a local `const X = <ref>`, or `alias(<ref>, "…")`.
 *
 * ## Scope
 *
 * Every `src/**\/*.ts` except `*.test.ts` / `*.spec.ts`, `src/lib/server/attic/**`
 * and `db/schema.ts` (the definitions). Test FILES are out of scope — they build
 * fixtures, and product code is what the rule is about. Test HELPERS that are not
 * `.test.ts` (`pipelines/testing/fixtures.ts`, `utils/testDb.ts`) ARE scanned.
 *
 * ## Adding an exception
 *
 * Add `{ file, table, reason }` to `ALLOWED` — repo-relative POSIX path, no line
 * number, so edits don't break it. The list is checked in BOTH directions: an
 * entry whose site no longer exists fails and names itself for deletion. It is
 * empty on purpose; the answer to a finding is to move the insert into the
 * versions module, not to list it.
 *
 * ## Blind spots
 *
 * Raw SQL assembled from pieces (`"INSERT " + "INTO …"`), an insert through a
 * table handle passed as a parameter, and `db.execute(sql…)` built at runtime are
 * invisible to a syntactic scan.
 */

import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, test } from "vitest"
import { MEMORY_COLUMN_KEYS } from "$lib/shared/lorebooks/castMemory"
import { scanAll, scanSource, snake, type GuardTable } from "./guardScan"

const ROOT = resolve(fileURLToPath(import.meta.url), "../../../../..")
const WRITER = "src/lib/server/characters/versions.ts"
const GUARDED: ReadonlySet<GuardTable> = new Set([
	"lorebookBindings",
	"characters",
	"characterVersions"
])

interface Allowed {
	file: string
	table: GuardTable
	reason: string
}

/** Empty on purpose — see the header. */
const ALLOWED: Allowed[] = []

interface Finding {
	file: string
	line: number
	table: GuardTable
	via: "insert()" | "INSERT INTO"
}

const findingsOf = (file: string, text: string): Finding[] => {
	const r = scanSource(file, text)
	return [
		...r.inserts
			.filter((h) => GUARDED.has(h.table))
			.map((h) => ({ file, ...h, via: "insert()" as const })),
		...r.sqlInserts
			.filter((h) => GUARDED.has(h.table))
			.map((h) => ({ file, ...h, via: "INSERT INTO" as const }))
	]
}

describe("versions.ts is the one writer of lorebook_bindings / characters / character_versions", () => {
	test("scanner positive controls", () => {
		const src = `
import * as schema from "$lib/server/db/schema"
import { characterVersions } from "$lib/server/db/schema"
const lb = schema.lorebookBindings
async function f(tx: any, db: any) {
	await tx.insert(schema.characters).values({})
	await db.insert(lb).values({})
	await tx.insert(characterVersions).values({})
	await tx.insert(schema.lorebookEntries).values({})
	await tx.execute("INSERT INTO character_versions (id) VALUES (1)")
}`
		const f = findingsOf("src/x.ts", src)
		expect(f.map((x) => `${x.table}:${x.via}`).sort()).toEqual([
			"characterVersions:INSERT INTO",
			"characterVersions:insert()",
			"characters:insert()",
			"lorebookBindings:insert()"
		])
		expect(
			findingsOf(
				"src/x.ts",
				`import * as schema from "$lib/server/db/schema"
tx.insert(schema.lorebookEntries)`
			)
		).toEqual([])
	})

	const all = scanAll(ROOT)
	const found: Finding[] = []
	for (const [file, r] of all) {
		if (file === WRITER) continue
		found.push(
			...r.inserts
				.filter((h) => GUARDED.has(h.table))
				.map((h) => ({ file, ...h, via: "insert()" as const })),
			...r.sqlInserts
				.filter((h) => GUARDED.has(h.table))
				.map((h) => ({ file, ...h, via: "INSERT INTO" as const }))
		)
	}
	const listed = (f: Finding) =>
		ALLOWED.some((a) => a.file === f.file && a.table === f.table)

	test("no insert outside versions.ts", () => {
		const bad = found
			.filter((f) => !listed(f))
			.map((f) => `${f.file}:${f.line} ${f.table} (${f.via})`)
		expect(bad, `insert outside ${WRITER}`).toEqual([])
	})

	/** A Memory-column write, or a `.set(...)` the scan cannot see into, on `character_versions`. */
	const memoryWritesOf = (file: string, r: ReturnType<typeof scanSource>) => [
		...r.columns
			.filter(
				(c) =>
					c.table === "characterVersions" &&
					c.kind === "write" &&
					(MEMORY_COLUMN_KEYS as readonly string[]).includes(c.column)
			)
			.map((c) => `${file}:${c.line} ${c.column}`),
		...r.opaqueSets
			.filter((h) => h.table === "characterVersions")
			.map((h) => `${file}:${h.line} (opaque set)`),
		...r.sqlUpdates
			.filter(
				(h) =>
					h.table === "characterVersions" &&
					MEMORY_COLUMN_KEYS.some((k) => h.columns.includes(snake(k)))
			)
			.map((h) => `${file}:${h.line} (raw SQL update)`)
	]

	test("raw SQL, computed-key and variable-chain controls", () => {
		const head = `import * as schema from "$lib/server/db/schema"\n`
		const hits = (body: string) =>
			memoryWritesOf("src/x.ts", scanSource("src/x.ts", `${head}${body}`))
		expect(
			hits(
				"db.execute(sql`UPDATE character_versions SET remembers_as_of_year = ${y} WHERE id = ${id}`)"
			)
		).toHaveLength(1)
		expect(
			hits('x("update character_versions set nothing_before_day = 1")')
		).toHaveLength(1)
		expect(
			hits("tx.update(schema.characterVersions).set({ [k]: v })")
		).toHaveLength(1)
		expect(
			hits(
				"const q = tx.update(schema.characterVersions); await q.set({ remembersAsOfYear: 1 })"
			)
		).toHaveLength(1)
		expect(
			hits("const q = tx.update(tableOf(x)); await q.set({ a: 1 })")
		).toEqual(["src/x.ts:2 (opaque set)"])
		expect(hits("x(\"UPDATE character_versions SET name = 'x'\")")).toEqual(
			[]
		)
		expect(hits("map.set(k, v); store.set(v)")).toEqual([])
		expect(
			hits(
				"const m = new Map(); m.set(k, v); const q = tx.update(schema.lorebookEntries); await q.set({ a: 1 })"
			)
		).toEqual([])
	})

	test("memory-write scanner positive controls", () => {
		const head = `import * as schema from "$lib/server/db/schema"\n`
		const found = (set: string) =>
			memoryWritesOf(
				"src/x.ts",
				scanSource(
					"src/x.ts",
					`${head}tx.update(schema.characterVersions).set(${set}).where(x)`
				)
			)
		expect(found("{ remembersAsOfYear: 3 }")).toHaveLength(1)
		expect(found("castMemoryColumns(x)")).toHaveLength(1)
		expect(found("{ ...x }")).toHaveLength(1)
		expect(found("{ get remembersAsOfYear() { return 3 } }")).toEqual([
			"src/x.ts:2 (opaque set)"
		])
		expect(found("{ remembersAsOfYear() { return 3 } }")).toEqual([
			"src/x.ts:2 (opaque set)"
		])
		expect(found("{ extensions: {} }")).toEqual([])
	})

	test("no write of a Memory column outside versions.ts", () => {
		const bad: string[] = []
		for (const [file, r] of all) {
			if (file === WRITER) continue
			bad.push(...memoryWritesOf(file, r))
		}
		expect(bad, `Memory column write outside ${WRITER}`).toEqual([])
	})

	test("every allowlist entry still has its site", () => {
		const stale = ALLOWED.filter(
			(a) => !found.some((f) => f.file === a.file && f.table === a.table)
		).map((a) => `${a.file} ${a.table}: ${a.reason}`)
		expect(stale, "stale allowlist entries — delete them").toEqual([])
	})
})
