/**
 * Migration 0172: `sessions.turn_order_option` (nullable text). A 0171
 * install keeps every session at null (the default turn order option); a
 * second boot changes nothing.
 */
import { afterAll, describe, expect, it } from "vitest"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { sql } from "drizzle-orm"
import path from "node:path"
import { rawRows } from "./rawRows"
import { migrationsFolderThrough } from "$lib/server/utils/testDb"

const disposers: Array<() => Promise<void>> = []
afterAll(async () => {
	for (const d of disposers) await d()
})

describe("0172: the session's turn order option", () => {
	it("keeps 0171 sessions at null and a second boot changes nothing", async () => {
		const { folder, dispose } = await migrationsFolderThrough(
			"0171_lorebook_bindings_copied_from"
		)
		disposers.push(dispose)
		const client = new PGlite()
		try {
			const db = drizzle(client)
			const q = async (s: string) =>
				rawRows<any>(await db.execute(sql.raw(s)))
			await migrate(db, { migrationsFolder: folder })

			await q(
				`INSERT INTO users (id, username) SELECT coalesce(max(id), 0) + 1, 'order-owner' FROM users`
			)
			await q(
				`INSERT INTO sessions (user_id, is_group, name) SELECT min(id), false, 'Old' FROM users`
			)

			const real = path.resolve(process.cwd(), "drizzle")
			await migrate(db, { migrationsFolder: real })

			expect(await q(`SELECT turn_order_option FROM sessions`)).toEqual([
				{ turn_order_option: null }
			])

			const snap = async () => ({
				ledger: await q(
					`SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id`
				),
				sessions: await q(`SELECT * FROM sessions ORDER BY id`)
			})
			const before = await snap()
			await migrate(db, { migrationsFolder: real })
			expect(await snap()).toEqual(before)
		} finally {
			await client.close()
		}
	}, 60_000)
})
