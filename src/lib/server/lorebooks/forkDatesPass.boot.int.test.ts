/**
 * The boot pass `fork-dates` (`dateDatelessForksAtBoot`): a second boot
 * changes nothing, a book with no work costs one statement, and the two
 * behaviours that begin for a fork the pass dated.
 */

import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import { eq, sql } from "drizzle-orm"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import { HISTORY_TYPE_ID } from "$lib/shared/entries/types"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { readBootMarkers } from "$lib/server/startup/bootMarkers"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return testDbModule(await createTestDb())
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-fork-dates-boot-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await ensureSettingsRow(testDb)
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const db = () => testDb as unknown as Db
let n = 0

/** As `db/defaults.ts` seeds the single row. */
async function ensureSettingsRow(handle: TestDb) {
	const row = await handle.query.systemSettings.findFirst({ where: (s, { eq: same }) => same(s.id, 1) })
	if (!row) await handle.insert(schema.systemSettings).values({ id: 1 })
}

async function book(
	handle: TestDb,
	opts: { clock?: { year: number; month?: number; day?: number }; timelineEnabled?: boolean } = {}
) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const user = await createTestUser(handle, `fork-dates-boot-${++n}`)
	const [lorebook] = await handle
		.insert(schema.lorebooks)
		.values({
			userId: user.id,
			name: `World ${n}`,
			storyClockYear: opts.clock?.year ?? null,
			storyClockMonth: opts.clock?.month ?? null,
			storyClockDay: opts.clock?.day ?? null,
			...(opts.timelineEnabled === undefined ? {} : { timelineEnabled: opts.timelineEnabled })
		})
		.returning()
	const branch = async (extra: Record<string, unknown> = {}) =>
		(
			await handle
				.insert(schema.lorebookBranches)
				.values({ lorebookId: lorebook.id, name: `Branch ${++n}`, ...extra } as any)
				.returning()
		)[0]
	const entry = async (fields: Record<string, unknown>, branchId: number | null = null) =>
		(
			await handle
				.insert(schema.lorebookEntries)
				.values({
					lorebookId: lorebook.id,
					typeId: HISTORY_TYPE_ID,
					typeVersion: 1,
					position: ++n,
					title: `History ${n}`,
					content: "…",
					fields,
					branchId
				})
				.returning()
		)[0]
	return { user, lorebook, branch, entry }
}

async function countStatements<T>(
	handle: TestDb,
	fn: () => Promise<T>
): Promise<{ result: T; statements: number }> {
	const client = (
		handle as unknown as {
			$client: {
				query: (...a: unknown[]) => unknown
				exec: (...a: unknown[]) => unknown
				transaction: (cb: (tx: any) => unknown) => unknown
			}
		}
	).$client
	const original = client.query.bind(client)
	const originalExec = client.exec.bind(client)
	const originalTransaction = client.transaction.bind(client)
	let statements = 0
	client.query = (...args: unknown[]) => {
		statements++
		return original(...args)
	}
	client.exec = (...args: unknown[]) => {
		statements++
		return originalExec(...args)
	}
	// A transaction's statements go through the handle it passes to its callback.
	client.transaction = (cb) =>
		originalTransaction((tx: any) => {
			const q = tx.query.bind(tx)
			tx.query = (...args: unknown[]) => {
				statements++
				return q(...args)
			}
			return cb(tx)
		})
	try {
		return { result: await fn(), statements }
	} finally {
		client.query = original
		client.exec = originalExec
		client.transaction = originalTransaction
	}
}

/** Statements one start spends on a book whose only fork stays left (measured). */
const EXPECTED_LEFT_BOOK_STATEMENTS = 16

const allBranches = async () =>
	testDb.select().from(schema.lorebookBranches).orderBy(schema.lorebookBranches.id)

describe("fork-dates at boot", () => {
	test("a second boot changes nothing and logs no book", async () => {
		const { dateDatelessForksAtBoot } = await import("./forkDatesPass")
		// A dated book: a fork of a fork, and a fork with sessions.
		const dated = await book(testDb, { clock: { year: 50, month: 2, day: 3 } })
		await dated.entry({ year: 40 })
		const a = await dated.branch()
		const b = await dated.branch({ forkedFromBranchId: a.id })
		const withSessions = await dated.branch()
		for (const lorebookBranchId of [withSessions.id, withSessions.id])
			await testDb.insert(schema.sessions).values({
				userId: dated.user.id,
				isGroup: false,
				name: `Run ${++n}`,
				lorebookId: dated.lorebook.id,
				lorebookBranchId,
				storyClockYear: 60
			} as any)
		// A dated book where nothing is dated.
		const empty = await book(testDb)
		const left = await empty.branch()
		// An undated book.
		const undated = await book(testDb, { timelineEnabled: false, clock: { year: 5 } })
		const stays = await undated.branch()
		await undated.entry({ year: 9 })

		const log = vi.spyOn(console, "log").mockImplementation(() => {})
		try {
			await dateDatelessForksAtBoot(db())
			const perBook = log.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith("[fork-dates] \""))
			expect(perBook).toHaveLength(1)
			expect(perBook[0]).toContain(`(#${dated.lorebook.id}): 3 line(s) given the date they start, 0 left`)
			expect(log.mock.calls.map((c) => String(c[0]))).toContain(
				"[fork-dates] 1 line(s) on 1 lorebook(s) left without a date"
			)
			const rows = await allBranches()
			const row = (id: number) => rows.find((r) => r.id === id)!
			expect(row(a.id)).toMatchObject({ forkYear: 50, forkMonth: 2, forkDay: 3 })
			// A fork of a dateless line has no present: the newest dated row it reads.
			expect(row(b.id)).toMatchObject({ forkYear: 40, forkMonth: null, forkDay: null })
			expect(row(withSessions.id)).toMatchObject({ forkYear: 50, forkMonth: 2, forkDay: 3 })
			expect(row(left.id).forkYear).toBeNull()
			expect(row(stays.id).forkYear).toBeNull()

			log.mockClear()
			await dateDatelessForksAtBoot(db())
			expect(await allBranches()).toEqual(rows)
			expect(
				log.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith("[fork-dates] \""))
			).toEqual([])
		} finally {
			log.mockRestore()
		}
		expect((await allBranches()).find((r) => r.id === stays.id)!.forkYear).toBeNull()
	})

	test("nothing to do costs one statement; a book whose fork stays left costs its measured statements every start; an old marker is not read", async () => {
		const { createTestDb } = await import("$lib/server/utils/testDb")
		const { dateDatelessForksAtBoot } = await import("./forkDatesPass")
		const own = await createTestDb()
		try {
			await ensureSettingsRow(own)
			// A dated book whose only fork is dated; an undated book with a dateless fork.
			const dated = await book(own, { clock: { year: 5 } })
			await dated.branch({ forkYear: 3 })
			const undated = await book(own, { timelineEnabled: false })
			await undated.branch()
			const before = await own.select().from(schema.lorebookBranches).orderBy(schema.lorebookBranches.id)

			const alone = await countStatements(own, () => dateDatelessForksAtBoot(own as unknown as Db))
			expect(alone.result).toEqual({ books: 0, dated: 0, left: 0 })
			expect(alone.statements).toBe(1)

			expect(await own.select().from(schema.lorebookBranches).orderBy(schema.lorebookBranches.id)).toEqual(before)

			// A timeline book with a fork and nothing dated stays on the select's list: every start looks at it again.
			const stuck = await book(own, {})
			const stuckFork = await stuck.branch()
			const first = await countStatements(own, () => dateDatelessForksAtBoot(own as unknown as Db))
			const second = await countStatements(own, () => dateDatelessForksAtBoot(own as unknown as Db))
			expect(first.result).toEqual({ books: 1, dated: 0, left: 1 })
			expect(second.statements).toBe(first.statements)
			console.info(`[measured] fork-dates start with one left fork: ${first.statements} statements`)
			expect(first.statements).toBe(EXPECTED_LEFT_BOOK_STATEMENTS)
			expect(
				(await own.select().from(schema.lorebookBranches).where(eq(schema.lorebookBranches.id, stuckFork.id)))[0].forkYear
			).toBeNull()

			// An install whose stored marker is from the one-shot days: the key is never read, and the pass dates what it can.
			await own.execute(sql`UPDATE system_settings SET boot_markers = boot_markers || '{"fork-dates": 1}'::jsonb WHERE id = 1`)
			await stuck.entry({ year: 30 }, stuckFork.id)
			expect((await dateDatelessForksAtBoot(own as unknown as Db)).dated).toBe(1)
			expect(
				(await own.select().from(schema.lorebookBranches).where(eq(schema.lorebookBranches.id, stuckFork.id)))[0].forkYear
			).toBe(29)
			expect((await dateDatelessForksAtBoot(own as unknown as Db)).dated).toBe(0)
		} finally {
			await (own as any).$client?.close?.()
		}
	})

	test("a book that fails is logged, the rest are dated, and the pass throws; the next start retries", async () => {
		const { dateDatelessForksAtBoot } = await import("./forkDatesPass")
		const broken = await book(testDb, { clock: { year: 50 } })
		const brokenFork = await broken.branch()
		const fine = await book(testDb, { clock: { year: 60 } })
		const fineFork = await fine.branch()
		// Only these two are left to date, the broken one first (by id).
		await testDb.execute(
			sql`delete from lorebooks where id not in (${broken.lorebook.id}, ${fine.lorebook.id}) and timeline_enabled`
		)
		const handle = db()
		await testDb.execute(sql`UPDATE system_settings SET boot_markers = boot_markers - 'fork-dates' WHERE id = 1`)
		const real = handle.transaction.bind(handle)
		let calls = 0
		;(handle as any).transaction = (fn: never, ...rest: never[]) => {
			// Fail the first book's transaction before it runs.
			if (++calls === 1) return Promise.reject(new Error("boom"))
			return (real as any)(fn, ...rest)
		}
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
		const log = vi.spyOn(console, "log").mockImplementation(() => {})
		try {
			await expect(dateDatelessForksAtBoot(handle)).rejects.toThrow(/1 lorebook\(s\) failed; the next start retries/)
			expect(warn.mock.calls[0][0]).toContain(`"${broken.lorebook.name}" (#${broken.lorebook.id})`)
			// No marker is read or written either way.
			expect((await readBootMarkers(handle))["fork-dates"]).toBeUndefined()
		} finally {
			;(handle as any).transaction = real
			warn.mockRestore()
			log.mockRestore()
		}
		const rows = await allBranches()
		expect(rows.find((r) => r.id === brokenFork.id)!.forkYear).toBeNull()
		expect(rows.find((r) => r.id === fineFork.id)!.forkYear).toBe(60)
		// The retry dates the one that failed.
		const log2 = vi.spyOn(console, "log").mockImplementation(() => {})
		try {
			await dateDatelessForksAtBoot(db())
		} finally {
			log2.mockRestore()
		}
		expect((await allBranches()).find((r) => r.id === brokenFork.id)!.forkYear).toBe(50)
		expect((await readBootMarkers(db()))["fork-dates"]).toBeUndefined()
	})

	test("the fork-dates task is not one that fails the instance's health", async () => {
		const source = await fs.readFile(path.join(process.cwd(), "src/lib/server/startup/index.ts"), "utf8")
		const block = source.slice(source.indexOf('name: "fork-dates"'), source.indexOf('name: "components"'))
		// Runs at every start: the task names no marker, so the runner calls it directly.
		expect(block).not.toContain("doneMarker")
		expect(block).not.toContain("failsHealth")
	})

	test("odd values on parent lines: no book throws, others are dated, a second boot changes nothing", async () => {
		const { dateDatelessForksAtBoot } = await import("./forkDatesPass")
		const odd: Record<string, unknown>[] = [
			{ year: 5.5 },
			{ year: 3e10 },
			{ year: 5, month: 13 },
			{ year: 5, month: 0 },
			{ year: 5, day: 12 }
		]
		const books = []
		for (const fields of odd) {
			const b = await book(testDb, { clock: { year: 5 } })
			await b.entry(fields)
			books.push({ b, fork: await b.branch() })
		}
		const plain = await book(testDb, { clock: { year: 9 } })
		const plainFork = await plain.branch()
		const log = vi.spyOn(console, "log").mockImplementation(() => {})
		try {
			await dateDatelessForksAtBoot(db())
			const rows = await allBranches()
			const year = (id: number) => rows.find((r) => r.id === id)!.forkYear
			expect(books.map((x) => year(x.fork.id))).toEqual([6, null, 5, 5, 5])
			expect(year(plainFork.id)).toBe(9)
			expect(
				log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("no fork date can hold"))
			).toHaveLength(1)

			await dateDatelessForksAtBoot(db())
			expect(await allBranches()).toEqual(rows)
		} finally {
			log.mockRestore()
		}
	})
})

describe("switching the Timeline on uses the same pass, so it gains rule (b)", () => {
	test("a fork with nothing dated on its parent line and a dated row of its own is dated the day before it, and counted", async () => {
		const { lorebooksUpdateHandler } = await import("$lib/server/sockets/lorebooks")
		const b = await book(testDb, { timelineEnabled: false })
		const fork = await b.branch()
		await b.entry({ year: 40, month: 2, day: 1 }, fork.id)
		const left = await b.branch()
		const res = await lorebooksUpdateHandler.handler(
			{ user: { id: b.user.id } } as any,
			{ lorebook: { id: b.lorebook.id }, timelineEnabled: true } as any,
			(async () => {}) as any
		)
		expect(res.forksDated).toEqual({ dated: 1, left: 1 })
		const rows = await allBranches()
		expect(rows.find((r) => r.id === fork.id)).toMatchObject({ forkYear: 40, forkMonth: 2, forkDay: null })
		expect(rows.find((r) => r.id === left.id)!.forkYear).toBeNull()
	})
})

describe("what begins for a fork the pass dated (EXPECTED, the rules for dated forks)", () => {
	test("(a) a session clock past the new date is pulled back to it; a Memory later than it is flagged", async () => {
		const { dateDatelessForksAtBoot } = await import("./forkDatesPass")
		const { clockPastDeleted } = await import("$lib/shared/lorebooks/lineReading")
		const { bookLinesReply } = await import("$lib/server/sockets/lorebookStoryTime")
		const { insertCard, insertCastMember } = await import("$lib/server/characters/versions")
		const { castMemoryColumns } = await import("$lib/shared/lorebooks/castMemory")
		const f = await book(testDb, { clock: { year: 50, month: 3, day: 4 } })
		const fork = await f.branch()
		const { card } = await insertCard(db(), { userId: f.user.id, name: "Verity", description: "d" })
		const { member, base } = await insertCastMember(db(), {
			lorebookId: f.lorebook.id,
			binding: "{{char:Verity}}",
			characterId: card.id,
			name: "Verity"
		})
		const { id: _id, ...columns } = base!
		await testDb.insert(schema.characterVersions).values({
			...columns,
			castMemberId: member.id,
			lorebookId: f.lorebook.id,
			writeOrder: Number(columns.writeOrder) + 1000,
			year: 1,
			...castMemoryColumns({
				remembersAsOf: { branchId: fork.id, date: { year: 80, month: null, day: null } },
				nothingBefore: null
			})
		} as any)
		const lineOf = async () => (await bookLinesReply(f.lorebook.id)).lines.find((l) => l.id === fork.id)!
		const row = async () =>
			(await testDb.select().from(schema.lorebookBranches).where(eq(schema.lorebookBranches.id, fork.id)))[0]
		const clock = { year: 80, month: 1, day: 1, hour: 9, minute: 30 }

		const before = await row()
		expect(clockPastDeleted(clock, before)).toBe(clock)
		expect((await lineOf()).memoryLaterThanFork).toBe(false)

		await dateDatelessForksAtBoot(db())

		const after = await row()
		expect(clockPastDeleted(clock, after)).toEqual({ year: 50, month: 3, day: 4, hour: null, minute: null })
		expect((await lineOf()).memoryLaterThanFork).toBe(true)
	})

	test("(b) an entry of the fork that began after the new date cannot move down to its parent", async () => {
		const { dateDatelessForksAtBoot } = await import("./forkDatesPass")
		const { forkThatCuts, moveDownProblems } = await import("$lib/shared/lorebooks/moveDownTheTree")
		const f = await book(testDb, { clock: { year: 50 } })
		const fork = await f.branch()
		const rows = [
			{ id: 1, name: "Began 70", isHistory: false, branchId: fork.id, anchorEntryId: null, date: { year: 70, month: null, day: null } },
			{ id: 2, name: "Began 30", isHistory: false, branchId: fork.id, anchorEntryId: null, date: { year: 30, month: null, day: null } }
		]
		const branches = async () =>
			(await testDb.select().from(schema.lorebookBranches).where(eq(schema.lorebookBranches.lorebookId, f.lorebook.id)))
		const problems = async (ids: number[]) =>
			moveDownProblems({ ids, rows, target: null, branches: await branches() }).map((p) => p.kind)

		expect(forkThatCuts(fork.id, null, await branches())).toBeNull()
		expect(await problems([1])).toEqual([])

		await dateDatelessForksAtBoot(db())

		expect(forkThatCuts(fork.id, null, await branches())).toEqual({
			line: fork.id,
			leftFrom: null,
			at: { year: 50, month: null, day: null }
		})
		expect(await problems([1])).toEqual(["cut"])
		expect(await problems([2])).toEqual([])
	})
})
