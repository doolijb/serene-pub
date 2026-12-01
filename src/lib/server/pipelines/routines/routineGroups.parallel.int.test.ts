/**
 * 🚧 A routine group that runs its members side by side (owner RG3), on real
 * Story turns with a scripted model. The rules this file proves:
 *
 *  - All members start at once; a model call of the later member begins while
 *    the earlier member's is still unanswered (where the model lane is wide
 *    enough), and does not overlap it where the lane is one wide.
 *  - Writes land in declared order (`order`, then key), through the write gate,
 *    for write-class outlets: a later member's write waits until every member
 *    before it has ended or parked.
 *  - The drain awaits all members: the group's next firing starts no model
 *    call before every member of the firing ahead of it has ended.
 *  - One member failing does not stop the others, and each member's line in the
 *    routine log is its own.
 *  - A member parked at review releases the members after it, and the firing
 *    ends without the owner deciding.
 *  - A person's Stop stays per run: it stops that member only, which ends
 *    cancelled without writing; the others go on.
 *  - A sequential group, a group of one and an ungrouped routine are handed no
 *    `writeAfter`; in a group run side by side, the first member has none and
 *    each later one has the promises of the members before it.
 *
 * The two members write the same lorebook entry (the Story sweep's lore list,
 * the Assistant's notes), so the entry's final content shows who wrote last.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, inArray, sql } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "routine-groups-parallel-int-test-secret" }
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

/** What the model is asked and when: a clock of events, holds a test places on an answer, and what each member answers. */
const gate = vi.hoisted(() => ({
	clock: 0,
	calls: [] as Array<{ kind: string; startN: number; endN: number }>,
	holds: new Map<string, { promise: Promise<void>; release: () => void }>(),
	fail: new Set<string>(),
	say: {} as Record<string, { name: string; content: string }>,
	/** Every request a routine run hands `runSpec`. */
	seen: [] as Array<{ specId: string; writeAfter: unknown }>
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
		const kind = text.includes("You keep the record of a story")
			? "reckoning"
			: text.includes("You keep the books of a story")
				? "sweep"
				: text.includes("worth remembering next time") || text.includes("You keep an assistant's notes")
					? "memory"
					: "reply"
		const call = { kind, startN: ++gate.clock, endN: 0 }
		gate.calls.push(call)
		const hold = gate.holds.get(kind)
		// A held answer waits for its release; the timeout fails a broken test instead of hanging it.
		if (hold) await Promise.race([hold.promise, new Promise<void>((r) => setTimeout(r, 90_000))])
		if (gate.fail.has(kind)) {
			call.endN = ++gate.clock
			throw new Error("the scripted model failed")
		}
		const said = gate.say[kind]
		const answer =
			kind === "reckoning"
				? JSON.stringify({ deltas: [], clock: [], place: [] })
				: kind === "sweep"
					? JSON.stringify({
							summary: { name: "", content: "" },
							lore: said ? [said] : [],
							cast: [],
							worldState: [],
							relationships: [],
							scenes: [],
							goals: ""
						})
					: kind === "memory"
						? JSON.stringify({ notes: said ? [said] : [] })
						: "They walk on."
		return {
			compiledPrompt: this.injected ?? { prompt: "p", messages: undefined, meta: {} },
			isAborted: false,
			completionResult: async (onContent: (c: string) => void) => {
				onContent(answer)
				call.endN = ++gate.clock
			}
		}
	}
}
vi.mock("$lib/server/utils/getConnectionAdapter", () => ({
	getConnectionAdapter: async () => ({ Adapter: FakeAdapter })
}))
vi.mock("$lib/server/pipelines/runtime/runTurn", async (importOriginal) => {
	const actual = await importOriginal<typeof import("$lib/server/pipelines/runtime/runTurn")>()
	return {
		...actual,
		runSpec: (req: any) => {
			if (req.registration?.family === "routine") gate.seen.push({ specId: req.specId, writeAfter: req.writeAfter })
			return actual.runSpec(req)
		}
	}
})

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
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
async function until(cond: () => boolean, what: string, ms = 90_000) {
	const t0 = Date.now()
	while (!cond()) {
		if (Date.now() - t0 > ms) throw new Error(`timed out waiting for: ${what}`)
		await sleep(20)
	}
}

/** Hold the next answers of `kind` until `release()`. */
function hold(kind: string) {
	let release!: () => void
	const promise = new Promise<void>((r) => (release = r))
	const h = {
		promise,
		release: () => {
			release()
			if (gate.holds.get(kind) === h) gate.holds.delete(kind)
		}
	}
	gate.holds.set(kind, h)
	return h
}
const callsOf = (kind: string) => gate.calls.filter((c) => c.kind === kind)
const firstCall = (kind: string) => callsOf(kind)[0]!

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-routine-groups-parallel-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "parallel-owner")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "parallel-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Routine groups parallel test sampling",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 300, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", { connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id })
	// The local server's lane is one wide; two model calls overlap only where the width is two.
	const { setLlmLaneWidthOverrides } = await import("$lib/server/connections/llmLanes")
	setLlmLaneWidthOverrides(new Map([["http://text", 2]]))
	const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: "The Mill" }).returning()
	bookId = book!.id
	;(await import("./runs")).setRoutinesEnabled(true)
}, 180_000)

afterAll(async () => {
	const { setLlmLaneWidthOverrides } = await import("$lib/server/connections/llmLanes")
	setLlmLaneWidthOverrides(new Map())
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
	await settle()
	const sessionId = res.session.id as number
	await db.update(schema.sessions).set({ lorebookId: bookId }).where(eq(schema.sessions.id, sessionId))
	return sessionId
}

async function send(sessionId: number, content: string) {
	const { sessionMessagesSendPersonaMessageHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionMessagesSendPersonaMessageHandler.handler(
		fakeSocket(ownerId),
		{ sessionId, personaId: null, content, channel: "main" } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
}

const EVERY_5 = { every: 5, unit: "minutes" } as const

async function declareGroup(sessionId: number, key: string, opts: Record<string, unknown> = {}) {
	const { routineGroup, systemCron } = await import("@serene-pub/sdk")
	const { rowOfGroupDecl, upsertGroupRow } = await import("$lib/server/pipelines/registrations/groupRows")
	const [s] = await db.select({ presetId: schema.sessions.presetId }).from(schema.sessions).where(eq(schema.sessions.id, sessionId))
	const decl = routineGroup(systemCron(EVERY_5), { key, ...opts } as never)
	await upsertGroupRow(db as never, rowOfGroupDecl(decl, { kind: "preset", presetId: s!.presetId! }, "admin"))
	return decl
}

async function member(sessionId: number, group: import("@serene-pub/sdk").RoutineGroupDecl, pipeline: string, opts: Record<string, unknown> = {}) {
	const { register } = await import("@serene-pub/sdk")
	const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
	const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
	const decl = register(group, pipeline, opts as never)
	await upsertRow(db as never, rowOfDecl(decl, { kind: "session", sessionId }, "admin"))
	return decl.key
}

async function lone(sessionId: number, pipeline: string) {
	const { register, systemCron } = await import("@serene-pub/sdk")
	const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
	const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
	const decl = register(systemCron(EVERY_5), pipeline)
	await upsertRow(db as never, rowOfDecl(decl, { kind: "session", sessionId }, "admin"))
	return decl.key
}

async function setMemberMode(sessionId: number, key: string, mode: "off" | "review" | null) {
	const { registrationScopeWhere } = await import("$lib/server/pipelines/registrations/rows")
	const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	await db
		.update(schema.registrations)
		.set({ mode })
		.where(and(registrationScopeWhere({ kind: "session", sessionId }), eq(schema.registrations.key, key)))
	invalidateRegistrations()
}

async function routineRowsOf(sessionId: number, keys: string[]) {
	return db
		.select({
			id: schema.pipelineRuns.id,
			registrationKey: schema.pipelineRuns.registrationKey,
			outcome: schema.pipelineRuns.outcome,
			haltReason: schema.pipelineRuns.haltReason,
			receipt: schema.pipelineRuns.receipt
		})
		.from(schema.pipelineRuns)
		.where(and(eq(schema.pipelineRuns.sessionId, sessionId), eq(schema.pipelineRuns.triggerFamily, "routine"), inArray(schema.pipelineRuns.registrationKey, keys)))
		.orderBy(asc(schema.pipelineRuns.id))
}

async function tickAt(at: number) {
	const { systemTick } = await import("./tick")
	await systemTick(db as never, at)
	await settle()
}

/** The create-lore-entry nodes of a run's receipt. */
const writeNodesOf = (receipt: unknown) =>
	((receipt as { nodes?: Array<{ definitionId: string; startedAt: number; endedAt: number; result: string }> }).nodes ?? []).filter((n) =>
		n.definitionId.includes("create-lore-entry")
	)

// ── One shared session, its entries, and a line that names them ─────────────

const ENTRY_NAMES = ["Quillon", "Brindle", "Tarnish", "Vesper", "Marrow", "Cobalt", "Dunmore", "Fennick", "Garnet", "Haldane", "Ingleby", "Juniper"]
let nextEntry = 0
let theSession: number | null = null
const entryIds = new Map<string, number>()

/** A fresh session with every entry named in its line, made once; each case takes the next entry. */
async function shared() {
	if (theSession !== null) return theSession
	const interaction = await import("./interaction")
	const sessionId = await living("parallel-shared")
	let position = 0
	for (const name of ENTRY_NAMES) {
		const [row] = await db
			.insert(schema.lorebookEntries)
			.values({ lorebookId: bookId, typeId: "core:entry/world-lore", typeVersion: 1, position: ++position, title: name, content: "Nothing is kept of it yet." } as any)
			.returning()
		entryIds.set(name, row!.id)
	}
	await send(sessionId, `${ENTRY_NAMES.join(", ")} were all spoken of at the mill.`)
	interaction._resetInteractions()
	theSession = sessionId
	return sessionId
}

const contentOf = async (name: string) =>
	(await db.select({ content: schema.lorebookEntries.content }).from(schema.lorebookEntries).where(eq(schema.lorebookEntries.id, entryIds.get(name)!)))[0]!.content

let caseNo = 0
/** One case: a group of the sweep (order 0) and the assistant's notes (order 10), both writing the next entry; its model answers; clean up after. */
async function inCase(
	opts: { run?: "parallel"; width?: 1 | 2; members?: "both" | "sweep" | "alone"; memoryFirst?: true },
	body: (c: {
		sessionId: number
		entry: string
		a: string
		b: string
		sweepSays: string
		memorySays: string
		tick: (n: number) => Promise<void>
		/** This case's routine runs of its two members, oldest first. */
		rows: () => ReturnType<typeof routineRowsOf>
	}) => Promise<void>
) {
	const { STORY_SWEEP_SPEC_ID, ASSISTANT_MEMORY_SPEC_ID } = await import("@serene-pub/core-catalog")
	const { TICK_MS } = await import("./tick")
	const { setLlmLaneWidthOverrides } = await import("$lib/server/connections/llmLanes")
	const interaction = await import("./interaction")
	const sessionId = await shared()
	const n = ++caseNo
	const entry = ENTRY_NAMES[nextEntry++]!
	const sweepSays = `The sweep's word on ${entry}, case ${n}.`
	const memorySays = `The notes' word on ${entry}, case ${n}.`
	gate.calls.length = 0
	gate.seen.length = 0
	gate.say = { sweep: { name: entry, content: sweepSays }, memory: { name: entry, content: memorySays } }
	// Every case starts with a fresh run count, and no one else resumed.
	interaction._resetInteractions()
	await interaction.noteInteraction(db as never, sessionId, "line")
	// Keep running while nobody is playing starts off; this session has it on, so its system-clock groups may run.
	await db.update(schema.sessions).set({ idleRunMinutes: 4320 }).where(eq(schema.sessions.id, sessionId))
	const group = await declareGroup(sessionId, `parallel-${n}`, opts.run ? { run: opts.run } : {})
	const sweepAt = opts.memoryFirst ? 10 : 0
	const sweepKey = await member(sessionId, group, STORY_SWEEP_SPEC_ID, { order: sweepAt })
	const memoryKey = opts.members === "alone" ? sweepKey : await member(sessionId, group, ASSISTANT_MEMORY_SPEC_ID, { order: 10 - sweepAt })
	const [a, b] = opts.memoryFirst ? [memoryKey, sweepKey] : [sweepKey, memoryKey]
	if (opts.members === "sweep") await setMemberMode(sessionId, memoryKey, "off")
	if (opts.width === 1) setLlmLaneWidthOverrides(new Map())
	const base = (3_000 + n * 20) * TICK_MS
	const [{ top }] = await db.select({ top: sql<number>`coalesce(max(${schema.pipelineRuns.id}), 0)` }).from(schema.pipelineRuns)
	try {
		await tickAt(base)
		await body({ sessionId, entry, a, b, sweepSays, memorySays, tick: (k) => tickAt(base + k * TICK_MS), rows: async () => (await routineRowsOf(sessionId, [a, b])).filter((r) => r.id > top) })
	} finally {
		for (const h of [...gate.holds.values()]) h.release()
		gate.holds.clear()
		gate.fail.clear()
		const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
		for (const h of runRegistry.sessionRunsOf(sessionId, new Set(["routine"]))) runRegistry.cancel(h.runId, ownerId)
		await settle()
		// Both members share their keys from case to case (a key derives from cadence and pipeline): none stays behind.
		const { registrationScopeWhere } = await import("$lib/server/pipelines/registrations/rows")
		const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		await db.delete(schema.registrations).where(and(registrationScopeWhere({ kind: "session", sessionId }), inArray(schema.registrations.key, [a, b])))
		await db.delete(schema.routineGroups).where(eq(schema.routineGroups.key, `parallel-${n}`))
		invalidateRegistrations()
		setLlmLaneWidthOverrides(new Map([["http://text", 2]]))
	}
}

describe("a routine group run side by side", () => {
	it("starts its members at once: the later member's model call begins before the earlier member's ends", async () => {
		await inCase({ run: "parallel" }, async (c) => {
			const slow = hold("sweep")
			const firing = c.tick(1)
			await until(() => callsOf("memory").length > 0 && callsOf("sweep").length > 0, "both members' model calls to start")
			expect(callsOf("sweep")).toHaveLength(1)
			expect(firstCall("sweep").endN).toBe(0)
			slow.release()
			await firing
			expect(firstCall("sweep").endN).toBeGreaterThan(firstCall("memory").startN)
			const rows = await c.rows()
			expect(rows.map((r) => [r.registrationKey, r.outcome])).toEqual([
				[c.a, "ok"],
				[c.b, "ok"]
			])
		})
	}, 180_000)

	it("lands the writes in declared order: the slower first member writes first, the later member's write waits for it", async () => {
		await inCase({ run: "parallel" }, async (c) => {
			const slow = hold("sweep")
			const firing = c.tick(1)
			await until(() => firstCall("memory")?.endN > 0, "the later member's answer")
			// The later member has its answer and sits at its write gate while the first member's model is out.
			await sleep(400)
			expect(await contentOf(c.entry)).toBe("Nothing is kept of it yet.")
			slow.release()
			await firing
			expect(firstCall("memory").endN).toBeLessThan(firstCall("sweep").endN)
			expect(await contentOf(c.entry)).toBe(c.memorySays)
			const [first, second] = await c.rows()
			expect([first!.outcome, second!.outcome]).toEqual(["ok", "ok"])
			const firstWrite = writeNodesOf(first!.receipt)
			const secondWrite = writeNodesOf(second!.receipt)
			expect(firstWrite.length).toBeGreaterThan(0)
			expect(secondWrite.length).toBeGreaterThan(0)
			expect(secondWrite[0]!.startedAt).toBeGreaterThanOrEqual(firstWrite[firstWrite.length - 1]!.endedAt)
		})
	}, 180_000)

	it("on a lane one wide the two model calls do not overlap, and the writes still land in declared order", async () => {
		await inCase({ run: "parallel", width: 1 }, async (c) => {
			await c.tick(1)
			const sweep = firstCall("sweep")
			const memory = firstCall("memory")
			expect(sweep.endN).toBeGreaterThan(0)
			expect(memory.endN).toBeGreaterThan(0)
			const apart = sweep.endN < memory.startN || memory.endN < sweep.startN
			expect(apart, JSON.stringify(gate.calls)).toBe(true)
			expect(await contentOf(c.entry)).toBe(c.memorySays)
			const [first, second] = await c.rows()
			const firstWrite = writeNodesOf(first!.receipt)
			const secondWrite = writeNodesOf(second!.receipt)
			expect(firstWrite.length).toBeGreaterThan(0)
			expect(secondWrite[0]!.startedAt).toBeGreaterThanOrEqual(firstWrite[firstWrite.length - 1]!.endedAt)
		})
	}, 180_000)

	it("the next firing waits for both members of the one ahead of it", async () => {
		await inCase({ run: "parallel" }, async (c) => {
			const slow = hold("sweep")
			const first = c.tick(1)
			await until(() => callsOf("memory").length > 0, "the first firing's members to start")
			// The next due firing is queued behind the running one.
			const next = c.tick(2)
			await sleep(400)
			expect(gate.calls.map((x) => x.kind).sort()).toEqual(["memory", "sweep"])
			slow.release()
			await Promise.all([first, next])
			const calls = gate.calls.filter((x) => x.kind === "sweep" || x.kind === "memory")
			expect(calls).toHaveLength(4)
			const ahead = calls.slice(0, 2)
			const behind = calls.slice(2)
			expect(ahead.map((x) => x.kind).sort()).toEqual(["memory", "sweep"])
			expect(behind.map((x) => x.kind).sort()).toEqual(["memory", "sweep"])
			const lastEnd = Math.max(...ahead.map((x) => x.endN))
			for (const x of behind) expect(x.startN).toBeGreaterThan(lastEnd)
		})
	}, 180_000)

	it("a member that fails does not stop the others, and each member has its own line", async () => {
		await inCase({ run: "parallel", memoryFirst: true }, async (c) => {
			const { routineLog } = await import("./log")
			// The first member's note has no name: its write is refused.
			gate.say.memory = { name: "", content: "A note with no title." }
			const since = Date.now()
			await c.tick(1)
			const rows = await c.rows()
			expect(await contentOf(c.entry)).toBe(c.sweepSays)
			expect(rows.map((r) => r.registrationKey)).toEqual([c.a, c.b])
			expect(rows[0]!.outcome).not.toBe("ok")
			expect(rows[1]!.outcome).toBe("ok")
			const lines = (await routineLog(db as never, c.sessionId, { since })).filter((e) => e.registrationKey === c.a || e.registrationKey === c.b)
			expect(lines.filter((e) => e.registrationKey === c.a).map((e) => e.kind)).toEqual(["failed"])
			expect(lines.filter((e) => e.registrationKey === c.b).map((e) => e.kind)).toEqual(["ran"])
		})
	}, 180_000)

	it("a member parked at review releases the members after it, and the firing ends without the owner deciding", async () => {
		await inCase({ run: "parallel" }, async (c) => {
			const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
			const { STORY_SWEEP_SPEC_ID } = await import("@serene-pub/core-catalog")
			await setMemberMode(c.sessionId, c.a, "review")
			// The firing returns while the first member waits for review: its write is held, the later member's is not.
			await c.tick(1)
			expect(await contentOf(c.entry)).toBe(c.memorySays)
			const parked = runRegistry.sessionRunsOf(c.sessionId, new Set(["routine"])).filter((h) => h.specId === STORY_SWEEP_SPEC_ID)
			expect(parked).toHaveLength(1)
			expect(runRegistry.cancel(parked[0]!.runId, ownerId)).toEqual({ found: true, allowed: true })
			await until(() => runRegistry.sessionRunsOf(c.sessionId, new Set(["routine"])).length === 0, "the parked run to end")
			await settle()
			expect(await contentOf(c.entry)).toBe(c.memorySays)
		})
	}, 180_000)

	it("a Stop on one member stops that member only: it ends cancelled without writing, the other goes on", async () => {
		await inCase({ run: "parallel" }, async (c) => {
			const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
			const { ASSISTANT_MEMORY_SPEC_ID } = await import("@serene-pub/core-catalog")
			const slow = hold("sweep")
			const firing = c.tick(1)
			await until(() => firstCall("memory")?.endN > 0, "the later member's answer")
			await sleep(400)
			const waiting = runRegistry.sessionRunsOf(c.sessionId, new Set(["routine"])).filter((h) => h.specId === ASSISTANT_MEMORY_SPEC_ID)
			expect(waiting).toHaveLength(1)
			// As a person's Stop does.
			expect(runRegistry.cancel(waiting[0]!.runId, ownerId)).toEqual({ found: true, allowed: true })
			slow.release()
			await firing
			expect(await contentOf(c.entry)).toBe(c.sweepSays)
			const [first, second] = await c.rows()
			expect(first!.outcome).toBe("ok")
			expect(second!.outcome).toBe("cancelled")
			expect(writeNodesOf(second!.receipt).filter((n) => n.result === "ok")).toEqual([])
		})
	}, 180_000)

	it("hands no writeAfter off the side-by-side path, and one promise per earlier member on it", async () => {
		const { STORY_SWEEP_SPEC_ID, ASSISTANT_MEMORY_SPEC_ID } = await import("@serene-pub/core-catalog")
		const writeAfters = () => gate.seen.map((s) => [s.specId, s.writeAfter === undefined ? undefined : (s.writeAfter as unknown[]).length])
		// Side by side: the first member has none, the second the one promise ahead of it.
		await inCase({ run: "parallel" }, async (c) => {
			await c.tick(1)
			expect(writeAfters()).toEqual([
				[STORY_SWEEP_SPEC_ID, undefined],
				[ASSISTANT_MEMORY_SPEC_ID, 1]
			])
		})
		// One after another: none for either.
		await inCase({}, async (c) => {
			await c.tick(1)
			expect(writeAfters()).toEqual([
				[STORY_SWEEP_SPEC_ID, undefined],
				[ASSISTANT_MEMORY_SPEC_ID, undefined]
			])
			expect(await contentOf(c.entry)).toBe(c.memorySays)
		})
		// A side by side group of two members with one of them Off: the one on is the first, so it gets none.
		await inCase({ run: "parallel", members: "sweep" }, async (c) => {
			await c.tick(1)
			expect(writeAfters()).toEqual([[STORY_SWEEP_SPEC_ID, undefined]])
		})
		// A side by side group declared with a single member: none, and it runs.
		await inCase({ run: "parallel", members: "alone" }, async (c) => {
			await c.tick(1)
			expect(writeAfters()).toEqual([[STORY_SWEEP_SPEC_ID, undefined]])
			expect(await contentOf(c.entry)).toBe(c.sweepSays)
		})
		// A routine with no group declared: the same key as the group's first member, so it takes that row over, without the group.
		await inCase({ members: "sweep" }, async (c) => {
			await lone(c.sessionId, STORY_SWEEP_SPEC_ID)
			// The first tick sets the routine's counter; the next fires it.
			await c.tick(1)
			gate.seen.length = 0
			await c.tick(2)
			expect(writeAfters()).toEqual([[STORY_SWEEP_SPEC_ID, undefined]])
		})
	}, 180_000)
})
