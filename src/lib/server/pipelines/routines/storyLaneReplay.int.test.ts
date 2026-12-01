/**
 * 🚧 The story lane's replay fixture: what Story · Living and Chat do over
 * a run of turns — cadence firings, the moments emitted, the routine runs,
 * the stored turn tally, the statements a turn costs, Back and Forward —
 * recorded into `fixtures/storyLaneReplay.json` and compared on every run.
 * A change to how the lane is tallied or rewound leaves every shipped
 * genre's recorded behaviour byte-for-byte equal, or this test says where it
 * moved. Record with `CPL_C_RECORD=1`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, gt } from "drizzle-orm"
import { sessionEvents } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { forgetLaneShapes } from "$lib/server/channels/lanes"

vi.setConfig({ testTimeout: 240_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "story-lane-replay-int-test-secret" }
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
let bookId: number
const fakeSocket = (uid: number) => ({ user: { id: uid, isAdmin: false }, io: quietIo() }) as any
const emit = () => {}
function quietIo() {
	return {
		sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => undefined, values: () => [].values() } },
		to: () => ({ emit: () => {} })
	}
}
async function settle() {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-c-replay-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "replay-owner")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "replay-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Story lane replay sampling",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 300, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", { connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id })
	const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: "The Mill" }).returning()
	bookId = book!.id
	;(await import("./runs")).setRoutinesEnabled(true)
}, 180_000)

afterAll(async () => {
	;(await import("./runs")).setRoutinesEnabled(false)
	;(await import("./tick")).stopSystemTick()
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
	return sessionId
}

async function send(sessionId: number, content = "We walk to the mill.") {
	const { sessionMessagesSendPersonaMessageHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionMessagesSendPersonaMessageHandler.handler(
		fakeSocket(ownerId),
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

/** The turn and round moments emitted since the last `emitted.length = 0`. */
function moments() {
	return emitted
		.filter((e) => e.event === sessionEvents.turnEnded || e.event === sessionEvents.roundEnded)
		.map(({ event, payload: p }) => ({
			event,
			messageId: p.messageId ?? null,
			lane: p.lane ?? null,
			turn: p.turn ?? null,
			round: p.round ?? null,
			speaker: p.speaker ?? null,
			speakers: p.speakers ?? null,
			turnsBy: p.turnsBy ?? null
		}))
}

async function tallyOf(sessionId: number) {
	const [row] = await db.select({ t: schema.sessions.turnTally }).from(schema.sessions).where(eq(schema.sessions.id, sessionId))
	return row?.t ?? null
}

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

async function turnsOf(sessionId: number, lines: number) {
	const out: unknown[] = []
	for (let i = 1; i <= lines; i++) {
		asked.length = 0
		emitted.length = 0
		const before = await maxRunId()
		// The lane shape cache expires by wall clock; every counted turn starts
		// without it so the statement total never depends on how fast the run is.
		forgetLaneShapes()
		const sql = await statementsOf(() => send(sessionId, `Line ${i}.`))
		out.push({
			line: i,
			asked: [...asked],
			moments: moments(),
			routineRuns: await routineRunsAfter(sessionId, before),
			turnTally: await tallyOf(sessionId),
			statements: counts(sql)
		})
	}
	return out
}

async function backAndForward(sessionId: number) {
	const rewind = await import("$lib/server/sessions/rewind")
	const state0 = await rewind.rewindStateOf(db as any, sessionId)
	const unitIds = await rewind.rewindUnitIds(db as any, sessionId)
	const tallyBefore = await tallyOf(sessionId)
	const back: any = await rewind.rewindTurn(db as any, { sessionId, userId: ownerId })
	const tallyAfterBack = await tallyOf(sessionId)
	const stateAfterBack = await rewind.rewindStateOf(db as any, sessionId)
	const forward: any = await rewind.forwardTurn(db as any, { sessionId, userId: ownerId })
	const tallyAfterForward = await tallyOf(sessionId)
	expect(tallyAfterForward).toEqual(tallyBefore)
	return {
		rewindState: state0,
		rewindUnitIds: unitIds,
		back: back.ok ? { messageIds: back.messageIds, ahead: back.ahead } : back,
		turnTallyAfterBack: tallyAfterBack,
		rewindStateAfterBack: stateAfterBack,
		forward: forward.ok ? { messageIds: forward.messageIds, ahead: forward.ahead } : forward,
		turnTallyAfterForward: tallyAfterForward
	}
}

const FIXTURE = path.join(__dirname, "fixtures", "storyLaneReplay.json")
const recorded: Record<string, unknown> = {}
let fixture: Record<string, unknown> = {}
const recording = process.env.CPL_C_RECORD === "1"

describe("the story lane replay", () => {
	let storyId: number
	let chatId: number

	it("Story · Living: four turns, Back and Forward, an aside", async () => {
		storyId = await session("Replay Story", "core-story-living")
		recorded.storyTurns = await turnsOf(storyId, 4)
		recorded.storyBackForward = await backAndForward(storyId)

		const [msg] = await db
			.insert(schema.sessionMessages)
			.values({ sessionId: storyId, role: "user", userId: ownerId, content: "Aside.", channel: "aside", metadata: {} } as any)
			.returning({ id: schema.sessionMessages.id })
		emitted.length = 0
		const { noteLineLanded } = await import("./moments")
		const sql = await statementsOf(() => noteLineLanded(db as any, { sessionId: storyId, userId: ownerId, messageId: msg!.id }))
		recorded.asideLine = { moments: moments(), turnTally: await tallyOf(storyId), statements: counts(sql) }
	})

	it("Chat: three turns, Back and Forward", async () => {
		chatId = await session("Replay Chat", "core-chat-basic", false)
		recorded.chatTurns = await turnsOf(chatId, 3)
		recorded.chatBackForward = await backAndForward(chatId)
	})

	it("a second boot changes no turn tally", async () => {
		const read = async () =>
			JSON.stringify(await db.select({ id: schema.sessions.id, t: schema.sessions.turnTally }).from(schema.sessions).orderBy(asc(schema.sessions.id)))
		const first = await read()
		const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
		await bootstrapPipelines(db)
		await bootstrapPipelines(db)
		expect(await read()).toBe(first)
	})

	it("matches the fixture", async () => {
		if (recording) {
			await fs.writeFile(FIXTURE, JSON.stringify(recorded, null, 2) + "\n")
			return
		}
		fixture = JSON.parse(await fs.readFile(FIXTURE, "utf8"))
		const roundTrip = JSON.parse(JSON.stringify(recorded))
		for (const key of Object.keys(fixture)) expect(roundTrip[key], key).toEqual(fixture[key])
		expect(Object.keys(roundTrip).sort()).toEqual(Object.keys(fixture).sort())
	})
})
