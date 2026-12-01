/**
 * `sessions:playedDates`: the order a session played its story dates in —
 * story channels only, live lines only, place in play, one entry per run of
 * a day; a guest reads, a stranger is refused, a book without a timeline answers empty.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

let testDb: TestDb

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})

const LANES_SHAPE = {
	channels: [
		{ slug: "parley", lanes: "personal", lore: "story" },
		{ slug: "sanctum", audience: "owner", lore: "story" }
	]
}
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (orig) => {
	const real = (await orig()) as Record<string, any>
	return {
		...real,
		getSessionGenre: async (dbh: unknown, genreId: string) =>
			genreId === "test:genre/pd-lanes"
				? { genreId, name: "Lanes", shape: LANES_SHAPE }
				: real.getSessionGenre(dbh, genreId)
	}
})

beforeAll(async () => {
	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb
}, 60_000)

afterAll(() => {})

const fakeSocket = (userId: number) => ({ user: { id: userId }, io: { to: () => ({ emit: () => {} }) } }) as any
const noopEmit = () => {}

let seq = 0
async function scenario(opts: { timelineEnabled?: boolean; genreId?: string } = {}) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const n = ++seq
	const owner = await createTestUser(testDb, `pd-owner-${n}-${Date.now()}`)
	const guest = await createTestUser(testDb, `pd-guest-${n}-${Date.now()}`)
	const stranger = await createTestUser(testDb, `pd-stranger-${n}-${Date.now()}`)
	const [book] = await testDb
		.insert(schema.lorebooks)
		.values({ userId: owner.id, name: `Book ${n}`, timelineEnabled: opts.timelineEnabled ?? true })
		.returning()
	const [session] = await testDb
		.insert(schema.sessions)
		.values({
			userId: owner.id,
			isGroup: true,
			lorebookId: book!.id,
			...(opts.genreId ? { genreId: opts.genreId } : {})
		} as any)
		.returning()
	await testDb.insert(schema.sessionGuests).values({ sessionId: session!.id, userId: guest.id, isPlayer: true })
	const line = async (
		day: number | null,
		extra: Partial<typeof schema.sessionMessages.$inferInsert> = {}
	) => {
		const [row] = await testDb
			.insert(schema.sessionMessages)
			.values({
				sessionId: session!.id,
				userId: owner.id,
				role: "user",
				content: "line",
				channel: "main",
				...(day == null ? {} : { storyClockYear: 5, storyClockMonth: 1, storyClockDay: day }),
				...extra
			})
			.returning()
		return row!
	}
	return { owner, guest, stranger, book: book!, session: session!, line }
}

const read = async (userId: number, sessionId: number) => {
	const { sessionsPlayedDatesHandler: h } = await import("./sessions")
	return h.handler(fakeSocket(userId), { sessionId }, noopEmit)
}

describe("sessions:playedDates", () => {
	test("owner reads: played order, runs collapse, a return is new, undated counted; a guest reads the same", async () => {
		const s = await scenario()
		const a = await s.line(1)
		await s.line(1)
		await s.line(null)
		const c = await s.line(2)
		const d = await s.line(1)
		const res = await read(s.owner.id, s.session.id)
		expect(res.error).toBeUndefined()
		expect(res.sessionId).toBe(s.session.id)
		expect(res.total).toBe(3)
		expect(res.undated).toBe(1)
		expect(res.dates).toEqual([
			{ n: 1, date: { year: 5, month: 1, day: 1 }, count: 2, firstMessageId: a.id },
			{ n: 2, date: { year: 5, month: 1, day: 2 }, count: 1, firstMessageId: c.id },
			{ n: 3, date: { year: 5, month: 1, day: 1 }, count: 1, firstMessageId: d.id }
		])
		expect(await read(s.guest.id, s.session.id)).toEqual(res)
	}, 60_000)

	test("a stranger is refused in words, with the session id", async () => {
		const s = await scenario()
		await s.line(1)
		const res = await read(s.stranger.id, s.session.id)
		expect(res).toEqual({
			sessionId: s.session.id,
			dates: [],
			total: 0,
			undated: 0,
			error: "This session is not yours to read."
		})
	}, 60_000)

	test("a non-story channel and a rewound line do not count", async () => {
		const s = await scenario()
		await s.line(1)
		await s.line(2, { channel: "dice" })
		await s.line(3, { rewindOrdinal: 1 })
		const lane = await s.line(4, { channel: "main:2" })
		const res = await read(s.owner.id, s.session.id)
		expect(res.dates.map((d) => d.date.day)).toEqual([1, 4])
		expect(res.dates[1]!.firstMessageId).toBe(lane.id)
	}, 60_000)

	test("a branched copy sorts by its place in play", async () => {
		const s = await scenario()
		const first = await s.line(1)
		const second = await s.line(3)
		await s.line(2, { metadata: { copyOf: first.id } as never })
		const res = await read(s.owner.id, s.session.id)
		// The copy (largest id) sits at the first line's place, after it by id.
		expect(res.dates.map((d) => d.date.day)).toEqual([1, 2, 3])
		expect(res.dates[2]!.firstMessageId).toBe(second.id)
	}, 60_000)

	test("a scene's name lands on its played date", async () => {
		const s = await scenario()
		await s.line(1)
		const b = await s.line(2)
		const c = await s.line(2)
		await s.line(3)
		await testDb.insert(schema.scenes).values({
			lorebookId: s.book.id,
			sessionId: s.session.id,
			name: "Dinner",
			channel: "main",
			openedAtMessageId: b.id,
			closedAtMessageId: c.id
		})
		const res = await read(s.owner.id, s.session.id)
		expect(res.dates.map((d) => d.sceneName)).toEqual([undefined, "Dinner", undefined])
	}, 60_000)

	describe("a scene's name comes only from the message's own lane the asker may read", () => {
		const scene = (
			s: Awaited<ReturnType<typeof scenario>>,
			name: string,
			channel: string,
			opened: number,
			closed: number | null
		) =>
			testDb.insert(schema.scenes).values({
				lorebookId: s.book.id,
				sessionId: s.session.id,
				name,
				channel,
				openedAtMessageId: opened,
				closedAtMessageId: closed
			})

		test("another member's personal lane gives the asker no dates, no counts and no scene name", async () => {
			const { laneFor } = await import("$lib/server/channels/lanes")
			const s = await scenario({ genreId: "test:genre/pd-lanes" })
			const ownerLane = (await laneFor(testDb as any, s.session.id, "parley", s.owner.id)).channel
			const guestLane = (await laneFor(testDb as any, s.session.id, "parley", s.guest.id)).channel
			const theirs = await s.line(1, { channel: ownerLane })
			const mine = await s.line(2, { channel: guestLane })
			await scene(s, "Owner's secret", ownerLane, theirs.id, theirs.id)
			await scene(s, "Guest's own", guestLane, mine.id, mine.id)
			const asGuest = await read(s.guest.id, s.session.id)
			expect(asGuest.total).toBe(1)
			expect(asGuest.dates).toEqual([
				{ n: 1, date: { year: 5, month: 1, day: 2 }, count: 1, firstMessageId: mine.id, sceneName: "Guest's own" }
			])
			const asOwner = await read(s.owner.id, s.session.id)
			expect(asOwner.dates.map((d) => d.sceneName)).toEqual(["Owner's secret", "Guest's own"])
		}, 60_000)

		test("a main message never takes a lane's scene name", async () => {
			const s = await scenario({ genreId: "test:genre/pd-lanes" })
			const a = await s.line(1)
			await s.line(2)
			const c = await s.line(3)
			const onLane = await s.line(4, { channel: "main:2" })
			await scene(s, "Lane scene", "main:2", a.id, onLane.id)
			const res = await read(s.guest.id, s.session.id)
			expect(res.dates.map((d) => d.sceneName)).toEqual([undefined, undefined, undefined, "Lane scene"])
			expect(c.id).toBeGreaterThan(a.id)
		}, 60_000)

		test("an owner-only channel's scene name never reaches a member", async () => {
			const s = await scenario({ genreId: "test:genre/pd-lanes" })
			const a = await s.line(1, { channel: "sanctum" })
			const b = await s.line(2)
			await scene(s, "Sanctum scene", "sanctum", a.id, b.id)
			const asGuest = await read(s.guest.id, s.session.id)
			expect(asGuest.dates.map((d) => d.date.day)).toEqual([2])
			expect(asGuest.dates.map((d) => d.sceneName)).toEqual([undefined])
			const asOwner = await read(s.owner.id, s.session.id)
			expect(asOwner.dates.map((d) => d.sceneName)).toEqual(["Sanctum scene", undefined])
		}, 60_000)
	})

	test("a book with its Timeline off answers empty, with no error", async () => {
		const s = await scenario({ timelineEnabled: false })
		await s.line(1)
		const res = await read(s.owner.id, s.session.id)
		expect(res).toEqual({ sessionId: s.session.id, dates: [], total: 0, undated: 0 })
	}, 60_000)
})
