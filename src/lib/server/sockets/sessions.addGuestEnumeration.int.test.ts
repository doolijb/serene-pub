/**
 * E2: sessions:addGuest used to return distinct error messages for "that user
 * doesn't exist" vs "already a guest" vs success — letting any session owner
 * (ownership-gated, not admin-gated) binary-search valid user IDs on a
 * multi-account instance. Both failure cases now share one generic message.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-addguest-enum-int-test-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir

	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

async function makeUser(username: string) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	return createTestUser(testDb, username)
}

function fakeSocket(userId: number) {
	return {
		user: { id: userId },
		io: { to: () => ({ emit: () => {} }) }
	} as any
}

const noopEmit = () => {}

describe("sessions:addGuest — error message enumeration (PGlite integration)", () => {
	test("a nonexistent user and an already-added guest return identical error text", async () => {
		const { sessionsAddGuestHandler } = await import("./sessions")

		// A pub where a member may add guests: accounts and Messages on, so
		// the refusals compared are the add's own.
		await testDb
			.insert(schema.systemSettings)
			.values({ id: 1, isAccountsEnabled: true, messagingEnabled: true })
			.onConflictDoUpdate({
				target: schema.systemSettings.id,
				set: { isAccountsEnabled: true, messagingEnabled: true }
			})

		const owner = await makeUser("addguest-enum-owner")
		const guest = await makeUser("addguest-enum-guest")
		const [session] = await testDb
			.insert(schema.sessions)
			.values({ userId: owner.id, isGroup: true })
			.returning()

		// First add the guest for real, so we have a genuine "already a
		// guest" case to compare against.
		await testDb.insert(schema.sessionGuests).values({
			sessionId: session.id,
			userId: guest.id,
			isPlayer: true
		})

		const alreadyGuestRes = await sessionsAddGuestHandler.handler(
			fakeSocket(owner.id),
			{ sessionId: session.id, guestUserId: guest.id } as any,
			noopEmit
		)

		const nonexistentRes = await sessionsAddGuestHandler.handler(
			fakeSocket(owner.id),
			{ sessionId: session.id, guestUserId: 999_999_999 } as any,
			noopEmit
		)

		expect(alreadyGuestRes.success).toBe(false)
		expect(nonexistentRes.success).toBe(false)
		expect(alreadyGuestRes.error).toBe(nonexistentRes.error)
	})

	test("the ownership check still gives its own distinct message (doesn't leak anything about other users)", async () => {
		const { sessionsAddGuestHandler } = await import("./sessions")

		const owner = await makeUser("addguest-enum-owner-2")
		const nonOwner = await makeUser("addguest-enum-nonowner")
		const target = await makeUser("addguest-enum-target")
		const [session] = await testDb
			.insert(schema.sessions)
			.values({ userId: owner.id, isGroup: true })
			.returning()

		const res = await sessionsAddGuestHandler.handler(
			fakeSocket(nonOwner.id),
			{ sessionId: session.id, guestUserId: target.id } as any,
			noopEmit
		)

		expect(res.success).toBe(false)
		expect(res.error).toMatch(/only session owners/i)
	})

	test("with Messages off a member owner cannot add a guest and gets the Messages-off sentence; with them on the add lands; an administrator is not held to the switch", async () => {
		const { sessionsAddGuestHandler } = await import("./sessions")
		const { MESSAGING_OFF } = await import("$lib/shared/sockets/conversations")

		const owner = await makeUser("addguest-msg-owner")
		const admin = await makeUser("addguest-msg-admin")
		const a = await makeUser("addguest-msg-a")
		const b = await makeUser("addguest-msg-b")
		const c = await makeUser("addguest-msg-c")
		const [memberSession] = await testDb
			.insert(schema.sessions)
			.values({ userId: owner.id, isGroup: true })
			.returning()
		const [adminSession] = await testDb
			.insert(schema.sessions)
			.values({ userId: admin.id, isGroup: true })
			.returning()
		const set = async (messagingEnabled: boolean) => {
			await testDb
				.insert(schema.systemSettings)
				.values({ id: 1, isAccountsEnabled: true, messagingEnabled })
				.onConflictDoUpdate({
					target: schema.systemSettings.id,
					set: { isAccountsEnabled: true, messagingEnabled }
				})
		}
		const socketOf = (id: number, isAdmin: boolean) =>
			({ user: { id, isAdmin }, io: { to: () => ({ emit: () => {} }) } }) as any

		await set(false)
		const off = await sessionsAddGuestHandler.handler(
			socketOf(owner.id, false),
			{ sessionId: memberSession.id, guestUserId: a.id } as any,
			noopEmit
		)
		expect(off.success).toBe(false)
		expect(off.error).toBe(MESSAGING_OFF)
		expect(
			await testDb.query.sessionGuests.findMany({
				where: (g, { eq }) => eq(g.sessionId, memberSession.id)
			})
		).toHaveLength(0)

		const adminOff = await sessionsAddGuestHandler.handler(
			socketOf(admin.id, true),
			{ sessionId: adminSession.id, guestUserId: c.id } as any,
			noopEmit
		)
		expect(adminOff.success).toBe(true)

		await set(true)
		const on = await sessionsAddGuestHandler.handler(
			socketOf(owner.id, false),
			{ sessionId: memberSession.id, guestUserId: b.id } as any,
			noopEmit
		)
		expect(on.success).toBe(true)
	})
})
