/**
 * 🚧 **Scene boundaries per story lane** (cpl-D1; G3A: "Several story
 * channels, each with its own scenes and rounds"; CP9).
 *
 * The genre here is a fixture only: `main` and a second story channel, `side`,
 * and `notes`, which is no story channel. Rows are written straight (no model);
 * every line is a person's, so each line closes its own round on its lane.
 * `sceneBoundariesOf` walks each story lane with that lane's own rounds, each
 * boundary names its lane, `main`'s come first, the lanes share one budget, the
 * opening is `main`'s alone, an *End scene here* binds to its own lane's next
 * line, and the scenes routine's outlet defaults a cue's lane to the lane of the
 * line it is placed at.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { asc, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { historyValues } from "$lib/server/pipelines/testing/fixtures"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 })

const GENRE = "test:genre/scene-story-lanes"
const SHAPE = {
	channels: [{ slug: "main" }, { slug: "side", lore: "story" }, { slug: "notes" }],
	scenes: { mode: "suggested" }
}
const SHAPE_FIRST = { ...SHAPE, scenes: { mode: "suggested", first: true } }
let shapeNow: unknown = SHAPE

let testDb: TestDb
let dataDir: string
let ownerId: number

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "scene-story-lanes-test-secret" }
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
	autoEnqueueLorebook: async () => {}
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (orig) => {
	const real = (await orig()) as Record<string, any>
	return {
		...real,
		getSessionGenre: async (db: unknown, genreId: string) =>
			genreId === "test:genre/scene-story-lanes"
				? { genreId, name: "Scene story lanes", shape: shapeNow }
				: real.getSessionGenre(db, genreId)
	}
})
vi.mock("@serene-pub/sdk", async (importOriginal) => {
	const real = await importOriginal<typeof import("@serene-pub/sdk")>()
	return {
		...real,
		getGenre: (id: string) =>
			id === "test:genre/scene-story-lanes"
				? { id, name: "Scene story lanes", history: undefined, shape: shapeNow }
				: real.getGenre(id)
	}
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-scene-story-lanes-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(testDb, "scene-story-lanes-owner")).id
}, 240_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

let seq = 0
/** A book and a session on Year 5 Mo 1 Day 2, on the fixture genre. */
async function makeWorld(shape: unknown = SHAPE) {
	shapeNow = shape
	const [lorebook] = await testDb
		.insert(schema.lorebooks)
		.values({ name: `Scene Story Lanes Book ${++seq}`, userId: ownerId })
		.returning()
	await testDb
		.insert(schema.lorebookEntries)
		.values(historyValues([{ lorebookId: lorebook!.id, year: 5, month: 1, day: 2 }]))
	const [session] = await testDb
		.insert(schema.sessions)
		.values({
			userId: ownerId,
			isGroup: false,
			lorebookId: lorebook!.id,
			genreId: GENRE,
			storyClockYear: 5,
			storyClockMonth: 1,
			storyClockDay: 2,
			metadata: { scenes: { mode: "suggested" } }
		} as any)
		.returning()
	return session!
}

async function say(sessionId: number, channel: string, content: string) {
	const { insertLegacy } = await import("$lib/server/messages/store")
	return insertLegacy(testDb as any, { sessionId, role: "user", content, channel } as any)
}

async function setDay(sessionId: number, day: number) {
	await testDb.update(schema.sessions).set({ storyClockDay: day }).where(eq(schema.sessions.id, sessionId))
}

/** The walk, wide (so a young session's whole past is in the window). */
async function walk(sessionId: number, opts: { depth?: number; every?: number } = {}) {
	const { sceneBoundariesOf } = await import("./boundaryWatcher")
	return sceneBoundariesOf(testDb as any, sessionId, { depth: opts.depth ?? 2, every: opts.every ?? 40 })
}

const cuesOf = (sessionId: number) =>
	testDb.select().from(schema.sceneCues).where(eq(schema.sceneCues.sessionId, sessionId)).orderBy(asc(schema.sceneCues.id))

describe("the walk, per story lane", () => {
	test("1. side's boundary comes from side's rounds; main's are what a session without side lines gets", async () => {
		// Interleaved: a day crossed on a side line (s2) and on a main line (m2).
		const w = await makeWorld()
		const m1 = await say(w.id, "main", "Main one.")
		await say(w.id, "side", "Side one.")
		await setDay(w.id, 3)
		const s2 = await say(w.id, "side", "Side two, a day on.")
		const m2 = await say(w.id, "main", "Main two, a day on.")
		// Side holds two rounds only: s2 is not yet old enough on its lane.
		const m3 = await say(w.id, "main", "Main three.")
		const m4 = await say(w.id, "main", "Main four.")
		const early = await walk(w.id)
		expect(early.boundaries.filter((b) => b.channel === "side")).toEqual([])
		await say(w.id, "side", "Side three.")
		const { boundaries } = await walk(w.id)
		expect(boundaries.filter((b) => b.channel === "side")).toEqual([
			{ at: s2.id, trigger: "dayCrossed", reason: "the day changed", channel: "side" }
		])

		// The reference: the same main lines, no side lines.
		const ref = await makeWorld()
		const r1 = await say(ref.id, "main", "Main one.")
		await setDay(ref.id, 3)
		const r2 = await say(ref.id, "main", "Main two, a day on.")
		const r3 = await say(ref.id, "main", "Main three.")
		const r4 = await say(ref.id, "main", "Main four.")
		const refMain = (await walk(ref.id)).boundaries
		const mainLines = [m1.id, m2.id, m3.id, m4.id]
		const refLines = [r1.id, r2.id, r3.id, r4.id]
		const shape = (list: typeof refMain, lines: number[]) =>
			list.map((b) => [lines.indexOf(b.at), b.trigger, b.reason, b.channel])
		const mainOnly = boundaries.filter((b) => b.channel === "main")
		expect(shape(mainOnly, mainLines)).toEqual(shape(refMain, refLines))
		expect(mainOnly.length).toBeGreaterThan(0)
		expect(refMain.every((b) => b.channel === "main")).toBe(true)
		// `main`'s come first.
		expect(boundaries.map((b) => b.channel)).toEqual([...mainOnly.map(() => "main"), "side"])
	})

	test("2. notes, which is no story channel, yields nothing", async () => {
		const w = await makeWorld()
		await say(w.id, "notes", "Note one.")
		await setDay(w.id, 3)
		await say(w.id, "notes", "Note two.")
		await say(w.id, "notes", "Note three.")
		await say(w.id, "notes", "Note four.")
		expect((await walk(w.id)).boundaries).toEqual([])
	})

	test("3. the opening boundary fires on main, never on side", async () => {
		const w = await makeWorld(SHAPE_FIRST)
		for (const channel of ["side", "main"])
			for (let i = 1; i <= 4; i++) await say(w.id, channel, `${channel} ${i}.`)
		const { boundaries } = await walk(w.id)
		const openings = boundaries.filter((b) => b.trigger === "opening")
		expect(openings).toHaveLength(1)
		expect(openings[0]!.channel).toBe("main")
	})

	test("4. the lanes share one budget of boundaries per run", async () => {
		const w = await makeWorld()
		// Twenty lines, each on a new day: sixteen candidates across both lanes.
		let day = 2
		for (let i = 1; i <= 10; i++)
			for (const channel of ["main", "side"]) {
				await setDay(w.id, ++day)
				await say(w.id, channel, `${channel} ${i}.`)
			}
		const { boundaries } = await walk(w.id)
		expect(boundaries).toHaveLength(12)
		expect(boundaries.slice(0, 8).every((b) => b.channel === "main")).toBe(true)
		expect(boundaries.slice(8).every((b) => b.channel === "side")).toBe(true)
	})
})

describe("End scene here, per lane", () => {
	test("5. the pending cue on side binds to side's next line; a main line in between does not take it", async () => {
		const { followEndedScene, watchSceneBoundaries } = await import("./boundaryWatcher")
		const { openScene } = await import("./liveScenes")
		const w = await makeWorld()
		const s1 = await say(w.id, "side", "Side one.")
		await openScene(testDb as any, { sessionId: w.id, userId: ownerId, channel: "side", atMessageId: s1.id })
		const s2 = await say(w.id, "side", "Side two.")
		await followEndedScene(testDb as any, { sessionId: w.id, channel: "side", endedAt: s2.id, userId: ownerId })
		expect(await cuesOf(w.id)).toMatchObject([{ channel: "side", trigger: "endedHere", state: "pending", atMessageId: null }])

		const m1 = await say(w.id, "main", "Main between.")
		expect(await watchSceneBoundaries(testDb as any, { sessionId: w.id, messageId: m1.id })).toBeNull()
		expect(await cuesOf(w.id)).toMatchObject([{ channel: "side", state: "pending", atMessageId: null }])

		const s3 = await say(w.id, "side", "Side three.")
		expect(await watchSceneBoundaries(testDb as any, { sessionId: w.id, messageId: s3.id })).toMatchObject({
			channel: "side",
			outcome: "suggested",
			triggers: ["endedHere"],
			messageId: s3.id
		})
		expect(await cuesOf(w.id)).toMatchObject([{ channel: "side", state: "open", atMessageId: s3.id }])
	})
})

describe("the cue default, through the host's outlet", () => {
	const OUTLET = { key: "place", definitionId: "core:outlet/propose-scene-cue" }
	const commit = async (sessionId: number, payload: Record<string, unknown>) => {
		const { createHost } = await import("$lib/server/pipelines/runtime/host")
		const h = createHost(testDb as any, { sessionId })
		return (await h.commit!(payload, OUTLET as any)) as {
			written?: boolean
			halt?: string
			cue?: { outcome: string; note?: string }
		}
	}

	test("6. no channel: the cue lands on the lane of the line it is placed at", async () => {
		const side = await makeWorld()
		const sl = await say(side.id, "side", "Side line.")
		const placedSide = await commit(side.id, { at: sl.id, reason: "the day changed", trigger: "dayCrossed" })
		expect(placedSide.halt).toBeUndefined()
		expect(placedSide.cue?.outcome).toBe("suggested")
		expect(await cuesOf(side.id)).toMatchObject([{ channel: "side", atMessageId: sl.id, trigger: "dayCrossed" }])

		const main = await makeWorld()
		const ml = await say(main.id, "main", "Main line.")
		const placedMain = await commit(main.id, { at: ml.id, reason: "the day changed", trigger: "dayCrossed", channel: "  " })
		expect(placedMain.cue?.outcome).toBe("suggested")
		expect(await cuesOf(main.id)).toMatchObject([{ channel: "main", atMessageId: ml.id }])
	})

	test("6b. no channel at a line on a non-story channel resolves to main and is refused: no scene, no cue there", async () => {
		const shape = {
			channels: [{ slug: "main" }, { slug: "side", lore: "story" }, { slug: "notes" }, { slug: "vault", audience: "owner" }],
			scenes: { mode: "suggested" }
		}
		for (const channel of ["notes", "vault"]) {
			const w = await makeWorld(shape)
			const line = await say(w.id, channel, `A line on ${channel}.`)
			const r = await commit(w.id, { at: line.id, reason: "the day changed", trigger: "dayCrossed" })
			expect(r.halt).toBeUndefined()
			expect(r.written).toBe(false)
			expect(["refused", "skipped"]).toContain(r.cue?.outcome)
			expect(await cuesOf(w.id)).toEqual([])
			expect(await testDb.select().from(schema.scenes).where(eq(schema.scenes.sessionId, w.id))).toEqual([])
		}
		shapeNow = SHAPE
	})

	test("7. a cue that names main at a side line answers a note, never a halt", async () => {
		const w = await makeWorld()
		const sl = await say(w.id, "side", "Side line.")
		const r = await commit(w.id, { at: sl.id, reason: "the day changed", trigger: "dayCrossed", channel: "main" })
		expect(r.halt).toBeUndefined()
		expect(r.written).toBe(false)
		expect(["refused", "skipped"]).toContain(r.cue?.outcome)
		expect(r.cue?.note).toMatch(/\w+ \w+/)
		expect(await cuesOf(w.id)).toEqual([])
	})
})
