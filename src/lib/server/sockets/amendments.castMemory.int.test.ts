/**
 * A cast version's Memory over the save door (`amendments:update`, subject
 * `cast`): it travels as its own `memory` key, a Memory-only save is valid, a
 * person may set it on a locked member, and it is refused in words before
 * anything is written — the bar later than Remembers as of, no year, a line
 * that is not the lorebook's, a date the calendar cannot place, a provided
 * lorebook. A session's overlay row is checked against the attached lorebook.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { insertCard, insertCastMember } from "$lib/server/characters/versions"
import { castMemoryOf } from "$lib/shared/lorebooks/castMemory"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-amend-cast-memory-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

const db = () => testDb as unknown as Db
const noopEmit = () => {}
const socketOf = (userId: number) => ({ user: { id: userId } }) as any
let n = 0

/** A user, a book, a member with a base, and one dated cast version (year 10). */
async function world() {
	const suffix = `${++n}`
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const user = await createTestUser(testDb, `acm-${suffix}`)
	const [book] = await testDb
		.insert(schema.lorebooks)
		.values({ name: `Ashfall ${suffix}`, userId: user.id })
		.returning()
	const { card } = await insertCard(db(), {
		userId: user.id,
		name: `Verity ${suffix}`,
		description: "The card's description."
	})
	const { member, base } = await insertCastMember(db(), {
		lorebookId: book!.id,
		binding: `{{char:${suffix}}}`,
		characterId: card.id,
		name: `Verity ${suffix}`
	})
	const m = await import("./amendments")
	await m.amendmentsCreateHandler.handler(
		socketOf(user.id),
		{
			lorebookId: book!.id,
			castId: member.id,
			year: 10,
			fields: { description: "A wry keeper." }
		} as any,
		noopEmit
	)
	const [version] = await testDb
		.select()
		.from(schema.characterVersions)
		.where(eq(schema.characterVersions.castMemberId, member.id))
		.then((rows) => rows.filter((r) => r.year === 10))
	return { user, book: book!, member, base: base!, version: version!, m }
}
type World = Awaited<ReturnType<typeof world>>

const save = (
	w: World,
	memory: Record<string, unknown>,
	over: { lorebookId?: number; id?: number } = {}
) =>
	w.m.amendmentsUpdateHandler.handler(
		socketOf(w.user.id),
		{
			lorebookId: over.lorebookId ?? w.book.id,
			subject: "cast",
			id: over.id ?? w.version.id,
			memory
		} as any,
		noopEmit
	)

/**
 * A save that is refused in words: the handler answers the asker with
 * `amendments:update:error` and does not throw, so nothing is logged as a
 * fault. Resolves with that answer.
 */
async function refusal(
	w: World,
	memory: Record<string, unknown>,
	requestId?: string
): Promise<{ error: string; requestId?: string }> {
	const errors = vi.spyOn(console, "error").mockImplementation(() => {})
	try {
		const answers: Array<{ event: string; data: any }> = []
		await w.m.amendmentsUpdateHandler.handler(
			socketOf(w.user.id),
			{
				lorebookId: w.book.id,
				subject: "cast",
				id: w.version.id,
				memory,
				...(requestId ? { requestId } : {})
			} as any,
			(event, data) => answers.push({ event, data })
		)
		expect(errors).not.toHaveBeenCalled()
		const refused = answers.filter((a) => a.event === "amendments:update:error")
		expect(refused).toHaveLength(1)
		expect(answers.some((a) => a.event === "amendments:list")).toBe(false)
		return refused[0]!.data
	} finally {
		errors.mockRestore()
	}
}

const memoryOfRow = async (id: number) => {
	const [row] = await testDb
		.select()
		.from(schema.characterVersions)
		.where(eq(schema.characterVersions.id, id))
	return castMemoryOf(row!)
}

const lineOf = async (
	w: World,
	name: string,
	bookId = w.book.id,
	userId = w.user.id
) => {
	const res = await w.m.amendmentsForkHandler.handler(
		socketOf(userId),
		{ lorebookId: bookId, name, forkedFromBranchId: null, forkYear: 5 } as any,
		noopEmit
	)
	return res.branches.find((b) => b.name === name)!.id
}

describe("a Memory over the cast-version save", () => {
	test("a Memory-only save writes it, with no field and no place", async () => {
		const w = await world()
		const line = await lineOf(w, "Ember")
		await save(w, {
			remembersAsOf: { branchId: line, date: { year: 8, month: null, day: null } },
			nothingBefore: { year: 2 }
		})
		expect(await memoryOfRow(w.version.id)).toEqual({
			remembersAsOf: { branchId: line, date: { year: 8, month: null, day: null } },
			nothingBefore: { year: 2, month: null, day: null }
		})
		const [row] = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.id, w.version.id))
		// Nothing else about the version moved.
		expect(row).toMatchObject({ year: 10, branchId: null })
	})

	test("a Memory equal to the stored one changes nothing and says so", async () => {
		const w = await world()
		await expect(save(w, { nothingBefore: null })).rejects.toThrow(
			"There is nothing to change in that cast version."
		)
	})

	test("Nothing before later than Remembers as of is refused, on a partial save too", async () => {
		const w = await world()
		const sentence = "Nothing before can't be later than Remembers as of."
		expect(
			await refusal(
				w,
				{
					remembersAsOf: { branchId: null, date: { year: 5 } },
					nothingBefore: { year: 6 }
				},
				"r-1"
			)
		).toEqual({ error: sentence, requestId: "r-1" })
		await save(w, { remembersAsOf: { branchId: null, date: { year: 5 } } })
		expect((await refusal(w, { nothingBefore: { year: 6 } })).error).toBe(
			sentence
		)
		await expect(
			save(w, { remembersAsOf: { branchId: null, date: { year: 3 } } })
		).resolves.toBeTruthy()
		expect((await memoryOfRow(w.version.id)).remembersAsOf!.date.year).toBe(3)
	})

	test("Remembers as of needs a year", async () => {
		const w = await world()
		expect(
			(await refusal(w, { remembersAsOf: { branchId: null, date: {} } })).error
		).toBe("Remembers as of needs a date: a year at least.")
		expect(await memoryOfRow(w.version.id)).toEqual({
			remembersAsOf: null,
			nothingBefore: null
		})
	})

	test("a line of another lorebook is refused, after the bar sentence and before the calendar's", async () => {
		const w = await world()
		const other = await world()
		const foreign = await lineOf(other, "Foreign", other.book.id, other.user.id)
		const sentence = "That line is not a line of this lorebook."
		expect(
			(
				await refusal(w, {
					remembersAsOf: { branchId: foreign, date: { year: 5 } }
				})
			).error
		).toBe(sentence)
		// Order: the bar sentence is said first.
		expect(
			(
				await refusal(w, {
					remembersAsOf: { branchId: foreign, date: { year: 5 } },
					nothingBefore: { year: 9 }
				})
			).error
		).toBe("Nothing before can't be later than Remembers as of.")
		// A line that does not exist at all is refused the same way.
		expect(
			(
				await refusal(w, {
					remembersAsOf: { branchId: 999_999, date: { year: 5 } }
				})
			).error
		).toBe(sentence)
		await testDb
			.update(schema.lorebooks)
			.set({
				storyCalendar: {
					months: [
						{ name: "Frost", days: 30 },
						{ name: "Thaw", days: 30 }
					]
				} as any
			})
			.where(eq(schema.lorebooks.id, w.book.id))
		expect(
			(
				await refusal(w, {
					remembersAsOf: { branchId: foreign, date: { year: 5, month: 7 } }
				})
			).error
		).toBe(sentence)
	})

	test("each date must land on the lorebook's calendar, in its own words", async () => {
		const w = await world()
		await testDb
			.update(schema.lorebooks)
			.set({
				storyCalendar: {
					months: [
						{ name: "Frost", days: 30 },
						{ name: "Thaw", days: 30 }
					]
				} as any
			})
			.where(eq(schema.lorebooks.id, w.book.id))
		expect(
			(
				await refusal(w, {
					remembersAsOf: { branchId: null, date: { year: 5, month: 7 } }
				})
			).error
		).toMatch(/^Remembers as of does not fit this book's calendar/)
		expect(
			(
				await refusal(w, {
					remembersAsOf: { branchId: null, date: { year: 5, month: 2 } },
					nothingBefore: { year: 4, month: 9 }
				})
			).error
		).toMatch(/^Nothing before does not fit this book's calendar/)
		expect(await memoryOfRow(w.version.id)).toEqual({
			remembersAsOf: null,
			nothingBefore: null
		})
	})

	test("a provided lorebook is refused by the handler's existing check", async () => {
		const w = await world()
		await testDb
			.update(schema.lorebooks)
			.set({
				extraJson: {
					provided: {
						plugin: "core",
						slug: "core:slug",
						version: "1.0.0",
						sha256: "x",
						uuid: w.book.uuid,
						entries: {}
					}
				}
			} as any)
			.where(eq(schema.lorebooks.id, w.book.id))
		const { primerRowEditProblem } = await import(
			"$lib/server/plugins/providedMarks"
		)
		const sentence = (await primerRowEditProblem(db(), w.book.id))!
		expect(sentence).toBeTruthy()
		await expect(
			save(w, { remembersAsOf: { branchId: null, date: { year: 5 } } })
		).rejects.toThrow(sentence)
		expect((await memoryOfRow(w.version.id)).remembersAsOf).toBeNull()
	})

	test("a date after the story's now is allowed: foreknowledge", async () => {
		const w = await world()
		await save(w, { remembersAsOf: { branchId: null, date: { year: 99_999 } } })
		expect((await memoryOfRow(w.version.id)).remembersAsOf!.date.year).toBe(
			99_999
		)
	})

	test("a person may set it on a locked member", async () => {
		const w = await world()
		await testDb
			.update(schema.lorebookBindings)
			.set({ castMemberLock: true })
			.where(eq(schema.lorebookBindings.id, w.member.id))
		await save(w, { nothingBefore: { year: 4 } })
		expect((await memoryOfRow(w.version.id)).nothingBefore!.year).toBe(4)
	})

	test("a save of one value leaves every column of the other null", async () => {
		const w = await world()
		await save(w, { nothingBefore: { year: 2 } })
		const columns = async () => {
			const [row] = await testDb
				.select()
				.from(schema.characterVersions)
				.where(eq(schema.characterVersions.id, w.version.id))
			return row!
		}
		expect(await columns()).toMatchObject({
			nothingBeforeYear: 2,
			remembersAsOfBranchId: null,
			remembersAsOfYear: null,
			remembersAsOfMonth: null,
			remembersAsOfDay: null
		})
		await save(w, { nothingBefore: null })
		await save(w, {
			remembersAsOf: { branchId: null, date: { year: 8 } }
		})
		expect(await columns()).toMatchObject({
			remembersAsOfYear: 8,
			nothingBeforeYear: null,
			nothingBeforeMonth: null,
			nothingBeforeDay: null
		})
	})

	test("Clear (null) clears one value and keeps the other", async () => {
		const w = await world()
		await save(w, {
			remembersAsOf: { branchId: null, date: { year: 8 } },
			nothingBefore: { year: 2 }
		})
		await save(w, { nothingBefore: null })
		expect(await memoryOfRow(w.version.id)).toEqual({
			remembersAsOf: { branchId: null, date: { year: 8, month: null, day: null } },
			nothingBefore: null
		})
		await save(w, { nothingBefore: { year: 1 } })
		await save(w, { remembersAsOf: null })
		expect(await memoryOfRow(w.version.id)).toEqual({
			remembersAsOf: null,
			nothingBefore: { year: 1, month: null, day: null }
		})
	})

	test("an overlay row in a session's notes validates against the attached lorebook", async () => {
		const w = await world()
		const line = await lineOf(w, "Ember")
		const [notes] = await testDb
			.insert(schema.lorebooks)
			.values({
				name: "Session notes",
				userId: w.user.id,
				overlayOf: w.book.id
			} as any)
			.returning()
		const { member: overlay } = await insertCastMember(db(), {
			lorebookId: notes!.id,
			binding: `{{char:overlay-${n}}}`,
			characterId: null,
			name: "Verity",
			overlayOf: w.member.id
		} as any)
		const { id: _id, ...baseColumns } = w.base
		const [row] = await testDb
			.insert(schema.characterVersions)
			.values({
				...baseColumns,
				castMemberId: overlay.id,
				lorebookId: notes!.id,
				parentVersionId: null,
				year: 10
			} as any)
			.returning()
		// A line of the attached lorebook stands; the notes book itself has none.
		await save(
			w,
			{ remembersAsOf: { branchId: line, date: { year: 8 } } },
			{ lorebookId: notes!.id, id: row!.id }
		)
		expect((await memoryOfRow(row!.id)).remembersAsOf!.branchId).toBe(line)
		const other = await world()
		const foreign = await lineOf(other, "Foreign", other.book.id, other.user.id)
		const answers: Array<{ event: string; data: any }> = []
		await w.m.amendmentsUpdateHandler.handler(
			socketOf(w.user.id),
			{
				lorebookId: notes!.id,
				subject: "cast",
				id: row!.id,
				memory: { remembersAsOf: { branchId: foreign, date: { year: 8 } } }
			} as any,
			(event, data) => answers.push({ event, data })
		)
		expect(answers).toEqual([
			{
				event: "amendments:update:error",
				data: { error: "That line is not a line of this lorebook." }
			}
		])
	})
})

describe("a Memory on the member's base version (From the beginning)", () => {
	const notInBook = "That amendment is not in this lorebook."

	test("a Memory-only save is stored, read where no dated version is in force, and sent on the members reply", async () => {
		const w = await world()
		await save(w, { nothingBefore: { year: 2 } }, { id: w.base.id })
		expect(await memoryOfRow(w.base.id)).toEqual({
			remembersAsOf: null,
			nothingBefore: { year: 2, month: null, day: null }
		})
		const { membersAsRead } = await import("$lib/server/cast/memberAsRead")
		const { MAIN_HEAD } = await import("$lib/server/state/entriesOnReading")
		const read = await membersAsRead(db(), [w.member.id], {
			reading: { ...MAIN_HEAD, moment: { year: 5, month: null, day: null } }
		})
		expect(read.get(w.member.id)!.memory).toEqual({
			remembersAsOf: null,
			nothingBefore: { year: 2, month: null, day: null }
		})
		const { buildLorebookBindingList } = await import("./lorebooks")
		const list = await buildLorebookBindingList(w.user.id, w.book.id)
		const row = list.lorebookBindingList.find((r) => r.id === w.member.id)!
		expect(row.baseMemory).toEqual({
			remembersAsOf: null,
			nothingBefore: { year: 2, month: null, day: null }
		})
	})

	test("a save on the base also relists the members; one on another version does not", async () => {
		const w = await world()
		const events: string[] = []
		const emit = (event: string) => {
			events.push(event)
		}
		const run = (id: number, year: number) =>
			w.m.amendmentsUpdateHandler.handler(
				socketOf(w.user.id),
				{
					lorebookId: w.book.id,
					subject: "cast",
					id,
					memory: { nothingBefore: { year } }
				} as any,
				emit
			)
		await run(w.base.id, 2)
		expect(events).toContain("lorebooks:bindingList")
		events.length = 0
		await run(w.version.id, 3)
		expect(events).not.toContain("lorebooks:bindingList")
	})

	test("anything beyond the Memory on the base is refused", async () => {
		const w = await world()
		const base = (extra: Record<string, unknown>) =>
			w.m.amendmentsUpdateHandler.handler(
				socketOf(w.user.id),
				{
					lorebookId: w.book.id,
					subject: "cast",
					id: w.base.id,
					...extra
				} as any,
				noopEmit
			)
		await expect(
			base({ memory: { nothingBefore: { year: 2 } }, fields: { description: "x" } })
		).rejects.toThrow(notInBook)
		await expect(
			base({ memory: { nothingBefore: { year: 2 } }, year: 3 })
		).rejects.toThrow(notInBook)
		await expect(base({ fields: { description: "x" } })).rejects.toThrow(
			notInBook
		)
		expect(await memoryOfRow(w.base.id)).toEqual({
			remembersAsOf: null,
			nothingBefore: null
		})
	})
})
