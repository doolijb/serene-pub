/**
 * Boot stores no owner slug and a second boot changes nothing on `system_settings`. Each boot here is the
 * app's own startup work run against one database: the defaults sync and the pipeline bootstrap.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-owner-slug-boot-int-test-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

describe("boot and the owner slug", () => {
	test("two boots store no owner slug and the second changes nothing in system_settings", async () => {
		const boot = async () => {
			await (await import("$lib/server/db/defaults")).sync()
			const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
			await bootstrapPipelines(testDb as any)
		}
		const snapshot = async () =>
			(await testDb.select().from(schema.systemSettings).where(eq(schema.systemSettings.id, 1)))[0]
		await boot()
		const one = await snapshot()
		expect(one.ownerSlug).toBeNull()
		await boot()
		const two = await snapshot()
		expect(two).toEqual(one)
		expect(two.ownerSlug).toBeNull()
	}, 180_000)
})
