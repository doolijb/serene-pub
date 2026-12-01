/**
 * The message's own Stop stores when the reply was written
 * (`metadata.replyWrittenAt`), keeping the row's other metadata keys and its
 * `createdAt`. No run is filling the row, so the handler's release is the write.
 */
import { beforeAll, describe, expect, test, vi } from "vitest"
import { eq } from "drizzle-orm"
import type { TestDb } from "$lib/server/utils/testDb"

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	return { db: await createTestDb() }
})
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	broadcastToSessionUsers: async () => {},
	emitToUserRedacted: async () => {}
}))

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let db: TestDb

beforeAll(async () => {
	db = (await import("$lib/server/db")).db as unknown as TestDb
})

describe("sessionMessages:cancel", () => {
	test("stamps when the stopped reply was written, keeping the other keys", async () => {
		const schema = await import("$lib/server/db/schema")
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const { insertLegacy } = await import("$lib/server/messages/store")
		const user = await createTestUser(db, "stop-reply-written")
		const [session] = await db
			.insert(schema.sessions)
			.values({ userId: user.id, isGroup: false })
			.returning()
		const row = await insertLegacy(db, {
			sessionId: session!.id,
			role: "assistant",
			content: "partial",
			isGenerating: true,
			metadata: { speaker: "envoy:x" }
		})
		const { sessionMessagesCancelHandler } = await import("./sessions")
		await sessionMessagesCancelHandler.handler(
			{ user: { id: user.id, isAdmin: false }, io: { to: () => ({ emit: () => {} }) } } as any,
			{ sessionId: session!.id, id: row.id } as any,
			() => {}
		)
		const [stored] = await db
			.select()
			.from(schema.sessionMessages)
			.where(eq(schema.sessionMessages.id, row.id))
		expect(stored!.isGenerating).toBe(false)
		expect(stored!.generationOutcome).toBe("stopped")
		expect((stored!.metadata as any).speaker).toBe("envoy:x")
		expect((stored!.metadata as any).replyWrittenAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
		expect(stored!.createdAt.getTime()).toBe(row.createdAt.getTime())
	})
})
