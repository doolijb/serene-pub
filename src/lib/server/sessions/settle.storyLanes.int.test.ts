/**
 * 🚧 **The settle fold files under the line's own story lane** (cpl-D2; CP5:
 * the session settles once, one settle line). A folded attribute row is filed
 * under the history entry of the scene holding the settled line on THAT LINE'S
 * lane. A line on no story lane files under `main`'s scene holding it, else the
 * newest scene's entry (the fallback).
 *
 * The genre is a fixture only; rows are written straight (no model).
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { historyValues } from "$lib/server/pipelines/testing/fixtures"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 })

const GENRE = "test:genre/settle-story-lanes"
const SLOT = "test:slot/settle-lanes-mood@1"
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
	return { db, getCryptoSecretKey: () => "settle-story-lanes-test-secret" }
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
			genreId === "test:genre/settle-story-lanes"
				? { genreId, name: "Settle story lanes", shape: SHAPE }
				: real.getSessionGenre(db, genreId)
	}
})
vi.mock("@serene-pub/sdk", async (importOriginal) => {
	const real = await importOriginal<typeof import("@serene-pub/sdk")>()
	return {
		...real,
		getGenre: (id: string) =>
			id === "test:genre/settle-story-lanes"
				? { id, name: "Settle story lanes", history: undefined, shape: SHAPE }
				: real.getGenre(id)
	}
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-d2-w3-settle-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(testDb, "settle-story-lanes-owner")).id
}, 240_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

/**
 * Lines (ids oldest first): main m0 m1 m2, side s0 s1 s2, table t0, then t1 and
 * m3 outside every scene's range. Scene A (main, entry A) holds m0..m2 and t0's
 * id range is inside it; scene B (side, entry B, the newer scene) holds s0..s2.
 * Ranges overlap by id because main and side lines interleave.
 */
async function world() {
	const [lorebook] = await testDb
		.insert(schema.lorebooks)
		.values({ name: "Settle Story Lanes Book", userId: ownerId })
		.returning()
	const [session] = await testDb
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: false, lorebookId: lorebook!.id, genreId: GENRE, metadata: {} } as any)
		.returning()
	const sid = session!.id as number
	const { insertLegacy } = await import("$lib/server/messages/store")
	const line = async (channel: string) =>
		(
			await insertLegacy(testDb as any, {
				sessionId: sid,
				role: "user",
				userId: ownerId,
				content: `A line on ${channel}.`,
				channel
			} as any)
		).id as number
	const m0 = await line("main")
	const s0 = await line("side")
	const m1 = await line("main")
	const s1 = await line("side")
	const t0 = await line("table")
	const m2 = await line("main")
	const s2 = await line("side")
	const t1 = await line("table")
	const entries = await testDb
		.insert(schema.lorebookEntries)
		.values(
			historyValues([
				{ lorebookId: lorebook!.id, year: 5, month: 1, day: 2 },
				{ lorebookId: lorebook!.id, year: 5, month: 1, day: 3 }
			])
		)
		.returning()
	const [entryA, entryB] = entries as Array<{ id: number }>
	const scene = (channel: string, historyEntryId: number, opened: number, closed: number) =>
		testDb.insert(schema.scenes).values({
			sessionId: sid,
			lorebookId: lorebook!.id,
			channel,
			historyEntryId,
			openedAtMessageId: opened,
			closedAtMessageId: closed,
			summaryStatus: "done"
		} as any)
	await scene("main", entryA!.id, m0, m2)
	await scene("side", entryB!.id, s0, s2)
	return { sid, m: [m0, m1, m2], s: [s0, s1, s2], t: [t0, t1], entryA: entryA!.id, entryB: entryB!.id }
}

/** One valid-from-line attribute row at `at`, then settle through `through`; the folded row's history entry. */
async function foldUnder(sid: number, at: number, through: number) {
	const A = schema.attributeValues
	await testDb.insert(A).values({
		ownerKind: "session",
		ownerId: sid,
		slotId: SLOT,
		value: { v: 1 },
		sessionId: sid,
		validFromMessageId: at,
		updatedBy: "rules"
	} as any)
	const { settleThrough } = await import("$lib/server/sessions/settle")
	await testDb.transaction((tx) => settleThrough(tx as any, sid, through, {}))
	const rows = await testDb.select().from(A).where(eq(A.sessionId, sid))
	expect(rows).toHaveLength(1)
	expect(rows[0]!.validFromMessageId).toBeNull()
	return rows[0]!.historyEntryId
}

describe("the settle fold, per story lane", () => {
	test("a settle through a side line inside B's scene folds under B", async () => {
		const w = await world()
		expect(await foldUnder(w.sid, w.s[0]!, w.s[1]!)).toBe(w.entryB)
	})

	test("a settle through a main line inside A's scene folds under A", async () => {
		const w = await world()
		expect(await foldUnder(w.sid, w.m[0]!, w.m[1]!)).toBe(w.entryA)
	})

	test("a settle through a line on no story lane folds under main's scene holding it", async () => {
		// t0's id lies inside A's range (m0..m2) on main: A holds it.
		const w = await world()
		expect(await foldUnder(w.sid, w.m[0]!, w.t[0]!)).toBe(w.entryA)
	})

	test("a settle through a line on no story lane outside every scene folds under the newest scene's entry", async () => {
		// t1 lies after both scenes: the newest scene (side's B) is the fallback.
		const w = await world()
		expect(await foldUnder(w.sid, w.m[0]!, w.t[1]!)).toBe(w.entryB)
	})
})
