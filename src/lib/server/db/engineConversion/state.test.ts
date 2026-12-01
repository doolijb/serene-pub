/**
 * The engine decision module: facts read from disk, the rows before the lock
 * (0a, 0b), the rows after it (1 to 5), and the refusal error. Only the first
 * test opens a database, once, in a temp folder, to prove
 * `RUNNING_ENGINE_MAJOR` against the engine.
 */
import { PGlite } from "@electric-sql/pglite"
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest"
import {
	DEV_ENGINE_CONVERSION_ENV,
	EngineBootRefusal,
	RUNNING_ENGINE_MAJOR,
	activeEngineConversion,
	decideEngineAfterLock,
	decideEngineLatch,
	devEngineConversionAllowed,
	isEngineBootRefusal,
	readEngineBootFacts,
	setActiveEngineConversion,
	unfinishedStage,
	type EngineBootFacts,
	type EngineConversionRecord,
	type EngineConvertingState
} from "./state"

const roots: string[] = []
function tmp(): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sp-engine-"))
	roots.push(dir)
	return dir
}

afterAll(() => {
	for (const dir of roots) fs.rmSync(dir, { recursive: true, force: true })
})

afterEach(() => {
	setActiveEngineConversion(null)
})

function facts(
	pgVersion: string | null,
	record: EngineConversionRecord | null = null
): EngineBootFacts {
	return { dataDir: "/d", dbPath: "/d/db", pgVersion, record }
}

describe("RUNNING_ENGINE_MAJOR", () => {
	test("is the major of a database this build's engine creates", async () => {
		const dir = tmp()
		const db = new PGlite(path.join(dir, "db"))
		await db.waitReady
		await db.close()
		const found = fs
			.readFileSync(path.join(dir, "db", "PG_VERSION"), "utf8")
			.trim()
		expect(found).toBe(String(RUNNING_ENGINE_MAJOR))
	}, 60_000)
})

describe("readEngineBootFacts", () => {
	function paths(dir: string) {
		return {
			dataDir: dir,
			dbPath: path.join(dir, "db"),
			metaPath: path.join(dir, "meta.json")
		}
	}

	test("a missing database folder gives a null pgVersion", () => {
		expect(readEngineBootFacts(paths(tmp())).pgVersion).toBeNull()
	})

	test("PG_VERSION is trimmed", () => {
		const dir = tmp()
		fs.mkdirSync(path.join(dir, "db"))
		fs.writeFileSync(path.join(dir, "db", "PG_VERSION"), "15\n")
		expect(readEngineBootFacts(paths(dir)).pgVersion).toBe("15")
	})

	test("meta.json absent, invalid, without the field, or with it", () => {
		const dir = tmp()
		expect(readEngineBootFacts(paths(dir)).record).toBeNull()

		fs.writeFileSync(path.join(dir, "meta.json"), "{not json")
		expect(readEngineBootFacts(paths(dir)).record).toBeNull()

		fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ a: 1 }))
		expect(readEngineBootFacts(paths(dir)).record).toBeNull()

		fs.writeFileSync(
			path.join(dir, "meta.json"),
			JSON.stringify({ engineConversion: { stage: "copy" } })
		)
		expect(readEngineBootFacts(paths(dir)).record).toEqual({
			stage: "copy"
		})
	})

	test("writes nothing", () => {
		const dir = tmp()
		fs.mkdirSync(path.join(dir, "db"))
		fs.writeFileSync(path.join(dir, "db", "PG_VERSION"), "15\n")
		fs.writeFileSync(
			path.join(dir, "meta.json"),
			JSON.stringify({ engineConversion: { stage: "copy" } })
		)
		const snapshot = () => {
			const out: string[] = []
			const walk = (d: string) => {
				for (const name of fs.readdirSync(d).sort()) {
					const full = path.join(d, name)
					if (fs.statSync(full).isDirectory()) {
						out.push(`${full}/`)
						walk(full)
					} else {
						const hash = crypto
							.createHash("sha256")
							.update(fs.readFileSync(full))
							.digest("hex")
						out.push(`${full} ${hash}`)
					}
				}
			}
			walk(dir)
			return out
		}
		const before = snapshot()
		readEngineBootFacts(paths(dir))
		readEngineBootFacts({
			...paths(dir),
			dbPath: path.join(dir, "missing")
		})
		expect(snapshot()).toEqual(before)
	})
})

describe("devEngineConversionAllowed", () => {
	test("only the exact string 1", () => {
		const env = (v: string | undefined) =>
			({ [DEV_ENGINE_CONVERSION_ENV]: v }) as NodeJS.ProcessEnv
		expect(devEngineConversionAllowed(env("1"))).toBe(true)
		for (const v of [undefined, "", "0", "true"]) {
			expect(devEngineConversionAllowed(env(v))).toBe(false)
		}
	})
})

describe("unfinishedStage", () => {
	test("a stage other than done, with or without a failure", () => {
		expect(unfinishedStage(null)).toBeNull()
		expect(unfinishedStage({})).toBeNull()
		expect(unfinishedStage({ stage: "done" })).toBeNull()
		expect(unfinishedStage({ stage: "copy" })).toBe("copy")
		expect(
			unfinishedStage({
				stage: "copy",
				failure: { stage: "copy", reason: "x", appVersion: null }
			})
		).toBe("copy")
	})
})

describe("the converting state", () => {
	test("is held on globalThis and cleared with null", () => {
		expect(activeEngineConversion()).toBeNull()
		const state: EngineConvertingState = {
			kind: "converting",
			stage: "preflight",
			dataDir: "/d",
			dbPath: "/d/db",
			archive: "/d/backups/a.tgz",
			keptAs: "/d/db.pg16-x",
			lowMemory: false,
			startedAt: "2026-11-23T00:00:00.000Z"
		}
		setActiveEngineConversion(state)
		expect(activeEngineConversion()).toBe(state)
		setActiveEngineConversion(null)
		expect(activeEngineConversion()).toBeNull()
	})
})

describe("decideEngineLatch", () => {
	const latchOpts = { dev: true, allowed: false }

	test("0a: a conversion this process is running is returned, whatever else is true", () => {
		const state: EngineConvertingState = {
			kind: "converting",
			stage: "copy",
			dataDir: "/d",
			dbPath: "/d/db",
			archive: "/d/backups/a.tgz",
			keptAs: "/d/db.pg16-x",
			lowMemory: true,
			startedAt: "2026-11-23T00:00:00.000Z"
		}
		setActiveEngineConversion(state)
		for (const opts of [latchOpts, { dev: true, allowed: true }]) {
			expect(
				decideEngineLatch(facts("16", { stage: "copy" }), opts)
			).toBe(state)
		}
		expect(decideEngineLatch(facts("18"), latchOpts)).toBe(state)
	})

	test("not dev, or dev with the switch, never latches", () => {
		expect(
			decideEngineLatch(facts("15"), { dev: false, allowed: false })
		).toBeNull()
		expect(
			decideEngineLatch(facts("15", { stage: "copy" }), {
				dev: true,
				allowed: true
			})
		).toBeNull()
	})

	test("an engine other than the running one latches", () => {
		for (const found of ["15", "16"]) {
			expect(decideEngineLatch(facts(found), latchOpts)).toEqual({
				kind: "latched",
				cause: { what: "engine", found, running: 18 },
				dataDir: "/d",
				dbPath: "/d/db"
			})
		}
	})

	test("the running engine or no PG_VERSION does not latch", () => {
		expect(decideEngineLatch(facts("18"), latchOpts)).toBeNull()
		expect(decideEngineLatch(facts(null), latchOpts)).toBeNull()
	})

	test("a PG_VERSION that is not a number is no evidence", () => {
		for (const found of ["", "   ", "sixteen", "16x", "-15"]) {
			expect(decideEngineLatch(facts(found), latchOpts)).toBeNull()
			expect(
				decideEngineAfterLock(facts(found), { appVersion: null })
			).toEqual({ row: "open" })
		}
	})

	test("a PG_VERSION file that is empty, blank or a directory reads as no evidence", () => {
		const dir = tmp()
		const dbPath = path.join(dir, "db")
		fs.mkdirSync(dbPath)
		const read = () =>
			readEngineBootFacts({
				dataDir: dir,
				dbPath,
				metaPath: path.join(dir, "meta.json")
			})
		fs.writeFileSync(path.join(dbPath, "PG_VERSION"), "")
		expect(decideEngineLatch(read(), latchOpts)).toBeNull()
		fs.writeFileSync(path.join(dbPath, "PG_VERSION"), " \n")
		expect(decideEngineLatch(read(), latchOpts)).toBeNull()
		fs.rmSync(path.join(dbPath, "PG_VERSION"))
		fs.mkdirSync(path.join(dbPath, "PG_VERSION"))
		expect(read().pgVersion).toBeNull()
		expect(decideEngineLatch(read(), latchOpts)).toBeNull()
	})

	test("0b: a record with any stage but done latches, with or without a failure, a recorded swap included", () => {
		expect(
			decideEngineLatch(facts("18", { stage: "copy" }), latchOpts)
		).toEqual({
			kind: "latched",
			cause: { what: "unfinished", stage: "copy" },
			dataDir: "/d",
			dbPath: "/d/db"
		})
		expect(
			decideEngineLatch(facts(null, { stage: "swap" }), latchOpts)
		).toEqual({
			kind: "latched",
			cause: { what: "unfinished", stage: "swap" },
			dataDir: "/d",
			dbPath: "/d/db"
		})
		expect(
			decideEngineLatch(
				facts("18", {
					stage: "copy",
					failure: { stage: "copy", reason: "x", appVersion: null }
				}),
				latchOpts
			)
		).toEqual({
			kind: "latched",
			cause: { what: "unfinished", stage: "copy" },
			dataDir: "/d",
			dbPath: "/d/db"
		})
	})

	test("a finished conversion does not latch", () => {
		expect(
			decideEngineLatch(facts("18", { stage: "done" }), latchOpts)
		).toBeNull()
	})
})

describe("decideEngineAfterLock", () => {
	const failure = (appVersion: string | null, stage = "copy") => ({
		stage,
		reason: "out of disk",
		appVersion
	})
	const failedState = (stage: string) => ({
		row: "failed",
		state: {
			kind: "failed",
			stage,
			reason: "out of disk",
			dataDir: "/d",
			dbPath: "/d/db"
		}
	})

	test("1: a recorded swap with no failure resumes", () => {
		expect(
			decideEngineAfterLock(facts("16", { stage: "swap" }), {
				appVersion: null
			})
		).toEqual({ row: "resume-swap" })
		expect(
			decideEngineAfterLock(facts("18", { stage: "swap" }), {
				appVersion: "0.6.0"
			})
		).toEqual({ row: "resume-swap" })
	})

	test("1: a swap failure from another app version resumes; from this version it is failed", () => {
		const record = {
			stage: "swap" as const,
			failure: failure("0.6.0", "swap")
		}
		expect(
			decideEngineAfterLock(facts("16", record), { appVersion: "0.6.1" })
		).toEqual({ row: "resume-swap" })
		expect(
			decideEngineAfterLock(facts("16", record), { appVersion: "0.6.0" })
		).toEqual(failedState("swap"))
		const nulls = { stage: "swap" as const, failure: failure(null, "swap") }
		expect(
			decideEngineAfterLock(facts("16", nulls), { appVersion: null })
		).toEqual(failedState("swap"))
	})

	test("2: any other unfinished stage with no failure is interrupted", () => {
		for (const stage of ["preflight", "copy", "seal", "archive"] as const) {
			expect(
				decideEngineAfterLock(facts("16", { stage }), {
					appVersion: null
				})
			).toEqual({ row: "interrupted", stage })
		}
		expect(
			decideEngineAfterLock(facts("18", { stage: "copy" }), {
				appVersion: "0.6.0"
			})
		).toEqual({ row: "interrupted", stage: "copy" })
	})

	test("3: a failure from the same app version is failed, whatever PG_VERSION says", () => {
		const record = { stage: "copy" as const, failure: failure(null) }
		expect(
			decideEngineAfterLock(facts("15", record), { appVersion: null })
		).toEqual(failedState("copy"))
		const same = { stage: "copy" as const, failure: failure("0.6.0") }
		expect(
			decideEngineAfterLock(facts("16", same), { appVersion: "0.6.0" })
				.row
		).toBe("failed")
	})

	test("3: a failure from another app version is history", () => {
		const record = { stage: "copy" as const, failure: failure("0.6.0") }
		expect(
			decideEngineAfterLock(facts("16", record), { appVersion: "0.6.1" })
		).toEqual({ row: "convert" })
		expect(
			decideEngineAfterLock(facts("18", record), { appVersion: "0.6.1" })
		).toEqual({ row: "open" })
		expect(
			decideEngineAfterLock(facts("18", record), { appVersion: null })
		).toEqual({ row: "open" })
	})

	test("4: Postgres 16 converts by itself", () => {
		expect(
			decideEngineAfterLock(facts("16"), { appVersion: null })
		).toEqual({ row: "convert" })
		expect(
			decideEngineAfterLock(facts("16", { stage: "done" }), {
				appVersion: "0.6.0"
			})
		).toEqual({ row: "convert" })
	})

	test("5: everything else is the ordinary open, any other major included", () => {
		for (const found of ["15", "17", "19", "18", null, "", "abc"]) {
			expect(
				decideEngineAfterLock(facts(found), { appVersion: null })
			).toEqual({ row: "open" })
		}
		expect(
			decideEngineAfterLock(facts("18", { stage: "done" }), {
				appVersion: null
			})
		).toEqual({ row: "open" })
	})
})

describe("isEngineBootRefusal", () => {
	test("true for a constructed refusal", () => {
		const refusal = new EngineBootRefusal({
			kind: "failed",
			stage: "copy",
			reason: "out of disk",
			dataDir: "/d",
			dbPath: "/d/db"
		})
		expect(refusal.name).toBe("EngineBootRefusal")
		expect(refusal.message).toContain("failed")
		expect(isEngineBootRefusal(refusal)).toBe(true)
	})

	test("false for anything else", () => {
		const renamed = new Error("x")
		renamed.name = "EngineBootRefusal"
		expect(isEngineBootRefusal(new Error("x"))).toBe(false)
		expect(isEngineBootRefusal(renamed)).toBe(false)
		expect(isEngineBootRefusal(null)).toBe(false)
	})
})

beforeAll(() => {
	// Keeps the ambient switch from leaking into the explicit env cases.
	delete process.env[DEV_ENGINE_CONVERSION_ENV]
})
