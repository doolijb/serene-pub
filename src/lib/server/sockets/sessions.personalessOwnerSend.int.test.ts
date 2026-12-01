/**
 * A send with no persona of the sender's own goes out as the sender with no
 * persona, whoever else holds a persona seat (owner rulings S1/S2,
 * 2026-11-17): never under another person's card, never refused for it.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return {
		...testDbModule(await createTestDb()),
		getCryptoSecretKey: () => "personaless-owner-send-test-secret"
	}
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
	autoEnqueueLorebook: async () => {},
	autoEnqueueCharacter: async () => {}
}))
vi.mock("$lib/server/annotations/queue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	enqueueLorebookAnnotation: vi.fn(() => {})
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))
vi.mock("../utils/runReply", () => ({ runReply: async () => ({ ok: true }) }))

let n = 0

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-personaless-send-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb as any)
	await import("$lib/server/pipelines/config/variableLayoutsView")
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const socket = (userId: number) =>
	({
		id: `s-${userId}`,
		user: { id: userId, isAdmin: false },
		io: { to: () => ({ emit: () => {} }) }
	}) as any

const user = async (label: string) => {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	return createTestUser(testDb, `${label}-${++n}`)
}

/** An owner with no persona; a guest seated with the guest's own persona. */
async function table(genreId: string) {
	const owner = await user("pl-owner")
	const guest = await user("pl-guest")
	const [session] = await testDb
		.insert(schema.sessions)
		.values({ userId: owner.id, isGroup: true, genreId } as any)
		.returning()
	const sessionId = session!.id
	await testDb.insert(schema.sessionGuests).values({ sessionId, userId: guest.id, isPlayer: true })
	const [persona] = await testDb
		.insert(schema.characters)
		.values({ userId: guest.id, name: `Guestcard ${++n}`, description: "" })
		.returning()
	await testDb
		.insert(schema.sessionPersonas)
		.values({ sessionId, personaId: persona!.id, userId: guest.id } as any)
	return { owner, guest, sessionId, persona: persona! }
}

async function send(userId: number, sessionId: number, personaId: number | null, channel?: string) {
	const { sessionMessagesSendPersonaMessageHandler } = await import("$lib/server/sockets/sessions")
	return (await sessionMessagesSendPersonaMessageHandler.handler(
		socket(userId),
		{ sessionId, personaId, content: "A line.", ...(channel ? { channel } : {}) } as any,
		() => {}
	)) as Sockets.SessionMessages.SendPersonaMessage.Response
}

const cases: Array<[string, string, string[]]> = [
	["Lair", "core:genre/lair", ["main", "sanctum"]],
	["Story", "core:genre/story", ["main"]],
	["Chat", "core:genre/chat", ["main"]]
]

describe("a persona-less owner sends while a guest holds a persona seat", () => {
	for (const [label, genreId, channels] of cases) {
		for (const channel of channels) {
			test(`${label}, ${channel}: saved as the owner, with no persona`, async () => {
				const t = await table(genreId)
				const res = await send(t.owner.id, t.sessionId, null, channel)
				expect(res.refused).toBeUndefined()
				const [row] = await testDb
					.select({
						personaId: schema.sessionMessages.personaId,
						userId: schema.sessionMessages.userId
					})
					.from(schema.sessionMessages)
					.where(eq(schema.sessionMessages.id, res.sessionMessage!.id))
				expect(row!.personaId).toBeNull()
				expect(row!.userId).toBe(t.owner.id)
			})
		}
	}

	test("the guest's card sent by the owner is still refused", async () => {
		const t = await table("core:genre/story")
		const res = await send(t.owner.id, t.sessionId, t.persona.id)
		expect(res.refused).toContain("You can only send messages with personas you own.")
	})
})
