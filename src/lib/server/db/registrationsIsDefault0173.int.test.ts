/**
 * Migration 0173: `registrations.is_default` (boolean, default false). A
 * 0172 install keeps every row at false (the layer marks nothing); a second
 * boot changes nothing.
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

describe("0173: the registration's default mark", () => {
	it("keeps 0172 rows at false and a second boot changes nothing", async () => {
		const { folder, dispose } = await migrationsFolderThrough(
			"0172_sessions_turn_order_option"
		)
		disposers.push(dispose)
		const client = new PGlite()
		try {
			const db = drizzle(client)
			const q = async (s: string) =>
				rawRows<any>(await db.execute(sql.raw(s)))
			await migrate(db, { migrationsFolder: folder })

			await q(
				`INSERT INTO users (id, username) SELECT coalesce(max(id), 0) + 1, 'default-owner' FROM users`
			)
			await q(
				`INSERT INTO sessions (user_id, is_group, name) SELECT min(id), false, 'Old' FROM users`
			)
			await q(
				`INSERT INTO registrations (scope_kind, scope_ref, key, origin) VALUES ('genre', 'x:genre/y@1', 'k', 'genre')`
			)

			const real = path.resolve(process.cwd(), "drizzle")
			await migrate(db, { migrationsFolder: real })

			expect(await q(`SELECT is_default FROM registrations`)).toEqual([
				{ is_default: false }
			])

			const snap = async () => ({
				ledger: await q(
					`SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id`
				),
				registrations: await q(`SELECT * FROM registrations ORDER BY id`)
			})
			const before = await snap()
			await migrate(db, { migrationsFolder: real })
			expect(await snap()).toEqual(before)
		} finally {
			await client.close()
		}
	}, 60_000)
})
