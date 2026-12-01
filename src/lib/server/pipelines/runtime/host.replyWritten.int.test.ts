/**
 * The successful finish of a reply stores when it was written
 * (`metadata.replyWrittenAt`): a real turn through `runReply`, a fake adapter
 * for the model. The row keeps its `createdAt` and its other metadata keys.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	return { db: await createTestDb() }
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))
vi.mock("$lib/server/embedding/vectorizationQueue", () => ({
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {}
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

class FakeAdapter {
	constructor(_p: any) {}
	abort() {}
	async preflight() {}
	withStops() {
		return this
	}
	withCompiledPrompt() {
		return this
	}
	withStreaming() {
		return this
	}
	async generateText() {
		return {
			compiledPrompt: { prompt: "p", messages: undefined, meta: {} as any },
			isAborted: false,
			completionResult: async (onContent: (c: string) => void) => {
				onContent("The gate ")
				onContent("was sealed.")
			}
		}
	}
}
vi.mock("$lib/server/utils/getConnectionAdapter", () => ({
	getConnectionAdapter: async () => ({ Adapter: FakeAdapter })
}))

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let db: TestDb
let dataDir: string
let userId: number
let characterId: number

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-host-reply-written-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	userId = (await createTestUser(db, "host-reply-written")).id
	const [character] = await db
		.insert(schema.characters)
		.values({ userId, name: "Alice", description: "A knight." })
		.returning()
	characterId = character!.id
	const [conn] = await db
		.insert(schema.connections)
		.values({ name: "Text", type: "koboldcpp", baseUrl: "http://text" })
		.returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, conn!.id, "default-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Default",
			isImmutable: false,
			values: { contextTokens: 32768, responseTokens: 200, temperature: 0.1 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", {
		connectionId: conn!.id,
		connectionModelId: modelId,
		samplingConfigId: sampling!.id
	})
})

afterAll(async () => {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
	await fs.rm(dataDir, { recursive: true, force: true })
})

describe("the successful finish", () => {
	it("stamps when the reply was written, leaving createdAt alone", async () => {
		const [minimal] = await db
			.select({ id: schema.sessionPresets.id })
			.from(schema.sessionPresets)
			.where(eq(schema.sessionPresets.seedKey, "core-story-minimal"))
		const [session] = await db
			.insert(schema.sessions)
			.values({ userId, isGroup: false, presetId: minimal!.id })
			.returning()
		await db.insert(schema.sessionCharacters).values({
			sessionId: session!.id,
			characterId,
			isActive: true
		})
		await db.insert(schema.sessionMessages).values({
			sessionId: session!.id,
			userId,
			role: "user",
			content: "tell me about the gate"
		} as any)
		const before = new Date()
		const { runReply } = await import("$lib/server/utils/runReply")
		const outcome = await runReply({
			socket: { user: { id: userId }, io: {} } as any,
			emitToUser: () => {},
			sessionId: session!.id,
			userId,
			turn: { kind: "respond", characterId }
		})
		expect(outcome.error, outcome.error).toBeUndefined()
		const rows = await db
			.select()
			.from(schema.sessionMessages)
			.where(eq(schema.sessionMessages.sessionId, session!.id))
			.orderBy(schema.sessionMessages.id)
		const reply = rows.find((m) => m.role === "assistant")!
		expect(reply.isGenerating).toBe(false)
		const written = (reply.metadata as any).replyWrittenAt
		expect(written).toMatch(/^\d{4}-\d{2}-\d{2}T/)
		expect(new Date(written).getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000)
		expect(reply.createdAt.getTime()).toBeLessThanOrEqual(new Date(written).getTime())
	})
})
