/**
 * Log trim against a real engine on a temp folder, with the smallest limit the
 * engine accepts (two 16 MB segments) so the log passes it quickly.
 */
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import { PGlite } from "@electric-sql/pglite"
import { engine18OpenOptions } from "$lib/server/db/engineConversion/engines"
import { guardTransactions } from "$lib/server/db/transactionGuard"
import {
	createLogTrimmer,
	parseWalLimit,
	startLogTrim,
	stopLogTrim,
	type TrimClient
} from "$lib/server/db/logTrim"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const MB = 1024 ** 2
let dir: string
let client: PGlite

async function walBytes(c: TrimClient = client): Promise<number> {
	const { rows } = await c.query<{ size: string }>(
		"SELECT coalesce(sum(size),0)::text AS size FROM pg_ls_waldir()"
	)
	return Number(rows[0].size)
}

/** A few large rows: about 1 MB of log each. */
async function write(rows: number) {
	for (let row = 0; row < rows; row++)
		await client.query("INSERT INTO blobs (body) VALUES ($1)", [
			randomBytes(768 * 1024).toString("base64")
		])
}

async function fillPastLimit() {
	while ((await walBytes()) <= 32 * MB) await write(5)
}

beforeAll(async () => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-vitest-logtrim-"))
	client = new PGlite(
		path.join(dir, "db"),
		engine18OpenOptions({
			postgresqlconf: "max_wal_size = 32MB\nmin_wal_size = 32MB"
		})
	)
	guardTransactions(client, "throw")
	await client.query("CREATE TABLE blobs (id serial primary key, body text)")
})

afterAll(async () => {
	await client.close().catch(() => {})
	fs.rmSync(dir, { recursive: true, force: true })
})

describe("log trim on a real engine", () => {
	test("reads the engine's own limit", async () => {
		const { rows } = await client.query<{ max_wal_size: string }>(
			"SHOW max_wal_size"
		)
		expect(parseWalLimit(rows[0].max_wal_size)).toBe(32 * MB)
	})

	test("trims a log over the limit, then leaves an idle one alone", async () => {
		await fillPastLimit()
		const before = await walBytes()
		const log = vi.fn()
		const trimmer = createLogTrimmer(() => client, { log })
		expect(await trimmer.tick()).toBe("trim")
		const after = await walBytes()
		expect(after).toBeLessThan(before)
		expect(log).toHaveBeenCalledTimes(1)
		expect(log.mock.calls[0][0]).toMatch(
			/^\[db\] trimmed the write-ahead log: \d+ MB → \d+ MB in \d+ ms$/
		)
		// The handle still works.
		const { rows } = await client.query<{ n: string }>(
			"SELECT count(*)::text AS n FROM blobs"
		)
		expect(Number(rows[0].n)).toBeGreaterThan(0)
		// Nothing written since: quiet ticks, however many.
		for (let i = 0; i < 3; i++) expect(await trimmer.tick()).not.toBe("trim")
		expect(log).toHaveBeenCalledTimes(1)
	})

	test("an idle log over the limit at start is never trimmed", async () => {
		await fillPastLimit()
		const log = vi.fn()
		const trimmer = createLogTrimmer(() => client, { log, intervalMs: 3_600_000 })
		trimmer.start()
		await trimmer.stop()
		expect(await walBytes()).toBeGreaterThan(32 * MB)
		expect(await trimmer.tick()).toBe("idle")
		expect(log).not.toHaveBeenCalled()
		// A write moves the position, and the next tick trims.
		await write(1)
		expect(await trimmer.tick()).toBe("trim")
	})

	test("a tick during an open transaction waits for the commit", async () => {
		await fillPastLimit()
		const trimmer = createLogTrimmer(() => client, { log: () => {} })
		let release!: () => void
		const gate = new Promise<void>((resolve) => (release = resolve))
		let committed = false
		const transaction = client.transaction(async (tx) => {
			await tx.query("SELECT 1")
			await gate
			committed = true
		})
		await new Promise((r) => setTimeout(r, 50))
		// Outside the callback's async context, as the timer is.
		const tick = trimmer.tick()
		let tickDone = false
		void tick.then(() => (tickDone = true))
		await new Promise((r) => setTimeout(r, 300))
		expect(tickDone).toBe(false)
		release()
		await transaction
		expect(await tick).toBe("trim")
		expect(committed).toBe(true)
	})

	test("a tick while one is in flight is skipped", async () => {
		const trimmer = createLogTrimmer(() => client, { log: () => {} })
		const first = trimmer.tick()
		expect(await trimmer.tick()).toBe("skipped")
		await first
	})
})

describe("log trim lifecycle", () => {
	test("start is idempotent, stop leaves no timer, ticks stop", async () => {
		const setInterval = vi.spyOn(globalThis, "setInterval")
		const clearInterval = vi.spyOn(globalThis, "clearInterval")
		let reads = 0
		const get = () => (reads++, client)
		startLogTrim(get)
		startLogTrim(get)
		expect(setInterval).toHaveBeenCalledTimes(1)
		await stopLogTrim()
		expect(clearInterval).toHaveBeenCalledTimes(1)
		await stopLogTrim()
		const seen = reads
		await new Promise((r) => setTimeout(r, 100))
		expect(reads).toBe(seen)
		setInterval.mockRestore()
		clearInterval.mockRestore()
	})

	test("a closed, absent or not-ready handle is skipped", async () => {
		const query = vi.fn()
		const log = vi.fn()
		for (const handle of [
			undefined,
			{ query, closed: true },
			{ query, ready: false }
		])
			expect(
				await createLogTrimmer(() => handle as TrimClient, { log }).tick()
			).toBe("skipped")
		expect(query).not.toHaveBeenCalled()
	})

	test("a failing checkpoint does not throw, and is said once", async () => {
		await fillPastLimit()
		const failing: TrimClient = {
			query: (sql: string) =>
				sql === "CHECKPOINT"
					? Promise.reject(new Error("no checkpoint today"))
					: (client.query(sql) as never)
		}
		const warn = vi.fn()
		const log = vi.fn()
		const trimmer = createLogTrimmer(() => failing, { warn, log })
		await expect(trimmer.tick()).resolves.toBe("trim")
		await expect(trimmer.tick()).resolves.toBe("trim")
		expect(warn).toHaveBeenCalledTimes(1)
		expect(log).not.toHaveBeenCalled()
	})

	test("a failing read does not throw, and is said once", async () => {
		const broken: TrimClient = { query: () => Promise.reject(new Error("gone")) }
		const warn = vi.fn()
		const trimmer = createLogTrimmer(() => broken, { warn })
		await expect(trimmer.tick()).resolves.toBe("skipped")
		await expect(trimmer.tick()).resolves.toBe("skipped")
		expect(warn).toHaveBeenCalledTimes(1)
	})

	test("an unparseable limit never trims and says so once", async () => {
		const odd: TrimClient = {
			query: (sql: string) =>
				sql === "SHOW max_wal_size"
					? Promise.resolve({ rows: [{ max_wal_size: "lots" }] } as never)
					: (client.query(sql) as never)
		}
		const warn = vi.fn()
		const trimmer = createLogTrimmer(() => odd, { warn })
		expect(await trimmer.tick()).toBe("unknown-limit")
		expect(await trimmer.tick()).toBe("unknown-limit")
		expect(warn).toHaveBeenCalledTimes(1)
	})
})
