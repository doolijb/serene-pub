/**
 * 🚧 Switching the **Timeline** on through `lorebooks:update` dates the
 * lorebook's forks that have no fork date (and those of the notes that follow
 * its switch) in the same save, and the reply says how many (`forksDated`).
 * Switching off, and a save that does not send the switch, touch no fork.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { HISTORY_TYPE_ID } from "$lib/shared/entries/types"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return testDbModule(await createTestDb())
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-lorebooksTimelineForks-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

let n = 0
const quiet = (async () => {}) as any
const as = (id: number) => ({ user: { id } }) as any

async function person() {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	return createTestUser(testDb, `lb-timeline-forks-${++n}`)
}

async function book(userId: number, values: Partial<typeof schema.lorebooks.$inferInsert> = {}) {
	const [row] = await testDb
		.insert(schema.lorebooks)
		.values({ userId, name: `Codex ${++n}`, ...values })
		.returning()
	return row!
}

async function fork(lorebookId: number) {
	const [row] = await testDb
		.insert(schema.lorebookBranches)
		.values({ lorebookId, name: `Line ${++n}` })
		.returning()
	return row!
}

async function stored(id: number) {
	const [row] = await testDb
		.select()
		.from(schema.lorebookBranches)
		.where(eq(schema.lorebookBranches.id, id))
	return row!
}

async function datedHistory(lorebookId: number, year: number) {
	await testDb.insert(schema.lorebookEntries).values({
		lorebookId,
		typeId: HISTORY_TYPE_ID,
		typeVersion: 1,
		position: ++n,
		title: null,
		content: "…",
		fields: { year },
		branchId: null
	})
}

async function save(userId: number, id: number, extra: Record<string, unknown>) {
	const { lorebooksUpdateHandler } = await import("./lorebooks")
	return lorebooksUpdateHandler.handler(as(userId), { lorebook: { id }, ...extra } as any, quiet)
}

describe("switching the Timeline on dates the forks", () => {
	test("a dateless fork of a book with something dated is dated, and counted", async () => {
		const me = await person()
		const codex = await book(me.id, { timelineEnabled: false })
		await datedHistory(codex.id, 9)
		const line = await fork(codex.id)
		const res = await save(me.id, codex.id, { timelineEnabled: true })
		expect(res.forksDated).toEqual({ dated: 1, left: 0 })
		expect((await stored(line.id)).forkYear).toBe(9)
	})

	test("a fork with nothing dated on the line it left stays dateless and is counted as left", async () => {
		const me = await person()
		const codex = await book(me.id, { timelineEnabled: false })
		const line = await fork(codex.id)
		const res = await save(me.id, codex.id, { timelineEnabled: true })
		expect(res.forksDated).toEqual({ dated: 0, left: 1 })
		expect((await stored(line.id)).forkYear).toBeNull()
	})

	test("switching off calls nothing and changes no fork", async () => {
		const me = await person()
		const codex = await book(me.id, { timelineEnabled: true })
		await datedHistory(codex.id, 9)
		const line = await fork(codex.id)
		const res = await save(me.id, codex.id, { timelineEnabled: false })
		expect(res.forksDated).toBeUndefined()
		expect((await stored(line.id)).forkYear).toBeNull()
	})

	test("a save that does not send the switch returns no forksDated", async () => {
		const me = await person()
		const codex = await book(me.id, { timelineEnabled: true })
		await datedHistory(codex.id, 9)
		const line = await fork(codex.id)
		const res = await save(me.id, codex.id, { lorebook: { id: codex.id, name: "Renamed" } })
		expect(res.forksDated).toBeUndefined()
		expect((await stored(line.id)).forkYear).toBeNull()
	})

	test("notes over the book are dated in the same save and counted", async () => {
		const me = await person()
		const codex = await book(me.id, { timelineEnabled: false })
		await datedHistory(codex.id, 9)
		const ownLine = await fork(codex.id)
		const [s] = await testDb
			.insert(schema.sessions)
			.values({ userId: me.id, isGroup: false, name: `Run ${++n}`, lorebookId: codex.id })
			.returning()
		const notes = await book(me.id, { sessionId: s!.id, overlayOf: codex.id, timelineEnabled: false })
		await datedHistory(notes.id, 4)
		const notesLine = await fork(notes.id)
		const res = await save(me.id, codex.id, { timelineEnabled: true })
		expect(res.forksDated).toEqual({ dated: 2, left: 0 })
		expect((await stored(ownLine.id)).forkYear).toBe(9)
		expect((await stored(notesLine.id)).forkYear).toBe(4)
	})
})
