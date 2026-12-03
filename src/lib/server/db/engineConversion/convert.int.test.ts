import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { Worker } from "node:worker_threads"
import { PGlite } from "@electric-sql/pglite"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import {
	makeUncleanPg16Copy,
	placePg16Small
} from "../../../../../scripts/fixtures/populate-pg16"
import { FIXTURES } from "../../attic/testFixture"
import {
	BACKUP_META_SUFFIX,
	inspectArchive,
	RESTORE_PROBE_TABLES
} from "../recovery"
import { engine18OpenOptions, resolveEngineEntry } from "./engines"
import {
	convertDirectory,
	type EngineConversionResult,
	type EngineConversionStage,
	type EngineConversionSuccess
} from "./run"
import { copyStage, exportStage, schemaStage } from "./stages"
import type { ExportManifest } from "./verify"

let root: string
let small16: string
let caseNo = 0

const archiveMeta = () => ({
	version: "0.0.0-test",
	cryptoSecretKey: "test-not-a-secret",
	lock: { pid: 1 }
})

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

interface Case {
	dir: string
	workDir: string
	target: string
	archiveTo: string
	companion: string
}

/** Fresh paths for one conversion; the archive folder exists, nothing else does. */
function newCase(): Case {
	const dir = path.join(root, `case${++caseNo}`)
	fs.mkdirSync(path.join(dir, "archive"), { recursive: true })
	const archiveTo = path.join(dir, "archive", "pre-conversion.tgz")
	return {
		dir,
		workDir: path.join(dir, "work"),
		target: path.join(dir, "target"),
		archiveTo,
		companion: archiveTo + BACKUP_META_SUFFIX
	}
}

function convert(
	source: string,
	c: Case,
	extra: Partial<
		Pick<Parameters<typeof convertDirectory>[0], "failAt" | "onStage">
	> = {}
): Promise<EngineConversionResult> {
	return convertDirectory({
		source,
		workDir: c.workDir,
		target: c.target,
		archiveTo: c.archiveTo,
		archiveMeta: archiveMeta(),
		...extra
	})
}

function mustSucceed(r: EngineConversionResult): EngineConversionSuccess {
	if (!r.ok) throw new Error(`conversion failed at ${r.stage}: ${r.reason}`)
	return r
}

/** A copy of the small fixture the test may mutate. */
function copySmall(name: string): string {
	const dest = path.join(root, name)
	fs.cpSync(small16, dest, { recursive: true })
	return dest
}

async function open16(dir: string) {
	const { PGlite: PGlite16 } = await import(resolveEngineEntry("engine16"))
	const pg = new PGlite16(dir)
	await pg.waitReady
	return pg
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Resolves once the export has written its first `.copy` file in `data`. */
async function firstCopyFile(data: string): Promise<void> {
	const started = Date.now()
	while (
		!(
			fs.existsSync(data) &&
			fs.readdirSync(data).some((f) => f.endsWith(".copy"))
		)
	) {
		if (Date.now() - started > 120_000) throw new Error("no first page")
		await sleep(10)
	}
}

beforeAll(async () => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-vitest-pg3-"))
	small16 = path.join(root, "small16")
	await placePg16Small(small16)
}, 300_000)

afterAll(() => {
	if (root) fs.rmSync(root, { recursive: true, force: true })
})

describe("convertDirectory", () => {
	let success: EngineConversionSuccess
	let successCase: Case
	let sourceBefore: Record<string, string>
	let sourceAfter: Record<string, string>
	/** The longest gap between the test's own 50 ms ticks, apart from the one holding the seal stage. */
	let longestGapMs = 0
	/** The gap holding the seal stage, which fsyncs on the main thread. */
	let sealGapMs = 0
	let sealStarted = false
	const stages: EngineConversionStage[] = []
	/** Whether the export folder still exists as each stage starts. */
	const exportAt: Partial<Record<EngineConversionStage, boolean>> = {}
	/** Every progress report, with the stage it arrived in. */
	const reports: Array<{
		stage: EngineConversionStage | undefined
		phase: string
		done: number
		total: number
	}> = []

	beforeAll(async () => {
		sourceBefore = dirHash(small16)
		successCase = newCase()
		let last = performance.now()
		const ticker = setInterval(() => {
			const now = performance.now()
			if (sealStarted) {
				sealGapMs = now - last
				sealStarted = false
			} else longestGapMs = Math.max(longestGapMs, now - last)
			last = now
		}, 50)
		let r: EngineConversionResult
		try {
			r = await convertDirectory({
				source: small16,
				workDir: successCase.workDir,
				target: successCase.target,
				archiveTo: successCase.archiveTo,
				archiveMeta: archiveMeta(),
				onProgress: (p) => reports.push({ stage: stages.at(-1), ...p }),
				onStage: (s) => {
					stages.push(s)
					if (s === "seal") sealStarted = true
					exportAt[s] = fs.existsSync(
						path.join(successCase.workDir, "export")
					)
				}
			})
		} finally {
			clearInterval(ticker)
		}
		success = mustSucceed(r)
		sourceAfter = dirHash(small16)
		console.log(
			JSON.stringify({
				fixture: "small",
				measurements: success.measurements,
				memory: success.preflight.memory,
				longestEventLoopGapMs: Math.round(longestGapMs),
				sealGapMs: Math.round(sealGapMs)
			})
		)
	}, 300_000)

	it("converts the small Postgres 16 fixture to a sealed Postgres 18 directory and an archive", () => {
		expect(stages).toEqual([
			"preflight",
			"copy",
			"export",
			"schema",
			"restore",
			"verify",
			"seal",
			"archive"
		])
		expect(
			fs
				.readFileSync(path.join(success.target, "PG_VERSION"), "utf8")
				.trim()
		).toBe("18")
		expect(fs.statSync(successCase.archiveTo).size).toBeGreaterThan(0)
		// The stages run in Workers: the main thread keeps ticking. The seal
		// stage fsyncs on the main thread, so the gap holding it is its own.
		expect(longestGapMs).toBeLessThan(2000)
		expect(success.measurements.processPeakRssMB).toBeGreaterThan(0)
		expect(fs.existsSync(path.join(successCase.workDir, "source"))).toBe(
			false
		)
		expect(fs.existsSync(path.join(successCase.workDir, "export"))).toBe(
			false
		)
		// The export is deleted once verified, before the seal and the archive need the room.
		expect(exportAt.verify).toBe(true)
		expect(exportAt.seal).toBe(false)
		expect(exportAt.archive).toBe(false)
	})

	it("rule 1: a successful run leaves the original's file list and hashes identical", () => {
		expect(Object.keys(sourceAfter).length).toBeGreaterThan(0)
		expect(sourceAfter).toEqual(sourceBefore)
	})

	it("rule 6: the archive passes inspectArchive and restores with the 16 engine to the same row counts", async () => {
		expect(await inspectArchive(success.archive)).toMatchObject({
			ok: true
		})
		const { PGlite: PGlite16 } = await import(
			resolveEngineEntry("engine16")
		)
		const pg = await PGlite16.create({
			dataDir: path.join(root, "archive-restore"),
			loadDataDir: new Blob([fs.readFileSync(success.archive)])
		})
		try {
			const names = Object.keys(success.facts.tables)
			expect(names.length).toBeGreaterThan(0)
			for (const key of names) {
				const i = key.indexOf(".")
				const q = `"${key.slice(0, i)}"."${key.slice(i + 1)}"`
				const n = (
					await pg.query(`select count(*)::int as n from ${q}`)
				).rows[0].n
				expect([key, n]).toEqual([key, success.facts.tables[key].rows])
			}
		} finally {
			await pg.close()
		}
		const meta = JSON.parse(fs.readFileSync(success.companion, "utf8"))
		expect(meta.version).toBe("0.0.0-test")
		expect(meta.cryptoSecretKey).toBe("test-not-a-secret")
		expect(meta).not.toHaveProperty("lock")
	}, 120_000)

	it("the archive opens with the 16 engine and holds no inspection extension", async () => {
		const dir = path.join(root, "archive-extracted")
		fs.mkdirSync(dir)
		execFileSync("tar", ["xzf", success.archive, "-C", dir])
		const pg = await open16(dir)
		try {
			const ext = (
				await pg.query("select extname from pg_extension")
			).rows.map((r: { extname: string }) => r.extname)
			expect(ext).not.toContain("pageinspect")
		} finally {
			await pg.close()
		}
		expect(await inspectArchive(success.archive)).toMatchObject({
			ok: true
		})
	}, 120_000)

	it("the restore stage reports its row data, then its statements, in order", () => {
		expect(reports.length).toBeGreaterThan(0)
		expect(reports.every((r) => r.stage === "restore")).toBe(true)
		const data = reports.filter((r) => r.phase === "data")
		const statements = reports.filter((r) => r.phase === "statements")
		expect(data.at(-1)!.done).toBe(data.at(-1)!.total)
		expect(data.at(-1)!.total).toBeGreaterThan(0)
		expect(statements.length).toBeGreaterThan(0)
		for (const list of [data, statements]) {
			for (let i = 1; i < list.length; i++)
				expect(list[i].done).toBeGreaterThanOrEqual(list[i - 1].done)
		}
		expect(reports.indexOf(statements[0])).toBeGreaterThan(
			reports.indexOf(data.at(-1)!)
		)
	})

	it("rule 7: the target opens through the helper with the persisted and requested settings", async () => {
		const pg = new PGlite(success.target, engine18OpenOptions())
		try {
			await pg.waitReady
			const show = async (s: string) =>
				(
					await pg.query<{ v: string }>(
						`select current_setting('${s}') as v`
					)
				).rows[0].v
			expect(await show("max_wal_size")).toBe("64MB")
			expect(await show("fsync")).toBe("on")
			expect(await show("wal_sync_method")).toBe("open_datasync")
			expect(
				(
					await pg.query<{ d: string }>(
						"select current_database() as d"
					)
				).rows[0].d
			).toBe("postgres")
			expect(
				Math.floor(Number(await show("server_version_num")) / 10000)
			).toBe(18)
		} finally {
			await pg.close()
		}
	}, 120_000)

	it("rule 8: the facts cover every table of the fixture and the probe tables hold rows", async () => {
		const pg = new PGlite(success.target, engine18OpenOptions())
		let live: string[]
		try {
			await pg.waitReady
			live = (
				await pg.query<{ k: string }>(
					`select n.nspname || '.' || c.relname as k from pg_class c join pg_namespace n on n.oid = c.relnamespace
					 where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')`
				)
			).rows.map((r) => r.k)
		} finally {
			await pg.close()
		}
		expect(Object.keys(success.facts.tables).sort()).toEqual(live.sort())
		for (const t of RESTORE_PROBE_TABLES) {
			expect(success.facts.tables[`public.${t}`].rows).toBeGreaterThan(0)
		}
		expect(success.facts.ledger).not.toBeNull()
	}, 120_000)

	it("a Worker terminated mid-stage by anyone but the parent's SIGTERM fails the stage with no manifest", async () => {
		const workDir = path.join(root, "kill-worker")
		fs.mkdirSync(workDir)
		fs.cpSync(small16, path.join(workDir, "source"), { recursive: true })
		let worker!: Worker
		const run = exportStage({ workDir, onStart: (w) => (worker = w) })
		run.catch(() => {})
		await firstCopyFile(path.join(workDir, "export", "data"))
		await worker.terminate()
		await expect(run).rejects.toMatchObject({
			name: "EngineConversionStop",
			reason: "the old database engine could not read the copy"
		})
		expect(
			fs.existsSync(path.join(workDir, "export", "manifest.json"))
		).toBe(false)
	}, 180_000)

	it("SIGTERM while a stage runs ends the conversion as a failure with the true reason", async () => {
		const noop = () => {}
		process.on("SIGTERM", noop)
		const listeners = process.listenerCount("SIGTERM")
		const exitCode = process.exitCode
		const before = dirHash(small16)
		const c = newCase()
		try {
			let inExport = false
			const run = convert(small16, c, {
				onStage: (s) => {
					if (s === "export") inExport = true
				}
			})
			const started = Date.now()
			while (!inExport) {
				if (Date.now() - started > 120_000) throw new Error("no export")
				await sleep(10)
			}
			await firstCopyFile(path.join(c.workDir, "export", "data"))
			process.emit("SIGTERM")
			const r = await run
			expect(r.ok).toBe(false)
			if (r.ok) return
			expect(r.stage).toBe("export")
			expect(r.reason).toBe(
				"Serene Pub was stopped while this step was running."
			)
			for (const p of [
				c.workDir,
				c.target,
				c.archiveTo,
				c.archiveTo + ".partial",
				c.companion,
				c.companion + ".partial"
			]) {
				expect([p, fs.existsSync(p)]).toEqual([p, false])
			}
			expect(dirHash(small16)).toEqual(before)
		} finally {
			process.off("SIGTERM", noop)
		}
		expect(process.listenerCount("SIGTERM")).toBe(listeners - 1)
		expect(process.exitCode).toBe(exitCode)
	}, 180_000)

	it("a stage that posts failed while something keeps its event loop alive is terminated and settles with that failure", async () => {
		vi.resetModules()
		vi.doMock("./children/export.mjs?raw", () => ({
			default:
				"export default async () => { setInterval(() => {}, 1000); throw new Error('boom') }"
		}))
		try {
			const stages = await import("./stages")
			let worker!: Worker
			const started = Date.now()
			await expect(
				stages.runStageWorker({
					script: "export",
					job: {},
					onStart: (w) => (worker = w)
				})
			).rejects.toMatchObject({
				name: "StageWorkerFailure",
				kind: "failed"
			})
			expect(Date.now() - started).toBeLessThan(10_000)
			expect(worker.threadId).toBe(-1)
		} finally {
			vi.doUnmock("./children/export.mjs?raw")
			vi.resetModules()
		}
	}, 30_000)

	it("a hard engine abort inside the stage Worker fails the stage and the main thread keeps running", async () => {
		const workDir = path.join(root, "wal-abort")
		fs.mkdirSync(workDir)
		const src = path.join(workDir, "source")
		fs.cpSync(small16, src, { recursive: true })
		const wal = path.join(src, "pg_wal")
		for (const e of fs.readdirSync(wal, { withFileTypes: true })) {
			if (!e.isFile()) continue
			const fd = fs.openSync(path.join(wal, e.name), "r+")
			try {
				const n = Math.min(64 * 1024, fs.fstatSync(fd).size)
				fs.writeSync(fd, Buffer.alloc(n, 0x5a), 0, n, 0)
			} finally {
				fs.closeSync(fd)
			}
		}
		const exitCode = process.exitCode
		let ticks = 0
		const ticker = setInterval(() => ticks++, 50)
		let outcome: unknown
		try {
			await exportStage({ workDir })
			outcome = "opened"
		} catch (e) {
			outcome = e
		} finally {
			clearInterval(ticker)
		}
		console.log(
			JSON.stringify({
				walCorruption:
					outcome instanceof Error ? outcome.message : outcome,
				ticks
			})
		)
		expect(outcome).toMatchObject({
			name: "EngineConversionStop",
			reason: "the old database engine could not read the copy"
		})
		expect(process.exitCode).toBe(exitCode)
		expect(ticks).toBeGreaterThan(0)
	}, 180_000)
})

describe("failure and rerun", () => {
	const POINTS: Array<[string, EngineConversionStage]> = [
		["export:page", "export"],
		["schema:dump", "schema"],
		["archive:write", "archive"],
		["restore:data", "restore"],
		["probe:open", "verify"]
	]
	const STAGES: EngineConversionStage[] = [
		"preflight",
		"copy",
		"export",
		"schema",
		"restore",
		"verify",
		"seal",
		"archive"
	]
	const cases: Array<[string, EngineConversionStage]> = [
		...STAGES.map((s) => [s, s] as [string, EngineConversionStage]),
		...POINTS
	]

	it.each(cases)(
		"rule 1 and 11: failAt %s fails at the %s stage, cleans up, leaves the original alone, and a rerun succeeds",
		async (failAt, expectedStage) => {
			const before = dirHash(small16)
			const c = newCase()
			const r = await convert(small16, c, {
				failAt: failAt as Parameters<
					typeof convertDirectory
				>[0]["failAt"]
			})
			expect(r.ok).toBe(false)
			if (r.ok) return
			expect(r.stage).toBe(expectedStage)
			expect(r.reason.length).toBeGreaterThan(0)
			expect(r.reason).not.toMatch(/Error/)
			expect(r.reason).not.toContain("    at ")
			expect(r.reason).not.toContain("/")
			expect(r.reason).not.toContain("\n")
			for (const p of [
				c.workDir,
				c.target,
				c.archiveTo,
				c.archiveTo + ".partial",
				c.companion,
				c.companion + ".partial"
			]) {
				expect([p, fs.existsSync(p)]).toEqual([p, false])
			}
			expect(dirHash(small16)).toEqual(before)

			const again = await convert(small16, c)
			expect(again.ok).toBe(true)
			expect(dirHash(small16)).toEqual(before)
		},
		400_000
	)
})

describe("verification of databases the fixture does not cover", () => {
	it("rule 8: a database without the migrations ledger exports with ledgerMissing and converts with a null ledger", async () => {
		const source = copySmall("no-ledger")
		const pg = await open16(source)
		try {
			await pg.exec("drop table drizzle.__drizzle_migrations")
		} finally {
			await pg.close()
		}
		const before = dirHash(source)

		const workDir = path.join(root, "no-ledger-export")
		fs.mkdirSync(workDir)
		fs.cpSync(source, path.join(workDir, "source"), { recursive: true })
		await exportStage({ workDir })
		const manifest = JSON.parse(
			fs.readFileSync(
				path.join(workDir, "export", "manifest.json"),
				"utf8"
			)
		) as ExportManifest
		expect(manifest.ledgerMissing).toBe(true)
		expect(manifest.facts.ledger).toBeNull()

		const r = mustSucceed(await convert(source, newCase()))
		expect(r.facts.ledger).toBeNull()
		expect(dirHash(source)).toEqual(before)
	}, 300_000)

	it("second conversion: the same source twice gives equal facts", async () => {
		const a = mustSucceed(await convert(small16, newCase()))
		const b = mustSucceed(await convert(small16, newCase()))
		expect(b.facts).toEqual(a.facts)
	}, 300_000)

	it("the unclean variant converts with the rows only the WAL carried", async () => {
		const unclean = path.join(root, "unclean16")
		await makeUncleanPg16Copy(small16, unclean)
		const before = dirHash(unclean)
		const r = mustSucceed(await convert(unclean, newCase()))
		expect(r.facts.tables["pg16_fixture.unclean_marks"].rows).toBe(3)
		expect(r.tableCheck.checked).toBe(true)
		expect(r.tableCheck.suspectTables).toEqual([])
		expect(dirHash(unclean)).toEqual(before)
	}, 400_000)
})

describe("the table check inside a conversion", () => {
	it("a zeroed table file still converts, and the table is named as suspect", async () => {
		const source = copySmall("damaged-leaf")
		const pg = await open16(source)
		let file: string
		try {
			const rel = (
				await pg.query(
					"select pg_relation_filepath('pg16_fixture.dead_tuples') as p"
				)
			).rows[0].p
			file = path.join(source, rel)
		} finally {
			await pg.close()
		}
		fs.writeFileSync(file, Buffer.alloc(fs.statSync(file).size))
		const r = mustSucceed(await convert(source, newCase()))
		expect(r.tableCheck.checked).toBe(true)
		expect(r.tableCheck.suspectTables).toEqual(["pg16_fixture.dead_tuples"])
	}, 400_000)

	it("the schema stage writes the same pre.sql and post.sql with the check on or off, and leaves the working copy the same", async () => {
		const run = async (name: string, bundle: string | null | undefined) => {
			const workDir = path.join(root, name)
			copyStage(small16, workDir)
			await exportStage({ workDir })
			const before = dirHash(path.join(workDir, "source"))
			const tableCheck = await schemaStage({
				workDir,
				...(bundle === undefined ? {} : { pageinspectBundle: bundle })
			})
			return {
				tableCheck,
				before,
				after: dirHash(path.join(workDir, "source")),
				pre: fs.readFileSync(path.join(workDir, "export", "pre.sql")),
				post: fs.readFileSync(path.join(workDir, "export", "post.sql"))
			}
		}
		const on = await run("schema-on", undefined)
		const off = await run("schema-off", null)
		expect(on.tableCheck.checked).toBe(true)
		expect(on.tableCheck.suspectTables).toEqual([])
		expect(off.tableCheck.checked).toBe(false)
		expect(off.tableCheck.reason).toBe(
			"the inspection extension is not available"
		)
		expect(on.pre.equals(off.pre)).toBe(true)
		expect(on.post.equals(off.post)).toBe(true)
		// Every open of the old engine rewrites its control and log files, check or not.
		// The check adds nothing: the same files change, and no data file does.
		// The pid file is left out of the comparison: whether an open leaves it different
		// depends on when the open happened, never on the check.
		const changed = (x: typeof on) =>
			Object.keys(x.after)
				.filter((f) => x.after[f] !== x.before[f])
				.sort()
		const withoutPidFile = (files: string[]) =>
			files.filter((f) => f !== "postmaster.pid")
		expect(Object.keys(on.after)).toEqual(Object.keys(on.before))
		expect(withoutPidFile(changed(on))).toEqual(withoutPidFile(changed(off)))
		for (const f of changed(on)) {
			expect(f).toMatch(
				/^(global\/pg_control|postmaster\.pid|pg_wal\/[0-9A-F]+)$/
			)
		}
	}, 400_000)
})

describe("the 0.5.3 fixtures", () => {
	it.each([
		["big", path.join(FIXTURES, "serene-pub.db.tgz")],
		["tiny", path.join(FIXTURES, "tiny", "serene-pub.db.tgz")]
	])(
		"converts and verifies the %s fixture",
		async (name, tgz) => {
			const source = path.join(root, `fixture-${name}`)
			fs.mkdirSync(source)
			execFileSync("tar", ["xzf", tgz, "-C", source])
			const before = dirHash(source)
			const r = mustSucceed(await convert(source, newCase()))
			console.log(
				JSON.stringify({
					fixture: name,
					measurements: r.measurements,
					memory: r.preflight.memory,
					tableCheck: r.tableCheck
				})
			)
			expect(r.tableCheck.checked).toBe(true)
			expect(r.tableCheck.suspectTables).toEqual([])
			expect(dirHash(source)).toEqual(before)
		},
		600_000
	)
})
