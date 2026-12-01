/**
 * Restoring a backup made by the older database engine (Postgres 16).
 *
 * `restoreBackup` unpacks such an archive into a work folder, runs the
 * converter's stages on it, and swaps the converted database in. These tests
 * build everything at test time: a small Postgres 16 folder, its conversion
 * (the same call the boot makes, which writes the old-format archive), and a
 * data folder per case under one temp root. The old engine only ever opens a
 * copy.
 *
 * The properties: the conversion's own archive restores on the old engine and
 * on this one with the same rows; the lock is long while it converts and put
 * back after; a failure at any stage leaves the live install exactly as it
 * was and nothing behind; a disk refusal does the same; a restore is refused
 * while a conversion record is unfinished.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { createHash } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { PGlite } from "@electric-sql/pglite"
import { placePg16Small } from "../../../../scripts/fixtures/populate-pg16"
import { CONVERSION_LOCK_LENGTH } from "./engineConversion/boot"
import { resolveEngineEntry } from "./engineConversion/engines"
import { convertDirectory } from "./engineConversion/run"
import { createLockHeartbeat, DEFAULT_LOCK_LENGTH, setRunningLockLength } from "./lock.js"
import {
	BACKUP_META_SUFFIX,
	inspectArchive,
	readRecoveryLog,
	recoveryPaths,
	restoreBackup,
	type RecoveryPaths
} from "./recovery"

vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 })

const ARCHIVE = "serene-pub-old-engine.tgz"

let root: string
let caseNo = 0
/** Row counts of every `public` table of the Postgres 16 fixture. */
let originalCounts: Record<string, number>
/** The conversion's own old-format archive and its companion. */
let archiveFile: string
let companionFile: string

/** Sorted relative path and sha256 of every file under `dir`. */
function dirHash(dir: string): Record<string, string> {
	const files: string[] = []
	const walk = (d: string) => {
		for (const e of fs.readdirSync(d, { withFileTypes: true })) {
			const p = path.join(d, e.name)
			if (e.isDirectory()) walk(p)
			else if (e.isFile()) files.push(p)
		}
	}
	walk(dir)
	files.sort()
	const out: Record<string, string> = {}
	for (const f of files) {
		out[f.slice(dir.length + 1)] = createHash("sha256")
			.update(fs.readFileSync(f))
			.digest("hex")
	}
	return out
}

/** Per-table row counts of every table in `public`. */
async function countTables(pg: {
	query: (q: string) => Promise<{ rows: any[] }>
}): Promise<Record<string, number>> {
	const tables = (
		await pg.query(
			`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`
		)
	).rows.map((r) => r.table_name as string)
	const out: Record<string, number> = {}
	for (const t of tables) {
		out[t] = (await pg.query(`select count(*)::int as n from "public"."${t}"`)).rows[0].n
	}
	return out
}

/** A data folder with `backups/` holding the old-format archive and its companion. */
function newCase(): RecoveryPaths {
	const dataDir = path.join(root, `case${++caseNo}`, "data")
	const paths = recoveryPaths(dataDir)
	fs.mkdirSync(paths.backupsDir, { recursive: true })
	fs.copyFileSync(archiveFile, path.join(paths.backupsDir, ARCHIVE))
	fs.copyFileSync(companionFile, path.join(paths.backupsDir, ARCHIVE + BACKUP_META_SUFFIX))
	return paths
}

/** A live database in the running engine's format, at `paths.dbPath`. */
async function makeLiveDatabase(paths: RecoveryPaths): Promise<void> {
	const pg = new PGlite(paths.dbPath)
	await pg.waitReady
	await pg.exec(`create table keeper (id int, note text); insert into keeper values (1, 'live'), (2, 'live');`)
	await pg.close()
}

const readMeta = (paths: RecoveryPaths) =>
	JSON.parse(fs.readFileSync(paths.metaPath, "utf8")) as Record<string, any>

/** `meta.json` without the lock and the recovery log, as text. */
function metaWithout(paths: RecoveryPaths, ...keys: string[]): string {
	const meta = readMeta(paths)
	for (const k of keys) delete meta[k]
	return JSON.stringify(meta)
}

function leftovers(paths: RecoveryPaths): string[] {
	return fs
		.readdirSync(paths.dataDir)
		.filter(
			(n) => n.startsWith("serene-pub.db.restoring-") || n.startsWith("serene-pub.db.restore-failed-")
		)
}

/**
 * Zeroes, whole, the heap file of one leaf table (rows, a valid non-partial
 * btree index, no foreign key pointing at it, and not the migrations ledger,
 * whose loss would only make the boot run every migration again) of the Postgres 16 folder
 * `dir`, and returns the name the table check reports for it. The file is
 * found on a copy opened with the 16 engine; the copy is thrown away.
 */
async function zeroLeafTableFile(dir: string, scratch: string): Promise<string> {
	fs.cpSync(dir, scratch, { recursive: true })
	const { PGlite: PGlite16 } = await import(resolveEngineEntry("engine16"))
	const pg = new PGlite16(scratch)
	await pg.waitReady
	let found: { schema: string; table: string; file: string } | null = null
	try {
		const candidates = (
			await pg.query(`
				select n.nspname as schema, c.relname as "table", pg_relation_filepath(c.oid) as file
				from pg_class c join pg_namespace n on n.oid = c.relnamespace
				where c.relkind = 'r'
				  and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast', 'drizzle')
				  and not exists (select 1 from pg_constraint k where k.confrelid = c.oid)
				  and exists (
					select 1 from pg_index i
					join pg_class ic on ic.oid = i.indexrelid
					join pg_am am on am.oid = ic.relam
					where i.indrelid = c.oid and am.amname = 'btree'
					  and i.indisvalid and i.indpred is null)
				order by n.nspname, c.relname`)
		).rows as { schema: string; table: string; file: string }[]
		for (const c of candidates) {
			const n = (
				await pg.query(
					`select count(*)::int as n from "${c.schema}"."${c.table}"`
				)
			).rows[0].n as number
			if (n > 0 && fs.statSync(path.join(dir, c.file)).size > 0) {
				found = c
				break
			}
		}
	} finally {
		await pg.close()
		fs.rmSync(scratch, { recursive: true, force: true })
	}
	if (!found) throw new Error("the fixture has no leaf table holding rows")
	const file = path.join(dir, found.file)
	fs.writeFileSync(file, Buffer.alloc(fs.statSync(file).size))
	return found.schema === "public" ? found.table : `${found.schema}.${found.table}`
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

beforeAll(async () => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-vitest-pg5-"))
	const small16 = path.join(root, "small16")
	await placePg16Small(small16)

	// The original's counts, read from a copy with the old engine.
	const countCopy = path.join(root, "small16-count")
	fs.cpSync(small16, countCopy, { recursive: true })
	const { PGlite: PGlite16 } = await import(resolveEngineEntry("engine16"))
	const old = new PGlite16(countCopy)
	await old.waitReady
	try {
		originalCounts = await countTables(old)
	} finally {
		await old.close()
	}
	expect(Object.keys(originalCounts).length).toBeGreaterThan(0)

	// The conversion the boot runs, on a copy, writing the old-format archive.
	const source = path.join(root, "small16-convert")
	fs.cpSync(small16, source, { recursive: true })
	const archiveDir = path.join(root, "archive")
	fs.mkdirSync(archiveDir)
	archiveFile = path.join(archiveDir, ARCHIVE)
	companionFile = archiveFile + BACKUP_META_SUFFIX
	const converted = await convertDirectory({
		source,
		workDir: path.join(root, "convert-work"),
		target: path.join(root, "convert-target"),
		archiveTo: archiveFile,
		archiveMeta: { version: "0.0.0-test", cryptoSecretKey: "k" }
	})
	if (!converted.ok) throw new Error(`setup conversion failed at ${converted.stage}: ${converted.reason}`)
})

afterAll(() => {
	if (root) fs.rmSync(root, { recursive: true, force: true })
})

describe("the conversion's own old-format backup", () => {
	it("passes inspectArchive and restores on the old engine to the original's rows", async () => {
		expect(await inspectArchive(archiveFile)).toEqual({ ok: true })
		const { PGlite: PGlite16 } = await import(resolveEngineEntry("engine16"))
		const pg = await PGlite16.create({
			dataDir: path.join(root, "old-engine-restore"),
			loadDataDir: new Blob([fs.readFileSync(archiveFile)])
		})
		try {
			expect(await countTables(pg)).toEqual(originalCounts)
		} finally {
			await pg.close()
		}
	})

	it("restores through restoreBackup into the running engine's format with the same rows", async () => {
		const paths = newCase()
		const done = { stage: "done", id: "x", keptAs: "serene-pub.db.pg16-x" }
		fs.writeFileSync(
			paths.metaPath,
			JSON.stringify({ version: "9.9.9", cryptoSecretKey: "live", engineConversion: done })
		)
		const recordBefore = JSON.stringify(readMeta(paths).engineConversion)
		const backupsBefore = fs.readdirSync(paths.backupsDir).sort()

		const result = await restoreBackup(ARCHIVE, paths, { restoreUsers: false })

		expect(result.from).toBe(ARCHIVE)
		expect(fs.readFileSync(path.join(paths.dbPath, "PG_VERSION"), "utf8").trim()).toBe("18")
		const pg = new PGlite(paths.dbPath)
		await pg.waitReady
		try {
			expect(await countTables(pg)).toEqual(originalCounts)
		} finally {
			await pg.close()
		}
		expect(leftovers(paths)).toEqual([])
		expect(fs.readdirSync(paths.dataDir).filter((n) => n.includes("restoring"))).toEqual([])
		expect(fs.readdirSync(paths.backupsDir).sort()).toEqual(backupsBefore)
		const last = readRecoveryLog(paths).at(-1)
		expect(last).toMatchObject({ action: "restore", from: ARCHIVE, ok: true })
		expect(last?.detail).toContain("; converted from the older database engine first")
		expect(JSON.stringify(readMeta(paths).engineConversion)).toBe(recordBefore)
	})
})

describe("the table check on an old-format archive", () => {
	it("a damaged table's name goes in the recovery log, and a healthy archive's log has no such clause", async () => {
		const healthy = newCase()
		await restoreBackup(ARCHIVE, healthy, { restoreUsers: false })
		expect(readRecoveryLog(healthy).at(-1)?.detail).not.toContain("may be missing rows")

		const small = path.join(root, "damaged16")
		await placePg16Small(small)
		const table = await zeroLeafTableFile(small, path.join(root, "damaged16-probe"))
		const archiveDir = path.join(root, "damaged-archive")
		fs.mkdirSync(archiveDir)
		const damagedArchive = path.join(archiveDir, ARCHIVE)
		const converted = await convertDirectory({
			source: small,
			workDir: path.join(root, "damaged-work"),
			target: path.join(root, "damaged-target"),
			archiveTo: damagedArchive,
			archiveMeta: { version: "0.0.0-test", cryptoSecretKey: "k" }
		})
		if (!converted.ok) throw new Error(`setup conversion failed at ${converted.stage}: ${converted.reason}`)

		const paths = newCase()
		fs.copyFileSync(damagedArchive, path.join(paths.backupsDir, ARCHIVE))
		await restoreBackup(ARCHIVE, paths, { restoreUsers: false })
		const detail = readRecoveryLog(paths).at(-1)?.detail ?? ""
		expect(detail).toContain("; converted from the older database engine first")
		expect(detail).toContain(`the check found that ${table} may be missing rows`)
		expect(detail).toContain("keep the backup file until that has been looked at")
	})
})

describe("the lock while it converts", () => {
	it("is long during the conversion and put back after", async () => {
		const paths = newCase()
		const heartbeat = createLockHeartbeat({
			metaPath: paths.metaPath,
			dataDir: paths.dataDir,
			interval: 60_000
		})
		heartbeat.start()
		const seen = new Set<number>()
		const poll = setInterval(() => {
			try {
				const length = readMeta(paths).lock?.lockLength
				if (typeof length === "number") seen.add(length)
			} catch {
				// A read between writes; the next poll sees it.
			}
		}, 100)
		try {
			await restoreBackup(ARCHIVE, paths, { restoreUsers: false })
		} finally {
			clearInterval(poll)
		}
		try {
			expect(seen.has(CONVERSION_LOCK_LENGTH)).toBe(true)
			expect(readMeta(paths).lock.lockLength).toBe(DEFAULT_LOCK_LENGTH)
		} finally {
			heartbeat.stop()
		}
	})

	it("setRunningLockLength is null for a file no heartbeat here runs for", () => {
		expect(setRunningLockLength(path.join(root, "nowhere", "meta.json"), 5)).toBeNull()
	})
})

describe("a failed conversion leaves everything as it was", () => {
	it.each(["export:page", "schema", "restore:data", "verify", "seal"] as const)(
		"stopped at %s",
		async (failAt) => {
			const paths = newCase()
			await makeLiveDatabase(paths)
			fs.writeFileSync(
				paths.metaPath,
				JSON.stringify({ version: "9.9.9", cryptoSecretKey: "live" }, null, 2)
			)
			const heartbeat = createLockHeartbeat({
				metaPath: paths.metaPath,
				dataDir: paths.dataDir,
				interval: 60_000
			})
			heartbeat.start()
			try {
				const liveBefore = dirHash(paths.dbPath)
				const metaBefore = metaWithout(paths, "lock", "recoveryLog")
				const archiveBefore = dirHash(paths.backupsDir)

				await expect(
					restoreBackup(ARCHIVE, paths, { restoreUsers: false, conversionFailAt: failAt })
				).rejects.toThrow(
					`Restoring "${ARCHIVE}" failed: converting it to the newer database engine stopped at the `
				)

				expect(dirHash(paths.dbPath)).toEqual(liveBefore)
				expect(metaWithout(paths, "lock", "recoveryLog")).toBe(metaBefore)
				expect(readRecoveryLog(paths).at(-1)).toMatchObject({
					action: "restore",
					from: ARCHIVE,
					ok: false
				})
				expect(dirHash(paths.backupsDir)).toEqual(archiveBefore)
				expect(leftovers(paths)).toEqual([])
				expect(readMeta(paths).lock.lockLength).toBe(DEFAULT_LOCK_LENGTH)
			} finally {
				heartbeat.stop()
			}
		}
	)
})

describe("the disk preflight", () => {
	it("refuses with the free-space words and leaves nothing behind", async () => {
		const paths = newCase()
		await makeLiveDatabase(paths)
		const liveBefore = dirHash(paths.dbPath)
		const spy = vi.spyOn(fs, "statfsSync").mockReturnValue({
			type: 0,
			bsize: 4096,
			blocks: 10,
			bfree: 1,
			bavail: 1,
			files: 0,
			ffree: 0
		} as unknown as fs.StatsFs)
		try {
			await expect(
				restoreBackup(ARCHIVE, paths, { restoreUsers: false })
			).rejects.toThrow(
				`Restoring "${ARCHIVE}" failed: there is not enough free space on this drive: about `
			)
		} finally {
			spy.mockRestore()
		}
		expect(dirHash(paths.dbPath)).toEqual(liveBefore)
		expect(leftovers(paths)).toEqual([])
		expect(fs.readdirSync(paths.dataDir).sort()).toEqual(["backups", "serene-pub.db"])
	})
})

describe("a restore while a conversion record is unfinished", () => {
	const S1 =
		"A database engine conversion in this data folder has not finished, so no backup can be restored over it yet. Start Serene Pub so it can finish the conversion or report what stopped it, then try again."

	it.each([
		["export", { stage: "export", failure: { stage: "export", reason: "x", appVersion: null } }],
		["swap", { stage: "swap" }]
	])("is refused at stage %s, writing nothing", async (_stage, record) => {
		const paths = newCase()
		fs.writeFileSync(paths.metaPath, JSON.stringify({ version: "9.9.9", engineConversion: record }))
		const before = fs.readFileSync(paths.metaPath)
		const namesBefore = fs.readdirSync(paths.dataDir).sort()

		await expect(restoreBackup(ARCHIVE, paths, { restoreUsers: false })).rejects.toThrow(S1)
		await sleep(0)

		expect(fs.readFileSync(paths.metaPath).equals(before)).toBe(true)
		expect(fs.readdirSync(paths.dataDir).sort()).toEqual(namesBefore)
	})
})
