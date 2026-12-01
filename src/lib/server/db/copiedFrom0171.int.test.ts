/**
 * Migration 0171: `lorebook_bindings.copied_from_character_id` (nullable
 * character id, SET NULL). A 0170 install keeps every member at null; a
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

describe("0171: the card a shared copy came from", () => {
	it("keeps 0170 members at null, nulls a deleted card, and a second boot changes nothing", async () => {
		const { folder, dispose } =
			await migrationsFolderThrough("0170_scene_redlines")
		disposers.push(dispose)
		const client = new PGlite()
		try {
			const db = drizzle(client)
			const q = async (s: string) =>
				rawRows<any>(await db.execute(sql.raw(s)))
			await migrate(db, { migrationsFolder: folder })

			await q(
				`INSERT INTO users (id, username) SELECT coalesce(max(id), 0) + 1, 'copy-owner' FROM users`
			)
			await q(
				`INSERT INTO lorebooks (name, user_id) SELECT 'Book', min(id) FROM users`
			)
			await q(
				`INSERT INTO lorebook_bindings (lorebook_id, binding) SELECT min(id), '{{char:1}}' FROM lorebooks`
			)

			const real = path.resolve(process.cwd(), "drizzle")
			await migrate(db, { migrationsFolder: real })

			expect(
				await q(`SELECT copied_from_character_id FROM lorebook_bindings`)
			).toEqual([{ copied_from_character_id: null }])

			await q(
				`INSERT INTO characters (name, description, user_id) SELECT 'Card', '', min(id) FROM users`
			)
			await q(
				`UPDATE lorebook_bindings SET copied_from_character_id = (SELECT id FROM characters WHERE name = 'Card')`
			)
			await q(`DELETE FROM characters WHERE name = 'Card'`)
			expect(
				await q(`SELECT copied_from_character_id FROM lorebook_bindings`)
			).toEqual([{ copied_from_character_id: null }])

			const snap = async () => ({
				ledger: await q(
					`SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id`
				),
				members: await q(`SELECT * FROM lorebook_bindings ORDER BY id`)
			})
			const before = await snap()
			await migrate(db, { migrationsFolder: real })
			expect(await snap()).toEqual(before)
		} finally {
			await client.close()
		}
	}, 60_000)
})
