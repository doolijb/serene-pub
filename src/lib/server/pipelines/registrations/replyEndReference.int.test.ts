/**
 * 🚧 The reply-end reference, part 1: what the end of a reply does today for
 * automatic **read aloud** in all five core genres (Story, Guide, Chat, The
 * Lair, Dungeon Crawler) under each stored `speechReadAloud` value (`off`,
 * `make`, `play`), and what a **goal tick** does in Story (a hand tick, a tick
 * again, a sweep tick). Per case it records the lines that landed, every
 * `message-settled` kind, every read-aloud fire, the words `dispatchSpeech` was
 * asked to speak, the spoken record on the reply, the frames each member
 * received, the run rows the send created and the statements the send cost —
 * into `fixtures/replyEndReference.json`, compared on every run. A change that
 * moves read aloud or goals leaves every genre's recorded behaviour
 * byte-for-byte equal, or this test says where it moved. Record with
 * `CPL_F_RECORD=1`.
 *
 * Recorded 2026-11-30 (owner UXR1): every reply's `metadataKeys` gained
 * `replyWrittenAt`, the time the reply was written (owner UX12). Sixteen
 * added lines, one per scenario; nothing else in the file moved.
 *
 * The whole file runs with the registration cache ON (`setRegistrationCacheEnabled`):
 * it is the pub's production posture.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, gt } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { GATED_EVENTS } from "$lib/shared/sockets/interest"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 240_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, dbReady: Promise.resolve(), getCryptoSecretKey: () => "reply-end-reference-int-test-secret" }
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
const RUN_STATUS_EVENT = "sessions:runStatus"

// The card-update push (`sessions:rowChanged`) is not part of this reference, in frames or in statements:
// it is sent by a 250 ms trailing timer that nothing waits for and it reads the database when it fires,
// so whether its frames and reads land inside a case's counted window depends on machine load.
// `broadcastSessionRow` does nothing here; `sessions/rowPush.int.test.ts` covers the push itself.
vi.mock("$lib/server/sessions/rowPush", async (importOriginal) => ({
	...(await importOriginal<typeof import("$lib/server/sessions/rowPush")>()),
	broadcastSessionRow: () => {}
}))

/** What the run machinery was asked to do, in order. */
const seen = vi.hoisted(() => ({
	settled: [] as Array<{ kind: unknown; messageId: unknown }>,
	fires: [] as Array<{ action: unknown; kind: unknown; automatic: unknown; fromPressDoor: unknown; messageId: unknown }>,
	speaks: [] as Array<{ text: string | null; speakerKind: string | null }>,
	/** The sweep's answer for the next sweep call. */
	sweep: "" as string
}))

vi.mock("$lib/server/pipelines/runtime/sessionEvents", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/pipelines/runtime/sessionEvents")>()
	return {
		...real,
		emitSessionEvent: async (db: any, opts: any) => {
			if (opts.event === "core:event/message-settled@1")
				seen.settled.push({ kind: opts.payload?.kind, messageId: opts.payload?.messageId })
			return real.emitSessionEvent(db, opts)
		}
	}
})

vi.mock("$lib/server/pipelines/runtime/fireAction", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/pipelines/runtime/fireAction")>()
	return {
		...real,
		fireAction: (db: any, req: any) => {
			if (req.action === "core:spec/speak-message#read-aloud")
				seen.fires.push({
					action: req.action,
					kind: req.kind ?? null,
					automatic: req.automatic ?? false,
					fromPressDoor: req.fromPressDoor ?? false,
					messageId: req.messageId ?? null
				})
			return real.fireAction(db, req)
		}
	}
})

vi.mock("$lib/server/pipelines/runtime/dispatchSpeech", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/pipelines/runtime/dispatchSpeech")>()
	return {
		...real,
		dispatchSpeech: async (db: Db, call: any) => {
			const cues = Array.isArray(call.cues) ? call.cues.map((c: any) => String(c?.text ?? "")).join(" ") : null
			seen.speaks.push({
				text: cues && cues.length ? cues : (call.text ?? null),
				speakerKind: typeof call.speaker === "string" ? call.speaker.split(":")[0]! : null
			})
			const { storeGeneratedMedia } = await import("$lib/server/media/generatedMedia")
			const data = Buffer.alloc(80)
			const hd = Buffer.alloc(44)
			hd.write("RIFF", 0)
			hd.writeUInt32LE(36 + data.length, 4)
			hd.write("WAVEfmt ", 8)
			hd.writeUInt32LE(16, 16)
			hd.writeUInt16LE(1, 20)
			hd.writeUInt16LE(1, 22)
			hd.writeUInt32LE(8000, 24)
			hd.writeUInt32LE(16000, 28)
			hd.writeUInt16LE(2, 32)
			hd.writeUInt16LE(16, 34)
			hd.write("data", 36)
			hd.writeUInt32LE(data.length, 40)
			const [ref] = await storeGeneratedMedia(
				db,
				[{ kind: "audio", mime: "audio/wav", base64: Buffer.concat([hd, data]).toString("base64"), meta: { spoken: true } } as any],
				{ userId: call.userId ?? 0, sessionId: call.sessionId ?? null }
			)
			const cueMap = { source: "concatenated", spans: [{ startMs: 0, endMs: 10 }] }
			const spokenAs = { voice: "v", model: "m", applied: [], ignored: [] }
			return {
				audio: ref,
				cueMap,
				spokenAs,
				meta: { spokenAs, cueMap, inflection: null, template: null, at: "2026-11-20T10:00:00.000Z" },
				applied: [],
				ignored: [],
				notes: [],
				plan: null,
				isAborted: false
			}
		}
	}
})

const REPLY = 'He nodded. "Hello there," she said.'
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
		const answer = text.includes("You keep the record of a story")
			? JSON.stringify({ deltas: [], clock: [], place: [] })
			: text.includes("You keep the books of a story")
				? seen.sweep
				: REPLY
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

const EMPTY_SWEEP = { summary: { name: "", content: "" }, lore: [], cast: [], worldState: [], relationships: [], scenes: [], goals: "" }
const sweepAnswer = (goals: string) => JSON.stringify({ ...EMPTY_SWEEP, goals })

/* ── The recording socket server ─────────────────────────────────────── */

type Rec = ReturnType<typeof recordingIo>

/** Two sockets, the owner's and the guest's, each in its own user room and each wanting every gated event (a view with the session open). Every frame is kept. */
function recordingIo() {
	const log: Array<{ room: string; event: string; payload: any }> = []
	const members = [
		{ who: "owner" as const, id: ownerId },
		{ who: "guest" as const, id: guestId }
	]
	const sockets = new Map(
		members.map((m) => [
			`socket-${m.who}`,
			{ id: `socket-${m.who}`, user: { id: m.id, isAdmin: false }, interest: new Set<string>(GATED_EVENTS) }
		])
	)
	const toWho = (room: string): string => {
		for (const m of members) if (room === `user_${m.id}` || room === `socket-${m.who}`) return m.who
		return "other"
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
			sockets: { get: (id: string) => sockets.get(id), values: () => sockets.values() }
		},
		to: (room: string) => ({
			emit: (event: string, payload: any) => {
				log.push({ room, event, payload })
			}
		})
	}
	/**
	 * The frames recorded from `from` on, in emit order: who got which event, and for a line its role and spoken state.
	 * The run-status frame (`sessions:runStatus`) is not part of this reference: a trailing timer that nothing waits
	 * for sends it, so its place among the other frames depends on machine load. `runtime/runStatus` has its own tests.
	 */
	const frames = (from = 0) =>
		log.slice(from).filter((e) => e.event !== RUN_STATUS_EVENT).map((e) => {
			const row = e.payload?.sessionMessage
			const spoken = row?.metadata?.spoken
			return {
				to: toWho(e.room),
				event: e.event,
				...(row
					? { line: { role: row.role, channel: row.channel, pending: !!spoken?.pending, spoken: !!spoken?.spokenAs, narration: !!row.isNarratorResponse } }
					: {})
			}
		})
	return { io: io as any, log, frames }
}

const recorders = new Map<number, Rec>()
function recorderOf(sessionId: number): Rec {
	let r = recorders.get(sessionId)
	if (!r) {
		r = recordingIo()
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
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-f1-ref-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	;(await import("$lib/server/pipelines/registrations/resolve")).setRegistrationCacheEnabled(true)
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
			name: "Reply end reference sampling",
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
	;(await import("$lib/server/pipelines/registrations/resolve")).setRegistrationCacheEnabled(false)
	vi.useRealTimers()
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

async function session(name: string, seedKey: string, over: { withCharacter?: boolean; readAloud?: string } = {}) {
	const [p] = await db.select({ id: schema.sessionPresets.id }).from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, seedKey))
	expect(p, `preset ${seedKey}`).toBeDefined()
	const characterIds: number[] = []
	if (over.withCharacter !== false) {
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
	if (over.readAloud) {
		const [row] = await db.select({ f: schema.sessions.genreFields }).from(schema.sessions).where(eq(schema.sessions.id, sessionId))
		await db
			.update(schema.sessions)
			.set({ genreFields: { ...((row?.f ?? {}) as Record<string, unknown>), speechReadAloud: over.readAloud } as never })
			.where(eq(schema.sessions.id, sessionId))
	}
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

/**
 * Dungeon Crawler's reply: a person's line in the owner's lane (`parley`) heads the order there, and the
 * person's *Continue* on that lane has the Planner answer. The story lane has no seat yet in a new session.
 */
async function plannerTurn(sessionId: number, content: string) {
	const { insertLegacy } = await import("$lib/server/messages/store")
	await insertLegacy(db as any, { sessionId, role: "user", userId: ownerId, content, channel: "parley" } as any)
	const { emitSessionEvent } = await import("$lib/server/pipelines/runtime/sessionEvents")
	const { sessionEvents } = await import("@serene-pub/sdk")
	await emitSessionEvent(db as any, {
		sessionId,
		userId: ownerId,
		event: sessionEvents.messageDeleted,
		payload: { sessionId, cause: { kind: "edit", userId: ownerId } },
		wait: true
	})
	const { sessionsFireTurnHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsFireTurnHandler.handler(fakeSocket(ownerId, recorderOf(sessionId).io), { sessionId, channel: "parley" } as any, emit)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
}

/** A person's press, through the session's press door. */
async function press(sessionId: number, params: Record<string, unknown>) {
	const { sessionsFireActionHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsFireActionHandler.handler(
		fakeSocket(ownerId, recorderOf(sessionId).io),
		{ sessionId, runId: `press-${sessionId}-${Math.random().toString(36).slice(2)}`, ...params } as any,
		emit
	)
	await settle()
	return res
}

/** The SQL text of every statement `db` sends while `work` runs. */
async function statementsOf(work: () => Promise<void>): Promise<string[]> {
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client
	const original = client.query
	const bound = original.bind(client)
	const seenSql: string[] = []
	client.query = (...args: unknown[]) => {
		const q = args[0]
		seenSql.push(typeof q === "string" ? q : String((q as { text?: unknown } | null)?.text ?? q))
		return bound(...args)
	}
	try {
		await work()
	} finally {
		client.query = original
	}
	return seenSql
}

async function maxRunId(): Promise<number> {
	const rows = await db.select({ id: schema.pipelineRuns.id }).from(schema.pipelineRuns)
	return rows.reduce((m, x) => Math.max(m, x.id), 0)
}

async function maxLineId(sessionId: number): Promise<number> {
	const rows = await db.select({ id: schema.sessionMessages.id }).from(schema.sessionMessages).where(eq(schema.sessionMessages.sessionId, sessionId))
	return rows.reduce((m, x) => Math.max(m, x.id), 0)
}

async function runsAfter(sessionId: number, afterId: number) {
	const r = schema.pipelineRuns
	const rows = await db
		.select({ slug: r.specSlug, family: r.triggerFamily, outcome: r.outcome })
		.from(r)
		.where(and(eq(r.sessionId, sessionId), gt(r.id, afterId)))
		.orderBy(asc(r.id))
	return rows.map((x) => ({ spec: x.slug, family: x.family, outcome: x.outcome }))
}

async function linesAfter(sessionId: number, afterId: number) {
	const m = schema.sessionMessages
	return db
		.select()
		.from(m)
		.where(and(eq(m.sessionId, sessionId), gt(m.id, afterId)))
		.orderBy(asc(m.id))
}

const label = (userId: number) => (userId === ownerId ? "owner" : userId === guestId ? "guest" : `user-${userId}`)

/** Everything a step does, measured around it: the lines, run rows, frames, statements and speech machinery. */
async function watched(sessionId: number, work: () => Promise<void>, earlier: number | null = null) {
	const rec = recorderOf(sessionId)
	const lineFloor = await maxLineId(sessionId)
	const runFloor = await maxRunId()
	const from = rec.log.length
	seen.settled.length = 0
	seen.fires.length = 0
	seen.speaks.length = 0
	const sql = await statementsOf(async () => {
		await work()
		const { settleSpeechRuns } = await import("$lib/server/speech/onMessageSettled")
		await settleSpeechRuns(sessionId)
		await settle()
	})
	const rows = await linesAfter(sessionId, lineFloor)
	const indexOf = (id: unknown): number | string => {
		const at = rows.findIndex((r) => r.id === id)
		return at === -1 && earlier !== null && id === earlier ? "earlier-reply" : at
	}
	return {
		lines: rows.map((r) => ({
			role: r.role,
			channel: r.channel,
			narration: !!r.isNarratorResponse,
			content: r.content,
			spoken: !!(r.metadata as any)?.spoken?.spokenAs,
			pending: !!(r.metadata as any)?.spoken?.pending,
			metadataKeys: Object.keys((r.metadata ?? {}) as object).sort()
		})),
		settled: seen.settled.map((s) => ({ kind: s.kind, line: indexOf(s.messageId) })),
		fires: seen.fires.map((f) => ({ ...f, messageId: undefined, line: indexOf(f.messageId) })),
		speaks: [...seen.speaks],
		frames: rec.frames(from),
		runs: await runsAfter(sessionId, runFloor),
		statements: sql.length
	}
}

const FIXTURE = path.join(__dirname, "fixtures", "replyEndReference.json")
const recorded: Record<string, any> = {}
const recording = process.env.CPL_F_RECORD === "1"

const GENRES = [
	{ key: "story", seed: "core-story-living", withCharacter: true },
	{ key: "guide", seed: "core-guide-default", withCharacter: false },
	{ key: "chat", seed: "core-chat-basic", withCharacter: false },
	{ key: "lair", seed: "core-lair-default", withCharacter: true },
	{ key: "dungeonCrawler", seed: "core-dungeon-crawler-default", withCharacter: false }
]
const MODES = ["off", "make", "play"]

describe("the reply-end reference: read aloud", () => {
	for (const genre of GENRES) {
		for (const mode of MODES) {
			it(`${genre.key} · speechReadAloud ${mode}: one line, one reply`, async () => {
				const sessionId = await session(`${genre.key} ${mode}`, genre.seed, { withCharacter: genre.withCharacter, readAloud: mode })
				recorded[`readAloud.${genre.key}.${mode}`] = norm(
					await watched(sessionId, () => (genre.key === "dungeonCrawler" ? plannerTurn(sessionId, "Greet me.") : send(sessionId, "Greet me.")))
				)
			})
		}
	}

	it("story · speechReadAloud off: a person's manual Read aloud press, before and after a voice model is set", async () => {
		const sessionId = await session("story manual", "core-story-living", { readAloud: "off" })
		await send(sessionId, "Greet me.")
		const [reply] = (await db.select().from(schema.sessionMessages).where(eq(schema.sessionMessages.sessionId, sessionId)).orderBy(asc(schema.sessionMessages.id))).filter(
			(r) => r.role !== "user"
		)
		expect(reply, "the story replied").toBeDefined()
		const pressRead = async () => {
			let response: any = null
			const w = await watched(
				sessionId,
				async () => {
					response = await press(sessionId, { action: "core:spec/speak-message#read-aloud", messageId: reply!.id })
				},
				reply!.id
			)
			const [row] = await db.select({ metadata: schema.sessionMessages.metadata }).from(schema.sessionMessages).where(eq(schema.sessionMessages.id, reply!.id))
			const spoken = (row?.metadata as any)?.spoken
			return norm({ error: response?.error ?? null, replySpoken: !!spoken?.spokenAs, replyPending: !!spoken?.pending, ...w })
		}
		// The verb is offered only where a model can speak (an unserved pipeline's action is off); the Read aloud setting is the automatic trigger's.
		recorded["readAloud.story.off.manualPress.noVoiceModel"] = await pressRead()
		const [voiceConn] = await db.insert(schema.connections).values({ name: "Voice", type: "openai", baseUrl: "http://voice/v1" }).returning()
		const { ensureConnectionModel } = await import("$lib/server/connections/models")
		const voiceModelId = (await ensureConnectionModel(db, voiceConn!.id, "voice-1"))!.id
		const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
		await setCapabilityDefault(db, "text->audio", { connectionId: voiceConn!.id, connectionModelId: voiceModelId, samplingConfigId: null } as any)
		;(await import("$lib/server/pipelines/registrations/unserved")).invalidateUnserved()
		recorded["readAloud.story.off.manualPress.voiceModel"] = await pressRead()
	})
})

describe("the reply-end reference: goals (Story)", () => {
	const GOALS_ACTION = "core:annex#story-goals"

	async function swept(name: string, sweepCadence: boolean) {
		const sessionId = await session(name, "core-story-living", { readAloud: "off" })
		const { applyLegacyTasks, setRoutineCadenceOptions } = await import("$lib/server/utils/testDb")
		await applyLegacyTasks(db, sessionId, {
			v: 1,
			tasks: Object.fromEntries(
				Object.entries({ goals: "full", "goal-reached": "full", summary: "off", lore: "off", cast: "off", scenes: "off", "world-state": "off", relationships: "off" }).map(([k, mode]) => [k, { mode }])
			)
		})
		if (sweepCadence) {
			const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
			const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
			const sweep = (await effectiveRegistrations(db as never, sessionId))!.effective.find((r) => r.pipeline === STORY_SWEEP_SPEC_ID)!
			await setRoutineCadenceOptions(db, sessionId, sweep.key, { n: 1 })
		}
		return sessionId
	}

	/** Notification rows raised since `floor`, recipients as owner/guest labels. */
	async function raisedAfter(sessionId: number, floor: number) {
		const n = schema.notifications
		const rows = await db
			.select()
			.from(n)
			.where(and(eq(n.kind, "core:notification/goal-reached@1"), gt(n.id, floor)))
			.orderBy(asc(n.id))
		const swap = (s: string) => s.replaceAll(`session:${sessionId}`, "session:<session>").replaceAll(`/sessions/${sessionId}`, "/sessions/<session>")
		return rows.map((r) => ({ to: label(r.userId), kind: r.kind, regarding: swap(r.regarding), href: swap(r.href), vars: r.vars }))
	}
	async function maxNotificationId() {
		const rows = await db.select({ id: schema.notifications.id }).from(schema.notifications)
		return rows.reduce((m, x) => Math.max(m, x.id), 0)
	}
	const goalsNote = (v: string) => ({ action: GOALS_ACTION, payload: { value: v } })
	async function pressGoals(sessionId: number, value: string) {
		const res = await press(sessionId, goalsNote(value))
		expect(res?.error, res?.error).toBeUndefined()
		return res
	}
	async function goalStep(sessionId: number, work: () => Promise<void>) {
		const floor = await maxNotificationId()
		const w = await watched(sessionId, work)
		return norm({ ...w, notifications: await raisedAfter(sessionId, floor) })
	}

	it("a hand tick says the goal once on main and tells every member", async () => {
		const sessionId = await swept("hand tick", false)
		await goalStep(sessionId, () => pressGoals(sessionId, "- [ ] Find the key").then(() => {}))
		recorded["goals.handTick"] = await goalStep(sessionId, () => pressGoals(sessionId, "- [x] Find the key").then(() => {}))
		expect(recorded["goals.handTick"].lines.some((l: any) => l.narration && l.content === "Goal reached: Find the key."), "the goal was said").toBe(true)
		// Ticked again: untick, then tick again says it again.
		await goalStep(sessionId, () => pressGoals(sessionId, "- [ ] Find the key").then(() => {}))
		recorded["goals.tickedAgain"] = await goalStep(sessionId, () => pressGoals(sessionId, "- [x] Find the key").then(() => {}))
		expect(recorded["goals.tickedAgain"].lines.some((l: any) => l.content === "Goal reached: Find the key."), "said again").toBe(true)
	})

	it("a sweep tick says the goal once on main and tells every member", async () => {
		const sessionId = await swept("sweep tick", true)
		seen.sweep = sweepAnswer("- [ ] Find the key")
		await send(sessionId, "We look for the key.")
		await settle()
		seen.sweep = sweepAnswer("- [x] Find the key")
		recorded["goals.sweepTick"] = await goalStep(sessionId, () => send(sessionId, "We find the key."))
		expect(recorded["goals.sweepTick"].lines.some((l: any) => l.content === "Goal reached: Find the key."), "the sweep's tick was said").toBe(true)
	})
})

describe("the reply-end reference: the fixture", () => {
	it("matches the fixture", async () => {
		const roundTrip = JSON.parse(JSON.stringify(recorded))
		if (recording) {
			await fs.mkdir(path.dirname(FIXTURE), { recursive: true })
			const ordered = Object.fromEntries(Object.keys(roundTrip).sort().map((k) => [k, roundTrip[k]]))
			await fs.writeFile(FIXTURE, JSON.stringify(ordered, null, 2) + "\n")
			return
		}
		const fixture = JSON.parse(await fs.readFile(FIXTURE, "utf8"))
		// Every key is compared, so one run names every place the behaviour moved.
		for (const key of Object.keys(fixture)) expect.soft(roundTrip[key], key).toEqual(fixture[key])
		expect(Object.keys(roundTrip).sort()).toEqual(Object.keys(fixture).sort())
	})
})
