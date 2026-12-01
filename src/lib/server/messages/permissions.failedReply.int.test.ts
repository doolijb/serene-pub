/**
 * A failed reply is retried (the `rerun` verb) by the session owner, or by
 * whoever owns the card or seat that voiced it: a guest holding no seat is
 * refused, on narration and on the owner's character alike.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { insertLegacyMany } from "$lib/server/messages/store"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return testDbModule(await createTestDb())
})
vi.mock("$lib/server/embedding/vectorizationQueue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	autoEnqueueLorebook: vi.fn(async () => {}),
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {}
}))

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-perm-failed-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

let n = 0
const db = () => testDb as unknown as Db

async function user(label: string) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	return (await createTestUser(testDb, `failed-${label}-${++n}`))!
}

describe("who may retry a failed reply", () => {
	test("the owner may; a guest with no seat on it may not", async () => {
		const owner = await user("owner")
		const guest = await user("guest")
		const [s] = await testDb
			.insert(schema.sessions)
			.values({ userId: owner.id, isGroup: true, name: `Run ${++n}` })
			.returning()
		await testDb
			.insert(schema.sessionGuests)
			.values({ sessionId: s!.id, userId: guest.id, isPlayer: true })
		const [card] = await testDb
			.insert(schema.characters)
			.values({ userId: owner.id, name: `Owner card ${++n}`, description: "" })
			.returning()
		const failed = { error: { message: "The model did not answer." } }
		const [narration, character] = await insertLegacyMany(testDb, [
			{
				sessionId: s!.id,
				userId: owner.id,
				characterId: null,
				personaId: null,
				role: "assistant",
				isNarratorResponse: true,
				content: "",
				metadata: failed
			},
			{
				sessionId: s!.id,
				userId: owner.id,
				characterId: card!.id,
				personaId: null,
				role: "assistant",
				content: "",
				metadata: failed
			}
		] as never)
		const { canActOnMessage } = await import("$lib/server/messages/permissions")
		for (const row of [narration!, character!]) {
			expect(await canActOnMessage(db(), row.id, owner.id, "rerun")).toBe(true)
			expect(await canActOnMessage(db(), row.id, guest.id, "rerun")).toBe(false)
		}
	})
})
