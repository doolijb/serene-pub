/**
 * 🚧 **Earlier scenes per story lane** (cpl-D2; CP8: a summary of one story
 * channel never enters another channel's prompt). `earlierScenesOf` reads the
 * scenes of one lane (default `main`), and the `core:query/earlier-scenes@1`
 * binding reads its `channel` in-port: absent, blank, or not a story lane of
 * the session's genre is `main`.
 *
 * The genre is a fixture only; rows are written straight (no model).
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 })

const GENRE = "test:genre/earlier-story-lanes"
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

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "earlier-story-lanes-test-secret" }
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
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (orig) => {
	const real = (await orig()) as Record<string, any>
	return {
		...real,
		getSessionGenre: async (db: unknown, genreId: string) =>
			genreId === "test:genre/earlier-story-lanes"
				? { genreId, name: "Earlier story lanes", shape: SHAPE }
				: real.getSessionGenre(db, genreId)
	}
})
vi.mock("@serene-pub/sdk", async (importOriginal) => {
	const real = await importOriginal<typeof import("@serene-pub/sdk")>()
	return {
		...real,
		getGenre: (id: string) =>
			id === "test:genre/earlier-story-lanes"
				? { id, name: "Earlier story lanes", history: undefined, shape: SHAPE }
				: real.getGenre(id)
	}
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-d2-w3-earlier-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(testDb, "earlier-story-lanes-owner")).id
}, 240_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

/** A session on the fixture genre with a done summary on a closed `main` scene and on a closed `side` scene. */
async function world() {
	const [lorebook] = await testDb
		.insert(schema.lorebooks)
		.values({ name: "Earlier Story Lanes Book", userId: ownerId })
		.returning()
	const [session] = await testDb
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: false, lorebookId: lorebook!.id, genreId: GENRE, metadata: {} } as any)
		.returning()
	const add = (channel: string, start: number, summary: string) =>
		testDb.insert(schema.scenes).values({
			sessionId: session!.id,
			lorebookId: lorebook!.id,
			channel,
			openedAtMessageId: start,
			closedAtMessageId: start + 3,
			summary,
			summaryStatus: "done"
		} as any)
	await add("main", 10, "Main summary.")
	await add("side", 20, "Side summary.")
	return session!.id
}

async function viaBinding(sessionId: number, channel?: unknown) {
	const { coreBindings } = await import("$lib/server/pipelines/runtime/bindings")
	const { createHost } = await import("$lib/server/pipelines/runtime/host")
	const host = createHost(testDb as unknown as Db, { sessionId, userId: ownerId })
	const input: Record<string, unknown> = { scope: { sessionId }, budget: { total: 1000 }, params: {} }
	if (channel !== undefined) input.channel = channel
	const r = (await coreBindings()["core:query/earlier-scenes@1"]!(
		input as never,
		{ log: () => {}, read: (t: string, q?: unknown) => (host as any).read(t, q) } as never
	)) as any
	return r.value.main as { scenes: Array<{ summary: string }> }
}

describe("earlier scenes, per story lane", () => {
	test("earlierScenesOf reads one lane: main by default, side when asked", async () => {
		const sid = await world()
		const { earlierScenesOf } = await import("./earlierScenes")
		expect((await earlierScenesOf(testDb as any, sid)).map((s) => s.summary)).toEqual(["Main summary."])
		expect((await earlierScenesOf(testDb as any, sid, "side")).map((s) => s.summary)).toEqual(["Side summary."])
	})

	test("the binding's channel in-port picks the lane; anything else reads main", async () => {
		const sid = await world()
		const summaries = async (channel?: unknown) => {
			const out = await viaBinding(sid, channel)
			return (out.scenes as Array<{ summary: string }>).map((s) => s.summary)
		}
		expect(await summaries()).toEqual(["Main summary."])
		expect(await summaries("side")).toEqual(["Side summary."])
		expect(await summaries("side:1")).toEqual(["Side summary."])
		expect(await summaries("table")).toEqual(["Main summary."])
		expect(await summaries("nope")).toEqual(["Main summary."])
		expect(await summaries("  ")).toEqual(["Main summary."])
		expect(await summaries(7)).toEqual(["Main summary."])
	})
})
