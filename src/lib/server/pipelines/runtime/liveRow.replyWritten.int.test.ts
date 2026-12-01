/**
 * The write that finishes a reply stores when it was written
 * (`metadata.replyWrittenAt`): the helper in both forms, and the run's own
 * stop/settle with and without reasoning. `createdAt` never moves and the
 * row's other metadata keys are kept.
 */

import { beforeAll, describe, expect, it, vi } from "vitest"
import * as schema from "$lib/server/db/schema"
import { eq } from "drizzle-orm"
import { createTestUser, type TestDb } from "$lib/server/utils/testDb"
import { insertLegacy } from "$lib/server/messages/store"

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	return { db: await createTestDb() }
})
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	broadcastToSessionUsers: async () => {}
}))
vi.mock("$lib/server/sessions/rowPush", () => ({ broadcastSessionRow: () => {} }))

import { createLiveRow, stampReplyWritten } from "./liveRow"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let db: TestDb
let sessionId: number

beforeAll(async () => {
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const user = await createTestUser(db, "live-row-reply-written")
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId: user.id, isGroup: false })
		.returning()
	sessionId = session!.id
})

const read = async (id: number) =>
	(
		await db
			.select()
			.from(schema.sessionMessages)
			.where(eq(schema.sessionMessages.id, id))
	)[0]!

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

describe("stampReplyWritten", () => {
	it("with the metadata in hand, sets the key and keeps the others", () => {
		const out = stampReplyWritten({ speaker: "envoy:x" }) as any
		expect(out.speaker).toBe("envoy:x")
		expect(out.replyWrittenAt).toMatch(ISO)
	})

	it("as SQL, merges into the stored value keeping its keys, and into an empty one", async () => {
		const withKeys = await insertLegacy(db, {
			sessionId,
			role: "assistant",
			content: "a",
			isGenerating: true,
			metadata: { speaker: "envoy:x" }
		})
		const empty = await insertLegacy(db, {
			sessionId,
			role: "assistant",
			content: "b",
			isGenerating: true,
			metadata: {}
		})
		for (const row of [withKeys, empty])
			await db
				.update(schema.sessionMessages)
				.set({ metadata: stampReplyWritten() })
				.where(eq(schema.sessionMessages.id, row.id))
		const a = (await read(withKeys.id)).metadata as any
		expect(a.speaker).toBe("envoy:x")
		expect(a.replyWrittenAt).toMatch(ISO)
		const b = (await read(empty.id)).metadata as any
		expect(b).toEqual({ replyWrittenAt: expect.stringMatching(ISO) })
	})
})

describe("the run's own stop", () => {
	const open = async () => {
		const row = await insertLegacy(db, {
			sessionId,
			role: "assistant",
			content: "",
			isGenerating: true,
			metadata: { speaker: "envoy:x" }
		})
		const live = createLiveRow({
			db: db as any,
			sessionId,
			io: {} as any,
			streamingNodes: new Set(["generate"])
		})
		live.opened(row)
		return { row, live }
	}

	it("without reasoning, stamps the time and keeps the other keys", async () => {
		const { row, live } = await open()
		const stream = live.attach(row.id, "generate", {})!
		stream.onChunk("partial")
		await live.finish({ kind: "cancelled" })
		const stored = await read(row.id)
		expect(stored.isGenerating).toBe(false)
		expect((stored.metadata as any).speaker).toBe("envoy:x")
		expect((stored.metadata as any).replyWrittenAt).toMatch(ISO)
		expect(stored.createdAt.getTime()).toBe(row.createdAt.getTime())
	})

	it("with reasoning, stamps the settled metadata too", async () => {
		const { row, live } = await open()
		const stream = live.attach(row.id, "generate", {})!
		stream.onReasoning("thinking")
		stream.onChunk("partial")
		await live.finish({ kind: "cancelled" })
		const stored = await read(row.id)
		expect((stored.metadata as any).speaker).toBe("envoy:x")
		expect((stored.metadata as any).reasoning).toBeDefined()
		expect((stored.metadata as any).replyWrittenAt).toMatch(ISO)
		expect(stored.createdAt.getTime()).toBe(row.createdAt.getTime())
	})
})
