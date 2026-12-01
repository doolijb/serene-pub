/**
 * 🚧 Scene keeping reaches a pub that already has sessions (owner RGN6,
 * 2026-11-20): the catalogue declares one routine group, "Scene keeping", in
 * Story's, the Lair's and the Dungeon Crawler's defaults and registers the scenes
 * routine and the scene summaries routine on it. A pub booted on the catalogue
 * before that has neither the genre's group row nor the members' `group_key`;
 * a boot projects them and the routine group fold (RN3) folds what its sessions
 * stored per routine into the group.
 *
 *  · both routines stored settings: the group takes the scenes routine's, the
 *    summaries routine's are set aside, one remarked line says so;
 *  · only the scenes routine stored a row: one line, nothing set aside;
 *  · nothing stored: no line, and the session's rounds go on as before — both
 *    routines at the end of round 4, the scenes routine first;
 *  · Story Minimal registers neither routine: no firing, no line;
 *  · a second boot writes nothing.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, inArray } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 })

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return testDbModule(await createTestDb())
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
		// The reckoning and the sweep answer with nothing to change.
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

const GROUP = "scene-keeping"
const SCENES = "core:spec/scene-boundaries"
const SUMMARIES = "core:spec/scene-summaries"
const ROUND_TICK = "core:spec/round-tick"
const BOUNDARIES_KEY = "every-n-rounds→scene-boundaries"
const SUMMARIES_KEY = "every-n-rounds→scene-summaries"
const KEYS = [BOUNDARIES_KEY, SUMMARIES_KEY]
// The fold names each routine by its pipeline spec's name.
const FIRST_SENTENCE = "“Find where scenes begin” and “Summarize finished scenes” now run together, with the settings of “Find where scenes begin”."
const SET_ASIDE_SENTENCE = "The settings of “Summarize finished scenes” were set aside."

let db: TestDb
let dataDir: string
let ownerId: number
let genreIds: string[]
let n = 0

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
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-rg1fb-upgrade-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "upgrade-owner")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "upgrade-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Upgrade test sampling",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 300, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", { connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id })
	const { storyGenre, lairGenre, dungeonCrawlerGenre } = await import("@serene-pub/core-catalog")
	genreIds = [storyGenre.id, lairGenre.id, dungeonCrawlerGenre.id]
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(true)
}, 240_000)

afterAll(async () => {
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(false)
	;(await import("$lib/server/pipelines/routines/tick")).stopSystemTick()
	const { releaseDataDir } = await import("$lib/server/utils/testDb")
	await releaseDataDir(dataDir)
})

/** A session on a fresh book with one seated character: Story · Living unless `seedKey` names another preset. */
async function make(seedKey = "core-story-living") {
	const name = `keep-${++n}`
	const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: `The Mill ${name}` }).returning()
	const [p] = await db.select({ id: schema.sessionPresets.id }).from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, seedKey))
	expect(p, seedKey).toBeTruthy()
	const [c] = await db
		.insert(schema.characters)
		.values({ userId: ownerId, name: `Maren ${name}`, description: "A miller.", isPersona: false })
		.returning()
	const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsCreateHandler.handler(
		fakeSocket(ownerId),
		{ session: { name, presetId: p!.id }, characterIds: [c!.id], personaIds: [], characterPositions: {}, tags: [] } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
	const sessionId = res.session.id as number
	await db.update(schema.sessions).set({ lorebookId: book!.id }).where(eq(schema.sessions.id, sessionId))
	return sessionId
}

async function send(sessionId: number) {
	const { sessionMessagesSendPersonaMessageHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionMessagesSendPersonaMessageHandler.handler(
		fakeSocket(ownerId),
		{ sessionId, personaId: null, content: "We walk to the mill.", channel: "main" } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
}

/** Routine runs of `slug` for the session, oldest first. */
const routineRuns = (sessionId: number, slug: string) =>
	db
		.select({ id: schema.pipelineRuns.id })
		.from(schema.pipelineRuns)
		.where(
			and(
				eq(schema.pipelineRuns.sessionId, sessionId),
				eq(schema.pipelineRuns.specSlug, slug),
				eq(schema.pipelineRuns.triggerFamily, "routine"),
				inArray(schema.pipelineRuns.outcome, ["ok"])
			)
		)
		.orderBy(asc(schema.pipelineRuns.id))

const roundsEnded = async (sessionId: number) =>
	(await db.select({ id: schema.pipelineRuns.id }).from(schema.pipelineRuns).where(and(eq(schema.pipelineRuns.sessionId, sessionId), eq(schema.pipelineRuns.specSlug, ROUND_TICK)))).length

/** Play until `rounds` rounds have ended. */
async function playTo(sessionId: number, rounds: number) {
	for (let guard = 0; (await roundsEnded(sessionId)) < rounds; guard++) {
		expect(guard, "rounds did not close").toBeLessThan(20)
		await send(sessionId)
	}
	expect(await roundsEnded(sessionId)).toBe(rounds)
}

async function memberRow(sessionId: number, key: string, values: Record<string, unknown>) {
	const { scopeColumns } = await import("$lib/server/pipelines/registrations/rows")
	await db.insert(schema.registrations).values({ ...scopeColumns({ kind: "session", sessionId }), key, origin: "owner", ...values } as any)
}

const sessionGroupRows = (sessionId: number) =>
	db
		.select()
		.from(schema.routineGroups)
		.where(and(eq(schema.routineGroups.scopeKind, "session"), eq(schema.routineGroups.scopeRef, String(sessionId))))

const sessionMemberRows = (sessionId: number) =>
	db
		.select()
		.from(schema.registrations)
		.where(and(eq(schema.registrations.scopeKind, "session"), eq(schema.registrations.scopeRef, String(sessionId))))

async function remarks(sessionId: number) {
	const { routineLog } = await import("$lib/server/pipelines/routines/log")
	return (await routineLog(db as any, sessionId, { reader: { isAdmin: false } })).filter((e) => e.kind === "remarked")
}

const registrationRows = () => db.select().from(schema.registrations).orderBy(asc(schema.registrations.id))
const groupTable = () => db.select().from(schema.routineGroups).orderBy(asc(schema.routineGroups.id))
const runCount = async () => (await db.select({ id: schema.pipelineRuns.id }).from(schema.pipelineRuns)).length

describe("a pub booted before Scene keeping was declared", () => {
	let a: number
	let b: number
	let c: number
	let minimal: number
	let copyPresetId: number

	it("the pub is put back as the earlier catalogue left it: no group row, no group_key, no `group` on either routine", async () => {
		const { effectiveRegistrations, invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		await db
			.update(schema.registrations)
			.set({ groupKey: null })
			.where(and(eq(schema.registrations.scopeKind, "genre"), inArray(schema.registrations.scopeRef, genreIds), inArray(schema.registrations.key, KEYS)))
		await db.delete(schema.routineGroups).where(and(eq(schema.routineGroups.scopeKind, "genre"), eq(schema.routineGroups.key, GROUP)))
		invalidateRegistrations()

		a = await make()
		b = await make()
		c = await make()
		minimal = await make("core-story-minimal")
		for (const id of [a, b, c]) {
			const effective = (await effectiveRegistrations(db as never, id))!.effective
			for (const slug of [SCENES, SUMMARIES]) {
				const r = effective.find((x) => x.pipeline === slug)
				expect(r, slug).toBeTruthy()
				expect(r!.group).toBeUndefined()
			}
		}

		// A: both routines carry settings and a cadence state; B: only the scenes routine does.
		await memberRow(a, BOUNDARIES_KEY, { allowStacking: true, cadenceOptions: { n: 3 }, state: { cadence: { n: 1 }, at: 1 } })
		await memberRow(a, SUMMARIES_KEY, { allowStacking: false, cadenceOptions: { n: 4 }, state: { cadence: { n: 2 }, at: 2 } })
		await memberRow(b, BOUNDARIES_KEY, { allowStacking: true, cadenceOptions: { n: 3 } })
		// A pub-made copy of Story · Living whose two routines hold different settings.
		const [living] = await db.select().from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, "core-story-living"))
		const { id: _id, seedKey: _seed, ...rest } = living!
		const [copy] = await db.insert(schema.sessionPresets).values({ ...rest, name: "Pub copy of Living" } as any).returning()
		copyPresetId = copy!.id
		const { scopeColumns } = await import("$lib/server/pipelines/registrations/rows")
		for (const [key, allowStacking] of [[BOUNDARIES_KEY, true], [SUMMARIES_KEY, false]] as const)
			await db
				.insert(schema.registrations)
				.values({ ...scopeColumns({ kind: "preset", presetId: copyPresetId }), key, origin: "admin", allowStacking } as any)
		// C: no rows, played to the end of round 2 with both routines running on their own.
		await playTo(c, 2)
		expect((await routineRuns(c, SCENES)).length).toBe(1)
		expect((await routineRuns(c, SUMMARIES)).length).toBe(1)
	}, 240_000)

	it("a boot writes the genres' group rows and the members' group_key, and folds each session once", async () => {
		const { bootstrapPipelines } = await import("./bootstrap")
		const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
		await bootstrapPipelines(db as any)
		const warned = warn.mock.calls.map((c) => String(c[0]))
		warn.mockRestore()
		invalidateRegistrations()

		// The pub-made preset: the first routine's settings are the group's, the other's are set aside, and the boot log says which preset.
		const [presetGroup] = await db
			.select()
			.from(schema.routineGroups)
			.where(and(eq(schema.routineGroups.scopeKind, "preset"), eq(schema.routineGroups.scopeRef, String(copyPresetId))))
		expect(presetGroup).toMatchObject({ key: GROUP, allowStacking: true })
		expect(
			await db
				.select({ id: schema.registrations.id })
				.from(schema.registrations)
				.where(and(eq(schema.registrations.scopeKind, "preset"), eq(schema.registrations.scopeRef, String(copyPresetId))))
		).toEqual([])
		const presetLines = warned.filter((l) => l.includes("the routine group") && l.includes("Pub copy of Living"))
		expect(presetLines).toHaveLength(1)
		expect(presetLines[0]).toContain(SUMMARIES_KEY)
		expect(presetLines[0]).toContain('"allowStacking":false')

		const groups = (await groupTable()).filter((r) => r.scopeKind === "genre")
		expect(groups.map((r) => [r.scopeRef, r.key, r.isChange, r.origin]).sort()).toEqual(
			[...genreIds].sort().map((id) => [id, GROUP, false, "genre"])
		)
		const members = (await registrationRows()).filter((r) => r.scopeKind === "genre" && genreIds.includes(r.scopeRef) && KEYS.includes(r.key))
		expect(members).toHaveLength(6)
		expect(members.every((r) => r.groupKey === GROUP)).toBe(true)

		// A: the scenes routine's values are the group's; the member rows are gone.
		const [rowA] = await sessionGroupRows(a)
		expect(rowA).toMatchObject({
			key: GROUP,
			isChange: true,
			allowStacking: true,
			cadenceOptions: { n: 3 },
			state: { cadence: { n: 1 }, at: 1 }
		})
		expect(await sessionGroupRows(a)).toHaveLength(1)
		expect(await sessionMemberRows(a)).toEqual([])
		const noteA = await remarks(a)
		expect(noteA).toHaveLength(1)
		expect(noteA[0]!.reason).toBe(`${FIRST_SENTENCE} ${SET_ASIDE_SENTENCE}`)
		// What was set aside is kept with the note, as stored.
		const [noteRun] = await db
			.select({ receipt: schema.pipelineRuns.receipt })
			.from(schema.pipelineRuns)
			.where(and(eq(schema.pipelineRuns.sessionId, a), eq(schema.pipelineRuns.triggerFamily, "routine"), eq(schema.pipelineRuns.outcome, "halt")))
		expect((noteRun!.receipt as any).meta.setAside).toEqual({
			[SUMMARIES_KEY]: { cadenceOptions: { n: 4 }, allowStacking: false }
		})

		// B: the same first-member rule, and nothing set aside.
		const [rowB] = await sessionGroupRows(b)
		expect(rowB).toMatchObject({ key: GROUP, isChange: true, allowStacking: true, cadenceOptions: { n: 3 } })
		expect(await sessionMemberRows(b)).toEqual([])
		const noteB = await remarks(b)
		expect(noteB).toHaveLength(1)
		expect(noteB[0]!.reason).toBe(FIRST_SENTENCE)
		expect(noteB[0]!.reason).not.toContain(SET_ASIDE_SENTENCE)

		// C stored nothing: no group row of its own, no line.
		expect(await sessionGroupRows(c)).toEqual([])
		expect(await remarks(c)).toEqual([])
	}, 240_000)

	it("C played on to the end of round 4 runs both routines then, not at round 3, the scenes routine first", async () => {
		await playTo(c, 3)
		expect((await routineRuns(c, SCENES)).length).toBe(1)
		expect((await routineRuns(c, SUMMARIES)).length).toBe(1)
		await playTo(c, 4)
		const boundaries = (await routineRuns(c, SCENES)).map((r) => r.id)
		const summaries = (await routineRuns(c, SUMMARIES)).map((r) => r.id)
		expect(boundaries).toHaveLength(2)
		expect(summaries).toHaveLength(2)
		expect(boundaries[1]!).toBeLessThan(summaries[1]!)
	}, 240_000)

	it("Story Minimal queues no Scene keeping firing, shows no line for the group, and the boot wrote no fold line for it", async () => {
		await playTo(minimal, 4)
		expect(await routineRuns(minimal, SCENES)).toEqual([])
		expect(await routineRuns(minimal, SUMMARIES)).toEqual([])
		const { routineLog } = await import("$lib/server/pipelines/routines/log")
		const lines = await routineLog(db as any, minimal, { reader: { isAdmin: false } })
		expect(lines.filter((e) => KEYS.includes(e.registrationKey ?? "") || e.registrationKey === GROUP)).toEqual([])
		expect(await remarks(minimal)).toEqual([])
		expect(await sessionGroupRows(minimal)).toEqual([])
		const stray = await db
			.select({ id: schema.pipelineRuns.id })
			.from(schema.pipelineRuns)
			.where(and(eq(schema.pipelineRuns.sessionId, minimal), inArray(schema.pipelineRuns.registrationKey, [...KEYS, GROUP])))
		expect(stray).toEqual([])
	}, 240_000)

	it("a second boot writes nothing: registrations and routine_groups row for row, and the run count", async () => {
		const { bootstrapPipelines } = await import("./bootstrap")
		const before = { registrations: await registrationRows(), groups: await groupTable(), runs: await runCount() }
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
		await bootstrapPipelines(db as any)
		const folded = warn.mock.calls.filter((c) => String(c[0]).includes("the routine group"))
		warn.mockRestore()
		expect(folded).toEqual([])
		expect({ registrations: await registrationRows(), groups: await groupTable(), runs: await runCount() }).toEqual(before)
		expect((await remarks(a)).length).toBe(1)
		expect((await remarks(b)).length).toBe(1)
		expect((await remarks(c)).length).toBe(0)
	}, 240_000)
})
