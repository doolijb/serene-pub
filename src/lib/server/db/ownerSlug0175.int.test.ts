/**
 * Migration 0175: the pub's owner slug (one nullable column on `system_settings`). A 0174 row keeps every
 * value with the owner slug unset; a second migrate changes nothing.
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

describe("0175: the pub's owner slug", () => {
	it("adds the column unset, keeps the row, and a second migrate changes nothing", async () => {
		const { folder, dispose } = await migrationsFolderThrough("0174_character_versions_memory")
		disposers.push(dispose)
		const client = new PGlite()
		try {
			const db = drizzle(client)
			const q = async (s: string) => rawRows<any>(await db.execute(sql.raw(s)))
			await migrate(db, { migrationsFolder: folder })

			const column = `SELECT column_name, is_nullable, column_default FROM information_schema.columns WHERE table_name = 'system_settings' AND column_name = 'owner_slug'`
			expect(await q(column)).toEqual([])
			await q(`INSERT INTO system_settings (id) VALUES (1)`)
			const before = await q(`SELECT * FROM system_settings WHERE id = 1`)

			const real = path.resolve(process.cwd(), "drizzle")
			await migrate(db, { migrationsFolder: real })

			expect(await q(column)).toEqual([
				{ column_name: "owner_slug", is_nullable: "YES", column_default: null }
			])
			const after = await q(`SELECT * FROM system_settings WHERE id = 1`)
			const { owner_slug, ...kept } = after[0]
			expect(owner_slug).toBeNull()
			expect(kept).toEqual(before[0])

			const snap = async () => ({
				ledger: await q(`SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id`),
				row: await q(`SELECT * FROM system_settings WHERE id = 1`)
			})
			const settled = await snap()
			await migrate(db, { migrationsFolder: real })
			expect(await snap()).toEqual(settled)
		} finally {
			await client.close()
		}
	}, 60_000)
})
