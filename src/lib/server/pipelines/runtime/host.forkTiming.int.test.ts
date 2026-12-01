/**
 * 🚧 When a session's line forks for a pipeline's lore write.
 *
 * A session whose scenes do **not** end by themselves writes straight to the
 * lorebook, and forks inside the write's transaction, after its checks
 * (`forkedLoreLine`): a write the transaction refuses forks nothing and leaves
 * `line_on_first_write` set; the first write that lands forks the line, and its
 * rows stand on the new line. (First describe; the predicate answers false.)
 *
 * A session whose scenes end by themselves writes the same way under Full on
 * its owner's own lorebook: the lorebook takes the write and the line forks
 * inside the transaction. (Second describe; the predicate is switched on per
 * session, the real one is tested in `host.scenesEndRoute.int.test.ts`.)
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { HISTORY_TYPE_ID } from "$lib/shared/entries/types"
import {
	entryInsert,
	WORLD_LORE_TYPE_ID
} from "$lib/server/utils/lorebookEntries"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const scenesEnd = vi.hoisted(() => new Set<number>())
vi.mock("$lib/server/lorebooks/ownBook", async (importOriginal) => ({
	...(await importOriginal<typeof import("$lib/server/lorebooks/ownBook")>()),
	scenesEndByThemselves: async (_db: unknown, sessionId: number) =>
		scenesEnd.has(sessionId)
}))

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	return { db: await createTestDb() }
})

let db: TestDb
let dataDir: string
let n = 0

const SAVE = { key: "save", definitionId: "core:outlet/create-lore-entry" }
const LINK = { key: "link", definitionId: "core:outlet/link-lore-entries" }

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-host-fork-timing-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

/**
 * A book with a Fork and a session riding it (it forks its own line on its
 * first write). The session's day is Year 6 (the line's fork date) unless
 * `dated: false`: a dated book with nothing dated refuses the first write.
 */
async function world(opts: { dated?: boolean } = {}) {
	const suffix = `${++n}`
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const user = await createTestUser(db, `host-fork-timing-${suffix}`)
	const [book] = await db
		.insert(schema.lorebooks)
		.values({ name: `Ashfall ${suffix}`, userId: user.id })
		.returning()
	const [fork] = await db
		.insert(schema.lorebookBranches)
		.values({ lorebookId: book!.id, name: `Fork ${suffix}`, forkYear: 4 })
		.returning()
	const [session] = await db
		.insert(schema.sessions)
		.values({
			userId: user.id,
			isGroup: false,
			lorebookId: book!.id,
			lorebookBranchId: fork!.id,
			lineOnFirstWrite: true,
			...(opts.dated === false ? {} : { storyClockYear: 6 })
		})
		.returning()
	const [aerie] = await db
		.insert(schema.lorebookEntries)
		.values(
			entryInsert({
				typeId: WORLD_LORE_TYPE_ID,
				lorebookId: book!.id,
				name: "Aerie",
				content: "A nest.",
				position: 1
			} as any)
		)
		.returning({ id: schema.lorebookEntries.id })
	return { book: book!, fork: fork!, session: session!, aerie: aerie! }
}

const host = async (sessionId: number) => {
	const { createHost } = await import("$lib/server/pipelines/runtime/host")
	return createHost(db as any, { sessionId })
}
const sessionOf = async (id: number) =>
	(
		await db
			.select()
			.from(schema.sessions)
			.where(eq(schema.sessions.id, id))
	)[0]!
const linesOf = (bookId: number) =>
	db
		.select()
		.from(schema.lorebookBranches)
		.where(eq(schema.lorebookBranches.lorebookId, bookId))

describe("a session whose scenes do not end by themselves: a pipeline's lore write forks the line inside its transaction", () => {
	it("(scenes do not end by themselves) a refused entry write (a link to nothing) forks nothing", async () => {
		const w = await world()
		const h = await host(w.session.id)
		await expect(
			h.commit!(
				{
					name: "Watchtower",
					content: "A tower.",
					links: ["Nowhere At All"]
				},
				SAVE as any
			)
		).rejects.toThrow()
		const after = await sessionOf(w.session.id)
		expect(after.lineOnFirstWrite).toBe(true)
		expect(after.lorebookBranchId).toBe(w.fork.id)
		expect(await linesOf(w.book.id)).toHaveLength(1)
		const made = await db
			.select({ id: schema.lorebookEntries.id })
			.from(schema.lorebookEntries)
			.where(eq(schema.lorebookEntries.title, "Watchtower"))
		expect(made).toHaveLength(0)
	})

	it("(scenes do not end by themselves) a refused link (an end that is not there) forks nothing", async () => {
		const w = await world()
		const h = await host(w.session.id)
		await expect(
			h.commit!({ from: "Aerie", to: "Nowhere At All" }, LINK as any)
		).rejects.toThrow()
		const after = await sessionOf(w.session.id)
		expect(after.lineOnFirstWrite).toBe(true)
		expect(after.lorebookBranchId).toBe(w.fork.id)
		expect(await linesOf(w.book.id)).toHaveLength(1)
	})

	it("(scenes do not end by themselves) the first accepted entry write forks the line, and the entry and its link stand on the new line", async () => {
		const w = await world()
		const h = await host(w.session.id)
		const res = (await h.commit!(
			{ name: "Watchtower", content: "A tower.", links: ["Aerie"] },
			SAVE as any
		)) as { id: number; linkIds: number[] }
		const after = await sessionOf(w.session.id)
		expect(after.lineOnFirstWrite).toBe(false)
		expect(after.lorebookBranchId).not.toBe(w.fork.id)
		expect(await linesOf(w.book.id)).toHaveLength(2)
		const [row] = await db
			.select()
			.from(schema.lorebookEntries)
			.where(eq(schema.lorebookEntries.id, res.id))
		expect(row!.branchId).toBe(after.lorebookBranchId)
		const [link] = await db
			.select()
			.from(schema.narrativeRelationships)
			.where(eq(schema.narrativeRelationships.id, res.linkIds[0]!))
		expect(link!.branchId).toBe(after.lorebookBranchId)
	})

	it("(scenes do not end by themselves) the first accepted link write forks the line, and the link stands on the new line", async () => {
		const w = await world()
		const [hall] = await db
			.insert(schema.lorebookEntries)
			.values(
				entryInsert({
					typeId: WORLD_LORE_TYPE_ID,
					lorebookId: w.book.id,
					name: "Hall",
					content: "A hall.",
					position: 2
				} as any)
			)
			.returning({ id: schema.lorebookEntries.id })
		const h = await host(w.session.id)
		const res = (await h.commit!(
			{ from: "Aerie", to: hall!.id },
			LINK as any
		)) as {
			id: number
		}
		const after = await sessionOf(w.session.id)
		expect(after.lineOnFirstWrite).toBe(false)
		expect(after.lorebookBranchId).not.toBe(w.fork.id)
		const [link] = await db
			.select()
			.from(schema.narrativeRelationships)
			.where(eq(schema.narrativeRelationships.id, res.id))
		expect(link!.branchId).toBe(after.lorebookBranchId)
	})
})

describe("the line's fork date: the notes' history day and the fork agree, and a book with nothing dated is refused before any work", () => {
	const HISTORY_SAVE = {
		key: "save",
		definitionId: "core:outlet/create-lore-entry"
	}
	const historyParams = (year: number) => ({
		content: `Year ${year}.`,
		params: { entryType: HISTORY_TYPE_ID },
		fields: { year }
	})

	/** A scenes-end-by-themselves session at Full on its owner's book, the fork pending, with the given rung of the fork date set. */
	async function pending(
		rung: "session clock" | "line clock" | "latest row" | "nothing"
	) {
		const w = await world({ dated: false })
		scenesEnd.add(w.session.id)
		await db
			.insert(schema.userSettings)
			.values({ userId: w.book.userId, loreWriteMode: "full" })
		const { insertLegacy } = await import("$lib/server/messages/store")
		await insertLegacy(
			db as any,
			{ sessionId: w.session.id, role: "user", content: "We go." } as any
		)
		// The session's notes exist before the write, as a played session's do.
		const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
		await ownBookFor(db as any, w.session.id)
		if (rung === "session clock")
			await db
				.update(schema.sessions)
				.set({ storyClockYear: 6 })
				.where(eq(schema.sessions.id, w.session.id))
		if (rung === "line clock")
			await db
				.update(schema.lorebookBranches)
				.set({ storyClockYear: 6 })
				.where(eq(schema.lorebookBranches.id, w.fork.id))
		if (rung === "latest row")
			await db.insert(schema.lorebookEntries).values({
				lorebookId: w.book.id,
				typeId: WORLD_LORE_TYPE_ID,
				typeVersion: 1,
				position: 90,
				title: null,
				content: "Dated.",
				fields: { year: 6 },
				branchId: w.fork.id
			} as any)
		const { createHost } = await import("$lib/server/pipelines/runtime/host")
		const hostFor = async () =>
			createHost(
				db as any,
				{ sessionId: w.session.id, userId: w.book.userId, runId: "r" } as any
			)
		return { ...w, hostFor }
	}

	for (const rung of ["session clock", "line clock", "latest row"] as const) {
		it(`(${rung}) a history day on the fork date is the notes' and forks nothing; a day after it forks the line at that date`, async () => {
			const early = await pending(rung)
			const inNotes: any = await (
				await early.hostFor()
			).commit!(historyParams(6), HISTORY_SAVE as any)
			expect(inNotes.route).toBe("own-book")
			expect((await sessionOf(early.session.id)).lineOnFirstWrite).toBe(true)
			expect(await linesOf(early.book.id)).toHaveLength(1)

			const late = await pending(rung)
			const inBook: any = await (
				await late.hostFor()
			).commit!(historyParams(7), HISTORY_SAVE as any)
			expect(inBook.route).toBe("book")
			const after = await sessionOf(late.session.id)
			expect(after.lineOnFirstWrite).toBe(false)
			const forked = (await linesOf(late.book.id)).find(
				(l) => l.id === after.lorebookBranchId
			)
			expect(forked?.forkYear).toBe(6)
		})
	}

	it("a lore write on the book route, with nothing dated, is refused in words before anything is written: no row, no fork, the flag still set", async () => {
		const w = await pending("nothing")
		const { sessionLineRefusal } = await import(
			"$lib/server/lorebooks/sessionLine"
		)
		const sentence = await sessionLineRefusal(
			db as any,
			w.session.id,
			w.book.userId
		)
		expect(sentence).toBeTruthy()
		const { peopleSentenceOf, HostScopeError } = await import(
			"$lib/server/pipelines/runtime/host.types"
		)
		const caught = await (await w.hostFor())
			.commit!({ name: "Watchtower", content: "A tower." }, SAVE as any)
			.then(
				() => null,
				(e: unknown) => e
			)
		expect(caught).toBeInstanceOf(HostScopeError)
		expect(peopleSentenceOf(caught)).toBe(sentence)
		expect((caught as Error).message).toContain(sentence!)
		await stays(w)
		expect(
			(
				await db
					.select({ title: schema.lorebookEntries.title })
					.from(schema.lorebookEntries)
					.where(eq(schema.lorebookEntries.lorebookId, w.book.id))
			).map((r) => r.title)
		).toEqual(["Aerie"])
	})

	it("a history write, with nothing dated, is refused too and is not written to the notes", async () => {
		const w = await pending("nothing")
		const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
		const own = await ownBookFor(db as any, w.session.id)
		const { peopleSentenceOf } = await import(
			"$lib/server/pipelines/runtime/host.types"
		)
		const caught = await (await w.hostFor())
			.commit!(historyParams(3), HISTORY_SAVE as any)
			.then(
				() => null,
				(e: unknown) => e
			)
		expect(caught).toBeInstanceOf(Error)
		expect(peopleSentenceOf(caught)).toBeTruthy()
		await stays(w)
		expect(
			await db
				.select({ id: schema.lorebookEntries.id })
				.from(schema.lorebookEntries)
				.where(eq(schema.lorebookEntries.lorebookId, own.id))
		).toHaveLength(0)
	})

	it("a book that keeps no timeline is unchanged: the write forks the line at no date", async () => {
		const w = await pending("nothing")
		await db
			.update(schema.lorebooks)
			.set({ timelineEnabled: false })
			.where(eq(schema.lorebooks.id, w.book.id))
		const res: any = await (
			await w.hostFor()
		).commit!({ name: "Watchtower", content: "A tower." }, SAVE as any)
		expect(res.route).toBe("book")
		const after = await sessionOf(w.session.id)
		expect(after.lineOnFirstWrite).toBe(false)
		const forked = (await linesOf(w.book.id)).find(
			(l) => l.id === after.lorebookBranchId
		)
		expect(forked?.forkYear).toBeNull()
	})

	const stays = async (w: { session: { id: number }; fork: { id: number }; book: { id: number } }) => {
		const after = await sessionOf(w.session.id)
		expect(after.lineOnFirstWrite).toBe(true)
		expect(after.lorebookBranchId).toBe(w.fork.id)
		expect(await linesOf(w.book.id)).toHaveLength(1)
	}
})

describe("a session whose scenes end by themselves, under Full: the lorebook takes the write and the line forks inside its transaction", () => {
	/** `world()` with the predicate on, a message to anchor to, and the lorebook's owner at Full. */
	async function meeting(opts: { dated?: boolean } = {}) {
		const w = await world(opts)
		scenesEnd.add(w.session.id)
		await db
			.insert(schema.userSettings)
			.values({ userId: w.book.userId, loreWriteMode: "full" })
		const { insertLegacy } = await import("$lib/server/messages/store")
		await insertLegacy(
			db as any,
			{ sessionId: w.session.id, role: "user", content: "We go." } as any
		)
		const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
		const own = await ownBookFor(db as any, w.session.id)
		const hostFor = async () => {
			const { createHost } = await import(
				"$lib/server/pipelines/runtime/host"
			)
			return createHost(
				db as any,
				{
					sessionId: w.session.id,
					userId: w.book.userId,
					runId: "r"
				} as any
			)
		}
		return { ...w, own, hostFor }
	}
	const stays = async (w: Awaited<ReturnType<typeof meeting>>) => {
		const after = await sessionOf(w.session.id)
		expect(after.lineOnFirstWrite).toBe(true)
		expect(after.lorebookBranchId).toBe(w.fork.id)
		expect(await linesOf(w.book.id)).toHaveLength(1)
	}

	it("a refused entry write (a link to nothing) forks nothing", async () => {
		const w = await meeting()
		await expect(
			(await w.hostFor()).commit!(
				{ name: "Watchtower", content: "A tower.", links: ["Nowhere At All"] },
				SAVE as any
			)
		).rejects.toThrow()
		await stays(w)
	})

	it("the first accepted entry write forks the line, and the entry and its link stand on the new line in the lorebook", async () => {
		const w = await meeting()
		const res = (await (
			await w.hostFor()
		).commit!(
			{ name: "Watchtower", content: "A tower.", links: ["Aerie"] },
			SAVE as any
		)) as { id: number; linkIds: number[]; route: string }
		expect(res.route).toBe("book")
		const after = await sessionOf(w.session.id)
		expect(after.lineOnFirstWrite).toBe(false)
		expect(after.lorebookBranchId).not.toBe(w.fork.id)
		expect(await linesOf(w.book.id)).toHaveLength(2)
		const [row] = await db
			.select()
			.from(schema.lorebookEntries)
			.where(eq(schema.lorebookEntries.id, res.id))
		expect(row).toMatchObject({
			lorebookId: w.book.id,
			branchId: after.lorebookBranchId
		})
		const [link] = await db
			.select()
			.from(schema.narrativeRelationships)
			.where(eq(schema.narrativeRelationships.id, res.linkIds[0]!))
		expect(link).toMatchObject({
			lorebookId: w.book.id,
			branchId: after.lorebookBranchId
		})
		expect(
			await db
				.select()
				.from(schema.lorebookEntries)
				.where(eq(schema.lorebookEntries.lorebookId, w.own.id))
		).toHaveLength(0)
	})

	it("the first accepted link write forks the line, and the link stands on the new line in the lorebook", async () => {
		const w = await meeting()
		const [hall] = await db
			.insert(schema.lorebookEntries)
			.values(
				entryInsert({
					typeId: WORLD_LORE_TYPE_ID,
					lorebookId: w.book.id,
					name: "Hall",
					content: "A hall.",
					position: 2
				} as any)
			)
			.returning({ id: schema.lorebookEntries.id })
		const res = (await (
			await w.hostFor()
		).commit!({ from: "Aerie", to: hall!.id }, LINK as any)) as {
			id: number
		}
		const after = await sessionOf(w.session.id)
		expect(after.lineOnFirstWrite).toBe(false)
		expect(after.lorebookBranchId).not.toBe(w.fork.id)
		const [link] = await db
			.select()
			.from(schema.narrativeRelationships)
			.where(eq(schema.narrativeRelationships.id, res.id))
		expect(link).toMatchObject({
			lorebookId: w.book.id,
			branchId: after.lorebookBranchId
		})
	})
})
