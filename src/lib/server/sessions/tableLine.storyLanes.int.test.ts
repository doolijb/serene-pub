/**
 * 🚧 **The table line anchors on a story lane everyone reads** (cpl-D2; CP8:
 * nothing about a story channel reaches a member who cannot read it). The
 * table line is broadcast to every member, so its anchor is the newest live
 * line of a shared story channel: `main` and a public story channel, never an
 * owner-only or per-person one.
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

const WITH_TABLE = "test:genre/table-story-lanes"
const NO_TABLE = "test:genre/table-story-lanes-none"
const SHAPE = {
	channels: [
		{ slug: "main" },
		{ slug: "side", lore: "story" },
		{ slug: "sanctum", audience: "owner", lore: "story" },
		{ slug: "parley", lanes: "personal", lore: "story" },
		{ slug: "table", role: "folio", voice: "none", table: true }
	]
}
const SHAPE_NONE = { channels: [{ slug: "main" }, { slug: "side", lore: "story" }] }

let testDb: TestDb
let dataDir: string
let ownerId: number

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "table-story-lanes-test-secret" }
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
			genreId === "test:genre/table-story-lanes"
				? { genreId, name: "Table story lanes", shape: SHAPE }
				: genreId === "test:genre/table-story-lanes-none"
					? { genreId, name: "No table", shape: SHAPE_NONE }
					: real.getSessionGenre(db, genreId)
	}
})
vi.mock("@serene-pub/sdk", async (importOriginal) => {
	const real = await importOriginal<typeof import("@serene-pub/sdk")>()
	return {
		...real,
		getGenre: (id: string) =>
			id === "test:genre/table-story-lanes"
				? { id, name: "Table story lanes", history: undefined, shape: SHAPE }
				: id === "test:genre/table-story-lanes-none"
					? { id, name: "No table", history: undefined, shape: SHAPE_NONE }
					: real.getGenre(id)
	}
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-d2-w3-table-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(testDb, "table-story-lanes-owner")).id
}, 240_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

async function world(genreId: string) {
	const [session] = await testDb
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: false, genreId, metadata: {} } as any)
		.returning()
	const sid = session!.id as number
	const { insertLegacy } = await import("$lib/server/messages/store")
	const ids: number[] = []
	for (const channel of ["main", "side", "sanctum", "parley:1"])
		ids.push(
			(
				await insertLegacy(testDb as any, {
					sessionId: sid,
					role: "user",
					userId: ownerId,
					content: `A line on ${channel}.`,
					channel
				} as any)
			).id as number
		)
	return { sid, ids }
}

describe("the table line, per story lane", () => {
	test("anchors to the newest line on a lane everyone reads (side), not sanctum or parley", async () => {
		const w = await world(WITH_TABLE)
		const { sayOnTable } = await import("./tableLine")
		const row = await sayOnTable(testDb as any, null, w.sid, "Ann gave Bo a potion.")
		expect(row).not.toBeNull()
		const { eq } = await import("drizzle-orm")
		const [saved] = await testDb.select().from(schema.sessionMessages).where(eq(schema.sessionMessages.id, row!.id))
		expect(saved!.channel).toBe("table")
		expect((saved!.metadata as any).anchorMessageId).toBe(w.ids[1])
	})

	test("a genre whose shape keeps no table writes nothing", async () => {
		const w = await world(NO_TABLE)
		const { sayOnTable } = await import("./tableLine")
		expect(await sayOnTable(testDb as any, null, w.sid, "Ann gave Bo a potion.")).toBeNull()
	})
})
