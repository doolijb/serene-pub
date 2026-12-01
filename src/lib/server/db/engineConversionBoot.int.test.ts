/**
 * Booting on a data folder made by another database engine, or after a
 * conversion that stopped: through the real module.
 *
 * The decisions are asserted in ./engineConversion/state.test.ts and the pages
 * in ./engineConversion/page.test.ts; what is asserted here is the wiring: a
 * dev boot with no switch writes nothing it was not entitled to, a dev boot
 * with the switch and a production boot convert (or resume, or stop with a
 * plain failure) and the second boot changes nothing. The folders of the
 * "writes nothing" tests are fakes (a `PG_VERSION`, a `pg_control` and one
 * relation file of random bytes): nothing may ever open them, and every test
 * proves nothing did by hashing the tree before and after. The conversion
 * tests use the small real Postgres 16 fixture.
 *
 * `SERENE_PUB_DATA_DIR` is redirected per test; nothing here touches a data
 * directory it did not create.
 */
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
	vi
} from "vitest"
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { placePg16Small } from "../../../../scripts/fixtures/populate-pg16"
import {
	convertAtBoot,
	planBootConversion,
	type BootConversionPaths
} from "./engineConversion/boot"
import {
	activeEngineConversion,
	isEngineBootRefusal,
	setActiveEngineConversion
} from "./engineConversion/state"
import { isDatabaseUnopenableError } from "./errors"
import { BACKUP_META_SUFFIX, inspectArchive } from "./recovery"
import { production, rows } from "./engineBootHarness"
import { resolveEngineEntry } from "./engineConversion/engines"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

/** A conversion peaks near 1 GB and takes a while; every test that runs one gets this. */
const CONVERSION_TIMEOUT = 180_000

/** `getDbDataDir()` ignores `SERENE_PUB_DATA_DIR` when `CI=true`; there is no way to redirect the module there, so it is not exercised there. */
const underCI = process.env.CI === "true"

const SWITCH = "SERENE_PUB_DEV_ENGINE_CONVERSION"
const originalDataDir = process.env.SERENE_PUB_DATA_DIR
const originalSwitch = process.env[SWITCH]

let root: string

beforeAll(() => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "sp-engine-boot-"))
})

beforeEach(() => {
	delete process.env[SWITCH]
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.doUnmock("$app/environment")
	vi.unstubAllGlobals()
	vi.resetModules()
	setActiveEngineConversion(null)
	if (originalDataDir === undefined) delete process.env.SERENE_PUB_DATA_DIR
	else process.env.SERENE_PUB_DATA_DIR = originalDataDir
	if (originalSwitch === undefined) delete process.env[SWITCH]
	else process.env[SWITCH] = originalSwitch
})

afterAll(() => {
	fs.rmSync(root, { recursive: true, force: true })
})

interface PlacedFolder {
	appRoot: string
	dataDir: string
	dbPath: string
	metaPath: string
}

function placeFolder(
	name: string,
	options: {
		pgVersion?: string | null
		meta?: object | null
		dbFolder?: boolean
		beside?: string
	} = {}
): PlacedFolder {
	const { pgVersion = null, meta = null, dbFolder = true, beside } = options
	const appRoot = path.join(root, name)
	const dataDir = path.join(appRoot, "data")
	const dbPath = path.join(dataDir, "serene-pub.db")
	const metaPath = path.join(dataDir, "meta.json")
	fs.mkdirSync(dataDir, { recursive: true })
	if (dbFolder) {
		fs.mkdirSync(path.join(dbPath, "global"), { recursive: true })
		fs.mkdirSync(path.join(dbPath, "base", "1"), { recursive: true })
		if (pgVersion !== null) {
			fs.writeFileSync(path.join(dbPath, "PG_VERSION"), `${pgVersion}\n`)
		}
		fs.writeFileSync(
			path.join(dbPath, "global", "pg_control"),
			crypto.randomBytes(64)
		)
		fs.writeFileSync(
			path.join(dbPath, "base", "1", "1259"),
			crypto.randomBytes(32)
		)
	}
	if (meta !== null) fs.writeFileSync(metaPath, JSON.stringify(meta))
	if (beside) {
		fs.mkdirSync(path.join(dataDir, beside), { recursive: true })
		fs.writeFileSync(path.join(dataDir, beside, "PG_VERSION"), "16\n")
	}
	return { appRoot, dataDir, dbPath, metaPath }
}

/** Every entry under `dir`, sorted, with a content hash for files (never a size: a rewritten `pg_control` keeps its size). */
function hashTree(dir: string): string[] {
	const out: string[] = []
	const walk = (current: string) => {
		for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
			const full = path.join(current, entry.name)
			const relative = path.relative(dir, full)
			if (entry.isDirectory()) {
				out.push(`${relative}\tdir`)
				walk(full)
			} else {
				const hash = crypto
					.createHash("sha256")
					.update(fs.readFileSync(full))
					.digest("hex")
				out.push(`${relative}\t${hash}`)
			}
		}
	}
	walk(dir)
	return out.sort()
}

async function bootOn(folder: PlacedFolder) {
	process.env.SERENE_PUB_DATA_DIR = folder.appRoot
	vi.resetModules()
	return import("./index")
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
	return promise.then(
		() => null,
		(err: unknown) => err
	)
}

function silenceConsole() {
	vi.spyOn(console, "log").mockImplementation(() => {})
	vi.spyOn(console, "error").mockImplementation(() => {})
}

/** Console output kept for assertions, nothing printed. */
function captureConsole() {
	const logs: string[] = []
	const errors: string[] = []
	const join = (args: unknown[]) => args.map(String).join(" ")
	vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
		logs.push(join(args))
	})
	vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
		errors.push(join(args))
	})
	return { logs, errors }
}

const KEPT_META = { version: "0.6.0", cryptoSecretKey: "keep-me" }

const pgVersionOf = (dir: string) =>
	fs.readFileSync(path.join(dir, "PG_VERSION"), "utf8").trim()

const readRecord = (folder: PlacedFolder) =>
	JSON.parse(fs.readFileSync(folder.metaPath, "utf8")).engineConversion as
		| Record<string, any>
		| undefined

const workingFolders = (dataDir: string) =>
	fs
		.readdirSync(dataDir)
		.filter((name) => name.startsWith("serene-pub.db.converting-"))

const keptFolders = (dataDir: string) =>
	fs
		.readdirSync(dataDir)
		.filter((name) => name.startsWith("serene-pub.db.pg16-"))


describe.skipIf(underCI)("an engine page at boot", () => {
	test("dev latch, Postgres 15, meta.json present: nothing is written", async () => {
		silenceConsole()
		const folder = placeFolder("latch-15", {
			pgVersion: "15",
			meta: KEPT_META
		})
		const before = hashTree(folder.dataDir)

		const mod = await bootOn(folder)
		const error = await rejection(mod.dbReady)
		await mod.closeDatabase()

		expect(hashTree(folder.dataDir)).toEqual(before)
		expect(isEngineBootRefusal(error)).toBe(true)
		const state = (error as { state: unknown }).state
		expect(state).toMatchObject({
			kind: "latched",
			cause: { what: "engine", found: "15", running: 18 }
		})
		expect(() => (mod.db as any).select).toThrow(
			expect.objectContaining({ name: "EngineBootRefusal" })
		)
		const meta = JSON.parse(fs.readFileSync(folder.metaPath, "utf-8"))
		expect(meta.lock).toBeUndefined()
		expect(meta.lastShutdown).toBeUndefined()
	})

	test("dev latch, Postgres 16, no record, no meta.json: none is created", async () => {
		silenceConsole()
		const folder = placeFolder("latch-16", { pgVersion: "16" })
		const before = hashTree(folder.dataDir)

		const mod = await bootOn(folder)
		const error = await rejection(mod.dbReady)
		await mod.closeDatabase()

		expect(hashTree(folder.dataDir)).toEqual(before)
		expect(fs.existsSync(folder.metaPath)).toBe(false)
		expect(isEngineBootRefusal(error)).toBe(true)
		expect((error as { state: unknown }).state).toMatchObject({
			kind: "latched",
			cause: { what: "engine", found: "16" }
		})
		expect(activeEngineConversion()).toBeNull()
	})

	test("dev latch, an unfinished swap with no database folder: never a fresh install", async () => {
		silenceConsole()
		const folder = placeFolder("latch-swap", {
			meta: { ...KEPT_META, engineConversion: { stage: "swap" } },
			dbFolder: false,
			beside: "serene-pub.db.pg16-20261120"
		})
		const before = hashTree(folder.dataDir)

		const mod = await bootOn(folder)
		const error = await rejection(mod.dbReady)
		await mod.closeDatabase()

		expect(hashTree(folder.dataDir)).toEqual(before)
		expect(fs.existsSync(folder.dbPath)).toBe(false)
		expect(isEngineBootRefusal(error)).toBe(true)
		expect((error as { state: unknown }).state).toMatchObject({
			kind: "latched",
			cause: { what: "unfinished", stage: "swap" }
		})
	})

	/** A recorded swap in each of its three on-disk shapes, as fake folders: PG10 says dev does nothing with any of them. */
	function placeFakeSwapShape(name: string, shape: "a" | "b" | "c") {
		const id = "2026-11-23T00-00-00-000"
		const keptAs = `serene-pub.db.pg16-${id}`
		const folder = placeFolder(name, {
			pgVersion: shape === "c" ? "18" : "16",
			dbFolder: shape !== "b",
			beside: shape === "a" ? undefined : keptAs,
			meta: {
				...KEPT_META,
				engineConversion: {
					id,
					from: 16,
					to: 18,
					stage: "swap",
					keptAs,
					archive: `serene-pub-0.6.0-pg16-${id}.tgz`,
					finishedAt: null,
					failure: null
				}
			}
		})
		const target = path.join(
			folder.dataDir,
			`serene-pub.db.converting-${id}`,
			"target"
		)
		fs.mkdirSync(target, { recursive: true })
		fs.writeFileSync(path.join(target, "PG_VERSION"), "18\n")
		fs.writeFileSync(path.join(target, "relation"), crypto.randomBytes(32))
		return folder
	}

	test.each(["a", "b", "c"] as const)(
		"dev with no switch, a recorded swap in shape (%s): latched, every file of the data folder identical, no lock",
		async (shape) => {
			silenceConsole()
			const folder = placeFakeSwapShape(`pg10-${shape}`, shape)
			const before = hashTree(folder.dataDir)

			const mod = await bootOn(folder)
			const error = await rejection(mod.dbReady)
			await mod.closeDatabase()

			expect(isEngineBootRefusal(error)).toBe(true)
			expect((error as { state: unknown }).state).toMatchObject({
				kind: "latched",
				cause: { what: "unfinished", stage: "swap" }
			})
			expect(hashTree(folder.dataDir)).toEqual(before)
			expect(fs.existsSync(folder.dbPath)).toBe(shape !== "b")
			expect(
				JSON.parse(fs.readFileSync(folder.metaPath, "utf8")).lock
			).toBeUndefined()
			expect(activeEngineConversion()).toBeNull()
		}
	)

	test("dev with no switch, a recorded failure latches too", async () => {
		silenceConsole()
		const folder = placeFolder("latch-failed", {
			pgVersion: "18",
			meta: {
				...KEPT_META,
				engineConversion: {
					stage: "export",
					failure: {
						stage: "export",
						reason: "the export process was killed",
						appVersion: null
					}
				}
			}
		})
		const before = hashTree(folder.dataDir)

		const mod = await bootOn(folder)
		const error = await rejection(mod.dbReady)
		await mod.closeDatabase()

		expect((error as { state: unknown }).state).toMatchObject({
			kind: "latched",
			cause: { what: "unfinished", stage: "export" }
		})
		expect(hashTree(folder.dataDir)).toEqual(before)
	})

	test("dev with the switch, Postgres 15: the ordinary open fails and is the unopenable page, never an engine state", async () => {
		silenceConsole()
		process.env[SWITCH] = "1"
		const folder = placeFolder("switch-15", {
			pgVersion: "15",
			meta: KEPT_META
		})

		const mod = await bootOn(folder)
		const error = await rejection(mod.dbReady)
		await mod.closeDatabase()

		expect(isEngineBootRefusal(error)).toBe(false)
		expect(isDatabaseUnopenableError(error)).toBe(true)
		expect(activeEngineConversion()).toBeNull()
		expect(readRecord(folder)).toBeUndefined()
	})

	test("dev with the switch, a recorded failure from this app version is served as failed", async () => {
		silenceConsole()
		process.env[SWITCH] = "1"
		const folder = placeFolder("failed", {
			pgVersion: "18",
			meta: {
				...KEPT_META,
				engineConversion: {
					stage: "export",
					failure: {
						stage: "export",
						reason: "the export process was killed",
						appVersion: null
					}
				}
			}
		})
		const before = hashTree(folder.dbPath)

		const mod = await bootOn(folder)
		const error = await rejection(mod.dbReady)
		await mod.closeDatabase()

		expect(isEngineBootRefusal(error)).toBe(true)
		expect((error as { state: unknown }).state).toMatchObject({
			kind: "failed",
			stage: "export",
			reason: "the export process was killed",
			dataDir: folder.dataDir,
			dbPath: folder.dbPath
		})
		expect(hashTree(folder.dbPath)).toEqual(before)
	})

	test.each(["15", "17"])(
		"production, Postgres %s: today's path, the open fails and /recovery is reachable",
		async (pgVersion) => {
			silenceConsole()
			const folder = placeFolder(`prod-${pgVersion}`, {
				pgVersion,
				meta: KEPT_META
			})
			production()
			process.env.SERENE_PUB_DATA_DIR = folder.appRoot
			vi.resetModules()

			const startup = await import("$lib/server/startup")
			await expect(startup.appReady).resolves.toBeUndefined()

			const state = startup.getDatabaseState()
			if (state.ok) throw new Error("the fake folder opened")
			expect("engine" in state).toBe(false)
			if (!("error" in state)) throw new Error("not the unopenable state")
			expect(isDatabaseUnopenableError(state.error)).toBe(true)
			expect(readRecord(folder)).toBeUndefined()

			const { closeDatabase } = await import("./index")
			await closeDatabase()
		}
	)

	test("dev, a PG_VERSION that is not a number: today's path, never latched", async () => {
		silenceConsole()
		const folder = placeFolder("dev-garbage", {
			pgVersion: "sixteen",
			meta: KEPT_META
		})

		const mod = await bootOn(folder)
		const error = await rejection(mod.dbReady)
		await mod.closeDatabase()

		expect(isEngineBootRefusal(error)).toBe(false)
		expect(isDatabaseUnopenableError(error)).toBe(true)
	})

	test("startup over a latched folder serves the page and says so once", async () => {
		const errors: string[] = []
		vi.spyOn(console, "log").mockImplementation(() => {})
		vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
			errors.push(args.map(String).join(" "))
		})
		const folder = placeFolder("startup-latch", {
			pgVersion: "15",
			meta: KEPT_META
		})
		const before = hashTree(folder.dbPath)
		const metaBytes = fs.readFileSync(folder.metaPath)
		process.env.SERENE_PUB_DATA_DIR = folder.appRoot
		vi.resetModules()

		const startup = await import("$lib/server/startup")
		await expect(startup.appReady).resolves.toBeUndefined()

		const state = startup.getDatabaseState()
		expect(state).toMatchObject({
			ok: false,
			engine: { kind: "latched" }
		})

		const reports = errors.filter(
			(line) =>
				line.includes(
					"This data folder was made by a different database engine."
				) && line.includes("SERENE_PUB_DEV_ENGINE_CONVERSION=1")
		)
		expect(reports).toHaveLength(1)

		expect(hashTree(folder.dbPath)).toEqual(before)
		expect(fs.readFileSync(folder.metaPath).equals(metaBytes)).toBe(true)

		const { closeDatabase } = await import("./index")
		await closeDatabase()
	})
})

/** The attempt's leftovers, as a process that died mid-stage leaves them. */
function placeInterrupted(name: string, stage: string): PlacedFolder {
	const id = `2026-11-23T00-00-00-${stage}`
	const keptAs = `serene-pub.db.pg16-${id}`
	const archive = `serene-pub-0.6.0-pg16-${id}.tgz`
	const folder = placeFolder(name, {
		pgVersion: "16",
		meta: {
			...KEPT_META,
			engineConversion: {
				id,
				from: 16,
				to: 18,
				stage,
				keptAs,
				archive,
				finishedAt: null,
				failure: null
			}
		}
	})
	const work = path.join(folder.dataDir, `serene-pub.db.converting-${id}`)
	fs.mkdirSync(path.join(work, "target"), { recursive: true })
	fs.writeFileSync(path.join(work, "target", "PG_VERSION"), "18\n")
	const backups = path.join(folder.dataDir, "backups")
	fs.mkdirSync(backups)
	fs.writeFileSync(path.join(backups, archive + ".partial"), "partial")
	fs.writeFileSync(
		path.join(backups, archive + BACKUP_META_SUFFIX + ".partial"),
		"{}"
	)
	return folder
}

const INTERRUPTED_STAGES = [
	"preflight",
	"copy",
	"export",
	"schema",
	"restore",
	"verify",
	"seal",
	"archive"
]

describe.skipIf(underCI)("an attempt that stopped mid-stage", () => {
	async function expectPlainFailure(folder: PlacedFolder, stage: string) {
		const before = hashTree(folder.dbPath)
		const mod = await bootOn(folder)
		const error = await rejection(mod.dbReady)
		await mod.closeDatabase()

		expect(isEngineBootRefusal(error)).toBe(true)
		expect((error as { state: unknown }).state).toMatchObject({
			kind: "failed",
			stage,
			reason: `the previous attempt stopped at the ${stage} step`
		})
		expect(workingFolders(folder.dataDir)).toEqual([])
		expect(fs.readdirSync(path.join(folder.dataDir, "backups"))).toEqual([])
		expect(hashTree(folder.dbPath)).toEqual(before)
		expect(keptFolders(folder.dataDir)).toEqual([])
		expect(pgVersionOf(folder.dbPath)).toBe("16")
		expect(readRecord(folder)?.failure).toMatchObject({
			stage,
			reason: `the previous attempt stopped at the ${stage} step`
		})
		expect(activeEngineConversion()).toBeNull()
	}

	test.each(INTERRUPTED_STAGES)(
		"dev with the switch, stopped at %s: the next boot records it, clears the attempt, converts nothing",
		async (stage) => {
			silenceConsole()
			process.env[SWITCH] = "1"
			await expectPlainFailure(
				placeInterrupted(`interrupted-dev-${stage}`, stage),
				stage
			)
		}
	)

	test("production, stopped at copy: the same", async () => {
		silenceConsole()
		production()
		await expectPlainFailure(
			placeInterrupted("interrupted-prod-copy", "copy"),
			"copy"
		)
	})
})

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

describe.skipIf(underCI)("a real Postgres 16 folder", () => {
	let small16: string

	beforeAll(async () => {
		small16 = path.join(root, "small16")
		await placePg16Small(small16)
	}, 300_000)

	function placeReal(name: string, meta: object = KEPT_META): PlacedFolder {
		const folder = placeFolder(name, { dbFolder: false, meta })
		fs.cpSync(small16, folder.dbPath, { recursive: true })
		return folder
	}

	test(
		"dev with the switch converts, swaps, keeps the original, and the second boot changes nothing",
		async () => {
			const { logs } = captureConsole()
			process.env[SWITCH] = "1"
			const folder = placeReal("convert-dev")

			const mod = await bootOn(folder)
			// The module's own evaluation does not wait for the conversion.
			expect(activeEngineConversion()).toMatchObject({
				kind: "converting",
				dbPath: folder.dbPath
			})
			await mod.dbReady
			expect(activeEngineConversion()).toBeNull()

			const record = readRecord(folder)!
			expect(record.stage).toBe("done")
			expect(record.failure).toBeNull()
			expect(pgVersionOf(folder.dbPath)).toBe("18")
			expect(keptFolders(folder.dataDir)).toEqual([record.keptAs])
			expect(pgVersionOf(path.join(folder.dataDir, record.keptAs))).toBe(
				"16"
			)
			const archive = path.join(folder.dataDir, "backups", record.archive)
			expect(fs.existsSync(archive)).toBe(true)
			expect(fs.existsSync(archive + BACKUP_META_SUFFIX)).toBe(true)
			expect(await inspectArchive(archive)).toMatchObject({ ok: true })
			expect(workingFolders(folder.dataDir)).toEqual([])

			// Nothing was seeded afresh: the fixture's own rows are there.
			const books = await rows(mod, "select name from lorebooks")
			expect(books.map((r) => r.name)).toContain("Fixture book")
			expect(
				(await rows(mod, "select count(*)::int as n from users"))[0].n
			).toBeGreaterThan(0)

			expect((await rows(mod, "show fsync"))[0].fsync).toBe("on")
			expect(
				(await rows(mod, "show wal_sync_method"))[0].wal_sync_method
			).toBe("open_datasync")
			expect((await rows(mod, "show max_wal_size"))[0].max_wal_size).toBe(
				"64MB"
			)

			const notes = await rows(
				mod,
				"select event, object_label, summary from admin_logbook where object_type = 'data-upgrade' and object_id = 'engine-conversion'"
			)
			expect(notes).toHaveLength(1)
			expect(notes[0].event).toBe("upgrade:engine-conversion")
			expect(notes[0].object_label).toBe("Database engine")
			expect(notes[0].summary).toContain(record.keptAs)
			expect(notes[0].summary).toContain(`backups/${record.archive}`)
			expect(record.tableCheck).toMatchObject({
				checked: true,
				suspectTables: []
			})
			expect(notes[0].summary).not.toContain("may be missing")

			// Healthy: nothing was held, so the runner's call raises nothing.
			await rows(mod, "insert into users (username, is_admin) values ('pg12-admin', true)")
			const { raiseHeldTableCheckNotice } = await import("./tableCheckNotice")
			await raiseHeldTableCheckNotice(mod.db as unknown as Db)
			expect(
				(
					await rows(
						mod,
						"select count(*)::int as n from notifications where kind = 'core:notification/engine-check-found@1'"
					)
				)[0].n
			).toBe(0)

			expect(
				logs.filter((line) => line.startsWith("[db] Done. "))
			).toHaveLength(1)
			await mod.closeDatabase()

			// The second boot of the same folder.
			const second = await bootOn(folder)
			expect(activeEngineConversion()).toBeNull()
			await second.dbReady
			expect(activeEngineConversion()).toBeNull()
			expect(readRecord(folder)!.id).toBe(record.id)
			expect(readRecord(folder)!.stage).toBe("done")
			expect(keptFolders(folder.dataDir)).toEqual([record.keptAs])
			expect(
				fs
					.readdirSync(path.join(folder.dataDir, "backups"))
					.filter((name) => name === record.archive)
			).toHaveLength(1)
			const notesAgain = await rows(
				second,
				"select count(*)::int as n from admin_logbook where object_id = 'engine-conversion'"
			)
			expect(notesAgain[0].n).toBe(1)
			await second.closeDatabase()
		},
		CONVERSION_TIMEOUT * 2
	)

	test(
		"a table file zeroed before the boot: the conversion goes ahead, the record and the one note name the table",
		async () => {
			silenceConsole()
			process.env[SWITCH] = "1"
			const folder = placeReal("convert-damaged")
			const table = await zeroLeafTableFile(
				folder.dbPath,
				path.join(root, "damaged-probe")
			)

			const mod = await bootOn(folder)
			await mod.dbReady

			const record = readRecord(folder)!
			expect(record.stage).toBe("done")
			expect(pgVersionOf(folder.dbPath)).toBe("18")
			expect(record.tableCheck.checked).toBe(true)
			expect(record.tableCheck.suspectTables).toContain(table)

			const notes = await rows(
				mod,
				"select summary from admin_logbook where object_type = 'data-upgrade' and object_id = 'engine-conversion'"
			)
			expect(notes).toHaveLength(1)
			expect(notes[0].summary).toContain(table)
			expect(notes[0].summary).toContain("may be missing")
			expect(notes[0].summary).toContain("do not delete them")
			expect(notes[0].summary).toContain(record.keptAs)

			// The administrators' notification: held by the note's writer, raised by the runner's call.
			await rows(
				mod,
				"insert into users (username, is_admin) values ('pg12-admin', true), ('pg12-member', false)"
			)
			const { raiseHeldTableCheckNotice } = await import("./tableCheckNotice")
			await raiseHeldTableCheckNotice(mod.db as unknown as Db)
			const raised = await rows(
				mod,
				"select n.user_id, n.vars, u.is_admin from notifications n join users u on u.id = n.user_id where n.kind = 'core:notification/engine-check-found@1'"
			)
			const admins = await rows(mod, "select id from users where is_admin")
			expect(raised.map((r) => r.user_id).sort()).toEqual(
				admins.map((r) => r.id).sort()
			)
			expect(raised.every((r) => r.is_admin)).toBe(true)
			expect(raised.every((r) => String(r.vars.tables).includes(table))).toBe(
				true
			)
			await raiseHeldTableCheckNotice(mod.db as unknown as Db)
			expect(
				(
					await rows(
						mod,
						"select count(*)::int as n from notifications where kind = 'core:notification/engine-check-found@1'"
					)
				)[0].n
			).toBe(raised.length)
			await mod.closeDatabase()
		},
		CONVERSION_TIMEOUT
	)

	test(
		"production converts by itself, swaps, and the result opens",
		async () => {
			silenceConsole()
			production()
			const folder = placeReal("convert-prod")

			const mod = await bootOn(folder)
			await mod.dbReady

			const record = readRecord(folder)!
			expect(record.stage).toBe("done")
			expect(pgVersionOf(folder.dbPath)).toBe("18")
			expect(pgVersionOf(path.join(folder.dataDir, record.keptAs))).toBe(
				"16"
			)
			const books = await rows(mod, "select name from lorebooks")
			expect(books.map((r) => r.name)).toContain("Fixture book")
			await mod.closeDatabase()
		},
		CONVERSION_TIMEOUT
	)

	describe("a swap a crash interrupted", () => {
		const ID = "2026-11-23T00-00-00-000"
		const KEPT = `serene-pub.db.pg16-${ID}`
		const ARCHIVE = `serene-pub-0.6.0-pg16-${ID}.tgz`
		let converted: { db: string; archive: string } | null = null

		/** One real conversion for the file; the three shapes copy from it. */
		async function convertedOnce() {
			if (converted) return converted
			const dataDir = path.join(root, "swap-source")
			fs.mkdirSync(dataDir, { recursive: true })
			const paths: BootConversionPaths = {
				dataDir,
				dbPath: path.join(dataDir, "serene-pub.db"),
				metaPath: path.join(dataDir, "meta.json"),
				backupsDir: path.join(dataDir, "backups")
			}
			fs.cpSync(small16, paths.dbPath, { recursive: true })
			fs.writeFileSync(paths.metaPath, JSON.stringify(KEPT_META))
			const plan = planBootConversion(paths, { dataVersion: "0.6.0" })
			const outcome = await convertAtBoot({
				paths,
				plan,
				appVersion: null,
				archiveMeta: { ...KEPT_META }
			})
			if (!outcome.ok)
				throw new Error(`setup conversion: ${outcome.reason}`)
			converted = { db: paths.dbPath, archive: plan.archiveTo }
			return converted
		}

		async function placeRealSwapShape(
			name: string,
			shape: "a" | "b" | "c"
		): Promise<PlacedFolder> {
			const source = await convertedOnce()
			const folder = placeFolder(name, {
				dbFolder: false,
				meta: {
					...KEPT_META,
					engineConversion: {
						id: ID,
						from: 16,
						to: 18,
						stage: "swap",
						keptAs: KEPT,
						archive: ARCHIVE,
						finishedAt: null,
						failure: null
					}
				}
			})
			const work = path.join(
				folder.dataDir,
				`serene-pub.db.converting-${ID}`
			)
			const copy = (from: string, to: string) =>
				fs.cpSync(from, to, { recursive: true })
			if (shape === "a") {
				copy(small16, folder.dbPath)
				copy(source.db, path.join(work, "target"))
			} else if (shape === "b") {
				copy(small16, path.join(folder.dataDir, KEPT))
				copy(source.db, path.join(work, "target"))
			} else {
				copy(source.db, folder.dbPath)
				copy(small16, path.join(folder.dataDir, KEPT))
				fs.mkdirSync(work, { recursive: true })
				fs.writeFileSync(path.join(work, "leftover"), "x")
			}
			const backups = path.join(folder.dataDir, "backups")
			fs.mkdirSync(backups)
			fs.copyFileSync(source.archive, path.join(backups, ARCHIVE))
			fs.copyFileSync(
				source.archive + BACKUP_META_SUFFIX,
				path.join(backups, ARCHIVE + BACKUP_META_SUFFIX)
			)
			return folder
		}

		test.each(["a", "b", "c"] as const)(
			"dev with the switch, shape (%s): resumes, opens, done, never a fresh install",
			async (shape) => {
				silenceConsole()
				process.env[SWITCH] = "1"
				const folder = await placeRealSwapShape(
					`resume-${shape}`,
					shape
				)

				const mod = await bootOn(folder)
				await mod.dbReady

				const record = readRecord(folder)!
				expect(record.stage).toBe("done")
				expect(record.id).toBe(ID)
				expect(record.failure).toBeNull()
				expect(pgVersionOf(folder.dbPath)).toBe("18")
				expect(pgVersionOf(path.join(folder.dataDir, KEPT))).toBe("16")
				expect(workingFolders(folder.dataDir)).toEqual([])
				const books = await rows(mod, "select name from lorebooks")
				expect(books.map((r) => r.name)).toContain("Fixture book")
				const notes = await rows(
					mod,
					"select count(*)::int as n from admin_logbook where object_id = 'engine-conversion'"
				)
				expect(notes[0].n).toBe(1)
				await mod.closeDatabase()
			},
			CONVERSION_TIMEOUT
		)
	})

	test(
		"Try again: a failure from this app version is served, then retried by the button",
		async () => {
			silenceConsole()
			process.env[SWITCH] = "1"
			const folder = placeReal("try-again", {
				...KEPT_META,
				engineConversion: {
					id: "2026-11-23T00-00-00-000",
					from: 16,
					to: 18,
					stage: "copy",
					keptAs: "serene-pub.db.pg16-2026-11-23T00-00-00-000",
					archive:
						"serene-pub-0.6.0-pg16-2026-11-23T00-00-00-000.tgz",
					finishedAt: null,
					failure: {
						stage: "copy",
						reason: "the disk filled up",
						appVersion: null
					}
				}
			})
			process.env.SERENE_PUB_DATA_DIR = folder.appRoot
			vi.resetModules()

			const startup = await import("$lib/server/startup")
			await expect(startup.appReady).resolves.toBeUndefined()
			expect(startup.getDatabaseState()).toMatchObject({
				ok: false,
				engine: {
					kind: "failed",
					stage: "copy",
					reason: "the disk filled up"
				}
			})
			expect(pgVersionOf(folder.dbPath)).toBe("16")

			const retry = await startup.retryEngineConversion()
			expect(retry).toEqual({ started: true })
			expect(activeEngineConversion()).toMatchObject({
				kind: "converting"
			})
			expect(startup.getDatabaseState()).toMatchObject({
				ok: false,
				engine: { kind: "converting" }
			})
			// A second click while it runs starts nothing.
			expect(await startup.retryEngineConversion()).toEqual({
				started: false
			})

			const mod = await import("$lib/server/db")
			await mod.dbReady
			await vi.waitFor(
				() => expect(startup.getDatabaseState().ok).toBe(true),
				{ timeout: 120_000, interval: 250 }
			)
			await startup.appReady

			expect(pgVersionOf(folder.dbPath)).toBe("18")
			expect(readRecord(folder)!.stage).toBe("done")
			expect(readRecord(folder)!.failure).toBeNull()
			expect(keptFolders(folder.dataDir)).toHaveLength(1)

			// Not in the failed state any more: nothing to retry.
			expect(await startup.retryEngineConversion()).toEqual({
				started: false
			})
			await mod.closeDatabase()
		},
		CONVERSION_TIMEOUT * 2
	)
})

describe.skipIf(underCI)("Try again from a state that is not failed", () => {
	test("a latched boot is not retried: started is false", async () => {
		silenceConsole()
		const folder = placeFolder("retry-latched", {
			pgVersion: "15",
			meta: KEPT_META
		})
		process.env.SERENE_PUB_DATA_DIR = folder.appRoot
		vi.resetModules()

		const startup = await import("$lib/server/startup")
		await startup.appReady
		expect(startup.getDatabaseState()).toMatchObject({
			engine: { kind: "latched" }
		})
		expect(await startup.retryEngineConversion()).toEqual({
			started: false
		})
		const { closeDatabase } = await import("./index")
		await closeDatabase()
	})
})
