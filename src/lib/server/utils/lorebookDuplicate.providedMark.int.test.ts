/**
 * A copy of a provided lorebook is never a provided lorebook: the mark in
 * `extraJson.provided` carries the uuid of the row it was written for, every
 * reader (`markedBook`, `liveProvidedBookSql`) requires that uuid to be the
 * row's own, and a copy gets a fresh uuid. The source keeps reading as provided.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})
vi.mock("$lib/server/embedding/vectorizationQueue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	autoEnqueueLorebook: vi.fn(async () => {})
}))
vi.mock("$lib/server/annotations/queue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	enqueueLorebookAnnotation: vi.fn(() => {})
}))

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-dup-provided-mark-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

describe("duplicating a provided lorebook", () => {
	test("the copy has a fresh uuid and does not read as provided", async () => {
		const { duplicateLorebookRows } = await import("$lib/server/utils/lorebookDuplicate")
		const { liveProvidedBookSql, markedBook } = await import("$lib/server/plugins/providedMarks")

		const [user] = await testDb
			.insert(schema.users)
			.values({ username: "dup-provided-mark", isAdmin: true })
			.returning()
		const [inserted] = await testDb
			.insert(schema.lorebooks)
			.values({ userId: user.id, name: "provided" } as any)
			.returning()
		await testDb
			.update(schema.lorebooks)
			.set({
				extraJson: {
					provided: { plugin: "core", slug: "dup-mark", version: "1", uuid: inserted.uuid }
				}
			} as any)
			.where(eq(schema.lorebooks.id, inserted.id))

		const isLive = async (id: number) => {
			const [row] = await testDb
				.select({ live: liveProvidedBookSql() })
				.from(schema.lorebooks)
				.where(eq(schema.lorebooks.id, id))
			return row.live
		}
		expect(await isLive(inserted.id)).toBe(true)

		const copyRef = await testDb.transaction((tx) =>
			duplicateLorebookRows(tx as any, inserted.id, user.id, "provided copy")
		)
		const [copy] = await testDb
			.select()
			.from(schema.lorebooks)
			.where(eq(schema.lorebooks.id, copyRef.id))
		const [source] = await testDb
			.select()
			.from(schema.lorebooks)
			.where(eq(schema.lorebooks.id, inserted.id))

		expect(copy.uuid).not.toBe(source.uuid)
		expect((copy.extraJson as any)?.provided?.uuid).toBe(source.uuid)
		expect(await isLive(copy.id)).toBe(false)
		expect(markedBook(copy.extraJson, copy.uuid)).toBeNull()
		expect(await isLive(source.id)).toBe(true)
		expect(markedBook(source.extraJson, source.uuid)).not.toBeNull()
	})
})
