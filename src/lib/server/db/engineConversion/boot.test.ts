import { createHash, randomBytes } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi
} from "vitest"
import {
	CONVERSION_LOCK_LENGTH,
	planBootConversion,
	recordInterruptedAttempt,
	resumeSwap,
	type BootConversionPaths
} from "./boot"
import {
	clearEngineConversionFailure,
	patchEngineConversionRecord
} from "./record"
import type { EngineConversionRecord } from "./state"

let root: string
let caseNo = 0

beforeAll(() => {
	root = fs.mkdtempSync(
		path.join(os.tmpdir(), "serene-pub-vitest-pg4b-unit-")
	)
})
afterAll(() => {
	fs.rmSync(root, { recursive: true, force: true })
})
afterEach(() => {
	vi.restoreAllMocks()
})

const META = {
	version: "0.6.0",
	cryptoSecretKey: "secret-value",
	lock: { timestamp: 1, lockLength: 10000, owner: { pid: 7 } },
	somethingElse: { nested: [1, 2, 3] }
}

interface Case {
	paths: BootConversionPaths
	id: string
}

function fakeDb(dir: string, major: string) {
	fs.mkdirSync(dir, { recursive: true })
	fs.writeFileSync(path.join(dir, "PG_VERSION"), major + "\n")
	fs.writeFileSync(path.join(dir, "base-file"), randomBytes(512))
}

function makeCase(): Case {
	const dataDir = path.join(root, `case-${caseNo++}`)
	fs.mkdirSync(path.join(dataDir, "backups"), { recursive: true })
	const paths: BootConversionPaths = {
		dataDir,
		dbPath: path.join(dataDir, "serene-pub.db"),
		metaPath: path.join(dataDir, "meta.json"),
		backupsDir: path.join(dataDir, "backups")
	}
	fs.writeFileSync(paths.metaPath, JSON.stringify(META))
	return { paths, id: "2026-11-23T10-00-00-000".replace("T", "T") }
}

const keptName = "serene-pub.db.pg16-ID"
const workName = "serene-pub.db.converting-ID"

function record(over: Partial<EngineConversionRecord> = {}) {
	return {
		id: "ID",
		from: 16,
		to: 18,
		stage: "swap",
		startedAt: "2026-11-23T10:00:00.000Z",
		sourceBytes: 1,
		keptAs: keptName,
		archive: "serene-pub-0.6.0-pg16-ID.tgz",
		failure: null,
		...over
	} as EngineConversionRecord
}

function writeRecord(c: Case, rec: EngineConversionRecord) {
	patchEngineConversionRecord(c.paths.metaPath, rec)
}

function readRecord(c: Case): EngineConversionRecord {
	return JSON.parse(fs.readFileSync(c.paths.metaPath, "utf8"))
		.engineConversion
}

/** Relative path to sha256 of every file under `dir`, skipping excluded relative paths (and everything under them). */
function hashes(dir: string, skip: string[] = []): Record<string, string> {
	const out: Record<string, string> = {}
	const walk = (d: string) => {
		for (const e of fs.readdirSync(d, { withFileTypes: true })) {
			const p = path.join(d, e.name)
			const rel = path.relative(dir, p)
			if (skip.some((s) => rel === s || rel.startsWith(s + path.sep)))
				continue
			if (e.isDirectory()) walk(p)
			else
				out[rel] = createHash("sha256")
					.update(fs.readFileSync(p))
					.digest("hex")
		}
	}
	walk(dir)
	return out
}

const metaWithoutRecord = (c: Case) => {
	const m = JSON.parse(fs.readFileSync(c.paths.metaPath, "utf8"))
	delete m.engineConversion
	return m
}

describe("planBootConversion", () => {
	it("names everything from the stamp and the version", () => {
		const c = makeCase()
		fakeDb(c.paths.dbPath, "16")
		const now = new Date("2026-11-23T10:11:12.345Z")
		const plan = planBootConversion(c.paths, {
			dataVersion: "0.6.0-pr.9/x y",
			now
		})
		expect(plan.stamp).toBe("2026-11-23T10-11-12-345")
		expect(plan.id).toBe(plan.stamp)
		expect(plan.workDir).toBe(
			path.join(c.paths.dataDir, "serene-pub.db.converting-" + plan.id)
		)
		expect(plan.target).toBe(path.join(plan.workDir, "target"))
		expect(plan.keptAs).toBe(
			path.join(c.paths.dataDir, "serene-pub.db.pg16-" + plan.stamp)
		)
		expect(plan.archiveTo).toBe(
			path.join(
				c.paths.backupsDir,
				"serene-pub-0.6.0-pr.9-x-y-pg16-" + plan.stamp + ".tgz"
			)
		)
		expect(plan.sourceBytes).toBe(515)
		expect(typeof plan.lowMemory).toBe("boolean")
		expect(
			planBootConversion(c.paths, { dataVersion: null, now }).archiveTo
		).toContain("serene-pub-unknown-pg16-")
		expect(CONVERSION_LOCK_LENGTH).toBe(1_800_000)
	})
})

describe("patchEngineConversionRecord", () => {
	it("keeps every other field and removes with null", () => {
		const c = makeCase()
		const written = patchEngineConversionRecord(c.paths.metaPath, {
			id: "x",
			stage: "copy"
		})
		expect(written).toEqual({ id: "x", stage: "copy" })
		patchEngineConversionRecord(c.paths.metaPath, { stage: "export" })
		const meta = JSON.parse(fs.readFileSync(c.paths.metaPath, "utf8"))
		expect(meta.engineConversion).toEqual({ id: "x", stage: "export" })
		expect(meta.lock).toEqual(META.lock)
		expect(meta.cryptoSecretKey).toBe(META.cryptoSecretKey)
		expect(meta.somethingElse).toEqual(META.somethingElse)
		expect(patchEngineConversionRecord(c.paths.metaPath, null)).toBeNull()
		expect(JSON.parse(fs.readFileSync(c.paths.metaPath, "utf8"))).toEqual(
			META
		)
	})

	it("refuses a meta.json it cannot parse and writes nothing", () => {
		const c = makeCase()
		fs.writeFileSync(c.paths.metaPath, "{ not json")
		expect(() =>
			patchEngineConversionRecord(c.paths.metaPath, { stage: "copy" })
		).toThrow(Error)
		expect(fs.readFileSync(c.paths.metaPath, "utf8")).toBe("{ not json")
		fs.rmSync(c.paths.metaPath)
		expect(() =>
			patchEngineConversionRecord(c.paths.metaPath, { stage: "copy" })
		).toThrow(Error)
		expect(fs.existsSync(c.paths.metaPath)).toBe(false)
	})
})

describe("clearEngineConversionFailure", () => {
	const failure = (stage: string) => ({
		stage,
		reason: "r",
		appVersion: null
	})

	it("a swap failure is cleared and the swap resumes", () => {
		const c = makeCase()
		writeRecord(c, record({ failure: failure("swap") }))
		expect(clearEngineConversionFailure(c.paths.metaPath)).toEqual({
			cleared: true,
			resumesSwap: true
		})
		expect(readRecord(c).failure).toBeNull()
		expect(readRecord(c).stage).toBe("swap")
	})

	it("any other failure removes the record", () => {
		const c = makeCase()
		writeRecord(
			c,
			record({ stage: "restore", failure: failure("restore") })
		)
		expect(clearEngineConversionFailure(c.paths.metaPath)).toEqual({
			cleared: true,
			resumesSwap: false
		})
		expect(metaWithoutRecord(c)).toEqual(META)
		expect(
			JSON.parse(fs.readFileSync(c.paths.metaPath, "utf8"))
				.engineConversion
		).toBeUndefined()
	})

	it("no failure writes nothing", () => {
		const c = makeCase()
		writeRecord(c, record({ stage: "export" }))
		const before = fs.readFileSync(c.paths.metaPath, "utf8")
		expect(clearEngineConversionFailure(c.paths.metaPath)).toEqual({
			cleared: false,
			resumesSwap: false
		})
		expect(fs.readFileSync(c.paths.metaPath, "utf8")).toBe(before)
	})
})

describe("recordInterruptedAttempt", () => {
	it("deletes exactly that attempt's things", () => {
		const c = makeCase()
		fakeDb(c.paths.dbPath, "16")
		const work = path.join(c.paths.dataDir, workName)
		fakeDb(path.join(work, "source"), "16")
		fakeDb(
			path.join(c.paths.dataDir, "serene-pub.db.converting-OTHER"),
			"16"
		)
		const rec = record({ stage: "restore" })
		const arch = path.join(c.paths.backupsDir, rec.archive!)
		for (const f of [
			arch,
			arch + ".meta.json",
			arch + ".partial",
			arch + ".meta.json.partial"
		])
			fs.writeFileSync(f, "x")
		fs.writeFileSync(path.join(c.paths.backupsDir, "other.tgz"), "keep")
		writeRecord(c, rec)

		const skip = [
			workName,
			path.join("backups", rec.archive!),
			path.join("backups", rec.archive! + ".meta.json"),
			path.join("backups", rec.archive! + ".partial"),
			path.join("backups", rec.archive! + ".meta.json.partial"),
			"meta.json"
		]
		const before = hashes(c.paths.dataDir, skip)
		const out = recordInterruptedAttempt(c.paths, rec, "1.2.3")
		expect(out).toEqual({
			stage: "restore",
			reason: "the previous attempt stopped at the restore step"
		})
		expect(hashes(c.paths.dataDir, skip)).toEqual(before)
		expect(fs.existsSync(work)).toBe(false)
		expect(fs.readdirSync(c.paths.backupsDir)).toEqual(["other.tgz"])
		const stored = readRecord(c)
		expect(stored.failure).toMatchObject({
			stage: "restore",
			reason: "the previous attempt stopped at the restore step",
			appVersion: "1.2.3"
		})
		expect(metaWithoutRecord(c)).toEqual(META)
	})

	it("refuses path-like names but still records the failure", () => {
		const c = makeCase()
		fakeDb(c.paths.dbPath, "16")
		const outside = path.join(c.paths.dataDir, "precious")
		fs.mkdirSync(outside)
		fs.writeFileSync(path.join(outside, "f"), "keep")
		fs.writeFileSync(path.join(c.paths.dataDir, "x.tgz"), "keep")
		vi.spyOn(console, "error").mockImplementation(() => {})
		for (const bad of ["../precious", "..", ".", "a/b", "a\\b"]) {
			const rec = record({ stage: "copy", id: bad, archive: bad })
			writeRecord(c, rec)
			const before = hashes(c.paths.dataDir, ["meta.json"])
			recordInterruptedAttempt(c.paths, rec, null)
			expect(hashes(c.paths.dataDir, ["meta.json"])).toEqual(before)
			expect(readRecord(c).failure?.stage).toBe("copy")
		}
		expect(fs.existsSync(path.join(outside, "f"))).toBe(true)
	})
})

describe("resumeSwap", () => {
	/** Builds the folders for a swap state; a letter per folder. */
	function state(opts: {
		db?: "16" | "18" | "none" | "junk"
		kept?: boolean
		target?: boolean
	}) {
		const c = makeCase()
		const work = path.join(c.paths.dataDir, workName)
		fs.mkdirSync(work, { recursive: true })
		fs.writeFileSync(path.join(work, "left-over"), "x")
		if (opts.db === "16" || opts.db === "18")
			fakeDb(c.paths.dbPath, opts.db)
		if (opts.db === "junk") {
			fs.mkdirSync(c.paths.dbPath)
			fs.writeFileSync(path.join(c.paths.dbPath, "other"), "x")
		}
		if (opts.kept) fakeDb(path.join(c.paths.dataDir, keptName), "16")
		if (opts.target) fakeDb(path.join(work, "target"), "18")
		writeRecord(c, record())
		return c
	}
	const kept = (c: Case) => path.join(c.paths.dataDir, keptName)
	const work = (c: Case) => path.join(c.paths.dataDir, workName)

	it("(a) original in place, converted ready: both renames, done", () => {
		const c = state({ db: "16", target: true })
		const original = hashes(c.paths.dbPath)
		const target = hashes(path.join(work(c), "target"))
		const out = resumeSwap(c.paths, readRecord(c), null)
		expect(out).toMatchObject({ ok: true })
		expect(hashes(kept(c))).toEqual(original)
		expect(hashes(c.paths.dbPath)).toEqual(target)
		expect(fs.existsSync(work(c))).toBe(false)
		expect(readRecord(c).stage).toBe("done")
		expect(readRecord(c).finishedAt).toBeTruthy()
	})

	it("(b) db absent, original kept, converted ready: second rename", () => {
		const c = state({ kept: true, target: true })
		const original = hashes(kept(c))
		const target = hashes(path.join(work(c), "target"))
		expect(resumeSwap(c.paths, readRecord(c), null).ok).toBe(true)
		expect(hashes(c.paths.dbPath)).toEqual(target)
		expect(hashes(kept(c))).toEqual(original)
		expect(fs.existsSync(work(c))).toBe(false)
		expect(readRecord(c).stage).toBe("done")
	})

	it("(c) converted in place, original kept: deletes the working folder", () => {
		const c = state({ db: "18", kept: true })
		const db = hashes(c.paths.dbPath)
		const original = hashes(kept(c))
		expect(resumeSwap(c.paths, readRecord(c), null).ok).toBe(true)
		expect(hashes(c.paths.dbPath)).toEqual(db)
		expect(hashes(kept(c))).toEqual(original)
		expect(fs.existsSync(work(c))).toBe(false)
		expect(readRecord(c).stage).toBe("done")
	})

	it("(c) a crash between deleting the working folder and done finishes", () => {
		const c = state({ db: "18", kept: true })
		fs.rmSync(path.join(work(c), "left-over"))
		expect(resumeSwap(c.paths, readRecord(c), null).ok).toBe(true)
		expect(fs.existsSync(work(c))).toBe(false)
		expect(readRecord(c).stage).toBe("done")

		const d = state({ db: "18", kept: true })
		fs.rmSync(work(d), { recursive: true })
		expect(resumeSwap(d.paths, readRecord(d), null).ok).toBe(true)
		expect(readRecord(d).stage).toBe("done")
	})

	it("the converted database in place with the original not kept finishes", () => {
		const c = state({ db: "18" })
		expect(resumeSwap(c.paths, readRecord(c), null).ok).toBe(true)
		expect(fs.existsSync(c.paths.dbPath)).toBe(true)
		expect(readRecord(c).stage).toBe("done")
	})

	it("db absent, original kept, converted missing: puts the original back", () => {
		const c = state({ kept: true })
		const original = hashes(kept(c))
		const out = resumeSwap(c.paths, readRecord(c), "9")
		expect(out).toEqual({
			ok: false,
			stage: "swap",
			reason: "the converted copy was missing; the original database is back in place"
		})
		expect(hashes(c.paths.dbPath)).toEqual(original)
		expect(fs.existsSync(kept(c))).toBe(false)
		expect(readRecord(c).failure).toMatchObject({
			stage: "swap",
			appVersion: "9"
		})
	})

	it("original in place, converted missing: nothing changed", () => {
		const c = state({ db: "16" })
		const before = hashes(c.paths.dataDir, ["meta.json"])
		const out = resumeSwap(c.paths, readRecord(c), null)
		expect(out).toEqual({
			ok: false,
			stage: "swap",
			reason: "the converted copy was missing; nothing was changed"
		})
		expect(hashes(c.paths.dataDir, ["meta.json"])).toEqual(before)
		expect(fs.existsSync(c.paths.dbPath)).toBe(true)
	})

	it("anything unrecognised changes no folder and never invents a fresh install", () => {
		const cases = [
			state({ db: "16", kept: true, target: true }),
			state({ db: "junk", target: true }),
			state({}),
			state({ target: true })
		]
		for (const c of cases) {
			const existedBefore = fs.existsSync(c.paths.dbPath)
			const before = hashes(c.paths.dataDir, ["meta.json"])
			const out = resumeSwap(c.paths, readRecord(c), null)
			expect(out).toEqual({
				ok: false,
				stage: "swap",
				reason: "the folders did not match a conversion that can be finished; nothing was changed"
			})
			expect(hashes(c.paths.dataDir, ["meta.json"])).toEqual(before)
			expect(fs.existsSync(c.paths.dbPath)).toBe(existedBefore)
			expect(readRecord(c).failure?.stage).toBe("swap")
		}
	})

	it("a record name that is not a plain name changes nothing", () => {
		const c = state({ db: "16", target: true })
		const rec = record({ keptAs: "../escape" })
		writeRecord(c, rec)
		const before = hashes(c.paths.dataDir, ["meta.json"])
		expect(resumeSwap(c.paths, rec, null).ok).toBe(false)
		expect(hashes(c.paths.dataDir, ["meta.json"])).toEqual(before)
	})

	it("the swap window: EBUSY twice, then the rename succeeds", () => {
		const c = state({ db: "16", target: true })
		const real = fs.renameSync.bind(fs)
		let busy = 0
		vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
			if (String(to) === c.paths.dbPath && busy < 2) {
				busy++
				throw Object.assign(new Error("busy"), { code: "EBUSY" })
			}
			return real(from, to)
		})
		expect(resumeSwap(c.paths, readRecord(c), null).ok).toBe(true)
		expect(busy).toBe(2)
		expect(readRecord(c).stage).toBe("done")
	})

	it("EBUSY until retries run out: the original is back, the target stays, and Try again finishes it", () => {
		const c = state({ db: "16", target: true })
		const original = hashes(c.paths.dbPath)
		const target = hashes(path.join(work(c), "target"))
		const real = fs.renameSync.bind(fs)
		let attempts = 0
		const spy = vi
			.spyOn(fs, "renameSync")
			.mockImplementation((from, to) => {
				if (String(from) === path.join(work(c), "target")) {
					attempts++
					throw Object.assign(new Error("busy"), { code: "EBUSY" })
				}
				return real(from, to)
			})
		vi.spyOn(console, "error").mockImplementation(() => {})
		const out = resumeSwap(c.paths, readRecord(c), null)
		expect(attempts).toBe(10)
		expect(out).toEqual({
			ok: false,
			stage: "swap",
			reason: "the converted database could not be put in place"
		})
		expect(hashes(c.paths.dbPath)).toEqual(original)
		expect(fs.existsSync(kept(c))).toBe(false)
		expect(hashes(path.join(work(c), "target"))).toEqual(target)
		expect(readRecord(c).failure?.stage).toBe("swap")

		spy.mockRestore()
		expect(clearEngineConversionFailure(c.paths.metaPath)).toEqual({
			cleared: true,
			resumesSwap: true
		})
		expect(resumeSwap(c.paths, readRecord(c), null).ok).toBe(true)
		expect(hashes(c.paths.dbPath)).toEqual(target)
		expect(hashes(kept(c))).toEqual(original)
		expect(readRecord(c).stage).toBe("done")
	})
})
