/**
 * The session's turn order option (`sessions.turn_order_option`).
 *
 * Claims: `setTurnOrderOption` accepts `null` always and a key only when it is
 * one of the session's effective registrations on the Turn order asked event,
 * refusing any other with a sentence and no write; a branch copies its
 * parent's option; a create carrying a key that is no option starts on the
 * default (null).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import { coreEvents, register, use } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { insertLegacyMany } from "$lib/server/messages/store"
import { rowOfDecl } from "$lib/server/pipelines/registrations/rows"
import { invalidateRegistrations } from "$lib/server/pipelines/registrations/resolve"
import { setTurnOrderOption } from "./settings"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string
let ownerId: number

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "turn-order-option-test-secret" }
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))
vi.mock("$lib/server/embedding/vectorizationQueue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {},
	autoEnqueueLorebook: async () => {}
}))
vi.mock("$lib/server/annotations/queue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	enqueueLorebookAnnotation: vi.fn(() => {})
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

const fakeSocket = (uid: number) =>
	({
		user: { id: uid, isAdmin: false },
		io: {
			sockets: {
				adapter: { rooms: { get: () => undefined } },
				sockets: { get: () => undefined, values: () => [].values() }
			},
			to: () => ({ emit: () => {} })
		}
	}) as any

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-turn-order-option-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import(
		"$lib/server/pipelines/boot/bootstrap"
	)
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "turn-order-option")).id
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

let n = 0
async function newSession() {
	const [row] = await db
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: false, name: `Run ${++n}` })
		.returning()
	return row!
}

const optionOf = async (id: number) =>
	(
		await db
			.select({ o: schema.sessions.turnOrderOption })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, id))
	)[0]!.o

describe("setTurnOrderOption", () => {
	it("a session with no registration on the event: a key is refused, null is allowed", async () => {
		const s = await newSession()
		const refused = await setTurnOrderOption(db as any, s.id, "anything")
		expect(refused.error).toBe("That turn order is not offered in this session.")
		expect(await optionOf(s.id)).toBeNull()
		expect(await setTurnOrderOption(db as any, s.id, null)).toEqual({})
		expect(
			await setTurnOrderOption(db as any, 987654, null)
		).toHaveProperty("error")
	})

	it("two registrations on the event: each key is accepted and written, a third is refused", async () => {
		const s = await newSession()
		const slugs = (
			await db
				.select({ slug: schema.pipelineSpecs.slug })
				.from(schema.pipelineSpecs)
		)
			.map((r) => r.slug)
			.slice(0, 2)
		expect(slugs).toHaveLength(2)
		const rows = slugs.map((slug, i) =>
			rowOfDecl(
				register(coreEvents.turnOrderAsked, use(slug), {
					label: `Option ${i}`
				}),
				{ kind: "session", sessionId: s.id },
				"owner"
			)
		)
		await db.insert(schema.registrations).values(rows)
		invalidateRegistrations()
		for (const row of rows) {
			expect(await setTurnOrderOption(db as any, s.id, row.key)).toEqual(
				{}
			)
			expect(await optionOf(s.id)).toBe(row.key)
		}
		const keep = await optionOf(s.id)
		const refused = await setTurnOrderOption(db as any, s.id, "third")
		expect(refused.error).toBe("That turn order is not offered in this session.")
		expect(await optionOf(s.id)).toBe(keep)
		expect(await setTurnOrderOption(db as any, s.id, null)).toEqual({})
		expect(await optionOf(s.id)).toBeNull()
	})
})

describe("the copy and the create", () => {
	it("a branch keeps its parent's turn order option", async () => {
		const s = await newSession()
		await db
			.update(schema.sessions)
			.set({ turnOrderOption: "kept-key" })
			.where(eq(schema.sessions.id, s.id))
		const rows = await insertLegacyMany(db as any, [
			{
				sessionId: s.id,
				userId: ownerId,
				characterId: null,
				personaId: null,
				role: "user",
				content: "Hello"
			}
		])
		const { branchSession } = await import("$lib/server/sessions/branch")
		const branch = await branchSession(db as any, {
			sessionId: s.id,
			fromMessageId: rows[rows.length - 1]!.id
		})
		expect(branch.id).not.toBe(s.id)
		expect(await optionOf(branch.id)).toBe("kept-key")
	})

	it("a create carrying a key that is no option starts on the default", async () => {
		const { sessionsCreateHandler } = await import(
			"$lib/server/sockets/sessions"
		)
		const res: any = await sessionsCreateHandler.handler(
			fakeSocket(ownerId),
			{
				session: {
					name: "Asked",
					genreId: "core:genre/story",
					turnOrderOption: "not-an-option"
				},
				characterIds: [],
				personaIds: [],
				characterPositions: {},
				tags: []
			} as any,
			() => {}
		)
		expect(res?.error, res?.error).toBeUndefined()
		expect(await optionOf(res.session.id)).toBeNull()
	})
})
