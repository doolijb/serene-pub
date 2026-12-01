/**
 * 🚧 **One settle point per story lane** (cpl-D3; owner ruling 2026-11-21, CP10: "a summary settles only its own
 * channel's lines"; it supersedes CP5's one line per session for story channels).
 *
 * Pins: `settleThrough` writes a lane's point beside the session-wide floor (`settled_message_id`, folded through by
 * compaction) and the floor follows the lowest point; a plain number still settles every lane; `settledLineOf` reads a
 * lane's own point; a genre with one story lane pays no extra statement and never writes the map.
 *
 * The genre is a stand-in built over Story with its close-out registration, channels `main`, `side` (a second story
 * channel) and `table` (no story lane). Cases (a)-(c) drive the callers (the scene summary handler, Close out, Back);
 * (d)-(f) drive `settle.ts` itself.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { asc, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 240_000, hookTimeout: 180_000 })

const FIXTURE_GENRE = "test:genre/cpl-d3-per-lane"
const CHANNELS = [{ slug: "main" }, { slug: "side", lore: "story" }, { slug: "table" }]

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "settle-per-lane-int-test-secret" }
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
vi.mock("@serene-pub/sdk", async (importOriginal) => {
	const real = await importOriginal<typeof import("@serene-pub/sdk")>()
	const fixtureGenre = () => {
		const story = real.getGenre("core:genre/story") as any
		return { ...story, id: FIXTURE_GENRE, name: "Per lane", shape: { ...story.shape, channels: CHANNELS } }
	}
	return { ...real, getGenre: (id: string) => (id === FIXTURE_GENRE ? fixtureGenre() : real.getGenre(id)) }
})
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (orig) => {
	const real = (await orig()) as Record<string, any>
	return {
		...real,
		getSessionGenre: async (db: unknown, genreId: string) => {
			if (genreId !== FIXTURE_GENRE) return real.getSessionGenre(db, genreId)
			const { getGenre } = await import("@serene-pub/sdk")
			return { genreId, name: "Per lane", shape: (getGenre(genreId) as any).shape }
		},
		sessionGenreAvailable: async () => ({ available: true })
	}
})

class FakeAdapter {
	injected: any
	opts: any
	constructor(opts?: any) {
		this.opts = opts
	}
	abort() {}
	async preflight() {}
	withStops() {
		return this
	}
	withStreaming() {
		return this
	}
	withCompiledPrompt(p: any) {
		this.injected = p
		return this
	}
	async generateText() {
		const text = JSON.stringify(this.injected ?? { systemPrompt: this.opts?.systemPrompt ?? null })
		const kind = text.includes("You keep the record of a story")
			? "reckoning"
			: text.includes("You keep the books of a story")
				? "sweep"
				: text.includes("Generate a short title")
					? "naming"
					: text.includes("Drafts:")
						? "synthesis"
						: text.includes("Known characters") || text.includes("Scene summary:")
							? "cast"
							: text.includes("Output ONLY in this exact format") && text.includes("<content>")
								? "batch"
								: "reply"
		const answer =
			kind === "reckoning"
				? JSON.stringify({ deltas: [], clock: [], place: [] })
				: kind === "sweep"
					? JSON.stringify({ summary: { name: "", content: "" }, lore: [], cast: [], worldState: [], relationships: [], scenes: [], goals: "" })
					: kind === "naming"
						? "A Walk Past The Mill"
						: kind === "synthesis"
							? "<content>They stop at the mill and walk on.</content>"
							: kind === "cast"
								? JSON.stringify({ participants: [], mentioned: [] })
								: kind === "batch"
									? "<content>They stop at the mill.</content>"
									: "They walk on."
		return {
			compiledPrompt: this.injected ?? { prompt: "p", messages: undefined, meta: {} },
			isAborted: false,
			completionResult: async (onContent: (c: string) => void) => onContent(answer)
		}
	}
}
vi.mock("$lib/server/utils/getConnectionAdapter", () => ({
	getConnectionAdapter: async () => ({ Adapter: FakeAdapter })
}))

let db: TestDb
let dataDir: string
let ownerId: number
let characterId: number
let rawQuery: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-d3-perlane-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => any } }).$client
	rawQuery = client.query.bind(client)
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { projectLockedGenre } = await import("$lib/server/pipelines/registrations/project")
	await projectLockedGenre(db as unknown as Db, FIXTURE_GENRE)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "d3-owner")).id
	const [c] = await db.insert(schema.characters).values({ userId: ownerId, name: "Ash", description: "Ash", isPersona: false }).returning()
	characterId = c!.id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "d3-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "d3 sampling",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 300, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", { connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id })
	await db
		.update(schema.loadouts)
		.set({ connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id, mergedInto: null })
		.where(eq(schema.loadouts.seedKey, "core:loadout/extraction@1"))
}, 180_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

const norm = (x: unknown): any => JSON.parse(JSON.stringify(x === undefined ? null : x))
const quietIo = () => ({
	sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => undefined, values: () => [].values() } },
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number, io: unknown = quietIo()) => ({ user: { id: uid, isAdmin: false }, io }) as any

function emitRecorder() {
	const events: Array<{ event: string; payload: any }> = []
	const pending: Promise<void>[] = []
	const emitRec = (event: string, data: any) => {
		pending.push(
			(async () => {
				const payload = typeof data === "function" ? await data() : data
				events.push({ event, payload: norm(payload) })
			})()
		)
	}
	return { emitRec, events, settled: () => Promise.all(pending) }
}

async function settleEvents() {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
}

async function quiesce(sessionId: number) {
	const { activityStore } = await import("$lib/server/utils/activityStore")
	const started = Date.now()
	let stable = 0
	while (stable < 3) {
		await settleEvents()
		const running = await rawQuery(`select id from scenes where session_id = $1 and summary_status = 'running'`, [sessionId])
		const open = activityStore.getFor(ownerId, false).filter((a) => a.kind === "scene_summarize" && (a as any).status === "running")
		stable = running.rows.length || open.length ? 0 : stable + 1
		if (Date.now() - started > 60_000) throw new Error(`Session ${sessionId} did not go quiet in 60 s`)
		await new Promise((r) => setTimeout(r, 30))
	}
}

let seq = 0
async function newSession(genreId: string) {
	const { forgetLaneShapes } = await import("$lib/server/channels/lanes")
	forgetLaneShapes()
	const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: `The Mill ${++seq}` }).returning()
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId: ownerId, name: `d3 ${seq}`, isGroup: false, genreId, lorebookId: book!.id, metadata: {} } as any)
		.returning()
	return { sid: session!.id, lorebookId: book!.id }
}

async function line(sessionId: number, channel: string, role: "user" | "assistant" = "user"): Promise<number> {
	const { insertLegacy } = await import("$lib/server/messages/store")
	return (
		await insertLegacy(db as any, {
			sessionId,
			role,
			channel,
			content: `${channel} ${role} line.`,
			userId: role === "user" ? ownerId : null,
			characterId: role === "user" ? null : characterId
		} as any)
	).id
}

const sessionRow = async (sid: number) => (await db.select().from(schema.sessions).where(eq(schema.sessions.id, sid)))[0]!
const stored = async (sid: number) => {
	const r = await sessionRow(sid)
	return { floor: r.settledMessageId, map: r.settledByLane }
}

async function settleTarget(sid: number, target: any) {
	const { settleThrough } = await import("$lib/server/sessions/settle")
	return (db as any).transaction((tx: any) => settleThrough(tx, sid, target, { userId: ownerId }))
}

/** The pointwise case (a)-(c) share: m1 s1 m2 s2 (person lines first on each channel, a reply after), a side scene over s1..s2. */
async function sideSceneApplied() {
	const { sid, lorebookId } = await newSession(FIXTURE_GENRE)
	const m1 = await line(sid, "main", "user")
	const s1 = await line(sid, "side", "user")
	const m2 = await line(sid, "main", "assistant")
	const s2 = await line(sid, "side", "assistant")
	const [scene] = await db
		.insert(schema.scenes)
		.values({
			lorebookId,
			sessionId: sid,
			name: "Side scene",
			channel: "side",
			openedAtMessageId: s1,
			closedAtMessageId: s2,
			selectedMessageIds: [s1, s2]
		} as any)
		.returning()
	const { sceneUpdateHandler } = await import("$lib/server/sockets/scenes")
	const { emitRec, settled } = emitRecorder()
	await sceneUpdateHandler.handler(fakeSocket(ownerId), { scene: { id: scene!.id, summary: "They climb the side path." } } as any, emitRec)
	await settleEvents()
	await settled()
	return { sid, m1, s1, m2, s2 }
}

describe("One settle point per story lane (CP10)", () => {
	it("(a) a summary applied on side settles side only", async () => {
		const w = await sideSceneApplied()
		const { settledLineOf } = await import("$lib/server/sessions/settle")
		expect(await settledLineOf(db as unknown as Db, w.sid, "side")).toBe(w.s2)
		expect(await settledLineOf(db as unknown as Db, w.sid, "main")).toBeNull()
		const { closeOutStretchesOf } = await import("$lib/server/sessions/closeOut")
		expect(await closeOutStretchesOf(db as unknown as Db, w.sid)).toContainEqual({
			channel: "main",
			fromMessageId: w.m1,
			throughMessageId: w.m2,
			lines: 2
		})
	})

	it("(b) Close out then files main's lines", async () => {
		const w = await sideSceneApplied()
		const { sessionsCloseOutHandler } = await import("$lib/server/sockets/sessionArchive")
		const { emitRec, settled } = emitRecorder()
		let reply: any
		try {
			reply = norm(await sessionsCloseOutHandler.handler(fakeSocket(ownerId), { sessionId: w.sid } as any, emitRec))
		} catch (e) {
			reply = { error: e instanceof Error ? e.message : String(e) }
		}
		await settleEvents()
		await quiesce(w.sid)
		await settled()
		expect(reply.error, reply.error).toBeUndefined()
		const rows = await db.select().from(schema.scenes).where(eq(schema.scenes.sessionId, w.sid)).orderBy(asc(schema.scenes.id))
		expect(rows.find((r) => r.channel === "main")).toMatchObject({ openedAtMessageId: w.m1, closedAtMessageId: w.m2 })
	})

	it("(c) Back on main still works; Back on side refuses as settled", async () => {
		const w = await sideSceneApplied()
		const { rewindTurn } = await import("$lib/server/sessions/rewind")
		const { REWIND_REFUSALS } = await import("$lib/shared/sessions/rewind")
		const onSide: any = await rewindTurn(db as any, { sessionId: w.sid, userId: ownerId, channel: "side" })
		expect(onSide.ok).toBe(false)
		expect(JSON.stringify(onSide)).toContain(REWIND_REFUSALS.settled as string)
		const onMain: any = await rewindTurn(db as any, { sessionId: w.sid, userId: ownerId })
		expect(onMain, JSON.stringify(onMain)).toMatchObject({ ok: true })
	})

	it("(d) settleThrough: a lane's point beside the floor; the floor follows; a number settles every lane", async () => {
		// A side point alone: main's first line is unsettled, so the floor stays below it.
		const a = await newSession(FIXTURE_GENRE)
		const m1 = await line(a.sid, "main")
		const s1 = await line(a.sid, "side")
		const m2 = await line(a.sid, "main")
		const s2 = await line(a.sid, "side")
		const first = await settleTarget(a.sid, { lanes: { side: s2 } })
		expect(first).toMatchObject({ moved: true, lanes: [{ lane: "side", settledMessageId: s2, previousSettledMessageId: null }] })
		expect(await stored(a.sid)).toEqual({ floor: null, map: { side: s2 } })
		// Main catches up: every line is settled on its own lane, the floor takes the greatest and the map empties.
		await settleTarget(a.sid, { lanes: { main: m2 } })
		expect(await stored(a.sid)).toEqual({ floor: s2, map: null })
		void m1
		void s1

		// A table line (no story lane) is main's.
		const b = await newSession(FIXTURE_GENRE)
		const bm1 = await line(b.sid, "main")
		await line(b.sid, "side")
		const bt1 = await line(b.sid, "table")
		const bm2 = await line(b.sid, "main")
		await settleTarget(b.sid, { lanes: { table: bt1 } })
		expect((await stored(b.sid)).map).toEqual({ main: bt1 })
		const { settledLineOf } = await import("$lib/server/sessions/settle")
		expect(await settledLineOf(db as unknown as Db, b.sid, "table")).toBe(bt1)
		expect(await settledLineOf(db as unknown as Db, b.sid, "side")).toBe(bm1)
		await settleTarget(b.sid, { sources: [bm2] })
		expect((await stored(b.sid)).map).toEqual({ main: bm2 })

		// A rewound row on side caps side's point below it; main still moves.
		const c = await newSession(FIXTURE_GENRE)
		await line(c.sid, "main")
		const cs1 = await line(c.sid, "side")
		const cs2 = await line(c.sid, "side")
		const cm2 = await line(c.sid, "main")
		await db.update(schema.sessionMessages).set({ rewindOrdinal: 1 }).where(eq(schema.sessionMessages.id, cs2))
		await settleTarget(c.sid, { lanes: { side: cs2, main: cm2 } })
		expect(await stored(c.sid)).toEqual({ floor: cs1, map: { main: cm2 } })
		expect(await settledLineOf(db as unknown as Db, c.sid, "side")).toBe(cs1)
		expect(await settledLineOf(db as unknown as Db, c.sid, "main")).toBe(cm2)

		// A plain number settles every lane.
		const d = await newSession(FIXTURE_GENRE)
		await line(d.sid, "main")
		await line(d.sid, "side")
		const dm2 = await line(d.sid, "main")
		await settleTarget(d.sid, dm2)
		expect(await stored(d.sid)).toEqual({ floor: dm2, map: null })
	})

	it("(e) second boot: a session with a floor and no map is not touched, and both lanes read the floor", async () => {
		const { sid } = await newSession(FIXTURE_GENRE)
		await line(sid, "main")
		await line(sid, "side")
		const n = await line(sid, "main")
		await db.update(schema.sessions).set({ settledMessageId: n }).where(eq(schema.sessions.id, sid))
		const boot = async () => {
			await (await import("$lib/server/db/defaults")).sync()
			const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
			await bootstrapPipelines(db)
		}
		await boot()
		const one = JSON.stringify(await sessionRow(sid))
		await boot()
		expect(JSON.stringify(await sessionRow(sid))).toBe(one)
		expect((await sessionRow(sid)).settledByLane).toBeNull()
		const { settledLineOf } = await import("$lib/server/sessions/settle")
		expect(await settledLineOf(db as unknown as Db, sid, "main")).toBe(n)
		expect(await settledLineOf(db as unknown as Db, sid, "side")).toBe(n)
	})

	it("(f) one story lane pays nothing: the same statements as before, the map never written", async () => {
		// Counts measured against the code before cpl-D3 (the reader, the guard, a moving settle).
		const EXPECTED = { reader: 2, guard: 3, settle: 15 }
		const { sid } = await newSession("core:genre/story")
		const m1 = await line(sid, "main")
		const m2 = await line(sid, "main")
		await line(sid, "side")
		await settleTarget(sid, m1)
		const client = (db as unknown as { $client: { query: (...args: unknown[]) => unknown; transaction: (cb: (t: any) => unknown) => unknown } }).$client
		const original = client.query
		const originalTransaction = client.transaction
		const bound = original.bind(client)
		const count = async (work: () => Promise<unknown>) => {
			let n = 0
			client.query = (...args: unknown[]) => {
				n++
				return bound(...args)
			}
			// A transaction hands its own handle to the body: its statements are counted too.
			client.transaction = (cb: (t: any) => unknown) =>
				originalTransaction.call(client, (t: any) => {
					const inner = t.query.bind(t)
					t.query = (...args: unknown[]) => {
						n++
						return inner(...args)
					}
					return cb(t)
				})
			try {
				await work()
			} finally {
				client.query = original
				client.transaction = originalTransaction
			}
			return n
		}
		const { settledLineOf, assertRetractable } = await import("$lib/server/sessions/settle")
		const got = {
			reader: await count(() => settledLineOf(db as unknown as Db, sid)),
			guard: await count(() => assertRetractable(db as unknown as Db, m2)),
			settle: await count(() => settleTarget(sid, m2))
		}
		expect(got).toEqual(EXPECTED)
		expect(await stored(sid)).toEqual({ floor: m2, map: null })
	})

	/** A multi-lane session on its owner's own lorebook under Full: Close out and a scene close settle on the book route. */
	async function fullSession() {
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const { insertOwnBook } = await import("$lib/server/lorebooks/ownBook")
		const { forgetLaneShapes } = await import("$lib/server/channels/lanes")
		forgetLaneShapes()
		const user = await createTestUser(db, `d3-full-${++seq}`)
		await db.insert(schema.userSettings).values({ userId: user.id, loreWriteMode: "full" })
		const [book] = await db.insert(schema.lorebooks).values({ userId: user.id, name: `Full ${seq}` }).returning()
		const [session] = await db
			.insert(schema.sessions)
			.values({ userId: user.id, name: `d3 full ${seq}`, isGroup: false, genreId: FIXTURE_GENRE, lorebookId: book!.id, metadata: {} } as any)
			.returning()
		await insertOwnBook(db as unknown as Db, {
			sessionId: session!.id,
			userId: user.id,
			name: null,
			overlayOf: book!.id,
			primaryRuleset: "core:ruleset/freeform@1",
			rulesetVersion: null
		})
		return { sid: session!.id, lorebookId: book!.id }
	}

	it("(g) Close out settles every lane through the newest line, a line on no story lane included", async () => {
		const { sid } = await fullSession()
		await line(sid, "main")
		await line(sid, "side")
		const t1 = await line(sid, "table")
		const { applyHeldAutomatically } = await import("$lib/server/lorebooks/ownBook")
		await applyHeldAutomatically(db as unknown as Db, { sessionId: sid, automatic: "close-out" })
		expect(await stored(sid)).toEqual({ floor: t1, map: null })
		const { settledLineOf } = await import("$lib/server/sessions/settle")
		expect(await settledLineOf(db as unknown as Db, sid, "main")).toBe(t1)
		expect(await settledLineOf(db as unknown as Db, sid, "side")).toBe(t1)
	})

	it("(h) a scene close settles that scene's lane only", async () => {
		const { sid, lorebookId } = await fullSession()
		await line(sid, "main")
		const s1 = await line(sid, "side")
		await line(sid, "main")
		const s2 = await line(sid, "side")
		const [scene] = await db
			.insert(schema.scenes)
			.values({ lorebookId, sessionId: sid, name: "Side scene", channel: "side", openedAtMessageId: s1, closedAtMessageId: s2 } as any)
			.returning()
		const { applyHeldAutomatically } = await import("$lib/server/lorebooks/ownBook")
		await applyHeldAutomatically(db as unknown as Db, { sessionId: sid, automatic: "scene-close", sceneId: scene!.id })
		const { settledLineOf } = await import("$lib/server/sessions/settle")
		expect(await settledLineOf(db as unknown as Db, sid, "side")).toBe(s1 - 1)
		expect(await settledLineOf(db as unknown as Db, sid, "main")).toBeNull()
	})

	it("(i) a write whose sources span lanes settles each lane through its own newest source line", async () => {
		// Driven through `settleThrough` with `{ sources }`, the target `sockets/entries.ts` passes; the handler needs a whole entry-with-sources setup.
		const { sid } = await newSession(FIXTURE_GENRE)
		const m1 = await line(sid, "main")
		await line(sid, "side")
		const m2 = await line(sid, "main")
		const s2 = await line(sid, "side")
		const done = await settleTarget(sid, { sources: [m1, s2] })
		expect(done.lanes.map((l: any) => l.lane).sort()).toEqual(["main", "side"])
		const { settledLineOf } = await import("$lib/server/sessions/settle")
		expect(await settledLineOf(db as unknown as Db, sid, "side")).toBe(s2)
		const main = await settledLineOf(db as unknown as Db, sid, "main")
		expect(main).toBeGreaterThanOrEqual(m1)
		expect(main).toBeLessThan(m2)
	})

	it("(j) a run's imprints are retracted above their own lane's point only", async () => {
		const { sid, lorebookId } = await newSession(FIXTURE_GENRE)
		await line(sid, "main")
		const s1 = await line(sid, "side")
		const m2 = await line(sid, "main")
		const s2 = await line(sid, "side")
		await settleTarget(sid, { lanes: { side: s2 } })
		const { WORLD_LORE_TYPE_ID } = await import("$lib/shared/entries/types")
		const { imprintMade, retractImprints } = await import("$lib/server/lorebooks/imprints")
		const runId = `run-d3-j-${seq}`
		for (const messageId of [s1, m2]) {
			const [entry] = await db
				.insert(schema.lorebookEntries)
				.values({ lorebookId, typeId: WORLD_LORE_TYPE_ID, typeVersion: 1, position: messageId, title: `E${messageId}`, content: "x" })
				.returning()
			await imprintMade(db as unknown as Db, { sessionId: sid, messageId, runId }, { lorebookId, subject: "entry", subjectId: entry!.id })
		}
		const taken = await retractImprints(db as unknown as Db, { sessionId: sid, runIds: [runId] })
		expect(taken).toHaveLength(1)
		const standing = await db.select().from(schema.loreImprints).where(eq(schema.loreImprints.sessionId, sid))
		expect(standing.map((r) => r.messageId)).toEqual([s1])
	})
})
