/**
 * Migration 0177: each story lane's settle point (one nullable `jsonb` column on `sessions`). A 0176 row keeps
 * every value with the column NULL; a second migrate changes nothing.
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

describe("0177: each story lane's settle point", () => {
	it("adds the column unset, keeps the row, and a second migrate changes nothing", async () => {
		const { folder, dispose } = await migrationsFolderThrough("0176_routine_groups")
		disposers.push(dispose)
		const client = new PGlite()
		try {
			const db = drizzle(client)
			const q = async (s: string) => rawRows<any>(await db.execute(sql.raw(s)))
			await migrate(db, { migrationsFolder: folder })

			const column = `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_name = 'sessions' AND column_name = 'settled_by_lane'`
			expect(await q(column)).toEqual([])
			// The migrations seed no user at the next id the sequence hands out, so the row is given the next free one.
			await q(`INSERT INTO users (id, username) SELECT COALESCE(MAX(id), 0) + 1, 'settle-lane-owner' FROM users`)
			await q(
				`INSERT INTO sessions (user_id, is_group, settled_message_id) SELECT id, false, 7 FROM users WHERE username = 'settle-lane-owner'`
			)
			const before = await q(`SELECT * FROM sessions WHERE settled_message_id = 7`)
			expect(before).toHaveLength(1)

			const real = path.resolve(process.cwd(), "drizzle")
			await migrate(db, { migrationsFolder: real })

			expect(await q(column)).toEqual([
				{ column_name: "settled_by_lane", data_type: "jsonb", is_nullable: "YES", column_default: null }
			])
			const after = await q(`SELECT * FROM sessions WHERE settled_message_id = 7`)
			const { settled_by_lane, ...kept } = after[0]
			expect(settled_by_lane).toBeNull()
			expect(kept).toEqual(before[0])

			const snap = async () => ({
				ledger: await q(`SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id`),
				row: await q(`SELECT * FROM sessions WHERE settled_message_id = 7`)
			})
			const settled = await snap()
			await migrate(db, { migrationsFolder: real })
			expect(await snap()).toEqual(settled)
		} finally {
			await client.close()
		}
	}, 60_000)
})
