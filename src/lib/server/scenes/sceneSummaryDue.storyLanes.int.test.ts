/**
 * 🚧 **Which scene is due a summary, per story lane** (cpl-D2; CP5: each story
 * channel's scenes are summarized by themselves). A closed scene on any story
 * lane is a candidate, its depth counted in its own lane's rounds, the oldest
 * close first across lanes; a lane holding no candidate is never replayed.
 *
 * The genre is a fixture only; rows are written straight (no model). Every line
 * is a person's, so each line closes its own round on its lane.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 })

const GENRE = "test:genre/due-story-lanes"
const SHAPE = {
	channels: [
		{ slug: "main" },
		{ slug: "side", lore: "story" },
		{ slug: "sanctum", audience: "owner", lore: "story" },
		{ slug: "parley", lanes: "personal", lore: "story" },
		{ slug: "table" }
	]
}

let testDb: TestDb
let dataDir: string
let ownerId: number

/** The lanes `replayStoryLane` was asked for, in order. */
const replayed = vi.hoisted(() => [] as string[])

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "due-story-lanes-test-secret" }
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
vi.mock("$lib/server/pipelines/routines/moments", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/pipelines/routines/moments")>()
	return {
		...real,
		replayStoryLane: (db: any, sessionId: number, lane?: string) => {
			replayed.push(lane ?? "main")
			return real.replayStoryLane(db, sessionId, lane)
		}
	}
})
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (orig) => {
	const real = (await orig()) as Record<string, any>
	return {
		...real,
		getSessionGenre: async (db: unknown, genreId: string) =>
			genreId === "test:genre/due-story-lanes"
				? { genreId, name: "Due story lanes", shape: SHAPE }
				: real.getSessionGenre(db, genreId)
	}
})
vi.mock("@serene-pub/sdk", async (importOriginal) => {
	const real = await importOriginal<typeof import("@serene-pub/sdk")>()
	return {
		...real,
		getGenre: (id: string) =>
			id === "test:genre/due-story-lanes"
				? { id, name: "Due story lanes", history: undefined, shape: SHAPE }
				: real.getGenre(id)
	}
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-d2-w3-due-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(testDb, "due-story-lanes-owner")).id
}, 240_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

async function world() {
	const [lorebook] = await testDb
		.insert(schema.lorebooks)
		.values({ name: "Due Story Lanes Book", userId: ownerId })
		.returning()
	const [session] = await testDb
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: false, lorebookId: lorebook!.id, genreId: GENRE, metadata: {} } as any)
		.returning()
	return { sessionId: session!.id, lorebookId: lorebook!.id }
}

async function say(sessionId: number, channel: string) {
	const { insertLegacy } = await import("$lib/server/messages/store")
	const row = await insertLegacy(testDb as any, { sessionId, role: "user", userId: ownerId, content: `A line on ${channel}.`, channel } as any)
	return row.id as number
}

/** A closed scene with no summary yet, opened and closed at the given lines. */
async function closedScene(w: { sessionId: number; lorebookId: number }, channel: string, opened: number, closed: number) {
	const [row] = await testDb
		.insert(schema.scenes)
		.values({
			sessionId: w.sessionId,
			lorebookId: w.lorebookId,
			channel,
			openedAtMessageId: opened,
			closedAtMessageId: closed,
			summaryStatus: "none"
		} as any)
		.returning()
	return row!.id as number
}

const dueOf = async (sessionId: number) => {
	const { sceneSummaryDueOf } = await import("./sceneSummaryDue")
	return sceneSummaryDueOf(testDb as any, sessionId, { depth: 2 })
}

describe("scene summary due, per story lane", () => {
	test("a side scene is due by side's rounds; main's lines do not age it", async () => {
		const w = await world()
		const s1 = await say(w.sessionId, "side")
		const sideScene = await closedScene(w, "side", s1, s1)
		// Lines only on main: side holds one round, the scene closed on it.
		for (let i = 0; i < 5; i++) await say(w.sessionId, "main")
		expect((await dueOf(w.sessionId)).sceneId).toBeNull()
		// Lines on side pass the depth while main stays still.
		for (let i = 0; i < 4; i++) await say(w.sessionId, "side")
		expect((await dueOf(w.sessionId)).sceneId).toBe(sideScene)
	})

	test("a main scene and a side scene both due: the older close comes first", async () => {
		const w = await world()
		const s1 = await say(w.sessionId, "side")
		const m1 = await say(w.sessionId, "main")
		const sideScene = await closedScene(w, "side", s1, s1)
		const mainScene = await closedScene(w, "main", m1, m1)
		for (let i = 0; i < 4; i++) {
			await say(w.sessionId, "side")
			await say(w.sessionId, "main")
		}
		expect((await dueOf(w.sessionId)).sceneId).toBe(sideScene)
		// Close order, not scene id, decides: the main scene closed first now.
		const { eq } = await import("drizzle-orm")
		await testDb.update(schema.scenes).set({ closedAtMessageId: s1 - 1, openedAtMessageId: s1 - 1 }).where(eq(schema.scenes.id, mainScene))
		expect((await dueOf(w.sessionId)).sceneId).toBe(mainScene)
	})

	test("candidates only on main: the story lane is replayed once, as main", async () => {
		const w = await world()
		const m1 = await say(w.sessionId, "main")
		await closedScene(w, "main", m1, m1)
		for (let i = 0; i < 4; i++) {
			await say(w.sessionId, "main")
			await say(w.sessionId, "side")
		}
		replayed.length = 0
		await dueOf(w.sessionId)
		expect(replayed).toEqual(["main"])
	})
})
