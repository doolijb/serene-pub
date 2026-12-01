/**
 * 🚧 `copyNamedRows`: before a plugin update deletes the entries and cast members its file no longer ships, each
 * session that names one of them gets exactly those rows copied into its notes, and everything the session and its
 * notes hold points at the copies. Each case copies, then runs the update's own delete, and proves the session reads
 * what it read before (ids through the copy's maps), that nothing of the session's or the notes' went with the
 * cascade, and that no pointer to a doomed row is left.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, inArray } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import {
	insertCastMember,
	insertCharacterVersions
} from "$lib/server/characters/versions"
import { insertSessionMessageRow } from "$lib/server/pipelines/testing/fixtures"
import { LOCATION_TYPE_ID } from "$lib/shared/entries/types"
import {
	deleteOwnerStats,
	deletePlaceStats
} from "$lib/server/state/lorebookState"
import {
	sweepLoreEntryRankings,
	withEverythingFiledUnder
} from "$lib/server/utils/lorebookEntries"
import { foldRelationshipsUndatedBy } from "$lib/server/utils/relationshipGuards"
import type { NamedRows } from "./copyNamedRows"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	return { db: await createTestDb() }
})

let testDb: TestDb
let dataDir: string
let n = 0

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-copynamed-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await testDb
		.insert(schema.systemSettings)
		.values({ id: 1 })
		.onConflictDoNothing()
}, 60_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

const db = () => testDb as unknown as Db
const PACK = "test:slot/copy-named-pack@1"
const PLACE = "test:slot/copy-named-place@1"

async function place(
	lorebookId: number,
	title: string,
	extra: Record<string, unknown> = {}
) {
	const [row] = await testDb
		.insert(schema.lorebookEntries)
		.values({
			lorebookId,
			typeId: LOCATION_TYPE_ID,
			typeVersion: 1,
			position: ++n,
			title,
			...extra
		} as any)
		.returning()
	return row!
}

/**
 * A provided lorebook P with two members (Kit stays, Dora is doomed) and two places (the keep stays, the gate is
 * doomed), a session S reading P with its notes N, a seat for Kit and one line by Kit.
 */
async function world(opts: { onNight?: boolean } = {}) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const { ownBookFor } = await import("./ownBook")
	const user = await createTestUser(testDb, `cn-${++n}`)
	const [book] = await testDb
		.insert(schema.lorebooks)
		.values({ userId: user.id, name: `Provided ${n}` })
		.returning()
	const kit = await insertCastMember(db(), {
		lorebookId: book!.id,
		binding: "{{char:1}}",
		name: "Kit",
		summary: "Kit keeps watch."
	} as any)
	const dora = await insertCastMember(db(), {
		lorebookId: book!.id,
		binding: "{{char:2}}",
		name: "Dora",
		summary: "Dora tends the gate."
	} as any)
	await testDb
		.update(schema.lorebooks)
		.set({ nextBindingNumber: 3 })
		.where(eq(schema.lorebooks.id, book!.id))
	const [night] = await testDb
		.insert(schema.lorebookBranches)
		.values({ lorebookId: book!.id, name: "Night", forkYear: 2 })
		.returning()
	const gate = await place(book!.id, "Old gate", {
		content: "The gate creaks."
	})
	const keep = await place(book!.id, "The keep", {
		content: "The keep stands."
	})
	const session = await sessionOn(book!.id, user.id, {
		...(opts.onNight
			? { lorebookBranchId: night!.id, storyClockYear: 6 }
			: {})
	})
	const notes = await ownBookFor(testDb as any, session.id)
	await testDb.insert(schema.sessionCharacters).values({
		sessionId: session.id,
		castMemberId: kit.member.id,
		isActive: true
	} as any)
	const line = await insertSessionMessageRow(testDb, session.id, {
		role: "assistant",
		content: "Hello.",
		castMemberId: kit.member.id
	} as any)
	return {
		user,
		book: book!,
		kit: kit.member,
		dora: dora.member,
		night: night!,
		gate,
		keep,
		session,
		notes,
		line: line!
	}
}
type World = Awaited<ReturnType<typeof world>>

async function sessionOn(
	bookId: number,
	userId: number,
	extra: Record<string, unknown> = {}
) {
	const [row] = await testDb
		.insert(schema.sessions)
		.values({
			userId,
			isGroup: false,
			name: `Run ${++n}`,
			lorebookId: bookId,
			...extra
		} as any)
		.returning()
	return row!
}

/** The update's own delete of the rows the file no longer ships, on the update's transaction. */
async function deleteDoomed(tx: Db, rows: NamedRows) {
	const entryIds = [...rows.entries]
	if (entryIds.length) {
		const gone = await withEverythingFiledUnder(tx, entryIds)
		await deletePlaceStats(tx, gone)
		await sweepLoreEntryRankings(tx, gone)
		const where = inArray(schema.lorebookEntries.id, entryIds)
		await foldRelationshipsUndatedBy(tx, where)
		await tx.delete(schema.lorebookEntries).where(where)
	}
	const bindingIds = [...rows.bindings]
	if (bindingIds.length) {
		await deleteOwnerStats(tx, ["cast_member"], bindingIds)
		await tx
			.delete(schema.lorebookBindings)
			.where(inArray(schema.lorebookBindings.id, bindingIds))
	}
}

const doomedOf = (entries: number[], bindings: number[] = []): NamedRows => ({
	entries: new Set(entries),
	bindings: new Set(bindings)
})

/** Copy for one session, check the names, then run the delete; one transaction, `tx` only. */
async function copyThenDelete(
	w: World,
	rows: NamedRows,
	sessionId = w.session.id
) {
	const { copyNamedRows, namesOf } = await import("./copyNamedRows")
	return await db().transaction(async (raw) => {
		const tx = raw as unknown as Db
		const namedBefore = await namesOf(tx, w.book.id, rows, sessionId)
		const result = await copyNamedRows(tx, {
			sessionId,
			lorebookId: w.book.id,
			rows
		})
		const namedAfter = await namesOf(tx, w.book.id, rows, sessionId)
		await deleteDoomed(tx, rows)
		return { result, namedBefore, namedAfter }
	})
}

/** Ids that carry no meaning to a reader are left out of a Memory. */
function withoutIds(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(withoutIds)
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value as Record<string, unknown>)
				.filter(([k]) => !/id$/i.test(k))
				.map(([k, v]) => [k, withoutIds(v)])
		)
	return value
}

/** What the session reads: its entries (name and text as read), its seats' members, and any members asked for. */
async function reads(sessionId: number, memberIds: readonly number[] = []) {
	const [
		{ sessionEntriesAsRead, lorebooksReadBy },
		{ seatMembersAsRead },
		{ membersAsRead },
		{ entryOverlaysFor, entryAt, MAIN_HEAD },
		{ sessionReadingOf }
	] = await Promise.all([
		import("./ownBook"),
		import("$lib/server/pipelines/prompt/seatCards"),
		import("$lib/server/cast/memberAsRead"),
		import("$lib/server/state/entriesOnReading"),
		import("$lib/server/state/reading")
	])
	const listed = await sessionEntriesAsRead(db(), sessionId, "session", null)
	const books = await lorebooksReadBy(db(), sessionId)
	const reading = await sessionReadingOf(db(), sessionId)
	const at: Array<[number, typeof MAIN_HEAD]> = []
	if (books.attachedId != null && reading)
		at.push([reading.lorebookId, reading])
	if (books.ownBookId != null)
		at.push([
			books.ownBookId,
			books.attachedId == null ? (reading ?? MAIN_HEAD) : MAIN_HEAD
		])
	const e = schema.lorebookEntries
	const texts = new Map<number, unknown>()
	for (const [bookId, moment] of at) {
		const rows = await testDb
			.select()
			.from(e)
			.where(eq(e.lorebookId, bookId))
		const overlays = await entryOverlaysFor(db(), bookId, moment)
		for (const r of rows) {
			const seen = entryAt(
				{
					id: r.id,
					name: r.title ?? "",
					content: r.content,
					...((r.fields ?? {}) as Record<string, unknown>)
				} as Record<string, unknown> & { id: number },
				overlays,
				moment
			)
			texts.set(r.id, seen.content ?? null)
		}
	}
	const entries: Record<string, unknown> = {}
	for (const x of listed)
		entries[`${x.typeId}:${x.name}`] = {
			keys: x.keys,
			unseen: x.unseen,
			text: texts.get(x.entryId) ?? null
		}
	const seats = await testDb
		.select()
		.from(schema.sessionCharacters)
		.where(eq(schema.sessionCharacters.sessionId, sessionId))
		.orderBy(asc(schema.sessionCharacters.id))
	const project = (m: any) =>
		m && {
			name: m.name,
			shownName: m.shownName,
			description: m.description,
			summary: m.summary,
			memory: withoutIds(m.memory ?? null)
		}
	const seated = await seatMembersAsRead(
		db(),
		sessionId,
		seats.map((s) => ({
			castMemberId: s.castMemberId,
			character: s.characterId != null ? { id: s.characterId } : null
		})),
		{ cardless: true }
	)
	const asked = await membersAsRead(db(), [...memberIds], { sessionId })
	return {
		entries,
		seats: seated.map(project),
		members: memberIds.map((id) => project(asked.get(id)))
	}
}

const mapped = (map: Map<number, number>, id: number) => {
	const copy = map.get(id)
	expect(copy, `the copy of ${id}`).toBeTypeOf("number")
	return copy!
}

const redlinesOf = (sessionId: number) =>
	testDb
		.select()
		.from(schema.loreRedlines)
		.where(eq(schema.loreRedlines.sessionId, sessionId))
		.orderBy(asc(schema.loreRedlines.id))

const amendmentsIn = (bookId: number) =>
	testDb
		.select()
		.from(schema.entryAmendments)
		.where(eq(schema.entryAmendments.lorebookId, bookId))
		.orderBy(asc(schema.entryAmendments.id))

const linksIn = (bookId: number) =>
	testDb
		.select()
		.from(schema.narrativeRelationships)
		.where(eq(schema.narrativeRelationships.lorebookId, bookId))
		.orderBy(asc(schema.narrativeRelationships.id))

const valuesOf = (sessionId: number) =>
	testDb
		.select()
		.from(schema.attributeValues)
		.where(eq(schema.attributeValues.sessionId, sessionId))
		.orderBy(asc(schema.attributeValues.id))

const membersIn = (bookId: number) =>
	testDb
		.select()
		.from(schema.lorebookBindings)
		.where(eq(schema.lorebookBindings.lorebookId, bookId))
		.orderBy(asc(schema.lorebookBindings.id))

const entryRow = async (id: number) =>
	(
		await testDb
			.select()
			.from(schema.lorebookEntries)
			.where(eq(schema.lorebookEntries.id, id))
	)[0]

describe("copyNamedRows: what a session names of a doomed row is copied into its notes", () => {
	it("a held amendment on a doomed entry is still read, the same text, under the same id", async () => {
		const w = await world()
		const [held] = await testDb
			.insert(schema.entryAmendments)
			.values({
				lorebookId: w.notes.id,
				entryId: w.gate.id,
				branchId: null,
				year: null,
				month: null,
				day: null,
				sourceMessageId: w.line.id,
				base: { content: { v: "The gate creaks." } },
				fields: { content: "The gate is rusted shut." }
			} as any)
			.returning()
		const before = await reads(w.session.id)
		expect(
			(before.entries[`${LOCATION_TYPE_ID}:Old gate`] as any).text
		).toBe("The gate is rusted shut.")
		const held0 = (await amendmentsIn(w.notes.id)).length

		const { result, namedBefore, namedAfter } = await copyThenDelete(
			w,
			doomedOf([w.gate.id])
		)

		expect(
			namedBefore.some((h) => h.kind === "entry" && h.id === w.gate.id)
		).toBe(true)
		expect(namedAfter).toEqual([])
		expect(result.notesId).toBe(w.notes.id)
		const copy = mapped(result.maps.entries, w.gate.id)
		const [after] = (await amendmentsIn(w.notes.id)).filter(
			(a) => a.id === held!.id
		)
		expect(after, "the held amendment's id is unchanged").toBeDefined()
		expect(after!.entryId).toBe(copy)
		expect(after!.fields).toEqual(held!.fields)
		expect(after!.base).toEqual(held!.base)
		expect((await amendmentsIn(w.notes.id)).length).toBe(held0)
		expect(await reads(w.session.id)).toEqual(before)
		expect(await entryRow(w.gate.id)).toBeUndefined()
		expect(await entryRow(w.keep.id)).toBeDefined()
	})

	it("a notes link to a doomed entry survives, between the same two things", async () => {
		const w = await world()
		const mine = await place(w.notes.id, "Notes lore", {
			content: "Written in the notes."
		})
		await testDb.insert(schema.narrativeRelationships).values({
			lorebookId: w.notes.id,
			fromNodeId: null,
			toNodeId: null,
			fromEntryId: mine.id,
			toEntryId: w.gate.id,
			relationshipType: "leads to"
		} as any)
		const before = await reads(w.session.id)
		const links0 = (await linksIn(w.notes.id)).length

		const { result, namedBefore, namedAfter } = await copyThenDelete(
			w,
			doomedOf([w.gate.id])
		)

		expect(namedBefore.length).toBeGreaterThan(0)
		expect(namedAfter).toEqual([])
		const copy = mapped(result.maps.entries, w.gate.id)
		const links = await linksIn(w.notes.id)
		expect(links.length).toBe(links0)
		const [link] = links.filter((l) => l.fromEntryId === mine.id)
		expect(link!.toEntryId).toBe(copy)
		expect(link!.relationshipType).toBe("leads to")
		expect((await entryRow(link!.fromEntryId!))!.title).toBe("Notes lore")
		expect((await entryRow(link!.toEntryId!))!.title).toBe("Old gate")
		expect(await reads(w.session.id)).toEqual(before)
	})

	it("a redline of the session on a doomed entry survives, on the copy", async () => {
		const w = await world()
		const [redline] = await testDb
			.insert(schema.loreRedlines)
			.values({
				entryId: w.gate.id,
				changes: {
					content: {
						before: { v: "The gate creaks." },
						after: { v: "The gate is rusted shut." }
					}
				},
				cause: "routine",
				sessionId: w.session.id
			} as any)
			.returning()
		const before = await reads(w.session.id)
		const lines0 = (await redlinesOf(w.session.id)).length

		const { result, namedBefore, namedAfter } = await copyThenDelete(
			w,
			doomedOf([w.gate.id])
		)

		expect(namedBefore.length).toBeGreaterThan(0)
		expect(namedAfter).toEqual([])
		const copy = mapped(result.maps.entries, w.gate.id)
		const after = await redlinesOf(w.session.id)
		expect(after.length).toBe(lines0)
		const kept = after.find((r) => r.id === redline!.id)
		expect(kept, "the redline survived the delete").toBeDefined()
		expect(kept!.entryId).toBe(copy)
		expect(kept!.changes).toEqual(redline!.changes)
		expect(await reads(w.session.id)).toEqual(before)
	})

	it("a notes scene keeps its cast line for a doomed member, on the copy", async () => {
		const w = await world()
		const [scene] = await testDb
			.insert(schema.scenes)
			.values({
				lorebookId: w.notes.id,
				sessionId: w.session.id,
				name: "At the gate",
				channel: "main",
				selectedMessageIds: [w.line.id]
			} as any)
			.returning()
		await testDb.insert(schema.sceneCharacters).values([
			{ sceneId: scene!.id, bindingId: w.dora.id, role: "participant" },
			{ sceneId: scene!.id, bindingId: w.kit.id, role: "witness" }
		] as any)
		const castOf = () =>
			testDb
				.select()
				.from(schema.sceneCharacters)
				.where(eq(schema.sceneCharacters.sceneId, scene!.id))
		expect((await castOf()).length).toBe(2)

		const { result, namedBefore, namedAfter } = await copyThenDelete(
			w,
			doomedOf([], [w.dora.id])
		)

		expect(
			namedBefore.some((h) => h.kind === "member" && h.id === w.dora.id)
		).toBe(true)
		expect(namedAfter).toEqual([])
		const copy = mapped(result.maps.bindings, w.dora.id)
		const after = await castOf()
		expect(after.length).toBe(2)
		expect(after.map((c) => [c.bindingId, c.role]).sort()).toEqual(
			[
				[copy, "participant"],
				[w.kit.id, "witness"]
			].sort()
		)
		const [member] = await membersIn(w.notes.id).then((rows) =>
			rows.filter((m) => m.id === copy)
		)
		expect(member!.characterId).toBeNull()
		const [kept] = await testDb
			.select()
			.from(schema.scenes)
			.where(eq(schema.scenes.id, scene!.id))
		expect(kept!.lorebookId).toBe(w.notes.id)
	})

	it("a pack item and a place name the copies, and the pack's other items stay", async () => {
		const w = await world()
		const lamp = await place(w.book.id, "Brass lamp", {
			content: "A lamp."
		})
		const sessionId = w.session.id
		await testDb.insert(schema.attributeValues).values([
			{
				ownerKind: "session",
				ownerId: sessionId,
				slotId: PACK,
				value: {
					v: [
						{ entryId: lamp.id, count: 2 },
						{ entryId: w.keep.id },
						"rope"
					]
				},
				sessionId
			},
			{
				ownerKind: "session",
				ownerId: sessionId,
				slotId: PLACE,
				value: { v: { entryId: w.gate.id } },
				sessionId
			}
		] as any)
		const before = await reads(sessionId)
		const values0 = (await valuesOf(sessionId)).length

		const { result, namedBefore, namedAfter } = await copyThenDelete(
			w,
			doomedOf([lamp.id, w.gate.id])
		)

		expect(namedBefore.length).toBeGreaterThanOrEqual(2)
		expect(namedAfter).toEqual([])
		const lampCopy = mapped(result.maps.entries, lamp.id)
		const gateCopy = mapped(result.maps.entries, w.gate.id)
		const after = await valuesOf(sessionId)
		expect(after.length).toBe(values0)
		expect((after.find((v) => v.slotId === PACK)!.value as any).v).toEqual([
			{ entryId: lampCopy, count: 2 },
			{ entryId: w.keep.id },
			"rope"
		])
		expect((after.find((v) => v.slotId === PLACE)!.value as any).v).toEqual(
			{
				entryId: gateCopy
			}
		)
		expect((await entryRow(lampCopy))!.title).toBe("Brass lamp")
		expect(await reads(sessionId)).toEqual(before)
	})

	it("an overlay of a doomed member in the notes becomes the one character the seat reads", async () => {
		const w = await world()
		await testDb.insert(schema.sessionCharacters).values({
			sessionId: w.session.id,
			castMemberId: w.dora.id,
			isActive: true,
			position: 1
		} as any)
		const { member: overlay } = await insertCastMember(db(), {
			lorebookId: w.notes.id,
			binding: "{{char:1}}",
			name: "Dora",
			overlayOf: w.dora.id
		} as any)
		await insertCharacterVersions(db(), [
			{
				castMemberId: overlay.id,
				lorebookId: w.notes.id,
				name: "Dora",
				description: "Changed by the session",
				year: 4,
				nodeState: "active",
				nodeVisibility: "normal",
				writtenBy: `run:${w.session.id}`,
				sourceSessionId: w.session.id
			} as any
		])
		const seatsOf = () =>
			testDb
				.select()
				.from(schema.sessionCharacters)
				.where(eq(schema.sessionCharacters.sessionId, w.session.id))
		const before = await reads(w.session.id)
		expect(before.seats.length).toBe(2)
		expect(before.seats[1]!.description).toBe("Changed by the session")
		const seats0 = (await seatsOf()).length

		const { result, namedBefore, namedAfter } = await copyThenDelete(
			w,
			doomedOf([], [w.dora.id])
		)

		expect(namedBefore.length).toBeGreaterThan(0)
		expect(namedAfter).toEqual([])
		const copy = mapped(result.maps.bindings, w.dora.id)
		const after = await reads(w.session.id)
		expect(after).toEqual(before)
		expect(after.seats.length).toBe(2)
		expect((await seatsOf()).length).toBe(seats0)
		const members = await membersIn(w.notes.id)
		expect(members.every((m) => m.overlayOf == null)).toBe(true)
		expect(members.filter((m) => m.id === copy).length).toBe(1)
		const carried = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.castMemberId, copy))
		expect(
			carried.some((v) => v.description === "Changed by the session")
		).toBe(true)
	})

	it("a session on a forked line reads the same; the after-fork main row is not copied", async () => {
		const w = await world({ onNight: true })
		await testDb.insert(schema.sessionCharacters).values({
			sessionId: w.session.id,
			castMemberId: w.dora.id,
			isActive: true,
			position: 1
		} as any)
		await testDb.insert(schema.loreRedlines).values({
			entryId: w.gate.id,
			changes: { content: { before: null, after: { v: "Glows." } } },
			cause: "routine",
			sessionId: w.session.id
		} as any)
		await testDb.insert(schema.entryAmendments).values([
			{
				lorebookId: w.book.id,
				entryId: w.gate.id,
				branchId: w.night.id,
				year: 3,
				fields: { content: "The gate glows at night." }
			},
			{
				lorebookId: w.book.id,
				entryId: w.gate.id,
				branchId: null,
				year: 4,
				fields: { content: "The gate, rebuilt on main." }
			}
		] as any)
		const version = (
			description: string,
			year: number,
			branchId: number | null
		) =>
			({
				castMemberId: w.dora.id,
				lorebookId: w.book.id,
				branchId,
				name: "Dora",
				description,
				year,
				nodeState: "active",
				nodeVisibility: "normal",
				writtenBy: "user"
			}) as any
		await insertCharacterVersions(db(), [
			version("Dora by night", 3, w.night.id),
			version("Dora, later on main", 4, null)
		])
		const before = await reads(w.session.id, [w.dora.id])
		expect(
			(before.entries[`${LOCATION_TYPE_ID}:Old gate`] as any).text
		).toBe("The gate glows at night.")
		expect(before.members[0]!.description).toBe("Dora by night")

		const { result, namedBefore, namedAfter } = await copyThenDelete(
			w,
			doomedOf([w.gate.id], [w.dora.id])
		)

		expect(namedBefore.length).toBeGreaterThan(0)
		expect(namedAfter).toEqual([])
		const copy = mapped(result.maps.bindings, w.dora.id)
		expect(await reads(w.session.id, [copy])).toEqual(before)
		const notesAmendments = await amendmentsIn(w.notes.id)
		expect(
			notesAmendments.some(
				(a) =>
					(a.fields as any).content === "The gate, rebuilt on main."
			)
		).toBe(false)
		const notesVersions = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.lorebookId, w.notes.id))
		expect(
			notesVersions.some((v) => v.description === "Dora, later on main")
		).toBe(false)
		const session = (
			await testDb
				.select()
				.from(schema.sessions)
				.where(eq(schema.sessions.id, w.session.id))
		)[0]!
		expect(session.lorebookId).toBe(w.book.id)
		expect(session.lorebookBranchId).toBe(w.night.id)
	})

	it("a Memory on the session's fork reads the same", async () => {
		const w = await world({ onNight: true })
		await testDb.insert(schema.sessionCharacters).values({
			sessionId: w.session.id,
			castMemberId: w.dora.id,
			isActive: true,
			position: 1
		} as any)
		await insertCharacterVersions(db(), [
			{
				castMemberId: w.dora.id,
				lorebookId: w.book.id,
				branchId: w.night.id,
				name: "Dora",
				description: "Dora, who remembers the gate",
				year: 3,
				nodeState: "active",
				nodeVisibility: "normal",
				writtenBy: "user",
				remembersAsOfBranchId: w.night.id,
				remembersAsOfYear: 2,
				remembersAsOfMonth: 3,
				remembersAsOfDay: 4
			} as any
		])
		const before = await reads(w.session.id, [w.dora.id])
		expect(before.members[0]!.memory).not.toBeNull()
		expect(before.members[0]!.description).toBe(
			"Dora, who remembers the gate"
		)

		const { result, namedAfter } = await copyThenDelete(
			w,
			doomedOf([], [w.dora.id])
		)

		expect(namedAfter).toEqual([])
		const copy = mapped(result.maps.bindings, w.dora.id)
		expect(await reads(w.session.id, [copy])).toEqual(before)
		const versions = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.castMemberId, copy))
		expect(versions.some((v) => v.remembersAsOfYear === 2)).toBe(true)
	})

	it("a session that names no doomed row is untouched, and is not listed as naming one", async () => {
		const { copyNamedRows, sessionsNaming } = await import(
			"./copyNamedRows"
		)
		const w = await world()
		await testDb.insert(schema.loreRedlines).values({
			entryId: w.gate.id,
			changes: { content: { before: null, after: { v: "Rusted." } } },
			cause: "routine",
			sessionId: w.session.id
		} as any)
		const quiet = await sessionOn(w.book.id, w.user.id)
		const { ownBookFor } = await import("./ownBook")
		const quietNotes = await ownBookFor(testDb as any, quiet.id)
		await place(quietNotes.id, "Quiet corner", { content: "Nothing here." })
		await testDb.insert(schema.sessionCharacters).values({
			sessionId: quiet.id,
			castMemberId: w.kit.id,
			isActive: true
		} as any)
		await insertSessionMessageRow(testDb, quiet.id, {
			role: "assistant",
			content: "Quiet.",
			castMemberId: w.kit.id
		} as any)
		await testDb.insert(schema.loreRedlines).values({
			entryId: w.keep.id,
			changes: { content: { before: null, after: { v: "Still." } } },
			cause: "routine",
			sessionId: quiet.id
		} as any)
		const snapshot = async () =>
			JSON.parse(
				JSON.stringify({
					session: await testDb
						.select()
						.from(schema.sessions)
						.where(eq(schema.sessions.id, quiet.id)),
					notes: await testDb
						.select()
						.from(schema.lorebooks)
						.where(eq(schema.lorebooks.id, quietNotes.id)),
					entries: await testDb
						.select()
						.from(schema.lorebookEntries)
						.where(
							eq(schema.lorebookEntries.lorebookId, quietNotes.id)
						),
					members: await membersIn(quietNotes.id),
					amendments: await amendmentsIn(quietNotes.id),
					links: await linksIn(quietNotes.id),
					redlines: await redlinesOf(quiet.id),
					values: await valuesOf(quiet.id),
					seats: await testDb
						.select()
						.from(schema.sessionCharacters)
						.where(
							eq(schema.sessionCharacters.sessionId, quiet.id)
						),
					messages: await testDb
						.select()
						.from(schema.sessionMessages)
						.where(eq(schema.sessionMessages.sessionId, quiet.id))
						.orderBy(asc(schema.sessionMessages.id)),
					scenes: await testDb
						.select()
						.from(schema.scenes)
						.where(eq(schema.scenes.sessionId, quiet.id))
				})
			)
		const before = await snapshot()
		const rows = doomedOf([w.gate.id], [w.dora.id])

		const outcome = await db().transaction(async (raw) => {
			const tx = raw as unknown as Db
			const naming = await sessionsNaming(tx, w.book.id, rows)
			const result = await copyNamedRows(tx, {
				sessionId: quiet.id,
				lorebookId: w.book.id,
				rows
			})
			return { naming, result }
		})

		expect(outcome.naming).toContain(w.session.id)
		expect(outcome.naming).not.toContain(quiet.id)
		expect(outcome.result.notesId).toBeNull()
		expect(outcome.result.copied).toEqual({ entries: [], bindings: [] })
		expect(outcome.result.seatChanges).toEqual([])
		expect(await snapshot()).toEqual(before)
	})

	it("a seat on a doomed member stays in play from the notes, card-less, and earlier lines keep their speaker", async () => {
		const w = await world()
		const [seat] = await testDb
			.insert(schema.sessionCharacters)
			.values({
				sessionId: w.session.id,
				castMemberId: w.dora.id,
				isActive: true,
				position: 1
			} as any)
			.returning()
		const earlier = await insertSessionMessageRow(testDb, w.session.id, {
			role: "assistant",
			content: "The gate is shut.",
			castMemberId: w.dora.id
		} as any)
		const before = await reads(w.session.id)
		expect(before.seats.length).toBe(2)
		const linesOf = () =>
			testDb
				.select()
				.from(schema.sessionMessages)
				.where(eq(schema.sessionMessages.sessionId, w.session.id))
				.orderBy(asc(schema.sessionMessages.id))
		const lines0 = (await linesOf()).length

		const { result, namedBefore, namedAfter } = await copyThenDelete(
			w,
			doomedOf([], [w.dora.id])
		)

		expect(namedBefore.length).toBeGreaterThan(0)
		expect(namedAfter).toEqual([])
		const copy = mapped(result.maps.bindings, w.dora.id)
		expect(result.seatChanges.map((c) => c.seatId)).toContain(seat!.id)
		const [after] = await testDb
			.select()
			.from(schema.sessionCharacters)
			.where(
				and(
					eq(schema.sessionCharacters.sessionId, w.session.id),
					eq(schema.sessionCharacters.castMemberId, copy)
				)
			)
		expect(after, "the seat stands on the copy").toBeDefined()
		expect(after!.id).toBe(seat!.id)
		expect(after!.isActive).toBe(true)
		expect(after!.removedAt).toBeNull()
		expect(after!.characterId).toBeNull()
		const lines = await linesOf()
		expect(lines.length).toBe(lines0)
		expect(lines.find((l) => l.id === earlier!.id)!.castMemberId).toBe(copy)
		expect(lines.find((l) => l.id === w.line.id)!.castMemberId).toBe(
			w.kit.id
		)
		expect(await reads(w.session.id)).toEqual(before)
	})

	it("the notes' own dated amendment, version and template stat value follow the copied history entry", async () => {
		const w = await world()
		const mine = await place(w.notes.id, "Notes lore", { content: "Mine." })
		const { member } = await insertCastMember(db(), {
			lorebookId: w.notes.id,
			binding: "{{char:1}}",
			name: "Notes Ned",
			summary: "Ned keeps notes."
		} as any)
		const [amendment] = await testDb
			.insert(schema.entryAmendments)
			.values({
				lorebookId: w.notes.id,
				entryId: mine.id,
				branchId: null,
				year: 5,
				historyEntryId: w.gate.id,
				fields: { content: "Mine, amended." }
			} as any)
			.returning()
		const [version] = await insertCharacterVersions(db(), [
			{
				castMemberId: member.id,
				lorebookId: w.notes.id,
				branchId: null,
				name: "Notes Ned",
				description: "Ned, dated",
				year: 5,
				historyEntryId: w.gate.id,
				nodeState: "active",
				nodeVisibility: "normal",
				writtenBy: "user"
			} as any
		])
		const [stat] = await testDb
			.insert(schema.attributeValues)
			.values({
				ownerKind: "cast_member",
				ownerId: member.id,
				slotId: PACK,
				value: { v: 3 },
				sessionId: null,
				historyEntryId: w.gate.id
			} as any)
			.returning()
		const before = await reads(w.session.id, [member.id])

		const { result, namedBefore, namedAfter } = await copyThenDelete(
			w,
			doomedOf([w.gate.id])
		)

		expect(
			namedBefore.some((h) => h.kind === "entry" && h.id === w.gate.id)
		).toBe(true)
		expect(namedAfter).toEqual([])
		const copy = mapped(result.maps.entries, w.gate.id)
		const [a] = (await amendmentsIn(w.notes.id)).filter(
			(x) => x.id === amendment!.id
		)
		expect(a!.historyEntryId).toBe(copy)
		const [v] = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.id, version!.id))
		expect(v!.historyEntryId).toBe(copy)
		const [s] = await testDb
			.select()
			.from(schema.attributeValues)
			.where(eq(schema.attributeValues.id, stat!.id))
		expect(s!.historyEntryId).toBe(copy)
		expect(await reads(w.session.id, [member.id])).toEqual(before)
	})
})

const seatRef = (memberId: number) => `seated-member:${memberId}`

/** The names of one session, then the copy, in one transaction (the delete is left out). */
async function nameThenCopy(w: World, rows: NamedRows) {
	const { copyNamedRows, namesOf, sessionsNaming } = await import("./copyNamedRows")
	return await db().transaction(async (raw) => {
		const tx = raw as unknown as Db
		const plain = await namesOf(tx, w.book.id, rows, w.session.id)
		const lines = await namesOf(tx, w.book.id, rows, w.session.id, { lines: true })
		const sessions = await sessionsNaming(tx, w.book.id, rows)
		const result = await copyNamedRows(tx, {
			sessionId: w.session.id,
			lorebookId: w.book.id,
			rows
		})
		const after = await namesOf(tx, w.book.id, rows, w.session.id)
		return { plain, lines, sessions, result, after }
	})
}

describe("copyNamedRows: what counts as naming", () => {
	it("a session's own line inside the book names a row; main and a row past a child fork's cut do not", async () => {
		const w = await world({ onNight: true })
		const moat = await place(w.book.id, "The moat", { content: "The moat is dry." })
		const [kid] = await testDb
			.insert(schema.lorebookBranches)
			.values({
				lorebookId: w.book.id,
				name: "Kid",
				forkedFromBranchId: w.night.id,
				forkYear: 4
			} as any)
			.returning()
		const kidSession = await sessionOn(w.book.id, w.user.id, {
			lorebookBranchId: kid!.id,
			storyClockYear: 6
		})
		const mainSession = await sessionOn(w.book.id, w.user.id)
		await testDb.insert(schema.entryAmendments).values([
			{
				lorebookId: w.book.id,
				entryId: w.gate.id,
				branchId: w.night.id,
				year: 3,
				fields: { content: "The gate glows at night." }
			},
			{
				lorebookId: w.book.id,
				entryId: moat.id,
				branchId: w.night.id,
				year: 5,
				fields: { content: "The moat floods at night." }
			},
			{
				lorebookId: w.book.id,
				entryId: moat.id,
				branchId: null,
				year: 1,
				fields: { content: "The moat, on main." }
			}
		] as any)
		await insertCharacterVersions(db(), [
			{
				castMemberId: w.dora.id,
				lorebookId: w.book.id,
				branchId: w.night.id,
				name: "Dora",
				description: "Dora by night",
				year: 3,
				nodeState: "active",
				nodeVisibility: "normal",
				writtenBy: "user"
			} as any
		])
		await testDb.insert(schema.castAmendments).values({
			lorebookBindingId: w.dora.id,
			lorebookId: w.book.id,
			branchId: w.night.id,
			year: 3,
			fields: { summary: "Dora, amended." }
		} as any)
		await testDb.insert(schema.attributeValues).values({
			ownerKind: "cast_member",
			ownerId: w.dora.id,
			slotId: PACK,
			value: { v: 3 },
			sessionId: null,
			branchId: w.night.id
		} as any)

		const rows = doomedOf([w.gate.id], [w.dora.id])
		const { plain, lines, sessions, result } = await nameThenCopy(w, rows)
		expect(plain).toEqual([])
		const found = (reference: string) =>
			lines.filter((h) => h.reference.startsWith(reference) && h.sessionId === w.session.id)
		expect(found("entry_amendments.entry_id")).toHaveLength(1)
		expect(found("character_versions.cast_member_id")).toHaveLength(1)
		expect(found("cast_amendments.lorebook_binding_id")).toHaveLength(1)
		expect(found("attribute_values.owner_id")).toHaveLength(1)
		// The child fork's line holds the year-3 rows too (its cut is year 4); the main session holds none.
		expect(sessions).toEqual([w.session.id, kidSession.id])
		const copy = mapped(result.maps.bindings, w.dora.id)
		mapped(result.maps.entries, w.gate.id)
		expect(
			(await amendmentsIn(w.notes.id)).some(
				(a) => (a.fields as any).content === "The gate glows at night."
			)
		).toBe(true)
		const versions = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.castMemberId, copy))
		expect(versions.some((v) => v.description === "Dora by night")).toBe(true)
		const stats = await testDb
			.select()
			.from(schema.attributeValues)
			.where(
				and(
					eq(schema.attributeValues.ownerKind, "cast_member"),
					eq(schema.attributeValues.ownerId, copy)
				)
			)
		expect(stats.some((s) => (s.value as any).v === 3)).toBe(true)

		// The moat: only a row past the child fork's cut and a main row; no session names it.
		const { sessionsNaming, namesOf } = await import("./copyNamedRows")
		const moatRows = doomedOf([moat.id])
		expect(await sessionsNaming(db(), w.book.id, moatRows)).toEqual([w.session.id])
		expect(
			await namesOf(db(), w.book.id, moatRows, kidSession.id, { lines: true })
		).toEqual([])
		expect(
			await namesOf(db(), w.book.id, moatRows, mainSession.id, { lines: true })
		).toEqual([])
	})

	for (const [label, values] of [
		["pickMembers", (id: number) => ({ pickMembers: [seatRef(id)] })],
		["chosenImages", (id: number) => ({ chosenImages: [`${seatRef(id)}=wave.png`] })]
	] as const)
		it(`a member held only in a widget's ${label} is found and copied`, async () => {
			const w = await world()
			await testDb.insert(schema.widgetSettings).values({
				sessionId: w.session.id,
				userId: w.user.id,
				widgetInstanceId: "w-1",
				values: values(w.dora.id)
			} as any)
			const { plain, result, after } = await nameThenCopy(w, doomedOf([], [w.dora.id]))
			expect(plain.map((h) => h.reference)).toEqual([
				"widget_settings.values (chosenImages, pickMembers)"
			])
			expect(after).toEqual([])
			const copy = mapped(result.maps.bindings, w.dora.id)
			const [row] = await testDb
				.select()
				.from(schema.widgetSettings)
				.where(eq(schema.widgetSettings.sessionId, w.session.id))
			expect(JSON.stringify(row!.values)).toContain(seatRef(copy))
			expect(JSON.stringify(row!.values)).not.toContain(seatRef(w.dora.id))
		})

	it("a member held only in an annex imprint's audience is found and copied", async () => {
		const w = await world()
		await testDb.insert(schema.sessionImprints).values({
			sessionId: w.session.id,
			subjectKind: "annex",
			subjectKey: "test/secret",
			before: null,
			after: { v: "hidden" },
			audienceBefore: null,
			audienceAfter: [seatRef(w.dora.id)]
		} as any)
		const { plain, result, after } = await nameThenCopy(w, doomedOf([], [w.dora.id]))
		expect(plain.map((h) => h.reference)).toEqual([
			"session_imprints (annex audiences, fates)"
		])
		expect(after).toEqual([])
		const copy = mapped(result.maps.bindings, w.dora.id)
		const [row] = await testDb
			.select()
			.from(schema.sessionImprints)
			.where(eq(schema.sessionImprints.sessionId, w.session.id))
		expect(row!.audienceAfter).toEqual([seatRef(copy)])
	})

	it("a change record's speaker and entryId are found, copied and re-pointed to the copies", async () => {
		const w = await world()
		await testDb.insert(schema.sessionChanges).values([
			{
				sessionId: w.session.id,
				event: "core:event/message-deleted@1",
				payload: {
					lost: { speaker: seatRef(w.dora.id) },
					turnsBy: { [seatRef(w.dora.id)]: 2 }
				}
			},
			{
				sessionId: w.session.id,
				event: "core:event/scene-closed@1",
				payload: { entryId: w.gate.id }
			}
		] as any)
		const { plain, result, after } = await nameThenCopy(
			w,
			doomedOf([w.gate.id], [w.dora.id])
		)
		expect(plain.map((h) => h.reference).sort()).toEqual([
			"session_changes.payload (seated-member)",
			"session_changes.payload.entryId"
		])
		expect(after).toEqual([])
		const member = mapped(result.maps.bindings, w.dora.id)
		const entry = mapped(result.maps.entries, w.gate.id)
		const changes = await testDb
			.select()
			.from(schema.sessionChanges)
			.where(eq(schema.sessionChanges.sessionId, w.session.id))
			.orderBy(asc(schema.sessionChanges.id))
		expect(changes[0]!.payload).toEqual({
			lost: { speaker: seatRef(member) },
			turnsBy: { [seatRef(member)]: 2 }
		})
		expect(changes[1]!.payload).toEqual({ entryId: entry })
	})
})
