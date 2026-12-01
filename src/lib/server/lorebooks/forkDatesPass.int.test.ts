/**
 * Forks with no fork date get a date (`dateDatelessForks`): the rows a fork
 * reads are identical before and after, on the day of the pass, through the
 * real readers, unfiled scenes included; and no value a lorebook holds can
 * make the pass throw.
 */

import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import { eq } from "drizzle-orm"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import { HISTORY_TYPE_ID, WORLD_LORE_TYPE_ID } from "$lib/shared/entries/types"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return testDbModule(await createTestDb())
})

/** A plugin-style entry type that declares the date parts itself, as history does. */
const PLUGIN_DATED_TYPE = "test:entry/dated-page"

vi.mock("$lib/server/entries/declarations", async (importOriginal) => {
	const original = await importOriginal<typeof import("$lib/server/entries/declarations")>()
	return {
		...original,
		declaredFields: (typeId: string) =>
			typeId === "test:entry/dated-page" ? ["year", "month", "day"] : original.declaredFields(typeId)
	}
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-fork-dates-pass-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await testDb
		.insert(schema.pipelineDefinitionRegistry)
		.values({ definitionId: PLUGIN_DATED_TYPE, version: 1, kind: "entry" } as any)
		.onConflictDoNothing()
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const db = () => testDb as unknown as Db
let n = 0

type Fixture = Awaited<ReturnType<typeof fixture>>

async function fixture(
	opts: { clock?: { year: number; month?: number; day?: number }; timelineEnabled?: boolean } = {}
) {
	const suffix = `${++n}`
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const { insertCard, insertCastMember } = await import("$lib/server/characters/versions")
	const user = await createTestUser(testDb, `fork-dates-pass-${suffix}`)
	const [lorebook] = await testDb
		.insert(schema.lorebooks)
		.values({
			userId: user.id,
			name: `World ${suffix}`,
			storyClockYear: opts.clock?.year ?? null,
			storyClockMonth: opts.clock?.month ?? null,
			storyClockDay: opts.clock?.day ?? null,
			...(opts.timelineEnabled === undefined ? {} : { timelineEnabled: opts.timelineEnabled })
		})
		.returning()
	const entry = async (
		typeId: string,
		fields: Record<string, unknown>,
		branchId: number | null = null,
		title: string | null = `Entry ${++n}`
	) =>
		(
			await testDb
				.insert(schema.lorebookEntries)
				.values({
					lorebookId: lorebook.id,
					typeId,
					typeVersion: 1,
					position: ++n,
					title,
					content: "…",
					fields,
					branchId
				})
				.returning()
		)[0]
	const amend = async (
		entryId: number,
		year: number,
		fields: Record<string, unknown>,
		branchId: number | null = null
	) =>
		(
			await testDb
				.insert(schema.entryAmendments)
				.values({ lorebookId: lorebook.id, entryId, year, fields, branchId } as any)
				.returning()
		)[0]
	const member = async (name: string) => {
		const { card } = await insertCard(db(), { userId: user.id, name, description: "d" })
		const { member: m, base } = await insertCastMember(db(), {
			lorebookId: lorebook.id,
			binding: `{{char:${name}${++n}}}`,
			characterId: card.id,
			name
		})
		const { id: _id, ...columns } = base!
		let order = Number(columns.writeOrder)
		const version = async (year: number, extra: Record<string, unknown> = {}, branchId: number | null = null) =>
			(
				await testDb
					.insert(schema.characterVersions)
					.values({ ...columns, writeOrder: ++order + 1000, year, branchId, ...extra } as any)
					.returning()
			)[0]
		return { member: m, version }
	}
	const presence = async (bindingId: number, fromYear: number, branchId: number | null = null) =>
		testDb.insert(schema.castPresences).values({
			lorebookBindingId: bindingId,
			lorebookId: lorebook.id,
			branchId,
			personalPosition: 1,
			fromYear
		})
	const branch = async (extra: Record<string, unknown> = {}) =>
		(
			await testDb
				.insert(schema.lorebookBranches)
				.values({ lorebookId: lorebook.id, name: `Branch ${++n}`, ...extra } as any)
				.returning()
		)[0]
	const sessions: number[] = []
	const session = async (extra: Record<string, unknown> = {}) => {
		const s = (
			await testDb
				.insert(schema.sessions)
				.values({
					userId: user.id,
					isGroup: false,
					name: `Run ${++n}`,
					lorebookId: lorebook.id,
					...extra
				} as any)
				.returning()
		)[0]
		sessions.push(s.id)
		return s
	}
	const probes = new Map<number | null, number>()
	const probeOf = async (branchId: number | null) => {
		if (!probes.has(branchId))
			probes.set(branchId, (await session({ lorebookBranchId: branchId })).id)
		return probes.get(branchId)!
	}
	return { user, lorebook, entry, amend, member, presence, branch, session, sessions, probeOf }
}

const day = (year: number, month: number | null = null, day: number | null = null) => ({ year, month, day })

/** What one reading sees, through the real readers, as plain data. */
async function snapshot(
	f: Fixture,
	reading: Awaited<ReturnType<typeof import("$lib/server/state/reading").readingOf>>,
	presencesSessionId: number,
	sessionClock: { year: number; month?: number | null; day?: number | null } | null
) {
	const { entriesAsRead, entryOverlaysFor } = await import("$lib/server/state/entriesOnReading")
	const { membersAsRead } = await import("$lib/server/cast/memberAsRead")
	const { presencesOnReading } = await import("$lib/server/state/presencesOnReading")
	const { storyNowOf } = await import("$lib/server/state/storyTime")
	const id = f.lorebook.id
	const entries = await entriesAsRead(db(), id, reading, "book", null)
	const history = await entriesAsRead(db(), id, reading, "book", [HISTORY_TYPE_ID])
	const overlays = [...(await entryOverlaysFor(db(), id, reading)).entries()]
		.map(([entryId, list]) => [entryId, list.map((a) => a.id).sort((a, b) => a - b)] as const)
		.sort((a, b) => a[0] - b[0])
	const bindings = await testDb
		.select({ id: schema.lorebookBindings.id })
		.from(schema.lorebookBindings)
		.where(eq(schema.lorebookBindings.lorebookId, id))
	const members = [
		...(await membersAsRead(db(), bindings.map((b) => b.id), { reading })).entries()
	]
		.map(([memberId, m]) => ({
			memberId,
			castVersionId: m.castVersionId,
			name: m.name,
			summary: m.summary,
			nodeState: m.nodeState
		}))
		.sort((a, b) => a.memberId - b.memberId)
	const now = await storyNowOf(db(), id, reading.branchId, {
		line: reading.line,
		sessionStoryClock: sessionClock as any
	})
	const presences = await presencesOnReading(db(), presencesSessionId)
	// Scenes the line reads, and the unfiled ones listed under a history entry.
	const { unfiledScenesByEntry, sceneDay } = await import("$lib/server/scenes/unfiledScenesByEntry")
	const { rowsReadingOnLine } = await import("$lib/shared/lorebooks/lineReading")
	const scenes = await testDb.select().from(schema.scenes).where(eq(schema.scenes.lorebookId, id))
	const scenesOnLine = rowsReadingOnLine(scenes, reading.line, sceneDay)
		.map((s) => s.id)
		.sort((a, b) => a - b)
	const unfiled = [...(await unfiledScenesByEntry(db(), { lorebookId: id, line: reading.line })).entries()]
		.map(([entryId, list]) => [entryId, list.map((s) => s.id)] as const)
		.sort((a, b) => a[0] - b[0])
	return {
		entries,
		history,
		overlays,
		members,
		now,
		presences: { rows: presences.rows, at: presences.at },
		scenesOnLine,
		unfiled
	}
}

/** Every reading of the book: main and each line at its head, and each session's own. */
async function readsOfBook(f: Fixture) {
	const { readingOf, sessionReadingOf } = await import("$lib/server/state/reading")
	const branches = await testDb
		.select({ id: schema.lorebookBranches.id })
		.from(schema.lorebookBranches)
		.where(eq(schema.lorebookBranches.lorebookId, f.lorebook.id))
	const out: Record<string, unknown> = {}
	for (const line of [null, ...branches.map((b) => b.id)]) {
		const probe = await f.probeOf(line)
		out[`line:${line}`] = await snapshot(
			f,
			await readingOf(db(), f.lorebook.id, { branch: line ?? "main" }),
			probe,
			null
		)
	}
	for (const sessionId of [...f.sessions]) {
		const [row] = await testDb.select().from(schema.sessions).where(eq(schema.sessions.id, sessionId))
		const reading = (await sessionReadingOf(db(), sessionId))!
		out[`session:${sessionId}`] = await snapshot(
			f,
			reading,
			sessionId,
			row.storyClockYear == null
				? null
				: { year: row.storyClockYear, month: row.storyClockMonth, day: row.storyClockDay }
		)
	}
	return out
}

const applyPlan = async (f: Fixture) => {
	const { dateDatelessForks } = await import("./forkDatesPass")
	return db().transaction((tx) => dateDatelessForks(tx as unknown as Db, f.lorebook.id))
}
const plan = async (f: Fixture) => (await import("./forkDatesPass")).plannedForkDates(db(), f.lorebook.id)
const branchRow = async (id: number) =>
	(await testDb.select().from(schema.lorebookBranches).where(eq(schema.lorebookBranches.id, id)))[0]
const forkDateOfParent = async (f: Fixture, parentId: number | null) => {
	const { forkDateFor } = await import("$lib/server/state/storyTime")
	const r = await forkDateFor(db(), { lorebookId: f.lorebook.id, branchId: parentId })
	return "date" in r ? r.date : null
}

/** Main rows at different dates, all earlier than the clock. */
async function mainRows(f: Fixture) {
	const target = await f.entry(WORLD_LORE_TYPE_ID, {}, null, "Target")
	await f.amend(target.id, 10, { name: "Renamed at 10" })
	const m = await f.member("Ana")
	await m.version(20, { summary: "At 20" })
	await f.presence(m.member.id, 30)
	await f.entry(HISTORY_TYPE_ID, { year: 40, month: 1 }, null, "History 40")
	await f.entry(WORLD_LORE_TYPE_ID, { year: 15 }, null, "Begins 15")
	return { target, m }
}

describe("dateDatelessForks keeps what every line reads", () => {
	test("1. a dateless fork of main: every kind of dated row, clock later than all", async () => {
		const f = await fixture({ clock: { year: 50, month: 3, day: 4 } })
		await mainRows(f)
		const fork = await f.branch()
		const before = await readsOfBook(f)
		const planned = await plan(f)
		expect(planned).toEqual([{ branchId: fork.id, parentId: null, date: day(50, 3, 4) }])
		expect(planned[0].date).toEqual(await forkDateOfParent(f, null))
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await branchRow(fork.id)).toMatchObject({ forkYear: 50, forkMonth: 3, forkDay: 4 })
		expect(await readsOfBook(f)).toEqual(before)
	})

	test("2. a fork of a dateless fork: both planned; reads equal, a dated grandchild too", async () => {
		const f = await fixture({ clock: { year: 50 } })
		await mainRows(f)
		const a = await f.branch()
		await f.entry(WORLD_LORE_TYPE_ID, { year: 55 }, a.id, "A begins 55")
		const b = await f.branch({ forkedFromBranchId: a.id })
		const c = await f.branch({ forkedFromBranchId: b.id, forkYear: 70 })
		const before = await readsOfBook(f)
		const planned = await plan(f)
		expect(planned.map((p) => p.branchId)).toEqual([a.id, b.id])
		expect(planned[0].date).toEqual(day(50))
		expect(planned[1].date).toEqual(day(55))
		expect(planned[0].date).toEqual(await forkDateOfParent(f, null))
		expect(planned[1].date).toEqual(await forkDateOfParent(f, a.id))
		expect(await applyPlan(f)).toEqual({ dated: 2, left: 0, blocked: 0 })
		expect(await branchRow(a.id)).toMatchObject({ forkYear: 50, forkMonth: null, forkDay: null })
		expect(await branchRow(b.id)).toMatchObject({ forkYear: 55 })
		expect(await branchRow(c.id)).toMatchObject({ forkYear: 70 })
		expect(await readsOfBook(f)).toEqual(before)
	})

	test("3. a dateless fork with three sessions: a clock earlier, later, and none", async () => {
		const f = await fixture({ clock: { year: 50 } })
		await mainRows(f)
		const fork = await f.branch()
		await f.session({ lorebookBranchId: fork.id, storyClockYear: 30 })
		await f.session({ lorebookBranchId: fork.id, storyClockYear: 80 })
		await f.session({ lorebookBranchId: fork.id })
		const before = await readsOfBook(f)
		expect(Object.keys(before).filter((k) => k.startsWith("session:")).length).toBeGreaterThanOrEqual(3)
		expect((await plan(f))[0].date).toEqual(await forkDateOfParent(f, null))
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await readsOfBook(f)).toEqual(before)
	})

	test("4. parent rows dated after the parent's present: the later date", async () => {
		const f = await fixture({ clock: { year: 5 } })
		await f.entry(HISTORY_TYPE_ID, { year: 9 }, null, "History 9")
		await f.entry(WORLD_LORE_TYPE_ID, { year: 9, month: 2 }, null, "Begins 9")
		const fork = await f.branch()
		const before = await readsOfBook(f)
		const planned = await plan(f)
		expect(planned).toEqual([{ branchId: fork.id, parentId: null, date: day(9, 2) }])
		expect(planned[0].date).toEqual(await forkDateOfParent(f, null))
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await readsOfBook(f)).toEqual(before)
	})

	test("5. a dated book with nothing dated: left, nothing written", async () => {
		const f = await fixture()
		await f.entry(WORLD_LORE_TYPE_ID, {})
		const fork = await f.branch()
		const before = await branchRow(fork.id)
		expect(await plan(f)).toEqual([{ branchId: fork.id, parentId: null, date: null }])
		expect(await forkDateOfParent(f, null)).toBeNull()
		expect(await applyPlan(f)).toEqual({ dated: 0, left: 1, blocked: 0 })
		expect(await branchRow(fork.id)).toEqual(before)
		expect(before.forkYear).toBeNull()
	})

	test("6. a book that keeps no timeline: no plan, nothing touched", async () => {
		const f = await fixture({ timelineEnabled: false, clock: { year: 5 } })
		await f.entry(HISTORY_TYPE_ID, { year: 9 })
		const fork = await f.branch()
		const before = await branchRow(fork.id)
		expect(await plan(f)).toEqual([])
		expect(await applyPlan(f)).toEqual({ dated: 0, left: 0, blocked: 0 })
		expect(await branchRow(fork.id)).toEqual(before)
	})

	test("7. a fork whose own rows are later than its parent chain: the chain's newest", async () => {
		const f = await fixture({ clock: { year: 50 } })
		await mainRows(f)
		const fork = await f.branch()
		await f.entry(WORLD_LORE_TYPE_ID, { year: 90 }, fork.id, "Own 90")
		await f.entry(HISTORY_TYPE_ID, { year: 95 }, fork.id, "Own history 95")
		const before = await readsOfBook(f)
		const planned = await plan(f)
		expect(planned).toEqual([{ branchId: fork.id, parentId: null, date: day(50) }])
		expect(planned[0].date).toEqual(await forkDateOfParent(f, null))
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await readsOfBook(f)).toEqual(before)
	})

	const sceneOn = (f: Fixture, year: number) =>
		testDb
			.insert(schema.scenes)
			.values({
				lorebookId: f.lorebook.id,
				openedStoryClockYear: year,
				openedStoryClockMonth: 1,
				openedStoryClockDay: 1
			} as any)
			.returning()
			.then((r) => r[0])

	test("8a. an unfiled scene listed under the history entry of its day is listed before and after", async () => {
		const { unfiledScenesByEntry } = await import("$lib/server/scenes/unfiledScenesByEntry")
		const { lineOfBook } = await import("$lib/server/state/reading")
		const f = await fixture({ clock: { year: 50 } })
		await f.entry(HISTORY_TYPE_ID, { year: 40 })
		// The entry that names the scene's day is a dated row the rule weighs: the date reaches it.
		await f.entry(HISTORY_TYPE_ID, { year: 70, month: 1, day: 1 })
		const fork = await f.branch()
		const scene = await sceneOn(f, 70)
		const listed = async () => {
			const line = await lineOfBook(db(), f.lorebook.id, fork.id)
			const found = await unfiledScenesByEntry(db(), { lorebookId: f.lorebook.id, line })
			return [...found.values()].flat().map((s) => s.id)
		}
		expect(await listed()).toEqual([scene.id])
		expect((await plan(f))[0].date).toEqual(day(70, 1, 1))
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await listed()).toEqual([scene.id])
	})

	test("8b. an unfiled scene dated after everything else keeps reaching the fork's line", async () => {
		const f = await fixture({ clock: { year: 50 } })
		await f.entry(HISTORY_TYPE_ID, { year: 40 })
		const fork = await f.branch()
		const scene = await sceneOn(f, 70)
		const before = await readsOfBook(f)
		expect((before[`line:${fork.id}`] as { scenesOnLine: number[] }).scenesOnLine).toEqual([scene.id])
		const planned = await plan(f)
		expect(planned[0].date).toEqual(day(70, 1, 1))
		expect(planned[0].date).toEqual(await forkDateOfParent(f, null))
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await readsOfBook(f)).toEqual(before)
	})

	test("9. a plugin-style entry type with date fields, and an entry whose year is not a date, are weighed as the reader cuts them", async () => {
		const f = await fixture({ clock: { year: 5 } })
		await f.entry(PLUGIN_DATED_TYPE, { year: 800, month: 2, day: 9 }, null, "Diary page")
		await f.entry(WORLD_LORE_TYPE_ID, { year: 1200 }, null, "Relic of age 1200")
		const fork = await f.branch()
		const before = await readsOfBook(f)
		const planned = await plan(f)
		expect(planned).toEqual([{ branchId: fork.id, parentId: null, date: day(1200) }])
		expect(planned[0].date).toEqual(await forkDateOfParent(f, null))
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await readsOfBook(f)).toEqual(before)
	})
})

describe("dateDatelessForks never throws for what a lorebook holds", () => {
	/** A dateless fork whose parent line holds one entry with `fields`, beside a clock at year 5 and a second, plain book. */
	async function oddEntry(fields: Record<string, unknown>) {
		const f = await fixture({ clock: { year: 5 } })
		await f.entry(PLUGIN_DATED_TYPE, fields, null, "Odd")
		const fork = await f.branch()
		return { f, fork }
	}
	const entryRead = (f: Fixture) => readsOfBook(f)

	test("year 5.5 is read as the SQL reader reads it (6): dated at 6, reads equal", async () => {
		const { f, fork } = await oddEntry({ year: 5.5 })
		const other = await fixture({ clock: { year: 9 } })
		const otherFork = await other.branch()
		const before = await entryRead(f)
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await branchRow(fork.id)).toMatchObject({ forkYear: 6, forkMonth: null, forkDay: null })
		expect(await entryRead(f)).toEqual(before)
		expect(await applyPlan(other)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect((await branchRow(otherFork.id)).forkYear).toBe(9)
	})

	test("year 3e10 is out of the stored range: left, never thrown, never dated lower", async () => {
		const { f, fork } = await oddEntry({ year: 3e10 })
		const other = await fixture({ clock: { year: 9 } })
		const otherFork = await other.branch()
		expect(await plan(f)).toEqual([{ branchId: fork.id, parentId: null, date: null, blocked: true }])
		expect(await applyPlan(f)).toEqual({ dated: 0, left: 1, blocked: 1 })
		expect((await branchRow(fork.id)).forkYear).toBeNull()
		expect(await applyPlan(other)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect((await branchRow(otherFork.id)).forkYear).toBe(9)
		expect(await applyPlan(f)).toEqual({ dated: 0, left: 1, blocked: 1 })
		expect((await branchRow(fork.id)).forkYear).toBeNull()
	})

	test("month 13 on a free-form book is a date: dated at it, reads equal", async () => {
		const { f, fork } = await oddEntry({ year: 5, month: 13 })
		const before = await entryRead(f)
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await branchRow(fork.id)).toMatchObject({ forkYear: 5, forkMonth: 13 })
		expect(await entryRead(f)).toEqual(before)
	})

	test("month 13 on a book with a twelve-month calendar cannot be a date: left", async () => {
		const { f, fork } = await oddEntry({ year: 5, month: 13 })
		await testDb
			.update(schema.lorebooks)
			.set({
				storyCalendar: {
					months: Array.from({ length: 12 }, (_, i) => ({ name: `M${i + 1}`, days: 30 }))
				} as any
			})
			.where(eq(schema.lorebooks.id, f.lorebook.id))
		expect(await applyPlan(f)).toEqual({ dated: 0, left: 1, blocked: 1 })
		expect((await branchRow(fork.id)).forkYear).toBeNull()
	})

	test("month 0 reads as no month: dated at its year, reads equal", async () => {
		const { f, fork } = await oddEntry({ year: 5, month: 0 })
		const before = await entryRead(f)
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await branchRow(fork.id)).toMatchObject({ forkYear: 5, forkMonth: null, forkDay: null })
		expect(await entryRead(f)).toEqual(before)
	})

	test("a year with a day and no month is not cut by the date it supplied", async () => {
		const { f, fork } = await oddEntry({ year: 7, day: 12 })
		const before = await entryRead(f)
		const planned = await plan(f)
		expect(planned[0].date).toEqual(day(7, 1))
		expect(planned[0].date).toEqual(await forkDateOfParent(f, null))
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 0, blocked: 0 })
		expect(await branchRow(fork.id)).toMatchObject({ forkYear: 7, forkMonth: 1, forkDay: null })
		expect(await entryRead(f)).toEqual(before)
		// The entry that supplied the date is read by the fork, before and after.
		expect(JSON.stringify((await entryRead(f))[`line:${fork.id}`])).toContain('"Odd"')
	})
})

describe("rule (b): a fork whose parent line gives nothing is dated the day before its own first dated row", () => {
	const own = (f: Fixture, branchId: number, fields: Record<string, unknown>) =>
		f.entry(WORLD_LORE_TYPE_ID, fields, branchId, `Own ${++n}`)

	test("the day before the earliest own row (any kind of own row); reads equal on every line and session", async () => {
		const f = await fixture()
		const fork = await f.branch()
		const sibling = await f.branch()
		const child = await f.branch({ forkedFromBranchId: fork.id, forkYear: 90 })
		await own(f, fork.id, { year: 70, month: 5, day: 3 })
		await own(f, fork.id, { year: 80 })
		await f.entry(HISTORY_TYPE_ID, { year: 75, month: 1, day: 1 }, fork.id, "Own history")
		await f.session({ lorebookBranchId: fork.id })
		await f.session({ lorebookBranchId: sibling.id })
		await f.session({ lorebookBranchId: child.id })
		const before = await readsOfBook(f)
		const planned = await plan(f)
		expect(planned.find((p) => p.branchId === fork.id)).toEqual({
			branchId: fork.id,
			parentId: null,
			date: day(70, 5, 2),
			own: true
		})
		// The sibling holds nothing: left, not blocked.
		expect(planned.find((p) => p.branchId === sibling.id)).toEqual({
			branchId: sibling.id,
			parentId: null,
			date: null
		})
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 1, blocked: 0, own: 1 })
		expect(await branchRow(fork.id)).toMatchObject({ forkYear: 70, forkMonth: 5, forkDay: 2 })
		expect((await branchRow(sibling.id)).forkYear).toBeNull()
		expect(await readsOfBook(f)).toEqual(before)
		// A second pass changes nothing.
		const rows = [await branchRow(fork.id), await branchRow(sibling.id)]
		expect(await applyPlan(f)).toEqual({ dated: 0, left: 1, blocked: 0 })
		expect([await branchRow(fork.id), await branchRow(sibling.id)]).toEqual(rows)
	})

	test("the step back, for each shape of the earliest own row", async () => {
		const f = await fixture()
		const cases: [Record<string, unknown>, ReturnType<typeof day>][] = [
			[{ year: 10, month: 4, day: 9 }, day(10, 4, 8)],
			[{ year: 11, month: 4, day: 1 }, day(11, 4)],
			[{ year: 12, month: 4 }, day(12, 3)],
			[{ year: 13, month: 1 }, day(13)],
			[{ year: 14 }, day(13)]
		]
		const forks = []
		for (const [fields] of cases) {
			const fork = await f.branch()
			await own(f, fork.id, fields)
			forks.push(fork)
		}
		const before = await readsOfBook(f)
		const planned = await plan(f)
		expect(forks.map((fk) => planned.find((p) => p.branchId === fk.id)!.date)).toEqual(cases.map((c) => c[1]))
		expect((await applyPlan(f)).dated).toBe(5)
		for (const [i, fk] of forks.entries()) {
			const want = cases[i][1]
			expect(await branchRow(fk.id)).toMatchObject({
				forkYear: want.year,
				forkMonth: want.month,
				forkDay: want.day
			})
		}
		expect(await readsOfBook(f)).toEqual(before)
	})

	test("rule (a) wins where the parent line holds something dated; the own rows are not consulted", async () => {
		const f = await fixture({ clock: { year: 50 } })
		const fork = await f.branch()
		await own(f, fork.id, { year: 70 })
		const planned = await plan(f)
		expect(planned).toEqual([{ branchId: fork.id, parentId: null, date: day(50) }])
	})

	test("an own row no date can express is skipped; a month 0 row is placed at its year", async () => {
		const f = await fixture()
		const odd = await f.branch()
		await own(f, odd.id, { year: 3e10 })
		await own(f, odd.id, { year: 5, month: 0 })
		const plain = await f.branch()
		await own(f, plain.id, { year: 20 })
		const planned = await plan(f)
		expect(planned.find((p) => p.branchId === odd.id)).toMatchObject({ date: day(4), own: true })
		expect(planned.find((p) => p.branchId === plain.id)).toMatchObject({ date: day(19), own: true })
		expect(await applyPlan(f)).toEqual({ dated: 2, left: 0, blocked: 0, own: 2 })
	})

	test("the date is strictly earlier than every own row: (5,3,0) and (5,3,10) give month 2", async () => {
		const f = await fixture()
		const fork = await f.branch()
		await own(f, fork.id, { year: 5, month: 3, day: 0 })
		await own(f, fork.id, { year: 5, month: 3, day: 10 })
		expect(await plan(f)).toEqual([
			{ branchId: fork.id, parentId: null, date: { year: 5, month: 2, day: null }, own: true }
		])
	})

	test("left and counted blocked: own rows that cannot be used leave the fork", async () => {
		const f = await fixture()
		const fork = await f.branch()
		await own(f, fork.id, { year: 3e10 })
		expect(await plan(f)).toEqual([{ branchId: fork.id, parentId: null, date: null, blocked: true }])
		expect(await applyPlan(f)).toEqual({ dated: 0, left: 1, blocked: 1 })
		expect((await branchRow(fork.id)).forkYear).toBeNull()
	})

	test("left and counted blocked: the step back leaves the stored range", async () => {
		const f = await fixture()
		const fork = await f.branch()
		await own(f, fork.id, { year: -2147483648 })
		expect(await plan(f)).toEqual([{ branchId: fork.id, parentId: null, date: null, blocked: true }])
		expect(await applyPlan(f)).toEqual({ dated: 0, left: 1, blocked: 1 })
		expect((await branchRow(fork.id)).forkYear).toBeNull()
		// The lowest year in the range is itself a date a fork can take.
		const low = await fixture()
		const lowFork = await low.branch()
		await own(low, lowFork.id, { year: -2147483647 })
		expect((await plan(low))[0].date).toEqual(day(-2147483648))
		// The far end of the range still steps back.
		const g = await fixture()
		const top = await g.branch()
		await own(g, top.id, { year: 2147483647 })
		expect((await plan(g))[0].date).toEqual(day(2147483646))
	})

	test("left on a calendar that cannot hold the row: a date off the calendar is skipped", async () => {
		const f = await fixture()
		const fork = await f.branch()
		await own(f, fork.id, { year: 5, month: 13, day: 2 })
		await testDb
			.update(schema.lorebooks)
			.set({
				storyCalendar: {
					months: Array.from({ length: 12 }, (_, i) => ({ name: `M${i + 1}`, days: 30 }))
				} as any
			})
			.where(eq(schema.lorebooks.id, f.lorebook.id))
		expect(await plan(f)).toEqual([{ branchId: fork.id, parentId: null, date: null, blocked: true }])
		expect(await applyPlan(f)).toEqual({ dated: 0, left: 1, blocked: 1 })
	})

	test("an unstorable row of the parent's line decides blocked against the date chosen, not against the parent", async () => {
		const after = await fixture()
		const a = await after.branch()
		await after.entry(PLUGIN_DATED_TYPE, { year: 3e10 }, null, "Far after")
		await own(after, a.id, { year: 5 })
		expect(await plan(after)).toEqual([{ branchId: a.id, parentId: null, date: null, blocked: true }])
		expect(await applyPlan(after)).toEqual({ dated: 0, left: 1, blocked: 1 })

		const beforeIt = await fixture()
		const b = await beforeIt.branch()
		await beforeIt.entry(PLUGIN_DATED_TYPE, { year: -3e10 }, null, "Far before")
		await own(beforeIt, b.id, { year: 5 })
		expect(await plan(beforeIt)).toEqual([{ branchId: b.id, parentId: null, date: day(4), own: true }])
	})

	test("a two-level chain where only the grandchild holds dated rows: the grandchild is dated, the middle is left", async () => {
		const f = await fixture()
		const middle = await f.branch()
		const grandchild = await f.branch({ forkedFromBranchId: middle.id })
		await own(f, grandchild.id, { year: 40 })
		const before = await readsOfBook(f)
		const planned = await plan(f)
		expect(planned).toEqual([
			{ branchId: middle.id, parentId: null, date: null },
			{ branchId: grandchild.id, parentId: middle.id, date: day(39), own: true }
		])
		expect(await applyPlan(f)).toEqual({ dated: 1, left: 1, blocked: 0, own: 1 })
		expect((await branchRow(middle.id)).forkYear).toBeNull()
		expect(await branchRow(grandchild.id)).toMatchObject({ forkYear: 39 })
		expect(await readsOfBook(f)).toEqual(before)
	})

	test("a two-level chain where only the middle fork holds dated rows: the middle is dated by rule (b), the grandchild by rule (a) from the state before the pass", async () => {
		const f = await fixture()
		const middle = await f.branch()
		const grandchild = await f.branch({ forkedFromBranchId: middle.id })
		await own(f, middle.id, { year: 60 })
		await own(f, middle.id, { year: 70 })
		const before = await readsOfBook(f)
		expect(await plan(f)).toEqual([
			{ branchId: middle.id, parentId: null, date: day(59), own: true },
			{ branchId: grandchild.id, parentId: middle.id, date: day(70) }
		])
		expect(await applyPlan(f)).toEqual({ dated: 2, left: 0, blocked: 0, own: 1 })
		expect(await readsOfBook(f)).toEqual(before)
	})

	test("dating changes who owns a history day: a history write on the fork's first day lands on the fork", async () => {
		const { historyEntryOfDate } = await import("$lib/server/scenes/historyEntryOfDate")
		const f = await fixture()
		const fork = await f.branch()
		await own(f, fork.id, { year: 70, month: 5, day: 3 })
		const write = () =>
			db().transaction((tx) =>
				historyEntryOfDate(
					tx as unknown as Db,
					{ lorebookId: f.lorebook.id, branchId: fork.id, date: day(70, 5, 3) },
					{ create: true }
				)
			)
		const ownerOf = async (id: number) =>
			(await testDb.select().from(schema.lorebookEntries).where(eq(schema.lorebookEntries.id, id)))[0].branchId
		const first = await write()
		expect(first.created).toBe(true)
		expect(await ownerOf(first.historyEntryId)).toBeNull()
		await testDb.delete(schema.lorebookEntries).where(eq(schema.lorebookEntries.id, first.historyEntryId))

		expect(await applyPlan(f)).toMatchObject({ dated: 1, own: 1 })
		const second = await write()
		expect(second.created).toBe(true)
		expect(await ownerOf(second.historyEntryId)).toBe(fork.id)
	})
})

describe("dateDatelessForks is idempotent", () => {
	test("a second call dates nothing and changes no row", async () => {
		const f = await fixture({ clock: { year: 50 } })
		await mainRows(f)
		const a = await f.branch()
		const b = await f.branch({ forkedFromBranchId: a.id })
		const lonely = await fixture()
		const left = await lonely.branch()
		expect(await applyPlan(f)).toEqual({ dated: 2, left: 0, blocked: 0 })
		const rows = async () =>
			(await testDb.select().from(schema.lorebookBranches).orderBy(schema.lorebookBranches.id)).filter(
				(r) => [a.id, b.id, left.id].includes(r.id)
			)
		const once = await rows()
		expect(await applyPlan(f)).toEqual({ dated: 0, left: 0, blocked: 0 })
		expect(await applyPlan(lonely)).toEqual({ dated: 0, left: 1, blocked: 0 })
		expect(await applyPlan(lonely)).toEqual({ dated: 0, left: 1, blocked: 0 })
		expect(await rows()).toEqual(once)
	})
})
