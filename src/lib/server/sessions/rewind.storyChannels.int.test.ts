/**
 * 🚧 **Back on the channel you are in** (cpl-C, CP4; owner ruling 2026-11-20:
 * "Back takes the newest turn on the channel you are in"; G3A: "Several story
 * channels, each with its own scenes and rounds").
 *
 * The genre here is a fixture only: `main` and a second story channel, `side`.
 * Rows are written straight (no model). Back with the composer on `side` takes
 * side's newest turn and replays side's tally alone; what is anchored to a
 * `main` line, and `main`'s tally, stand. A channel that is not a story lane
 * takes `main`'s turn, and Regenerate stays on `main`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { asc, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 })

const TWO_STORIES = "test:genre/two-story-channels"

let testDb: TestDb
let dataDir: string
let ownerId: number
let characterId: number

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "rewind-story-channels-test-secret" }
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))
vi.mock("$lib/server/embedding/vectorizationQueue", () => ({
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {},
	autoEnqueueLorebook: async () => {}
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))
vi.mock("@serene-pub/sdk", async (importOriginal) => {
	const real = await importOriginal<typeof import("@serene-pub/sdk")>()
	return {
		...real,
		getGenre: (id: string) =>
			id === "test:genre/two-story-channels"
				? {
						id,
						name: "Two story channels",
						history: undefined,
						shape: { channels: [{ slug: "main" }, { slug: "side", lore: "story" }, { slug: "notes" }] }
					}
				: real.getGenre(id)
	}
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-c-back-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(testDb, "rewind-story-channels-owner")).id
	const [c] = await testDb
		.insert(schema.characters)
		.values({ userId: ownerId, name: "Ash", description: "Ash", isPersona: false })
		.returning()
	characterId = c!.id
}, 240_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

let seq = 0
async function makeSession(genreId?: string) {
	const [lorebook] = await testDb
		.insert(schema.lorebooks)
		.values({ name: `Story Channels Book ${++seq}`, userId: ownerId })
		.returning()
	const [session] = await testDb
		.insert(schema.sessions)
		.values({
			userId: ownerId,
			isGroup: false,
			lorebookId: lorebook!.id,
			metadata: {},
			...(genreId ? { genreId } : {})
		} as any)
		.returning()
	return session!
}

async function line(sessionId: number, channel: string, role: "user" | "assistant", content: string) {
	const { insertLegacy } = await import("$lib/server/messages/store")
	return insertLegacy(testDb as any, {
		sessionId,
		channel,
		role,
		content,
		userId: role === "user" ? ownerId : null,
		characterId: role === "user" ? null : characterId
	} as any)
}

/** Two turns: side's, then a newer one on main with a value anchored to its person line. */
async function table() {
	const s = await makeSession(TWO_STORIES)
	const { retallyStoryLane } = await import("$lib/server/sessions/rewind")
	const { writeTurnTally } = await import("$lib/server/pipelines/routines/turnTally")
	const side1 = await line(s.id, "side", "user", "Side: we climb.")
	const side2 = await line(s.id, "side", "assistant", "Side: the rope holds.")
	const main1 = await line(s.id, "main", "user", "Main: we wait.")
	const main2 = await line(s.id, "main", "assistant", "Main: the fire burns.")
	await testDb.insert(schema.attributeValues).values({
		ownerKind: "session",
		ownerId: s.id,
		slotId: "test:slot/storychannels-mood@1",
		value: { v: "calm" },
		sessionId: s.id,
		validFromMessageId: main1.id
	} as any)
	await writeTurnTally(testDb as any, s.id, { v: 1, lanes: {} })
	await retallyStoryLane(testDb as any, s.id, "side")
	await retallyStoryLane(testDb as any, s.id, "main")
	return { s, side1, side2, main1, main2 }
}

const tallyOf = async (sessionId: number) =>
	(await testDb.select({ t: schema.sessions.turnTally }).from(schema.sessions).where(eq(schema.sessions.id, sessionId)))[0]!
		.t as { v: 1; lanes: Record<string, unknown> }
const liveIds = async (sessionId: number) =>
	(
		await testDb
			.select({ id: schema.sessionMessages.id, ord: schema.sessionMessages.rewindOrdinal })
			.from(schema.sessionMessages)
			.where(eq(schema.sessionMessages.sessionId, sessionId))
			.orderBy(asc(schema.sessionMessages.id))
	)
		.filter((r) => r.ord === null)
		.map((r) => r.id)
const valuesOf = async (sessionId: number) =>
	testDb.select().from(schema.attributeValues).where(eq(schema.attributeValues.sessionId, sessionId))
const back = async (sessionId: number, channel?: string) => {
	const { rewindTurn } = await import("$lib/server/sessions/rewind")
	return rewindTurn(testDb as any, { sessionId, userId: ownerId, ...(channel !== undefined ? { channel } : {}) }) as Promise<any>
}
const forward = async (sessionId: number) => {
	const { forwardTurn } = await import("$lib/server/sessions/rewind")
	return forwardTurn(testDb as any, { sessionId, userId: ownerId }) as Promise<any>
}

describe("Back on a further story channel", () => {
	it("(a) takes side's turn alone; main's rows, value and tally stand; side's tally is the replay of what is left", async () => {
		const t = await table()
		const before = await tallyOf(t.s.id)
		expect(Object.keys(before.lanes).sort()).toEqual(["main", "side"])
		const out = await back(t.s.id, "side")
		expect(out).toMatchObject({ ok: true, messageIds: [t.side1.id, t.side2.id], ahead: 1 })
		expect(await liveIds(t.s.id)).toEqual([t.main1.id, t.main2.id])
		expect((await valuesOf(t.s.id)).map((v) => v.validFromMessageId)).toEqual([t.main1.id])
		const after = await tallyOf(t.s.id)
		expect(JSON.stringify(after.lanes.main)).toBe(JSON.stringify(before.lanes.main))
		const { replayStoryLane } = await import("$lib/server/pipelines/routines/moments")
		const replayed = await replayStoryLane(testDb as any, t.s.id, "side")
		expect(after.lanes.side).toEqual(replayed.tally)
		expect(after.lanes.side).not.toEqual(before.lanes.side)
	})

	it("(b) Forward brings side's rows back and the tally document as Back found it", async () => {
		const t = await table()
		const before = await tallyOf(t.s.id)
		await back(t.s.id, "side")
		expect(await forward(t.s.id)).toMatchObject({ ok: true, messageIds: [t.side1.id, t.side2.id], ahead: 0 })
		expect(await liveIds(t.s.id)).toEqual([t.side1.id, t.side2.id, t.main1.id, t.main2.id])
		expect(await tallyOf(t.s.id)).toEqual(before)
	})

	it("(c) a channel that is not a story lane, and no channel, take main's newest turn", async () => {
		const t = await table()
		expect(await back(t.s.id, "notes")).toMatchObject({ ok: true, messageIds: [t.main1.id, t.main2.id] })
		await forward(t.s.id)
		expect(await back(t.s.id)).toMatchObject({ ok: true, messageIds: [t.main1.id, t.main2.id] })
		await forward(t.s.id)
		expect(await back(t.s.id, "main:1")).toMatchObject({ ok: true, messageIds: [t.main1.id, t.main2.id] })
		expect(await liveIds(t.s.id)).toEqual([t.side1.id, t.side2.id])
	})

	it("(d) the strip's state carries channels.side for the fixture genre, none for Story", async () => {
		const t = await table()
		const { rewindStateOf } = await import("$lib/server/sessions/rewind")
		const state = await rewindStateOf(testDb as any, t.s.id)
		expect(state.channels?.side).toMatchObject({ back: null, backTakes: { throughId: t.side2.id, count: 1 } })
		expect(state.backTakes?.throughId).toBe(t.main2.id)
		expect(Object.keys(state.channels ?? {})).toEqual(["side"])
		const story = await makeSession()
		await line(story.id, "main", "user", "Hello.")
		await line(story.id, "main", "assistant", "Hi.")
		expect(await rewindStateOf(testDb as any, story.id)).not.toHaveProperty("channels")
	})

	it("(e) Regenerate's verdict stays on main", async () => {
		const t = await table()
		const { turnUnitOf } = await import("$lib/server/sessions/rewind")
		// No run wrote these rows, so a turn to regenerate is refused by what the newest row is: main's is a person's line, side's is a reply.
		await line(t.s.id, "main", "user", "Main: and then?")
		const redo = await turnUnitOf(testDb as any, t.s.id, { includePersonLines: false }, "side")
		expect(redo.ok).toBe(false)
		expect(!redo.ok && redo.reason).toBe("own-line")
		const sideBack = await turnUnitOf(testDb as any, t.s.id, { includePersonLines: true }, "side")
		expect(sideBack.ok && sideBack.unit.lane).toBe("side")
	})
})
