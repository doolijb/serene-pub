/**
 * Budget: with the log trim ticking, the write-ahead log stays bounded.
 *
 * A soak on a temp database created with the app's own create options (the
 * 64 MB limit), writing about 0.6 GB of log in batches. The trim is driven
 * directly, one tick after each batch, not by the one-minute timer. The slack
 * therefore measures the cadence this test drives (one tick per batch of about
 * 10 MB of log), not the timer's: at the timer's one-minute cadence the log
 * can pass the limit by whatever a pub writes in a minute.
 *
 * Measured 2026-11-25: 60 batches wrote 666 MB of log (about 11 MB each) in
 * 9 s; the log peaked at 80 MB (the limit plus one 16 MB segment) and was
 * trimmed 10 times. Without the trim the engine recycles nothing in a straight
 * run and the log grows with the total written (see
 * `plans/INVENTORY-wal-soak-2026-11-25.md`). Budget: the log never exceeds the
 * limit plus one segment; the log is whole 16 MB segments, so one segment is
 * the smallest slack that is not a rounding error.
 *
 * Run: `npx vitest run --config vitest.budgets.config.ts src/lib/server/db/walSoak.budgets.test.ts`
 */
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, expect, test, vi } from "vitest"
import { PGlite } from "@electric-sql/pglite"
import { engine18CreateOptions } from "$lib/server/db/engineConversion/engines"
import { createLogTrimmer } from "$lib/server/db/logTrim"

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const MB = 1024 ** 2
const LIMIT = 64 * MB
const SEGMENT = 16 * MB
const BATCHES = 60
const ROWS_PER_BATCH = 10

let dir: string
let client: PGlite

beforeAll(async () => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-vitest-walsoak-"))
	client = new PGlite(path.join(dir, "db"), engine18CreateOptions())
	await client.query("CREATE TABLE blobs (id serial primary key, body text)")
})

afterAll(async () => {
	await client.close().catch(() => {})
	fs.rmSync(dir, { recursive: true, force: true })
})

async function walBytes(): Promise<number> {
	const { rows } = await client.query<{ size: string }>(
		"SELECT coalesce(sum(size),0)::text AS size FROM pg_ls_waldir()"
	)
	return Number(rows[0].size)
}

test("the log never exceeds the limit plus one segment while the trim ticks", async () => {
	const lines: string[] = []
	const trimmer = createLogTrimmer(() => client, {
		log: (line) => lines.push(line)
	})
	const began = Date.now()
	let peak = 0
	let totalLsnBytes = 0
	for (let batch = 0; batch < BATCHES; batch++) {
		for (let row = 0; row < ROWS_PER_BATCH; row++)
			await client.query("INSERT INTO blobs (body) VALUES ($1)", [
				randomBytes(768 * 1024).toString("base64")
			])
		peak = Math.max(peak, await walBytes())
		await trimmer.tick()
	}
	const { rows } = await client.query<{ n: string }>(
		"SELECT pg_wal_lsn_diff(pg_current_wal_insert_lsn(), '0/0')::bigint::text AS n"
	)
	totalLsnBytes = Number(rows[0].n)
	process.stderr.write(
		`walSoak: ${BATCHES} batches, ${Math.round(totalLsnBytes / MB)} MB of log written, ` +
			`peak ${Math.round(peak / MB)} MB, limit ${LIMIT / MB} MB, ` +
			`${lines.length} trims, ${Date.now() - began} ms\n`
	)
	expect(totalLsnBytes).toBeGreaterThan(LIMIT * 4)
	expect(lines.length).toBeGreaterThan(0)
	expect(peak).toBeLessThanOrEqual(LIMIT + SEGMENT)
})
