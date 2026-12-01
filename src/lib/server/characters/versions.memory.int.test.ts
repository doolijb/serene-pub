/**
 * A cast version's Memory (*Remembers as of*, *Nothing before*) is carried by
 * every path that creates or copies a cast version, set by a person's edit
 * and never by a run.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, eq, isNull } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { genreKeeping } from "$lib/server/utils/testGenre"
import {
	insertCard,
	insertCastMember,
	newCardVersion,
	reparentCastVersions,
	updateCastVersion,
	updateMemberToCardVersion,
	writeCastVersion,
	type CastVersionChanges
} from "./versions"
import { profileOf } from "$lib/shared/characters/profile"
import {
	MEMORY_COLUMN_KEYS,
	type CastMemory
} from "$lib/shared/lorebooks/castMemory"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})

const GENRE = "test:genre/versions-memory"

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-versions-memory-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb
	await testDb
		.insert(schema.systemSettings)
		.values({ id: 1 })
		.onConflictDoNothing()
	genreKeeping(GENRE, {
		name: { en: "Versions memory" },
		family: "test",
		slots: [],
		events: {}
	})
}, 60_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

let n = 0
const db = () => testDb as unknown as Db
const tx = <T>(fn: (t: Db) => Promise<T>) =>
	testDb.transaction((t) => fn(t as unknown as Db))

type Columns = Record<(typeof MEMORY_COLUMN_KEYS)[number], number | null>
const memoryOf = (row: Columns): Columns =>
	Object.fromEntries(MEMORY_COLUMN_KEYS.map((k) => [k, row[k]])) as Columns

async function world(o: { card?: boolean } = {}) {
	const suffix = `${++n}`
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const user = await createTestUser(testDb, `vm-${suffix}`)
	const [book] = await testDb
		.insert(schema.lorebooks)
		.values({ userId: user.id, name: `Book ${suffix}` })
		.returning()
	const [fork] = await testDb
		.insert(schema.lorebookBranches)
		.values({ lorebookId: book!.id, name: `Fork ${suffix}`, forkYear: 4 })
		.returning()
	const { card } = await insertCard(db(), {
		userId: user.id,
		name: `Card ${suffix}`,
		description: "The card's description.",
		personality: "Card personality."
	})
	const { member, base } = await insertCastMember(db(), {
		lorebookId: book!.id,
		binding: `{{char:${suffix}}}`,
		characterId: o.card === false ? null : card.id,
		name: `Ada ${suffix}`,
		description: o.card === false ? "Her own description." : null
	})
	// The base carries a whole Memory.
	const memory: Columns = {
		remembersAsOfBranchId: fork!.id,
		remembersAsOfYear: 6,
		remembersAsOfMonth: 2,
		remembersAsOfDay: 3,
		nothingBeforeYear: 2,
		nothingBeforeMonth: null,
		nothingBeforeDay: null
	}
	await testDb
		.update(schema.characterVersions)
		.set(memory)
		.where(eq(schema.characterVersions.id, base!.id))
	return {
		user,
		book: book!,
		fork: fork!,
		card,
		member,
		base: base!,
		memory,
		suffix
	}
}
type World = Awaited<ReturnType<typeof world>>

const author = (
	w: World,
	changes: CastVersionChanges,
	at: NonNullable<Parameters<typeof writeCastVersion>[1]["at"]>
) =>
	tx((t) =>
		writeCastVersion(t, {
			member: w.member.id,
			changes,
			writtenBy: "user:1",
			note: "by hand",
			at
		})
	).then((r) => r.version)

const main = (year: number) => ({
	branchId: null,
	date: { year },
	personalPosition: null
})

const rowOf = async (id: number) =>
	(
		await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.id, id))
	)[0]

/** A session of the book and a session-written cast version. */
async function sessionWrite(w: World, changes: CastVersionChanges) {
	const [session] = await testDb
		.insert(schema.sessions)
		.values({
			userId: w.user.id,
			isGroup: false,
			name: `Run ${++n}`,
			genreId: GENRE,
			lorebookId: w.book.id,
			storyClockYear: 5,
			storyClockMonth: 1,
			storyClockDay: 1
		})
		.returning()
	const [msg] = await testDb
		.insert(schema.messages)
		.values({
			sessionId: session!.id,
			role: "assistant",
			content: "…"
		} as any)
		.returning({ id: schema.messages.id })
	const out = await tx((t) =>
		writeCastVersion(t, {
			member: w.member.id,
			changes,
			writtenBy: `run:${session!.id}`,
			session: { id: session!.id }
		})
	)
	return { session: session!, messageId: msg!.id, version: out.version }
}

/** A branch session that reads `version` through its session cut. */
async function branchReading(
	w: World,
	parent: number,
	version: { writeOrder: number },
	msg: number
) {
	const [branch] = await testDb
		.insert(schema.sessions)
		.values({
			userId: w.user.id,
			isGroup: false,
			name: `Branch ${++n}`,
			genreId: GENRE,
			lorebookId: w.book.id,
			branchAncestry: [{ sessionId: parent, mark: version.writeOrder }],
			storyClockYear: 5,
			storyClockMonth: 1,
			storyClockDay: 1
		})
		.returning()
	await testDb.insert(schema.sessionMessages).values({
		sessionId: branch!.id,
		role: "assistant",
		content: "copied",
		originSessionId: parent,
		originMessageId: msg
	} as any)
	return branch!
}

/** A session write a branch session still reads. */
async function readWrite(w: World, changes: CastVersionChanges) {
	const s = await sessionWrite(w, changes)
	await branchReading(w, s.session.id, s.version, s.version.sourceMessageId!)
	return s
}

describe("the version writer carries the Memory", () => {
	test("a run's story write", async () => {
		const w = await world()
		const s = await sessionWrite(w, { summary: "A run wrote this." })
		expect(s.version.id).not.toBe(w.base.id)
		expect(memoryOf(s.version)).toEqual(w.memory)
	})

	test("a person's change at a new date", async () => {
		const w = await world()
		const v = await author(w, { personality: "Wry." }, main(5))
		expect(v.id).not.toBe(w.base.id)
		expect(memoryOf(v)).toEqual(w.memory)
	})

	test("the retire-and-copy of an edit to a session-written version a line still reads", async () => {
		const w = await world()
		const s = await readWrite(w, { summary: "Before." })
		const out = await tx((t) =>
			updateCastVersion(t, s.version.id, { changes: { summary: "After." } })
		)
		expect(out.id).not.toBe(s.version.id)
		expect((await rowOf(s.version.id))!.retiredOrder).not.toBeNull()
		expect(memoryOf(out)).toEqual(w.memory)
	})

	test("a Memory-only edit of a session-written version a line still reads: the copy has the edit over the row's Memory", async () => {
		const w = await world()
		const s = await readWrite(w, { summary: "Before." })
		const out = await tx((t) =>
			updateCastVersion(t, s.version.id, {
				memory: { nothingBefore: { year: 1, month: 4 } }
			})
		)
		expect(out.id).not.toBe(s.version.id)
		expect((await rowOf(s.version.id))!.retiredOrder).not.toBeNull()
		expect(memoryOf(out)).toEqual({
			...w.memory,
			nothingBeforeYear: 1,
			nothingBeforeMonth: 4,
			nothingBeforeDay: null
		})
		expect(out.summary).toBe("Before.")
	})

	test("a Memory-only edit in place sets and clears the values; a null clears one value and a key left out stays", async () => {
		const w = await world()
		const v = await author(w, { personality: "Wry." }, main(5))
		const cleared = await tx((t) =>
			updateCastVersion(t, v.id, { memory: { remembersAsOf: null } })
		)
		expect(cleared.id).toBe(v.id)
		expect(memoryOf(cleared)).toEqual({
			remembersAsOfBranchId: null,
			remembersAsOfYear: null,
			remembersAsOfMonth: null,
			remembersAsOfDay: null,
			nothingBeforeYear: 2,
			nothingBeforeMonth: null,
			nothingBeforeDay: null
		})
		const set = await tx((t) =>
			updateCastVersion(t, v.id, {
				memory: {
					remembersAsOf: { branchId: null, date: { year: 9, month: 1 } }
				}
			})
		)
		expect(memoryOf(set)).toMatchObject({
			remembersAsOfBranchId: null,
			remembersAsOfYear: 9,
			remembersAsOfMonth: 1,
			remembersAsOfDay: null,
			nothingBeforeYear: 2
		})
		expect(set.personality).toBe("Wry.")
	})

	test("Update the member to a card version", async () => {
		const w = await world()
		const s = await readWrite(w, { summary: "Before." })
		const v2 = await tx((t) =>
			newCardVersion(t, w.card.id, {
				...profileOf(w.base as any),
				description: "v2"
			})
		)
		await tx((t) => updateMemberToCardVersion(t, w.member.id, v2.id))
		expect((await rowOf(s.version.id))!.retiredOrder).not.toBeNull()
		const copies = (
			await testDb
				.select()
				.from(schema.characterVersions)
				.where(
					and(
						eq(schema.characterVersions.castMemberId, w.member.id),
						eq(
							schema.characterVersions.sourceSessionId,
							s.session.id
						),
						isNull(schema.characterVersions.retiredOrder)
					)
				)
		).filter((r) => r.id !== s.version.id)
		expect(copies).toHaveLength(1)
		expect(copies[0]!.parentVersionId).toBe(v2.id)
		expect(memoryOf(copies[0]!)).toEqual(w.memory)
	})

	test("a card swap re-parents with the Memory kept", async () => {
		const w = await world()
		const s = await readWrite(w, { summary: "Before." })
		const { card: other } = await insertCard(db(), {
			userId: w.user.id,
			name: "Other",
			description: "Other description.",
			personality: "Other personality."
		})
		await tx((t) =>
			reparentCastVersions(t, w.member.id, {
				cardId: other.id,
				from: { branchId: null, date: { year: 5 } }
			})
		)
		expect((await rowOf(s.version.id))!.retiredOrder).not.toBeNull()
		const copies = (
			await testDb
				.select()
				.from(schema.characterVersions)
				.where(
					eq(schema.characterVersions.castMemberId, w.member.id)
				)
		).filter((r) => r.sourceSessionId === s.session.id && r.id !== s.version.id)
		expect(copies).toHaveLength(1)
		expect(memoryOf(copies[0]!)).toEqual(w.memory)
		// The re-parented base keeps its own.
		expect(memoryOf((await rowOf(w.base.id))!)).toEqual(w.memory)
	})
})

describe("a person's Memory edit", () => {
	test("is refused in words, and an unchanged Memory is NO_EDIT", async () => {
		const w = await world()
		const v = await author(w, { personality: "Wry." }, main(5))
		await expect(
			tx((t) =>
				updateCastVersion(t, v.id, {
					memory: { nothingBefore: { year: 9 } }
				})
			)
		).rejects.toThrow("Nothing before can't be later than Remembers as of.")
		await expect(
			tx((t) =>
				updateCastVersion(t, v.id, {
					memory: {
						remembersAsOf: {
							branchId: null,
							date: {} as { year: number }
						}
					}
				})
			)
		).rejects.toThrow("Remembers as of needs a date: a year at least.")
		const same: Partial<CastMemory> = {
			nothingBefore: { year: 2, month: null, day: null }
		}
		await expect(
			tx((t) => updateCastVersion(t, v.id, { memory: same }))
		).rejects.toThrow("There is nothing to change in that cast version.")
		expect(memoryOf((await rowOf(v.id))!)).toEqual(w.memory)
	})

	test("a run never writes Memory: a changes naming a Memory key is refused", async () => {
		const w = await world()
		for (const key of MEMORY_COLUMN_KEYS)
			await expect(
				tx((t) =>
					writeCastVersion(t, {
						member: w.member.id,
						changes: { [key]: 3 } as unknown as CastVersionChanges,
						writtenBy: "run:1",
						session: { id: 1 }
					})
				)
			).rejects.toThrow(`"${key}" is not a character profile field`)
	})
})

describe("the copiers carry the Memory", () => {
	test("duplicate remaps the Memory line, and a null line stays null", async () => {
		const w = await world()
		const dated = await author(w, { personality: "Wry." }, main(5))
		await testDb
			.update(schema.characterVersions)
			.set({
				remembersAsOfBranchId: null,
				remembersAsOfYear: 4,
				remembersAsOfMonth: null,
				remembersAsOfDay: null
			})
			.where(eq(schema.characterVersions.id, dated.id))
		const { duplicateLorebookRows } = await import(
			"$lib/server/utils/lorebookDuplicate"
		)
		const copy = await tx((t) =>
			duplicateLorebookRows(t, w.book.id, w.user.id, "Copy")
		)
		const [copiedLine] = await testDb
			.select()
			.from(schema.lorebookBranches)
			.where(eq(schema.lorebookBranches.lorebookId, copy.id))
		const copied = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.lorebookId, copy.id))
		expect(copied).toHaveLength(2)
		const base = copied.find((r) => r.year == null)!
		const later = copied.find((r) => r.year != null)!
		expect(copiedLine!.id).not.toBe(w.fork.id)
		expect(memoryOf(base)).toEqual({
			...w.memory,
			remembersAsOfBranchId: copiedLine!.id
		})
		expect(memoryOf(later)).toMatchObject({
			remembersAsOfBranchId: null,
			remembersAsOfYear: 4
		})
	})

	test("the timeless copy clears every Memory column", async () => {
		const w = await world()
		await author(w, { personality: "Wry." }, main(5))
		const { makeTimelessCopy } = await import(
			"$lib/server/lorebooks/timelessCopy"
		)
		const copy = await tx((t) =>
			makeTimelessCopy(t, {
				sourceId: w.book.id,
				branchId: null,
				userId: w.user.id,
				name: "Timeless"
			})
		)
		const copied = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.lorebookId, copy.id))
		expect(copied.length).toBeGreaterThan(0)
		for (const row of copied)
			for (const key of MEMORY_COLUMN_KEYS) expect(row[key]).toBeNull()
		// The source keeps its Memory.
		expect(memoryOf((await rowOf(w.base.id))!)).toEqual(w.memory)
	})

	test("the fold into the notes remaps a carried overlay version's Memory line onto the copy's line", async () => {
		const w = await world()
		const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
		const [session] = await testDb
			.insert(schema.sessions)
			.values({
				userId: w.user.id,
				isGroup: false,
				name: `Fold ${++n}`,
				genreId: GENRE,
				lorebookId: w.book.id
			} as any)
			.returning()
		const notes = await ownBookFor(testDb as any, session!.id)
		const { member: overlay } = await insertCastMember(db(), {
			lorebookId: notes.id,
			binding: `{{char:${w.suffix}}}`,
			name: "Ada",
			overlayOf: w.member.id,
			characterId: w.card.id
		} as any)
		const { insertCharacterVersions } = await import("./versions")
		await insertCharacterVersions(db(), [
			{
				castMemberId: overlay.id,
				lorebookId: notes.id,
				name: "Ada",
				description: "Changed by the session",
				year: 4,
				nodeState: "active",
				nodeVisibility: "normal",
				writtenBy: `run:${session!.id}`,
				sourceSessionId: session!.id,
				remembersAsOfBranchId: w.fork.id,
				remembersAsOfYear: 3,
				nothingBeforeYear: 1
			} as any
		])
		const { foldInParent } = await import(
			"$lib/server/lorebooks/foldInParent"
		)
		await foldInParent(db(), {
			sessionId: session!.id,
			userId: w.user.id
		})
		const [night] = await testDb
			.select()
			.from(schema.lorebookBranches)
			.where(eq(schema.lorebookBranches.lorebookId, notes.id))
		expect(night!.name).toBe(w.fork.name)
		const [carried] = (
			await testDb
				.select()
				.from(schema.characterVersions)
				.where(eq(schema.characterVersions.lorebookId, notes.id))
		).filter((r) => r.description === "Changed by the session")
		expect(carried).toBeTruthy()
		expect(carried!.remembersAsOfBranchId).toBe(night!.id)
		expect(carried!.remembersAsOfYear).toBe(3)
		expect(carried!.nothingBeforeYear).toBe(1)
	})
})

describe("merge and its undo", () => {
	const fakeSocket = (userId: number) => ({ user: { id: userId } }) as any

	test("the survivor keeps its Memory; undo restores the absorbed member's, and a deleted line's Memory moves to main", async () => {
		const w = await world()
		// The survivor is the carded member `w.member`; the absorbed one has no card.
		const { member: ghost, base: ghostBase } = await insertCastMember(
			db(),
			{
				lorebookId: w.book.id,
				binding: `{{char:g${w.suffix}}}`,
				name: `Ghost ${w.suffix}`,
				description: "Unbound."
			} as any
		)
		const [keep] = await testDb
			.insert(schema.lorebookBranches)
			.values({ lorebookId: w.book.id, name: "Keep", forkYear: 1 })
			.returning()
		const [doomed] = await testDb
			.insert(schema.lorebookBranches)
			.values({ lorebookId: w.book.id, name: "Doomed", forkYear: 1 })
			.returning()
		await testDb
			.update(schema.characterVersions)
			.set({
				remembersAsOfBranchId: keep!.id,
				remembersAsOfYear: 6,
				nothingBeforeYear: 2
			})
			.where(eq(schema.characterVersions.id, ghostBase!.id))
		const later = (
			await tx((t) =>
				writeCastVersion(t, {
					member: ghost.id,
					changes: { personality: "Eerie." },
					writtenBy: "user:1",
					at: main(3)
				})
			)
		).version
		await testDb
			.update(schema.characterVersions)
			.set({
				remembersAsOfBranchId: doomed!.id,
				remembersAsOfYear: 4,
				remembersAsOfMonth: 5,
				nothingBeforeYear: null
			})
			.where(eq(schema.characterVersions.id, later.id))

		const { narrativeGraphMergeNodeHandler, narrativeGraphUndoMergeHandler } =
			await import("$lib/server/sockets/narrativeGraph")
		await narrativeGraphMergeNodeHandler.handler(
			fakeSocket(w.user.id),
			{ nodeId: ghost.id, parentNodeId: w.member.id },
			() => {}
		)
		expect(memoryOf((await rowOf(w.base.id))!)).toEqual(w.memory)
		const log = await testDb.query.bindingMergeLogs.findFirst({
			where: eq(schema.bindingMergeLogs.lorebookId, w.book.id)
		})
		expect(log).toBeTruthy()

		await testDb
			.delete(schema.lorebookBranches)
			.where(eq(schema.lorebookBranches.id, doomed!.id))
		await narrativeGraphUndoMergeHandler.handler(
			fakeSocket(w.user.id),
			{ mergeLogId: log!.id },
			() => {}
		)

		const [back] = await testDb
			.select()
			.from(schema.lorebookBindings)
			.where(
				and(
					eq(schema.lorebookBindings.lorebookId, w.book.id),
					eq(schema.lorebookBindings.name, `Ghost ${w.suffix}`)
				)
			)
		expect(back).toBeTruthy()
		const rows = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.castMemberId, back!.id))
		const restoredBase = rows.find((r) => r.year == null)!
		const restoredLater = rows.find((r) => r.year === 3)!
		expect(memoryOf(restoredBase)).toEqual({
			remembersAsOfBranchId: keep!.id,
			remembersAsOfYear: 6,
			remembersAsOfMonth: null,
			remembersAsOfDay: null,
			nothingBeforeYear: 2,
			nothingBeforeMonth: null,
			nothingBeforeDay: null
		})
		expect(memoryOf(restoredLater)).toEqual({
			remembersAsOfBranchId: null,
			remembersAsOfYear: 4,
			remembersAsOfMonth: 5,
			remembersAsOfDay: null,
			nothingBeforeYear: null,
			nothingBeforeMonth: null,
			nothingBeforeDay: null
		})
		expect(memoryOf((await rowOf(w.base.id))!)).toEqual(w.memory)
	})
})
