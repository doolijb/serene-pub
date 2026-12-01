/**
 * The owner's turn frame states why nothing starts by itself (tc-1g):
 * `no-turn-order`, `no-auto-advance`, `no-extent`, or `null`. It rides with
 * `sessions:view` for the owner alone, is sent again to the owner after a
 * setting change that can move it, and is on no push. Its cost per view is
 * pinned.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import { coreEvents, register, use } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { startStatementProfile } from "$lib/server/utils/statementProfile"
import { rowOfDecl } from "$lib/server/pipelines/registrations/rows"
import { invalidateRegistrations } from "$lib/server/pipelines/registrations/resolve"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let testDb: TestDb
let dataDir: string

const redacted = vi.fn(async (..._a: unknown[]) => {})
const broadcast = vi.fn(async (..._a: unknown[]) => {})

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return { ...testDbModule(await createTestDb()), getCryptoSecretKey: () => "turn-standstill-test-secret" }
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
vi.mock("$lib/server/annotations/queue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	enqueueLorebookAnnotation: vi.fn(() => {})
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", async (importOriginal) => ({
	...(await importOriginal<object>()),
	emitToUserRedacted: (...a: unknown[]) => redacted(...a),
	broadcastToSessionUsers: (...a: unknown[]) => broadcast(...a)
}))

let n = 0

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-turn-standstill-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb as any)
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const socket = (userId: number, isAdmin = false) =>
	({ id: `s-${userId}`, user: { id: userId, isAdmin }, io: { to: () => ({ emit: () => {} }) } }) as any

async function world(over: Record<string, unknown> = {}) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const owner = await createTestUser(testDb, `standstill-owner-${++n}`)
	const guest = await createTestUser(testDb, `standstill-guest-${n}`)
	const [session] = await testDb
		.insert(schema.sessions)
		.values({ userId: owner.id, isGroup: true, name: `Standstill ${n}`, genreId: "core:genre/story", ...over } as any)
		.returning()
	await testDb.insert(schema.sessionGuests).values({ sessionId: session!.id, userId: guest.id, isPlayer: true })
	return { owner, guest, sessionId: session!.id }
}

/** The `sessions:turnOrder` frame the view sends the viewer, or undefined. */
async function viewFrame(sessionId: number, userId: number) {
	const { sessionsViewHandler } = await import("$lib/server/sockets/sessions")
	const sent: Array<{ event: string; data: any }> = []
	await sessionsViewHandler.handler(socket(userId), { sessionId } as any, (event: string, data: any) => {
		sent.push({ event, data })
	})
	return sent.find((s) => s.event === "sessions:turnOrder")?.data
}

/** Two registrations on Turn order asked on a session whose genre is unknown to the catalogue: a turn order, and no Auto-advance declared. */
async function addTurnOrderTo(sessionId: number) {
	const slugs = (await testDb.select({ slug: schema.pipelineSpecs.slug }).from(schema.pipelineSpecs)).map((r) => r.slug)
	const row = rowOfDecl(register(coreEvents.turnOrderAsked, use(slugs[0]!), { default: true } as any), { kind: "session", sessionId }, "owner")
	await testDb.insert(schema.registrations).values(row)
	invalidateRegistrations()
}

describe("the standstill on the owner's view frame", () => {
	test("a working turn order and Auto-advance: stated, and null", async () => {
		const w = await world()
		expect((await viewFrame(w.sessionId, w.owner.id))?.standstill).toBeNull()
	})

	test("no registration on Turn order asked: no-turn-order", async () => {
		const w = await world({ genreId: "core:genre/not-installed" })
		expect((await viewFrame(w.sessionId, w.owner.id))?.standstill).toBe("no-turn-order")
	})

	test("a turn order but a genre that declares no Auto-advance: no-auto-advance", async () => {
		const w = await world({ genreId: "core:genre/not-installed" })
		await addTurnOrderTo(w.sessionId)
		expect((await viewFrame(w.sessionId, w.owner.id))?.standstill).toBe("no-auto-advance")
	})

	test("Auto-advance on and nothing says how far: no-extent; switched off it is null", async () => {
		const on = await world({ genreFields: { autoAdvance: true, autoAdvanceRuns: "not-an-extent" } })
		expect((await viewFrame(on.sessionId, on.owner.id))?.standstill).toBe("no-extent")
		const off = await world({ genreFields: { autoAdvance: false, autoAdvanceRuns: "not-an-extent" } })
		expect((await viewFrame(off.sessionId, off.owner.id))?.standstill).toBeNull()
	})

	test("a guest's frame has no standstill property, the owner's always has one", async () => {
		const w = await world({ genreId: "core:genre/not-installed" })
		const guest = await viewFrame(w.sessionId, w.guest.id)
		expect(guest).toBeDefined()
		expect("standstill" in guest).toBe(false)
		const owner = await viewFrame(w.sessionId, w.owner.id)
		expect("standstill" in owner).toBe(true)
	})

	test("a push carries no standstill", async () => {
		const w = await world({ genreId: "core:genre/not-installed" })
		const { pushTurnOrder } = await import("./turnOrderPush")
		broadcast.mockClear()
		await pushTurnOrder({ sockets: [] } as any, w.sessionId)
		const frame = broadcast.mock.calls.at(-1)![3] as Record<string, unknown>
		expect("standstill" in frame).toBe(false)
	})
})

describe("sent again to the owner after a change that can move it", () => {
	test("an owner's setting write restates it to the owner alone; a Turn order write does too", async () => {
		const { sessionsUpdateSettingHandler } = await import("$lib/server/sockets/sessionSettings")
		const w = await world({ genreFields: { autoAdvance: true, autoAdvanceRuns: "not-an-extent" } })
		redacted.mockClear()
		const res: any = await sessionsUpdateSettingHandler.handler(
			socket(w.owner.id),
			{ sessionId: w.sessionId, address: { kind: "genre", key: "autoAdvance" }, value: false } as any,
			() => {}
		)
		expect(res.error, res.error).toBeUndefined()
		const sent = redacted.mock.calls.filter((c) => c[2] === "sessions:turnOrder")
		expect(sent).toHaveLength(1)
		expect(sent[0]![1]).toBe(w.owner.id)
		expect((sent[0]![3] as any).standstill).toBeNull()

		redacted.mockClear()
		const form: any = await (await import("./settingsForm")).settingsForm(testDb as any, w.sessionId, { userId: w.owner.id, isAdmin: false })
		const field = form.groups.flatMap((g: any) => g.fields).find((f: any) => f.address.kind === "turnOrderOption")
		const other = field.members.find((m: any) => m.key !== field.inherited)
		const chosen: any = await sessionsUpdateSettingHandler.handler(
			socket(w.owner.id),
			{ sessionId: w.sessionId, address: { kind: "turnOrderOption" }, value: other.key } as any,
			() => {}
		)
		expect(chosen.error, chosen.error).toBeUndefined()
		expect(redacted.mock.calls.filter((c) => c[2] === "sessions:turnOrder")).toHaveLength(1)
		const [row] = await testDb.select({ o: schema.sessions.turnOrderOption }).from(schema.sessions).where(eq(schema.sessions.id, w.sessionId))
		expect(row!.o).toBe(other.key)
	})
})

describe("what the standstill costs a view", () => {
	test("statements the owner's view spends on the standstill, per case (warm)", async () => {
		const { turnOrderViewOf, turnStandstillOf } = await import("./turnOrderPush")
		const plain = await world()
		const [preset] = await testDb
			.insert(schema.sessionPresets)
			.values({ name: `Standstill preset ${n}`, genreId: "core:genre/story" } as any)
			.returning()
		const plainPreset = await world({ presetId: preset!.id })
		const noTurnOrder = await world({ genreId: "core:genre/not-installed" })
		const noAutoAdvance = await world({ genreId: "core:genre/not-installed" })
		await addTurnOrderTo(noAutoAdvance.sessionId)
		const noExtent = await world({ genreFields: { autoAdvance: true, autoAdvanceRuns: "not-an-extent" } })
		const { setRegistrationCacheEnabled } = await import("$lib/server/pipelines/registrations/resolve")
		const { getSessionGenre } = await import("$lib/server/pipelines/entities/sessionGenres")
		// The registrations cache is on in the app and off under Vitest: measured as the app runs.
		setRegistrationCacheEnabled(true)
		const cost: Record<string, number> = {}
		try {
			for (const [name, w] of Object.entries({ plain, plainPreset, noTurnOrder, noAutoAdvance, noExtent })) {
				// The view hands over the genre and the session row it has already read (the row with the order), so the reading is measured with both in hand.
				const held = (await turnOrderViewOf(w.sessionId))!
				const genre = await getSessionGenre(testDb as any, held.session.genreId!)
				await turnStandstillOf(w.sessionId, { genre, session: held.session })
				const profile = startStatementProfile(testDb)
				await turnStandstillOf(w.sessionId, { genre, session: held.session })
				cost[name] = profile.stop()[0]?.count ?? 0
			}
		} finally {
			setRegistrationCacheEnabled(false)
		}
		console.log("STANDSTILL STATEMENTS", JSON.stringify(cost))
		// The registrations are always resolved (their session row, a cache hit past it); the rest is in hand. Only a preset's layer is read, and only with a preset.
		expect(cost).toEqual({ plain: 1, plainPreset: 2, noTurnOrder: 1, noAutoAdvance: 1, noExtent: 2 })
	})
})
