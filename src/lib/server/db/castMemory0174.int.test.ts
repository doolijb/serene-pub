/**
 * Migration 0174: a cast version's Memory (seven nullable columns on
 * `character_versions`). A 0173 row keeps every value with the Memory empty;
 * the check refuses what the rule forbids; a second boot changes nothing.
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

const MEMORY_COLUMNS = [
	"remembers_as_of_branch_id",
	"remembers_as_of_year",
	"remembers_as_of_month",
	"remembers_as_of_day",
	"nothing_before_year",
	"nothing_before_month",
	"nothing_before_day"
]

describe("0174: a cast version's Memory", () => {
	it("keeps 0173 rows with the Memory empty, enforces the check, and a second boot changes nothing", async () => {
		const { folder, dispose } = await migrationsFolderThrough(
			"0173_registrations_is_default"
		)
		disposers.push(dispose)
		const client = new PGlite()
		try {
			const db = drizzle(client)
			const q = async (s: string) =>
				rawRows<any>(await db.execute(sql.raw(s)))
			await migrate(db, { migrationsFolder: folder })

			const columns = `SELECT column_name FROM information_schema.columns WHERE table_name = 'character_versions' AND column_name IN (${MEMORY_COLUMNS.map((c) => `'${c}'`).join(", ")})`
			expect(await q(columns)).toEqual([])

			await q(
				`INSERT INTO users (username) SELECT 'memory-owner' WHERE NOT EXISTS (SELECT 1 FROM users)`
			)
			await q(
				`INSERT INTO lorebooks (name, user_id) SELECT 'Book', min(id) FROM users`
			)
			await q(
				`INSERT INTO lorebook_branches (lorebook_id, name) SELECT id, 'Line' FROM lorebooks`
			)
			await q(
				`INSERT INTO characters (user_id, name, description) SELECT min(id), 'Card', 'd' FROM users`
			)
			await q(
				`INSERT INTO lorebook_bindings (lorebook_id, binding) SELECT id, '{{char:1}}' FROM lorebooks`
			)
			await q(
				`INSERT INTO character_versions (card_id, number, write_order, name) SELECT id, 1, 1, 'Card v1' FROM characters`
			)
			await q(
				`INSERT INTO character_versions (cast_member_id, lorebook_id, node_state, node_visibility, write_order, name) SELECT b.id, b.lorebook_id, 'active', 'normal', 2, 'Cast v' FROM lorebook_bindings b`
			)

			const real = path.resolve(process.cwd(), "drizzle")
			await migrate(db, { migrationsFolder: real })

			expect((await q(columns)).length).toBe(7)
			const rows = await q(
				`SELECT name, ${MEMORY_COLUMNS.join(", ")} FROM character_versions ORDER BY id`
			)
			expect(rows.map((r) => r.name)).toEqual(["Card v1", "Cast v"])
			for (const row of rows) {
				for (const c of MEMORY_COLUMNS) expect(row[c]).toBeNull()
			}

			const refuses = async (set: string, where: string) => {
				await expect(
					q(`UPDATE character_versions SET ${set} WHERE ${where}`)
				).rejects.toThrow()
			}
			const cast = `cast_member_id IS NOT NULL`
			const card = `card_id IS NOT NULL`
			// A branch without a year.
			await refuses(
				`remembers_as_of_branch_id = (SELECT min(id) FROM lorebook_branches)`,
				cast
			)
			// A day without a month.
			await refuses(
				`remembers_as_of_year = 5, remembers_as_of_day = 3`,
				cast
			)
			await refuses(`nothing_before_year = 5, nothing_before_day = 3`, cast)
			// A month without a year.
			await refuses(`nothing_before_month = 3`, cast)
			// A Memory on a card version.
			await refuses(`remembers_as_of_year = 5`, card)
			await refuses(`nothing_before_year = 5`, card)
			// A whole Memory on a cast version is accepted.
			await q(
				`UPDATE character_versions SET remembers_as_of_branch_id = (SELECT min(id) FROM lorebook_branches), remembers_as_of_year = 5, remembers_as_of_month = 2, remembers_as_of_day = 1, nothing_before_year = 3 WHERE ${cast}`
			)

			const snap = async () => ({
				ledger: await q(
					`SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id`
				),
				columns: await q(columns),
				rows: await q(
					`SELECT id, ${MEMORY_COLUMNS.join(", ")} FROM character_versions ORDER BY id`
				)
			})
			const before = await snap()
			await migrate(db, { migrationsFolder: real })
			expect(await snap()).toEqual(before)
		} finally {
			await client.close()
		}
	}, 60_000)
})
