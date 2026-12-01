/**
 * The owner slug's prefill for a pub that has none: the one owner the rows already made here use, read by
 * the admin-only `systemSettings:getOwnerSlug` and stored by nothing.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq, sql } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { readOwnerSlug } from "$lib/server/admin/ownerSlug"

let testDb: TestDb
let dataDir: string
let admin: { id: number }

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-owner-slug-suggest-int-test-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { createTestUser } = await import("$lib/server/utils/testDb")
	admin = await createTestUser(testDb, "owner-slug-suggest-admin")
	await testDb.update(schema.users).set({ isAdmin: true }).where(eq(schema.users.id, admin.id))
}, 120_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const asAdmin = () => ({ user: { id: admin.id, isAdmin: true } }) as any
const unset = () => testDb.execute(sql`UPDATE system_settings SET owner_slug = NULL WHERE id = 1`)

async function ruleset(owner: string, name: string) {
	const { rulesetsCreate } = await import("./rulesets")
	const res: any = await rulesetsCreate.handler(asAdmin(), { ownerSlug: owner, name, label: name } as any, () => {})
	expect(res.error).toBeUndefined()
}

async function read() {
	const { systemSettingsGetOwnerSlug } = await import("./systemSettings")
	return (await systemSettingsGetOwnerSlug.handler(asAdmin(), {}, () => {})) as any
}

describe("systemSettings:getOwnerSlug suggestion", () => {
	test("a pub with nothing made has none to suggest", async () => {
		expect(await read()).toEqual({ ownerSlug: null, suggested: null })
	}, 60_000)

	test("one owner in use is suggested, and the column stays null", async () => {
		await ruleset("acme", "one")
		await unset()
		await testDb.insert(schema.pipelineSpecs).values({ slug: "core:spec/shipped-here", name: "Shipped" } as any)
		expect(await read()).toEqual({ ownerSlug: null, suggested: "acme" })
		expect(await readOwnerSlug(testDb as any)).toBeNull()
	}, 60_000)

	test("two different owners in use suggest nothing", async () => {
		await ruleset("zed", "two")
		await unset()
		expect(await read()).toEqual({ ownerSlug: null, suggested: null })
		expect(await readOwnerSlug(testDb as any)).toBeNull()
	}, 60_000)

	test("a package's ruleset left retired by its uninstall names no owner", async () => {
		await testDb.execute(sql`DELETE FROM rulesets`)
		await testDb.execute(sql`DELETE FROM pipeline_specs WHERE slug = 'core:spec/shipped-here'`)
		await testDb.insert(schema.rulesets).values({
			rulesetId: "gone.plugin:ruleset/old@1",
			ownerSlug: "gone.plugin",
			label: "Old",
			draft: {},
			retiredAt: new Date(),
			createdBy: null
		} as any)
		await unset()
		expect(await read()).toEqual({ ownerSlug: null, suggested: null })
	}, 60_000)

	test("once stored it is sent and nothing is suggested", async () => {
		await testDb.execute(sql`UPDATE system_settings SET owner_slug = 'acme' WHERE id = 1`)
		expect(await read()).toEqual({ ownerSlug: "acme", suggested: null })
	}, 60_000)
})
