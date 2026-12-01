/**
 * 🚧 The scene-summary reference: what scene summaries, earlier scenes, Close
 * out, the settle line and the table line do over a run of turns — Story ·
 * Living (ten sends, *Summarize all*, a person's saved summary, an eleventh
 * send, Close out twice, a world summary), Chat (three sends, Close out) and
 * The Dungeon Crawler's table line — recorded into
 * `fixtures/sceneSummaryReference.json` and compared on every run. Each
 * measured window ends only after the background summaries have finished. A
 * change to how scenes are summarized, listed as earlier scenes, closed out or
 * settled leaves every shipped genre's recorded behaviour byte-for-byte equal,
 * or this test says where it moved. Record with `CPL_D_RECORD=1`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, gt, isNotNull, isNull } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 300_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "scene-summary-reference-int-test-secret" }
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

/** Which call asked what, and the prompt each reply call received. */
const asked = vi.hoisted(() => [] as string[])
const replyPrompts = vi.hoisted(() => [] as any[])
class FakeAdapter {
	injected: any
	/** What a summarize step hands the constructor: its system prompt and a session whose one line is the user prompt. */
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
		const text = JSON.stringify(
			this.injected ?? {
				systemPrompt: this.opts?.systemPrompt ?? null,
				user: (this.opts?.session?.sessionMessages ?? []).map((m: any) => m?.content)
			}
		)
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
		asked.push(kind)
		if (kind === "reply") replyPrompts.push(this.injected)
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

let ownerId: number
let guestId: number
let bookId: number
let samplingId: number
/** The database client's own `query`, taken before any statement counting patches it: the quiescence poll uses it, so polls are never counted. */
let rawQuery: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>

/** The Reply loadout's window for the Story session: small enough that every line but the newest leaves the prompt, so a summarized scene's lines are gone and *Earlier in the story* renders (from send 9). The summary steps read the Extraction loadout's own window. */
const STORY_CONTEXT_TOKENS = 1700
const STORY_RESPONSE_TOKENS = 300
const NORMAL_CONTEXT_TOKENS = 8192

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
	/** The scene and summary pushes recorded from `from` on, per member, in emit order. */
	const pushes = (from = 0) =>
		log
			.slice(from)
			.filter((e) => e.event.startsWith("scenes:") || e.event.startsWith("sessions:summar"))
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

/** `JSON.parse(JSON.stringify(x))` with every ISO timestamp string made `<time>` and every uuid `<uuid>`. */
function norm(x: unknown): any {
	const walk = (v: any): any => {
		if (typeof v === "string") {
			if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return "<time>"
			if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return "<uuid>"
			return v
		}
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
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-d2-ref-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => any } }).$client
	rawQuery = client.query.bind(client)
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "ref2-owner")).id
	guestId = (await createTestUser(db, "ref2-guest")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "reference-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Scene summary reference sampling",
			isImmutable: false,
			values: { contextTokens: NORMAL_CONTEXT_TOKENS, responseTokens: STORY_RESPONSE_TOKENS, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	samplingId = sampling!.id
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", { connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id })
	// The Extraction loadout (summaries, the state keeper) reads its own pair at the normal window; only the Reply loadout reads the shrunken one.
	const [extractionSampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Scene summary reference extraction sampling",
			isImmutable: false,
			values: { contextTokens: NORMAL_CONTEXT_TOKENS, responseTokens: STORY_RESPONSE_TOKENS, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	await db
		.update(schema.loadouts)
		.set({ connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: extractionSampling!.id, mergedInto: null })
		.where(eq(schema.loadouts.seedKey, "core:loadout/extraction@1"))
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

async function setContextTokens(contextTokens: number) {
	await db
		.update(schema.samplingConfigs)
		.set({ values: { contextTokens, responseTokens: STORY_RESPONSE_TOKENS, temperature: 0.2 } } as any)
		.where(eq(schema.samplingConfigs.id, samplingId))
}

/** A session of `seedKey` with one character (unless `withCharacter` is false), the shared book attached when it is created (`attach`: a genre with no lorebook attachment takes none), and the guest joined. */
async function session(name: string, seedKey: string, withCharacter = true, attach = true) {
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
		{ session: { name, presetId: p!.id, ...(attach ? { lorebookId: bookId } : {}) }, characterIds, personaIds: [], characterPositions: {}, tags: [] } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
	const sessionId = res.session.id as number
	await db.insert(schema.sessionGuests).values({ sessionId, userId: guestId, isPlayer: false })
	return sessionId
}

/** Waits until the session's background summaries have finished: no `running` scene and no unfinished scene-summarize activity of the owner, three polls in a row. */
async function quiesce(sessionId: number) {
	const { activityStore } = await import("$lib/server/utils/activityStore")
	const started = Date.now()
	let stable = 0
	let still = ""
	while (stable < 3) {
		await settle()
		const running = await rawQuery(`select id from scenes where session_id = $1 and summary_status = 'running'`, [sessionId])
		const open = activityStore
			.getFor(ownerId, false)
			.filter((a) => a.kind === "scene_summarize" && (a as any).status === "running")
		still = [
			...running.rows.map((r) => `scene ${r.id} is running`),
			...open.map((a) => `activity for scene ${(a as any).sceneId} is running`)
		].join("; ")
		stable = still ? 0 : stable + 1
		if (Date.now() - started > 60_000) throw new Error(`Session ${sessionId} did not go quiet in 60 s: ${still}`)
		await new Promise((r) => setTimeout(r, 30))
	}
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

async function scenesOf(sessionId: number) {
	const rows = await db.select().from(schema.scenes).where(eq(schema.scenes.sessionId, sessionId)).orderBy(asc(schema.scenes.id))
	return rows.map((s) => ({
		id: s.id,
		channel: s.channel,
		openedAtMessageId: s.openedAtMessageId,
		closedAtMessageId: s.closedAtMessageId,
		name: s.name,
		summary: s.summary,
		summaryStatus: s.summaryStatus,
		summaryOrigin: s.summaryOrigin,
		processedBySpecId: s.processedBySpecId,
		historyEntryId: s.historyEntryId
	}))
}

async function settledOf(sessionId: number) {
	const { settledLineOf } = await import("$lib/server/sessions/settle")
	const [row] = await db.select({ c: schema.sessions.settledMessageId }).from(schema.sessions).where(eq(schema.sessions.id, sessionId))
	return { line: await settledLineOf(db as any, sessionId), column: row?.c ?? null }
}

function stringsOf(v: any, out: string[] = []): string[] {
	if (typeof v === "string") out.push(v)
	else if (Array.isArray(v)) for (const x of v) stringsOf(x, out)
	else if (v && typeof v === "object") for (const x of Object.values(v)) stringsOf(x, out)
	return out
}

/** The *Earlier in the story* block as the reply prompt received it, or null when absent. */
function earlierBlockOf(prompt: any): string | null {
	if (!prompt) return null
	for (const s of stringsOf(prompt)) {
		const i = s.indexOf("Earlier in the story:")
		if (i < 0) continue
		const m = /Earlier in the story:\n```json\n[\s\S]*?\n```/.exec(s.slice(i))
		return m ? m[0] : s.slice(i, i + 4000)
	}
	return null
}

/** One send, its window ended by quiescence, recorded. */
async function turn(sessionId: number, line: number) {
	const rec = recorderOf(sessionId)
	asked.length = 0
	emitted.length = 0
	replyPrompts.length = 0
	const runsBefore = await maxRunId()
	const from = rec.log.length
	const sql = await statementsOf(async () => {
		await send(sessionId, `Line ${line}.`)
		await quiesce(sessionId)
	})
	const { sceneSummaryDueOf } = await import("./sceneSummaryDue")
	const { earlierScenesOf } = await import("./earlierScenes")
	return {
		line,
		asked: [...asked],
		routineRuns: await routineRunsAfter(sessionId, runsBefore),
		statements: counts(sql),
		due: await sceneSummaryDueOf(db as any, sessionId, { depth: 2 }),
		scenes: await scenesOf(sessionId),
		earlier: norm(await earlierScenesOf(db as any, sessionId)),
		earlierBlock: earlierBlockOf(replyPrompts[replyPrompts.length - 1]),
		settled: await settledOf(sessionId),
		pushes: rec.pushes(from)
	}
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
	const { emitRec, settled } = emitRecorder()
	await sceneCloseHandler.handler(fakeSocket(ownerId, rec.io), { sceneId: open.id, atMessageId } as any, emitRec as any)
	await settle()
	await settled()
	await quiesce(sessionId)
}

/** A press of a handler: its reply or its refusal sentence, its emits, its pushes, its statements; the window ends after the background summaries. */
async function press(sessionId: number, run: (emitRec: any) => Promise<unknown>) {
	const rec = recorderOf(sessionId)
	const { emitRec, events, settled } = emitRecorder()
	const from = rec.log.length
	let reply: any
	const sql = await statementsOf(async () => {
		try {
			reply = norm(await run(emitRec))
		} catch (e) {
			reply = { error: e instanceof Error ? e.message : String(e) }
		}
		await settle()
		await quiesce(sessionId)
	})
	await settled()
	return { reply, emitted: events, pushes: rec.pushes(from), statements: counts(sql) }
}

const FIXTURE = path.join(__dirname, "fixtures", "sceneSummaryReference.json")
const recorded: Record<string, any> = {}
const recording = process.env.CPL_D_RECORD === "1"
const sessionIds: number[] = []
let storySid = 0

describe("the scene-summary reference", () => {
	it("Story · Living: ten sends, Summarize all, a saved summary, Close out, a world summary", async () => {
		await setContextTokens(STORY_CONTEXT_TOKENS)
		storySid = await session("Reference Story", "core-story-living")
		sessionIds.push(storySid)
		const { noteTimeAction } = await import("./boundaryWatcher")
		const before: Record<number, () => Promise<void>> = {
			1: () => setWorld(storySid, "the mill"),
			4: () => setWorld(storySid, "the road"),
			6: () => noteTimeAction(db as any, { sessionId: storySid, cause: "person" }),
			8: () => setWorld(storySid, "the inn")
		}
		const turns: unknown[] = []
		for (let i = 1; i <= 10; i++) {
			if (before[i]) await before[i]!()
			turns.push(await turn(storySid, i))
			if (i === 6) await endSceneHere(storySid)
		}
		recorded.storyTurns = turns

		const { sceneProcessAllHandler, saveSceneSummary } = await import("$lib/server/sockets/scenes")
		const { earlierScenesOf } = await import("./earlierScenes")
		const rec = recorderOf(storySid)

		// 1. Summarize all
		{
			const out = await press(storySid, (emitRec) =>
				sceneProcessAllHandler.handler(fakeSocket(ownerId, rec.io), { sessionId: storySid } as any, emitRec)
			)
			recorded.summarizeAll = {
				reply: out.reply,
				emitted: out.emitted,
				scenesAfter: await scenesOf(storySid),
				statements: out.statements
			}
		}

		// 2. A person saves a summary: the settle
		{
			const rows = await scenesOf(storySid)
			const closed = rows.filter((s) => s.closedAtMessageId != null).sort((a, b) => a.closedAtMessageId! - b.closedAtMessageId! || a.id - b.id)
			const notByPerson = closed.filter((s) => !(s.summaryStatus === "done" && s.summaryOrigin !== "routine"))
			const target = (notByPerson.length ? notByPerson : closed)[0]
			expect(target, "a closed scene to settle through").toBeDefined()
			const beforeSettle = await settledOf(storySid)
			let saveError: string | null = null
			const sql = await statementsOf(async () => {
				try {
					await saveSceneSummary({
						by: "person",
						userId: ownerId,
						params: { scene: { id: target!.id, summary: "The mill is behind them." } } as any,
						io: rec.io
					})
				} catch (e) {
					saveError = e instanceof Error ? e.message : String(e)
				}
				await settle()
				await quiesce(storySid)
			})
			const afterSettle = await settledOf(storySid)
			const newLine = afterSettle.line ?? 0
			const filedUnder: unknown[] = []
			for (const [table, rowsOf] of [
				["attributeValues", await db.select().from(schema.attributeValues).where(eq(schema.attributeValues.sessionId, storySid)).orderBy(asc(schema.attributeValues.id))],
				["attributeConfigs", await db.select().from(schema.attributeConfigs).where(eq(schema.attributeConfigs.sessionId, storySid)).orderBy(asc(schema.attributeConfigs.id))]
			] as const) {
				for (const r of rowsOf as any[]) {
					if (r.validFromMessageId != null && r.validFromMessageId > newLine) continue
					filedUnder.push({
						table,
						id: r.id,
						slotId: r.slotId,
						historyEntryId: r.historyEntryId,
						validFromMessageId: r.validFromMessageId,
						sourceMessageId: r.sourceMessageId
					})
				}
			}
			recorded.settle = {
				sceneId: target!.id,
				saveError,
				before: beforeSettle,
				after: afterSettle,
				filedUnder,
				earlierAfter: norm(await earlierScenesOf(db as any, storySid)),
				statements: counts(sql)
			}
		}

		// 3. One more send
		recorded.afterSettleSend = await turn(storySid, 11)

		// 4. Close out, then again
		{
			const { closeOutStretchOf } = await import("$lib/server/sessions/closeOut")
			const { sessionsCloseOutHandler } = await import("$lib/server/sockets/sessionArchive")
			const stretchBefore = await closeOutStretchOf(db as any, storySid)
			const out = await press(storySid, (emitRec) =>
				sessionsCloseOutHandler.handler(fakeSocket(ownerId, rec.io), { sessionId: storySid } as any, emitRec)
			)
			const filedIds: number[] = (out.reply as any)?.sceneIds ?? []
			const filed = (await scenesOf(storySid))
				.filter((s) => filedIds.includes(s.id))
				.map((s) => ({ id: s.id, channel: s.channel, opened: s.openedAtMessageId, closed: s.closedAtMessageId, name: s.name, summaryStatus: s.summaryStatus }))
			recorded.closeOut = {
				stretchBefore,
				reply: out.reply,
				filed,
				emitted: out.emitted,
				pushes: out.pushes,
				scenesAfter: await scenesOf(storySid),
				settledAfter: await settledOf(storySid),
				statements: out.statements
			}
			const again = await press(storySid, (emitRec) =>
				sessionsCloseOutHandler.handler(fakeSocket(ownerId, rec.io), { sessionId: storySid } as any, emitRec)
			)
			recorded.closeOutAgain = { reply: again.reply, emitted: again.emitted }
		}

		// 5. Summarize the world
		{
			const { sessionsSummarizeHandler } = await import("$lib/server/sockets/summarize")
			const { activityStore } = await import("$lib/server/utils/activityStore")
			const out = await press(storySid, (emitRec) =>
				sessionsSummarizeHandler.handler(
					fakeSocket(ownerId, rec.io),
					{ sessionId: storySid, messageIds: "all", loreType: "world" } as any,
					emitRec
				)
			)
			const activity = activityStore
				.getFor(ownerId, false)
				.find((a) => a.kind === "session_summarize" && (a as any).sessionId === storySid) as any
			recorded.summarizeWorld = {
				reply: out.reply,
				emittedEvents: out.emitted.map((e) => e.event),
				// The ids the run read: the save step's sources, parked on the summarize activity.
				requestMessageIds: activity?.pendingResult?.sourceIds ?? null,
				statements: out.statements
			}
		}

		await setContextTokens(NORMAL_CONTEXT_TOKENS)
	})

	it("Chat: three sends, Close out", async () => {
		const chatSid = await session("Reference Chat", "core-chat-basic", false)
		sessionIds.push(chatSid)
		const turns: unknown[] = []
		for (let i = 1; i <= 3; i++) turns.push(await turn(chatSid, i))
		recorded.chatTurns = turns
		const { closeOutStretchOf } = await import("$lib/server/sessions/closeOut")
		const { sessionsCloseOutHandler } = await import("$lib/server/sockets/sessionArchive")
		const rec = recorderOf(chatSid)
		const stretchBefore = await closeOutStretchOf(db as any, chatSid)
		const out = await press(chatSid, (emitRec) =>
			sessionsCloseOutHandler.handler(fakeSocket(ownerId, rec.io), { sessionId: chatSid } as any, emitRec)
		)
		const filedIds: number[] = (out.reply as any)?.sceneIds ?? []
		const filed = (await scenesOf(chatSid))
			.filter((s) => filedIds.includes(s.id))
			.map((s) => ({ id: s.id, channel: s.channel, opened: s.openedAtMessageId, closed: s.closedAtMessageId, name: s.name, summaryStatus: s.summaryStatus }))
		recorded.chatCloseOut = {
			stretchBefore,
			reply: out.reply,
			filed,
			emitted: out.emitted,
			pushes: out.pushes,
			scenesAfter: await scenesOf(chatSid),
			settledAfter: await settledOf(chatSid),
			statements: out.statements
		}
	})

	it("Table line: The Dungeon Crawler writes it, Story keeps no table", async () => {
		const dcSid = await session("Reference Table", "core-dungeon-crawler-default", true, false)
		sessionIds.push(dcSid)
		const { insertLegacy } = await import("$lib/server/messages/store")
		const { sayOnTable } = await import("$lib/server/sessions/tableLine")
		const line = async (content: string) =>
			(await insertLegacy(db as any, { sessionId: dcSid, role: "user", userId: ownerId, content, channel: "main" } as any)).id
		const mainLineIds = [await line("We open the door."), await line("We step inside.")]
		const written = await sayOnTable(db as any, null, dcSid, "A potion changes hands.")
		const m = schema.sessionMessages
		const [row] = written ? await db.select().from(m).where(eq(m.id, written.id)) : []
		recorded.tableLine = {
			mainLineIds,
			written: written != null,
			row: row ? norm({ channel: row.channel, role: row.role, content: row.content, metadata: row.metadata }) : null,
			story: norm(await sayOnTable(db as any, null, storySid, "x"))
		}
	})

	it("a second boot changes nothing", async () => {
		const read = async () => ({
			scenes: norm(await db.select().from(schema.scenes).orderBy(asc(schema.scenes.id))),
			settled: norm(
				await db.select({ id: schema.sessions.id, s: schema.sessions.settledMessageId }).from(schema.sessions).orderBy(asc(schema.sessions.id))
			),
			registrations: norm(await db.select().from(schema.registrations).orderBy(asc(schema.registrations.id)))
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
		if (recording) {
			await fs.mkdir(path.dirname(FIXTURE), { recursive: true })
			await fs.writeFile(FIXTURE, JSON.stringify(recorded, null, 2) + "\n")
			return
		}
		const fixture = JSON.parse(await fs.readFile(FIXTURE, "utf8"))
		const roundTrip = JSON.parse(JSON.stringify(recorded))
		// The press of *Summarize all* reads the scene summarizer's state first (CP6): its statements are the recorded
		// ones plus what one `summaryRegistrationStateOf` call costs, measured here with the file's own counter.
		const { summaryRegistrationStateOf } = await import("$lib/server/pipelines/registrations/summaryRegistration")
		const stateRead = counts(await statementsOf(async () => void (await summaryRegistrationStateOf(db as any, storySid, "scene"))))
		for (const key of Object.keys(fixture)) {
			if (key === "summarizeAll") {
				expect(roundTrip[key].statements, "summarizeAll.statements").toEqual({
					total: fixture[key].statements.total + stateRead.total,
					sessionsSelects: fixture[key].statements.sessionsSelects + stateRead.sessionsSelects
				})
				expect({ ...roundTrip[key], statements: null }, key).toEqual({ ...fixture[key], statements: null })
				continue
			}
			expect(roundTrip[key], key).toEqual(fixture[key])
		}
		expect(Object.keys(roundTrip).sort()).toEqual(Object.keys(fixture).sort())
	})
})
