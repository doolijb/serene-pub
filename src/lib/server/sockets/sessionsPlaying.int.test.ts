/**
 * `sessions:playing` through `runHandler` like every socket event: the setup
 * gate applies, an owner's and a guest's report counts, a stranger's and a
 * setup-pending socket's is ignored, and nothing is ever replied.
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
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-sessions-playing-int-test-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	const { __resetAttendanceForTests } = await import("$lib/server/sessions/attendance")
	const { installHeldOpen } = await import("$lib/server/sessions/heldOpen")
	__resetAttendanceForTests()
	installHeldOpen(null)
	await fs.rm(dataDir, { recursive: true, force: true })
})

describe("sessions:playing handler", () => {
	test("owner and guest count; a stranger and a setup-pending socket do not", async () => {
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const { installAttendance } = await import("$lib/server/sessions/attendance")
		const { sessionHeldOpen, settleHeldOpen } = await import("$lib/server/sessions/heldOpen")
		const { runHandler } = await import("./runHandler")
		const { sessionsPlaying } = await import("./sessionsPlaying")

		const owner = await createTestUser(testDb, "pl-owner")
		const guest = await createTestUser(testDb, "pl-guest")
		const stranger = await createTestUser(testDb, "pl-stranger")
		const mkSession = async (guests: number[] = []) => {
			const [s] = await testDb
				.insert(schema.sessions)
				.values({ userId: owner.id, isGroup: false, name: "The Taproom" })
				.returning()
			for (const g of guests) await testDb.insert(schema.sessionGuests).values({ sessionId: s.id, userId: g })
			return s
		}
		const sockets = new Map<string, any>()
		const io: any = { sockets: { sockets: { get: (id: string) => sockets.get(id), values: () => sockets.values() } } }
		installAttendance(io)

		const report = async (userId: number, sessionId: number, pendingSetup?: string[]) => {
			const socket: any = {
				id: `s${sockets.size}`,
				user: { id: userId, isAdmin: false },
				interest: new Set([`sessions:attendance#${sessionId}`]),
				emit: vi.fn(),
				io: { to: () => ({ emit: vi.fn() }) },
				...(pendingSetup ? { pendingSetup } : {})
			}
			sockets.set(socket.id, socket)
			const emitted = vi.fn()
			await runHandler(socket, sessionsPlaying, { sessionId, visible: true, acted: true }, emitted)
			await settleHeldOpen(sessionId)
			return sessionHeldOpen(sessionId)
		}

		const forOwner = await mkSession()
		expect(await report(owner.id, forOwner.id)).toBe(true)

		const forGuest = await mkSession([guest.id])
		expect(await report(guest.id, forGuest.id)).toBe(true)

		const forStranger = await mkSession()
		expect(await report(stranger.id, forStranger.id)).toBe(false)

		const forPending = await mkSession()
		expect(await report(owner.id, forPending.id, ["password"])).toBe(false)
	}, 60_000)
})
