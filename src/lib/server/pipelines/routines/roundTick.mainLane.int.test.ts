/**
 * 🚧 **Only `main` moves the clock automatically** (cpl-D1; CP9, owner
 * 2026-11-20: "Only main moves it automatically. Pipelines via routines, events
 * etc can still move the clock too."). *Each round moves the clock* registers on
 * `round-ended` with `when: { on: 'event.lane', equals: 'main' }`: a round that
 * ended on another story lane (`side`) runs no tick and moves no clock; a round
 * that ended on `main` runs it. The round worth is the mocked binding's, as in
 * `roundTick.int.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { ok, reads } from "@serene-pub/sdk"
import type * as C from "@serene-pub/contracts"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/pipelines/runtime/roundWorth", async (orig) => ({
	...(await orig<typeof import("$lib/server/pipelines/runtime/roundWorth")>()),
	roundWorthBindings: () => ({
		"core:query/round-worth@1": reads<typeof C.roundWorth>(
			async () =>
				ok({
					main: { minutes: 5, step: { by: 5, unit: "minutes" as const } },
					minutes: 5,
					step: { by: 5, unit: "minutes" as const }
				}),
			{ ports: ["scope"] }
		)
	})
}))
vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "round-tick-main-lane-test-secret" }
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))
vi.mock("$lib/server/embedding/vectorizationQueue", () => ({
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {}
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

const ROUND_TICK = "core:spec/round-tick"
const ROUND_ENDED = "core:event/round-ended@1"

let ownerId: number
let n = 0
const quietIo = () => ({
	sockets: {
		adapter: { rooms: { get: () => undefined } },
		sockets: { get: () => undefined, values: () => [].values() }
	},
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number) => ({ user: { id: uid, isAdmin: false }, io: quietIo() }) as any
async function settle() {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-round-tick-main-lane-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "round-tick-main-lane-owner")).id
}, 180_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

/** A Story · Living session with its own clock at Year 412, month 3, day 5, 09:00, and one landed line. */
async function living() {
	const name = `main-lane-${++n}`
	const [book] = await db
		.insert(schema.lorebooks)
		.values({ userId: ownerId, name: `The Mill ${name}` })
		.returning()
	const [p] = await db
		.select({ id: schema.sessionPresets.id })
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.seedKey, "core-story-living"))
	const [c] = await db
		.insert(schema.characters)
		.values({ userId: ownerId, name: `Maren ${name}`, description: "A miller.", isPersona: false })
		.returning()
	const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsCreateHandler.handler(
		fakeSocket(ownerId),
		{
			session: { name, presetId: p!.id },
			characterIds: [c!.id],
			personaIds: [],
			characterPositions: {},
			tags: []
		} as any,
		() => {}
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
	const sessionId = res.session.id as number
	await db
		.update(schema.sessions)
		.set({
			lorebookId: book!.id,
			storyClockYear: 412,
			storyClockMonth: 3,
			storyClockDay: 5,
			storyClockHour: 9,
			storyClockMinute: 0
		})
		.where(eq(schema.sessions.id, sessionId))
	const { insertLegacy } = await import("$lib/server/messages/store")
	const line = await insertLegacy(db as any, {
		sessionId,
		role: "assistant",
		content: "They walk on.",
		channel: "main",
		characterId: c!.id
	} as any)
	return { sessionId, messageId: line.id }
}

async function roundEnded(sessionId: number, messageId: number, lane: string) {
	const { emitSessionEvent } = await import("$lib/server/pipelines/runtime/sessionEvents")
	await emitSessionEvent(db as any, {
		sessionId,
		userId: ownerId,
		event: ROUND_ENDED,
		payload: { sessionId, messageId, lane, turn: 1, round: 1, speakers: [] },
		wait: true
	})
	await settle()
}

const minuteOf = async (sessionId: number) =>
	(
		await db
			.select({ minute: schema.sessions.storyClockMinute, hour: schema.sessions.storyClockHour })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, sessionId))
	)[0]!

/** The tick's runs that ran: a registration whose `when` does not hold leaves a halt receipt, never a run. */
const tickRuns = (sessionId: number) =>
	db
		.select({ outcome: schema.pipelineRuns.outcome })
		.from(schema.pipelineRuns)
		.where(
			and(
				eq(schema.pipelineRuns.sessionId, sessionId),
				eq(schema.pipelineRuns.specSlug, ROUND_TICK),
				eq(schema.pipelineRuns.outcome, "ok")
			)
		)

describe("the round tick runs for main's rounds only", () => {
	it("the effective registration carries when: event.lane equals main", async () => {
		const { sessionId } = await living()
		const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const resolved = await effectiveRegistrations(db as never, sessionId)
		const ticks = resolved!.effective.filter((r) => r.pipeline === ROUND_TICK)
		expect(ticks).toHaveLength(1)
		expect(ticks[0]!.when).toEqual({ on: "event.lane", equals: "main" })
	})

	it("a round that ended on side runs no tick and moves no clock", async () => {
		const { sessionId, messageId } = await living()
		const before = (await tickRuns(sessionId)).length
		await roundEnded(sessionId, messageId, "side")
		expect(await tickRuns(sessionId)).toHaveLength(before)
		expect(await minuteOf(sessionId)).toEqual({ hour: 9, minute: 0 })
	})

	it("a round that ended on main runs the tick and moves the clock", async () => {
		const { sessionId, messageId } = await living()
		const before = (await tickRuns(sessionId)).length
		await roundEnded(sessionId, messageId, "main")
		expect(await tickRuns(sessionId)).toHaveLength(before + 1)
		expect(await minuteOf(sessionId)).toEqual({ hour: 9, minute: 5 })
	})
})
