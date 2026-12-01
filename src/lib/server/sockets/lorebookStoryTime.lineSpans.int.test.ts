/**
 * `lorebooks:lineSpans` — each line's dated points and the asker's own
 * sessions on it.
 *
 * Read by whoever may read the book (owner, share recipient, administrator, a
 * live provided book's reader); a session's notes only by that session's
 * owner. One point per distinct date among the line's own rows, oldest first,
 * the latest kept under the whole-reply cap; none with the timeline off.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import {
	isGatedEvent,
	scopeOfPayload,
	SCOPED_EVENTS
} from "$lib/shared/sockets/interest"
import { HISTORY_TYPE_ID, WORLD_LORE_TYPE_ID } from "$lib/shared/entries/types"
import { LOREBOOK_NOT_FOUND } from "$lib/server/utils/ownedBook"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})

let testDb: TestDb
let dataDir: string
let n = 0
/** Entries of one type in one book take distinct positions. */
let slot = 0

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-linespans-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const asUser = (userId: number, isAdmin = false) =>
	({ user: { id: userId, isAdmin }, io: {} }) as any

function recorder() {
	const emitted: Array<[string, any]> = []
	return {
		emitted,
		emit: (event: string, data: any) => {
			emitted.push([event, data])
		}
	}
}

async function member(tag: string, isAdmin = false) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const user = await createTestUser(testDb, `spans-${tag}-${++n}`)
	return user
}

async function book(userId: number, extra: Record<string, unknown> = {}) {
	const [row] = await testDb
		.insert(schema.lorebooks)
		.values({ userId, name: `Spans ${++n}`, ...extra } as any)
		.returning()
	return row!
}

async function branch(lorebookId: number, name: string) {
	const [row] = await testDb
		.insert(schema.lorebookBranches)
		.values({ lorebookId, name })
		.returning()
	return row!
}

type Date3 = { year: number; month?: number | null; day?: number | null }

/** History entries, in bulk, on a line (null is main). */
async function history(
	lorebookId: number,
	branchId: number | null,
	dates: Date3[],
	title: (i: number) => string | null = (i) => `Event ${i}`
) {
	const rows = await testDb
		.insert(schema.lorebookEntries)
		.values(
			dates.map((d, i) => ({
				lorebookId,
				branchId,
				typeId: HISTORY_TYPE_ID,
				typeVersion: 1,
				position: ++slot,
				title: title(i),
				fields: {
					year: d.year,
					month: d.month ?? null,
					day: d.day ?? null
				}
			})) as any
		)
		.returning()
	return rows
}

async function worldEntry(lorebookId: number, title: string) {
	const [row] = await testDb
		.insert(schema.lorebookEntries)
		.values({
			lorebookId,
			typeId: WORLD_LORE_TYPE_ID,
			typeVersion: 1,
			position: ++slot,
			title
		} as any)
		.returning()
	return row!
}

async function amend(
	lorebookId: number,
	entryId: number,
	branchId: number | null,
	date: Date3,
	base: unknown = null
) {
	await testDb.insert(schema.entryAmendments).values({
		lorebookId,
		entryId,
		branchId,
		year: date.year,
		month: date.month ?? null,
		day: date.day ?? null,
		base
	} as any)
}

async function version(
	lorebookId: number,
	branchId: number | null,
	date: Date3,
	name = "Mara"
) {
	const { insertCastMember } = await import("$lib/server/characters/versions")
	const { member: cast } = await insertCastMember(
		testDb as any,
		{
			lorebookId,
			binding: `{{char:${++n}}}`,
			name
		} as any
	)
	await testDb.insert(schema.characterVersions).values({
		castMemberId: cast.id,
		lorebookId,
		branchId,
		writeOrder: 1000 + ++slot,
		year: date.year,
		month: date.month ?? null,
		day: date.day ?? null,
		nodeState: cast.nodeState,
		nodeVisibility: cast.nodeVisibility
	} as any)
}

async function session(userId: number, values: Record<string, unknown> = {}) {
	const [row] = await testDb
		.insert(schema.sessions)
		.values({
			userId,
			name: `Table ${++n}`,
			isGroup: false,
			...values
		} as any)
		.returning()
	return row!
}

async function read(userId: number, lorebookId: number, isAdmin = false) {
	const { lorebookLineSpansHandler } = await import("./lorebookStoryTime")
	const rec = recorder()
	let error: any
	const res = await lorebookLineSpansHandler
		.handler(asUser(userId, isAdmin), { lorebookId }, rec.emit)
		.catch((e: unknown) => {
			error = e
		})
	return { res: res as any, error, rec }
}

describe("lorebooks:lineSpans", () => {
	test("the owner reads each line's points from all three sources", async () => {
		const owner = await member("owner")
		const b = await book(owner.id)
		const ember = await branch(b.id, "Ember")
		const cinder = await branch(b.id, "Cinder")

		// Main: two history entries on one date (lowest id labels it), one
		// partial date, an amendment sharing a history date, a version alone.
		await history(
			b.id,
			null,
			[
				{ year: 5, month: 2, day: 3 },
				{ year: 5, month: 2, day: 3 },
				{ year: 5 }
			],
			(i) => (i === 1 ? null : `Event ${i}`)
		)
		const tower = await worldEntry(b.id, "The tower")
		await amend(b.id, tower.id, null, { year: 5, month: 2, day: 3 })
		await amend(b.id, tower.id, null, { year: 2, month: 1, day: 1 })
		await version(b.id, null, { year: 9, month: 4, day: 4 }, "Mara")
		// An amendment and a version on one date: the amendment names it.
		await amend(b.id, tower.id, null, { year: 7, month: 7, day: 7 })
		await version(b.id, null, { year: 7, month: 7, day: 7 }, "Ivo")
		// A held amendment and an undated history entry are not points.
		await amend(b.id, tower.id, null, { year: 1 }, { name: null })
		await history(b.id, null, [{ year: null as any }])
		// A branch's own rows are its own.
		await history(b.id, ember.id, [{ year: 6 }], () => "On Ember")

		const { res, rec } = await read(owner.id, b.id)
		expect(res.lorebookId).toBe(b.id)
		expect(res.lines.map((l: any) => l.id)).toEqual([
			null,
			ember.id,
			cinder.id
		])
		const [main, onEmber, onCinder] = res.lines
		expect(main.points).toEqual([
			{
				year: 2,
				month: 1,
				day: 1,
				kind: "amendment",
				label: "Amendment to “The tower”"
			},
			{
				year: 5,
				month: null,
				day: null,
				kind: "history",
				label: "Event 2"
			},
			{ year: 5, month: 2, day: 3, kind: "history", label: "Event 0" },
			{
				year: 7,
				month: 7,
				day: 7,
				kind: "amendment",
				label: "Amendment to “The tower”"
			},
			{
				year: 9,
				month: 4,
				day: 4,
				kind: "version",
				label: "Amendment to Mara"
			}
		])
		expect(main.pointCount).toBe(5)
		expect(onEmber.points).toEqual([
			{
				year: 6,
				month: null,
				day: null,
				kind: "history",
				label: "On Ember"
			}
		])
		expect(onEmber.pointCount).toBe(1)
		expect(onCinder).toEqual({
			id: cinder.id,
			points: [],
			pointCount: 0,
			sessions: []
		})

		expect(SCOPED_EVENTS.has("lorebooks:lineSpans")).toBe(true)
		expect(scopeOfPayload("lorebooks:lineSpans", res)).toBe(String(b.id))
		expect(isGatedEvent("lorebooks:lineSpans")).toBe(true)
		expect(rec.emitted.map(([e]) => e)).toEqual(["lorebooks:lineSpans"])
	}, 60_000)

	test("a share recipient reads, and an administrator reads", async () => {
		const owner = await member("owner")
		const nia = await member("nia")
		const admin = await member("admin")
		const b = await book(owner.id)
		await testDb
			.insert(schema.lorebookShares)
			.values({ lorebookId: b.id, userId: nia.id })
		await history(b.id, null, [{ year: 3 }])
		const shared = await read(nia.id, b.id)
		expect(shared.error).toBeUndefined()
		expect(shared.res.lines[0].pointCount).toBe(1)
		const admins = await read(admin.id, b.id, true)
		expect(admins.error).toBeUndefined()
		expect(admins.res.lines[0].pointCount).toBe(1)
	}, 60_000)

	test("a stranger and a session guest are refused, and nothing leaks", async () => {
		const owner = await member("owner")
		const stranger = await member("stranger")
		const guest = await member("guest")
		const b = await book(owner.id)
		await history(b.id, null, [{ year: 3 }], () => "Secret title")
		const s = await session(owner.id, { lorebookId: b.id, isGroup: true })
		await testDb
			.insert(schema.sessionGuests)
			.values({ sessionId: s.id, userId: guest.id, isPlayer: true })
		for (const who of [stranger, guest]) {
			const out = await read(who.id, b.id)
			expect(out.error?.message).toBe(LOREBOOK_NOT_FOUND)
			expect(out.res).toBeUndefined()
			expect(out.rec.emitted.map(([e]) => e)).toEqual([
				"lorebooks:lineSpans:error"
			])
			expect(JSON.stringify(out.rec.emitted)).not.toContain(
				"Secret title"
			)
		}
	}, 60_000)

	test("a session's notes are read by the session's owner, not an administrator", async () => {
		const owner = await member("owner")
		const admin = await member("admin")
		const s = await session(owner.id)
		const notes = await book(owner.id, { sessionId: s.id })
		const mine = await read(owner.id, notes.id)
		expect(mine.error).toBeUndefined()
		expect(mine.res.lines[0].sessions).toEqual([{ id: s.id, name: s.name }])
		const admins = await read(admin.id, notes.id, true)
		expect(admins.error?.message).toBe(LOREBOOK_NOT_FOUND)
		expect(admins.res).toBeUndefined()
	}, 60_000)

	test("a live provided lorebook's reader may read", async () => {
		const owner = await member("owner")
		const reader = await member("reader")
		const pluginId = `acme.spans${++n}`
		await testDb.insert(schema.plugins).values({
			pluginId,
			name: pluginId,
			version: "0.1.0",
			bundleSource: "",
			bundleHash: "x",
			enabled: true,
			manifest: {},
			adminDenied: []
		} as any)
		const uuid = crypto.randomUUID()
		const b = await book(owner.id, {
			uuid,
			extraJson: {
				provided: {
					plugin: pluginId,
					slug: "world",
					version: "0.1.0",
					sha256: "x",
					uuid,
					entries: {}
				}
			}
		})
		await history(b.id, null, [{ year: 4 }])
		const out = await read(reader.id, b.id)
		expect(out.error).toBeUndefined()
		expect(out.res.lines[0].pointCount).toBe(1)
	}, 60_000)

	test("only the asker's own sessions come, each on its own line", async () => {
		const owner = await member("owner")
		const nia = await member("nia")
		const b = await book(owner.id)
		await testDb
			.insert(schema.lorebookShares)
			.values({ lorebookId: b.id, userId: nia.id })
		const ember = await branch(b.id, "Ember")
		const otherBook = await book(owner.id)
		const otherBranch = await branch(otherBook.id, "Elsewhere")
		const onMain = await session(owner.id, { lorebookId: b.id, name: null })
		const onEmber = await session(owner.id, {
			lorebookId: b.id,
			lorebookBranchId: ember.id
		})
		await session(nia.id, { lorebookId: b.id })
		await session(owner.id, {
			lorebookId: b.id,
			lorebookBranchId: otherBranch.id
		})
		await session(owner.id, { lorebookId: otherBook.id })
		const out = await read(owner.id, b.id)
		expect(out.res.lines[0].sessions).toEqual([
			{ id: onMain.id, name: null }
		])
		expect(out.res.lines[1].sessions).toEqual([
			{ id: onEmber.id, name: onEmber.name }
		])
		const theirs = await read(nia.id, b.id)
		expect(theirs.res.lines.flatMap((l: any) => l.sessions).length).toBe(1)
	}, 60_000)

	test("the whole-reply cap keeps each line's latest points", async () => {
		const owner = await member("owner")
		const b = await book(owner.id)
		const lines = [
			null,
			...(
				await Promise.all(
					[1, 2, 3, 4, 5].map((i) => branch(b.id, `L${i}`))
				)
			).map((x) => x.id)
		]
		const dates = Array.from({ length: 250 }, (_, i) => ({ year: i + 1 }))
		for (const id of lines) await history(b.id, id, dates)
		const out = await read(owner.id, b.id)
		const per = Math.floor(1000 / 6)
		let total = 0
		for (const line of out.res.lines) {
			expect(line.pointCount).toBe(250)
			expect(line.points).toHaveLength(per)
			const years = line.points.map((p: any) => p.year)
			expect(years[0]).toBe(250 - per + 1)
			expect(years[years.length - 1]).toBe(250)
			expect(years).toEqual([...years].sort((a, b) => a - b))
			total += line.points.length
		}
		expect(total).toBeLessThanOrEqual(1000)

		const single = await book(owner.id)
		await history(single.id, null, dates)
		const one = await read(owner.id, single.id)
		expect(one.res.lines).toHaveLength(1)
		expect(one.res.lines[0].points).toHaveLength(200)
		expect(one.res.lines[0].points[0].year).toBe(51)
		expect(one.res.lines[0].pointCount).toBe(250)
	}, 60_000)

	test("the caps bound the query: the database returns no more than the caps", async () => {
		const owner = await member("owner")
		const b = await book(owner.id)
		const lines = [
			null,
			...(
				await Promise.all([1, 2].map((i) => branch(b.id, `C${i}`)))
			).map((x) => x.id)
		]
		const tower = await worldEntry(b.id, "The tower")
		for (const id of lines) {
			// 400 distinct dates per line over the three sources, with repeats.
			await history(
				b.id,
				id,
				Array.from({ length: 150 }, (_, i) => ({ year: i + 1 }))
			)
			for (let i = 150; i < 300; i++)
				await amend(b.id, tower.id, id, { year: i + 1 })
			for (let i = 300; i < 400; i++)
				await version(b.id, id, { year: i + 1 })
			await history(b.id, id, [{ year: 1 }, { year: 160 }, { year: 399 }])
			await amend(b.id, tower.id, id, { year: 1 })
		}
		const {
			lineSpanRows,
			LINE_SPAN_POINTS_PER_LINE,
			LINE_SPAN_POINTS_PER_REPLY
		} = await import("./lorebookStoryTime")
		const per = Math.min(
			LINE_SPAN_POINTS_PER_LINE,
			Math.floor(LINE_SPAN_POINTS_PER_REPLY / 3)
		)
		const rows = await lineSpanRows(b.id, lines, per)
		expect(rows).toHaveLength(per * 3)
		expect(rows.every((r) => r.pointCount === 400)).toBe(true)
		expect(Math.min(...rows.map((r) => r.year))).toBe(400 - per + 1)

		const out = await read(owner.id, b.id)
		for (const line of out.res.lines) {
			expect(line.pointCount).toBe(400)
			expect(line.points).toHaveLength(per)
			expect(line.points[line.points.length - 1].year).toBe(400)
		}
		// Year 1 is held by a history entry and an amendment: history names it.
		const lowest = await lineSpanRows(b.id, [null], 400)
		expect(lowest.find((r) => r.year === 1)?.rank).toBe(0)
		expect(lowest.find((r) => r.year === 200)?.rank).toBe(1)
		expect(lowest.find((r) => r.year === 350)?.rank).toBe(2)
	}, 120_000)

	test("with the timeline off there are no points, and sessions still come", async () => {
		const owner = await member("owner")
		const b = await book(owner.id, { timelineEnabled: false })
		await history(b.id, null, [{ year: 3 }])
		const s = await session(owner.id, { lorebookId: b.id })
		const out = await read(owner.id, b.id)
		expect(out.res.lines).toEqual([
			{
				id: null,
				points: [],
				pointCount: 0,
				sessions: [{ id: s.id, name: s.name }]
			}
		])
	}, 60_000)
})
