/**
 * 🚧 Story channels as a list (cpl-C; G3A, CP1): a genre that declares a
 * second story channel (a test fixture only; nothing shipped does) keeps a
 * round, seats and a replay for that lane beside `main`'s.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import { sessionEvents, type TurnOrderV1 } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 120_000 })

const FIXTURE_GENRE = "test:genre/two-story-lanes"

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "story-lanes-int-test-secret" }
})
vi.mock("@serene-pub/sdk", async (importOriginal) => {
	const real = await importOriginal<typeof import("@serene-pub/sdk")>()
	return {
		...real,
		getGenre: (id: string) =>
			id === "test:genre/two-story-lanes"
				? ({ id, shape: { channels: [{ slug: "main" }, { slug: "side", lore: "story" }, { slug: "notes" }] } } as any)
				: real.getGenre(id)
	}
})
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (orig) => {
	const real = (await orig()) as Record<string, unknown>
	return {
		...real,
		getSessionGenre: async (_db: unknown, genreId: string) =>
			genreId === "test:genre/two-story-lanes"
				? { genreId, name: "Two story lanes", shape: { channels: [{ slug: "main" }, { slug: "side", lore: "story" }] } }
				: (real.getSessionGenre as (...a: unknown[]) => unknown)(_db, genreId),
		sessionGenreAvailable: async () => ({ available: true })
	}
})
vi.mock("$lib/server/embedding/vectorizationQueue", () => ({
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {}
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

/** Every event the runtime was asked to emit, in order. */
const emitted = vi.hoisted(() => [] as Array<{ event: string; payload: any }>)
vi.mock("$lib/server/pipelines/runtime/sessionEvents", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/pipelines/runtime/sessionEvents")>()
	return {
		...real,
		emitSessionEvent: async (_db: unknown, opts: any) => {
			emitted.push({ event: opts.event, payload: opts.payload })
		}
	}
})

let db: TestDb
let dataDir: string
let ownerId: number

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-c-lanes-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "story-lanes-owner")).id
}, 120_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

const A = "character:1"
const B = "character:2"
type Entry = { ref: string; channel?: string }

const orderOf = (entries: Entry[], candidates: string[] = []): TurnOrderV1 => ({
	v: 1,
	order: entries.map((e) => ({ ref: e.ref, ...(e.channel ? { channel: e.channel } : {}), via: "strategy" })) as any,
	candidates: candidates.map((ref) => ({ ref })) as any,
	basedOnAt: Date.now(),
	computedAt: Date.now(),
	runId: null,
	event: null,
	strategy: null
})

async function makeSession(genreId: string | null, order?: TurnOrderV1): Promise<number> {
	const [s] = await db
		.insert(schema.sessions)
		.values({ userId: ownerId, name: "Lanes", isGroup: false, ...(genreId ? { genreId } : {}) } as any)
		.returning({ id: schema.sessions.id })
	if (order) await (await import("$lib/server/sessions/turnOrder")).writeTurnOrder(db as any, s!.id, order)
	return s!.id
}

/** Insert a line and note it landed, as the host does; returns the moments it emitted. */
async function land(sessionId: number, channel: string, speaker: string, extra: Record<string, unknown> = {}) {
	const [msg] = await db
		.insert(schema.sessionMessages)
		.values({ sessionId, role: "assistant", content: "Line.", channel, metadata: { speaker, ...extra } } as any)
		.returning({ id: schema.sessionMessages.id })
	emitted.length = 0
	const { noteLineLanded } = await import("./moments")
	await noteLineLanded(db as any, { sessionId, userId: ownerId, messageId: msg!.id })
	return {
		id: msg!.id,
		turnEnded: emitted.filter((e) => e.event === sessionEvents.turnEnded).map((e) => e.payload),
		roundEnded: emitted.filter((e) => e.event === sessionEvents.roundEnded).map((e) => e.payload)
	}
}

async function tallyOf(sessionId: number): Promise<any> {
	const [row] = await db.select({ t: schema.sessions.turnTally }).from(schema.sessions).where(eq(schema.sessions.id, sessionId))
	return row?.t ?? null
}

describe("story lanes", () => {
	it("(a) main and side keep two independent round counts", async () => {
		const id = await makeSession(FIXTURE_GENRE, orderOf([{ ref: A, channel: "main" }, { ref: A, channel: "side" }], [A]))
		const first = await land(id, "main", A)
		expect(first.roundEnded.map((p) => [p.lane, p.round])).toEqual([["main", 1]])
		const second = await land(id, "side", A)
		expect(second.roundEnded.map((p) => [p.lane, p.round])).toEqual([["side", 1]])
		await land(id, "main", A)
		const t = await tallyOf(id)
		expect(t.lanes.main.round).toBe(3)
		expect(t.lanes.side.round).toBe(2)
		expect(t.lanes.main.turn).toBe(2)
		expect(t.lanes.side.turn).toBe(1)
	})

	it("(b) the seats that close a round on side are the entries naming it", async () => {
		const table: Array<{ name: string; order: Entry[]; candidates: string[]; speakers: string[]; ends: boolean[] }> = [
			{ name: "a candidate alone does not hold side open", order: [{ ref: A, channel: "side" }], candidates: [B], speakers: [A], ends: [true] },
			{ name: "two side entries need both", order: [{ ref: A, channel: "side" }, { ref: B, channel: "side" }], candidates: [], speakers: [A, B], ends: [false, true] },
			{ name: "a main entry does not hold side open", order: [{ ref: B, channel: "main" }, { ref: A, channel: "side" }], candidates: [B], speakers: [A], ends: [true] },
			{ name: "an entry with no channel is main's", order: [{ ref: B }, { ref: A, channel: "side" }], candidates: [], speakers: [A], ends: [true] }
		]
		for (const row of table) {
			const id = await makeSession(FIXTURE_GENRE, orderOf(row.order, row.candidates))
			const ended: boolean[] = []
			for (const who of row.speakers) ended.push((await land(id, "side", who)).roundEnded.length > 0)
			expect(ended, row.name).toEqual(row.ends)
		}
	})

	it("(c) a stored side lane with no round starts its first round on its first line", async () => {
		const id = await makeSession(FIXTURE_GENRE, orderOf([{ ref: A, channel: "side" }, { ref: B, channel: "side" }]))
		const { writeLaneTally } = await import("./turnTally")
		await writeLaneTally(db as any, id, "side", {
			turn: 5,
			lastMessageId: 0,
			lastSpeaker: B,
			turnsBy: { [A]: 3, [B]: 2 },
			spoke: [A, B],
			persons: []
		})
		const step = await land(id, "side", A)
		expect(step.roundEnded).toEqual([])
		expect(step.turnEnded[0].round).toBe(1)
		expect(step.turnEnded[0].turnsBy).toEqual({ [A]: 1 })
		const side = (await tallyOf(id)).lanes.side
		expect(side).toMatchObject({ round: 1, turnsBy: { [A]: 1 }, spoke: [A], persons: [] })
	})

	it("(d) the published values carry each story channel's round", async () => {
		const { publishedValues } = await import("$lib/server/pipelines/entities/publishedValues")
		const id = await makeSession(FIXTURE_GENRE, orderOf([{ ref: A, channel: "main" }, { ref: A, channel: "side" }], [A]))
		await land(id, "main", A)
		await land(id, "side", A)
		await land(id, "side", A)
		const two = (await publishedValues(db as any, id)).session
		expect(two.rounds).toEqual({ main: 2, side: 3 })
		expect(two.round).toBe(two.rounds.main)

		const story = await makeSession(null, orderOf([], [A]))
		await land(story, "main", A)
		const one = (await publishedValues(db as any, story)).session
		expect(one.rounds).toEqual({ main: one.round })
		expect(one.round).toBe(2)
	})

	it("(e) replaying side returns side's lines and the stored side tally", async () => {
		const id = await makeSession(FIXTURE_GENRE, orderOf([{ ref: A, channel: "side" }, { ref: B, channel: "side" }]))
		const ids: number[] = []
		for (const [ch, who] of [["side", A], ["main", B], ["side", B], ["side", A]] as const) ids.push((await land(id, ch, who)).id)
		const { replayStoryLane } = await import("./moments")
		const replay = await replayStoryLane(db as any, id, "side")
		expect(replay.lines.map((l) => l.id)).toEqual([ids[0], ids[2], ids[3]])
		expect(replay.lines.map((l) => l.round)).toEqual([1, 1, 2])
		expect(replay.tally).toEqual((await tallyOf(id)).lanes.side)
	})

	it("(f) a passed turn on a side entry marks side's turnsBy, not main's", async () => {
		const { writeLaneTally } = await import("./turnTally")
		const id = await makeSession(FIXTURE_GENRE)
		const entry = { ref: A, channel: "side", via: "plan" }
		const order = { ...orderOf([]), order: [entry] } as any
		await (await import("$lib/server/sessions/turnOrder")).writeTurnOrder(db as any, id, order)
		await db
			.insert(schema.sessionMessages)
			.values({
				sessionId: id,
				role: "assistant",
				content: "Plan.",
				channel: "main",
				metadata: { turnPlan: { turns: [A], waits: [A] } }
			} as any)
		const lane = (turn: number) => ({ turn, lastMessageId: 1, lastSpeaker: B, turnsBy: {}, spoke: [], persons: [], round: 1 })
		await writeLaneTally(db as any, id, "main", lane(1))
		await writeLaneTally(db as any, id, "side", lane(1))
		const { skipWaitingTurn } = await import("$lib/server/sessions/turnPlan")
		const next = await skipWaitingTurn(db as any, id, A)
		expect(next).not.toBeNull()
		const t = await tallyOf(id)
		expect(t.lanes.side.turnsBy).toEqual({ [A]: 1 })
		expect(t.lanes.main.turnsBy).toEqual({})
	})

	it("(g) turn-ended on a side line carries its lane and round", async () => {
		const id = await makeSession(FIXTURE_GENRE, orderOf([{ ref: A, channel: "side" }, { ref: B, channel: "side" }]))
		const step = await land(id, "side", A)
		expect(step.turnEnded).toHaveLength(1)
		expect(step.turnEnded[0]).toMatchObject({ lane: "side", turn: 1, round: 1 })
	})

	it("a lane that is not a story channel keeps no round", async () => {
		const id = await makeSession(FIXTURE_GENRE, orderOf([{ ref: A, channel: "main" }], [A]))
		const step = await land(id, "notes", A)
		expect(step.turnEnded[0].round).toBeUndefined()
		expect((await tallyOf(id)).lanes.notes.round).toBeUndefined()
	})
})
