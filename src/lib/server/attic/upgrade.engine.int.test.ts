/**
 * A 0.5.3 data folder, started by this version through the real start-up path:
 * the engine conversion first (Postgres 16 to 18), then the migrations that
 * stash the attic, then the start-up tasks that restore it, then a pub that
 * opens.
 *
 * The folder is laid out UNCONVERTED in a temp data folder, as a 0.5.3 install
 * leaves it (`PG_VERSION` 16, migration ledger at 0093, the fixture's
 * `meta.json`). The driver is the one `db/engineConversionBoot.int.test.ts`
 * uses: a production build (`production()`), `SERENE_PUB_DATA_DIR` redirected,
 * `vi.resetModules()`, then `import("$lib/server/startup")` and
 * `await startup.appReady`. Nothing here orchestrates a second time: no
 * `bootFixture`, no `runUpgradeTasks`.
 *
 * The attic's own reports are thrown away by the start-up tasks, so the
 * faithful-upgrade check is made on what a person can observe: no start-up
 * failure, no attic, and the row counts the fixture's MANIFEST promises.
 */
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest"
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { BACKUP_META_SUFFIX, inspectArchive } from "$lib/server/db/recovery"
import { production, rows, underCI } from "$lib/server/db/engineBootHarness"
import { fixtureManifest, placeUnconvertedFixture, type FixtureName } from "./testFixture"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const originalDataDir = process.env.SERENE_PUB_DATA_DIR
let root: string

beforeAll(() => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "sp-upgrade-engine-"))
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.doUnmock("$app/environment")
	vi.unstubAllGlobals()
	vi.resetModules()
	if (originalDataDir === undefined) delete process.env.SERENE_PUB_DATA_DIR
	else process.env.SERENE_PUB_DATA_DIR = originalDataDir
})

afterAll(() => {
	fs.rmSync(root, { recursive: true, force: true })
})

const pgVersionOf = (dir: string) =>
	fs.readFileSync(path.join(dir, "PG_VERSION"), "utf8").trim()

const readRecord = (metaPath: string) =>
	JSON.parse(fs.readFileSync(metaPath, "utf8")).engineConversion as
		| Record<string, any>
		| undefined

const keptFolders = (dataDir: string) =>
	fs.readdirSync(dataDir).filter((n) => n.startsWith("serene-pub.db.pg16-"))

/** Every file under `dir` with a content hash, sorted. */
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
				const hash = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex")
				out.push(`${relative}\t${hash}`)
			}
		}
	}
	walk(dir)
	return out.sort()
}

function startOn(appRoot: string) {
	process.env.SERENE_PUB_DATA_DIR = appRoot
	vi.resetModules()
}

/** The books a person made: not a session's own book, not one a plugin or core provides. */
const PEOPLES_BOOKS = "session_id IS NULL AND extra_json->'provided' IS NULL"

/** The tables the fixture's MANIFEST counts, as `attic/upgrade*.int.test.ts` map them. */
async function observedCounts(mod: { db: unknown }) {
	const n = async (table: string, where = "true") =>
		Number((await rows(mod, `SELECT count(*)::int AS n FROM ${table} WHERE ${where}`))[0].n)
	return {
		users: await n("users"),
		sessions: await n("sessions"),
		sessionMessages: await n("session_messages"),
		characters: await n("characters"),
		lorebooks: await n("lorebooks", PEOPLES_BOOKS),
		lorebookEntries: await n(
			"lorebook_entries",
			`lorebook_id IN (SELECT id FROM lorebooks WHERE ${PEOPLES_BOOKS})`
		)
	}
}

function expectManifestCounts(
	got: Awaited<ReturnType<typeof observedCounts>>,
	name: FixtureName
) {
	const c = fixtureManifest(name).counts
	expect(got).toEqual({
		users: c.users,
		sessions: c.chats,
		sessionMessages: c.chat_messages,
		characters: c.characters + c.personas,
		lorebooks: c.lorebooks,
		lorebookEntries: c.world_lore_entries + c.character_lore_entries + c.history_entries
	})
}

const ledger = (mod: { db: unknown }) =>
	rows(mod, "SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id")

describe.skipIf(underCI)("a 0.5.3 folder through the real start-up path", () => {
	test(
		"big fixture: engine conversion, then the attic, then a second start changes nothing",
		async () => {
			const logs: string[] = []
			vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => {
				logs.push(a.map(String).join(" "))
			})
			vi.spyOn(console, "error").mockImplementation(() => {})
			vi.spyOn(console, "warn").mockImplementation(() => {})
			production()
			const appRoot = path.join(root, "big")
			const folder = placeUnconvertedFixture("big", appRoot)

			// (a) precondition: what 0.5.3 leaves.
			expect(pgVersionOf(folder.dbPath)).toBe("16")
			expect(readRecord(folder.metaPath)).toBeUndefined()

			startOn(appRoot)
			const startup = await import("$lib/server/startup")
			await startup.appReady
			const mod = await import("$lib/server/db")

			// (a) the engine conversion record ends done; the original and the archive are kept.
			const record = readRecord(folder.metaPath)!
			expect(record.stage).toBe("done")
			expect(record.failure).toBeNull()
			expect(pgVersionOf(folder.dbPath)).toBe("18")
			expect(keptFolders(folder.dataDir)).toEqual([record.keptAs])
			expect(pgVersionOf(path.join(folder.dataDir, record.keptAs))).toBe("16")
			const archive = path.join(folder.dataDir, "backups", record.archive)
			expect(fs.existsSync(archive)).toBe(true)
			expect(fs.existsSync(archive + BACKUP_META_SUFFIX)).toBe(true)
			expect(await inspectArchive(archive)).toMatchObject({ ok: true })
			const kept = hashTree(path.join(folder.dataDir, record.keptAs))

			// (b) the attic ran to its end on the converted folder.
			expect(startup.getStartupFailures()).toEqual([])
			const { atticExists } = await import("./index")
			expect(await atticExists(mod.db as never)).toBe(false)
			expect(logs.filter((l) => l.startsWith("[attic] 0.5.3 data restored"))).toHaveLength(1)
			const counts = await observedCounts(mod)
			expectManifestCounts(counts, "big")
			const migrations = await ledger(mod)
			await mod.closeDatabase()

			// (c) a second start changes nothing.
			logs.length = 0
			startOn(appRoot)
			const again = await import("$lib/server/startup")
			await again.appReady
			const second = await import("$lib/server/db")
			expect(again.getStartupFailures()).toEqual([])
			expect(readRecord(folder.metaPath)).toEqual(record)
			expect(keptFolders(folder.dataDir)).toEqual([record.keptAs])
			expect(hashTree(path.join(folder.dataDir, record.keptAs))).toEqual(kept)
			expect(
				fs.readdirSync(path.join(folder.dataDir, "backups")).filter((n) => n === record.archive)
			).toHaveLength(1)
			expect(logs.filter((l) => l.startsWith("[attic]"))).toEqual([])
			expect(await atticExists(second.db as never)).toBe(false)
			expect(await observedCounts(second)).toEqual(counts)
			expect(await ledger(second)).toEqual(migrations)
			await second.closeDatabase()
		},
		1_200_000
	)

	test(
		"tiny fixture: a start interrupted between the conversion and the attic finishes on the next start",
		async () => {
			vi.spyOn(console, "log").mockImplementation(() => {})
			vi.spyOn(console, "error").mockImplementation(() => {})
			vi.spyOn(console, "warn").mockImplementation(() => {})
			production()
			const appRoot = path.join(root, "tiny")
			const folder = placeUnconvertedFixture("tiny", appRoot)
			expect(pgVersionOf(folder.dbPath)).toBe("16")

			// First start: the database module alone (conversion, then the migrations
			// that stash the attic); no start-up task runs.
			startOn(appRoot)
			const first = await import("$lib/server/db")
			await first.dbReady
			const { atticExists } = await import("./index")
			expect(await atticExists(first.db as never)).toBe(true)
			const record = readRecord(folder.metaPath)!
			expect(record.stage).toBe("done")
			expect(pgVersionOf(folder.dbPath)).toBe("18")
			const kept = hashTree(path.join(folder.dataDir, record.keptAs))
			await first.closeDatabase()

			// Second start: the whole start-up path finds the stashed attic and finishes.
			startOn(appRoot)
			const startup = await import("$lib/server/startup")
			await startup.appReady
			const mod = await import("$lib/server/db")

			expect(startup.getStartupFailures()).toEqual([])
			expect(readRecord(folder.metaPath)).toEqual(record)
			expect(keptFolders(folder.dataDir)).toEqual([record.keptAs])
			expect(hashTree(path.join(folder.dataDir, record.keptAs))).toEqual(kept)
			expect(pgVersionOf(path.join(folder.dataDir, record.keptAs))).toBe("16")
			expect(
				fs.existsSync(path.join(folder.dataDir, "backups", record.archive))
			).toBe(true)
			expect(await atticExists(mod.db as never)).toBe(false)
			expectManifestCounts(await observedCounts(mod), "tiny")
			await mod.closeDatabase()
		},
		600_000
	)
})
