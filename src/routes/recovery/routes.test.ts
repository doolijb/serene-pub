/**
 * The recovery routes end to end, minus the part that moves a database.
 *
 * What is asserted here is the shape of the surface rather than the filesystem
 * work behind it — `db/recovery.int.test.ts` does that against a genuinely
 * broken 36 MB directory. These are the properties that live in the handlers
 * and nowhere else:
 *
 * - a first POST **performs nothing**, and says what a second one would do;
 * - a token is spent once, so a browser's "confirm form resubmission" cannot
 *   run a restore twice;
 * - the page never reaches a peer the address rule excludes, whatever the
 *   database state;
 * - and a request that names something that is not there gets a page saying so
 *   rather than a stack trace.
 *
 * Nothing here restores or starts fresh. Those move the data directory this
 * test process is pointed at, which is the same one every other file in this
 * worker is using.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import fs from "node:fs"
import path from "node:path"
import type { RequestEvent } from "@sveltejs/kit"

const databaseState = vi.hoisted(() => ({ value: { ok: false } as any }))

vi.mock("$lib/server/startup", () => ({
	getDatabaseState: () => databaseState.value,
	restartAfterRecovery: async () => ({ ok: true })
}))

import { GET } from "./+server"
import { POST as postDeleteBackup } from "./delete-backup/+server"
import { POST as postRestore } from "./restore/+server"
import { POST as postFresh } from "./fresh/+server"
import { POST as postDeleteBroken } from "./delete-broken/+server"
import { FIXTURES } from "$lib/server/attic/testFixture"
import { clearConfirmTokens } from "./guard"
import { recoveryPaths } from "$lib/server/db/recovery"

const paths = recoveryPaths()
const BACKUP = "serene-pub-0.5.9-2026-02-02T00-00-00.tgz"

function event(
	url: string,
	options: { address?: string; form?: Record<string, string> } = {}
): RequestEvent {
	const form = new FormData()
	for (const [key, value] of Object.entries(options.form ?? {}))
		form.set(key, value)
	return {
		url: new URL(`http://localhost:3000${url}`),
		platform: {
			req: { socket: { remoteAddress: options.address ?? "127.0.0.1" } }
		},
		getClientAddress: () => options.address ?? "127.0.0.1",
		request: { formData: async () => form } as unknown as Request
	} as unknown as RequestEvent
}

beforeEach(() => {
	databaseState.value = { ok: false }
	clearConfirmTokens()
	fs.mkdirSync(paths.backupsDir, { recursive: true })
	// Not a real archive: nothing in this file gets far enough to open one.
	fs.writeFileSync(path.join(paths.backupsDir, BACKUP), "x".repeat(2048))
})

afterEach(() => {
	fs.rmSync(path.join(paths.backupsDir, BACKUP), { force: true })
})

describe("GET /recovery", () => {
	test("lists what is there, in plain words, with no script of any kind", async () => {
		const response = await GET(event("/recovery"))
		expect(response.status).toBe(503)
		expect(response.headers.get("cache-control")).toContain("no-store")

		const html = await response.text()
		expect(html).toContain(BACKUP)
		expect(html).toContain(paths.dataDir)
		expect(html.toLowerCase()).toContain("nothing has been changed")
		// Every action on this page is a plain form post. A confirm that
		// depends on JavaScript is a confirm that can silently not appear.
		expect(html).not.toContain("<script")
		expect(html).toContain('method="post"')
	})

	test("is 404 once the database opens again", async () => {
		databaseState.value = { ok: true }
		const response = await GET(event("/recovery"))
		expect(response.status).toBe(404)
		expect(await response.text()).not.toContain(paths.dataDir)
	})

	test("tells a peer off the local network nothing at all", async () => {
		const response = await GET(
			event("/recovery", { address: "203.0.113.7" })
		)
		expect(response.status).toBe(503)
		const body = await response.text()
		expect(body).not.toContain(paths.dataDir)
		expect(body).not.toContain(BACKUP)
		expect(body).not.toMatch(/restore|backup|recovery/i)
	})
})

describe("the confirm step", () => {
	test("a post with no token deletes nothing and asks first", async () => {
		const response = await postDeleteBackup(
			event("/recovery/delete-backup", { form: { name: BACKUP } })
		)
		const html = await response.text()

		// The file is still there. That is the whole assertion.
		expect(fs.existsSync(path.join(paths.backupsDir, BACKUP))).toBe(true)
		expect(html).toContain("Delete this backup?")
		expect(html).toContain('name="confirm"')
		expect(html).toContain(BACKUP)
	})

	test("the token it hands out works once, and then does not", async () => {
		const first = await postDeleteBackup(
			event("/recovery/delete-backup", { form: { name: BACKUP } })
		)
		const token = /name="confirm" value="([^"]+)"/.exec(
			await first.text()
		)?.[1]
		expect(token).toBeTruthy()

		const done = await postDeleteBackup(
			event("/recovery/delete-backup", {
				form: { name: BACKUP, confirm: token! }
			})
		)
		expect(done.status).toBe(303)
		expect(done.headers.get("location")).toBe(
			"/recovery?done=backup-deleted"
		)
		expect(fs.existsSync(path.join(paths.backupsDir, BACKUP))).toBe(false)

		// A refresh re-posts the same form. It must not find anything to do —
		// and here it cannot even find the file, so the page says so.
		fs.writeFileSync(path.join(paths.backupsDir, BACKUP), "x".repeat(2048))
		const again = await postDeleteBackup(
			event("/recovery/delete-backup", {
				form: { name: BACKUP, confirm: token! }
			})
		)
		// 503 like every page here: the instance is still down.
		expect(again.status).toBe(503)
		expect(await again.text()).toContain("Delete this backup?")
		expect(fs.existsSync(path.join(paths.backupsDir, BACKUP))).toBe(true)
	})

	test("start fresh asks before it moves anything", async () => {
		const response = await postFresh(event("/recovery/fresh"))
		const html = await response.text()
		expect(html).toContain("Start with an empty database?")
		expect(html).toContain('name="confirm"')
		// It names the directory that will be moved, and says moved.
		expect(html).toContain(paths.dbPath)
		expect(html).toContain("serene-pub.db.broken-")
		expect(html).toContain("Nothing is deleted")
	})

	test("offers the user-file tier, ticked, only when the backup has one", async () => {
		const withoutTier = await postRestore(
			event("/recovery/restore", { form: { name: BACKUP } })
		)
		const plain = await withoutTier.text()
		// No tier beside this backup, so no box — and the page says outright
		// that media is untouched rather than leaving it unmentioned.
		expect(plain).not.toContain('name="users"')
		expect(plain).toContain("has no user files of its own")

		fs.writeFileSync(
			path.join(paths.backupsDir, BACKUP + ".users.tgz"),
			"x".repeat(4096)
		)
		clearConfirmTokens()
		try {
			const withTier = await postRestore(
				event("/recovery/restore", { form: { name: BACKUP } })
			)
			const html = await withTier.text()
			// Ticked by default (ruled 2026-09-10): a database restored
			// without its media points at images that are not there.
			expect(html).toContain('name="users"')
			expect(html).toMatch(/name="users"[^>]*checked/)
			expect(html).toContain("users.broken-")
		} finally {
			fs.rmSync(path.join(paths.backupsDir, BACKUP + ".users.tgz"), {
				force: true
			})
		}
	})

	test("a token for one action cannot be spent on another", async () => {
		const first = await postDeleteBackup(
			event("/recovery/delete-backup", { form: { name: BACKUP } })
		)
		const token = /name="confirm" value="([^"]+)"/.exec(
			await first.text()
		)?.[1]

		const response = await postRestore(
			event("/recovery/restore", {
				form: { name: BACKUP, confirm: token! }
			})
		)
		// Asked again rather than acted on.
		expect(await response.text()).toContain("Restore this backup?")
		expect(fs.existsSync(path.join(paths.backupsDir, BACKUP))).toBe(true)
	})
})

describe("naming something that is not there", () => {
	test("says so, and creates nothing on the way", async () => {
		const before = fs.readdirSync(paths.dataDir).sort()
		const response = await postRestore(
			event("/recovery/restore", { form: { name: "../meta.json.tgz" } })
		)
		expect(await response.text()).toContain("not there")
		expect(fs.readdirSync(paths.dataDir).sort()).toEqual(before)
	})

	test("and every action refuses a non-local peer before reading the form", async () => {
		for (const handler of [postRestore, postFresh, postDeleteBackup]) {
			const response = await handler(
				event("/recovery/x", {
					address: "203.0.113.7",
					form: { name: BACKUP }
				})
			)
			expect(response.status).toBe(503)
			expect(await response.text()).not.toContain(BACKUP)
		}
		expect(fs.existsSync(path.join(paths.backupsDir, BACKUP))).toBe(true)
	})
})

describe("backups made by the older database engine", () => {
	const OLD_BACKUP = "serene-pub-0.5.3-2026-01-01T00-00-00.tgz"
	const KEPT = "serene-pub.db.pg16-2026-11-20T00-00-00-000"
	const keptPath = path.join(paths.dataDir, KEPT)
	let metaBefore: string | null = null

	beforeEach(() => {
		metaBefore = fs.existsSync(paths.metaPath)
			? fs.readFileSync(paths.metaPath, "utf8")
			: null
	})

	afterEach(() => {
		if (metaBefore === null) fs.rmSync(paths.metaPath, { force: true })
		else fs.writeFileSync(paths.metaPath, metaBefore)
		fs.rmSync(path.join(paths.backupsDir, OLD_BACKUP), { force: true })
		fs.rmSync(keptPath, { recursive: true, force: true })
	})

	test("a restore post is refused up front while a conversion has not finished", async () => {
		const meta = metaBefore ? JSON.parse(metaBefore) : {}
		meta.engineConversion = {
			stage: "export",
			failure: { stage: "export", reason: "x", appVersion: null }
		}
		fs.writeFileSync(paths.metaPath, JSON.stringify(meta))
		const before = fs.readdirSync(paths.dataDir).sort()

		const response = await postRestore(
			event("/recovery/restore", { form: { name: BACKUP } })
		)
		const html = await response.text()
		expect(html).toContain("The restore cannot go ahead")
		expect(html).toContain(
			"A database engine conversion in this data folder has not finished, so no backup can be restored over it yet."
		)
		expect(html).not.toContain('name="confirm"')
		expect(fs.readdirSync(paths.dataDir).sort()).toEqual(before)
	})

	test("the confirm page says an old-engine backup is converted first, and only then", async () => {
		fs.copyFileSync(
			path.join(FIXTURES, "tiny", "serene-pub.db.tgz"),
			path.join(paths.backupsDir, OLD_BACKUP)
		)
		const old = await (
			await postRestore(
				event("/recovery/restore", { form: { name: OLD_BACKUP } })
			)
		).text()
		expect(old).toContain(
			"This backup was made by the older database engine, so Serene Pub converts it first, which can take several minutes; this page waits until it is done."
		)

		const junk = await (
			await postRestore(
				event("/recovery/restore", { form: { name: BACKUP } })
			)
		).text()
		expect(junk).not.toContain("converts it first")
	})

	test("the kept original is listed with its label, and deleting it asks first with what is lost", async () => {
		fs.mkdirSync(keptPath, { recursive: true })
		fs.writeFileSync(path.join(keptPath, "PG_VERSION"), "16")

		const listing = await (await GET(event("/recovery"))).text()
		expect(listing).toContain(KEPT)
		expect(listing).toContain(
			"the original database, kept when it moved to a newer database engine"
		)

		const response = await postDeleteBroken(
			event("/recovery/delete-broken", { form: { name: KEPT } })
		)
		const html = await response.text()
		expect(html).toContain(
			"This is your database as it was before Serene Pub moved it to a newer database engine. Without a backup file, it is the last way back to the older version of Serene Pub."
		)
		expect(html).toContain('name="confirm"')
		expect(html).not.toContain("may be missing rows")
		expect(fs.existsSync(keptPath)).toBe(true)
	})

	test("a kept original whose table check named tables says so first, escaped, and can still be deleted", async () => {
		fs.mkdirSync(keptPath, { recursive: true })
		fs.writeFileSync(path.join(keptPath, "PG_VERSION"), "16")
		fs.writeFileSync(
			paths.metaPath,
			JSON.stringify({
				engineConversion: {
					stage: "done",
					keptAs: keptPath,
					tableCheck: {
						checked: true,
						suspectTables: ["chat_messages", "<b>x"],
						uncheckedTables: 0
					}
				}
			})
		)
		const html = await (
			await postDeleteBroken(
				event("/recovery/delete-broken", { form: { name: KEPT } })
			)
		).text()
		const first =
			"When this database was moved to the newer engine, the check found that chat_messages and &lt;b&gt;x may be missing rows: keep this original until that has been looked at."
		expect(html).toContain(first)
		expect(html.indexOf(first)).toBeLessThan(
			html.indexOf("will be removed from")
		)
		expect(html).toContain('name="confirm"')
	})
})
