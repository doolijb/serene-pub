/**
 * What a member who cannot read a channel or lane is told of it — the run
 * status frames, the first page's runs, the dossier's composer states, the
 * verbs by message id — and, reported only, the files of a row there.
 *
 * The genre is a stand-in (as `audience.int.test.ts`): `sanctum` is the
 * owner's alone, `parley` is a personal-lane channel, `phone` is for guest A.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

let SHAPE: unknown = { channels: [] }

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (orig) => {
	const real = (await orig()) as Record<string, unknown>
	return {
		...real,
		getSessionGenre: async (_db: unknown, genreId: string) =>
			genreId === "test:genre/visibility" ? { genreId, name: "Visibility", shape: SHAPE } : null,
		sessionGenreAvailable: async () => ({ available: true })
	}
})

/**
 * Every `sessions:runStatus` and `sessions:recordedEvent` push the real
 * emitters broadcast, with the people the real lane narrowing
 * (`laneScopedRecipients`) sends it to.
 */
const sent = vi.hoisted(() => [] as Array<{ userId: number; data: any; event: string }>)
vi.mock("$lib/server/sockets/utils/broadcastHelpers", async (orig) => {
	const real = (await orig()) as Record<string, unknown>
	return {
		...real,
		broadcastToSessionUsers: async (_io: unknown, sessionId: number, event: string, data: any) => {
			if (event !== "sessions:runStatus" && event !== "sessions:recordedEvent") return
			const { db: handle } = await import("$lib/server/db")
			const { eq } = await import("drizzle-orm")
			const [owner] = await (handle as any)
				.select({ userId: schema.sessions.userId })
				.from(schema.sessions)
				.where(eq(schema.sessions.id, sessionId))
			const guests = await (handle as any)
				.select({ userId: schema.sessionGuests.userId })
				.from(schema.sessionGuests)
				.where(eq(schema.sessionGuests.sessionId, sessionId))
			const { laneScopedRecipients } = await import("$lib/server/channels/lanePush")
			const to = await laneScopedRecipients(handle as any, sessionId, event, data, [
				owner.userId,
				...guests.map((g: { userId: number }) => g.userId)
			])
			for (const r of to) sent.push({ ...r, event })
		}
	}
})

let db: TestDb
let dataDir: string

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-visibility-int-test-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
}, 120_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

async function makeUser(name: string) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	return createTestUser(db, `${name}-${Math.random().toString(36).slice(2, 7)}`)
}

/** Owner, guests A (phone, parley:2) and B (parley:3), one session. */
async function table() {
	const owner = await makeUser("owner")
	const a = await makeUser("a")
	const b = await makeUser("b")
	SHAPE = {
		channels: [
			{ slug: "phone", audience: { participants: [`user:${a.id}`] } },
			{ slug: "sanctum", audience: "owner" },
			{ slug: "parley", lanes: "personal" }
		]
	}
	const { forgetLaneShapes } = await import("./lanes")
	forgetLaneShapes()
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId: owner.id, isGroup: true, genreId: "test:genre/visibility" } as any)
		.returning()
	await db.insert(schema.sessionGuests).values([
		{ sessionId: session!.id, userId: a.id },
		{ sessionId: session!.id, userId: b.id }
	])
	await db.insert(schema.channelLanes).values([
		{ sessionId: session!.id, slug: "parley", lane: 2, userId: a.id },
		{ sessionId: session!.id, slug: "parley", lane: 3, userId: b.id }
	] as any)
	return { owner, a, b, session: session! }
}

async function line(sessionId: number, channel: string, content: string, extra: Record<string, unknown> = {}) {
	const [row] = await db
		.insert(schema.sessionMessages)
		.values({ sessionId, role: "assistant", channel, content, ...extra } as any)
		.returning()
	return row!
}

/** Who is sent the frame itself (the very same object). */
const heard = async (sessionId: number, frame: unknown, ids: number[]) => {
	const { laneScopedRecipients } = await import("./lanePush")
	return (await laneScopedRecipients(db as any, sessionId, "sessions:runStatus", frame, ids))
		.filter((r) => r.data === frame)
		.map((r) => r.userId)
		.sort()
}

/** What the people who are not sent the frame itself are sent instead, by user. */
const toldNeutral = async (sessionId: number, frame: unknown, ids: number[]) => {
	const { laneScopedRecipients } = await import("./lanePush")
	const out = await laneScopedRecipients(db as any, sessionId, "sessions:runStatus", frame, ids)
	return new Map(out.filter((r) => r.data !== frame).map((r) => [r.userId, r.data as any]))
}

/** The only keys a neutral frame carries: a run's, or its end's. */
const NEUTRAL_KEYS = ["sessionId", "runId", "kind", "status", "name", "since", "mayStop"].sort()
const NEUTRAL_END_KEYS = ["sessionId", "runId", "kind", "status", "mayStop"].sort()

/** Every frame this person was sent is exactly the neutral shape, and the end frame is last. */
const expectNeutralFrames = (frames: any[], hiddenSlug: string) => {
	expect(frames.length).toBeGreaterThan(0)
	for (const f of frames) {
		expect(Object.keys(f).sort()).toEqual(f.status === null ? NEUTRAL_END_KEYS : NEUTRAL_KEYS)
		expect(f.kind).toBe("action")
		expect(f.mayStop).toBe(false)
		if (f.status !== null) {
			expect(f.status).toEqual({ i18n: { en: HIDDEN } })
			expect(f.name).toBe(HIDDEN)
		}
	}
	expect(frames.at(-1).status).toBeNull()
	const text = JSON.stringify(frames)
	expect(text).not.toContain("CANARY")
	expect(text).not.toContain(hiddenSlug)
}

const HIDDEN = "Something is happening elsewhere."

const statusFrame = (sessionId: number, extra: Record<string, unknown>) => ({
	sessionId,
	runId: "run-1",
	status: { i18n: { en: "Castellan is typing" } },
	kind: "reply",
	since: 1,
	...extra
})

describe("run status frames", () => {
	it("a reply on an owner-only channel reaches the owner whole; a guest gets the neutral frame", async () => {
		const { owner, a, b, session } = await table()
		const frame = statusFrame(session.id, { reply: { channel: "sanctum" }, since: 7, name: "CANARY-castellan", mayStop: true })
		expect(await heard(session.id, frame, [owner.id, a.id, b.id])).toEqual([owner.id])
		const told = await toldNeutral(session.id, frame, [owner.id, a.id, b.id])
		expect([...told.keys()].sort()).toEqual([a.id, b.id].sort())
		const one = told.get(a.id)
		expect(one).toEqual({
			sessionId: session.id,
			runId: "run-1",
			kind: "action",
			status: { i18n: { en: HIDDEN } },
			name: HIDDEN,
			since: 7,
			mayStop: false
		})
		// One object per frame, not per recipient.
		expect(told.get(b.id)).toBe(one)
	})

	it("a reply on another member's personal lane reaches that lane's person and the owner, the third gets the neutral frame", async () => {
		const { owner, a, b, session } = await table()
		const frame = statusFrame(session.id, { reply: { channel: "parley:2" } })
		expect(await heard(session.id, frame, [owner.id, a.id, b.id])).toEqual([owner.id, a.id].sort())
		expect([...(await toldNeutral(session.id, frame, [owner.id, a.id, b.id])).keys()]).toEqual([b.id])
	})

	it("a frame that only reads a line on a hidden channel (readsMessageId) is neutral for a guest, whatever its kind", async () => {
		const { owner, a, b, session } = await table()
		const row = await line(session.id, "sanctum", "secret")
		const frame = statusFrame(session.id, { kind: "routine", routine: { name: "CANARY-recap" }, readsMessageId: row.id })
		expect(await heard(session.id, frame, [owner.id, a.id, b.id])).toEqual([owner.id])
		const told = await toldNeutral(session.id, frame, [owner.id, a.id, b.id])
		expect(told.get(a.id)).toEqual({
			sessionId: session.id,
			runId: "run-1",
			kind: "action",
			status: { i18n: { en: HIDDEN } },
			name: HIDDEN,
			since: 1,
			mayStop: false
		})
	})

	it("an end frame is neutral as an end frame; a routine's mid-run clear is sent the hidden guest nothing", async () => {
		const { owner, a, session } = await table()
		const end = statusFrame(session.id, { status: null, reply: { channel: "sanctum" } })
		expect((await toldNeutral(session.id, end, [owner.id, a.id])).get(a.id)).toEqual({
			sessionId: session.id,
			runId: "run-1",
			kind: "action",
			status: null,
			mayStop: false
		})
		const clear = statusFrame(session.id, { status: null, kind: "routine", reply: { channel: "sanctum" } })
		const { laneScopedRecipients } = await import("./lanePush")
		const out = await laneScopedRecipients(db as any, session.id, "sessions:runStatus", clear, [owner.id, a.id])
		expect(out.map((r) => r.userId)).toEqual([owner.id])
		const routineEnd = statusFrame(session.id, { status: null, kind: "routine", routine: { name: "Recap" }, reply: { channel: "sanctum" } })
		expect((await toldNeutral(session.id, routineEnd, [owner.id, a.id])).get(a.id)).toMatchObject({ status: null, kind: "action" })
	})

	it("a frame for a readable channel is sent whole to everyone, the very same object", async () => {
		const { laneScopedRecipients } = await import("./lanePush")
		const { owner, a, b, session } = await table()
		for (const frame of [
			statusFrame(session.id, { reply: { channel: "main" } }),
			statusFrame(session.id, {}),
			statusFrame(session.id, { reply: { channel: "phone" } })
		]) {
			const out = await laneScopedRecipients(db as any, session.id, "sessions:runStatus", frame, [owner.id, a.id])
			expect(out.map((r) => r.userId)).toEqual([owner.id, a.id])
			for (const r of out) expect(r.data).toBe(frame)
		}
		const phone = statusFrame(session.id, { reply: { channel: "phone" } })
		expect(await heard(session.id, phone, [owner.id, a.id, b.id])).toEqual([owner.id, a.id].sort())
	})

	it("the first page lists a run filling a row on a channel the asker cannot read as the neutral frame", async () => {
		const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
		const { runsInProgressFor } = await import("$lib/server/pipelines/runtime/runsInProgress")
		const { owner, b, session } = await table()
		const row = await line(session.id, "sanctum", "")
		const runId = `vis-first-page-${session.id}`
		runRegistry.start({ runId, userId: owner.id, sessionId: session.id, kind: "reply", liveRow: row.id })
		runRegistry.setStatus(runId, { i18n: { en: "Castellan is typing" } })
		try {
			const ownerSees = await runsInProgressFor(db as any, session.id, owner.id)
			const bSees = await runsInProgressFor(db as any, session.id, b.id)
			expect(ownerSees.map((f) => f.runId)).toContain(runId)
			expect(ownerSees.find((f) => f.runId === runId)!.status).toEqual({ i18n: { en: "Castellan is typing" } })
			const neutral = bSees.find((f) => f.runId === runId)!
			expect(Object.keys(neutral).sort()).toEqual(NEUTRAL_KEYS)
			expect(neutral).toMatchObject({ kind: "action", name: HIDDEN, status: { i18n: { en: HIDDEN } }, mayStop: false })
			expect(JSON.stringify(bSees)).not.toContain("Castellan")
		} finally {
			runRegistry.finish(runId)
		}
	})
})

/**
 * One run, driven by the real emitters from registration to its end: the
 * status relay (`createStatusRelay`: status, line-bound and end frames), the
 * review gate's own calls (`setParked`, `announceRun`) and the first page
 * (`runsInProgressFor`).
 */
async function driveRun(
	session: { id: number },
	owner: { id: number },
	people: { id: number }[],
	how: { channel: string; lineBound?: boolean; kind?: "routine" }
) {
	const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
	const { createStatusRelay } = await import("$lib/server/pipelines/runtime/runStatus")
	const { announceRun, runsInProgressFor } = await import("$lib/server/pipelines/runtime/runsInProgress")
	const runId = `vis-drive-${Math.random().toString(36).slice(2, 9)}`
	/** The first page, as each person is told it (the frames, not just their ids). */
	const listed = async () => {
		const out: Record<number, any[]> = {}
		for (const p of people) out[p.id] = await runsInProgressFor(db as any, session.id, p.id)
		return out
	}
	sent.length = 0
	const lineBound = how.lineBound === true
	const kind = lineBound ? "maintenance" : (how.kind ?? "reply")
	// As `runReply` and `fireAction` register.
	runRegistry.start({
		runId,
		userId: owner.id,
		sessionId: session.id,
		kind,
		aboutChannel: how.channel,
		...(lineBound ? { lineBound: true as const } : {})
	})
	const pages = { registered: await listed(), parked: {} as Record<number, any[]>, later: {} as Record<number, any[]> }
	let parkedFrames: Array<{ userId: number; data: any }> = []
	const relay = createStatusRelay({
		db: db as any,
		io: {} as any,
		sessionId: session.id,
		runId,
		kind,
		live: { status: async () => {} } as any,
		...(lineBound ? { lineBound: true } : how.kind ? {} : { reply: { channel: how.channel } })
	})
	relay.set("writing", { i18n: { en: "CANARY-castellan is typing" } })
	if (!how.kind) {
		// A review gate parks and unparks.
		runRegistry.setParked(runId, true)
		await announceRun(runId)
		pages.parked = await listed()
		parkedFrames = sent.filter((s) => s.event === "sessions:runStatus").map((s) => ({ ...s }))
		runRegistry.setParked(runId, false)
		await announceRun(runId)
	}
	pages.later = await listed()
	await relay.end()
	runRegistry.finish(runId)
	const frameOf = (userId: number) =>
		sent.filter((s) => s.userId === userId && s.event === "sessions:runStatus").map((s) => s.data)
	/** The frames each person was sent up to the moment the run parked. */
	const frameOfWhileParked = (userId: number) => parkedFrames.filter((s) => s.userId === userId).map((s) => s.data)
	return { runId, pages, frameOf, frameOfWhileParked }
}

describe("one run is heard whole by a person, or not at all (the real emitters)", () => {
	/** The seat of an administrator who is a guest here, and a user who is no member at all. */
	const adminGuestAndStranger = async (session: { id: number }) => {
		const adminGuest = await makeUser("adminguest")
		await db.update(schema.users).set({ isAdmin: true } as any).where(eq(schema.users.id, adminGuest.id))
		await db.insert(schema.sessionGuests).values({ sessionId: session.id, userId: adminGuest.id })
		return { adminGuest, stranger: await makeUser("stranger") }
	}

	it("a reply on the owner-only channel: the guest hears the neutral frame at every stage; the owner hears the real ones", async () => {
		const { owner, a, session } = await table()
		const { adminGuest, stranger } = await adminGuestAndStranger(session)
		const run = await driveRun(session, owner, [owner, a, adminGuest], { channel: "sanctum" })
		const mine = run.frameOf(owner.id)
		expect(mine.some((f) => f.status && !f.parked)).toBe(true)
		expect(mine.some((f) => f.parked === true)).toBe(true)
		expect(mine.at(-1).status).toBeNull()
		expect(mine.length).toBeGreaterThanOrEqual(4)
		expect(JSON.stringify(mine)).toContain("CANARY-castellan")
		// The guest hears a frame wherever the owner does, each exactly the neutral shape.
		const theirs = run.frameOf(a.id)
		expect(theirs.length).toBe(mine.length)
		expectNeutralFrames(theirs, "sanctum")
		// An administrator seated as a guest is told what a plain guest is told.
		expect(run.frameOf(adminGuest.id)).toEqual(theirs)
		// A stranger is no recipient and is sent nothing.
		expect(sent.filter((s) => s.userId === stranger.id)).toEqual([])
		// The first page lists it for the guest as the neutral entry, from the moment it registers.
		for (const page of [run.pages.registered, run.pages.later]) {
			expect(page[a.id]!.map((f) => f.runId)).toEqual([run.runId])
			expect(Object.keys(page[a.id]![0]!).sort()).toEqual(NEUTRAL_KEYS)
			expect(page[a.id]![0]).toMatchObject({ kind: "action", name: HIDDEN, mayStop: false })
			expect(page[adminGuest.id]).toEqual(page[a.id])
			expect(JSON.stringify(page[a.id])).not.toMatch(/CANARY|sanctum|Castellan/)
		}
		expect(run.pages.registered[owner.id]!.map((f) => f.runId)).toContain(run.runId)
	})

	it("a line-bound run on the owner-only channel: the guest is told the neutral frames, the owner the real ones", async () => {
		const { owner, a, session } = await table()
		const run = await driveRun(session, owner, [owner, a], { channel: "sanctum", lineBound: true })
		const mine = run.frameOf(owner.id)
		expect(mine.length).toBeGreaterThanOrEqual(3)
		for (const f of mine) expect(f.lineBound).toBe(true)
		expect(mine.at(-1).status).toBeNull()
		// A run that does not hold the door is nothing to a person who cannot read it.
		expect(run.frameOf(a.id)).toEqual([])
		for (const page of [run.pages.registered, run.pages.later]) expect(page[a.id]).toEqual([])
		expect(run.pages.registered[owner.id]!.length).toBe(0)
	})

	it("a hidden run that parks mid-run: the guest's entry is cleared at the park, and the first page lists nothing while it waits", async () => {
		const { owner, a, session } = await table()
		const run = await driveRun(session, owner, [owner, a], { channel: "sanctum" })
		const theirs = run.frameOfWhileParked(a.id)
		// While it waits, the guest is sent only end frames: whatever entry they held is cleared.
		expect(theirs.length).toBeGreaterThanOrEqual(1)
		expect(theirs.at(-1)).toEqual({ sessionId: session.id, runId: run.runId, kind: "action", status: null, mayStop: false })
		for (const f of theirs) expect(f.status).toBeNull()
		expect(run.pages.parked[a.id]).toEqual([])
		expect(run.pages.parked[owner.id]!.map((f) => f.runId)).toContain(run.runId)
		// Unparked, it holds the door again and is listed neutral.
		expect(run.pages.later[a.id]!.map((f) => f.runId)).toEqual([run.runId])
	})

	it("a frame of a parked or line-bound run is sent a hidden guest nothing (the park's end frame apart); a frame that holds the door is neutral", async () => {
		const { owner, a, session } = await table()
		const told = async (extra: Record<string, unknown>) =>
			(await toldNeutral(session.id, statusFrame(session.id, { reply: { channel: "sanctum" }, ...extra }), [owner.id, a.id])).get(a.id)
		expect(await told({ lineBound: true, kind: "maintenance" })).toBeUndefined()
		expect(await told({ kind: "routine", routine: { name: "Recap" }, parked: true })).toMatchObject({ status: null })
		expect(await told({ since: undefined })).toBeUndefined()
		expect(await told({})).toMatchObject({ kind: "action", name: HIDDEN })
		expect(await told({ kind: "routine", routine: { name: "Recap" } })).toMatchObject({ kind: "action", name: HIDDEN })
	})

	it("a hidden routine run: the guest is told the neutral status, and the relay's mid-run clear sends them nothing", async () => {
		const { owner, a, session } = await table()
		const run = await driveRun(session, owner, [owner, a], { channel: "sanctum", kind: "routine" })
		const mine = run.frameOf(owner.id)
		expect(mine.at(-1)).toMatchObject({ status: null, kind: "routine" })
		expect(mine.at(-1)).not.toHaveProperty("routine")
		const theirs = run.frameOf(a.id)
		expect(theirs.length).toBe(mine.length - 1)
		for (const f of theirs) expect(f.status).not.toBeNull()
		expect(JSON.stringify(theirs)).not.toMatch(/CANARY|sanctum/)
	})

	it("a reply on another member's personal lane is heard whole by that member and the owner; the third is told the neutral frames", async () => {
		const { owner, a, b, session } = await table()
		const run = await driveRun(session, owner, [owner, a, b], { channel: "parley:2" })
		expect(run.frameOf(a.id)).toEqual(run.frameOf(owner.id))
		expect(run.frameOf(a.id).length).toBeGreaterThanOrEqual(4)
		expect(JSON.stringify(run.frameOf(a.id))).toContain("CANARY-castellan")
		const theirs = run.frameOf(b.id)
		expect(theirs.length).toBe(run.frameOf(a.id).length)
		expectNeutralFrames(theirs, "parley")
		expect(Object.keys(run.pages.registered[b.id]![0]!).sort()).toEqual(NEUTRAL_KEYS)
		expect(run.pages.registered[a.id]!.map((f) => f.runId)).toContain(run.runId)
		expect(run.pages.later[a.id]![0]!.status).toEqual({ i18n: { en: "CANARY-castellan is typing" } })
	})

	it("a reply on main reaches the guest with the frames the owner gets", async () => {
		const { owner, a, session } = await table()
		const run = await driveRun(session, owner, [owner, a], { channel: "main" })
		expect(run.frameOf(a.id)).toEqual(run.frameOf(owner.id))
		expect(run.frameOf(a.id).length).toBeGreaterThanOrEqual(4)
		expect(run.pages.registered[a.id]!.map((f) => f.runId)).toContain(run.runId)
		expect(run.pages.later[a.id]![0]!.status).toEqual({ i18n: { en: "CANARY-castellan is typing" } })
	})

	it("a run with no channel is heard by all", async () => {
		const { owner, a, session } = await table()
		const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
		const { announceRun, noteRunIo } = await import("$lib/server/pipelines/runtime/runsInProgress")
		const runId = `vis-nochannel-${session.id}`
		sent.length = 0
		runRegistry.start({ runId, userId: owner.id, sessionId: session.id, kind: "action", name: "Tidy" })
		noteRunIo(runId, { io: {} as any, sessionId: session.id, db: db as any })
		await announceRun(runId)
		runRegistry.finish(runId)
		expect(sent.filter((s) => s.userId === a.id).length).toBe(1)
		expect(sent.filter((s) => s.userId === owner.id).length).toBe(1)
	})
})

describe("the busy refusal", () => {
	const hold = async (session: { id: number }, owner: { id: number }, channel: string) => {
		const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
		const runId = `vis-busy-${Math.random().toString(36).slice(2, 9)}`
		runRegistry.start({ runId, userId: owner.id, sessionId: session.id, kind: "reply", aboutChannel: channel })
		return () => runRegistry.finish(runId)
	}

	it("names nothing to a guest who cannot read the holding run's channel", async () => {
		const { quietRefusal } = await import("$lib/server/pipelines/runtime/runsInProgress")
		const { waitForRunSentence, REPLY_RUN_NAME } = await import("$lib/shared/sessions/runsInProgress")
		const { owner, a, session } = await table()
		const done = await hold(session, owner, "sanctum")
		try {
			expect(await quietRefusal(db as any, session.id, a.id)).toBe("The session is busy.")
			expect(await quietRefusal(db as any, session.id, owner.id)).toBe(waitForRunSentence(REPLY_RUN_NAME))
		} finally {
			done()
		}
	})

	it("reads today's sentence to everyone when the run is on main", async () => {
		const { quietRefusal } = await import("$lib/server/pipelines/runtime/runsInProgress")
		const { waitForRunSentence, REPLY_RUN_NAME } = await import("$lib/shared/sessions/runsInProgress")
		const { owner, a, session } = await table()
		const done = await hold(session, owner, "main")
		try {
			expect(await quietRefusal(db as any, session.id, a.id)).toBe(waitForRunSentence(REPLY_RUN_NAME))
			expect(await quietRefusal(db as any, session.id, owner.id)).toBe(waitForRunSentence(REPLY_RUN_NAME))
		} finally {
			done()
		}
	})

	it("a seat move asked for during a hidden-channel reply: the guest reads the quiet sentence, the owner the named one", async () => {
		const { seatMoveCheck } = await import("$lib/server/sessions/seats")
		const { waitForRunSentence, REPLY_RUN_NAME } = await import("$lib/shared/sessions/runsInProgress")
		const { owner, a, session } = await table()
		const card = async (name: string) =>
			(
				await db
					.insert(schema.characters)
					.values({ userId: owner.id, name, description: name, metadata: {} } as any)
					.returning()
			)[0]!
		const persona = await card("Seated")
		const [playerSeat] = await db
			.insert(schema.sessionPersonas)
			.values({ sessionId: session.id, personaId: persona.id } as any)
			.returning()
		const done = await hold(session, owner, "sanctum")
		try {
			expect(await seatMoveCheck(db as any, session.id, playerSeat!.id, a.id)).toEqual({
				ok: false,
				refusal: "The session is busy."
			})
			const mine = await seatMoveCheck(db as any, session.id, playerSeat!.id, owner.id)
			expect(mine).toEqual({ ok: false, refusal: waitForRunSentence(REPLY_RUN_NAME) })
		} finally {
			done()
		}
	})

	it("the door a guest meets during a hidden-channel reply says the same", async () => {
		const { heldRerunRefusal } = await import("$lib/server/sockets/sessions.messages")
		const { owner, a, session } = await table()
		const done = await hold(session, owner, "sanctum")
		try {
			expect(await heldRerunRefusal(session.id, a.id)).toBe("The session is busy.")
		} finally {
			done()
		}
	})
})

/** A run in flight with a status, as `runReply` registers one; the caller finishes it. */
async function startReply(session: { id: number }, owner: { id: number }, channel: string | undefined, status = "CANARY-castellan is typing") {
	const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
	const runId = `vis-reg-${Math.random().toString(36).slice(2, 9)}`
	runRegistry.start({
		runId,
		userId: owner.id,
		sessionId: session.id,
		kind: "reply",
		...(channel !== undefined ? { aboutChannel: channel } : {})
	})
	runRegistry.setStatus(runId, { i18n: { en: status } })
	return { runId, finish: () => runRegistry.finish(runId) }
}

describe("the Sessions list shows a run the listing person cannot read as the neutral words", () => {
	const rowOf = async (session: { id: number }, userId: number) => {
		const { buildSessionsListFor } = await import("$lib/server/sockets/sessions.shared")
		const list = await buildSessionsListFor(userId)
		return (list.sessionList as any[]).find((s) => s.id === session.id)
	}

	it("a reply on the owner-only channel: the guest's row says the neutral words, the owner's the real status", async () => {
		const { owner, a, session } = await table()
		const run = await startReply(session, owner, "sanctum")
		try {
			expect((await rowOf(session, a.id)).runStatus).toEqual({ i18n: { en: HIDDEN } })
			expect((await rowOf(session, owner.id)).runStatus).toEqual({ i18n: { en: "CANARY-castellan is typing" } })
		} finally {
			run.finish()
		}
	})

	it("a hidden run parked at review holds no door: the guest's row says nothing of it, the owner's the real status", async () => {
		const { owner, a, session } = await table()
		const run = await startReply(session, owner, "sanctum")
		const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
		runRegistry.setParked(run.runId, true)
		try {
			expect((await rowOf(session, a.id)).runStatus).toBeUndefined()
			expect((await rowOf(session, owner.id)).runStatus).toEqual({ i18n: { en: "CANARY-castellan is typing" } })
		} finally {
			run.finish()
		}
	})

	it("a reply on a lane is shown whole to its person; the third gets the neutral words", async () => {
		const { owner, a, b, session } = await table()
		const run = await startReply(session, owner, "parley:2")
		try {
			expect((await rowOf(session, a.id)).runStatus.i18n.en).toContain("CANARY")
			expect((await rowOf(session, b.id)).runStatus).toEqual({ i18n: { en: HIDDEN } })
		} finally {
			run.finish()
		}
	})

	it("a reply on main, or on no channel, is shown whole to both", async () => {
		const { owner, a, session } = await table()
		for (const channel of ["main", undefined]) {
			const run = await startReply(session, owner, channel)
			try {
				expect((await rowOf(session, a.id)).runStatus).toEqual({ i18n: { en: "CANARY-castellan is typing" } })
				expect((await rowOf(session, owner.id)).runStatus).toEqual({ i18n: { en: "CANARY-castellan is typing" } })
			} finally {
				run.finish()
			}
		}
	})
})

describe("VS4: a package's event goes to the readers of its run's channel", () => {
	const EVENT = "vistest:event/noted@1"
	const declare = async () => {
		const { defineSessionEvent, S } = await import("@serene-pub/sdk")
		defineSessionEvent({ id: EVENT, payload: S.json, name: "Noted", description: "A test event." })
	}
	/** The real emitter, with a socket server stand-in; returns who the push reached, and what it carried. */
	const record = async (session: { id: number }, owner: { id: number }, runId: string | undefined, finishAfter?: () => void) => {
		await declare()
		const { emitSessionEvent } = await import("$lib/server/pipelines/runtime/sessionEvents")
		sent.length = 0
		const done = emitSessionEvent(db as any, {
			sessionId: session.id,
			userId: owner.id,
			event: EVENT,
			io: {} as any,
			payload: {
				payload: { note: "CANARY-note" },
				cause: runId ? { kind: "run", runId } : { kind: "edit", userId: owner.id }
			}
		})
		// The run ends the instant the emit yields.
		finishAfter?.()
		await done
		const pushes = sent.filter((s) => s.event === "sessions:recordedEvent")
		return { to: pushes.map((s) => s.userId).sort(), pushes, all: JSON.stringify(pushes) }
	}

	it("a run on the owner-only channel: only the owner is told, and the canary reaches no one else", async () => {
		const { owner, a, session } = await table()
		const adminGuest = await makeUser("adminguest")
		await db.update(schema.users).set({ isAdmin: true } as any).where(eq(schema.users.id, adminGuest.id))
		await db.insert(schema.sessionGuests).values({ sessionId: session.id, userId: adminGuest.id })
		const run = await startReply(session, owner, "sanctum")
		try {
			const out = await record(session, owner, run.runId)
			expect(out.to).toEqual([owner.id])
			expect(out.pushes[0]!.data.payload).toEqual({ note: "CANARY-note" })
			expect(out.pushes.filter((p) => p.userId === a.id || p.userId === adminGuest.id)).toEqual([])
		} finally {
			run.finish()
		}
	})

	it("a run on a lane: that lane's person and the owner", async () => {
		const { owner, a, session } = await table()
		const run = await startReply(session, owner, "parley:2")
		try {
			expect((await record(session, owner, run.runId)).to).toEqual([owner.id, a.id].sort())
		} finally {
			run.finish()
		}
	})

	it("a run on main, a run about no channel, and no run: everyone in the session", async () => {
		const { owner, a, b, session } = await table()
		const everyone = [owner.id, a.id, b.id].sort()
		for (const channel of ["main", undefined]) {
			const run = await startReply(session, owner, channel)
			try {
				const out = await record(session, owner, run.runId)
				expect(out.to).toEqual(everyone)
				for (const p of out.pushes) expect(p.data).not.toHaveProperty("channel")
			} finally {
				run.finish()
			}
		}
		expect((await record(session, owner, undefined)).to).toEqual(everyone)
	})

	it("a run that ends the moment the emit yields: the push already went to the right people", async () => {
		const { owner, session } = await table()
		const run = await startReply(session, owner, "sanctum")
		const out = await record(session, owner, run.runId, run.finish)
		expect(out.to).toEqual([owner.id])
	})
})

describe("a plain session pays nothing new", () => {
	/** Owner and two guests, a genre that declares no channel. */
	const plain = async () => {
		const owner = await makeUser("owner")
		const a = await makeUser("a")
		const b = await makeUser("b")
		SHAPE = { channels: [] }
		const { forgetLaneShapes } = await import("./lanes")
		forgetLaneShapes()
		const [session] = await db
			.insert(schema.sessions)
			.values({ userId: owner.id, isGroup: true, genreId: "test:genre/visibility" } as any)
			.returning()
		await db.insert(schema.sessionGuests).values([
			{ sessionId: session!.id, userId: a.id },
			{ sessionId: session!.id, userId: b.id }
		])
		return { owner, a, b, session: session! }
	}
	const statements = async (work: () => Promise<unknown>) => {
		const { startStatementProfile } = await import("$lib/server/utils/statementProfile")
		const profile = startStatementProfile(db)
		await work().catch((err) => {
			profile.stop()
			throw err
		})
		return profile.stop()[0]!.count
	}
	const recipients = async (session: { id: number }, event: string, payload: unknown, ids: number[]) => {
		const { laneScopedRecipients } = await import("./lanePush")
		return laneScopedRecipients(db as any, session.id, event, payload, ids)
	}

	it("a run-status frame on main, or on no channel, and a package event with no channel cost no statement", async () => {
		const { owner, a, b, session } = await plain()
		const ids = [owner.id, a.id, b.id]
		const onMain = await startReply(session, owner, "main")
		const noChannel = await startReply(session, owner, undefined)
		try {
			expect(
				await statements(() => recipients(session, "sessions:runStatus", statusFrame(session.id, { runId: onMain.runId, reply: { channel: "main" } }), ids))
			).toBeLessThanOrEqual(0)
			expect(
				await statements(() => recipients(session, "sessions:runStatus", statusFrame(session.id, { runId: noChannel.runId }), ids))
			).toBeLessThanOrEqual(0)
			expect(
				await statements(() =>
					recipients(session, "sessions:recordedEvent", { sessionId: session.id, event: "x:event/y@1", payload: null, at: 1 }, ids)
				)
			).toBeLessThanOrEqual(0)
		} finally {
			onMain.finish()
			noChannel.finish()
		}
	})

	it("the first page for a guest and the Sessions list for a guest cost what they did", async () => {
		const { runsInProgressFor } = await import("$lib/server/pipelines/runtime/runsInProgress")
		const { buildSessionsListFor } = await import("$lib/server/sockets/sessions.shared")
		const { owner, a, session } = await plain()
		const run = await startReply(session, owner, "main")
		try {
			const page = await statements(() => runsInProgressFor(db as any, session.id, a.id))
			const list = await statements(() => buildSessionsListFor(a.id))
			console.log(`[statements] plain: runsInProgressFor guest=${page}, buildSessionsListFor guest=${list}`)
			expect(page).toBeLessThanOrEqual(6)
			expect(list).toBeLessThanOrEqual(10)
		} finally {
			run.finish()
		}
	})

	it("reports what a restricted session pays (no ceiling)", async () => {
		const { buildSessionsListFor } = await import("$lib/server/sockets/sessions.shared")
		const { owner, a, b, session } = await table()
		const ids = [owner.id, a.id, b.id]
		const sanctum = await startReply(session, owner, "sanctum")
		const phone = await startReply(session, owner, "phone")
		try {
			const onSanctum = await statements(() =>
				recipients(session, "sessions:runStatus", statusFrame(session.id, { runId: sanctum.runId, reply: { channel: "sanctum" } }), ids)
			)
			const onPhone = await statements(() =>
				recipients(session, "sessions:runStatus", statusFrame(session.id, { runId: phone.runId, reply: { channel: "phone" } }), ids)
			)
			phone.finish()
			const list = await statements(() => buildSessionsListFor(a.id))
			console.log(`[statements] restricted: runStatus on sanctum=${onSanctum}, on phone=${onPhone}, buildSessionsListFor guest A (run on sanctum)=${list}`)
		} finally {
			sanctum.finish()
			phone.finish()
		}
	})
})

describe("the first reply of sessions:get", () => {
	it("gives a guest the composer states the refresh push gives, and the owner all of them", async () => {
		const { sessionsGetHandler } = await import("$lib/server/sockets/sessions")
		const { owner, a, session } = await table()
		const closure = { open: false as const, reason: "wait" }
		await db
			.update(schema.sessions)
			.set({
				composerStates: {
					"*": { "*": closure },
					main: { "*": closure },
					sanctum: { "*": closure },
					"parley:3": { "user:0": closure }
				}
			} as any)
			.where(eq(schema.sessions.id, session.id))
		const ask = async (userId: number) => {
			const res: any = await sessionsGetHandler.handler(
				{ user: { id: userId, isAdmin: false }, io: { to: () => ({ emit: () => {} }) } } as any,
				{ id: session.id } as any,
				() => {}
			)
			return Object.keys(res.session.composerStates).sort()
		}
		expect(await ask(owner.id)).toEqual(["*", "main", "parley:3", "sanctum"])
		expect(await ask(a.id)).toEqual(["*", "main"])
	})
})

describe("the dossier push", () => {
	it("composer states of a channel or lane a member cannot read are cut from their copy", async () => {
		const { laneScopedRecipients } = await import("./lanePush")
		const { owner, a, b, session } = await table()
		const closure = { open: false, reason: "wait" }
		const payload = {
			session: {
				sessionMessages: [],
				composerStates: {
					"*": { "*": closure },
					main: { "*": closure },
					sanctum: { "*": closure },
					"parley:2": { [`user:${a.id}`]: closure },
					"parley:3": { [`user:${b.id}`]: closure }
				}
			}
		}
		const out = await laneScopedRecipients(db as any, session.id, "sessions:refresh", payload, [owner.id, a.id, b.id])
		const keys = (id: number) => Object.keys((out.find((r) => r.userId === id)!.data as any).session.composerStates).sort()
		expect(keys(owner.id)).toEqual(["*", "main", "parley:2", "parley:3", "sanctum"])
		expect(keys(a.id)).toEqual(["*", "main", "parley:2"])
		expect(keys(b.id)).toEqual(["*", "main", "parley:3"])
	})
})

describe("verbs by message id", () => {
	it("a guest cannot act on their own line once it sits on a channel they cannot read", async () => {
		const { canActOnMessage } = await import("$lib/server/messages/permissions")
		const { owner, a, b, session } = await table()
		const mine = (channel: string) => line(session.id, channel, "x", { role: "user", userId: a.id })
		expect(await canActOnMessage(db as any, (await mine("main")).id, a.id)).toBe(true)
		expect(await canActOnMessage(db as any, (await mine("phone")).id, a.id)).toBe(true)
		expect(await canActOnMessage(db as any, (await mine("sanctum")).id, a.id)).toBe(false)
		expect(await canActOnMessage(db as any, (await mine("parley:3")).id, a.id)).toBe(false)
		// A member's own line on their own lane is theirs to act on; the owner does not act on another person's line.
		const bs = await line(session.id, "parley:3", "y", { role: "user", userId: b.id })
		expect(await canActOnMessage(db as any, bs.id, b.id)).toBe(true)
		expect(await canActOnMessage(db as any, bs.id, owner.id)).toBe(false)
	})
})

describe("files of a row on a hidden channel (a file follows its message)", () => {
	it("a file of the session whose row sits on a hidden channel is the owner's and its uploader's alone; /media/<id> is the sequential id", async () => {
		const { canViewMedia } = await import("$lib/server/media/access")
		const { owner, a, b, session } = await table()
		const row = await line(session.id, "sanctum", "see the map")
		const [file] = await db
			.insert(schema.files)
			.values({
				userId: owner.id,
				kind: "image",
				hash: `vis-${Math.random().toString(36).slice(2)}`,
				sessionId: session.id,
				messageId: row.id
			} as any)
			.returning()
		expect(typeof file!.id).toBe("number")
		expect(await canViewMedia(file!, owner.id, db as any)).toBe(true)
		// The file's row sits on `sanctum`, but no message part carries it: a file of the session in no message is the members'.
		expect(await canViewMedia(file!, a.id, db as any)).toBe(true)
		expect(await canViewMedia(file!, b.id, db as any)).toBe(true)
		// Once a message on `sanctum` carries it, it follows that message.
		await carry(session.id, "sanctum", file!.id)
		expect(await canViewMedia(file!, owner.id, db as any)).toBe(true)
		expect(await canViewMedia(file!, a.id, db as any)).toBe(false)
		expect(await canViewMedia(file!, b.id, db as any)).toBe(false)
	})
})

/** A message of `sessionId` on `channel` carrying `fileId` as an image part. */
async function carry(sessionId: number, channel: string, fileId: number) {
	const [message] = await db
		.insert(schema.messages)
		.values({ sessionId, channel, role: "assistant" } as any)
		.returning()
	await db.insert(schema.messageParts).values({
		messageId: message!.id,
		type: "core:image",
		data: { assetId: String(fileId) }
	} as any)
	return message!
}

/** `table()` plus an administrator who is a guest, a stranger and an administrator stranger. */
async function tableWithAdmins() {
	const t = await table()
	const adminGuest = await makeUser("adminguest")
	const stranger = await makeUser("stranger")
	const adminStranger = await makeUser("adminstranger")
	for (const u of [adminGuest, adminStranger])
		await db.update(schema.users).set({ isAdmin: true } as any).where(eq(schema.users.id, u!.id))
	await db.insert(schema.sessionGuests).values({ sessionId: t.session.id, userId: adminGuest!.id })
	return { ...t, adminGuest: adminGuest!, stranger: stranger!, adminStranger: adminStranger! }
}

async function fileOf(userId: number, sessionId: number | null, extra: Record<string, unknown> = {}) {
	const [file] = await db
		.insert(schema.files)
		.values({
			userId,
			kind: "image",
			hash: `vis-${Math.random().toString(36).slice(2)}`,
			sessionId,
			...extra
		} as any)
		.returning()
	return file!
}

describe("VS2: a file is fetched only by a person who can read its message", () => {
	/** Who may fetch `file`, in a fixed order. */
	const who = async (file: any, t: Awaited<ReturnType<typeof tableWithAdmins>>) => {
		const { canViewMedia } = await import("$lib/server/media/access")
		const out: Record<string, boolean> = {}
		for (const [name, u] of Object.entries({
			owner: t.owner,
			a: t.a,
			b: t.b,
			adminGuest: t.adminGuest,
			stranger: t.stranger,
			adminStranger: t.adminStranger
		}))
			out[name] = await canViewMedia(file, u.id, db as any)
		return out
	}

	it("a file carried by a message on sanctum is the owner's alone", async () => {
		const t = await tableWithAdmins()
		const file = await fileOf(t.owner.id, t.session.id)
		await carry(t.session.id, "sanctum", file.id)
		expect(await who(file, t)).toEqual({ owner: true, a: false, b: false, adminGuest: false, stranger: false, adminStranger: false })
	})

	it("a file on a personal lane is read by the lane's member and the owner", async () => {
		const t = await tableWithAdmins()
		const file = await fileOf(t.owner.id, t.session.id)
		await carry(t.session.id, "parley:2", file.id)
		expect(await who(file, t)).toEqual({ owner: true, a: true, b: false, adminGuest: false, stranger: false, adminStranger: false })
	})

	it("a file on main is read by every member and by no stranger", async () => {
		const t = await tableWithAdmins()
		const file = await fileOf(t.owner.id, t.session.id)
		await carry(t.session.id, "main", file.id)
		expect(await who(file, t)).toEqual({ owner: true, a: true, b: true, adminGuest: true, stranger: false, adminStranger: false })
	})

	it("a file carried on sanctum and on main is read by every member (any channel)", async () => {
		const t = await tableWithAdmins()
		const file = await fileOf(t.owner.id, t.session.id)
		await carry(t.session.id, "sanctum", file.id)
		await carry(t.session.id, "main", file.id)
		expect(await who(file, t)).toEqual({ owner: true, a: true, b: true, adminGuest: true, stranger: false, adminStranger: false })
	})

	it("a file of the session in no message is every member's", async () => {
		const t = await tableWithAdmins()
		const file = await fileOf(t.owner.id, t.session.id)
		expect(await who(file, t)).toEqual({ owner: true, a: true, b: true, adminGuest: true, stranger: false, adminStranger: false })
	})

	it("an unsent tray attachment is its uploader's alone, the owner refused", async () => {
		const t = await tableWithAdmins()
		const file = await fileOf(t.a.id, t.session.id)
		await db.insert(schema.trayItems).values({ userId: t.a.id, sessionId: t.session.id, fileId: file.id, bytes: 1 } as any)
		expect(await who(file, t)).toEqual({ owner: false, a: true, b: false, adminGuest: false, stranger: false, adminStranger: false })
	})

	it("a tray file a message of the session carries on main is the members' once sent", async () => {
		const t = await tableWithAdmins()
		const file = await fileOf(t.a.id, t.session.id)
		await db.insert(schema.trayItems).values({ userId: t.a.id, sessionId: t.session.id, fileId: file.id, bytes: 1 } as any)
		await carry(t.session.id, "main", file.id)
		expect(await who(file, t)).toEqual({ owner: true, a: true, b: true, adminGuest: true, stranger: false, adminStranger: false })
	})

	it("the uploader of a file on sanctum keeps it", async () => {
		const t = await tableWithAdmins()
		const file = await fileOf(t.a.id, t.session.id)
		await carry(t.session.id, "sanctum", file.id)
		expect(await who(file, t)).toEqual({ owner: true, a: true, b: false, adminGuest: false, stranger: false, adminStranger: false })
	})

	it("a file of another session a message here carries on sanctum is the owner's alone (the part-reference branch)", async () => {
		const t = await tableWithAdmins()
		const [elsewhere] = await db.insert(schema.sessions).values({ userId: t.owner.id, isGroup: true, genreId: "test:genre/visibility" } as any).returning()
		const file = await fileOf(t.owner.id, elsewhere!.id)
		await carry(t.session.id, "sanctum", file.id)
		expect(await who(file, t)).toEqual({ owner: true, a: false, b: false, adminGuest: false, stranger: false, adminStranger: false })
		const onMain = await fileOf(t.owner.id, elsewhere!.id)
		await carry(t.session.id, "main", onMain.id)
		expect(await who(onMain, t)).toEqual({ owner: true, a: true, b: true, adminGuest: true, stranger: false, adminStranger: false })
	})

	it("GET /media/<id> answers the not-found shape for a refused person and the redirect for a reader", async () => {
		vi.resetModules()
		vi.doMock("$lib/server/auth/authenticateRequest", () => ({
			authenticateRequest: async (event: { locals: { asUser: number } }) => ({ id: event.locals.asUser })
		}))
		try {
			const { GET } = await import("../../../routes/media/[id]/+server")
			const t = await tableWithAdmins()
			const file = await fileOf(t.owner.id, t.session.id)
			await carry(t.session.id, "sanctum", file.id)
			const get = async (userId: number) =>
				(
					await GET({
						params: { id: String(file.id) },
						url: new URL(`http://localhost/media/${file.id}`),
						request: new Request(`http://localhost/media/${file.id}`),
						locals: { asUser: userId }
					} as any)
				).status
			expect(await get(t.owner.id)).toBe(302)
			expect(await get(t.a.id)).toBe(404)
			expect(await get(t.adminGuest.id)).toBe(404)
		} finally {
			vi.doUnmock("$lib/server/auth/authenticateRequest")
		}
	})

	it("statement counts of canViewMedia for a guest", async () => {
		const { startStatementProfile } = await import("$lib/server/utils/statementProfile")
		const { canViewMedia } = await import("$lib/server/media/access")
		const { forgetLaneShapes } = await import("./lanes")
		const count = async (file: any, userId: number) => {
			const p = startStatementProfile(db)
			await canViewMedia(file, userId, db as any)
			return p.stop().reduce((n, ph) => n + ph.count, 0)
		}
		const t = await tableWithAdmins()
		const measure = async () => {
			const loose = await fileOf(t.owner.id, t.session.id)
			const carried = await fileOf(t.owner.id, t.session.id, { messageId: 1 })
			await carry(t.session.id, "main", carried.id)
			const hidden = await fileOf(t.owner.id, t.session.id, { messageId: 1 })
			await carry(t.session.id, "sanctum", hidden.id)
			return {
				looseNoMessage: await count(loose, t.a.id),
				carriedOnMain: await count(carried, t.a.id),
				carriedOnSanctum: await count(hidden, t.a.id)
			}
		}
		const restricted = await measure()
		SHAPE = { channels: [] }
		forgetLaneShapes()
		const plain = await measure()
		// Measured: a genre with no channels pays no join (the lane view reads everything).
		expect(plain.looseNoMessage).toBeLessThanOrEqual(4)
		expect(plain.carriedOnMain).toBeLessThanOrEqual(3)
		expect(plain.carriedOnSanctum).toBeLessThanOrEqual(3)
		expect(restricted.looseNoMessage).toBeLessThanOrEqual(9)
		expect(restricted.carriedOnMain).toBeLessThanOrEqual(8)
		expect(restricted.carriedOnSanctum).toBeLessThanOrEqual(20)
	})
})

describe("VS3: an administrator who is a guest reads the session's runs as a guest", () => {
	async function run(sessionId: number, userId: number, messageId: number | null, canary?: string) {
		const [row] = await db
			.insert(schema.pipelineRuns)
			.values({
				runId: `run-${Math.random().toString(36).slice(2)}`,
				specSlug: "test:pipeline/vis",
				specVersion: "1.0.0",
				specHash: "h",
				userId,
				sessionId,
				outcome: "halt",
				haltReason: canary ?? null,
				triggerSource: "test",
				seed: "s",
				startedAt: new Date(),
				endedAt: new Date(),
				receipt: {}
			} as any)
			.returning()
		if (messageId != null)
			await db.insert(schema.pipelineRunArtifacts).values({
				runId: row!.id,
				seq: 0,
				kind: "message",
				entityId: messageId,
				action: "created"
			} as any)
		return row!.runId
	}

	const ask = async (userId: number, isAdmin: boolean, params: Record<string, unknown>) => {
		const { pipelinesRuns } = await import("$lib/server/sockets/pipelines")
		const emitted: unknown[] = []
		const res: any = await pipelinesRuns.handler(
			{ user: { id: userId, isAdmin } } as any,
			params as any,
			((_e: string, d: unknown) => emitted.push(d)) as any
		)
		return { ids: (res.runs as Array<{ runId: string }>).map((r) => r.runId).sort(), raw: JSON.stringify(res), emitted }
	}

	it("the owner reads every run; an administrator guest or stranger reads the runs of channels they can read, and the runs that name no message", async () => {
		const t = await tableWithAdmins()
		const hiddenMsg = await line(t.session.id, "sanctum", "secret")
		const mainMsg = await line(t.session.id, "main", "open")
		const hidden = await run(t.session.id, t.owner.id, hiddenMsg.id, "CANARY-SANCTUM")
		const open = await run(t.session.id, t.owner.id, mainMsg.id)
		const none = await run(t.session.id, t.owner.id, null)
		const all = [hidden, open, none].sort()
		const readable = [open, none].sort()

		const owner = await ask(t.owner.id, true, { sessionId: t.session.id })
		expect(owner.ids).toEqual(all)
		const guest = await ask(t.adminGuest.id, true, { sessionId: t.session.id })
		expect(guest.ids).toEqual(readable)
		expect(guest.raw).not.toContain("CANARY-SANCTUM")
		expect(guest.emitted.map((e) => JSON.stringify(e)).join()).not.toContain("CANARY-SANCTUM")
		const stranger = await ask(t.adminStranger.id, true, { sessionId: t.session.id })
		expect(stranger.ids).toEqual(readable)
		// The admin area (no session named) is unchanged.
		for (const id of [t.adminGuest.id, t.adminStranger.id, t.owner.id])
			expect((await ask(id, true, {})).ids).toEqual(expect.arrayContaining(all))
		// A plain guest gets nothing.
		expect((await ask(t.a.id, false, { sessionId: t.session.id })).ids).toEqual([])
	})
})

describe("pipelines:artifactRuns answers by the asker's lane view", () => {
	const ask = async (userId: number, messageId: number) => {
		const { pipelinesArtifactRuns } = await import("$lib/server/sockets/pipelines")
		return (await pipelinesArtifactRuns.handler(
			{ user: { id: userId, isAdmin: false } } as any,
			{ kind: "message", entityId: messageId } as any,
			(() => {}) as any
		)) as any
	}

	it("a message on a lane is answered to its member and the owner; another guest is refused as for a missing message", async () => {
		const { owner, a, b, session } = await table()
		const msg = await line(session.id, "parley:2", "for a")
		const [row] = await db
			.insert(schema.pipelineRuns)
			.values({
				runId: `run-${Math.random().toString(36).slice(2)}`,
				specSlug: "test:pipeline/vis",
				specVersion: "1.0.0",
				specHash: "h",
				userId: owner.id,
				sessionId: session.id,
				outcome: "halt",
				triggerSource: "test",
				seed: "s",
				startedAt: new Date(),
				endedAt: new Date(),
				receipt: {}
			} as any)
			.returning()
		await db
			.insert(schema.pipelineRunArtifacts)
			.values({ runId: row!.id, seq: 0, kind: "message", entityId: msg.id, action: "created" } as any)
		expect((await ask(a.id, msg.id)).runs.map((r: { runId: string }) => r.runId)).toEqual([row!.runId])
		expect((await ask(owner.id, msg.id)).runs.length).toBe(1)
		const refused = await ask(b.id, msg.id)
		expect(refused.runs).toEqual([])
		expect(refused.error).toBe((await ask(b.id, 999_999_999)).error)
	})
})
