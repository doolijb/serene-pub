/**
 * Forks on a plugin-provided lorebook are dated like any other fork: the boot
 * pass writes `lorebook_branches` only, so every provided row is byte-identical
 * after, and a sync of the same version changes nothing. A newer version whose
 * calendar the fork's date does not fit counts the fork date as a dated row.
 */

import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import { eq } from "drizzle-orm"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	return { db: await createTestDb() }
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
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-fork-dates-provided-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const db = () => testDb as unknown as Db
let n = 0

const entry = (id: number, name: string, content: string) => ({
	id,
	name,
	comment: name,
	keys: [name.toLowerCase()],
	content,
	enabled: true,
	extensions: {}
})
const bookFile = (name: string, content: string, storyTime?: unknown) =>
	JSON.stringify({
		name,
		description: "",
		entries: [entry(1, "Dragon", content), entry(2, "Elf", content)],
		...(storyTime ? { extensions: { serenepub: { storyTime } } } : {})
	})

async function putFile(pluginId: string, version: string, text: string) {
	const { pluginPackageDirOf } = await import("$lib/server/plugins/packageDir")
	const dir = path.join(dataDir, pluginPackageDirOf(pluginId, version), "assets/books")
	await fs.mkdir(dir, { recursive: true })
	await fs.writeFile(path.join(dir, "world.lorebook.json"), text)
}

/** A plugin on and approved, its version-1 book imported. */
async function importedBook() {
	const { syncProvidedBooks } = await import("$lib/server/plugins/providedBooks")
	const { declaredPermissions, reviewMarks } = await import("$lib/server/plugins/permissions")
	const { markedBook } = await import("$lib/server/plugins/providedMarks")
	const k = ++n
	const pluginId = `acme.forkdates${k}`
	const [admin] = await testDb
		.insert(schema.users)
		.values({ username: `fork-dates-provided-admin-${k}`, isAdmin: true })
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
		enabled: true,
		enabledBy: admin.id,
		manifest,
		adminDenied: reviewMarks(declaredPermissions(manifest))
	} as any)
	await putFile(pluginId, "0.1.0", bookFile(`World ${k}`, "v1"))
	await syncProvidedBooks(db(), pluginId)
	const books = await testDb.select().from(schema.lorebooks)
	const book = books.find((b) => markedBook(b.extraJson, b.uuid)?.plugin === pluginId)!
	return { pluginId, book, sync: () => syncProvidedBooks(db(), pluginId) }
}

/** Every row the provided sync owns, plus the plugin row: what must stay byte-identical. */
async function providedRows(pluginId: string, bookId: number) {
	const [lorebook] = await testDb.select().from(schema.lorebooks).where(eq(schema.lorebooks.id, bookId))
	const entries = await testDb
		.select()
		.from(schema.lorebookEntries)
		.where(eq(schema.lorebookEntries.lorebookId, bookId))
		.orderBy(schema.lorebookEntries.id)
	const [plugin] = await testDb.select().from(schema.plugins).where(eq(schema.plugins.pluginId, pluginId))
	return { lorebook, entries, plugin }
}

const branchesOf = (bookId: number) =>
	testDb
		.select()
		.from(schema.lorebookBranches)
		.where(eq(schema.lorebookBranches.lorebookId, bookId))
		.orderBy(schema.lorebookBranches.id)

describe("forks on a plugin-provided lorebook", () => {
	test("a dateless fork is dated; provided rows are byte-identical; a sync of the same version changes nothing", async () => {
		const { dateDatelessForksAtBoot } = await import("./forkDatesPass")
		const { pluginId, book, sync } = await importedBook()
		await testDb.update(schema.lorebooks).set({ storyClockYear: 50 }).where(eq(schema.lorebooks.id, book.id))
		const [fork] = await testDb
			.insert(schema.lorebookBranches)
			.values({ lorebookId: book.id, name: "A fork" } as any)
			.returning()
		const before = await providedRows(pluginId, book.id)

		const report = await dateDatelessForksAtBoot(db())
		expect(report.dated).toBe(1)
		expect((await branchesOf(book.id))[0]).toMatchObject({
			id: fork.id,
			forkYear: 50,
			forkMonth: null,
			forkDay: null
		})
		expect(await providedRows(pluginId, book.id)).toEqual(before)

		const branches = await branchesOf(book.id)
		const synced = await sync()
		expect([synced.imported, synced.upgraded, synced.reimported]).toEqual([[], [], []])
		expect(await providedRows(pluginId, book.id)).toEqual(before)
		expect(await branchesOf(book.id)).toEqual(branches)
		expect((await dateDatelessForksAtBoot(db())).dated).toBe(0)
		expect(await branchesOf(book.id)).toEqual(branches)
	})

	test("a newer version whose calendar the fork's date does not fit: the calendar is left out, the fork keeps its date", async () => {
		const { pluginId, book, sync } = await importedBook()
		const [fork] = await testDb
			.insert(schema.lorebookBranches)
			.values({ lorebookId: book.id, name: "A fork", forkYear: 2, forkMonth: 5, forkDay: 3 } as any)
			.returning()
		const oneMonth = { months: [{ name: "Thaw", days: 30 }] }
		await putFile(pluginId, "0.2.0", bookFile(book.name, "v2", { calendar: oneMonth }))
		await testDb.update(schema.plugins).set({ version: "0.2.0" }).where(eq(schema.plugins.pluginId, pluginId))
		const report = await sync()
		expect(report.upgraded).toEqual(["world"])
		const [after] = await testDb.select().from(schema.lorebooks).where(eq(schema.lorebooks.id, book.id))
		expect(after.storyCalendar).toBeNull()
		expect((await branchesOf(book.id))[0]).toMatchObject({
			id: fork.id,
			forkYear: 2,
			forkMonth: 5,
			forkDay: 3
		})
	})
})
