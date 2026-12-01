/**
 * The table line is written on the channel the genre's shape declares as its
 * table (`tableChannelOf`), and nowhere when it declares none.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import { TABLE_CHANNEL_DECL } from "@serene-pub/sdk"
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
			genreId === "test:genre/table-line" ? { genreId, name: "Table line", shape: SHAPE } : null,
		sessionGenreAvailable: async () => ({ available: true })
	}
})

let db: TestDb
let dataDir: string

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-table-line-int-test-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
}, 120_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

/** A session whose genre has `shape`, with one `main` message to anchor to. */
async function sessionWith(shape: unknown) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const owner = await createTestUser(db, `owner-${Math.random().toString(36).slice(2, 7)}`)
	SHAPE = shape
	const { forgetLaneShapes } = await import("$lib/server/channels/lanes")
	forgetLaneShapes()
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId: owner.id, isGroup: true, genreId: "test:genre/table-line" } as any)
		.returning()
	const [main] = await db
		.insert(schema.sessionMessages)
		.values({ sessionId: session!.id, role: "assistant", channel: "main", content: "The story so far." } as any)
		.returning()
	return { sid: session!.id, main: main! }
}

async function rowOf(id: number) {
	const [row] = await db.select().from(schema.sessionMessages).where(eq(schema.sessionMessages.id, id))
	return row!
}

async function tableRows(sid: number) {
	const rows = await db.select().from(schema.sessionMessages).where(eq(schema.sessionMessages.sessionId, sid))
	return rows.filter((r: any) => r.channel !== "main")
}

describe("sayOnTable reads the table channel from the declaration", () => {
	it("writes on the declared table channel, anchored to the newest main line", async () => {
		const { sid, main } = await sessionWith({ channels: [TABLE_CHANNEL_DECL] })
		const { sayOnTable } = await import("./tableLine")
		const made = await sayOnTable(db, null, sid, "A potion changes hands.")
		expect(made).not.toBeNull()
		const row = await rowOf(made!.id)
		expect(row.channel).toBe("table")
		expect(row.content).toBe("A potion changes hands.")
		expect((row.metadata as any).anchorMessageId).toBe(main.id)
	})

	it("writes nothing when the shape declares no table", async () => {
		const { sid } = await sessionWith({ channels: [] })
		const { sayOnTable } = await import("./tableLine")
		expect(await sayOnTable(db, null, sid, "A potion changes hands.")).toBeNull()
		expect(await tableRows(sid)).toHaveLength(0)
	})

	it("writes on a differently slugged declared table", async () => {
		const { sid } = await sessionWith({
			channels: [{ slug: "dice", role: "folio", voice: "none", table: true }]
		})
		const { sayOnTable } = await import("./tableLine")
		const made = await sayOnTable(db, null, sid, "A potion changes hands.")
		expect((await rowOf(made!.id)).channel).toBe("dice")
	})

	it("writes on an unmarked voiceless `table` folio", async () => {
		const { sid } = await sessionWith({ channels: [{ slug: "table", role: "folio", voice: "none" }] })
		const { sayOnTable } = await import("./tableLine")
		const made = await sayOnTable(db, null, sid, "A potion changes hands.")
		expect((await rowOf(made!.id)).channel).toBe("table")
	})

	it("writes nothing when an unmarked `table` channel is a conversation", async () => {
		const { sid } = await sessionWith({ channels: [{ slug: "table", role: "conversation" }] })
		const { sayOnTable } = await import("./tableLine")
		expect(await sayOnTable(db, null, sid, "A potion changes hands.")).toBeNull()
		expect(await tableRows(sid)).toHaveLength(0)
	})
})
