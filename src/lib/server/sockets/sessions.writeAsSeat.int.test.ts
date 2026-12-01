/**
 * 🚧 A line sent from a chosen seat (owner ruling 2026-11-18, SP1): the send
 * door takes `seatRef` and asks `maySpeakAsSeat`; every refusal is one
 * sentence of `WRITE_AS_REFUSALS` and writes nothing.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { WRITE_AS_REFUSALS as W } from "$lib/server/sessions/seatName"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return {
		...testDbModule(await createTestDb()),
		getCryptoSecretKey: () => "write-as-seat-test-secret"
	}
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))
vi.mock("$lib/server/embedding/vectorizationQueue", () => ({
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {},
	autoEnqueueLorebook: async () => {},
	autoEnqueueCharacter: async () => {}
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))
vi.mock("../utils/runReply", () => ({ runReply: async () => ({ ok: true }) }))

let n = 0

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-writeasseat-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb as any)
	await import("$lib/server/pipelines/config/variableLayoutsView")
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const socket = (userId: number) =>
	({
		id: `s-${userId}`,
		user: { id: userId, isAdmin: false },
		io: { to: () => ({ emit: () => {} }) }
	}) as any

const user = async (label: string) => {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	return createTestUser(testDb, `${label}-${++n}`)
}

async function table() {
	const owner = await user("was-owner")
	const guest = await user("was-guest")
	const other = await user("was-other")
	const [session] = await testDb
		.insert(schema.sessions)
		.values({ userId: owner.id, isGroup: true } as any)
		.returning()
	const sessionId = session!.id
	await testDb.insert(schema.sessionGuests).values([
		{ sessionId, userId: guest.id, isPlayer: true },
		{ sessionId, userId: other.id, isPlayer: true }
	])
	return { owner, guest, other, sessionId }
}

const rowsOf = (sessionId: number) =>
	testDb
		.select()
		.from(schema.sessionMessages)
		.where(eq(schema.sessionMessages.sessionId, sessionId))

async function sendBySeat(userId: number, sessionId: number, seatRef: string) {
	const { sessionMessagesSendPersonaMessageHandler } = await import(
		"$lib/server/sockets/sessions"
	)
	return (await sessionMessagesSendPersonaMessageHandler.handler(
		socket(userId),
		{ sessionId, seatRef, content: "A line." } as any,
		() => {}
	)) as Sockets.SessionMessages.SendPersonaMessage.Response
}

/** The send must be refused with `sentence` and leave the transcript as it was. */
async function refusedWith(userId: number, sessionId: number, seatRef: string, sentence: string) {
	const before = (await rowsOf(sessionId)).length
	const res = await sendBySeat(userId, sessionId, seatRef)
	expect(res.refused).toBe(sentence)
	expect(await rowsOf(sessionId)).toHaveLength(before)
}

describe("the send door, by seat", () => {
	test("another person's seat is refused: notYours", async () => {
		const t = await table()
		const [seat] = await testDb
			.insert(schema.sessionPersonas)
			.values({ sessionId: t.sessionId, userId: t.other.id, seatName: "Cedar", position: 0 })
			.returning()
		await refusedWith(t.guest.id, t.sessionId, `player-seat:${seat!.id}`, W.notYours)
	})

	test("the caller's benched seat is refused: benched", async () => {
		const t = await table()
		const [seat] = await testDb
			.insert(schema.sessionPersonas)
			.values({
				sessionId: t.sessionId,
				userId: t.guest.id,
				seatName: "Ash",
				position: 0,
				isActive: false
			})
			.returning()
		await refusedWith(t.guest.id, t.sessionId, `player-seat:${seat!.id}`, W.benched)
	})

	test("a seat of another session is refused: notHere", async () => {
		const t = await table()
		const t2 = await table()
		const [seat] = await testDb
			.insert(schema.sessionPersonas)
			.values({ sessionId: t2.sessionId, userId: t.guest.id, seatName: "Elm", position: 0 })
			.returning()
		await refusedWith(t.guest.id, t.sessionId, `player-seat:${seat!.id}`, W.notHere)
	})

	test("a ref that is not a player seat is refused: notASeat", async () => {
		const t = await table()
		const [c] = await testDb
			.insert(schema.characters)
			.values({ userId: t.guest.id, name: "Mine", description: "" })
			.returning()
		await refusedWith(t.guest.id, t.sessionId, `character:${c!.id}`, W.notASeat)
	})

	test("a seat of the caller's on a card neither they nor the session's owner own is refused: notYours", async () => {
		const t = await table()
		const [c] = await testDb
			.insert(schema.characters)
			.values({ userId: t.other.id, name: "Stolen", description: "" })
			.returning()
		const [seat] = await testDb
			.insert(schema.sessionPersonas)
			.values({ sessionId: t.sessionId, userId: t.guest.id, personaId: c!.id, position: 0 })
			.returning()
		await refusedWith(t.guest.id, t.sessionId, `player-seat:${seat!.id}`, W.notYours)
	})
})

describe("a handed-over card-less seat", () => {
	test("a named card-less seat of the caller is accepted by seat reference; a nameless seat of the caller's is refused: nameless", async () => {
		const t = await table()
		const [named] = await testDb
			.insert(schema.sessionPersonas)
			.values({ sessionId: t.sessionId, userId: t.guest.id, seatName: "Quill", position: 0 })
			.returning()
		const res = await sendBySeat(t.guest.id, t.sessionId, `player-seat:${named!.id}`)
		expect(res.refused).toBeUndefined()
		const [bare] = await testDb
			.insert(schema.sessionPersonas)
			.values({ sessionId: t.sessionId, userId: t.guest.id, position: 1 })
			.returning()
		const { WRITE_AS_REFUSALS } = await import("$lib/server/sessions/seatName")
		await refusedWith(t.guest.id, t.sessionId, `player-seat:${bare!.id}`, WRITE_AS_REFUSALS.nameless)
	})
})

describe("the member-form switch off", () => {
	test("a carded seat sent by seat is stored as its card's line, never stamped card-less", async () => {
		const { memberFormSwitch } = await import("$lib/server/state/memberForm")
		const t = await table()
		const [c] = await testDb
			.insert(schema.characters)
			.values({ userId: t.guest.id, name: "Mine", description: "" })
			.returning()
		const [seat] = await testDb
			.insert(schema.sessionPersonas)
			.values({ sessionId: t.sessionId, userId: t.guest.id, personaId: c!.id, position: 0 })
			.returning()
		memberFormSwitch.on = false
		try {
			const res = await sendBySeat(t.guest.id, t.sessionId, `player-seat:${seat!.id}`)
			expect(res.refused).toBeUndefined()
		} finally {
			memberFormSwitch.on = true
		}
		const rows = (await rowsOf(t.sessionId)).filter((r) => r.role === "user")
		expect(rows).toHaveLength(1)
		expect(rows[0]!.personaId).toBe(c!.id)
		expect((rows[0]!.metadata as any)?.speaker ?? null).toBeNull()
	})
})
