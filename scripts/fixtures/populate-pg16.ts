/**
 * populate-pg16 — builds the small Postgres 16 PGlite data directory the engine
 * converter (`src/lib/server/db/engineConversion/`) is tested against.
 *
 * Everything is written through the 16 engine (`resolveEngineEntry("engine16")`,
 * never an `@electric-sql/pglite` import of this file's own): the SHIPPED
 * migrations first, then synthetic rows, then CHECKPOINT and a clean close.
 * Every value is invented; no real pub's data, names or text appear.
 *
 * Content (schema `pg16_fixture` unless a `public` table is named):
 *   type_matrix   one column per distinct `format_type` of every column of every
 *                 `public` table, ~10 rows per type (typical, edge, NULL). A type
 *                 with no value generator makes the script throw.
 *   gen_probe     GENERATED ALWAYS ... STORED whose expression holds a backslash
 *                 in a standard string literal, an IDENTITY BY DEFAULT column and
 *                 an IDENTITY ALWAYS column.
 *   escapes       text / json / jsonb / text[] holding tabs, newlines, carriage
 *                 returns, backslashes, the two characters `\N`, `\.`, quotes,
 *                 `,{}"` and NULL in array elements, emoji, CJK and a 100 KB line.
 *                 NUL (`\u0000`) cannot be stored in text / json / jsonb, so
 *                 `\u0001` and `\x7f` stand in as the nearest control characters.
 *   empty_table   no rows.
 *   untouched_seq a sequence nothing called `nextval` on (`is_called` false).
 *   dead_tuples   rows inserted, half updated, a quarter deleted, no VACUUM.
 *   bulk_text     104 rows of ~200 KB repetitive text (above 16 MB as text).
 *   unclean_marks empty here; `makeUncleanPg16Copy` commits rows into it.
 * In `public`: users / characters / lorebooks / lorebook_entries /
 * lorebook_bindings / sessions / session_messages rows, so every generated
 * column of the app's schema holds a value.
 *
 * Usage:
 *   npx tsx scripts/fixtures/populate-pg16.ts [--out <dir>]
 * builds in a scratch dir under the OS temp dir, writes `serene-pub.db.tgz`
 * (the cleanly closed directory, tarred) and `MANIFEST.json` to <dir>
 * (default `src/lib/server/db/fixtures/pg16/small/`), removes the scratch dir.
 *
 * Tests call `placePg16Small` and `makeUncleanPg16Copy` only. No top-level
 * await: tests import this module.
 */
import { execFileSync, spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { resolveEngineEntry } from "../../src/lib/server/db/engineConversion/engines"

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const MIGRATIONS = path.join(REPO, "drizzle")
const DEFAULT_OUT = path.join(REPO, "src/lib/server/db/fixtures/pg16/small")
const TGZ_NAME = "serene-pub.db.tgz"

export interface Pg16FixtureFacts {
	/** `"schema.table" → rows`, every user table. */
	counts: Record<string, number>
	lastMigrationTag: string
	engineVersion: string
	serverVersion: string
	/** The distinct column types of `public` the type matrix was built from. */
	types: string[]
}

type Engine = {
	query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>
	exec: (sql: string) => Promise<unknown>
	close: () => Promise<void>
	waitReady: Promise<void>
	dumpDataDir: (c?: "gzip" | "auto" | "none") => Promise<Blob | File>
}

async function openEngine(dir: string): Promise<Engine> {
	const { PGlite } = await import(resolveEngineEntry("engine16"))
	const pg = new PGlite(dir) as Engine
	await pg.waitReady
	return pg
}

function engineVersionOf(): string {
	let p = fileURLToPath(resolveEngineEntry("engine16"))
	for (;;) {
		const pkg = path.join(path.dirname(p), "package.json")
		if (fs.existsSync(pkg)) {
			const j = JSON.parse(fs.readFileSync(pkg, "utf8"))
			if (j.name && j.version) return `${j.name}@${j.version}`
		}
		const up = path.dirname(path.dirname(p))
		if (up === path.dirname(p) || up === p)
			throw new Error("no engine package.json")
		p = path.dirname(p)
	}
}

// ─── value generators ───────────────────────────────────────────────────────

const ROWS_PER_TYPE = 10

const qi = (s: string) => '"' + s.replace(/"/g, '""') + '"'

/** A Postgres text[] literal; `null` elements are NULL. */
function arrayLiteral(items: (string | null)[]): string {
	return (
		"{" +
		items
			.map((x) =>
				x === null
					? "NULL"
					: '"' + x.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'
			)
			.join(",") +
		"}"
	)
}

/** Ten text-literal values for a column type (cast on insert); index 9 is NULL. */
function valuesFor(type: string): (string | null)[] {
	const varchar = /^character varying\((\d+)\)$/.exec(type)
	if (varchar) {
		const n = Number(varchar[1])
		return [
			"",
			"a",
			"plain text",
			"x".repeat(n),
			"y".repeat(Math.max(0, n - 1)),
			"tab\there",
			'quote\'s "double"',
			"日本語 😀".slice(0, n),
			"back\\slash".slice(0, n),
			null
		]
	}
	switch (type) {
		case "bigint":
			return [
				"0",
				"1",
				"-1",
				"42",
				"4294967296",
				"-4294967296",
				"9223372036854775807",
				"-9223372036854775808",
				"123456789012",
				null
			]
		case "boolean":
			return [
				"true",
				"false",
				"true",
				"false",
				"true",
				"false",
				"true",
				"false",
				"true",
				null
			]
		case "integer":
			return [
				"0",
				"1",
				"-1",
				"42",
				"65536",
				"-65536",
				"2147483647",
				"-2147483648",
				"7",
				null
			]
		case "integer[]":
			return [
				"{}",
				"{1,2,3}",
				"{-1,NULL,2147483647}",
				"{0}",
				"{{1,2},{3,4}}",
				"{-2147483648}",
				"{NULL}",
				"{5,5,5}",
				"{1}",
				null
			]
		case "json":
			return [
				"{}",
				"[]",
				"null",
				'{"a":1,"b":[1,2,{"c":null}]}',
				'"str"',
				"1.5",
				'[1,"two",null,true]',
				'{"k":"line\\nbreak\\ttab"}',
				'{"dup":1,"dup":2}',
				null
			]
		case "jsonb":
			return [
				"{}",
				"[]",
				"null",
				'{"a":1,"b":[1,2,{"c":null}]}',
				'"str"',
				"-1.50",
				'[1,"two",null,true]',
				'{"k":"line\\nbreak\\ttab","z":{"y":[]}}',
				'{"big":123456789012345678901234567890}',
				null
			]
		case "numeric":
			return [
				"0",
				"-0.5",
				"123456789012345678901234567890.123456789012345678901234567890",
				"0.000000000000000000000000000001",
				"99999999999999999999.99",
				"-1",
				"3.14159265358979323846264338327950288",
				"0.1",
				"100000000000000000000000",
				null
			]
		case "real":
			return [
				"0.1",
				"3.4028235e38",
				"-3.4028235e38",
				"1e-45",
				"0",
				"-1.5",
				"16777216",
				"123456.79",
				"1.17549435e-38",
				null
			]
		case "real[]":
			return [
				"{}",
				"{0.1,0.2}",
				"{3.4028235e38,-3.4028235e38}",
				"{1e-45}",
				"{NULL,1.5}",
				"{0}",
				"{-0.1,0.30000001}",
				"{16777216}",
				"{1.17549435e-38}",
				null
			]
		case "text":
			return [
				"",
				" ",
				"plain",
				"tab\there",
				"line1\nline2",
				'quote\'s "double"',
				"emoji 😀🎉 and 日本語",
				"back\\slash \\N",
				'multi\r\nline\ttext,{}"',
				null
			]
		case "text[]":
			return [
				"{}",
				'{""}',
				"{a,b}",
				'{"a,b","c d"}',
				"{NULL}",
				arrayLiteral(['"q"', "back\\slash"]),
				'{"{x}"}',
				arrayLiteral(["tab\there", "line\nbreak"]),
				"{日本,😀}",
				null
			]
		case "timestamp without time zone":
			return [
				"2024-02-29 12:34:56.123456",
				"1970-01-01 00:00:00",
				"0001-01-01 00:00:00",
				"9999-12-31 23:59:59.999999",
				"2000-01-01 00:00:00.5",
				"1969-12-31 23:59:59.000001",
				"4713-01-01 00:00:00 BC",
				"2038-01-19 03:14:08",
				"1999-12-31 23:59:59.999",
				null
			]
		case "timestamp with time zone":
			return [
				"2024-02-29 12:34:56.123456+00",
				"2024-06-01 08:00:00-05",
				"2024-06-01 08:00:00+05:30",
				"2024-06-01 08:00:00+13",
				"0001-01-01 00:00:00+00",
				"9999-12-31 23:59:59.999999+00",
				"1970-01-01 00:00:00-12",
				"2000-01-01 00:00:00.5+05:45",
				"4713-01-01 00:00:00+00 BC",
				null
			]
		case "uuid":
			return [
				"00000000-0000-0000-0000-000000000000",
				"ffffffff-ffff-ffff-ffff-ffffffffffff",
				"11111111-2222-3333-4444-555555555555",
				"0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
				"deadbeef-dead-4eef-beef-deadbeefdead",
				"01234567-89ab-4cde-8f01-23456789abcd",
				"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
				"12345678-1234-4234-9234-123456789012",
				"fedcba98-7654-4321-8fed-cba987654321",
				null
			]
	}
	throw new Error(
		`populate-pg16: no value generator for column type "${type}"; add one`
	)
}

// ─── escape samples ─────────────────────────────────────────────────────────

const HUNDRED_KB_LINE = "0123456789abcdef".repeat(6400)

const ESCAPE_SAMPLES: string[] = [
	"tab\there",
	"line1\nline2",
	"cr\r\nlf\rbare",
	"back\\slash",
	"\\N",
	"N",
	"\\\\N",
	"\\.",
	"say \"hi\" and 'bye'",
	',{}"',
	"emoji 😀🎉",
	"日本語のテキスト",
	"\u0001ctrl\x7f",
	"",
	"trailing\\",
	HUNDRED_KB_LINE
]

// ─── builder ────────────────────────────────────────────────────────────────

async function lastMigrationTag(): Promise<string> {
	const journal = JSON.parse(
		fs.readFileSync(path.join(MIGRATIONS, "meta/_journal.json"), "utf8")
	) as { entries: { tag: string }[] }
	return journal.entries[journal.entries.length - 1].tag
}

async function countAll(pg: Engine): Promise<Record<string, number>> {
	const tables = await pg.query(
		`select n.nspname as s, c.relname as t from pg_class c
		 join pg_namespace n on n.oid = c.relnamespace
		 where c.relkind in ('r','p') and n.nspname not in ('pg_catalog','information_schema')
		   and n.nspname not like 'pg_toast%' and n.nspname not like 'pg_temp%'
		 order by 1, 2`
	)
	const counts: Record<string, number> = {}
	for (const r of tables.rows) {
		const res = await pg.query(
			`select count(*)::int as n from ${qi(r.s)}.${qi(r.t)}`
		)
		counts[`${r.s}.${r.t}`] = res.rows[0].n
	}
	return counts
}

async function insertTypeMatrix(pg: Engine): Promise<string[]> {
	const found = await pg.query(
		`select distinct format_type(a.atttypid, a.atttypmod) as t
		 from pg_attribute a
		 join pg_class c on c.oid = a.attrelid
		 join pg_namespace n on n.oid = c.relnamespace
		 where n.nspname = 'public' and c.relkind in ('r','p')
		   and a.attnum > 0 and not a.attisdropped
		 order by 1`
	)
	const types: string[] = found.rows.map((r) => r.t)
	const generated = types.map((t) => ({ type: t, values: valuesFor(t) }))
	const cols = generated.map((g, i) => `c${i} ${g.type}`)
	await pg.exec(
		`create table pg16_fixture.type_matrix (id integer generated by default as identity primary key, ${cols.join(", ")})`
	)
	await pg.exec(
		`comment on table pg16_fixture.type_matrix is '${generated
			.map((g, i) => `c${i}=${g.type}`)
			.join("; ")
			.replace(/'/g, "''")}'`
	)
	for (let row = 0; row < ROWS_PER_TYPE; row++) {
		const names = generated.map((_, i) => `c${i}`).join(", ")
		const params = generated
			.map((g, i) => `$${i + 1}::text::${g.type}`)
			.join(", ")
		await pg.query(
			`insert into pg16_fixture.type_matrix (${names}) values (${params})`,
			generated.map((g) => g.values[row])
		)
	}
	return types
}

async function insertEscapes(pg: Engine): Promise<void> {
	await pg.exec(
		`create table pg16_fixture.escapes (
			id integer generated by default as identity primary key,
			t text, j json, jb jsonb, a text[]
		)`
	)
	const ins = `insert into pg16_fixture.escapes (t, j, jb, a) values ($1::text, $2::json, $3::jsonb, $4::text[])`
	for (const s of ESCAPE_SAMPLES) {
		await pg.query(ins, [
			s,
			JSON.stringify({ v: s }),
			JSON.stringify([s, { n: null }]),
			arrayLiteral([s, null, s + ',{}"', ""])
		])
	}
	await pg.query(ins, [null, null, null, null])
}

async function insertSynthetic(pg: Engine): Promise<string[]> {
	await pg.exec(`create schema pg16_fixture`)
	const types = await insertTypeMatrix(pg)

	await pg.exec(`
		create table pg16_fixture.gen_probe (
			id integer generated by default as identity primary key,
			seq_always integer generated always as identity,
			body text not null,
			body_fixed text generated always as (replace(body, '\\', '/')) stored
		)`)
	for (const body of ["C:\\temp\\file", "no backslash", "", "a\\b\\\\c"]) {
		await pg.query(
			`insert into pg16_fixture.gen_probe (body) values ($1)`,
			[body]
		)
	}
	await pg.exec(
		`insert into pg16_fixture.gen_probe (id, body) values (1000, 'explicit identity value')`
	)

	await insertEscapes(pg)

	await pg.exec(
		`create table pg16_fixture.empty_table (id integer primary key, note text)`
	)
	await pg.exec(`create sequence pg16_fixture.untouched_seq`)

	await pg.exec(
		`create table pg16_fixture.dead_tuples (id integer generated by default as identity primary key, payload text not null)`
	)
	await pg.exec(
		`insert into pg16_fixture.dead_tuples (payload) select 'row ' || g || ' ' || repeat('p', 50) from generate_series(1, 400) g`
	)
	await pg.exec(
		`update pg16_fixture.dead_tuples set payload = payload || ' updated' where id % 2 = 0`
	)
	await pg.exec(`delete from pg16_fixture.dead_tuples where id % 4 = 0`)

	await pg.exec(
		`create table pg16_fixture.bulk_text (id integer generated by default as identity primary key, body text not null)`
	)
	await pg.exec(
		`insert into pg16_fixture.bulk_text (body)
		 select 'row ' || g || ': ' || repeat('lorem ipsum dolor sit amet ', 7500) from generate_series(1, 104) g`
	)

	await pg.exec(
		`create table pg16_fixture.unclean_marks (id integer generated by default as identity primary key, note text not null)`
	)

	await insertAppRows(pg)
	return types
}

/** Minimum parent rows for the app's generated columns and the restore probe's tables. */
async function insertAppRows(pg: Engine): Promise<void> {
	const user = (await pg.query(`select id from users order by id limit 1`))
		.rows[0]?.id
	if (user === undefined)
		throw new Error("populate-pg16: migrations left no user row")
	const book = (
		await pg.query(
			`insert into lorebooks (name, user_id) values ('Fixture book', $1) returning id`,
			[user]
		)
	).rows[0].id
	await pg.query(
		`insert into lorebooks (name, user_id) values ('Second fixture book', $1)`,
		[user]
	)
	await pg.exec(
		`insert into pipeline_definition_registry (definition_id, kind) values ('core:entry/world-lore', 'entry-type')`
	)
	const reg = (
		await pg.query(
			`select version from pipeline_definition_registry where definition_id = 'core:entry/world-lore'`
		)
	).rows[0]
	const entries: [string | null, string][] = [
		[
			"Fixture place",
			"A synthetic place with a \\ backslash and 'quotes'."
		],
		[null, "An untitled synthetic entry."],
		["", "Empty-title entry\twith a tab."]
	]
	for (const [i, [title, content]] of entries.entries()) {
		await pg.query(
			`insert into lorebook_entries (lorebook_id, type_id, type_version, position, title, content)
			 values ($1, 'core:entry/world-lore', $2, $3, $4, $5)`,
			[book, reg.version, i, title, content]
		)
	}
	const char = (
		await pg.query(
			`insert into characters (user_id, name, description) values ($1, 'Fixture Character', 'A synthetic description.') returning id`,
			[user]
		)
	).rows[0].id
	await pg.query(
		`insert into characters (user_id, name, description) values ($1, 'Second Character', '')`,
		[user]
	)
	await pg.query(
		`insert into lorebook_bindings (lorebook_id, binding, character_id) values ($1, 'character', $2)`,
		[book, char]
	)
	const sess = (
		await pg.query(
			`insert into sessions (is_group, user_id) values (false, $1) returning id`,
			[user]
		)
	).rows[0].id
	for (const content of [
		"Hello there.",
		"",
		"Tab\tand newline\nand backslash \\ in a message."
	]) {
		await pg.query(
			`insert into session_messages (session_id, role, content) values ($1, 'user', $2)`,
			[sess, content]
		)
	}
}

/** Builds the fixture directory at `dir` (must not exist). */
export async function populatePg16(dir: string): Promise<Pg16FixtureFacts> {
	if (fs.existsSync(dir)) throw new Error(`populate-pg16: ${dir} exists`)
	const pg = await openEngine(dir)
	try {
		await migrate(drizzle(pg as never), { migrationsFolder: MIGRATIONS })
		const types = await insertSynthetic(pg)
		const counts = await countAll(pg)
		const serverVersion = (await pg.query(`show server_version`)).rows[0]
			.server_version
		await pg.exec("CHECKPOINT")
		await pg.close()
		return {
			counts,
			lastMigrationTag: await lastMigrationTag(),
			engineVersion: engineVersionOf(),
			serverVersion,
			types
		}
	} catch (e) {
		try {
			await pg.close()
		} catch {
			// the original error is the one to report
		}
		throw e
	}
}

/** Puts the small fixture at `dest` (must not exist): the committed tgz, else a build. */
export async function placePg16Small(dest: string): Promise<void> {
	if (fs.existsSync(dest)) throw new Error(`populate-pg16: ${dest} exists`)
	const tgz = path.join(DEFAULT_OUT, TGZ_NAME)
	if (fs.existsSync(tgz)) {
		fs.mkdirSync(dest, { recursive: true })
		execFileSync("tar", ["xzf", tgz, "-C", dest])
		return
	}
	await populatePg16(dest)
}

const UNCLEAN_CHILD = `
const [entry, dir] = process.argv.slice(1)
const { PGlite } = await import(entry)
const pg = new PGlite(dir)
await pg.waitReady
await pg.exec("begin; insert into pg16_fixture.unclean_marks (note) values ('after checkpoint 1'), ('after checkpoint 2'), ('after checkpoint 3'); commit")
process.stdout.write("committed\\n")
setInterval(() => {}, 1000)
`

/**
 * Copies `from` to `to`, then opens `to` in a child that commits rows and is
 * SIGKILLed: `to` holds a stale `postmaster.pid`, a pg_control that says the
 * cluster was in production, and committed rows only the WAL carries.
 */
export async function makeUncleanPg16Copy(
	from: string,
	to: string
): Promise<void> {
	if (fs.existsSync(to)) throw new Error(`populate-pg16: ${to} exists`)
	fs.cpSync(from, to, { recursive: true })
	const child = spawn(
		process.execPath,
		[
			"--input-type=module",
			"-e",
			UNCLEAN_CHILD,
			resolveEngineEntry("engine16"),
			to
		],
		{ stdio: ["ignore", "pipe", "pipe"] }
	)
	let stderr = ""
	child.stderr.on("data", (d) => (stderr += String(d)))
	const exited = new Promise<void>((resolve) =>
		child.once("exit", () => resolve())
	)
	try {
		await new Promise<void>((resolve, reject) => {
			let out = ""
			const timer = setTimeout(
				() => reject(new Error("populate-pg16: child never committed")),
				180_000
			)
			child.stdout.on("data", (d) => {
				out += String(d)
				if (out.includes("committed")) {
					clearTimeout(timer)
					resolve()
				}
			})
			child.once("exit", (code) => {
				clearTimeout(timer)
				reject(
					new Error(
						`populate-pg16: child exited ${code} before commit: ${stderr}`
					)
				)
			})
		})
	} finally {
		child.kill("SIGKILL")
		await exited
	}
}

// ─── CLI ────────────────────────────────────────────────────────────────────

function directoryBytes(dir: string): number {
	let total = 0
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, e.name)
		total += e.isDirectory() ? directoryBytes(p) : fs.statSync(p).size
	}
	return total
}

async function cli(): Promise<void> {
	const argv = process.argv.slice(2)
	const at = argv.indexOf("--out")
	const out = at >= 0 ? path.resolve(argv[at + 1]) : DEFAULT_OUT
	const scratch = fs.mkdtempSync(
		path.join(os.tmpdir(), "serene-pub-vitest-pg3-fixture-")
	)
	const dir = path.join(scratch, "data")
	try {
		const started = Date.now()
		const facts = await populatePg16(dir)
		const buildSeconds = (Date.now() - started) / 1000
		const dirBytes = directoryBytes(dir)

		const pg = await openEngine(dir)
		try {
			const again = await countAll(pg)
			for (const k of new Set([
				...Object.keys(again),
				...Object.keys(facts.counts)
			])) {
				if (again[k] !== facts.counts[k]) {
					throw new Error(
						`reopen count mismatch for ${k}: ${again[k]} vs ${facts.counts[k]}`
					)
				}
			}
		} finally {
			await pg.close()
		}
		// Tarred after the clean close, not by `dumpDataDir`: a dump taken from
		// an open engine carries `postmaster.pid` and an in-production control file.
		fs.mkdirSync(out, { recursive: true })
		execFileSync("tar", [
			"-I",
			"gzip -9",
			"-cf",
			path.join(out, TGZ_NAME),
			"-C",
			dir,
			"."
		])
		const bytes = fs.readFileSync(path.join(out, TGZ_NAME))
		const manifest = {
			generator: "scripts/fixtures/populate-pg16.ts",
			generatedAt: new Date().toISOString(),
			engine: facts.engineVersion,
			serverVersion: facts.serverVersion,
			lastMigrationTag: facts.lastMigrationTag,
			counts: facts.counts,
			columnTypes: facts.types,
			notes: [
				"All values are synthetic.",
				"NUL cannot be stored in text/json/jsonb: pg16_fixture.escapes uses U+0001 and U+007F as the nearest control characters.",
				"pg16_fixture.type_matrix: one column per distinct format_type of every public column, 10 rows each (typical, edge, one NULL row); column types are in the table comment.",
				"pg16_fixture.gen_probe: GENERATED ALWAYS STORED with a backslash in a standard string literal, IDENTITY BY DEFAULT and IDENTITY ALWAYS columns.",
				'pg16_fixture.escapes: tabs, newlines, CR, backslashes, \\N, \\., quotes, ,{}" and NULL array elements, emoji, CJK, a 100 KB line.',
				"pg16_fixture.empty_table has no rows; pg16_fixture.untouched_seq was never called.",
				"pg16_fixture.dead_tuples: 400 inserted, half updated, a quarter deleted, no VACUUM.",
				"pg16_fixture.bulk_text: 104 rows of ~200 KB repetitive text (above 16 MB).",
				"pg16_fixture.unclean_marks is empty; makeUncleanPg16Copy commits rows into it in a killed child.",
				"public: one user (from the migrations), characters, lorebooks, entries, a binding, a session and messages so every generated column holds a value."
			],
			tgzBytes: bytes.length,
			directoryBytes: dirBytes,
			buildSeconds
		}
		fs.writeFileSync(
			path.join(out, "MANIFEST.json"),
			JSON.stringify(manifest, null, "\t") + "\n"
		)
		console.log(
			JSON.stringify({
				out,
				tgzBytes: bytes.length,
				directoryBytes: dirBytes,
				buildSeconds
			})
		)
	} finally {
		fs.rmSync(scratch, { recursive: true, force: true })
	}
}

const invoked = process.argv[1] ? path.resolve(process.argv[1]) : ""
if (invoked === fileURLToPath(import.meta.url)) {
	cli().catch((e) => {
		console.error(e)
		process.exit(1)
	})
}
