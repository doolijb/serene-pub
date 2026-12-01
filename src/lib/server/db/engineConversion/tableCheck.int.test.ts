import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import {
	makeUncleanPg16Copy,
	placePg16Small
} from "../../../../../scripts/fixtures/populate-pg16"
import { FIXTURES } from "../../attic/testFixture"
import { resolveEngineEntry, resolvePageinspectBundle } from "./engines"

const PAGE = 8192

/** The stage Workers' shared helpers are plain JavaScript; loading them by URL keeps them out of the type check. */
const COMMON_URL = new URL("./children/common.mjs", import.meta.url).href

let root: string
let small16: string
let caseNo = 0
/** The edited database: closed after the edits, after VACUUM, and after a vacuum that truncated. */
let edited: { dirty: string; vacuumed: string; truncated: string }
/** A healthy database with one table, `victim`, of many pages; damage cases copy it. */
let victimBase: string

interface Check {
	checked: boolean
	suspectTables: string[]
	uncheckedTables: number
	checkedTables: number
	entries: number
	ms: number
	notChecked: Array<{ table: string; why: string }>
}

async function open16(dir: string, withExtension: boolean) {
	const mod = await import(resolveEngineEntry("engine16"))
	const PGlite = mod.PGlite ?? mod.default?.PGlite
	const bundle = resolvePageinspectBundle()
	if (bundle === null) throw new Error("no pageinspect bundle")
	const pg = new PGlite(
		dir,
		withExtension
			? {
					extensions: {
						pageinspect: {
							name: "pageinspect",
							setup: async () => ({ bundlePath: new URL(bundle) })
						}
					}
				}
			: undefined
	)
	await pg.waitReady
	return pg
}

/** Opens `dir`, runs the table check, closes. */
async function check(dir: string, budgetMs = 600_000): Promise<Check> {
	const { checkTableFiles } = await import(/* @vite-ignore */ COMMON_URL)
	const pg = await open16(dir, true)
	try {
		await pg.exec("create extension if not exists pageinspect")
		return (await checkTableFiles(pg, { budgetMs })) as Check
	} finally {
		await pg.close()
	}
}

/** Works on a closed folder: edits through the engine, then closes. */
async function edit(dir: string, sql: string[]) {
	const pg = await open16(dir, false)
	try {
		for (const s of sql) await pg.exec(s)
		await pg.exec("checkpoint")
	} finally {
		await pg.close()
	}
}

function copyDir(from: string, name: string): string {
	const dest = path.join(root, `${name}-${++caseNo}`)
	fs.cpSync(from, dest, { recursive: true })
	return dest
}

async function heapFile(dir: string, table: string): Promise<string> {
	const pg = await open16(dir, false)
	try {
		const rel = (
			await pg.query(
				`select pg_relation_filepath('${table}'::regclass) as p`
			)
		).rows[0].p
		return path.join(dir, rel)
	} finally {
		await pg.close()
	}
}

function expectSilent(r: Check) {
	expect(r.checked).toBe(true)
	expect(r.suspectTables).toEqual([])
	expect(r.checkedTables).toBeGreaterThan(0)
}

beforeAll(async () => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-vitest-pg11-"))
	small16 = path.join(root, "small16")
	await placePg16Small(small16)

	// The edited database.
	const base = path.join(root, "edited-base")
	let pg = await open16(base, false)
	await pg.exec(`
		create table churn(id serial primary key, k int, v text) with (fillfactor=70);
		create index churn_k on churn(k);
		create table dupes(id serial primary key, k int);
		create index dupes_k on dupes(k);
		create table partial_only(id int, k int);
		create index partial_only_k on partial_only(k) where k % 2 = 0;
		create table hash_only(id int, k int);
		create index hash_only_k on hash_only using hash (k);
		create table noindex(a int, b text);
		create unlogged table unl(id int primary key, t text);
		insert into churn(k, v) select g % 500, repeat('x', 100) from generate_series(1, 20000) g;
		insert into dupes(k) select g % 7 from generate_series(1, 20000) g;
		reindex index dupes_k;
		insert into partial_only select g, g from generate_series(1, 500) g;
		insert into hash_only select g, g from generate_series(1, 500) g;
		insert into noindex select g, 'n' from generate_series(1, 2000) g;
		insert into unl select g, 'u' from generate_series(1, 1000) g;
		update churn set v = repeat('y', 100) where id % 3 = 0;
		update churn set k = k + 1000 where id % 5 = 0;
		delete from churn where id % 7 = 0;
		delete from noindex where a % 2 = 0;
		delete from dupes where id % 3 = 0;
		delete from unl where id % 2 = 0;
	`)
	try {
		await pg.exec(
			"begin; insert into churn(k, v) select 1, 'rb' from generate_series(1, 3000); rollback;"
		)
	} catch {
		// A failed rollback block leaves nothing to undo.
	}
	await pg.exec(
		"begin; insert into churn(k, v) values (1, 'a'); savepoint s; insert into churn(k, v) select 2, 'b' from generate_series(1, 500); rollback to s; commit"
	)
	// Index scans that meet dead heap rows mark their index entries dead.
	await pg.exec("set enable_seqscan = off; set enable_bitmapscan = off")
	for (let i = 0; i < 2; i++) {
		await pg.query("select count(*) from churn where k between 0 and 2000")
		await pg.query("select count(*) from dupes where k between 0 and 10")
		await pg.query("select count(*) from unl where id > 0")
	}
	await pg.exec("reset enable_seqscan; reset enable_bitmapscan; checkpoint")
	await pg.close()
	edited = {
		dirty: path.join(root, "edited-dirty"),
		vacuumed: path.join(root, "edited-vacuumed"),
		truncated: path.join(root, "edited-truncated")
	}
	fs.cpSync(base, edited.dirty, { recursive: true })
	await edit(base, [
		"vacuum churn",
		"vacuum dupes",
		"vacuum noindex",
		"vacuum unl"
	])
	fs.cpSync(base, edited.vacuumed, { recursive: true })
	await edit(base, [
		"delete from churn where id > 12000",
		"vacuum churn",
		"truncate noindex"
	])
	fs.cpSync(base, edited.truncated, { recursive: true })

	victimBase = path.join(root, "victim-base")
	pg = await open16(victimBase, false)
	await pg.exec(`
		create table victim(id serial primary key, v text);
		insert into victim(v) select repeat('v', 100) from generate_series(1, 5000) g;
		create table bystander(id serial primary key, v text);
		insert into bystander(v) select 'b' from generate_series(1, 50) g;
		checkpoint;
	`)
	await pg.close()
}, 300_000)

afterAll(() => {
	if (root) fs.rmSync(root, { recursive: true, force: true })
})

describe("the table check stays silent on healthy databases", () => {
	it("is silent on the edited database, before any VACUUM (updates, deletes, rollbacks, HOT, dead index entries, posting lists)", async () => {
		// The preconditions are real: dead index entries and posting lists exist.
		const pg = await open16(edited.dirty, true)
		try {
			await pg.exec("create extension pageinspect")
			const facts = (
				await pg.query(`
					select count(*) filter (where i.dead)::int as dead,
					       count(*) filter (where i.tids is not null)::int as posting
					from generate_series(1, (pg_relation_size('churn_k')/8192)::int - 1) g,
					     lateral bt_page_stats('churn_k', g) s,
					     lateral bt_page_items('churn_k', g) i
					where s.type = 'l'
					union all
					select count(*) filter (where i.dead)::int, count(*) filter (where i.tids is not null)::int
					from generate_series(1, (pg_relation_size('dupes_k')/8192)::int - 1) g,
					     lateral bt_page_stats('dupes_k', g) s,
					     lateral bt_page_items('dupes_k', g) i
					where s.type = 'l'`)
			).rows
			expect(facts.some((f: { dead: number }) => f.dead > 0)).toBe(true)
			expect(facts.some((f: { posting: number }) => f.posting > 0)).toBe(
				true
			)
		} finally {
			await pg.close()
		}
		const r = await check(copyDir(edited.dirty, "dirty"))
		expectSilent(r)
		expect(r.entries).toBeGreaterThan(10_000)
	}, 120_000)

	it("is silent on the edited database after VACUUM", async () => {
		expectSilent(await check(copyDir(edited.vacuumed, "vacuumed")))
	}, 120_000)

	it("is silent on a table VACUUM truncated", async () => {
		const r = await check(copyDir(edited.truncated, "truncated"))
		expectSilent(r)
	}, 120_000)

	it("is silent on an unlogged table, and counts it as checked", async () => {
		const r = await check(copyDir(edited.dirty, "unlogged"))
		expect(r.suspectTables).toEqual([])
		expect(r.notChecked.map((n) => n.table)).not.toContain("unl")
	}, 120_000)

	it("does not check a table whose only indexes are partial or non-btree, and does not call it suspect", async () => {
		const r = await check(copyDir(edited.dirty, "noindexes"))
		expect(r.suspectTables).toEqual([])
		for (const t of ["partial_only", "hash_only", "noindex"]) {
			expect(r.notChecked).toContainEqual({
				table: t,
				why: "no usable index"
			})
		}
	}, 120_000)

	it("is silent on the small fixture", async () => {
		expectSilent(await check(copyDir(small16, "small")))
	}, 120_000)

	it("is silent on a folder killed without closing, once the engine replayed its log", async () => {
		const unclean = path.join(root, "unclean16")
		await makeUncleanPg16Copy(small16, unclean)
		expectSilent(await check(unclean))
	}, 180_000)

	it.each([
		["big", path.join(FIXTURES, "serene-pub.db.tgz")],
		["tiny", path.join(FIXTURES, "tiny", "serene-pub.db.tgz")]
	])(
		"is silent on the %s 0.5.3 fixture",
		async (name, tgz) => {
			const source = path.join(root, `fixture-${name}`)
			fs.mkdirSync(source)
			execFileSync("tar", ["xzf", tgz, "-C", source])
			const r = await check(source)
			console.log(
				JSON.stringify({
					tableCheck: name,
					ms: r.ms,
					entries: r.entries,
					checkedTables: r.checkedTables,
					uncheckedTables: r.uncheckedTables,
					notChecked: r.notChecked
				})
			)
			expectSilent(r)
		},
		600_000
	)
})

describe("the table check flags a damaged table file by name", () => {
	async function damaged(
		name: string,
		hurt: (file: string, size: number) => void
	): Promise<Check> {
		const dir = copyDir(victimBase, name)
		const file = await heapFile(dir, "victim")
		const size = fs.statSync(file).size
		expect(size).toBeGreaterThan(20 * PAGE)
		hurt(file, size)
		return check(dir)
	}
	const expectVictim = (r: Check) => {
		expect(r.checked).toBe(true)
		expect(r.suspectTables).toEqual(["victim"])
	}

	it("a table file zeroed whole", async () => {
		expectVictim(
			await damaged("zeroed", (f, size) =>
				fs.writeFileSync(f, Buffer.alloc(size))
			)
		)
	}, 120_000)

	it("a table file truncated to zero", async () => {
		expectVictim(await damaged("empty", (f) => fs.truncateSync(f, 0)))
	}, 120_000)

	it("a table file truncated mid-page", async () => {
		expectVictim(
			await damaged("midpage", (f, size) =>
				fs.truncateSync(f, size - PAGE * 5 - 3000)
			)
		)
	}, 120_000)

	it("a table file truncated at a page boundary", async () => {
		expectVictim(
			await damaged("boundary", (f, size) =>
				fs.truncateSync(f, size - PAGE * 5)
			)
		)
	}, 120_000)

	it("one page zeroed", async () => {
		expectVictim(
			await damaged("onepage", (f) => {
				const fd = fs.openSync(f, "r+")
				try {
					fs.writeSync(fd, Buffer.alloc(PAGE), 0, PAGE, PAGE * 10)
				} finally {
					fs.closeSync(fd)
				}
			})
		)
	}, 120_000)

	it("the damaged table's neighbours stay unflagged", async () => {
		const r = await damaged("neighbour", (f) => fs.truncateSync(f, 0))
		expect(r.suspectTables).not.toContain("bystander")
		expect(r.checkedTables).toBeGreaterThan(1)
	}, 120_000)
})

describe("the table check's budget", () => {
	it("budget 0: no table is checked and none is suspect", async () => {
		const r = await check(copyDir(edited.dirty, "budget0"), 0)
		expect(r.checked).toBe(true)
		expect(r.checkedTables).toBe(0)
		expect(r.entries).toBe(0)
		expect(r.suspectTables).toEqual([])
		expect(r.uncheckedTables).toBeGreaterThan(0)
		for (const n of r.notChecked) {
			expect(["too large", "no usable index"]).toContain(n.why)
		}
	}, 120_000)

	it("the result stays small", async () => {
		const r = await check(copyDir(edited.dirty, "small-result"), 0)
		expect(r.notChecked.length).toBeLessThanOrEqual(20)
		expect(r.suspectTables.length).toBeLessThanOrEqual(20)
	}, 120_000)
})
