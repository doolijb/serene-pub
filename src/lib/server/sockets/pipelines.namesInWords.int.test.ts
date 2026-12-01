/**
 * Admin reads a stored pipeline name in words when it is only the id's last
 * segment, and leaves a name somebody gave alone.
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
	return { db, getCryptoSecretKey: () => "names-in-words-test-secret" }
})

async function addSpec(slug: string, name: string) {
	const [spec] = await testDb.insert(schema.pipelineSpecs).values({ slug, name } as any).returning()
	const [version] = await testDb
		.insert(schema.pipelineSpecVersions)
		.values({
			specId: spec.id,
			semver: "1.0.0",
			status: "published",
			canonicalHash: `names-in-words-${slug}`
		} as any)
		.returning()
	await testDb
		.update(schema.pipelineSpecs)
		.set({ activeVersionId: version.id })
		.where(eq(schema.pipelineSpecs.id, spec.id))
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-names-in-words-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await addSpec("acme:spec/turn-order", "turn-order")
	await addSpec("acme:spec/round-robin", "Round robin, our way")
}, 60_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

describe("pipelines:list in Admin", () => {
	test("a stored name equal to its id's last segment reads in words; a given name stays", async () => {
		const { pipelinesList } = await import("./pipelines")
		const res: any = await pipelinesList.handler(
			{ user: { id: 1, isAdmin: true } } as any,
			{} as any,
			() => {}
		)
		const byName = (slug: string) => res.pipelinesList.find((p: any) => p.slug === slug)?.name
		expect(byName("acme:spec/turn-order")).toBe("Turn order")
		expect(byName("acme:spec/round-robin")).toBe("Round robin, our way")
		const [stored] = await testDb
			.select({ name: schema.pipelineSpecs.name })
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, "acme:spec/turn-order"))
		expect(stored!.name).toBe("turn-order")
	})
})
