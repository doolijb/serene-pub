/**
 * Where a new fork starts (`forkDateFor`), the date a branch session's first
 * write forks at (`sessionForkDateFor`) and the chip's date per line
 * (`forkAtNowOf`): one rule, never today's date.
 */

import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import { HISTORY_TYPE_ID, WORLD_LORE_TYPE_ID } from "$lib/shared/entries/types"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return testDbModule(await createTestDb())
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-fork-date-for-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const db = () => testDb as unknown as Db
let n = 0

async function fixture(opts: { clock?: { year: number; month?: number; day?: number }; timelineEnabled?: boolean } = {}) {
	const suffix = `${++n}`
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const user = await createTestUser(testDb, `fork-date-for-${suffix}`)
	const [lorebook] = await testDb
		.insert(schema.lorebooks)
		.values({
			userId: user.id,
			name: `World ${suffix}`,
			storyClockYear: opts.clock?.year ?? null,
			storyClockMonth: opts.clock?.month ?? null,
			storyClockDay: opts.clock?.day ?? null,
			...(opts.timelineEnabled === undefined ? {} : { timelineEnabled: opts.timelineEnabled })
		})
		.returning()
	const entry = async (typeId: string, fields: Record<string, unknown>, branchId: number | null = null) =>
		(
			await testDb
				.insert(schema.lorebookEntries)
				.values({
					lorebookId: lorebook.id,
					typeId,
					typeVersion: 1,
					position: ++n,
					title: null,
					content: "…",
					fields,
					branchId
				})
				.returning()
		)[0]
	const member = async () =>
		(
			await testDb
				.insert(schema.lorebookBindings)
				.values({ lorebookId: lorebook.id, binding: `{{char:${++n}}}`, name: `Member ${n}` } as any)
				.returning()
		)[0]
	const branch = async (extra: Record<string, unknown> = {}) =>
		(
			await testDb
				.insert(schema.lorebookBranches)
				.values({ lorebookId: lorebook.id, name: `Branch ${++n}`, ...extra } as any)
				.returning()
		)[0]
	const fork = async (args: Record<string, unknown> = {}) => {
		const { forkDateFor } = await import("$lib/server/state/storyTime")
		return forkDateFor(db(), { lorebookId: lorebook.id, branchId: null, ...args } as any)
	}
	const session = async (extra: Record<string, unknown> = {}) =>
		(
			await testDb
				.insert(schema.sessions)
				.values({
					userId: user.id,
					isGroup: false,
					name: `Run ${++n}`,
					lorebookId: lorebook.id,
					...extra
				} as any)
				.returning()
		)[0]
	return { user, lorebook, entry, member, branch, fork, session }
}

const day = (year: number, month: number | null = null, day: number | null = null) => ({ year, month, day })

describe("forkDateFor", () => {
	test("a book that keeps no timeline is undated, whatever is dated", async () => {
		const f = await fixture({ timelineEnabled: false, clock: { year: 5 } })
		await f.entry(HISTORY_TYPE_ID, { year: 4 })
		expect(await f.fork()).toEqual({ cause: "undated" })
		expect(await f.fork({ moment: day(9) })).toEqual({ cause: "undated" })
	})

	test("a moment with a year wins, as a day", async () => {
		const f = await fixture({ clock: { year: 5 } })
		expect(await f.fork({ moment: { year: 9, month: 2, day: 3, hour: 14, minute: 5 } })).toEqual({
			cause: "moment",
			date: day(9, 2, 3)
		})
	})

	test("present only: the line's clock", async () => {
		const f = await fixture({ clock: { year: 12, month: 4, day: 2 } })
		expect(await f.fork()).toEqual({ cause: "present", date: day(12, 4, 2) })
	})

	test("latest only: an entry amendment (a held one is not a point)", async () => {
		const f = await fixture()
		const e = await f.entry(WORLD_LORE_TYPE_ID, {})
		const amend = (year: number, extra: Record<string, unknown> = {}) =>
			testDb
				.insert(schema.entryAmendments)
				.values({ lorebookId: f.lorebook.id, entryId: e.id, year, fields: { content: "x" }, ...extra } as any)
		await amend(4)
		await amend(9, { month: 6, day: 2 })
		await amend(30, { base: { content: { v: "…" } } })
		expect(await f.fork()).toEqual({ cause: "latest", date: day(9, 6, 2) })
	})

	test("latest only: a cast member's dated version", async () => {
		const f = await fixture()
		const m = await f.member()
		for (const year of [3, 8])
			await testDb.insert(schema.characterVersions).values({
				castMemberId: m.id,
				lorebookId: f.lorebook.id,
				nodeState: "active",
				nodeVisibility: "normal",
				writeOrder: 1,
				year
			} as any)
		expect(await f.fork()).toEqual({ cause: "latest", date: day(8) })
	})

	test("a history entry dated after a stored line clock is the latest", async () => {
		const f = await fixture({ clock: { year: 5 } })
		await f.entry(HISTORY_TYPE_ID, { year: 9, month: 1 })
		expect(await f.fork()).toEqual({ cause: "latest", date: day(9, 1) })
	})

	test("both: the later wins, and equal is the present", async () => {
		const early = await fixture({ clock: { year: 5 } })
		await early.entry(WORLD_LORE_TYPE_ID, { year: 3 })
		expect(await early.fork()).toEqual({ cause: "present", date: day(5) })

		const late = await fixture({ clock: { year: 5 } })
		await late.entry(WORLD_LORE_TYPE_ID, { year: 8, month: 2 })
		expect(await late.fork()).toEqual({ cause: "latest", date: day(8, 2) })

		const equal = await fixture({ clock: { year: 5 } })
		await equal.entry(WORLD_LORE_TYPE_ID, { year: 5 })
		expect(await equal.fork()).toEqual({ cause: "present", date: day(5) })
	})

	test("nothing dated asks, and never answers today's date", async () => {
		const f = await fixture()
		await f.entry(WORLD_LORE_TYPE_ID, {})
		expect(await f.fork()).toEqual({ cause: "asks" })
	})

	test("a branch reads through its parent up to its cut", async () => {
		const f = await fixture()
		const parent = await f.branch({ forkYear: 5 })
		const child = await f.branch({ forkedFromBranchId: parent.id, forkYear: 7 })
		await f.entry(WORLD_LORE_TYPE_ID, { year: 3 })
		await f.entry(WORLD_LORE_TYPE_ID, { year: 6 })
		await f.entry(WORLD_LORE_TYPE_ID, { year: 40 })
		await f.entry(WORLD_LORE_TYPE_ID, { year: 6, month: 6 }, parent.id)
		await f.entry(WORLD_LORE_TYPE_ID, { year: 99 }, parent.id)
		expect(await f.fork({ branchId: parent.id })).toEqual({ cause: "latest", date: day(99) })
		expect(await f.fork({ branchId: child.id })).toEqual({ cause: "latest", date: day(6, 6) })
		expect(await f.fork()).toEqual({ cause: "latest", date: day(40) })
	})
})

describe("sessionForkDateFor", () => {
	test("the session's own clock is the moment", async () => {
		const { sessionForkDateFor } = await import("$lib/server/state/storyTime")
		const f = await fixture({ clock: { year: 5 } })
		const s = await f.session({ storyClockYear: 7, storyClockMonth: 2, storyClockDay: 3 })
		expect(await sessionForkDateFor(db(), s.id)).toEqual({ cause: "moment", date: day(7, 2, 3) })
	})

	test("else the line's stored clock", async () => {
		const { sessionForkDateFor } = await import("$lib/server/state/storyTime")
		const f = await fixture({ clock: { year: 5, month: 1, day: 1 } })
		const s = await f.session()
		expect(await sessionForkDateFor(db(), s.id)).toEqual({ cause: "moment", date: day(5, 1, 1) })
	})

	test("with neither: the later of the present and the latest row, else asks", async () => {
		const { sessionForkDateFor } = await import("$lib/server/state/storyTime")
		const f = await fixture()
		const s = await f.session()
		expect(await sessionForkDateFor(db(), s.id)).toEqual({ cause: "asks" })
		await f.entry(WORLD_LORE_TYPE_ID, { year: 8 })
		expect(await sessionForkDateFor(db(), s.id)).toEqual({ cause: "latest", date: day(8) })
	})

	test("no such session, and a book with no timeline, are undated", async () => {
		const { sessionForkDateFor } = await import("$lib/server/state/storyTime")
		expect(await sessionForkDateFor(db(), 987654321)).toEqual({ cause: "undated" })
		const f = await fixture({ timelineEnabled: false })
		const s = await f.session({ storyClockYear: 7 })
		expect(await sessionForkDateFor(db(), s.id)).toEqual({ cause: "undated" })
	})
})

describe("forkAtNowOf", () => {
	test("equals forkDateFor on every line, hour and minute null", async () => {
		const { forkAtNowOf, forkDateFor, storyNowOf, clockOfNow } = await import("$lib/server/state/storyTime")
		const f = await fixture({ clock: { year: 5 } })
		const a = await f.branch({ forkYear: 4 })
		const b = await f.branch({ forkedFromBranchId: a.id, forkYear: 9 })
		const c = await f.branch()
		await f.entry(HISTORY_TYPE_ID, { year: 9, month: 1 })
		await f.entry(WORLD_LORE_TYPE_ID, { year: 2 })
		await f.entry(WORLD_LORE_TYPE_ID, { year: 30 }, c.id)
		const presentOn = async (branchId: number | null) => {
			const now = await storyNowOf(db(), f.lorebook.id, branchId)
			return now ? clockOfNow(now) : null
		}
		const presents = {
			main: await presentOn(null),
			branches: await Promise.all(
				[a, b, c].map(async (x) => ({ branchId: x.id, present: await presentOn(x.id) }))
			)
		}
		const reply = await forkAtNowOf(db(), f.lorebook.id, presents)
		const asClock = async (branchId: number | null) => {
			const r = await forkDateFor(db(), { lorebookId: f.lorebook.id, branchId })
			return "date" in r ? { ...r.date, hour: null, minute: null } : null
		}
		expect(reply.main).toEqual(await asClock(null))
		expect(reply.main).not.toBeNull()
		for (const x of [a, b, c])
			expect(reply.branches.find((r) => r.branchId === x.id)!.date).toEqual(await asClock(x.id))
	})

	test("a book that keeps no timeline, or has nothing dated, answers null", async () => {
		const { forkAtNowOf } = await import("$lib/server/state/storyTime")
		const off = await fixture({ timelineEnabled: false, clock: { year: 5 } })
		const offBranch = await off.branch()
		expect(
			await forkAtNowOf(db(), off.lorebook.id, {
				main: null,
				branches: [{ branchId: offBranch.id, present: null }]
			})
		).toEqual({ main: null, branches: [{ branchId: offBranch.id, date: null }] })
		const empty = await fixture()
		expect(await forkAtNowOf(db(), empty.lorebook.id, { main: null, branches: [] })).toEqual({
			main: null,
			branches: []
		})
	})
})
