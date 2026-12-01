/**
 * 🚧 The routine group fold (RN3): routines stored one by one and now declared
 * one routine group are folded into the group — the first member's settings,
 * the first member's state, a routine-log line, idempotent — and a second boot
 * of a pub whose sessions store nothing per routine reads `routine_groups`
 * once, pays the fold's two statements and writes nothing.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { and, asc, eq } from "drizzle-orm"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { everyNRounds, genre, register, routineGroup, withGenreDefaults } from "@serene-pub/sdk"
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

const STORY = "core:genre/story"
const GROUPED = "test:genre/fold-routines"

let db: TestDb
let dataDir: string
let userId: number

const cadence = everyNRounds({ n: 2 })
const group = routineGroup(cadence, { key: "scenes" })
/** The member keys, first in declared order first (`order`, then key). */
let keys: [string, string]
let slugs: [string, string]
/** The slug each key came from. */
const slugOf = new Map<string, string>()

beforeAll(async () => {
	dataDir = await mkdtemp(join(tmpdir(), "serene-pub-vitest-rg1b-fold-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	if (!(await db.query.systemSettings.findFirst({ where: (s, { eq }) => eq(s.id, 1) })))
		await db.insert(schema.systemSettings).values({ id: 1 })
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	userId = (await createTestUser(db, "fold-owner")).id
	// Two published pipelines that fit a routine: the ones core's genres run on one.
	const story = await db
		.select({ slug: schema.registrations.specSlug })
		.from(schema.registrations)
		.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.triggerFamily, "routine")))
		.orderBy(asc(schema.registrations.id))
	const distinct = [...new Set(story.map((r) => r.slug).filter((s): s is string => !!s))]
	slugs = [distinct[0]!, distinct[1]!]
	for (const s of slugs) slugOf.set(register(cadence, s).key, s)
	keys = [...slugOf.keys()].sort() as [string, string]
}, 240_000)

afterAll(async () => {
	const { releaseDataDir } = await import("$lib/server/utils/testDb")
	await releaseDataDir(dataDir)
})

const registrationRows = () => db.select().from(schema.registrations).orderBy(asc(schema.registrations.id))
const groupTable = () => db.select().from(schema.routineGroups).orderBy(asc(schema.routineGroups.id))
const runCount = async () => (await db.select({ id: schema.pipelineRuns.id }).from(schema.pipelineRuns)).length

/** Every statement's text sent to the database while `work` runs. */
async function statementsOf(work: () => Promise<unknown>): Promise<string[]> {
	const client = (db as any).$client as { query: (...a: unknown[]) => unknown }
	const original = client.query
	const bound = original.bind(client)
	const seen: string[] = []
	client.query = (...args: unknown[]) => {
		const first = args[0] as string | { text?: string }
		seen.push(typeof first === "string" ? first : (first?.text ?? ""))
		return bound(...args)
	}
	try {
		await work()
	} finally {
		client.query = original
	}
	return seen
}

async function newSession(): Promise<number> {
	const [s] = await db
		.insert(schema.sessions)
		.values({ userId, genreId: GROUPED, isGroup: false, name: "fold" })
		.returning()
	return s!.id
}

async function memberRow(sessionId: number, key: string, values: Record<string, unknown>) {
	const { scopeColumns } = await import("$lib/server/pipelines/registrations/rows")
	await db
		.insert(schema.registrations)
		.values({ ...scopeColumns({ kind: "session", sessionId }), key, origin: "owner", ...values } as any)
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

describe("a pub whose genres declare a routine group and whose sessions store nothing per routine", () => {
	it("4 · a second boot reads routine_groups once, pays the fold's two statements and writes nothing; the fold given no rows runs no statement", async () => {
		const { bootstrapPipelines } = await import("./bootstrap")
		const { routineGroupFold } = await import("./routineGroupFold")
		const seen = await statementsOf(() => bootstrapPipelines(db as any))
		expect(seen.filter((q) => q.includes('"routine_groups"'))).toHaveLength(1)
		// The fold's two statements: the member keys, then the member rows carrying anything.
		expect(seen.filter((q) => /^\s*select\b.*"group_key" is not null/is.test(q))).toHaveLength(1)
		expect(seen.filter((q) => /^\s*select\b.*from "registrations" where .*"registrations"\."key" in \(/is.test(q))).toHaveLength(1)
		expect(seen.filter((q) => /^\s*(insert into|update|delete from)\s+"(registrations|routine_groups|pipeline_runs)"/i.test(q))).toEqual([])
		const none = await statementsOf(async () => {
			expect(await routineGroupFold(db as any, [])).toEqual({
				sessions: 0,
				presets: 0,
				moved: 0,
				dropped: 0,
				states: 0,
				lines: 0,
				left: 0
			})
		})
		expect(none).toEqual([])
	}, 120_000)
})

describe("routines declared one routine group", () => {
	let sessionId: number

	it("1 · the first member's settings and state become the group's; the others' are cleared; one line; a second boot changes nothing", async () => {
		const { projectRegistrations } = await import("$lib/server/pipelines/registrations/project")
		const { routineGroupFold } = await import("./routineGroupFold")
		const { bootstrapPipelines } = await import("./bootstrap")
		sessionId = await newSession()
		const [first, second] = keys
		await memberRow(sessionId, first, {
			state: { cadence: { n: 1 }, at: 1 },
			allowStacking: true,
			caps: { maxRunsInRow: 2 }
		})
		await memberRow(sessionId, second, {
			state: { cadence: { n: 2 }, at: 2 },
			allowStacking: false,
			when: { all: [] }
		})

		const g = genre(GROUPED, { name: { en: "Fold routines" }, family: "test", events: {} } as any)
		withGenreDefaults(g, { registrations: slugs.map((s) => register(group, s)), groups: [group] })
		const projected = await projectRegistrations(db as any)
		const runsBefore = await runCount()
		const report = await routineGroupFold(db as any, projected.routineGroups.rows)
		expect(report).toEqual({ sessions: 1, presets: 0, moved: 2, dropped: 1, states: 1, lines: 1, left: 0 })

		const [row] = await sessionGroupRows(sessionId)
		expect(row).toMatchObject({
			key: "scenes",
			isChange: true,
			origin: "owner",
			allowStacking: true,
			caps: { maxRunsInRow: 2 },
			when: null,
			state: { cadence: { n: 1 }, at: 1 }
		})
		expect(await sessionMemberRows(sessionId)).toEqual([])

		expect(await runCount()).toBe(runsBefore + 1)
		const runs = await db
			.select()
			.from(schema.pipelineRuns)
			.where(and(eq(schema.pipelineRuns.sessionId, sessionId), eq(schema.pipelineRuns.registrationKey, first)))
		expect(runs).toHaveLength(1)
		expect((runs[0]!.receipt as any).meta.routine.remarked).toBe(true)
		const name = async (key: string) => {
			const [spec] = await db
				.select({ name: schema.pipelineSpecs.name })
				.from(schema.pipelineSpecs)
				.where(eq(schema.pipelineSpecs.slug, slugOf.get(key)!))
			return spec?.name || slugOf.get(key)!
		}
		const [a, b] = [await name(first), await name(second)]
		expect(runs[0]!.haltReason).toBe(
			`“${a}” and “${b}” now run together, with the settings of “${a}”. The settings of “${b}” were set aside.`
		)

		const { routineLog } = await import("$lib/server/pipelines/routines/log")
		const notes = (await routineLog(db as any, sessionId, { reader: { isAdmin: false } })).filter(
			(e) => e.registrationKey === first
		)
		expect(notes).toHaveLength(1)
		expect(notes[0]).toMatchObject({ kind: "remarked", reason: runs[0]!.haltReason })

		const settled = { registrations: await registrationRows(), groups: await groupTable(), runs: await runCount() }
		const again = await projectRegistrations(db as any)
		expect(await routineGroupFold(db as any, again.routineGroups.rows)).toEqual({
			sessions: 0,
			presets: 0,
			moved: 0,
			dropped: 0,
			states: 0,
			lines: 0,
			left: 0
		})
		await bootstrapPipelines(db as any)
		expect({ registrations: await registrationRows(), groups: await groupTable(), runs: await runCount() }).toEqual(settled)
	}, 120_000)

	it("2 · a group already holding state keeps it; the members' state is still cleared and no line is written", async () => {
		const { allGroupRows } = await import("$lib/server/pipelines/registrations/groupRows")
		const { routineGroupFold } = await import("./routineGroupFold")
		const own = await newSession()
		const { scopeColumns } = await import("$lib/server/pipelines/registrations/rows")
		await db.insert(schema.routineGroups).values({
			...scopeColumns({ kind: "session", sessionId: own }),
			key: "scenes",
			isChange: true,
			origin: "routine-state",
			state: { cadence: { n: 9 }, at: 9 }
		})
		await memberRow(own, keys[0], { state: { cadence: { n: 1 }, at: 1 } })
		await memberRow(own, keys[1], { state: { cadence: { n: 2 }, at: 2 } })
		const runsBefore = await runCount()

		const report = await routineGroupFold(db as any, await allGroupRows(db as any))

		expect(report).toEqual({ sessions: 1, presets: 0, moved: 0, dropped: 0, states: 0, lines: 0, left: 0 })
		expect((await sessionGroupRows(own))[0]!.state).toEqual({ cadence: { n: 9 }, at: 9 })
		expect(await sessionMemberRows(own)).toEqual([])
		expect(await runCount()).toBe(runsBefore)
	}, 60_000)

	it("3 · an administrator preset's member caps move to the preset's group row; no line", async () => {
		const { allGroupRows } = await import("$lib/server/pipelines/registrations/groupRows")
		const { scopeColumns } = await import("$lib/server/pipelines/registrations/rows")
		const { routineGroupFold } = await import("./routineGroupFold")
		const [preset] = await db
			.insert(schema.sessionPresets)
			.values({ name: "Fold preset", genreId: GROUPED, bindings: {}, enabled: true, isDefault: false, isImmutable: false } as any)
			.returning()
		await db.insert(schema.registrations).values({
			...scopeColumns({ kind: "preset", presetId: preset!.id }),
			key: keys[0],
			origin: "admin",
			caps: { maxRunsInRow: 4 }
		} as any)
		const runsBefore = await runCount()

		const report = await routineGroupFold(db as any, await allGroupRows(db as any))

		expect(report).toEqual({ sessions: 0, presets: 1, moved: 1, dropped: 0, states: 0, lines: 0, left: 0 })
		const rows = await db
			.select()
			.from(schema.routineGroups)
			.where(and(eq(schema.routineGroups.scopeKind, "preset"), eq(schema.routineGroups.scopeRef, String(preset!.id))))
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ key: "scenes", isChange: true, origin: "admin", caps: { maxRunsInRow: 4 } })
		expect(
			await db
				.select()
				.from(schema.registrations)
				.where(and(eq(schema.registrations.scopeKind, "preset"), eq(schema.registrations.scopeRef, String(preset!.id))))
		).toEqual([])
		expect(await runCount()).toBe(runsBefore)
		const settled = { registrations: await registrationRows(), groups: await groupTable() }
		expect(await routineGroupFold(db as any, await allGroupRows(db as any))).toMatchObject({ sessions: 0, presets: 0 })
		expect({ registrations: await registrationRows(), groups: await groupTable() }).toEqual(settled)
	}, 60_000)

	it("5 · a preset whose group row is the projection's is left whole: both rows untouched, counted as left, later folds write nothing", async () => {
		const { allGroupRows } = await import("$lib/server/pipelines/registrations/groupRows")
		const { scopeColumns } = await import("$lib/server/pipelines/registrations/rows")
		const { routineGroupFold } = await import("./routineGroupFold")
		const [preset] = await db
			.insert(schema.sessionPresets)
			.values({ name: "Shipped preset", genreId: GROUPED, bindings: {}, enabled: true, isDefault: false, isImmutable: false } as any)
			.returning()
		await db.insert(schema.routineGroups).values({
			...scopeColumns({ kind: "preset", presetId: preset!.id }),
			key: "scenes",
			isChange: false,
			origin: "preset",
			cadenceId: cadence.id
		} as any)
		await db.insert(schema.registrations).values({
			...scopeColumns({ kind: "preset", presetId: preset!.id }),
			key: keys[0],
			origin: "admin",
			caps: { maxRunsInRow: 7 }
		} as any)
		const before = { registrations: await registrationRows(), groups: await groupTable(), runs: await runCount() }

		for (let boot = 0; boot < 3; boot++) {
			const report = await routineGroupFold(db as any, await allGroupRows(db as any))
			expect(report).toEqual({ sessions: 0, presets: 0, moved: 0, dropped: 0, states: 0, lines: 0, left: 1 })
			expect({ registrations: await registrationRows(), groups: await groupTable(), runs: await runCount() }).toEqual(before)
		}
	}, 60_000)

	it("6 · a preset whose group row is an administrator's takes the first member's values", async () => {
		const { allGroupRows } = await import("$lib/server/pipelines/registrations/groupRows")
		const { scopeColumns } = await import("$lib/server/pipelines/registrations/rows")
		const { routineGroupFold } = await import("./routineGroupFold")
		const [preset] = await db
			.insert(schema.sessionPresets)
			.values({ name: "Admin group preset", genreId: GROUPED, bindings: {}, enabled: true, isDefault: false, isImmutable: false } as any)
			.returning()
		await db.insert(schema.routineGroups).values({
			...scopeColumns({ kind: "preset", presetId: preset!.id }),
			key: "scenes",
			isChange: true,
			origin: "admin",
			allowStacking: true
		} as any)
		await db.insert(schema.registrations).values({
			...scopeColumns({ kind: "preset", presetId: preset!.id }),
			key: keys[0],
			origin: "admin",
			caps: { maxRunsInRow: 5 }
		} as any)

		const report = await routineGroupFold(db as any, await allGroupRows(db as any))

		expect(report).toMatchObject({ presets: 1, moved: 1, left: 1 })
		const [row] = await db
			.select()
			.from(schema.routineGroups)
			.where(and(eq(schema.routineGroups.scopeKind, "preset"), eq(schema.routineGroups.scopeRef, String(preset!.id))))
		expect(row).toMatchObject({ origin: "admin", allowStacking: true, caps: { maxRunsInRow: 5 } })
	}, 60_000)
})
