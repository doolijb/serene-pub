/**
 * 🚧 The scene lane's reference: what scenes do today over a run of turns —
 * the boundaries the walk finds, the cues and scenes stored, the four exits
 * (`scenes:list`, `scenes:cues`, `scenes:scenedMessageIds`,
 * `scenes:openScenes`) as each member reads them, the pushes the real
 * broadcast path sends each member, the statements a turn costs — for Story ·
 * Living, Chat and The Lair, recorded into `fixtures/sceneLaneReference.json`
 * and compared on every run. A change to how scenes are placed, listed or
 * pushed leaves every shipped genre's recorded behaviour byte-for-byte equal,
 * or this test says where it moved. The one deliberate difference is The
 * Lair's guest, who receives nothing of the Sanctum's scenes; that
 * expectation is asserted apart from the fixture. Record with `CPL_D_RECORD=1`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, gt, isNotNull, isNull } from "drizzle-orm"
import { parseChannel } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 240_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "scene-lane-reference-int-test-secret" }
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

/** Every event the runtime was asked to emit, in order (payload only; never cause or lineage). */
const emitted = vi.hoisted(() => [] as Array<{ event: string; payload: any }>)
vi.mock("$lib/server/pipelines/runtime/sessionEvents", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/pipelines/runtime/sessionEvents")>()
	return {
		...real,
		emitSessionEvent: async (db: any, opts: any) => {
			emitted.push({ event: opts.event, payload: opts.payload })
			return real.emitSessionEvent(db, opts)
		}
	}
})

/** Which call asked what: the reckoning's, the sweep's, or a reply's. */
const asked = vi.hoisted(() => [] as string[])
class FakeAdapter {
	injected: any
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
		const text = JSON.stringify(this.injected ?? {})
		const kind = text.includes("You keep the record of a story")
			? "reckoning"
			: text.includes("You keep the books of a story")
				? "sweep"
				: "reply"
		asked.push(kind)
		const answer =
			kind === "reckoning"
				? JSON.stringify({ deltas: [], clock: [], place: [] })
				: kind === "sweep"
					? JSON.stringify({ summary: { name: "", content: "" }, lore: [], cast: [], worldState: [], relationships: [], scenes: [], goals: "" })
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

let ownerId: number
let guestId: number
let bookId: number

/* ── The recording socket server ─────────────────────────────────────── */

type Rec = ReturnType<typeof recordingIo>

/** Two sockets, the owner's and the guest's, each in its own user room and each holding the four scene keys of the session. */
function recordingIo(sessionId: number) {
	const log: Array<{ room: string; event: string; payload: any }> = []
	const members = [
		{ who: "owner" as const, id: ownerId },
		{ who: "guest" as const, id: guestId }
	]
	const sockets = new Map(
		members.map((m) => [
			`socket-${m.who}`,
			{
				id: `socket-${m.who}`,
				user: { id: m.id, isAdmin: false },
				interest: new Set([
					`scenes:list#${sessionId}`,
					`scenes:cues#${sessionId}`,
					`scenes:scenedMessageIds#${sessionId}`,
					`scenes:openScenes#${sessionId}`
				])
			}
		])
	)
	const toWho = (room: string): "owner" | "guest" | null => {
		for (const m of members) if (room === `user_${m.id}` || room === `socket-${m.who}`) return m.who
		return null
	}
	const io = {
		sockets: {
			adapter: {
				rooms: {
					get: (room: string) => {
						const m = members.find((x) => room === `user_${x.id}`)
						return m ? new Set([`socket-${m.who}`]) : undefined
					}
				}
			},
			sockets: {
				get: (id: string) => sockets.get(id),
				values: () => sockets.values()
			}
		},
		to: (room: string) => ({
			emit: (event: string, payload: any) => {
				log.push({ room, event, payload })
			}
		})
	}
	/** The scene pushes recorded from `from` on, per member, in emit order. */
	const pushes = (from = 0) =>
		log
			.slice(from)
			.filter((e) => e.event.startsWith("scenes:"))
			.map((e) => ({ to: toWho(e.room), event: e.event, payload: norm(e.payload) }))
	return { io: io as any, log, pushes }
}

const recorders = new Map<number, Rec>()
function recorderOf(sessionId: number): Rec {
	let r = recorders.get(sessionId)
	if (!r) {
		r = recordingIo(sessionId)
		recorders.set(sessionId, r)
	}
	return r
}

/** `JSON.parse(JSON.stringify(x))` with every ISO timestamp string made `<time>`. */
function norm(x: unknown): any {
	const walk = (v: any): any => {
		if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}T/.test(v) ? "<time>" : v
		if (Array.isArray(v)) return v.map(walk)
		if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, val]) => [k, walk(val)]))
		return v
	}
	return walk(x === undefined ? null : JSON.parse(JSON.stringify(x)))
}

const quietIo = () => ({
	sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => undefined, values: () => [].values() } },
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number, io: unknown = quietIo()) => ({ user: { id: uid, isAdmin: false }, io }) as any
const emit = () => {}

async function settle() {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
}

beforeAll(async () => {
	// A new book's story day is the real calendar's today: the reference reads one fixed day, whenever it runs.
	vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true, now: new Date("2026-11-20T10:00:00Z") })
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-d1-ref-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "ref-owner")).id
	guestId = (await createTestUser(db, "ref-guest")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "reference-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Scene lane reference sampling",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 300, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", { connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id })
	const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: "The Mill" }).returning()
	bookId = book!.id
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(true)
}, 180_000)

afterAll(async () => {
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(false)
	;(await import("$lib/server/pipelines/routines/tick")).stopSystemTick()
	vi.useRealTimers()
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

async function session(name: string, seedKey: string, withCharacter = true) {
	const [p] = await db.select({ id: schema.sessionPresets.id }).from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, seedKey))
	expect(p, `preset ${seedKey}`).toBeDefined()
	const characterIds: number[] = []
	if (withCharacter) {
		const [c] = await db.insert(schema.characters).values({ userId: ownerId, name: `Maren ${name}`, description: "A miller.", isPersona: false }).returning()
		characterIds.push(c!.id)
	}
	const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsCreateHandler.handler(
		fakeSocket(ownerId),
		{ session: { name, presetId: p!.id }, characterIds, personaIds: [], characterPositions: {}, tags: [] } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
	const sessionId = res.session.id as number
	await db.update(schema.sessions).set({ lorebookId: bookId }).where(eq(schema.sessions.id, sessionId))
	await db.insert(schema.sessionGuests).values({ sessionId, userId: guestId, isPlayer: false })
	return sessionId
}

async function send(sessionId: number, content: string) {
	const { sessionMessagesSendPersonaMessageHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionMessagesSendPersonaMessageHandler.handler(
		fakeSocket(ownerId, recorderOf(sessionId).io),
		{ sessionId, personaId: null, content, channel: "main" } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
}

/** The SQL text of every statement `db` sends while `work` runs. */
async function statementsOf(work: () => Promise<void>): Promise<string[]> {
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client
	const original = client.query
	const bound = original.bind(client)
	const seen: string[] = []
	client.query = (...args: unknown[]) => {
		const q = args[0]
		seen.push(typeof q === "string" ? q : String((q as { text?: unknown } | null)?.text ?? q))
		return bound(...args)
	}
	try {
		await work()
	} finally {
		client.query = original
	}
	return seen
}

const counts = (sql: string[]) => ({ total: sql.length, sessionsSelects: sql.filter((s) => /from "sessions"/i.test(s)).length })

async function routineRunsAfter(sessionId: number, afterId: number): Promise<string[]> {
	const r = schema.pipelineRuns
	const rows = await db
		.select({ slug: r.specSlug })
		.from(r)
		.where(and(eq(r.sessionId, sessionId), eq(r.triggerFamily, "routine"), gt(r.id, afterId)))
		.orderBy(asc(r.id))
	return rows.map((x) => x.slug).sort()
}

async function maxRunId(): Promise<number> {
	const rows = await db.select({ id: schema.pipelineRuns.id }).from(schema.pipelineRuns)
	return rows.reduce((m, x) => Math.max(m, x.id), 0)
}

/** The four exits as one member reads them. A refusal or a throw is recorded as `{ error }`. */
async function exits(sessionId: number, userId: number) {
	const h = await import("$lib/server/sockets/scenes")
	const one = async (handler: { handler: (...a: any[]) => any }) => {
		try {
			const res = await handler.handler(fakeSocket(userId), { sessionId }, () => {})
			return norm(res)
		} catch (e) {
			return { error: e instanceof Error ? e.message : String(e) }
		}
	}
	return {
		list: await one(h.sceneListHandler),
		cues: await one(h.sceneCuesHandler),
		scened: await one(h.scenedMessageIdsHandler),
		openScenes: await one(h.sceneOpenScenesHandler)
	}
}

/** The world's place from here on: a new ledger row, so each line reads the place as it stood when it was written. */
async function setWorld(sessionId: number, location: string) {
	await db.insert(schema.attributeValues).values({
		ownerKind: "session",
		ownerId: sessionId,
		slotId: "core:slot/location@1",
		value: { v: location },
		sessionId,
		updatedBy: "run:test"
	} as any)
}

async function stateOf(sessionId: number) {
	const [row] = await db.select().from(schema.sessions).where(eq(schema.sessions.id, sessionId))
	const clock = Object.fromEntries(Object.entries(row ?? {}).filter(([k]) => k.startsWith("storyClock")))
	const { sceneBoundariesOf } = await import("./boundaryWatcher")
	const found = await sceneBoundariesOf(db as any, sessionId, { depth: 2, every: 2 })
	const cues = await db.select().from(schema.sceneCues).where(eq(schema.sceneCues.sessionId, sessionId)).orderBy(asc(schema.sceneCues.id))
	const scenes = await db.select().from(schema.scenes).where(eq(schema.scenes.sessionId, sessionId)).orderBy(asc(schema.scenes.id))
	return {
		clock: norm(clock),
		boundaries: found.boundaries.map((b) => ({ at: b.at, trigger: b.trigger, reason: b.reason })),
		cues: cues.map((c) => ({ id: c.id, channel: c.channel, atMessageId: c.atMessageId, trigger: c.trigger, state: c.state, reason: c.reason })),
		scenes: scenes.map((s) => ({
			id: s.id,
			channel: s.channel,
			openedAtMessageId: s.openedAtMessageId,
			closedAtMessageId: s.closedAtMessageId,
			name: s.name,
			summaryStatus: s.summaryStatus
		}))
	}
}

async function turnsOf(
	sessionId: number,
	lines: number,
	before: Record<number, () => Promise<void>> = {},
	after: Record<number, () => Promise<void>> = {}
) {
	const rec = recorderOf(sessionId)
	const out: unknown[] = []
	for (let i = 1; i <= lines; i++) {
		if (before[i]) await before[i]!()
		asked.length = 0
		emitted.length = 0
		const runsBefore = await maxRunId()
		const from = rec.log.length
		const sql = await statementsOf(() => send(sessionId, `Line ${i}.`))
		const state = await stateOf(sessionId)
		out.push({
			line: i,
			asked: [...asked],
			routineRuns: await routineRunsAfter(sessionId, runsBefore),
			statements: counts(sql),
			clock: state.clock,
			boundaries: state.boundaries,
			cues: state.cues,
			scenes: state.scenes,
			owner: await exits(sessionId, ownerId),
			guest: await exits(sessionId, guestId),
			pushes: rec.pushes(from)
		})
		if (after[i]) await after[i]!()
	}
	return out
}

/** A handler's emit, recorded: a thunk is awaited and its payload kept. */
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

async function newestLiveMainLineId(sessionId: number): Promise<number> {
	const m = schema.sessionMessages
	const rows = await db
		.select({ id: m.id })
		.from(m)
		.where(and(eq(m.sessionId, sessionId), eq(m.channel, "main"), isNull(m.rewindOrdinal)))
	return rows.reduce((max, r) => Math.max(max, r.id), 0)
}

/** *End scene here* on the session's open `main` scene, through the real handler, with the recording socket server. */
async function endSceneHere(sessionId: number) {
	const rec = recorderOf(sessionId)
	const [open] = await db
		.select()
		.from(schema.scenes)
		.where(
			and(
				eq(schema.scenes.sessionId, sessionId),
				eq(schema.scenes.channel, "main"),
				isNotNull(schema.scenes.openedAtMessageId),
				isNull(schema.scenes.closedAtMessageId)
			)
		)
		.orderBy(asc(schema.scenes.id))
	if (!open) throw new Error(`No open scene on main in session ${sessionId} to end.`)
	const atMessageId = await newestLiveMainLineId(sessionId)
	const { sceneCloseHandler } = await import("$lib/server/sockets/scenes")
	const { emitRec, events, settled } = emitRecorder()
	const from = rec.log.length
	const reply = await sceneCloseHandler.handler(
		fakeSocket(ownerId, rec.io),
		{ sceneId: open.id, atMessageId } as any,
		emitRec as any
	)
	await settle()
	await settled()
	return { reply: norm(reply), emitted: events, pushes: rec.pushes(from) }
}

const FIXTURE = path.join(__dirname, "fixtures", "sceneLaneReference.json")
const recorded: Record<string, any> = {}
const recording = process.env.CPL_D_RECORD === "1"
const sessionIds: number[] = []

describe("the scene lane reference", () => {
	it("Story · Living: eight turns, an ended scene", async () => {
		const storyId = await session("Reference Story", "core-story-living")
		sessionIds.push(storyId)
		const { noteTimeAction } = await import("./boundaryWatcher")
		// A time action before line 3 and a place change before line 4, both
		// found by the scenes routine at round 6; *End scene here* follows line
		// 6's record; lines 7 and 8 come after it.
		recorded.storyTurns = await turnsOf(
			storyId,
			8,
			{
				1: () => setWorld(storyId, "the mill"),
				3: () => noteTimeAction(db as any, { sessionId: storyId, cause: "person" }),
				4: () => setWorld(storyId, "the road")
			},
			{
				6: async () => {
					recorded.storyEndScene = await endSceneHere(storyId)
				}
			}
		)
	})

	it("Chat: three turns", async () => {
		const chatId = await session("Reference Chat", "core-chat-basic", false)
		sessionIds.push(chatId)
		recorded.chatTurns = await turnsOf(chatId, 3)
	})

	it("The Lair: a Sanctum with scenes and cues, read by the owner and by a guest", async () => {
		const lairId = await session("Reference Lair", "core-lair-default")
		sessionIds.push(lairId)
		const rec = recorderOf(lairId)
		const { insertLegacy } = await import("$lib/server/messages/store")
		const line = async (channel: string, content: string) =>
			(await insertLegacy(db as any, { sessionId: lairId, role: "user", userId: ownerId, content, channel } as any)).id
		const mainLine = await line("main", "We enter the hall.")
		const sanctumFirst = await line("sanctum", "Plan a trap.")
		const sanctumSecond = await line("sanctum", "Make it a pit.")

		const { sceneOpenHandler } = await import("$lib/server/sockets/scenes")
		const opened: Record<string, unknown> = {}
		for (const [channel, atMessageId] of [
			["main", mainLine],
			["sanctum", sanctumFirst]
		] as const) {
			const { emitRec, settled } = emitRecorder()
			opened[channel] = norm(
				await sceneOpenHandler.handler(fakeSocket(ownerId, rec.io), { sessionId: lairId, channel, atMessageId } as any, emitRec as any)
			)
			await settled()
		}
		console.log("[cpl-d1] the Lair's opens:", JSON.stringify(opened))

		const laterMain = await line("main", "We cross the hall.")
		await db.insert(schema.sceneCues).values({ sessionId: lairId, channel: "sanctum", atMessageId: sanctumSecond, trigger: "dayCrossed", state: "open" })
		await db.insert(schema.sceneCues).values({ sessionId: lairId, channel: "main", atMessageId: laterMain, trigger: "dayCrossed", state: "open" })

		const { pushSceneList, afterBoundaryPlaced } = await import("$lib/server/sockets/scenes")
		const { pushSceneCues } = await import("./boundaryWatcher")
		await pushSceneList(rec.io, { sessionId: lairId, userId: ownerId })
		await pushSceneCues(rec.io, lairId)
		await afterBoundaryPlaced(rec.io, { sessionId: lairId, userId: ownerId, lorebookId: null, closedSceneIds: [] })
		await settle()

		const sanctumRows = await db
			.select({ id: schema.sessionMessages.id, channel: schema.sessionMessages.channel })
			.from(schema.sessionMessages)
			.where(eq(schema.sessionMessages.sessionId, lairId))
		const sanctumLineIds = sanctumRows
			.filter((r) => parseChannel(r.channel).slug === "sanctum")
			.map((r) => r.id)
			.sort((a, b) => a - b)

		const pushes = rec.pushes()
		recorded.lair = {
			sanctumLineIds,
			owner: await exits(lairId, ownerId),
			ownerPushes: pushes.filter((p) => p.to === "owner")
		}
		recorded.lairGuest = {
			guest: await exits(lairId, guestId),
			guestPushes: pushes.filter((p) => p.to === "guest")
		}
	})

	it("a second boot changes nothing", async () => {
		const read = async () => ({
			registrations: norm(await db.select().from(schema.registrations).orderBy(asc(schema.registrations.id))),
			routineGroups: norm(await db.select().from(schema.routineGroups).orderBy(asc(schema.routineGroups.id))),
			sceneCues: norm(await db.select().from(schema.sceneCues).orderBy(asc(schema.sceneCues.id))),
			scenes: norm(await db.select().from(schema.scenes).orderBy(asc(schema.scenes.id))),
			turnTally: norm(
				await db.select({ id: schema.sessions.id, t: schema.sessions.turnTally }).from(schema.sessions).orderBy(asc(schema.sessions.id))
			)
		})
		expect(sessionIds.length).toBe(3)
		const before = await read()
		const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
		await bootstrapPipelines(db)
		await bootstrapPipelines(db)
		const after = await read()
		expect(after).toEqual(before)
	})

	it("matches the fixture", async () => {
		const { lairGuest: _recordedGuest, ...rest } = recorded
		if (recording) {
			await fs.mkdir(path.dirname(FIXTURE), { recursive: true })
			await fs.writeFile(
				FIXTURE,
				JSON.stringify({ storyTurns: recorded.storyTurns, storyEndScene: recorded.storyEndScene, chatTurns: recorded.chatTurns, lair: recorded.lair, lairGuest: recorded.lairGuest }, null, 2) + "\n"
			)
			return
		}
		const fixture = JSON.parse(await fs.readFile(FIXTURE, "utf8"))
		const roundTrip = JSON.parse(JSON.stringify(rest))
		for (const key of Object.keys(fixture)) {
			if (key === "lairGuest") continue
			expect(roundTrip[key], key).toEqual(fixture[key])
		}
		expect(Object.keys(roundTrip).sort()).toEqual(Object.keys(fixture).filter((k) => k !== "lairGuest").sort())
		expect(Object.keys(fixture).sort()).toEqual(["chatTurns", "lair", "lairGuest", "storyEndScene", "storyTurns"])
	})

	it("the Lair's guest receives nothing of the Sanctum's scenes", async () => {
		if (recording) return
		const fixture = JSON.parse(await fs.readFile(FIXTURE, "utf8"))
		const sanctumLineIds = new Set<number>(fixture.lair.sanctumLineIds)
		const onSanctum = (channel: unknown) => typeof channel === "string" && parseChannel(channel).slug === "sanctum"
		const without = (payload: any): any => {
			if (!payload || typeof payload !== "object" || "error" in payload) return payload
			const out = { ...payload }
			if (Array.isArray(out.sceneList)) out.sceneList = out.sceneList.filter((s: any) => !onSanctum(s.channel))
			if (Array.isArray(out.cues)) out.cues = out.cues.filter((c: any) => !onSanctum(c.channel))
			if (Array.isArray(out.scenes)) out.scenes = out.scenes.filter((s: any) => !onSanctum(s.channel))
			if (Array.isArray(out.scenedMessageIds)) out.scenedMessageIds = out.scenedMessageIds.filter((id: number) => !sanctumLineIds.has(id))
			return out
		}
		const expected = {
			guest: Object.fromEntries(Object.entries(fixture.lairGuest.guest).map(([k, v]) => [k, without(v)])),
			guestPushes: fixture.lairGuest.guestPushes.map((p: any) => ({ ...p, payload: without(p.payload) }))
		}
		expect(JSON.parse(JSON.stringify(recorded.lairGuest))).toEqual(expected)
	})
})
