import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, dbReady: Promise.resolve() }
})

let testDb: TestDb
let dataDir: string

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-settings-form-groups-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb as any)
	// The system's cron limits are the row's defaults.
	await testDb.insert(schema.systemSettings).values({ id: 1 }).onConflictDoNothing()
})

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

let seq = 0
/** Story · Living declares the routine group Scene keeping; Chat declares none; Story · Minimal drops both scene routines. */
const LIVING_SEED = { seedKey: "core-story-living", genreId: "core:genre/story" }
const CHAT_SEED = { seedKey: "core-chat-basic", genreId: "core:genre/chat" }
const MINIMAL_SEED = { seedKey: "core-story-minimal", genreId: "core:genre/story" }

async function makeSession(of: { seedKey: string; genreId: string } = LIVING_SEED) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const { eq } = await import("drizzle-orm")
	const user = await createTestUser(testDb, `settings-form-groups-${++seq}`)
	const [lorebook] = await testDb.insert(schema.lorebooks).values({ name: `Groups Book ${seq}`, userId: user.id }).returning()
	const [preset] = await testDb
		.select({ id: schema.sessionPresets.id })
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.seedKey, of.seedKey))
	const [session] = await testDb
		.insert(schema.sessions)
		.values({
			userId: user.id,
			isGroup: false,
			lorebookId: lorebook!.id,
			genreId: of.genreId,
			presetId: preset!.id,
			primaryRuleset: "core:ruleset/freeform@1",
			rigour: "prose"
		} as any)
		.returning()
	return { user, session: session! }
}

const viewerOf = (w: { user: { id: number } }, isAdmin: boolean) => ({ userId: w.user.id, isAdmin })

async function routinesOf(w: Awaited<ReturnType<typeof makeSession>>, isAdmin: boolean) {
	const { settingsForm } = await import("./settingsForm")
	const f = await settingsForm(testDb as any, w.session.id, viewerOf(w, isAdmin))
	const g = f.groups.find((x) => x.kind === "routines")!
	return { fields: g.fields, routines: g.routines }
}

/** The routines group as captured from Story · Living before routine groups were drawn; the event choices of `cadence.event` are the catalogue's, so they are left out. */
const MODE_MEMBERS = [
	{ key: "off", label: "Off", description: "Does not run." },
	{ key: "review", label: "Review", description: "Runs, and holds what it would change for you to accept." },
	{ key: "full", label: "Full", description: "Runs, and applies what it changes." }
]
const STACKING = "When on, a firing while this routine already has one waiting queues another; when off, it is skipped."
const modeField = (key: string, value: string, source: string) => ({
	id: JSON.stringify(["routine", key, "mode"]),
	address: { kind: "routine", registrationKey: key, field: "mode" },
	label: "Mode",
	control: "enum",
	members: MODE_MEMBERS,
	value,
	inherited: value,
	source,
	reach: "owner",
	editable: true
})
const stackingField = (key: string) => ({
	id: JSON.stringify(["routine", key, "allowStacking"]),
	address: { kind: "routine", registrationKey: key, field: "allowStacking" },
	label: "Allow stacking",
	description: STACKING,
	control: "boolean",
	value: false,
	inherited: false,
	source: "declaration",
	reach: "admin",
	editable: true
})
const nField = (key: string, label: string, n: number) => ({
	id: JSON.stringify(["routine", key, "cadence.n"]),
	address: { kind: "routine", registrationKey: key, field: "cadence.n" },
	label,
	control: "integer",
	min: 1,
	max: 1000,
	value: n,
	inherited: n,
	source: "genre",
	reach: "admin",
	editable: true
})
const eventFields = (key: string, event: string) => [
	{
		id: JSON.stringify(["routine", key, "cadence.event"]),
		address: { kind: "routine", registrationKey: key, field: "cadence.event" },
		label: "Event",
		control: "enum",
		value: event,
		inherited: event,
		source: "genre",
		reach: "admin",
		editable: true
	},
	{
		id: JSON.stringify(["routine", key, "cadence.where"]),
		address: { kind: "routine", registrationKey: key, field: "cadence.where" },
		label: "Only when",
		control: "json",
		source: "genre",
		reach: "admin",
		editable: true
	}
]
const RECKONING = "after-each-round→story-reckoning"
const BOUNDARIES = "every-n-rounds→scene-boundaries"
const SUMMARIES = "every-n-rounds→scene-summaries"
const SWEEP = "every-n-turns→story-sweep"
const REST = "on-event→story-after-rest"
const ILLUSTRATE = "on-event→story-illustrate-new-scene"
const SCENE_KEEPING = "scene-keeping"
const reckoningCadence = {
	id: JSON.stringify(["routine", RECKONING, "cadence"]),
	address: { kind: "routine", registrationKey: RECKONING, field: "cadence" },
	label: "When it runs",
	control: "enum",
	members: [
		{ key: "core:cadence/after-each-turn@1", label: "After each turn", description: "Runs after every turn, once what it set off has settled." },
		{ key: "core:cadence/after-each-round@1", label: "After each round", description: "Runs once everyone the turn order seats has taken a turn." }
	],
	value: "core:cadence/after-each-round@1",
	inherited: "core:cadence/after-each-round@1",
	source: "genre",
	reach: "owner",
	editable: true
}
const routine = (key: string, pipeline: string, label: string, purpose: string | null, cadence: object, mode: string, fields: object[], group?: string) => ({
	registrationKey: key,
	pipeline,
	label,
	...(purpose ? { purpose } : {}),
	cadence,
	mode,
	...(group ? { group } : {}),
	fields
})
const LIVING = (admin: boolean) => [
	routine(
		RECKONING,
		"core:spec/story-reckoning",
		"Note what changed",
		"Reads the finished reply and notes what it made true — health, conditions, belongings, the place, the time — for the sheets.",
		{ id: "core:cadence/after-each-round@1", name: "After each round", options: {} },
		"full",
		[reckoningCadence, modeField(RECKONING, "full", "declaration"), ...(admin ? [stackingField(RECKONING)] : [])]
	),
	routine(
		BOUNDARIES,
		"core:spec/scene-boundaries",
		"Find where scenes begin",
		"Finds where one scene ends and the next begins. Calls no model.",
		{ id: "core:cadence/every-n-rounds@1", name: "Every few rounds", options: { n: 2 } },
		"full",
		[modeField(BOUNDARIES, "full", "declaration")],
		SCENE_KEEPING
	),
	routine(
		SUMMARIES,
		"core:spec/scene-summaries",
		"Summarize finished scenes",
		"Summarizes each scene a few rounds after it ends, with the genre's scene summarizer.",
		{ id: "core:cadence/every-n-rounds@1", name: "Every few rounds", options: { n: 2 } },
		"full",
		[modeField(SUMMARIES, "full", "declaration")],
		SCENE_KEEPING
	),
	routine(
		SWEEP,
		"core:spec/story-sweep",
		"Look back over the story",
		"Every few turns, looks back over the story and files what is worth keeping: new lore and people, the world as it now stands.",
		{ id: "core:cadence/every-n-turns@1", name: "Every few turns", options: { n: 5 } },
		"full",
		[modeField(SWEEP, "full", "declaration"), ...(admin ? [nField(SWEEP, "Every how many turns", 5), stackingField(SWEEP)] : [])]
	),
	routine(
		REST,
		"core:spec/story-after-rest",
		"After a rest",
		null,
		{ id: "core:cadence/on-event@1", name: "When something happens", options: { event: "core:event/rest-taken@1" } },
		"full",
		[modeField(REST, "full", "declaration"), ...(admin ? [eventFields(REST, "core:event/rest-taken@1")[0]!, eventFields(REST, "core:event/rest-taken@1")[1]!, stackingField(REST)] : [])]
	),
	routine(
		ILLUSTRATE,
		"core:spec/story-illustrate-new-scene",
		"Picture each new scene",
		"Turns the last few lines into a picture description.",
		{ id: "core:cadence/on-event@1", name: "When something happens", options: { event: "core:event/scene-opened@1" } },
		"off",
		[modeField(ILLUSTRATE, "off", "genre"), ...(admin ? [...eventFields(ILLUSTRATE, "core:event/scene-opened@1"), stackingField(ILLUSTRATE)] : [])]
	)
]

/** A group's routines as a form draws them, the event choices (the catalogue's) dropped. */
const withoutEventChoices = (routines: any[] | undefined) =>
	routines?.map((r) => ({
		...r,
		fields: r.fields.map((f: any) => (f.address.field === "cadence.event" ? { ...f, members: undefined } : f)).map((f: any) => JSON.parse(JSON.stringify(f)))
	}))

describe("a routine in no declared group draws exactly as it did", () => {
	test("Story · Living, as its owner: one Scene keeping row; its two routines carry the group and only their mode; the rest as captured; no Keep running", async () => {
		const w = await makeSession()
		const g = await routinesOf(w, false)
		expect(g.fields).toEqual([])
		expect(withoutEventChoices(g.routines)).toEqual(LIVING(false))
		const rows = (await routinesGroupOf(w, false)).routineGroups!
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({
			key: SCENE_KEEPING,
			label: "Scene keeping",
			run: "sequential",
			cadence: { id: "core:cadence/every-n-rounds@1", options: { n: 2 } }
		})
		// An every-N cadence's number is the administrator's: the owner is shown no field of the group.
		expect(rows[0]!.fields).toEqual([])
	})
	test("Story · Living, as an administrator: the Scene keeping row carries the cadence number, stacking and Run its routines; its routines only their mode", async () => {
		const w = await makeSession()
		const g = await routinesOf(w, true)
		expect(g.fields).toEqual([])
		expect(withoutEventChoices(g.routines)).toEqual(LIVING(true))
		const rows = (await routinesGroupOf(w, true)).routineGroups!
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ key: SCENE_KEEPING, label: "Scene keeping", run: "sequential" })
		expect(fieldKeys(rows[0]!.fields)).toEqual(["cadence.n", "allowStacking", "run"])
		expect(rows[0]!.fields.find((f) => (f.address as { field: string }).field === "run")).toMatchObject({
			label: "Run its routines",
			reach: "admin",
			value: "sequential",
			inherited: "sequential"
		})
		expect(rows[0]!.fields.find((f) => (f.address as { field: string }).field === "cadence.n")).toMatchObject({ value: 2, reach: "admin" })
	})
	test("Chat declares no group: no group row, and its routines draw with their own settings", async () => {
		const w = await makeSession(CHAT_SEED)
		for (const isAdmin of [false, true]) {
			const g = await routinesGroupOf(w, isAdmin)
			expect(g.routineGroups).toBeUndefined()
			expect(g.routines!.every((r) => r.group === undefined)).toBe(true)
		}
	})
})

/* ── declared routine groups ──────────────────────────────────────────── */

const SWEEP_SPEC = "core:spec/story-sweep"
const RECKONING_SPEC = "core:spec/story-reckoning"

async function declareGroup(sessionId: number, key: string, cadence: "round" | "turns" | "system", opts: Record<string, unknown> = {}) {
	const { routineGroup, systemCron, afterEachRound, everyNTurns } = await import("@serene-pub/sdk")
	const { rowOfGroupDecl, upsertGroupRow } = await import("$lib/server/pipelines/registrations/groupRows")
	const { eq } = await import("drizzle-orm")
	const [s] = await testDb.select({ presetId: schema.sessions.presetId }).from(schema.sessions).where(eq(schema.sessions.id, sessionId))
	const ref = cadence === "round" ? afterEachRound() : cadence === "turns" ? everyNTurns({ n: 3 }) : systemCron({ every: 5, unit: "minutes" })
	const decl = routineGroup(ref, { key, ...opts } as never)
	await upsertGroupRow(testDb as never, rowOfGroupDecl(decl, { kind: "preset", presetId: s!.presetId! }, "admin"))
	return decl
}

async function member(sessionId: number, group: import("@serene-pub/sdk").RoutineGroupDecl, pipeline: string, order: number) {
	const { register } = await import("@serene-pub/sdk")
	const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
	const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
	const decl = register(group, pipeline, { order } as never)
	await upsertRow(testDb as never, rowOfDecl(decl, { kind: "session", sessionId }, "admin"))
	return decl.key
}

/** A Chat session (no shipped group) with a two-member group declared at its preset. */
async function withGroup(key: string, cadence: "round" | "turns" | "system", opts: Record<string, unknown> = {}) {
	const w = await makeSession(CHAT_SEED)
	const group = await declareGroup(w.session.id, key, cadence, opts)
	const keys = [await member(w.session.id, group, SWEEP_SPEC, 0), await member(w.session.id, group, RECKONING_SPEC, 10)]
	return { ...w, keys }
}

async function formOf(w: { user: { id: number }; session: { id: number } }, isAdmin: boolean) {
	const { settingsForm } = await import("./settingsForm")
	return settingsForm(testDb as any, w.session.id, viewerOf(w, isAdmin))
}
const routinesGroupOf = async (w: Parameters<typeof formOf>[0], isAdmin: boolean) => (await formOf(w, isAdmin)).groups.find((g) => g.kind === "routines")!
const fieldKeys = (fields: { address: any }[]) => fields.map((f) => f.address.field)

async function set(w: Parameters<typeof formOf>[0], isAdmin: boolean, address: any, value: unknown) {
	const { updateSetting } = await import("./settingsForm")
	return updateSetting(testDb as any, w.session.id, viewerOf(w, isAdmin), address, value)
}
const groupAddress = (groupKey: string, field: string) => ({ kind: "routineGroup", groupKey, field })

async function sessionGroupRow(sessionId: number, key: string) {
	const { groupRowsAt } = await import("$lib/server/pipelines/registrations/groupRows")
	return (await groupRowsAt(testDb as never, { kind: "session", sessionId })).find((r) => r.key === key)
}

async function systemCaps() {
	const [row] = await testDb.select({ idle: schema.systemSettings.cronIdleTimeoutMinutes, runs: schema.systemSettings.cronMaxRunsInRow }).from(schema.systemSettings).limit(1)
	return row!
}

describe("a declared routine group", () => {
	test("is one row; its routines carry the group and only their mode", async () => {
		const w = await withGroup("pair-a", "round", { label: { en: "The pair" } })
		const g = await routinesGroupOf(w, true)
		expect(g.routineGroups).toHaveLength(1)
		const row = g.routineGroups![0]!
		expect(row).toMatchObject({ key: "pair-a", label: "The pair", run: "sequential", cadence: { id: "core:cadence/after-each-round@1" } })
		const inside = g.routines!.filter((r) => w.keys.includes(r.registrationKey))
		expect(inside).toHaveLength(2)
		for (const r of inside) {
			expect(r.group).toBe("pair-a")
			expect(r.cadence.id).toBe("core:cadence/after-each-round@1")
			expect(fieldKeys(r.fields)).toEqual(["mode"])
		}
	})

	test("a group with no label shows its key in words, never the raw key", async () => {
		const w = await withGroup("pair-unlabelled", "round")
		expect((await routinesGroupOf(w, false)).routineGroups![0]!.label).toBe("Pair unlabelled")
	})

	test("an administrator is shown stacking and Run its routines, and the run limit only on the system clock", async () => {
		const turn = await withGroup("pair-turn", "round")
		const sys = await withGroup("pair-sys", "system")
		expect(fieldKeys((await routinesGroupOf(turn, true)).routineGroups![0]!.fields)).toEqual(["cadence", "allowStacking", "run"])
		const system = (await routinesGroupOf(sys, true)).routineGroups![0]!
		expect(fieldKeys(system.fields)).toEqual(expect.arrayContaining(["allowStacking", "idleTimeoutMinutes", "maxRunsInRow", "run"]))
		expect(fieldKeys(system.fields).some((k) => k.startsWith("cadence."))).toBe(true)
		expect(fieldKeys(system.fields)).not.toContain("cadence")
		const run = system.fields.find((f) => (f.address as { field: string }).field === "run")!
		expect(run).toMatchObject({ label: "Run its routines", reach: "admin", value: "sequential", inherited: "sequential" })
		expect(run.members!.map((m) => [m.key, m.label])).toEqual([["sequential", "One after another"], ["parallel", "Side by side"]])
	})

	test("a cadence option is the administrator's: an every-N group shows it", async () => {
		const w = await withGroup("pair-n", "turns")
		expect(fieldKeys((await routinesGroupOf(w, true)).routineGroups![0]!.fields)).toEqual(["cadence.n", "allowStacking", "run"])
		expect(fieldKeys((await routinesGroupOf(w, false)).routineGroups![0]!.fields)).toEqual([])
	})

	test("an owner who is not an administrator is shown only the turn or round choice", async () => {
		const turn = await withGroup("pair-owner-turn", "round")
		const sys = await withGroup("pair-owner-sys", "system")
		expect(fieldKeys((await routinesGroupOf(turn, false)).routineGroups![0]!.fields)).toEqual(["cadence"])
		expect((await routinesGroupOf(sys, false)).routineGroups![0]!.fields).toEqual([])
	})
})

describe("writing a routine group's fields", () => {
	test("Run its routines stores on the session's row, reads back, and a reset clears the column", async () => {
		const w = await withGroup("write-run", "round")
		const { saveGroupState } = await import("$lib/server/pipelines/registrations/groupRows")
		await saveGroupState(testDb as never, w.session.id, "write-run", { counter: 4 }, "owner")
		expect(await set(w, true, groupAddress("write-run", "run"), "parallel")).toEqual({ changes: "registrations" })
		const row = await sessionGroupRow(w.session.id, "write-run")
		expect(row).toMatchObject({ run: "parallel", isChange: true, origin: "owner", state: { counter: 4 } })
		const shown = (await routinesGroupOf(w, true)).routineGroups![0]!
		expect(shown.run).toBe("parallel")
		expect(shown.fields.find((f) => (f.address as { field: string }).field === "run")).toMatchObject({ value: "parallel", source: "session" })
		await set(w, true, groupAddress("write-run", "run"), null)
		expect(await sessionGroupRow(w.session.id, "write-run")).toMatchObject({ run: null, state: { counter: 4 } })
	})

	test("a row of the session's own is made by the administrator when none stood", async () => {
		const w = await withGroup("write-origin", "round")
		await set(w, true, groupAddress("write-origin", "allowStacking"), true)
		expect(await sessionGroupRow(w.session.id, "write-origin")).toMatchObject({ allowStacking: true, origin: "admin" })
	})

	test("the owner's turn or round choice is stored as the row's cadence", async () => {
		const w = await withGroup("write-cadence", "round")
		await set(w, false, groupAddress("write-cadence", "cadence"), "core:cadence/after-each-turn@1")
		expect(await sessionGroupRow(w.session.id, "write-cadence")).toMatchObject({ cadenceId: "core:cadence/after-each-turn@1", origin: "owner" })
		expect((await routinesGroupOf(w, false)).routineGroups![0]!.cadence.id).toBe("core:cadence/after-each-turn@1")
		await set(w, false, groupAddress("write-cadence", "cadence"), null)
		expect((await sessionGroupRow(w.session.id, "write-cadence"))!.cadenceId).toBeNull()
	})

	test("the run limit's two numbers merge on the row, and one is cleared alone", async () => {
		const w = await withGroup("write-caps", "system")
		await set(w, true, groupAddress("write-caps", "idleTimeoutMinutes"), 60)
		await set(w, true, groupAddress("write-caps", "maxRunsInRow"), 3)
		expect((await sessionGroupRow(w.session.id, "write-caps"))!.caps).toEqual({ idleTimeoutMinutes: 60, maxRunsInRow: 3 })
		await set(w, true, groupAddress("write-caps", "idleTimeoutMinutes"), null)
		expect((await sessionGroupRow(w.session.id, "write-caps"))!.caps).toEqual({ maxRunsInRow: 3 })
	})

	test("a cadence option merges over the row's own", async () => {
		const w = await withGroup("write-option", "turns")
		await set(w, true, groupAddress("write-option", "cadence.n"), 7)
		expect((await sessionGroupRow(w.session.id, "write-option"))!.cadenceOptions).toEqual({ n: 7 })
		await set(w, true, groupAddress("write-option", "cadence.n"), null)
		expect((await sessionGroupRow(w.session.id, "write-option"))!.cadenceOptions).toBeNull()
	})

	test("a limit above the system's is refused in a sentence and nothing is saved", async () => {
		const w = await withGroup("write-over", "system")
		const over = (await systemCaps()).idle + 1
		await expect(set(w, true, groupAddress("write-over", "idleTimeoutMinutes"), over)).rejects.toThrow(/at most .*Nothing was saved\./)
		expect(await sessionGroupRow(w.session.id, "write-over")).toBeUndefined()
	})

	test("a non-administrator's write to an administrator's field is refused", async () => {
		const w = await withGroup("write-denied", "round")
		await expect(set(w, false, groupAddress("write-denied", "run"), "parallel")).rejects.toThrow(/not a setting this session offers you/)
		await expect(set(w, false, groupAddress("write-denied", "allowStacking"), true)).rejects.toThrow(/not a setting/)
		expect(await sessionGroupRow(w.session.id, "write-denied")).toBeUndefined()
	})

	test("an unknown run is refused", async () => {
		const w = await withGroup("write-unknown", "round")
		await expect(set(w, true, groupAddress("write-unknown", "run"), "tangled")).rejects.toThrow(/Nothing was saved\./)
	})
})

describe("a group whose routines are all Off", () => {
	test("Scene keeping in Story · Minimal, which drops both its routines, has no row", async () => {
		const w = await makeSession(MINIMAL_SEED)
		for (const isAdmin of [false, true]) {
			const g = await routinesGroupOf(w, isAdmin)
			expect(g.routineGroups).toBeUndefined()
			expect(g.routines!.filter((r) => r.group === SCENE_KEEPING)).toEqual([])
		}
	})
	test("has no row; its routines still carry the group and only their mode", async () => {
		const w = await withGroup("all-off", "round")
		const { and, inArray } = await import("drizzle-orm")
		const { registrationScopeWhere } = await import("$lib/server/pipelines/registrations/rows")
		const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		await testDb
			.update(schema.registrations)
			.set({ mode: "off" })
			.where(and(registrationScopeWhere({ kind: "session", sessionId: w.session.id }), inArray(schema.registrations.key, w.keys)))
		invalidateRegistrations()
		const g = await routinesGroupOf(w, true)
		expect(g.routineGroups).toBeUndefined()
		const inside = g.routines!.filter((r) => r.group === "all-off")
		expect(inside).toHaveLength(2)
		for (const r of inside) {
			expect(r.mode).toBe("off")
			expect(fieldKeys(r.fields)).toEqual(["mode"])
		}
	})
})

describe("Keep running while nobody is playing", () => {
	test("is absent where no routine is on the system clock", async () => {
		const w = await makeSession()
		const { updateSetting } = await import("./settingsForm")
		expect((await routinesGroupOf(w, false)).fields).toEqual([])
		await expect(updateSetting(testDb as any, w.session.id, viewerOf(w, false), { kind: "idleRun", field: "on" }, true)).rejects.toThrow(/not a setting/)
	})

	test("is the owner's, with or without advanced controls, where a group is on the system clock", async () => {
		const w = await withGroup("keep-shown", "system")
		for (const isAdmin of [false, true]) {
			const g = await routinesGroupOf(w, isAdmin)
			expect(fieldKeys(g.fields)).toEqual(["on", "minutes"])
			for (const f of g.fields) expect(f).toMatchObject({ reach: "owner", editable: true })
			expect(g.fields.every((f) => f.advanced === undefined)).toBe(true)
			expect(g.fields[0]).toMatchObject({ label: "Keep running while nobody is playing", control: "boolean", value: false, inherited: false })
			expect(g.fields[1]).toMatchObject({ label: "For at most (minutes)", control: "integer", min: 1, value: null })
		}
	})

	test("on stores the lower of the owner's limit and the system's; off stores null", async () => {
		const w = await withGroup("keep-on", "system")
		await testDb.insert(schema.userSettings).values({ userId: w.user.id, cronIdleTimeoutMinutes: 100 } as never)
		const sessionColumn = async () =>
			(await testDb.select({ n: schema.sessions.idleRunMinutes }).from(schema.sessions).where((await import("drizzle-orm")).eq(schema.sessions.id, w.session.id)))[0]!.n
		expect(await set(w, false, { kind: "idleRun", field: "on" }, true)).toEqual({ changes: "idleRun" })
		expect(await sessionColumn()).toBe(100)
		const g = await routinesGroupOf(w, false)
		expect(g.fields[0]).toMatchObject({ value: true, source: "session" })
		expect(g.fields[1]).toMatchObject({ value: 100, inherited: 100, max: 100 })
		// Already on: switching it on again changes nothing.
		await set(w, false, { kind: "idleRun", field: "minutes" }, 40)
		await set(w, false, { kind: "idleRun", field: "on" }, true)
		expect(await sessionColumn()).toBe(40)
		await set(w, false, { kind: "idleRun", field: "minutes" }, null)
		expect(await sessionColumn()).toBe(100)
		await set(w, false, { kind: "idleRun", field: "on" }, false)
		expect(await sessionColumn()).toBeNull()
		await set(w, false, { kind: "idleRun", field: "on" }, true)
		await set(w, false, { kind: "idleRun", field: "on" }, null)
		expect(await sessionColumn()).toBeNull()
	})

	test("the system's limit holds when the owner has none of their own", async () => {
		const w = await withGroup("keep-system", "system")
		await set(w, false, { kind: "idleRun", field: "on" }, true)
		const [row] = await testDb.select({ n: schema.sessions.idleRunMinutes }).from(schema.sessions).where((await import("drizzle-orm")).eq(schema.sessions.id, w.session.id))
		expect(row!.n).toBe((await systemCaps()).idle)
	})

	test("minutes above the limit are refused; minutes while off are refused", async () => {
		const w = await withGroup("keep-refused", "system")
		await testDb.insert(schema.userSettings).values({ userId: w.user.id, cronIdleTimeoutMinutes: 100 } as never)
		await expect(set(w, false, { kind: "idleRun", field: "minutes" }, 30)).rejects.toThrow(
			"Switch on Keep running while nobody is playing first. Nothing was saved."
		)
		await set(w, false, { kind: "idleRun", field: "on" }, true)
		await expect(set(w, false, { kind: "idleRun", field: "minutes" }, 101)).rejects.toThrow(/at most 100\. Nothing was saved\./)
		await expect(set(w, false, { kind: "idleRun", field: "minutes" }, 0)).rejects.toThrow(/at least 1/)
	})
})

describe("a session with no declared group and no system-clock routine", () => {
	test("settingsForm sends no statement naming routine_groups or user_settings", async () => {
		const w = await makeSession(CHAT_SEED)
		const client = (testDb as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client
		const original = client.query
		const bound = original.bind(client)
		const seen: string[] = []
		client.query = (...args: unknown[]) => {
			const q = args[0]
			seen.push(typeof q === "string" ? q : String((q as { text?: unknown } | null)?.text ?? q))
			return bound(...args)
		}
		try {
			await formOf(w, true)
		} finally {
			client.query = original
		}
		expect(seen.length).toBeGreaterThan(0)
		expect(seen.filter((s) => /\b(routine_groups|user_settings)\b/i.test(s))).toEqual([])
	})
})
