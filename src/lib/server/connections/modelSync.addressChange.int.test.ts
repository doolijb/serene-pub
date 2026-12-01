/**
 * An Ollama endpoint whose address moves to a server that lists fewer models.
 *
 * The rule pinned here: a save that changes the address clears the listing
 * stamp and syncs nothing; the next sync lists the NEW address, keeps every
 * row (a person may have configured it) and marks what the new server does
 * not list as `missing_since`. The rows are never deleted, so the endpoint's
 * model count only falls once a person removes them.
 *
 * The real sync and the real Ollama adapter run; only `fetch` is faked.
 */

import { afterEach, beforeAll, describe, expect, test, vi } from "vitest"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { createTestDb, type TestDb } from "$lib/server/utils/testDb"
import { CONNECTION_TYPE } from "$lib/shared/constants/ConnectionTypes"

vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => [],
	isLocalEmbeddingSupported: async () => false
}))

let db: TestDb

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "test-crypto-secret-key" }
})

beforeAll(async () => {
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await db
		.insert(schema.systemSettings)
		.values({ id: 1 })
		.onConflictDoNothing()
}, 120_000)

afterEach(() => {
	vi.unstubAllGlobals()
})

/** Two hosts: `nine` lists nine models, `one` lists exactly one. */
function fakeHosts() {
	const names: Record<string, string[]> = {
		"nine.test": Array.from({ length: 9 }, (_, i) => `model-${i}:latest`),
		"one.test": ["only:latest"]
	}
	vi.stubGlobal("fetch", async (input: any, init?: any) => {
		const url = new URL(typeof input === "string" ? input : (input.url ?? String(input)))
		const body = (v: unknown) =>
			new Response(JSON.stringify(v), {
				status: 200,
				headers: { "content-type": "application/json" }
			})
		if (url.pathname === "/api/tags")
			return body({
				models: (names[url.hostname] ?? []).map((name) => ({
					name,
					model: name,
					modified_at: "2026-01-01T00:00:00Z",
					size: 1,
					digest: "d",
					details: {}
				}))
			})
		if (url.pathname === "/api/show") return body({ capabilities: ["completion"] })
		return new Response("not found", { status: 404 })
	})
}

describe("address change on an Ollama endpoint", () => {
	test("rows the new server does not list are kept and marked, not removed", async () => {
		const { syncConnectionModelsById } = await import("./modelSync")
		fakeHosts()
		const [c] = await db
			.insert(schema.connections)
			.values({
				name: `addr ${Math.random()}`,
				type: CONNECTION_TYPE.OLLAMA,
				baseUrl: "http://nine.test:11434",
				modality: "text-gen",
				capabilities: { resolved: { "text->text": "native" } }
			})
			.returning()

		await syncConnectionModelsById(db, c.id, { force: true })
		const rowsOf = () =>
			db
				.select()
				.from(schema.connectionModels)
				.where(eq(schema.connectionModels.connectionId, c.id))
		expect(await rowsOf()).toHaveLength(9)

		// What `connections:update` writes for a new address.
		await db
			.update(schema.connections)
			.set({ baseUrl: "http://one.test:11434", modelsSyncedAt: null })
			.where(eq(schema.connections.id, c.id))
		// The save itself synced nothing: still nine rows, none marked.
		expect((await rowsOf()).filter((r) => r.missingSince)).toHaveLength(0)

		const out = await syncConnectionModelsById(db, c.id, { force: false })
		expect(out?.result.error).toBeNull()
		expect(out?.result.listed).toBe(1)
		expect(out?.result.added).toBe(1)
		expect(out?.result.missing).toBe(9)

		const rows = await rowsOf()
		expect(rows).toHaveLength(10)
		expect(rows.filter((r) => r.missingSince == null).map((r) => r.model)).toEqual([
			"only:latest"
		])
	}, 60_000)
})
