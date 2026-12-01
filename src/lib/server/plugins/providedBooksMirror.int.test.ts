/**
 * Provided books: a plugin's lorebook follows its file. A cast member that
 * comes back takes up its old character card, unbound cards of the plugin are
 * swept, template stat values are the file's, and the book's name, description,
 * story time and timeline switch follow the file. The lorebook is exactly what the
 * file ships: entries and cast members it dropped (and ones a person added by hand)
 * are removed, after each session that names one has exactly those rows copied into
 * its notes (AP6, AP8). Rows play wrote on the lorebook's main line are left and
 * counted; rows a session's captured scene, a scene's cast line or a presence on its
 * line hang on are kept and listed.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { insertCastMember, insertCharacterVersions } from "$lib/server/characters/versions"
import { insertSessionMessageRow } from "$lib/server/pipelines/testing/fixtures"
import { HISTORY_TYPE_ID, LOCATION_TYPE_ID } from "$lib/shared/entries/types"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})
vi.mock("$lib/server/embedding/vectorizationQueue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	autoEnqueueLorebook: vi.fn(async () => {})
}))
vi.mock("$lib/server/annotations/queue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	enqueueLorebookAnnotation: vi.fn(() => {})
}))

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-provided-mirror-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const UA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const UB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const RANK = "test:slot/rank@1"
const AGE = "test:slot/age@1"
const MOOD = "test:slot/mood@1"
const ERA = "test:slot/era@1"

interface Member {
	uuid: string
	name: string
	desc: string
}
interface Value {
	owner: "book" | number
	slot: string
	v: unknown
}

const entry = (id: number, name: string, content: string) => ({
	id,
	name,
	comment: name,
	keys: [name.toLowerCase()],
	content,
	enabled: true,
	extensions: {}
})

const card = (m: Member) => ({
	spec: "chara_card_v3",
	spec_version: "3.0",
	data: {
		name: m.name,
		description: m.desc,
		personality: "",
		scenario: "",
		first_mes: "",
		mes_example: "",
		creator_notes: "",
		system_prompt: "",
		post_history_instructions: "",
		alternate_greetings: [],
		tags: [],
		creator: "",
		character_version: "",
		extensions: {
			depth_prompt: { prompt: "", depth: 4, role: "system" },
			serenepub: { uuid: m.uuid }
		}
	}
})

/** A format 2 book with a cast, stat values and whatever else `serenepub` carries. */
const file = (
	opts: {
		name?: string
		description?: string
		members?: Member[]
		values?: Value[]
		entries?: ReturnType<typeof entry>[]
		serenepub?: Record<string, unknown>
	} = {}
) => {
	const members = opts.members ?? []
	return JSON.stringify({
		name: opts.name ?? "Mirror",
		description: opts.description ?? "",
		entries: opts.entries ?? [entry(1, "Setting", "a place")],
		extensions: {
			serenepub: {
				formatVersion: 2,
				characters: members.map((m, i) => ({ localId: i + 1, card: card(m) })),
				personas: [],
				bindings: members.map((m, i) => ({
					localId: i + 1,
					bindingText: `{{char:${i + 1}}}`,
					kind: "character",
					characterLocalId: i + 1,
					personaLocalId: null
				})),
				stats: {
					configs: [],
					values: (opts.values ?? []).map((x) =>
						x.owner === "book"
							? {
									ownerKind: "lorebook",
									slotId: x.slot,
									value: { v: x.v },
									historyEntryLocalId: null,
									sceneLocalId: null,
									updatedBy: "user",
									note: null
								}
							: {
									ownerKind: "cast_member",
									bindingLocalId: x.owner + 1,
									slotId: x.slot,
									value: { v: x.v },
									historyEntryLocalId: null,
									sceneLocalId: null,
									updatedBy: "user",
									note: null
								}
					)
				},
				...(opts.serenepub ?? {})
			}
		}
	})
}

const A1: Member = { uuid: UA, name: "Ada", desc: "Ada v1" }
const B1: Member = { uuid: UB, name: "Bo", desc: "Bo v1" }

let n = 0

async function putFile(pluginId: string, version: string, text: string) {
	const { pluginPackageDirOf } = await import("./packageDir")
	const dir = path.join(dataDir, pluginPackageDirOf(pluginId, version), "assets/books")
	await fs.mkdir(dir, { recursive: true })
	await fs.writeFile(path.join(dir, "world.lorebook.json"), text)
}

async function provided(pluginId: string) {
	const { markedBook } = await import("./providedMarks")
	const books = await testDb.select().from(schema.lorebooks)
	return books.filter((b) => markedBook(b.extraJson, b.uuid)?.plugin === pluginId)
}

/** A plugin whose package carries `text`, imported as an admin's book. */
async function imported(text: string) {
	const { syncProvidedBooks } = await import("./providedBooks")
	const { declaredPermissions, reviewMarks } = await import("./permissions")
	const k = ++n
	const pluginId = `acme.mirror${k}`
	const [admin] = await testDb
		.insert(schema.users)
		.values({ username: `mirror-admin-${k}`, isAdmin: true })
		.returning()
	const manifest = {
		assets: { dir: "assets" },
		provides: { lorebooks: ["assets/books/world.lorebook.json"] },
		permissions: ["applet:lorebooks:write"]
	}
	await testDb.insert(schema.plugins).values({
		pluginId,
		name: pluginId,
		version: "0.1.0",
		bundleSource: "",
		bundleHash: "x",
		enabled: false,
		enabledBy: admin.id,
		manifest,
		adminDenied: []
	} as any)
	await putFile(pluginId, "0.1.0", text)
	await testDb
		.update(schema.plugins)
		.set({ enabled: true, adminDenied: reviewMarks(declaredPermissions(manifest)) })
		.where(eq(schema.plugins.pluginId, pluginId))
	const first = await syncProvidedBooks(testDb as any, pluginId)
	expect(first.problems).toEqual([])
	const [book] = await provided(pluginId)
	return { pluginId, admin, book }
}

/** Replace the file (same version) and sync; the report is returned whatever it lists as problems. */
async function resyncReport(pluginId: string, text: string) {
	const { syncProvidedBooks } = await import("./providedBooks")
	await putFile(pluginId, "0.1.0", text)
	const info = vi.spyOn(console, "info").mockImplementation(() => {})
	try {
		return await syncProvidedBooks(testDb as any, pluginId)
	} finally {
		info.mockRestore()
	}
}

/** Replace the file (same version) and sync; the update lists no problem. */
async function resync(pluginId: string, text: string) {
	const report = await resyncReport(pluginId, text)
	expect(report.problems).toEqual([])
	return report
}

const castOf = async (bookId: number) => {
	const rows = await testDb
		.select({ binding: schema.lorebookBindings, character: schema.characters })
		.from(schema.lorebookBindings)
		.leftJoin(schema.characters, eq(schema.characters.id, schema.lorebookBindings.characterId))
		.where(eq(schema.lorebookBindings.lorebookId, bookId))
		.orderBy(schema.lorebookBindings.id)
	return new Map(rows.map((r) => [r.character?.name ?? r.binding.binding, r]))
}

const markOf = async (pluginId: string) => (await provided(pluginId))[0].extraJson as any

/** A card marked as the plugin's own for the `world` slug. */
async function markedCard(userId: number, pluginId: string, name: string) {
	const [c] = await testDb.insert(schema.characters).values({ userId, name, description: name }).returning()
	await testDb
		.update(schema.characters)
		.set({
			extensions: { serenepub: { provided: { plugin: pluginId, slug: "world", version: "0.1.0", uuid: c.uuid } } }
		})
		.where(eq(schema.characters.id, c.id))
	return c
}

const card$ = async (id: number) =>
	(await testDb.select().from(schema.characters).where(eq(schema.characters.id, id)))[0]

describe("a plugin's lorebook follows its file: cards", () => {
	test("a member the person removed comes back on its old card, with the file's text and its key", async () => {
		const { markedCharacter } = await import("./providedMarks")
		const { pluginId, book } = await imported(file({ members: [A1, B1] }))
		const before = await castOf(book.id)
		const adaId = before.get("Ada")!.character!.id
		expect(markedCharacter(before.get("Ada")!.character!.extensions, before.get("Ada")!.character!.uuid)?.key).toBe(`u:${UA}`)
		const cardsBefore = (await testDb.select().from(schema.characters)).length
		await testDb.delete(schema.lorebookBindings).where(eq(schema.lorebookBindings.id, before.get("Ada")!.binding.id))

		await resync(pluginId, file({ members: [{ ...A1, desc: "Ada v2" }, B1] }))
		const after = await castOf(book.id)
		expect(after.get("Ada")!.character!.id).toBe(adaId)
		expect(after.get("Ada")!.character!.description).toBe("Ada v2")
		expect(after.get("Ada")!.character!.isDeleted).toBe(false)
		expect((await testDb.select().from(schema.characters)).length).toBe(cardsBefore)
		const mark = markedCharacter(after.get("Ada")!.character!.extensions, after.get("Ada")!.character!.uuid)
		expect(mark).toMatchObject({ plugin: pluginId, slug: "world", key: `u:${UA}` })
	})

	test("with no record of the member, the unbound card of its key is taken up again", async () => {
		const { pluginId, book } = await imported(file({ members: [A1, B1] }))
		const before = await castOf(book.id)
		const adaId = before.get("Ada")!.character!.id
		const cardsBefore = (await testDb.select().from(schema.characters)).length
		await testDb.delete(schema.lorebookBindings).where(eq(schema.lorebookBindings.id, before.get("Ada")!.binding.id))
		const stored = (await markOf(pluginId)).provided
		const { cast: _c, stats: _s, ...old } = stored
		await testDb
			.update(schema.lorebooks)
			.set({ extraJson: { ...(book.extraJson as object), provided: old } })
			.where(eq(schema.lorebooks.id, book.id))

		await resync(pluginId, file({ members: [{ ...A1, desc: "Ada v3" }, B1] }))
		const after = await castOf(book.id)
		expect(after.get("Ada")!.character!.id).toBe(adaId)
		expect(after.get("Ada")!.character!.description).toBe("Ada v3")
		expect((await testDb.select().from(schema.characters)).length).toBe(cardsBefore)
	})

	test("a marked card nothing binds is soft-deleted; one a seat uses is kept without its mark; one bound in another lorebook is untouched", async () => {
		const { markedCharacter } = await import("./providedMarks")
		const { insertCastMember } = await import("$lib/server/characters/versions")
		const { pluginId, admin, book } = await imported(file({ members: [A1] }))
		const orphan = await markedCard(admin.id, pluginId, "Orphan")
		const seated = await markedCard(admin.id, pluginId, "Seated")
		const bound = await markedCard(admin.id, pluginId, "Bound")
		const [other] = await testDb.insert(schema.lorebooks).values({ userId: admin.id, name: "Other book" }).returning()
		await insertCastMember(testDb as any, {
			lorebookId: other.id,
			characterId: bound.id,
			binding: "{{char:bound}}",
			name: ""
		})
		const [session] = await testDb.insert(schema.sessions).values({ userId: admin.id, isGroup: false } as any).returning()
		await testDb.insert(schema.sessionCharacters).values({ sessionId: session.id, characterId: seated.id } as any)

		await resync(pluginId, file({ members: [{ ...A1, desc: "Ada v2" }] }))
		expect((await card$(orphan.id)).isDeleted).toBe(true)
		const keptSeated = await card$(seated.id)
		expect(keptSeated.isDeleted).toBe(false)
		expect(markedCharacter(keptSeated.extensions, keptSeated.uuid)).toBeNull()
		const keptBound = await card$(bound.id)
		expect(keptBound.isDeleted).toBe(false)
		expect(markedCharacter(keptBound.extensions, keptBound.uuid)?.plugin).toBe(pluginId)
		// The shipped member's card is its own, and stays.
		expect((await castOf(book.id)).get("Ada")!.character!.isDeleted).toBe(false)
	})
})

describe("a plugin's lorebook follows its file: template stat values", () => {
	test("a dropped value and a value a person added on a shipped member go; session-layer and sourced values stay; a hand-added member's values go with it", async () => {
		const { insertCastMember } = await import("$lib/server/characters/versions")
		const { pluginId, admin, book } = await imported(
			file({
				members: [A1, B1],
				values: [
					{ owner: "book", slot: ERA, v: "old" },
					{ owner: 0, slot: RANK, v: "novice" },
					{ owner: 1, slot: MOOD, v: "calm" }
				]
			})
		)
		const cast = await castOf(book.id)
		const ada = cast.get("Ada")!.binding.id
		const value = (ownerId: number, slotId: string, extra: Record<string, unknown> = {}) => ({
			ownerKind: "cast_member",
			ownerId,
			slotId,
			value: { v: 1 },
			updatedBy: "user",
			...extra
		})
		const [session] = await testDb.insert(schema.sessions).values({ userId: admin.id, isGroup: false } as any).returning()
		const [added] = await testDb.insert(schema.attributeValues).values(value(ada, AGE) as any).returning()
		const [sessionLayer] = await testDb
			.insert(schema.attributeValues)
			.values(value(ada, "test:slot/luck@1", { sessionId: session.id }) as any)
			.returning()
		const [sourced] = await testDb
			.insert(schema.attributeValues)
			.values(value(ada, "test:slot/fame@1", { sourceSessionId: session.id, sourceMessageId: 1 }) as any)
			.returning()
		const { member: zed } = await insertCastMember(testDb as any, {
			lorebookId: book.id,
			characterId: null,
			binding: "{{char:zed}}",
			name: "Zed"
		})
		const [zedValue] = await testDb.insert(schema.attributeValues).values(value(zed.id, MOOD) as any).returning()

		// Bo's mood is dropped from the file.
		await resync(
			pluginId,
			file({
				members: [A1, B1],
				description: "changed",
				values: [
					{ owner: "book", slot: ERA, v: "old" },
					{ owner: 0, slot: RANK, v: "novice" }
				]
			})
		)
		const ids = new Set((await testDb.select({ id: schema.attributeValues.id }).from(schema.attributeValues)).map((r) => r.id))
		expect(ids.has(added.id)).toBe(false)
		expect(ids.has(sessionLayer.id)).toBe(true)
		expect(ids.has(sourced.id)).toBe(true)
		// Zed was added by hand: the lorebook is exactly what the file ships, so Zed and its values go.
		expect(ids.has(zedValue.id)).toBe(false)
		const rows = await testDb
			.select()
			.from(schema.attributeValues)
			.where(and(eq(schema.attributeValues.ownerKind, "cast_member"), isNull(schema.attributeValues.sessionId)))
		expect(rows.some((r) => r.slotId === MOOD && r.ownerId === cast.get("Bo")!.binding.id)).toBe(false)
		expect(rows.some((r) => r.slotId === RANK && r.ownerId === ada)).toBe(true)
		const [era] = await testDb
			.select()
			.from(schema.attributeValues)
			.where(and(eq(schema.attributeValues.ownerKind, "lorebook"), eq(schema.attributeValues.ownerId, book.id)))
		expect(era.slotId).toBe(ERA)
	})
})

describe("a plugin's lorebook follows its file: the book's own columns", () => {
	const THAW = { months: [{ name: "Thaw", days: 30 }, { name: "Bloom", days: 31 }], yearLabel: "Year" }
	const ONE = { months: [{ name: "Thaw", days: 30 }], yearLabel: "Year" }

	test("name, description, calendar, clock and the timeline switch follow the file; notes follow the switch; a session's clock is untouched; a second sync writes nothing", async () => {
		const { TIMELINE_OFF_BY_PASS_KEY } = await import("$lib/server/lorebooks/timeline")
		const { pluginId, admin, book } = await imported(file({ name: "Orig", description: "d0" }))
		const [notes] = await testDb
			.insert(schema.lorebooks)
			.values({ userId: admin.id, name: "Notes", overlayOf: book.id, timelineEnabled: true } as any)
			.returning()
		const [session] = await testDb
			.insert(schema.sessions)
			.values({ userId: admin.id, isGroup: false, lorebookId: book.id, storyClockYear: 9, storyClockMonth: 2 } as any)
			.returning()
		await testDb
			.update(schema.lorebooks)
			.set({ extraJson: { ...(book.extraJson as object), [TIMELINE_OFF_BY_PASS_KEY]: "2026-11-01T00:00:00Z" } })
			.where(eq(schema.lorebooks.id, book.id))
		const read = async (id: number) => (await testDb.select().from(schema.lorebooks).where(eq(schema.lorebooks.id, id)))[0]

		// The file carries a calendar, a clock and no timeline.
		const report1 = await resync(
			pluginId,
			file({
				name: "Renamed",
				description: "d1",
				serenepub: {
					storyTime: { calendar: THAW, clock: { year: 5, month: 2, day: 3 } },
					timelineEnabled: false
				}
			})
		)
		expect(report1.warnings).toEqual([])
		let b = await read(book.id)
		expect(b.name).toBe("Renamed")
		expect(b.description).toBe("d1")
		expect(b.storyCalendar).toEqual(THAW)
		expect([b.storyClockYear, b.storyClockMonth, b.storyClockDay]).toEqual([5, 2, 3])
		expect(b.timelineEnabled).toBe(false)
		expect((b.extraJson as any)[TIMELINE_OFF_BY_PASS_KEY]).toBeUndefined()
		expect((b.extraJson as any).provided.plugin).toBe(pluginId)
		expect((await read(notes.id)).timelineEnabled).toBe(false)
		const s1 = (await testDb.select().from(schema.sessions).where(eq(schema.sessions.id, session.id)))[0]
		expect([s1.storyClockYear, s1.storyClockMonth]).toEqual([9, 2])

		// A second sync of the same file writes nothing.
		const snap = await read(book.id)
		const again = await resync(
			pluginId,
			file({
				name: "Renamed",
				description: "d1",
				serenepub: {
					storyTime: { calendar: THAW, clock: { year: 5, month: 2, day: 3 } },
					timelineEnabled: false
				}
			})
		)
		expect([again.imported, again.upgraded, again.reimported]).toEqual([[], [], []])
		expect(await read(book.id)).toEqual(snap)

		// A file with no story time: free-form, no clock; the switch is on again.
		await resync(pluginId, file({ name: "Renamed", description: "d2" }))
		b = await read(book.id)
		expect(b.storyCalendar).toBeNull()
		expect([b.storyClockYear, b.storyClockMonth, b.storyClockDay, b.storyClockHour, b.storyClockMinute]).toEqual([
			null,
			null,
			null,
			null,
			null
		])
		expect(b.timelineEnabled).toBe(true)
		expect((await read(notes.id)).timelineEnabled).toBe(true)

		// A calendar the session's clock (month 2) does not fit: free-form, the file's clock, the sentence said.
		const report3 = await resync(
			pluginId,
			file({
				name: "Renamed",
				description: "d3",
				serenepub: { storyTime: { calendar: ONE, clock: { year: 7 } } }
			})
		)
		b = await read(book.id)
		expect(b.storyCalendar).toBeNull()
		expect([b.storyClockYear, b.storyClockMonth]).toEqual([7, null])
		expect(report3.warnings.join(" ")).toMatch(/calendar was left out/)
		const s3 = (await testDb.select().from(schema.sessions).where(eq(schema.sessions.id, session.id)))[0]
		expect([s3.storyClockYear, s3.storyClockMonth]).toEqual([9, 2])
	})
})

// ── an update removes what the file no longer ships ─────────────────────

const SETTING = entry(1, "Setting", "a place")
const GATE = entry(2, "Gate", "The gate creaks.")
const LAMP = entry(3, "Lamp", "A lamp.")
const TOWER = entry(4, "Tower", "A tower.")
const C1: Member = { uuid: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "Cy", desc: "Cy v1" }
const D1: Member = { uuid: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", name: "Di", desc: "Di v1" }
const PACK = "test:slot/mirror-pack@1"
const PLACE = "test:slot/mirror-place@1"
const NONE = { entries: 0, members: 0, kept: 0, playWritten: 0 }

const db = () => testDb as unknown as Db

const entriesIn = (bookId: number) =>
	testDb
		.select()
		.from(schema.lorebookEntries)
		.where(eq(schema.lorebookEntries.lorebookId, bookId))
		.orderBy(asc(schema.lorebookEntries.id))
const entryNamed = async (bookId: number, title: string) => (await entriesIn(bookId)).find((e) => e.title === title)
const membersIn = (bookId: number) =>
	testDb
		.select()
		.from(schema.lorebookBindings)
		.where(eq(schema.lorebookBindings.lorebookId, bookId))
		.orderBy(asc(schema.lorebookBindings.id))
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
const redlinesOf = (sessionId: number) =>
	testDb
		.select()
		.from(schema.loreRedlines)
		.where(eq(schema.loreRedlines.sessionId, sessionId))
		.orderBy(asc(schema.loreRedlines.id))
const valuesOf = (sessionId: number) =>
	testDb
		.select()
		.from(schema.attributeValues)
		.where(eq(schema.attributeValues.sessionId, sessionId))
		.orderBy(asc(schema.attributeValues.id))
const seatsOf = (sessionId: number) =>
	testDb
		.select()
		.from(schema.sessionCharacters)
		.where(eq(schema.sessionCharacters.sessionId, sessionId))
		.orderBy(asc(schema.sessionCharacters.id))
const linesOf = (sessionId: number) =>
	testDb
		.select()
		.from(schema.sessionMessages)
		.where(eq(schema.sessionMessages.sessionId, sessionId))
		.orderBy(asc(schema.sessionMessages.id))
const rowById = async (table: any, id: number) => (await testDb.select().from(table).where(eq(table.id, id)))[0]

async function place(lorebookId: number, title: string, extra: Record<string, unknown> = {}) {
	const [row] = await testDb
		.insert(schema.lorebookEntries)
		.values({
			lorebookId,
			typeId: LOCATION_TYPE_ID,
			typeVersion: 1,
			position: ++n + 1000,
			title,
			...extra
		} as any)
		.returning()
	return row!
}

async function sessionOn(bookId: number, userId: number, extra: Record<string, unknown> = {}) {
	const [row] = await testDb
		.insert(schema.sessions)
		.values({ userId, isGroup: false, name: `Run ${++n}`, lorebookId: bookId, ...extra } as any)
		.returning()
	return row!
}

/**
 * A provided lorebook P imported from `file(opts)`, a session S reading it with its notes N, a seat for Ada
 * (who stays) and one line by Ada. `onNight`: P has a fork "Night" (year 2) and S plays on it at year 6.
 */
async function world(opts: { members?: Member[]; entries?: ReturnType<typeof entry>[]; onNight?: boolean } = {}) {
	const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
	const members = opts.members ?? [A1]
	const made = await imported(file({ members, entries: opts.entries }))
	const [night] = await testDb
		.insert(schema.lorebookBranches)
		.values({ lorebookId: made.book.id, name: "Night", forkYear: 2 })
		.returning()
	const session = await sessionOn(
		made.book.id,
		made.admin.id,
		opts.onNight ? { lorebookBranchId: night!.id, storyClockYear: 6 } : {}
	)
	const notes = await ownBookFor(testDb as any, session.id)
	const cast = await castOf(made.book.id)
	const ada = cast.get("Ada")!.binding
	await testDb.insert(schema.sessionCharacters).values({ sessionId: session.id, castMemberId: ada.id, isActive: true } as any)
	const line = await insertSessionMessageRow(testDb, session.id, {
		role: "assistant",
		content: "Hello.",
		castMemberId: ada.id
	} as any)
	return { ...made, night: night!, session, notes, ada, cast, line: line! }
}
type World = Awaited<ReturnType<typeof world>>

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
		import("$lib/server/lorebooks/ownBook"),
		import("$lib/server/pipelines/prompt/seatCards"),
		import("$lib/server/cast/memberAsRead"),
		import("$lib/server/state/entriesOnReading"),
		import("$lib/server/state/reading")
	])
	const listed = await sessionEntriesAsRead(db(), sessionId, "session", null)
	const books = await lorebooksReadBy(db(), sessionId)
	const reading = await sessionReadingOf(db(), sessionId)
	const at: Array<[number, typeof MAIN_HEAD]> = []
	if (books.attachedId != null && reading) at.push([reading.lorebookId, reading])
	if (books.ownBookId != null) at.push([books.ownBookId, books.attachedId == null ? (reading ?? MAIN_HEAD) : MAIN_HEAD])
	const e = schema.lorebookEntries
	const texts = new Map<number, unknown>()
	for (const [bookId, moment] of at) {
		const rows = await testDb.select().from(e).where(eq(e.lorebookId, bookId))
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
		entries[`${x.typeId}:${x.name}`] = { keys: x.keys, unseen: x.unseen, text: texts.get(x.entryId) ?? null }
	const seats = await seatsOf(sessionId)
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
	return { entries, seats: seated.map(project), members: memberIds.map((id) => project(asked.get(id))) }
}

/** Row counts of what a session and its notes hold that a removal must not change. */
async function counts(w: { session: { id: number }; notes: { id: number } }) {
	const scenes = await testDb.select().from(schema.scenes).where(eq(schema.scenes.lorebookId, w.notes.id))
	return {
		amendments: (await amendmentsIn(w.notes.id)).length,
		links: (await linksIn(w.notes.id)).length,
		redlines: (await redlinesOf(w.session.id)).length,
		values: (await valuesOf(w.session.id)).length,
		seats: (await seatsOf(w.session.id)).length,
		lines: (await linesOf(w.session.id)).length,
		scenes: scenes.length,
		sceneCast: scenes.length
			? (
					await testDb
						.select()
						.from(schema.sceneCharacters)
						.where(
							inArray(
								schema.sceneCharacters.sceneId,
								scenes.map((s) => s.id)
							)
						)
				).length
			: 0
	}
}

/** Every row of the tables a removal can touch, and the plugin's record, as plain data. */
async function everything(pluginId: string) {
	const tables: Record<string, any> = {
		lorebooks: schema.lorebooks,
		entries: schema.lorebookEntries,
		bindings: schema.lorebookBindings,
		amendments: schema.entryAmendments,
		links: schema.narrativeRelationships,
		redlines: schema.loreRedlines,
		values: schema.attributeValues,
		seats: schema.sessionCharacters,
		lines: schema.sessionMessages,
		versions: schema.characterVersions,
		scenes: schema.scenes,
		sceneCast: schema.sceneCharacters,
		presences: schema.castPresences,
		sessions: schema.sessions,
		characters: schema.characters
	}
	const out: Record<string, unknown> = {}
	for (const [k, t] of Object.entries(tables)) out[k] = await testDb.select().from(t).orderBy(asc(t.id))
	const [plugin] = await testDb.select().from(schema.plugins).where(eq(schema.plugins.pluginId, pluginId))
	out.provided = plugin!.provided
	return JSON.parse(JSON.stringify(out))
}

/** A copy's id: the one member of N that was not there before and overlays nothing. */
async function newMemberOf(notesId: number, before: ReadonlySet<number>) {
	const fresh = (await membersIn(notesId)).filter((m) => !before.has(m.id) && m.overlayOf == null)
	expect(fresh.length, "one new member in the notes").toBe(1)
	return fresh[0]!
}

describe("a plugin update removes the entries and cast members its file no longer ships", () => {
	test("a held amendment, a notes link, a session redline, a pack item and a place are copied into the notes; the session reads the same; a session that names nothing is untouched", async () => {
		const w = await world({ entries: [SETTING, GATE, LAMP] })
		const gate = (await entryNamed(w.book.id, "Gate"))!
		const lamp = (await entryNamed(w.book.id, "Lamp"))!
		const setting = (await entryNamed(w.book.id, "Setting"))!
		const mine = await place(w.notes.id, "Notes lore", { content: "Written in the notes." })
		const [held] = await testDb
			.insert(schema.entryAmendments)
			.values({
				lorebookId: w.notes.id,
				entryId: gate.id,
				branchId: null,
				year: null,
				month: null,
				day: null,
				sourceMessageId: w.line.id,
				base: { content: { v: "The gate creaks." } },
				fields: { content: "The gate is rusted shut." }
			} as any)
			.returning()
		await testDb.insert(schema.narrativeRelationships).values({
			lorebookId: w.notes.id,
			fromNodeId: null,
			toNodeId: null,
			fromEntryId: mine.id,
			toEntryId: gate.id,
			relationshipType: "leads to"
		} as any)
		const [redline] = await testDb
			.insert(schema.loreRedlines)
			.values({
				entryId: gate.id,
				changes: { content: { before: { v: "The gate creaks." }, after: { v: "The gate is rusted shut." } } },
				cause: "routine",
				sessionId: w.session.id
			} as any)
			.returning()
		await testDb.insert(schema.attributeValues).values([
			{
				ownerKind: "session",
				ownerId: w.session.id,
				slotId: PACK,
				value: { v: [{ entryId: lamp.id, count: 2 }, { entryId: setting.id }, "rope"] },
				sessionId: w.session.id
			},
			{
				ownerKind: "session",
				ownerId: w.session.id,
				slotId: PLACE,
				value: { v: { entryId: gate.id } },
				sessionId: w.session.id
			}
		] as any)

		// A second session on P that names none of the doomed rows.
		const quiet = await sessionOn(w.book.id, w.admin.id)
		const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
		const quietNotes = await ownBookFor(testDb as any, quiet.id)
		await place(quietNotes.id, "Quiet corner", { content: "Nothing here." })
		await testDb.insert(schema.sessionCharacters).values({ sessionId: quiet.id, castMemberId: w.ada.id, isActive: true } as any)
		await insertSessionMessageRow(testDb, quiet.id, { role: "assistant", content: "Quiet.", castMemberId: w.ada.id } as any)
		await testDb.insert(schema.loreRedlines).values({
			entryId: setting.id,
			changes: { content: { before: null, after: { v: "Still." } } },
			cause: "routine",
			sessionId: quiet.id
		} as any)
		const quietView = async () =>
			JSON.parse(
				JSON.stringify({
					session: await testDb.select().from(schema.sessions).where(eq(schema.sessions.id, quiet.id)),
					notes: await testDb.select().from(schema.lorebooks).where(eq(schema.lorebooks.id, quietNotes.id)),
					entries: await entriesIn(quietNotes.id),
					members: await membersIn(quietNotes.id),
					amendments: await amendmentsIn(quietNotes.id),
					links: await linksIn(quietNotes.id),
					redlines: await redlinesOf(quiet.id),
					values: await valuesOf(quiet.id),
					seats: await seatsOf(quiet.id),
					lines: await linesOf(quiet.id),
					scenes: await testDb.select().from(schema.scenes).where(eq(schema.scenes.sessionId, quiet.id))
				})
			)

		const before = await reads(w.session.id)
		const textOf = (name: string) =>
			(Object.entries(before.entries).find(([k]) => k.endsWith(`:${name}`))?.[1] as any)?.text
		expect(textOf("Gate")).toBe("The gate is rusted shut.")
		const counted = await counts(w)
		const quietBefore = await quietView()
		const quietReadBefore = await reads(quiet.id)

		const report = await resync(w.pluginId, file({ members: [A1], entries: [SETTING] }))

		expect(await entryNamed(w.book.id, "Gate")).toBeUndefined()
		expect(await entryNamed(w.book.id, "Lamp")).toBeUndefined()
		expect(await entryNamed(w.book.id, "Setting")).toBeDefined()
		const gateCopy = (await entryNamed(w.notes.id, "Gate"))!
		const lampCopy = (await entryNamed(w.notes.id, "Lamp"))!
		expect(gateCopy).toBeDefined()
		expect(lampCopy).toBeDefined()
		const heldAfter = (await amendmentsIn(w.notes.id)).find((a) => a.id === held!.id)
		expect(heldAfter, "the held amendment's id is unchanged").toBeDefined()
		expect(heldAfter!.entryId).toBe(gateCopy.id)
		expect(heldAfter!.fields).toEqual(held!.fields)
		expect(heldAfter!.base).toEqual(held!.base)
		const link = (await linksIn(w.notes.id)).find((l) => l.fromEntryId === mine.id)!
		expect(link.toEntryId).toBe(gateCopy.id)
		expect(link.relationshipType).toBe("leads to")
		const redlineAfter = (await redlinesOf(w.session.id)).find((r) => r.id === redline!.id)
		expect(redlineAfter, "the redline survived").toBeDefined()
		expect(redlineAfter!.entryId).toBe(gateCopy.id)
		expect(redlineAfter!.changes).toEqual(redline!.changes)
		const values = await valuesOf(w.session.id)
		expect((values.find((v) => v.slotId === PACK)!.value as any).v).toEqual([
			{ entryId: lampCopy.id, count: 2 },
			{ entryId: setting.id },
			"rope"
		])
		expect((values.find((v) => v.slotId === PLACE)!.value as any).v).toEqual({ entryId: gateCopy.id })
		expect(await reads(w.session.id)).toEqual(before)
		expect(await counts(w)).toEqual(counted)
		expect(await quietView()).toEqual(quietBefore)
		// It reads what it read, less the two entries the file dropped (it named neither, so nothing was copied for it).
		const quietRead = await reads(quiet.id)
		const stays = (r: typeof quietRead) =>
			Object.fromEntries(Object.entries(r.entries).filter(([k]) => !k.endsWith(":Gate") && !k.endsWith(":Lamp")))
		expect(stays(quietRead)).toEqual(stays(quietReadBefore))
		expect(Object.keys(quietRead.entries).filter((k) => k.endsWith(":Gate") || k.endsWith(":Lamp"))).toEqual([])
		expect(quietRead.seats).toEqual(quietReadBefore.seats)
		expect(report.removed).toEqual({ ...NONE, entries: 2 })
		expect(report.copied).toEqual({ rows: 2, sessions: 1 })
	})

	test("a seat on a removed member stays in play from the notes, card-less; earlier lines keep their speaker; the member reads the same", async () => {
		const w = await world({ members: [A1, B1] })
		const bo = w.cast.get("Bo")!.binding
		const [seat] = await testDb
			.insert(schema.sessionCharacters)
			.values({ sessionId: w.session.id, castMemberId: bo.id, isActive: true, position: 1 } as any)
			.returning()
		const earlier = await insertSessionMessageRow(testDb, w.session.id, {
			role: "assistant",
			content: "The gate is shut.",
			castMemberId: bo.id
		} as any)
		const before = await reads(w.session.id, [bo.id])
		expect(before.seats.length).toBe(2)
		const counted = await counts(w)
		const known = new Set((await membersIn(w.notes.id)).map((m) => m.id))

		const report = await resync(w.pluginId, file({ members: [A1] }))

		expect((await membersIn(w.book.id)).map((m) => m.id)).toEqual([w.ada.id])
		const copy = await newMemberOf(w.notes.id, known)
		expect(copy.characterId).toBeNull()
		const [after] = await seatsOf(w.session.id).then((rows) => rows.filter((s) => s.id === seat!.id))
		expect(after!.castMemberId).toBe(copy.id)
		expect(after!.isActive).toBe(true)
		expect(after!.removedAt).toBeNull()
		expect(after!.characterId).toBeNull()
		const lines = await linesOf(w.session.id)
		expect(lines.find((l) => l.id === earlier!.id)!.castMemberId).toBe(copy.id)
		expect(lines.find((l) => l.id === w.line.id)!.castMemberId).toBe(w.ada.id)
		expect(await reads(w.session.id, [copy.id])).toEqual(before)
		expect(await counts(w)).toEqual(counted)
		expect(report.removed).toEqual({ ...NONE, members: 1 })
		expect(report.copied).toEqual({ rows: 1, sessions: 1 })
	})

	test("a notes scene keeps its cast line for a removed member, and the notes' overlay of it becomes one character", async () => {
		const w = await world({ members: [A1, B1] })
		const bo = w.cast.get("Bo")!.binding
		await testDb.insert(schema.sessionCharacters).values({ sessionId: w.session.id, castMemberId: bo.id, isActive: true, position: 1 } as any)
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
			{ sceneId: scene!.id, bindingId: bo.id, role: "participant" },
			{ sceneId: scene!.id, bindingId: w.ada.id, role: "mentioned" }
		] as any)
		const { member: overlay } = await insertCastMember(db(), {
			lorebookId: w.notes.id,
			binding: "{{char:1}}",
			name: "Bo",
			overlayOf: bo.id
		} as any)
		await insertCharacterVersions(db(), [
			{
				castMemberId: overlay.id,
				lorebookId: w.notes.id,
				name: "Bo",
				description: "Changed by the session",
				year: 4,
				nodeState: "active",
				nodeVisibility: "normal",
				writtenBy: `run:${w.session.id}`,
				sourceSessionId: w.session.id
			} as any
		])
		const before = await reads(w.session.id)
		expect(before.seats.length).toBe(2)
		expect(before.seats.some((s: any) => s.description === "Changed by the session")).toBe(true)
		const counted = await counts(w)
		const known = new Set((await membersIn(w.notes.id)).map((m) => m.id))

		await resync(w.pluginId, file({ members: [A1] }))

		const sceneCast = await testDb.select().from(schema.sceneCharacters).where(eq(schema.sceneCharacters.sceneId, scene!.id))
		const boRole = sceneCast.find((c) => c.role === "participant")!
		expect((await membersIn(w.notes.id)).some((m) => m.id === boRole.bindingId)).toBe(true)
		expect(boRole.bindingId).not.toBe(bo.id)
		expect(sceneCast.find((c) => c.role === "mentioned")!.bindingId).toBe(w.ada.id)
		expect((await rowById(schema.scenes, scene!.id)).lorebookId).toBe(w.notes.id)
		const members = await membersIn(w.notes.id)
		expect(members.every((m) => m.overlayOf == null)).toBe(true)
		const fresh = members.filter((m) => !known.has(m.id))
		expect(fresh.length).toBeLessThanOrEqual(1)
		const carried = await testDb
			.select()
			.from(schema.characterVersions)
			.where(inArray(schema.characterVersions.castMemberId, members.map((m) => m.id)))
		expect(carried.some((v) => v.description === "Changed by the session")).toBe(true)
		expect(await reads(w.session.id)).toEqual(before)
		expect(await counts(w)).toEqual(counted)
	})

	test("a session on a forked line reads the same, and a Memory on its fork reads the same; rows after the fork are not copied", async () => {
		const w = await world({ members: [A1, B1], entries: [SETTING, GATE], onNight: true })
		const bo = w.cast.get("Bo")!.binding
		const gate = (await entryNamed(w.book.id, "Gate"))!
		await testDb.insert(schema.sessionCharacters).values({ sessionId: w.session.id, castMemberId: bo.id, isActive: true, position: 1 } as any)
		await testDb.insert(schema.loreRedlines).values({
			entryId: gate.id,
			changes: { content: { before: null, after: { v: "Glows." } } },
			cause: "routine",
			sessionId: w.session.id
		} as any)
		await testDb.insert(schema.entryAmendments).values([
			{ lorebookId: w.book.id, entryId: gate.id, branchId: null, year: 1, fields: { content: "The gate at dawn." } },
			{ lorebookId: w.book.id, entryId: gate.id, branchId: null, year: 4, fields: { content: "The gate, rebuilt on main." } }
		] as any)
		const version = (description: string, year: number, extra: Record<string, unknown> = {}) =>
			({
				castMemberId: bo.id,
				lorebookId: w.book.id,
				branchId: null,
				name: "Bo",
				description,
				year,
				nodeState: "active",
				nodeVisibility: "normal",
				writtenBy: "user",
				...extra
			}) as any
		await insertCharacterVersions(db(), [
			version("Bo early", 1),
			version("Bo, who remembers the gate", 2, {
				remembersAsOfBranchId: w.night.id,
				remembersAsOfYear: 2,
				remembersAsOfMonth: 3,
				remembersAsOfDay: 4
			}),
			version("Bo, later on main", 4)
		])
		const before = await reads(w.session.id, [bo.id])
		expect(before.members[0]!.memory).not.toBeNull()
		expect(before.members[0]!.description).toBe("Bo, who remembers the gate")
		const known = new Set((await membersIn(w.notes.id)).map((m) => m.id))

		const report = await resync(w.pluginId, file({ members: [A1], entries: [SETTING] }))

		const copy = await newMemberOf(w.notes.id, known)
		expect(await reads(w.session.id, [copy.id])).toEqual(before)
		expect((await amendmentsIn(w.notes.id)).some((a) => (a.fields as any).content === "The gate, rebuilt on main.")).toBe(false)
		const noteVersions = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.lorebookId, w.notes.id))
		expect(noteVersions.some((v) => v.description === "Bo, later on main")).toBe(false)
		const session = await rowById(schema.sessions, w.session.id)
		expect(session.lorebookId).toBe(w.book.id)
		expect(session.lorebookBranchId).toBe(w.night.id)
		expect(report.removed).toEqual({ ...NONE, entries: 1, members: 1 })
		expect(report.copied).toEqual({ rows: 2, sessions: 1 })
	})

	test("a second run with the same file writes nothing", async () => {
		const w = await world({ members: [A1, B1], entries: [SETTING, GATE] })
		const gate = (await entryNamed(w.book.id, "Gate"))!
		const bo = w.cast.get("Bo")!.binding
		await testDb.insert(schema.sessionCharacters).values({ sessionId: w.session.id, castMemberId: bo.id, isActive: true, position: 1 } as any)
		await testDb.insert(schema.loreRedlines).values({
			entryId: gate.id,
			changes: { content: { before: null, after: { v: "Rusted." } } },
			cause: "routine",
			sessionId: w.session.id
		} as any)
		const next = file({ members: [A1], entries: [SETTING] })
		const first = await resync(w.pluginId, next)
		expect(first.removed).toEqual({ ...NONE, entries: 1, members: 1 })
		const snap = await everything(w.pluginId)

		const again = await resync(w.pluginId, next)

		expect([again.imported, again.upgraded, again.reimported]).toEqual([[], [], []])
		expect(again.removed).toEqual(NONE)
		expect(again.copied).toEqual({ rows: 0, sessions: 0 })
		expect(await everything(w.pluginId)).toEqual(snap)
	})

	test("a changed file with nothing to remove copies nothing and makes no notes", async () => {
		const made = await imported(file({ members: [A1] }))
		const session = await sessionOn(made.book.id, made.admin.id)
		const books = (await testDb.select().from(schema.lorebooks)).length

		const report = await resync(made.pluginId, file({ members: [A1], description: "changed" }))

		expect(report.removed).toEqual(NONE)
		expect(report.copied).toEqual({ rows: 0, sessions: 0 })
		expect((await testDb.select().from(schema.lorebooks)).length).toBe(books)
		const [row] = await testDb.select().from(schema.sessions).where(eq(schema.sessions.id, session.id))
		expect(row!.lorebookId).toBe(made.book.id)
		const [plugin] = await testDb.select().from(schema.plugins).where(eq(schema.plugins.pluginId, made.pluginId))
		expect((plugin!.provided as any)?.removed?.world).toBeUndefined()
	})

	test("an older mark with a card-less member whose tag text differs: the file's member is made and the old one is removed, copied first when a session names it", async () => {
		const cardless = (tag: string) => {
			const parsed = JSON.parse(file({ members: [A1] }))
			const sp = parsed.extensions.serenepub
			sp.characters = []
			sp.bindings[0].characterLocalId = null
			sp.bindings[0].bindingText = tag
			return JSON.stringify(parsed)
		}
		const made = await imported(cardless("{{char:1}}"))
		const [old] = await membersIn(made.book.id)
		expect(old!.characterId).toBeNull()
		const stored = (await markOf(made.pluginId)).provided
		const { cast: _c, stats: _s, ...older } = stored
		await testDb
			.update(schema.lorebooks)
			.set({ extraJson: { ...(made.book.extraJson as object), provided: older } })
			.where(eq(schema.lorebooks.id, made.book.id))
		const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
		const session = await sessionOn(made.book.id, made.admin.id)
		const notes = await ownBookFor(testDb as any, session.id)
		const [seat] = await testDb
			.insert(schema.sessionCharacters)
			.values({ sessionId: session.id, castMemberId: old!.id, isActive: true } as any)
			.returning()

		const report = await resync(made.pluginId, cardless("{{char:9}}"))

		const members = await membersIn(made.book.id)
		expect(members.length).toBe(1)
		expect(members[0]!.id).not.toBe(old!.id)
		const cast = (await markOf(made.pluginId)).provided.cast
		expect(Object.values(cast).map((c: any) => c.binding)).toEqual([members[0]!.id])
		const [after] = (await seatsOf(session.id)).filter((s) => s.id === seat!.id)
		const copy = (await membersIn(notes.id)).find((m) => m.id === after!.castMemberId)
		expect(copy, "the seat stands on a member of the notes").toBeDefined()
		expect(copy!.characterId).toBeNull()
		expect(report.removed).toEqual({ ...NONE, members: 1 })
		expect(report.copied).toEqual({ rows: 1, sessions: 1 })
	})

	test("a history entry that dates a link also standing undated is removed without failing the update", async () => {
		const made = await imported(file({ members: [A1], entries: [SETTING, TOWER] }))
		const setting = (await entryNamed(made.book.id, "Setting"))!
		const tower = (await entryNamed(made.book.id, "Tower"))!
		const dated = await place(made.book.id, "Siege", { typeId: HISTORY_TYPE_ID })
		const link = (extra: Record<string, unknown> = {}) =>
			({
				lorebookId: made.book.id,
				fromNodeId: null,
				toNodeId: null,
				fromEntryId: setting.id,
				toEntryId: tower.id,
				relationshipType: "guards",
				...extra
			}) as any
		await testDb.insert(schema.narrativeRelationships).values([link(), link({ historyEntryId: dated.id })])

		const report = await resync(made.pluginId, file({ members: [A1], entries: [SETTING, TOWER], description: "changed" }))

		expect(await entryNamed(made.book.id, "Siege")).toBeUndefined()
		const links = await linksIn(made.book.id)
		expect(links.length).toBe(1)
		expect(links[0]!.historyEntryId).toBeNull()
		expect(report.removed).toEqual({ ...NONE, entries: 1 })
		expect(report.copied).toEqual({ rows: 0, sessions: 0 })
	})

	test("the plugin page says what an update removed and copied, and says nothing after an update that removed nothing", async () => {
		const { providedBooksOf } = await import("./providedBooks")
		const pageOf = async (pluginId: string) => {
			const [row] = await testDb.select().from(schema.plugins).where(eq(schema.plugins.pluginId, pluginId))
			return { row: row!, book: (await providedBooksOf(testDb as any, row as any)).find((b) => b.slug === "world")! }
		}
		const w = await world({ members: [A1, B1], entries: [SETTING, GATE, LAMP] })
		const gate = (await entryNamed(w.book.id, "Gate"))!
		const bo = w.cast.get("Bo")!.binding
		await testDb.insert(schema.sessionCharacters).values({ sessionId: w.session.id, castMemberId: bo.id, isActive: true, position: 1 } as any)
		await testDb.insert(schema.loreRedlines).values({
			entryId: gate.id,
			changes: { content: { before: null, after: { v: "Rusted." } } },
			cause: "routine",
			sessionId: w.session.id
		} as any)

		const first = await resync(w.pluginId, file({ members: [A1], entries: [SETTING] }))

		expect(first.removed).toEqual({ ...NONE, entries: 2, members: 1 })
		expect(first.copied).toEqual({ rows: 2, sessions: 1 })
		const said = await pageOf(w.pluginId)
		expect(said.book.removed).toBe(
			"This update removed 2 entries and 1 cast member the plugin no longer ships. 2 of them were in use, so they were copied into the notes of 1 session."
		)
		expect((said.row.provided as any).removed.world).toMatchObject({ entries: 2, members: 1, copiedRows: 2, copiedSessions: 1 })
		expect(typeof (said.row.provided as any).removed.world.at).toBe("string")

		await resync(w.pluginId, file({ members: [A1], entries: [SETTING], description: "later" }))
		const quiet = await pageOf(w.pluginId)
		expect(quiet.book.removed).toBeUndefined()
		expect((quiet.row.provided as any)?.removed?.world).toBeUndefined()

		// One entry, in use by two sessions: the singular forms.
		const v = await world({ entries: [SETTING, GATE] })
		const gate2 = (await entryNamed(v.book.id, "Gate"))!
		const other = await sessionOn(v.book.id, v.admin.id)
		const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
		await ownBookFor(testDb as any, other.id)
		for (const s of [v.session, other])
			await testDb.insert(schema.loreRedlines).values({
				entryId: gate2.id,
				changes: { content: { before: null, after: { v: "Rusted." } } },
				cause: "routine",
				sessionId: s.id
			} as any)
		const one = await resync(v.pluginId, file({ members: [A1], entries: [SETTING] }))
		expect(one.copied).toEqual({ rows: 1, sessions: 2 })
		expect((await pageOf(v.pluginId)).book.removed).toBe(
			"This update removed 1 entry the plugin no longer ships. It was in use, so it was copied into the notes of 2 sessions."
		)
	})

	test("rows play's rows inside the lorebook hang on are kept and listed; row counts of play's rows are equal before and after", async () => {
		const w = await world({ members: [A1, C1, D1], onNight: true })
		const cy = w.cast.get("Cy")!.binding
		const di = w.cast.get("Di")!.binding
		const siege = await place(w.book.id, "Siege", { typeId: HISTORY_TYPE_ID })
		const [dated] = await testDb
			.insert(schema.scenes)
			.values({
				lorebookId: w.book.id,
				sessionId: w.session.id,
				historyEntryId: siege.id,
				name: "The siege",
				channel: "main",
				selectedMessageIds: [w.line.id]
			} as any)
			.returning()
		const [cast] = await testDb
			.insert(schema.scenes)
			.values({
				lorebookId: w.book.id,
				sessionId: w.session.id,
				name: "Cy at the gate",
				channel: "main",
				selectedMessageIds: [w.line.id]
			} as any)
			.returning()
		await testDb.insert(schema.sceneCharacters).values({ sceneId: cast!.id, bindingId: cy.id, role: "participant" } as any)
		await testDb.insert(schema.castPresences).values({
			lorebookBindingId: di.id,
			lorebookId: w.book.id,
			branchId: w.night.id,
			personalPosition: 1,
			fromYear: 3
		} as any)
		const inP = async () => ({
			scenes: (await testDb.select().from(schema.scenes).where(eq(schema.scenes.lorebookId, w.book.id))).length,
			sceneCast: (
				await testDb
					.select()
					.from(schema.sceneCharacters)
					.where(inArray(schema.sceneCharacters.sceneId, [dated!.id, cast!.id]))
			).length,
			presences: (await testDb.select().from(schema.castPresences).where(eq(schema.castPresences.lorebookId, w.book.id))).length
		})
		const counted = await inP()
		const known = (await membersIn(w.book.id)).map((m) => m.id)

		const report = await resyncReport(w.pluginId, file({ members: [A1] }))

		expect(await inP()).toEqual(counted)
		expect(await entryNamed(w.book.id, "Siege")).toBeDefined()
		expect((await membersIn(w.book.id)).map((m) => m.id)).toEqual(known)
		expect(report.removed).toEqual({ ...NONE, kept: 3 })
		expect(report.copied).toEqual({ rows: 0, sessions: 0 })
		const why = "a session's play uses it"
		expect(report.problems).toHaveLength(3)
		expect(report.problems).toEqual(
			expect.arrayContaining([
				`world: kept entry 'Siege' (#${siege.id}): ${why}`,
				`world: kept cast member 'Cy' (#${cy.id}): ${why}`,
				`world: kept cast member 'Di' (#${di.id}): ${why}`
			])
		)
	})

	test("a row play wrote on the main line is left and counted, not removed", async () => {
		const made = await imported(file({ members: [A1] }))
		const rumour = await place(made.book.id, "Rumour", { sourceMessageId: 1 })
		const scribble = await place(made.book.id, "Scribble")

		const report = await resync(made.pluginId, file({ members: [A1], description: "changed" }))

		expect(await entryNamed(made.book.id, "Rumour")).toBeDefined()
		expect((await rowById(schema.lorebookEntries, rumour.id)).sourceMessageId).toBe(1)
		expect(await rowById(schema.lorebookEntries, scribble.id)).toBeUndefined()
		expect(report.removed).toEqual({ ...NONE, entries: 1, playWritten: 1 })
	})

	test("an entry and a cast member a person added by hand are removed", async () => {
		const made = await imported(file({ members: [A1] }))
		const entryRow = await place(made.book.id, "Scribble", { content: "By hand." })
		const { member } = await insertCastMember(db(), {
			lorebookId: made.book.id,
			characterId: null,
			binding: "{{char:77}}",
			name: "Zed"
		} as any)

		const report = await resync(made.pluginId, file({ members: [A1], description: "changed" }))

		expect(await rowById(schema.lorebookEntries, entryRow.id)).toBeUndefined()
		expect(await rowById(schema.lorebookBindings, member.id)).toBeUndefined()
		expect((await entryNamed(made.book.id, "Setting"))!).toBeDefined()
		expect(report.removed).toEqual({ ...NONE, entries: 1, members: 1 })
		expect(report.copied).toEqual({ rows: 0, sessions: 0 })
	})

	test("a fork's own rows on a removed entry and a removed member are copied into the notes and go with them; nothing is kept", async () => {
		const w = await world({ members: [A1, B1], entries: [SETTING, GATE], onNight: true })
		const bo = w.cast.get("Bo")!.binding
		const gate = (await entryNamed(w.book.id, "Gate"))!
		// Nothing outside the book names Bo or the Gate: only the fork's own rows do.
		await testDb.insert(schema.entryAmendments).values({
			lorebookId: w.book.id,
			entryId: gate.id,
			branchId: w.night.id,
			year: 3,
			fields: { content: "The gate at night." }
		} as any)
		await insertCharacterVersions(db(), [
			{
				castMemberId: bo.id,
				lorebookId: w.book.id,
				branchId: w.night.id,
				name: "Bo",
				description: "Bo by night",
				year: 3,
				nodeState: "active",
				nodeVisibility: "normal",
				writtenBy: "user"
			} as any
		])
		await testDb.insert(schema.castAmendments).values({
			lorebookBindingId: bo.id,
			lorebookId: w.book.id,
			branchId: w.night.id,
			year: 4,
			fields: { summary: "Bo, out late." }
		} as any)
		await testDb.insert(schema.attributeValues).values({
			ownerKind: "cast_member",
			ownerId: bo.id,
			slotId: RANK,
			value: { v: 7 },
			branchId: w.night.id
		} as any)
		const before = await reads(w.session.id, [bo.id])
		expect(Object.values(before.entries).some((x: any) => x.text === "The gate at night.")).toBe(true)
		expect(before.members[0]!.description).toBe("Bo by night")
		const known = new Set((await membersIn(w.notes.id)).map((m) => m.id))

		const report = await resyncReport(w.pluginId, file({ members: [A1], entries: [SETTING] }))

		expect(report.problems).toEqual([])
		expect(report.copied).toEqual({ rows: 2, sessions: 1 })
		expect(report.removed).toEqual({ ...NONE, entries: 1, members: 1 })
		expect(await rowById(schema.lorebookEntries, gate.id)).toBeUndefined()
		expect(await rowById(schema.lorebookBindings, bo.id)).toBeUndefined()
		expect((await amendmentsIn(w.book.id)).filter((a) => a.entryId === gate.id)).toEqual([])
		const copy = await newMemberOf(w.notes.id, known)
		expect(await entryNamed(w.notes.id, "Gate")).toBeDefined()
		expect(await reads(w.session.id, [copy.id])).toEqual(before)
		const noteValues = await testDb
			.select()
			.from(schema.attributeValues)
			.where(and(eq(schema.attributeValues.ownerKind, "cast_member"), eq(schema.attributeValues.ownerId, copy.id)))
		expect(noteValues.map((v) => v.value)).toEqual([{ v: 7 }])
	})

	test("an entry in the notes filed under a removed entry is filed under the copy; the removed entry is deleted", async () => {
		const w = await world({ entries: [SETTING, GATE] })
		const gate = (await entryNamed(w.book.id, "Gate"))!
		const under = await place(w.notes.id, "Under the gate", { anchorEntryId: gate.id, content: "Moss." })

		const report = await resync(w.pluginId, file({ members: [A1], entries: [SETTING] }))

		expect(report.removed).toEqual({ ...NONE, entries: 1 })
		expect(await rowById(schema.lorebookEntries, gate.id)).toBeUndefined()
		const filed = await rowById(schema.lorebookEntries, under.id)
		expect(filed).toBeDefined()
		const copy = await entryNamed(w.notes.id, "Gate")
		expect(copy).toBeDefined()
		expect(filed.anchorEntryId).toBe(copy!.id)
	})

	test("a tie on a fork keeps its removed member, one line in the report and one in the log", async () => {
		const w = await world({ members: [A1, B1], onNight: true })
		const bo = w.cast.get("Bo")!.binding
		const setting = (await entryNamed(w.book.id, "Setting"))!
		await testDb.insert(schema.narrativeRelationships).values({
			lorebookId: w.book.id,
			branchId: w.night.id,
			fromNodeId: bo.id,
			toNodeId: null,
			fromEntryId: null,
			toEntryId: setting.id,
			relationshipType: "guards"
		} as any)
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
		const report = await resyncReport(w.pluginId, file({ members: [A1] }))

		const line = `world: kept cast member 'Bo' (#${bo.id}): a session's play uses it`
		expect(report.problems).toEqual([line])
		expect(report.removed).toEqual({ ...NONE, kept: 1 })
		expect(await rowById(schema.lorebookBindings, bo.id)).toBeDefined()
		expect(warn).toHaveBeenCalledTimes(1)
		expect(warn).toHaveBeenCalledWith(`[plugins] '${w.pluginId}' provided book ${line}`)
		warn.mockRestore()
	})

	test("a session that names a removed member only in a widget's picked members, or only in a change's speaker, has it copied; nothing is kept", async () => {
		const w = await world({ members: [A1, B1] })
		const bo = w.cast.get("Bo")!.binding
		const viaWidget = w.session
		const viaChange = await sessionOn(w.book.id, w.admin.id)
		await testDb.insert(schema.widgetSettings).values({
			sessionId: viaWidget.id,
			userId: w.admin.id,
			widgetInstanceId: "pick",
			values: { pickMembers: [`seated-member:${bo.id}`] }
		} as any)
		await testDb.insert(schema.sessionChanges).values({
			sessionId: viaChange.id,
			event: "spoke",
			payload: { speaker: `seated-member:${bo.id}` }
		} as any)
		const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
		const changeNotes = await ownBookFor(testDb as any, viaChange.id)

		const report = await resync(w.pluginId, file({ members: [A1] }))

		expect(report.removed).toEqual({ ...NONE, members: 1 })
		expect(report.copied.sessions).toBe(2)
		expect(await rowById(schema.lorebookBindings, bo.id)).toBeUndefined()
		for (const notesId of [w.notes.id, changeNotes.id])
			expect((await membersIn(notesId)).some((m) => m.overlayOf == null && m.name === "Bo")).toBe(true)
	})

	test("a presence on the main line goes with its removed member; nothing is kept", async () => {
		const w = await world({ members: [A1, B1] })
		const bo = w.cast.get("Bo")!.binding
		await testDb.insert(schema.castPresences).values({
			lorebookBindingId: bo.id,
			lorebookId: w.book.id,
			branchId: null,
			personalPosition: 1,
			fromYear: 3
		} as any)

		const report = await resync(w.pluginId, file({ members: [A1] }))

		expect(report.removed).toEqual({ ...NONE, members: 1 })
		expect(await rowById(schema.lorebookBindings, bo.id)).toBeUndefined()
		expect(await testDb.select().from(schema.castPresences).where(eq(schema.castPresences.lorebookBindingId, bo.id))).toEqual([])
	})

	test("an amendment on a fork for a shipped entry, dated by a removed history entry, keeps the history entry and its date", async () => {
		const w = await world({ entries: [SETTING], onNight: true })
		const setting = (await entryNamed(w.book.id, "Setting"))!
		const siege = await place(w.book.id, "Siege", { typeId: HISTORY_TYPE_ID })
		const [amendment] = await testDb
			.insert(schema.entryAmendments)
			.values({
				lorebookId: w.book.id,
				entryId: setting.id,
				branchId: w.night.id,
				year: 3,
				fields: { content: "A place, besieged." },
				historyEntryId: siege.id
			} as any)
			.returning()

		const report = await resyncReport(w.pluginId, file({ members: [A1], entries: [SETTING], description: "changed" }))

		expect(report.problems).toEqual([`world: kept entry 'Siege' (#${siege.id}): a session's play uses it`])
		expect(report.removed).toEqual({ ...NONE, kept: 1 })
		expect(await rowById(schema.lorebookEntries, siege.id)).toBeDefined()
		expect((await rowById(schema.entryAmendments, amendment!.id)).historyEntryId).toBe(siege.id)
	})
})
