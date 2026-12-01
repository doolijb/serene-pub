/**
 * 🚧 Routine groups at runtime (RG2, RN3, RN4; lane rg-1c), on real Story
 * turns with a scripted model: a group firing is the unit — one cadence
 * counter per (session, routine group), on the group's session row; one run
 * limit per group key; Run now runs one routine alone. A routine with no
 * declared group is a group of one, and a session with none pays nothing
 * for groups.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, inArray } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "routine-groups-int-test-secret" }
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
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-routine-groups-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "groups-owner")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "groups-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Routine groups test sampling",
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

async function living(name: string, seedKey = "core-story-living") {
	const [p] = await db.select({ id: schema.sessionPresets.id }).from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, seedKey))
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

const touchesGroups = (sql: string) => /\broutine_groups\b/i.test(sql)
const writesSessions = (sql: string) => /^\s*update\s+"sessions"/i.test(sql)
const writesRegistrations = (sql: string) => /^\s*(insert\s+into|update)\s+"registrations"/i.test(sql)

/** One send to pay the one-off writes, then the next two turns measured. */
async function twoTurns(sessionId: number) {
	await send(sessionId)
	const counts: Array<{ groups: number; sessions: number; registrations: number; total: number; asked: string[] }> = []
	for (let i = 0; i < 2; i++) {
		asked.length = 0
		const sql = await statementsOf(() => send(sessionId))
		counts.push({
			groups: sql.filter(touchesGroups).length,
			sessions: sql.filter(writesSessions).length,
			registrations: sql.filter(writesRegistrations).length,
			total: sql.length,
			asked: [...asked]
		})
	}
	return counts
}

describe("a session whose routines name no routine group pays nothing for groups", () => {
	it("routines on, Story · Minimal: per turn, no routine_groups statement and the same sessions / registrations writes", async () => {
		// The genre declares Scene keeping, but Minimal registers no routine on it, so no
		// routine of the session names a group and nothing reads `routine_groups`; a turn
		// asks the reply alone (no reckoning, no sweep).
		const counts = await twoTurns(await living("pays-nothing", "core-story-minimal"))
		expect(counts.map((c) => c.asked)).toEqual([["reply"], ["reply"]])
		expect(counts.map((c) => c.groups)).toEqual([0, 0])
		expect(counts.map((c) => c.sessions)).toEqual([1, 1])
		expect(counts.map((c) => c.registrations)).toEqual([0, 0])
	}, 240_000)
})

describe("Story · Living declares Scene keeping and pays for reading it", () => {
	it("registrations cache off: each turn reads routine_groups where the routines resolve; same sessions / registrations writes", async () => {
		// Measured 2026-11-20 (rg-1f-b), the cache off as under Vitest: every resolve of the
		// session's routine groups reads the table, 11 and 9 times on the two turns; the turns
		// sent 2719 and 2509 statements in all, against 2713 and 2500 before any group was
		// declared. With the cache on (the pub's default) a warm turn reads it none (below).
		const counts = await twoTurns(await living("scene-keeping-cold"))
		expect(counts.map((c) => c.asked)).toEqual([
			["reply", "reckoning"],
			["reply", "sweep", "reckoning"]
		])
		expect(counts.map((c) => c.groups)).toEqual([11, 9])
		expect(counts.map((c) => c.sessions)).toEqual([1, 1])
		expect(counts.map((c) => c.registrations)).toEqual([0, 0])
	}, 240_000)

	it("registrations cache on: a warm turn reads no routine_groups statement", async () => {
		const { setRegistrationCacheEnabled } = await import("$lib/server/pipelines/registrations/resolve")
		setRegistrationCacheEnabled(true)
		try {
			const counts = await twoTurns(await living("scene-keeping-warm"))
			expect(counts.map((c) => c.asked)).toEqual([
				["reply", "reckoning"],
				["reply", "sweep", "reckoning"]
			])
			expect(counts.map((c) => c.groups)).toEqual([0, 0])
			expect(counts.map((c) => c.sessions)).toEqual([1, 1])
			expect(counts.map((c) => c.registrations)).toEqual([0, 0])
		} finally {
			setRegistrationCacheEnabled(false)
		}
	}, 240_000)
})

// ── The group firing as the unit ────────────────────────────────────────────

const EVERY_5 = { every: 5, unit: "minutes" } as const

/** Declare a routine group at the session's preset scope, as an administrator (or a shipped preset's projection) would. */
async function declareGroup(sessionId: number, key: string, opts: Record<string, unknown> = {}, origin = "admin") {
	const { routineGroup, systemCron } = await import("@serene-pub/sdk")
	const { rowOfGroupDecl, upsertGroupRow } = await import("$lib/server/pipelines/registrations/groupRows")
	const [s] = await db.select({ presetId: schema.sessions.presetId }).from(schema.sessions).where(eq(schema.sessions.id, sessionId))
	const decl = routineGroup(systemCron(EVERY_5), { key, ...opts } as never)
	await upsertGroupRow(db as never, rowOfGroupDecl(decl, { kind: "preset", presetId: s!.presetId! }, origin))
	return decl
}

/** A session-scope registering row for a member of `group`, as the R36 door writes it; its registration key. */
async function member(sessionId: number, group: import("@serene-pub/sdk").RoutineGroupDecl, pipeline: string, opts: Record<string, unknown> = {}) {
	const { register } = await import("@serene-pub/sdk")
	const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
	const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
	const decl = register(group, pipeline, opts as never)
	await upsertRow(db as never, rowOfDecl(decl, { kind: "session", sessionId }, "admin"))
	return decl.key
}

/** A routine of the session's own with no declared group — a group of one; its registration key. */
async function lone(sessionId: number, pipeline: string) {
	const { register, systemCron } = await import("@serene-pub/sdk")
	const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
	const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
	const decl = register(systemCron(EVERY_5), pipeline)
	await upsertRow(db as never, rowOfDecl(decl, { kind: "session", sessionId }, "admin"))
	return decl.key
}

async function setMemberMode(sessionId: number, key: string, mode: "off" | null) {
	const { registrationScopeWhere } = await import("$lib/server/pipelines/registrations/rows")
	const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	await db
		.update(schema.registrations)
		.set({ mode })
		.where(and(registrationScopeWhere({ kind: "session", sessionId }), eq(schema.registrations.key, key)))
	invalidateRegistrations()
}

/** The routine runs and lines under `keys`, oldest first. */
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

async function groupRowOf(sessionId: number, key: string) {
	const { routineGroupScopeWhere } = await import("$lib/server/pipelines/registrations/groupRows")
	const [row] = await db
		.select()
		.from(schema.routineGroups)
		.where(and(routineGroupScopeWhere({ kind: "session", sessionId }), eq(schema.routineGroups.key, key)))
	return row
}

const groupRunsOf = async (sessionId: number) =>
	(await db.select({ runs: schema.sessions.routineGroupRuns }).from(schema.sessions).where(eq(schema.sessions.id, sessionId)))[0]!.runs

/** A fresh session, nobody has played since the app started, then one interaction. */
async function playing(name: string) {
	const interaction = await import("./interaction")
	const sessionId = await living(name)
	// Keep running while nobody is playing starts off; these sessions have it on, so their system-clock groups may run.
	await db.update(schema.sessions).set({ idleRunMinutes: 4320 }).where(eq(schema.sessions.id, sessionId))
	interaction._resetInteractions()
	await interaction.noteInteraction(db as never, sessionId, "line")
	return sessionId
}

describe("a routine group is counted and fired as one", () => {
	it("one counter on the group's session row; a member switched Off keeps step, and runs again with the other on the same tick", async () => {
		const { STORY_SWEEP_SPEC_ID, STORY_RECKONING_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { TICK_MS } = await import("./tick")
		const sessionId = await playing("one-counter")
		const group = await declareGroup(sessionId, "one-counter")
		const a = await member(sessionId, group, STORY_SWEEP_SPEC_ID, { order: 0 })
		const b = await member(sessionId, group, STORY_RECKONING_SPEC_ID, { order: 10 })
		const t0 = 2_000 * TICK_MS
		const seen = async () => (await routineRowsOf(sessionId, [a, b])).map((r) => [r.registrationKey, r.outcome])

		// A tick sets the counter: on the group's session row, never on a member's.
		await tickAt(t0)
		const row = await groupRowOf(sessionId, "one-counter")
		expect(row).toMatchObject({ origin: "routine-state", isChange: true })
		expect(Object.keys((row!.state as { cadence: object }).cadence).length).toBeGreaterThan(0)
		const { registrationScopeWhere } = await import("$lib/server/pipelines/registrations/rows")
		const members = await db
			.select({ key: schema.registrations.key, state: schema.registrations.state })
			.from(schema.registrations)
			.where(and(registrationScopeWhere({ kind: "session", sessionId }), inArray(schema.registrations.key, [a, b])))
		expect(members.map((m) => m.state)).toEqual([null, null])
		expect(await seen()).toEqual([])

		// The next due tick: the group fires once, its members one after another, each its own run.
		await tickAt(t0 + TICK_MS)
		expect(await seen()).toEqual([
			[a, "ok"],
			[b, "ok"]
		])

		// A member Off is skipped inside the firing; the group still fires for the other.
		await setMemberMode(sessionId, a, "off")
		await tickAt(t0 + 2 * TICK_MS)
		expect((await seen()).slice(2)).toEqual([[b, "ok"]])

		// On again: both run on the very next due tick.
		await setMemberMode(sessionId, a, null)
		await tickAt(t0 + 3 * TICK_MS)
		expect((await seen()).slice(3)).toEqual([
			[a, "ok"],
			[b, "ok"]
		])
	}, 180_000)

	it("a group firing counts once against the run limit; two groups count separately", async () => {
		const { STORY_SWEEP_SPEC_ID, STORY_RECKONING_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { TICK_MS } = await import("./tick")
		const { routineLog } = await import("./log")
		const interaction = await import("./interaction")
		const sessionId = await playing("run-limit")
		const group = await declareGroup(sessionId, "run-limit", { label: { en: "The pair" } })
		const a = await member(sessionId, group, STORY_SWEEP_SPEC_ID, { order: 0 })
		const b = await member(sessionId, group, STORY_RECKONING_SPEC_ID, { order: 10 })
		// A third routine on the same cadence, no group declared: a group of one.
		const solo = await lone(sessionId, "core:spec/scene-summaries")
		const t0 = 2_100 * TICK_MS
		await db.update(schema.systemSettings).set({ cronMaxRunsInRow: 1 })
		try {
			await tickAt(t0)
			await tickAt(t0 + TICK_MS)
			const ran = (await routineRowsOf(sessionId, [a, b, solo])).filter((r) => !r.haltReason)
			expect(ran.map((r) => r.registrationKey).sort()).toEqual([a, b, solo].sort())
			expect(await groupRunsOf(sessionId)).toEqual({ "run-limit": 1, [solo]: 1 })

			// Both are at their limit: each says so once — the declared group once, not once per member.
			await tickAt(t0 + 2 * TICK_MS)
			const paused = (await routineRowsOf(sessionId, [a, b, solo])).filter((r) => r.haltReason === "Paused after 1 run in a row")
			expect(paused.map((r) => r.registrationKey).sort()).toEqual([a, solo].sort())
			const lines = (await routineLog(db as never, sessionId)).filter((e) => e.kind === "paused")
			expect(lines.find((e) => e.registrationKey === a)?.name).toBe("The pair")

			// An interaction: every group's count starts again.
			await interaction.noteInteraction(db as never, sessionId, "action")
			expect(await groupRunsOf(sessionId)).toEqual({})
		} finally {
			await db.update(schema.systemSettings).set({ cronMaxRunsInRow: 12 })
		}
	}, 180_000)

	it("Run now leaves the group's cadence counter untouched and still counts as an interaction", async () => {
		const { STORY_SWEEP_SPEC_ID, STORY_RECKONING_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { TICK_MS } = await import("./tick")
		const { runRoutineNow } = await import("./run")
		const sessionId = await playing("run-now-group")
		const group = await declareGroup(sessionId, "run-now-group")
		const a = await member(sessionId, group, STORY_SWEEP_SPEC_ID, { order: 0 })
		const b = await member(sessionId, group, STORY_RECKONING_SPEC_ID, { order: 10 })
		const t0 = 2_200 * TICK_MS
		await tickAt(t0)
		await tickAt(t0 + TICK_MS)
		expect((await routineRowsOf(sessionId, [a, b])).map((r) => r.registrationKey)).toEqual([a, b])
		expect(await groupRunsOf(sessionId)).toEqual({ "run-now-group": 1 })
		const before = (await groupRowOf(sessionId, "run-now-group"))!.state
		expect(before).toBeTruthy()

		expect(await runRoutineNow(db as never, { sessionId, userId: ownerId, registrationKey: b })).toEqual({ queued: true })
		await settle()
		const rows = await routineRowsOf(sessionId, [a, b])
		expect(rows).toHaveLength(3)
		expect(rows[2]!.registrationKey).toBe(b)
		expect((rows[2]!.receipt as any).meta.routine).toMatchObject({ runNow: true })
		expect((await groupRowOf(sessionId, "run-now-group"))!.state).toEqual(before)
		expect(await groupRunsOf(sessionId)).toEqual({})
	}, 180_000)

	it("a member's leftover caps give the group's run limit when the group states none (RN3)", async () => {
		const { STORY_SWEEP_SPEC_ID, STORY_RECKONING_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { TICK_MS } = await import("./tick")
		const { registrationScopeWhere, rowOfDecl, rowOfChange, genreChangeKey } = await import("$lib/server/pipelines/registrations/rows")
		const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const { rowOfGroupDecl, upsertGroupRow, routineGroupScopeWhere } = await import("$lib/server/pipelines/registrations/groupRows")
		const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
		const { routineGroup, systemCron, register } = await import("@serene-pub/sdk")
		const sessionId = await playing("leftover-caps")
		const [s] = await db.select({ genreId: schema.sessions.genreId }).from(schema.sessions).where(eq(schema.sessions.id, sessionId))
		const genre = { kind: "genre", genreId: s!.genreId as string } as const
		// The test genre's group and its two members, and an administrator's change on the first: its run limit.
		// The first member carrying a value gives the group's value, at any scope.
		const group = routineGroup(systemCron(EVERY_5), { key: "leftover-caps" } as never)
		await upsertGroupRow(db as never, rowOfGroupDecl(group, genre, "test:rn3"))
		const a = register(group, STORY_SWEEP_SPEC_ID, { order: 0 } as never)
		const b = register(group, STORY_RECKONING_SPEC_ID, { order: 10 } as never)
		await upsertRow(db as never, rowOfDecl(a, genre, "test:rn3"))
		await upsertRow(db as never, rowOfDecl(b, genre, "test:rn3"))
		await upsertRow(db as never, rowOfChange({ key: genreChangeKey(a.key), caps: { maxRunsInRow: 1 } } as never, genre, "test:rn3"))
		invalidateRegistrations()
		try {
			const t0 = 2_300 * TICK_MS
			await tickAt(t0)
			await tickAt(t0 + TICK_MS)
			expect((await routineRowsOf(sessionId, [a.key, b.key])).map((r) => [r.registrationKey, r.outcome])).toEqual([
				[a.key, "ok"],
				[b.key, "ok"]
			])
			await tickAt(t0 + 2 * TICK_MS)
			const paused = (await routineRowsOf(sessionId, [a.key, b.key])).filter((r) => r.haltReason === "Paused after 1 run in a row")
			expect(paused.map((r) => r.registrationKey)).toEqual([a.key])
		} finally {
			await db.delete(schema.registrations).where(and(registrationScopeWhere(genre), eq(schema.registrations.origin, "test:rn3")))
			await db.delete(schema.routineGroups).where(and(routineGroupScopeWhere(genre), eq(schema.routineGroups.origin, "test:rn3")))
			invalidateRegistrations()
		}
	}, 180_000)

	it("the first member carrying caps gives the group's limit even when it is not served and does not run", async () => {
		const { STORY_ILLUSTRATE_NEW_SCENE_SPEC_ID, STORY_RECKONING_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { TICK_MS } = await import("./tick")
		const { registrationScopeWhere } = await import("$lib/server/pipelines/registrations/rows")
		const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const sessionId = await playing("caps-unserved-first")
		const group = await declareGroup(sessionId, "caps-unserved-first")
		// The first member needs a model nothing here serves, so a firing leaves it out; the group's answer is still its.
		const a = await member(sessionId, group, STORY_ILLUSTRATE_NEW_SCENE_SPEC_ID, { order: 0 })
		const b = await member(sessionId, group, STORY_RECKONING_SPEC_ID, { order: 10 })
		await db
			.update(schema.registrations)
			.set({ caps: { maxRunsInRow: 1 } })
			.where(and(registrationScopeWhere({ kind: "session", sessionId }), eq(schema.registrations.key, a)))
		invalidateRegistrations()
		const t0 = 2_350 * TICK_MS
		await tickAt(t0)
		await tickAt(t0 + TICK_MS)
		expect((await routineRowsOf(sessionId, [a, b])).map((r) => [r.registrationKey, r.outcome])).toEqual([[b, "ok"]])
		await tickAt(t0 + 2 * TICK_MS)
		const paused = (await routineRowsOf(sessionId, [a, b])).filter((r) => r.haltReason === "Paused after 1 run in a row")
		expect(paused.map((r) => r.registrationKey)).toEqual([b])
	}, 180_000)

	it("a firing in which no member runs does not count against the run limit and writes nothing", async () => {
		const { STORY_SWEEP_SPEC_ID, STORY_RECKONING_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { runRoutineFiring } = await import("./run")
		const sessionId = await playing("none-runs")
		const group = await declareGroup(sessionId, "none-runs")
		const a = await member(sessionId, group, STORY_SWEEP_SPEC_ID, { order: 0 })
		const b = await member(sessionId, group, STORY_RECKONING_SPEC_ID, { order: 10 })
		await setMemberMode(sessionId, a, "off")
		await setMemberMode(sessionId, b, "off")
		const before = await groupRunsOf(sessionId)
		const sql = await statementsOf(() =>
			runRoutineFiring({
				id: "none-runs-1",
				db,
				sessionId,
				registrationKey: a,
				pipeline: STORY_SWEEP_SPEC_ID,
				cause: { moment: "tick", at: 0 },
				firedAt: {},
				depth: 0,
				queuedAt: 0,
				group: {
					key: "none-runs",
					members: [
						{ registrationKey: a, pipeline: STORY_SWEEP_SPEC_ID },
						{ registrationKey: b, pipeline: STORY_RECKONING_SPEC_ID }
					]
				}
			} as never)
		)
		expect(await groupRunsOf(sessionId)).toEqual(before)
		expect(sql.filter(writesSessions)).toEqual([])
		expect(await routineRowsOf(sessionId, [a, b])).toEqual([])
	}, 180_000)

	it("the groups resolution is cached, and forgotten only by an invalidation", async () => {
		const { STORY_SWEEP_SPEC_ID, STORY_RECKONING_SPEC_ID } = await import("@serene-pub/core-catalog")
		const { TICK_MS } = await import("./tick")
		const { sessionRoutineGroups, invalidateRegistrations, setRegistrationCacheEnabled } = await import("$lib/server/pipelines/registrations/resolve")
		setRegistrationCacheEnabled(true)
		try {
			const sessionId = await playing("cached-groups")
			const group = await declareGroup(sessionId, "cached-groups")
			await member(sessionId, group, STORY_SWEEP_SPEC_ID, { order: 0 })
			await member(sessionId, group, STORY_RECKONING_SPEC_ID, { order: 10 })
			const [s] = await db.select({ genreId: schema.sessions.genreId, presetId: schema.sessions.presetId }).from(schema.sessions).where(eq(schema.sessions.id, sessionId))
			const known = { genreId: s!.genreId as string, presetId: s!.presetId }
			const first = await sessionRoutineGroups(db as never, sessionId, known)
			expect(first?.groups.map((g) => g.key)).toContain("cached-groups")
			expect(await statementsOf(async () => void (await sessionRoutineGroups(db as never, sessionId, known)))).toEqual([])

			// A firing writes the group's cadence state; that is not an invalidation.
			const t0 = 2_400 * TICK_MS
			await tickAt(t0)
			expect((await groupRowOf(sessionId, "cached-groups"))?.state).toBeTruthy()
			expect(await statementsOf(async () => void (await sessionRoutineGroups(db as never, sessionId, known)))).toEqual([])

			invalidateRegistrations()
			const after = await statementsOf(async () => void (await sessionRoutineGroups(db as never, sessionId, known)))
			expect(after.length).toBeGreaterThanOrEqual(1)
		} finally {
			setRegistrationCacheEnabled(false)
		}
	}, 180_000)
})
