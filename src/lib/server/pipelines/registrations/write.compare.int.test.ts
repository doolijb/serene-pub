/**
 * `replaceRows` rewrites a row only when its stored content differs: the
 * default mark counts, and the jsonb fields compare by key-sorted content.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import type { RegistrationInsert, RegistrationScope } from "$lib/server/pipelines/registrations/rows"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, dbReady: Promise.resolve() }
})

let db: TestDb
let dataDir: string

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-write-compare-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
})

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

function scopeOf(genreId: string): RegistrationScope {
	return { kind: "genre", genreId }
}

function rowAt(genreId: string, extra: Partial<RegistrationInsert> = {}): RegistrationInsert {
	return {
		scopeKind: "genre",
		scopeRef: genreId,
		presetId: null,
		sessionId: null,
		key: "event:event.asked→some-spec",
		triggerFamily: "event",
		triggerRef: "event.asked",
		specSlug: "some-spec",
		origin: "genre",
		...extra
	}
}

describe("replaceRows compares stored content", () => {
	it("the same rows twice change nothing the second time", async () => {
		const { replaceRows } = await import("$lib/server/pipelines/registrations/write")
		const rows = [rowAt("cmp:same", { when: { on: "event.asked", in: ["a", "b"] } as any })]
		expect(await replaceRows(db as any, scopeOf("cmp:same"), rows, ["genre"])).toBe(true)
		expect(await replaceRows(db as any, scopeOf("cmp:same"), rows, ["genre"])).toBe(false)
	})

	it("a flipped default mark is a change and updates the row", async () => {
		const { replaceRows } = await import("$lib/server/pipelines/registrations/write")
		const scope = scopeOf("cmp:mark")
		const when = { on: "event.asked", in: ["a", "b"] } as any
		await replaceRows(db as any, scope, [rowAt("cmp:mark", { when })], ["genre"])
		expect(await replaceRows(db as any, scope, [rowAt("cmp:mark", { when, isDefault: true })], ["genre"])).toBe(true)
		const [stored] = await db.select().from(schema.registrations).where(eq(schema.registrations.scopeRef, "cmp:mark"))
		expect(stored!.isDefault).toBe(true)
	})

	it("keys stored in another order are the same content", async () => {
		const { replaceRows } = await import("$lib/server/pipelines/registrations/write")
		const scope = scopeOf("cmp:order")
		const [inserted] = await db
			.insert(schema.registrations)
			.values(
				rowAt("cmp:order", {
					when: { in: ["a", "b"], on: "event.asked", deep: { z: 1, a: { y: 2, b: 3 } } } as any,
					values: { spec: { z: 1, a: 2 } } as any
				})
			)
			.returning()
		const declared = rowAt("cmp:order", {
			when: { deep: { a: { b: 3, y: 2 }, z: 1 }, on: "event.asked", in: ["a", "b"] } as any,
			values: { spec: { a: 2, z: 1 } } as any
		})
		expect(await replaceRows(db as any, scope, [declared], ["genre"])).toBe(false)
		const [after] = await db.select().from(schema.registrations).where(eq(schema.registrations.id, inserted!.id))
		expect(after!.updatedAt.getTime()).toBe(inserted!.updatedAt.getTime())
	})
})
