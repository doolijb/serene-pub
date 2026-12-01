/**
 * 🚧 Keep running while nobody is playing at runtime (`sessions.idle_run_minutes`;
 * RN2, rg-1e; RGN7): null is off, and a firing whose chain began at a system tick
 * runs only while someone is playing the session (tab on screen, acted within 10
 * minutes), pausing once with its own sentence when nobody is; n minutes is a session layer of the idle
 * timeout; a chain that began at a send, and Run now, are not governed.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "keep-running-int-test-secret" }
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
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-keep-running-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "keep-running-owner")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "keep-running-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Keep running test sampling",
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

async function living(name: string) {
	const [p] = await db.select({ id: schema.sessionPresets.id }).from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, "core-story-living"))
	const [c] = await db.insert(schema.characters).values({ userId: ownerId, name: `Maren ${name}`, description: "A miller.", isPersona: false }).returning()
	const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsCreateHandler.handler(
		fakeSocket(ownerId),
		{ session: { name, presetId: p!.id }, characterIds: [c!.id], personaIds: [], characterPositions: {}, tags: [] } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	const sessionId = res.session.id as number
	await db.update(schema.sessions).set({ lorebookId: bookId }).where(eq(schema.sessions.id, sessionId))
	return sessionId
}

/** A fresh session, one interaction since the app started, Keep running at `minutes` (null: off, as every session starts). */
async function playing(name: string, minutes: number | null) {
	const interaction = await import("./interaction")
	const sessionId = await living(name)
	if (minutes != null) await db.update(schema.sessions).set({ idleRunMinutes: minutes }).where(eq(schema.sessions.id, sessionId))
	interaction._resetInteractions()
	await interaction.noteInteraction(db as never, sessionId, "line")
	return sessionId
}

/** A routine of the session's own on `cadence`; its registration key. */
async function ownRoutine(sessionId: number, cadence: import("@serene-pub/sdk").CadenceRef, pipeline: string) {
	const { register } = await import("@serene-pub/sdk")
	const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
	const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
	const decl = register(cadence, pipeline)
	await upsertRow(db as never, rowOfDecl(decl, { kind: "session", sessionId }, "admin"))
	return decl.key
}

const EVERY_5 = { every: 5, unit: "minutes" } as const

async function tickAt(at: number) {
	const { systemTick } = await import("./tick")
	await systemTick(db as never, at)
	await settle()
}

const rowsOf = async (sessionId: number, key: string) =>
	db
		.select({ id: schema.pipelineRuns.id, outcome: schema.pipelineRuns.outcome, haltReason: schema.pipelineRuns.haltReason })
		.from(schema.pipelineRuns)
		.where(and(eq(schema.pipelineRuns.sessionId, sessionId), eq(schema.pipelineRuns.registrationKey, key)))
		.orderBy(asc(schema.pipelineRuns.id))

const groupRunsOf = async (sessionId: number) =>
	(await db.select({ runs: schema.sessions.routineGroupRuns }).from(schema.sessions).where(eq(schema.sessions.id, sessionId)))[0]!.runs

const pausedLines = async (sessionId: number, key: string) =>
	(await (await import("./log")).routineLog(db as never, sessionId)).filter((e) => e.kind === "paused" && e.registrationKey === key)

/** Run `work` with the clock `minutes` ahead. */
async function laterBy<T>(minutes: number, work: () => Promise<T>): Promise<T> {
	const real = Date.now.bind(Date)
	const spy = vi.spyOn(Date, "now").mockImplementation(() => real() + minutes * 60_000)
	try {
		return await work()
	} finally {
		spy.mockRestore()
	}
}

/**
 * Bind a stub `io` in which `holders` (user ids) each have `sessionId` open; none: nobody does.
 * Each holder's page reports (on screen, acted) through the real accept path unless `reported` is false;
 * `visible: false` reports a hidden tab. Returns the sockets.
 */
async function holdOpen(
	sessionId: number,
	holders: number[],
	opts: { visible?: boolean; reported?: boolean; ask?: (sessionId: number) => void } = {}
) {
	const { installHeldOpen, acceptPlayingReport, settleHeldOpen } = await import("$lib/server/sessions/heldOpen")
	const sockets = new Map<string, any>(
		holders.map((uid, i) => [`s${i}`, { id: `s${i}`, user: { id: uid }, interest: new Set([`sessions:attendance#${sessionId}`]) }])
	)
	const { checkSessionAccess } = await import("$lib/server/utils/sessionAccess")
	installHeldOpen({
		io: {
			sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: (id: string) => sockets.get(id), values: () => sockets.values() } }
		} as never,
		mayOpen: async (sid, uid) => (await checkSessionAccess(sid, uid, db as never)).hasAccess,
		...(opts.ask ? { ask: opts.ask } : {})
	})
	if (opts.reported !== false)
		for (const socket of sockets.values()) await acceptPlayingReport(socket, { sessionId, visible: opts.visible ?? true, acted: true })
	// The holders are judged by their access to the session before anyone asks who has it open.
	await settleHeldOpen(sessionId)
	return sockets
}

const pausedOf = async (sessionId: number, key: string) =>
	(await (await import("./log")).sessionRoutines(db as never, sessionId, { isOwner: true })).find((r) => r.registrationKey === key)?.paused

afterEach(async () => {
	;(await import("$lib/server/sessions/heldOpen")).installHeldOpen(null)
})

describe("Keep running while nobody is playing", () => {
	it("off, nobody has the session open: the routine does not run, says so once, and the Routines menu shows the pause", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const { KEEP_RUNNING_OFF } = await import("./interaction")
		const sessionId = await playing("kr-off", null)
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const t0 = 3_000 * TICK_MS
		await tickAt(t0)
		await tickAt(t0 + TICK_MS)
		// A pause is a line in the routine log, kept as a run row with no run behind it.
		expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual([KEEP_RUNNING_OFF])
		expect((await pausedLines(sessionId, key)).map((e) => e.reason)).toEqual([KEEP_RUNNING_OFF])
		expect(KEEP_RUNNING_OFF).toBe("Paused: nobody is playing this session right now.")
		expect(await pausedOf(sessionId, key)).toBe(KEEP_RUNNING_OFF)
		// The next due tick writes no second line.
		await tickAt(t0 + 2 * TICK_MS)
		await tickAt(t0 + 3 * TICK_MS)
		expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual([KEEP_RUNNING_OFF])
		expect(await pausedLines(sessionId, key)).toHaveLength(1)
		expect(await groupRunsOf(sessionId)).toEqual({})
	}, 180_000)

	it("off, someone is playing (on screen, acted recently): the routine runs, no pause line, nothing paused in the menu", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const sessionId = await playing("kr-open", null)
		await holdOpen(sessionId, [ownerId])
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const t0 = 3_050 * TICK_MS
		await tickAt(t0)
		await tickAt(t0 + TICK_MS)
		expect((await rowsOf(sessionId, key)).map((r) => r.outcome)).toEqual(["ok"])
		expect(await pausedLines(sessionId, key)).toHaveLength(0)
		expect(await pausedOf(sessionId, key)).toBeUndefined()
	}, 180_000)

	it("off, a signed-in stranger holds the key: the routine stays paused; a guest of the session lifts it", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const { KEEP_RUNNING_OFF } = await import("./interaction")
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const stranger = (await createTestUser(db as never, "kr-stranger")).id
		const guest = (await createTestUser(db as never, "kr-guest")).id
		const sessionId = await playing("kr-stranger", null)
		await db.insert(schema.sessionGuests).values({ sessionId, userId: guest } as any)
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		await holdOpen(sessionId, [stranger])
		const t0 = 3_080 * TICK_MS
		await tickAt(t0)
		await tickAt(t0 + TICK_MS)
		expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual([KEEP_RUNNING_OFF])
		await holdOpen(sessionId, [stranger, guest])
		expect(await pausedOf(sessionId, key)).toBeUndefined()
	}, 180_000)

	it("off, the last person leaves: one note; they come back: it runs again, with no extra line", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const { KEEP_RUNNING_OFF } = await import("./interaction")
		const sessionId = await playing("kr-leave", null)
		await holdOpen(sessionId, [ownerId])
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const t0 = 3_060 * TICK_MS
		await tickAt(t0)
		await tickAt(t0 + TICK_MS)
		expect((await rowsOf(sessionId, key)).map((r) => r.outcome)).toEqual(["ok"])
		await holdOpen(sessionId, [])
		await tickAt(t0 + 2 * TICK_MS)
		await tickAt(t0 + 3 * TICK_MS)
		await tickAt(t0 + 4 * TICK_MS)
		await tickAt(t0 + 5 * TICK_MS)
		expect(await pausedLines(sessionId, key)).toHaveLength(1)
		expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual(["ok", KEEP_RUNNING_OFF])
		await holdOpen(sessionId, [ownerId])
		expect(await pausedOf(sessionId, key)).toBeUndefined()
		await tickAt(t0 + 6 * TICK_MS)
		await tickAt(t0 + 7 * TICK_MS)
		await tickAt(t0 + 8 * TICK_MS)
		await tickAt(t0 + 9 * TICK_MS)
		expect(await pausedLines(sessionId, key)).toHaveLength(1)
		const after = (await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)
		expect(after.slice(0, 2)).toEqual(["ok", KEEP_RUNNING_OFF])
		expect(after.length).toBeGreaterThan(2)
		expect(after.slice(2).every((o) => o === "ok")).toBe(true)
	}, 180_000)

	it("off, someone has it open: a send, a tick, a send, a tick write no pause line", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const interaction = await import("./interaction")
		const sessionId = await playing("kr-sends", null)
		await holdOpen(sessionId, [ownerId])
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const t0 = 3_070 * TICK_MS
		await interaction.noteInteraction(db as never, sessionId, "line")
		await tickAt(t0)
		await interaction.noteInteraction(db as never, sessionId, "line")
		await tickAt(t0 + TICK_MS)
		expect(await pausedLines(sessionId, key)).toHaveLength(0)
	}, 180_000)

	it("off, visible but last acted 11 minutes ago: pauses with exactly one note across several ticks", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const { KEEP_RUNNING_OFF } = await import("./interaction")
		const sessionId = await playing("kr-stale", null)
		await holdOpen(sessionId, [ownerId])
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const t0 = 3_110 * TICK_MS
		await laterBy(11, async () => {
			for (let i = 0; i < 4; i++) await tickAt(t0 + i * TICK_MS)
		})
		expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual([KEEP_RUNNING_OFF])
		expect(await pausedLines(sessionId, key)).toHaveLength(1)
	}, 180_000)

	it("off, the tab is hidden: pauses with one note", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const { KEEP_RUNNING_OFF } = await import("./interaction")
		const sessionId = await playing("kr-hidden", null)
		await holdOpen(sessionId, [ownerId], { visible: false })
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const t0 = 3_120 * TICK_MS
		for (let i = 0; i < 4; i++) await tickAt(t0 + i * TICK_MS)
		expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual([KEEP_RUNNING_OFF])
		expect(await pausedLines(sessionId, key)).toHaveLength(1)
	}, 180_000)

	it("off, the person acts again after the pause: the next tick runs, with no extra note", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const { KEEP_RUNNING_OFF } = await import("./interaction")
		const { acceptPlayingReport } = await import("$lib/server/sessions/heldOpen")
		const sessionId = await playing("kr-acts", null)
		const sockets = await holdOpen(sessionId, [ownerId])
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const t0 = 3_130 * TICK_MS
		await laterBy(11, async () => {
			await tickAt(t0)
			await tickAt(t0 + TICK_MS)
			expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual([KEEP_RUNNING_OFF])
			await acceptPlayingReport(sockets.get("s0"), { sessionId, visible: true, acted: true })
			await tickAt(t0 + 2 * TICK_MS)
			await tickAt(t0 + 3 * TICK_MS)
		})
		const after = (await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)
		expect(after[0]).toBe(KEEP_RUNNING_OFF)
		expect(after.length).toBeGreaterThan(1)
		expect(after.slice(1).every((o) => o === "ok")).toBe(true)
		expect(await pausedLines(sessionId, key)).toHaveLength(1)
	}, 180_000)

	it("off, a holder that never reported does not count; the page is asked once per session, not on every settle", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const { KEEP_RUNNING_OFF } = await import("./interaction")
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const { settleHeldOpen, sessionHeldOpen } = await import("$lib/server/sessions/heldOpen")
		const guest = (await createTestUser(db as never, "kr-silent-guest")).id
		const sessionId = await playing("kr-silent", null)
		await db.insert(schema.sessionGuests).values({ sessionId, userId: guest } as any)
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const ask = vi.fn()
		// Two silent holders: one ask, however many sockets.
		await holdOpen(sessionId, [ownerId, guest], { reported: false, ask })
		expect(sessionHeldOpen(sessionId)).toBe(false)
		expect(ask.mock.calls).toEqual([[sessionId]])
		await settleHeldOpen(sessionId)
		expect(ask).toHaveBeenCalledTimes(1)
		const t0 = 3_140 * TICK_MS
		await tickAt(t0)
		await tickAt(t0 + TICK_MS)
		await tickAt(t0 + 2 * TICK_MS)
		expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual([KEEP_RUNNING_OFF])
		expect(ask).toHaveBeenCalledTimes(1)
	}, 180_000)

	it("off, a stranger's report is ignored: the routine stays paused", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const { KEEP_RUNNING_OFF } = await import("./interaction")
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const { acceptPlayingReport, sessionHeldOpen, settleHeldOpen } = await import("$lib/server/sessions/heldOpen")
		const stranger = (await createTestUser(db as never, "kr-stranger-reports")).id
		const sessionId = await playing("kr-stranger-reports", null)
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const sockets = await holdOpen(sessionId, [stranger], { reported: false })
		await acceptPlayingReport(sockets.get("s0"), { sessionId, visible: true, acted: true })
		await settleHeldOpen(sessionId)
		expect(sessionHeldOpen(sessionId)).toBe(false)
		const t0 = 3_150 * TICK_MS
		await tickAt(t0)
		await tickAt(t0 + TICK_MS)
		expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual([KEEP_RUNNING_OFF])
	}, 180_000)

	it("on for n minutes: runs with nobody reporting", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const sessionId = await playing("kr-on-silent", 30)
		await holdOpen(sessionId, [ownerId], { reported: false })
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const t0 = 3_160 * TICK_MS
		await tickAt(t0)
		await tickAt(t0 + TICK_MS)
		expect((await rowsOf(sessionId, key)).map((r) => r.outcome)).toEqual(["ok"])
		expect(await pausedLines(sessionId, key)).toHaveLength(0)
	}, 180_000)

	it("on for n minutes: runs within n of the last interaction, pauses past n", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { TICK_MS } = await import("./tick")
		const sessionId = await playing("kr-on", 10)
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		const t0 = 3_100 * TICK_MS
		await tickAt(t0)
		await tickAt(t0 + TICK_MS)
		expect((await rowsOf(sessionId, key)).map((r) => r.outcome)).toEqual(["ok"])
		await laterBy(11, async () => {
			await tickAt(t0 + 2 * TICK_MS)
			await tickAt(t0 + 3 * TICK_MS)
		})
		const rows = await rowsOf(sessionId, key)
		expect(rows.map((r) => r.haltReason ?? r.outcome)).toEqual(["ok", "Paused: no one has played for 10 minutes"])
	}, 180_000)

	it("a chain that began at a tick is governed at depth 1; one that began at a send is not", async () => {
		const { routineQueue, runRoutineFiring } = await import("./run")
		const { KEEP_RUNNING_OFF } = await import("./interaction")
		const { evaluateMoments } = await import("./evaluate")
		const { STORY_RECKONING_SPEC_ID } = await import("@serene-pub/core-catalog")
		const sessionId = await playing("kr-chain", null)
		const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const key = (await effectiveRegistrations(db as never, sessionId))!.effective.find((x) => x.pipeline === STORY_RECKONING_SPEC_ID)!.key
		const moment = [{ moment: { kind: "round-ended", round: 1 } as const }]
		const seen: any[] = []
		const spy = vi.spyOn(routineQueue, "fire").mockImplementation(async (entry: any) => {
			seen.push(entry)
			return { queued: true }
		})
		try {
			await evaluateMoments(
				db as never,
				sessionId,
				moment,
				{ at: 1, fromRoutine: { sessionId, registrationKey: "other", depth: 0, startedByTick: true } }
			)
			await evaluateMoments(db as never, sessionId, moment, { at: 1, fromRoutine: { sessionId, registrationKey: "other", depth: 0 } })
		} finally {
			spy.mockRestore()
		}
		const [marked, unmarked] = seen.filter((e) => e.registrationKey === key)
		expect(marked).toMatchObject({ depth: 1, startedByTick: true })
		expect(unmarked.startedByTick).toBeUndefined()

		// Keep running off: the marked entry pauses with its own sentence and does not run.
		await runRoutineFiring(marked)
		await settle()
		expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual([KEEP_RUNNING_OFF])
		expect((await pausedLines(sessionId, key)).length).toBe(1)
		expect((await import("./interaction")).pauseOf(sessionId, key)).toBe(KEEP_RUNNING_OFF)
		// The same entry unmarked runs.
		await runRoutineFiring(unmarked)
		await settle()
		expect((await rowsOf(sessionId, key)).map((r) => r.haltReason ?? r.outcome)).toEqual([KEEP_RUNNING_OFF, "ok"])
	}, 180_000)

	it("Run now runs with Keep running off", async () => {
		const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { systemCron } = await import("@serene-pub/sdk")
		const { runRoutineNow } = await import("./run")
		const sessionId = await playing("kr-run-now", null)
		const key = await ownRoutine(sessionId, systemCron(EVERY_5), STORY_SWEEP_SPEC_ID)
		expect(await runRoutineNow(db as never, { sessionId, userId: ownerId, registrationKey: key })).toEqual({ queued: true })
		await settle()
		expect((await rowsOf(sessionId, key)).map((r) => r.outcome)).toEqual(["ok"])
	}, 180_000)

	it("a marked child firing on another cadence is not counted against the run limit", async () => {
		const { runRoutineFiring, routineQueue } = await import("./run")
		const { evaluateMoments } = await import("./evaluate")
		const { STORY_RECKONING_SPEC_ID } = await import("@serene-pub/core-catalog")
		const sessionId = await playing("kr-child", 4320)
		const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const key = (await effectiveRegistrations(db as never, sessionId))!.effective.find((x) => x.pipeline === STORY_RECKONING_SPEC_ID)!.key
		const seen: any[] = []
		const spy = vi.spyOn(routineQueue, "fire").mockImplementation(async (entry: any) => {
			seen.push(entry)
			return { queued: true }
		})
		try {
			await evaluateMoments(
				db as never,
				sessionId,
				[{ moment: { kind: "round-ended", round: 1 } as const }],
				{ at: 1, fromRoutine: { sessionId, registrationKey: "other", depth: 0, startedByTick: true } }
			)
		} finally {
			spy.mockRestore()
		}
		const child = seen.find((e) => e.registrationKey === key)
		expect(child.startedByTick).toBe(true)
		await runRoutineFiring(child)
		await settle()
		expect((await rowsOf(sessionId, key)).length).toBe(1)
		expect(await groupRunsOf(sessionId)).toEqual({})
	}, 180_000)
})
