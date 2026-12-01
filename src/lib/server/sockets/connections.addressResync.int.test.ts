/**
 * A different address or type is another server, so the last model listing is
 * stale: `connections:update` clears `modelsSyncedAt` and the next sync, forced
 * or not, lists the new address and records why it cannot.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "test-crypto-secret-key" }
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-connections-addressresync-int-test-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb
	await testDb.insert(schema.systemSettings).values({ id: 1 })
}, 60_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

const fakeSocket = (userId: number) =>
	({
		user: { id: userId, isAdmin: true },
		server: { to: () => ({ emit: () => {} }) }
	}) as any

async function setup(username: string) {
	const [admin] = await testDb
		.insert(schema.users)
		.values({ username, isAdmin: true })
		.returning()
	const { connectionsCreate } = await import("./connections")
	const created = await connectionsCreate.handler(
		fakeSocket(admin.id),
		{
			connection: {
				name: `Ollama ${username}`,
				type: "ollama",
				baseUrl: "http://127.0.0.1:11434"
			} as any
		},
		() => {}
	)
	const id = created.connection.id as number
	await testDb
		.update(schema.connections)
		.set({ modelsSyncedAt: new Date(), modelsSyncError: null })
		.where(eq(schema.connections.id, id))
	return { admin, id }
}

const syncedAt = async (id: number) =>
	(
		await testDb
			.select()
			.from(schema.connections)
			.where(eq(schema.connections.id, id))
	)[0]

describe("connections:update and the model listing stamp", () => {
	test("a different address clears the stamp, and an unforced sync then records the dead address", async () => {
		const { connectionsUpdate } = await import("./connections")
		const { syncConnectionModelsById } = await import(
			"$lib/server/connections/modelSync"
		)
		const { admin, id } = await setup("resync-address")
		expect((await syncedAt(id)).modelsSyncedAt).not.toBeNull()

		await connectionsUpdate.handler(
			fakeSocket(admin.id),
			{ connection: { id, baseUrl: "http://127.0.0.1:9" } as any },
			() => {}
		)
		expect((await syncedAt(id)).modelsSyncedAt).toBeNull()

		await syncConnectionModelsById(testDb as any, id)
		const after = await syncedAt(id)
		expect(after.modelsSyncError).toBeTruthy()
	}, 60_000)

	test("an update that changes only the name leaves the stamp", async () => {
		const { connectionsUpdate } = await import("./connections")
		const { admin, id } = await setup("resync-name")
		const before = (await syncedAt(id)).modelsSyncedAt

		await connectionsUpdate.handler(
			fakeSocket(admin.id),
			{ connection: { id, name: "Renamed only" } as any },
			() => {}
		)
		expect((await syncedAt(id)).modelsSyncedAt?.getTime()).toBe(
			before?.getTime()
		)
	}, 60_000)
})
