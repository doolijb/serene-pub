/**
 * The administrators' notification for a suspect table: held by the start that
 * moved the database, raised once by the start-up runner when the admins'
 * accounts exist (a 0.5.3 start restores them after the note is written).
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

const { getDb, setDb } = vi.hoisted(() => {
	let current: unknown
	return { getDb: () => current, setDb: (d: unknown) => void (current = d) }
})
vi.mock("$lib/server/db", () => ({
	get db() {
		return getDb()
	}
}))
vi.mock("$lib/server/sockets/utils/userPush", () => ({ pushToUser: vi.fn() }))
vi.mock("$lib/server/notifications/viewing", () => ({
	userIsViewing: () => false
}))

import { holdSuspectTables, raiseHeldTableCheckNotice } from "./tableCheckNotice"
import { ENGINE_CHECK_FOUND } from "$lib/shared/notifications/kinds"

let testDb: TestDb
let db: Db

beforeAll(async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	testDb = await createTestDb()
	db = testDb as unknown as Db
	setDb(testDb)
}, 60_000)

afterAll(async () => {
	await (testDb as any)?.$client?.close?.()
})

const found = () =>
	testDb
		.select()
		.from(schema.notifications)
		.where(eq(schema.notifications.kind, ENGINE_CHECK_FOUND.id))

describe("table check notification", () => {
	test("nothing held: no query, no notification", async () => {
		const select = vi.fn(() => {
			throw new Error("queried")
		})
		await raiseHeldTableCheckNotice({ select } as unknown as Db)
		expect(select).not.toHaveBeenCalled()
		expect(await found()).toHaveLength(0)
	})

	test("held before the admins exist, raised after: every admin once, no member, second start nothing", async () => {
		const { createTestUser } = await import("$lib/server/utils/testDb")
		// Note time: no accounts yet. Hold only.
		holdSuspectTables(["lore_entries", "messages"])
		// Raise time: the attic restore has brought the accounts back.
		const a = await createTestUser(testDb)
		const b = await createTestUser(testDb)
		const member = await createTestUser(testDb)
		await testDb
			.update(schema.users)
			.set({ isAdmin: true })
			.where(eq(schema.users.id, a.id))
		await testDb
			.update(schema.users)
			.set({ isAdmin: true })
			.where(eq(schema.users.id, b.id))
		await testDb
			.update(schema.users)
			.set({ isAdmin: false })
			.where(eq(schema.users.id, member.id))

		await raiseHeldTableCheckNotice(db)
		const rows = await found()
		// The test database seeds its own administrator as well.
		const admins = await testDb
			.select({ id: schema.users.id })
			.from(schema.users)
			.where(eq(schema.users.isAdmin, true))
		expect(admins.length).toBeGreaterThanOrEqual(2)
		expect(rows.map((r) => r.userId).sort()).toEqual(
			admins.map((x) => x.id).sort()
		)
		expect(rows.map((r) => r.userId)).not.toContain(member.id)
		expect(rows.every((r) => r.level === "attention")).toBe(true)
		expect(rows[0].vars).toEqual({ tables: "lore_entries and messages" })
		expect(rows[0].href).toBe(
			"/admin/history?type=data-upgrade&id=engine-conversion"
		)

		// A second start holds nothing: nothing new.
		await raiseHeldTableCheckNotice(db)
		expect(await found()).toHaveLength(rows.length)
	})

	test("one table reads as its name; a failure never throws", async () => {
		holdSuspectTables(["only_one"])
		await expect(
			raiseHeldTableCheckNotice({
				select: () => {
					throw new Error("boom")
				}
			} as unknown as Db)
		).resolves.toBeUndefined()
		holdSuspectTables(["only_one"])
		await raiseHeldTableCheckNotice(db)
		expect((await found()).some((r) => r.vars.tables === "only_one")).toBe(true)
	})
})
