/**
 * 🚧 Routine groups as stored rows (lane rg-1b): migration 0176 keeps what was
 * there, the boot projection writes a genre's and a preset's groups and
 * nothing when none is declared, a replace with nothing to do issues no
 * statement, a pub genre's copy carries its source's groups as its own rows,
 * and a preset clone copies its group rows.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { and, asc, eq, sql } from "drizzle-orm"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import path, { join } from "node:path"
import {
	everyNRounds,
	genre,
	register,
	routineGroup,
	withGenreDefaults
} from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import { rawRows } from "$lib/server/db/rawRows"
import { migrationsFolderThrough, type TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 })

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return testDbModule(await createTestDb())
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))

const OWNER = "acme.lab"
const CHAT = "core:genre/chat"
const GROUPED = "test:genre/grouped-routines"

let db: TestDb
let dataDir: string
const pubIds: string[] = []
const disposers: Array<() => Promise<void>> = []

beforeAll(async () => {
	process.env.SP_PLUGINS_ENABLED = "1"
	dataDir = await mkdtemp(join(tmpdir(), "serene-pub-vitest-rg1b-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	if (!(await db.query.systemSettings.findFirst({ where: (s, { eq }) => eq(s.id, 1) })))
		await db.insert(schema.systemSettings).values({ id: 1 })
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
}, 240_000)

afterAll(async () => {
	for (const d of disposers) await d()
	const { shutdownPlugins } = await import("$lib/server/plugins")
	await shutdownPlugins()
	const { releaseDataDir } = await import("$lib/server/utils/testDb")
	await releaseDataDir(dataDir)
})

const registrationRows = () => db.select().from(schema.registrations).orderBy(asc(schema.registrations.id))
const groupTable = () => db.select().from(schema.routineGroups).orderBy(asc(schema.routineGroups.id))

/** Every statement's text sent to the database while `work` runs. */
async function statementsOf(work: () => Promise<unknown>): Promise<string[]> {
	const client = (db as any).$client as { query: (...a: unknown[]) => unknown }
	const original = client.query
	const bound = original.bind(client)
	const seen: string[] = []
	client.query = (...args: unknown[]) => {
		const first = args[0] as string | { text?: string }
		seen.push(typeof first === "string" ? first : (first?.text ?? ""))
		return bound(...args)
	}
	try {
		await work()
	} finally {
		client.query = original
	}
	return seen
}

describe("migration 0176", () => {
	it("adds the table and the columns, keeps a 0175 session, and a second migrate changes nothing", async () => {
		const { folder, dispose } = await migrationsFolderThrough("0175_system_settings_owner_slug")
		disposers.push(dispose)
		const client = new PGlite()
		try {
			const pg = drizzle(client)
			const q = async (s: string) => rawRows<any>(await pg.execute(sql.raw(s)))
			await migrate(pg, { migrationsFolder: folder })
			expect(await q(`SELECT 1 FROM information_schema.tables WHERE table_name = 'routine_groups'`)).toEqual([])
			await q(`INSERT INTO users (id, username) SELECT coalesce(max(id), 0) + 1, 'rg-owner' FROM users`)
			await q(`INSERT INTO sessions (user_id, is_group, name) SELECT min(id), false, 'Old' FROM users`)
			const before = (await q(`SELECT * FROM sessions`))[0]

			const real = path.resolve(process.cwd(), "drizzle")
			await migrate(pg, { migrationsFolder: real })

			expect(await q(`SELECT 1 AS ok FROM information_schema.tables WHERE table_name = 'routine_groups'`)).toEqual([{ ok: 1 }])
			expect(await q(`SELECT count(*)::int AS n FROM routine_groups`)).toEqual([{ n: 0 }])
			expect(await q(`SELECT group_key FROM registrations`)).toEqual([])
			const { routine_group_runs, idle_run_minutes, ...kept } = (await q(`SELECT * FROM sessions`))[0]
			expect(routine_group_runs).toEqual({})
			expect(idle_run_minutes).toBeNull()
			// Every column the 0175 row had keeps its value; columns of later migrations are theirs to test.
			expect(Object.fromEntries(Object.keys(before).map((k) => [k, kept[k]]))).toEqual(before)

			const snap = async () => ({
				ledger: await q(`SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id`),
				sessions: await q(`SELECT * FROM sessions ORDER BY id`),
				groups: await q(`SELECT * FROM routine_groups ORDER BY id`)
			})
			const settled = await snap()
			await migrate(pg, { migrationsFolder: real })
			expect(await snap()).toEqual(settled)
		} finally {
			await client.close()
		}
	}, 60_000)
})

describe("a pub whose core genres declare only Scene keeping", () => {
	it("3 · writes the Scene keeping group row at Story, the Lair and the Dungeon Crawler and group_key on its two members there, nothing elsewhere, and a second projection changes nothing", async () => {
		const { storyGenre, lairGenre, dungeonCrawlerGenre } = await import("@serene-pub/core-catalog")
		const { projectRegistrations } = await import("./project")
		const rows = await registrationRows()
		expect(rows.length).toBeGreaterThan(0)
		const grouped = [storyGenre.id, lairGenre.id, dungeonCrawlerGenre.id].sort()
		expect(
			rows
				.filter((r) => r.groupKey != null)
				.map((r) => [r.scopeKind, r.scopeRef, r.groupKey])
				.sort()
		).toEqual(grouped.flatMap((id) => [["genre", id, "scene-keeping"], ["genre", id, "scene-keeping"]]))
		expect((await groupTable()).map((r) => [r.scopeKind, r.scopeRef, r.key, r.isChange, r.origin]).sort()).toEqual(
			grouped.map((id) => ["genre", id, "scene-keeping", false, "genre"])
		)
		const before = rows
		const groupsBefore = await groupTable()
		const report = await projectRegistrations(db as any)
		expect(report.routineGroups.changed).toBe(false)
		expect(report.routineGroups.rows).toEqual(groupsBefore)
		expect(await registrationRows()).toEqual(before)
		expect(await groupTable()).toEqual(groupsBefore)
	})

	it("4 · a replace with nothing to do issues no statement; the projection reads the table once", async () => {
		const { replaceGroupRows, groupRowsAt } = await import("./groupRows")
		const { projectRegistrations } = await import("./project")
		const { chatGenre } = await import("@serene-pub/core-catalog")
		// Chat declares no routine group.
		const scope = { kind: "genre" as const, genreId: chatGenre.id }
		const stored = await groupRowsAt(db as any, scope)
		const seen = await statementsOf(async () => {
			const out = await replaceGroupRows(db as any, scope, [], ["genre"], stored)
			expect(out).toEqual({ changed: false, rows: [] })
		})
		expect(seen).toEqual([])

		const touched = (await statementsOf(() => projectRegistrations(db as any))).filter((s) =>
			s.includes('"routine_groups"')
		)
		expect(touched).toHaveLength(1)
		expect(touched[0]).toMatch(/^select/i)
	})
})

describe("a genre that declares a routine group", () => {
	const cadence = everyNRounds({ n: 2 })
	const group = routineGroup(cadence, { key: "scenes" })
	const specs = ["test:pipeline/scene-a@1", "test:pipeline/scene-b@1"]

	it("2 · projects one declaration row and its members' group_key; a preset change is one change row; a second projection writes nothing", async () => {
		const { projectRegistrations } = await import("./project")
		const { replaceGroupRows, presetGroupRowsOf, genreRoutineGroupsOf, presetGroupChangesOfRows, groupRowsAt } =
			await import("./groupRows")
		const g = genre(GROUPED, { name: { en: "Grouped" }, family: "test", events: {} } as any)
		withGenreDefaults(g, {
			registrations: specs.map((s) => register(group, s)),
			groups: [group]
		})

		const report = await projectRegistrations(db as any)
		const scope = { kind: "genre" as const, genreId: GROUPED }
		const rows = await groupRowsAt(db as any, scope)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ key: "scenes", isChange: false, origin: "genre", cadenceId: cadence.id })
		expect(report.routineGroups.changed).toBe(true)
		expect(report.routineGroups.rows.map((r) => r.id)).toEqual((await groupTable()).map((r) => r.id))

		const members = await db
			.select()
			.from(schema.registrations)
			.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.scopeRef, GROUPED)))
		expect(members.map((m) => m.key).sort()).toEqual(specs.map((s) => register(cadence, s).key).sort())
		expect(members.every((m) => m.groupKey === "scenes")).toBe(true)
		expect(await genreRoutineGroupsOf(db as any, GROUPED)).toMatchObject([{ key: "scenes", cadence: { id: cadence.id } }])

		const [preset] = await db
			.insert(schema.sessionPresets)
			.values({ name: "Grouped preset", genreId: GROUPED, bindings: {}, enabled: true, isDefault: false, isImmutable: false } as any)
			.returning()
		const presetScope = { kind: "preset" as const, presetId: preset!.id }
		const out = await replaceGroupRows(
			db as any,
			presetScope,
			presetGroupRowsOf({ changeGroups: [{ key: "scenes", allowStacking: true }] }, presetScope, "preset"),
			["preset"]
		)
		expect(out.changed).toBe(true)
		expect(out.rows).toHaveLength(1)
		expect(out.rows[0]).toMatchObject({ key: "scenes", isChange: true, cadenceId: null, allowStacking: true, origin: "preset" })
		expect(presetGroupChangesOfRows(out.rows)).toEqual({ changeGroups: [{ key: "scenes", allowStacking: true }] })

		const before = { registrations: await registrationRows(), groups: await groupTable() }
		const again = await projectRegistrations(db as any)
		expect(again.routineGroups.changed).toBe(false)
		expect(again.routineGroups.rows).toEqual(before.groups)
		expect({ registrations: await registrationRows(), groups: await groupTable() }).toEqual(before)
	})

	it("5 · a pub genre's copy carries the source's groups as `pub` rows and keeps members' group_key; an older copy stays ungrouped", async () => {
		const { createPubGenre, withdrawPubGenre } = await import("$lib/server/pipelines/entities/pubGenres")
		const { projectRegistrations } = await import("./project")
		const { invalidateRegistrations } = await import("./resolve")
		const { rowOfGroupDecl, groupRowsAt, upsertGroupRow, clearGroupScope } = await import("./groupRows")
		const make = async (name: string) => {
			await createPubGenre(db as any, { ownerSlug: OWNER, name, label: name, from: CHAT, scope: "all" })
			pubIds.push(`${OWNER}:genre/${name}`)
			return `${OWNER}:genre/${name}`
		}
		const before = await make("group-before")

		// Chat declares no routine group, so a copy made before it gains one stays ungrouped.
		const source = { kind: "genre" as const, genreId: CHAT }
		await upsertGroupRow(db as any, rowOfGroupDecl(group, source, "admin"))
		await projectRegistrations(db as any)
		expect(await groupRowsAt(db as any, { kind: "genre", genreId: before })).toEqual([])

		// A member of the source's group: any registration row at the source's scope.
		const [member] = await db
			.select()
			.from(schema.registrations)
			.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.scopeRef, CHAT)))
			.orderBy(asc(schema.registrations.id))
			.limit(1)
		await db.update(schema.registrations).set({ groupKey: "scenes" }).where(eq(schema.registrations.id, member!.id))
		invalidateRegistrations()
		try {
			const after = await make("group-after")
			const copied = await groupRowsAt(db as any, { kind: "genre", genreId: after })
			expect(copied).toHaveLength(1)
			expect(copied[0]).toMatchObject({ key: "scenes", isChange: false, origin: "pub", cadenceId: cadence.id })
			const copyRows = await db
				.select()
				.from(schema.registrations)
				.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.scopeRef, after)))
			expect(copyRows.filter((r) => r.groupKey === "scenes").length).toBeGreaterThan(0)

			// The older copy is untouched by the source gaining a group.
			expect(await groupRowsAt(db as any, { kind: "genre", genreId: before })).toEqual([])
			expect((await db
				.select()
				.from(schema.registrations)
				.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.scopeRef, before)))
			).filter((r) => r.groupKey != null)).toEqual([])
		} finally {
			await db.update(schema.registrations).set({ groupKey: null }).where(eq(schema.registrations.id, member!.id))
			await clearGroupScope(db as any, source)
			for (const id of pubIds) withdrawPubGenre(id)
		}
	})

	it("6 · copyPresetChanges copies a preset's group rows as `admin`, without its state", async () => {
		const { copyPresetChanges } = await import("./presetRows")
		const { upsertGroupRow, rowOfGroupDecl, rowOfGroupChange, groupRowsAt } = await import("./groupRows")
		const make = async (name: string) =>
			(
				await db
					.insert(schema.sessionPresets)
					.values({ name, genreId: GROUPED, bindings: {}, enabled: true, isDefault: false, isImmutable: false } as any)
					.returning()
			)[0]!.id
		const from = await make("Clone source")
		const to = await make("Clone target")
		const fromScope = { kind: "preset" as const, presetId: from }
		await upsertGroupRow(db as any, { ...rowOfGroupDecl(routineGroup(everyNRounds({ n: 3 }), { key: "world" }), fromScope, "admin"), state: { runs: 4 } })
		await upsertGroupRow(db as any, rowOfGroupChange({ key: "scenes", allowStacking: true }, fromScope, "preset"))

		await copyPresetChanges(db as any, from, to)

		const copied = await groupRowsAt(db as any, { kind: "preset", presetId: to })
		expect(copied.map((r) => [r.key, r.isChange, r.origin, r.state])).toEqual([
			["world", false, "admin", null],
			["scenes", true, "admin", null]
		])
		expect(copied[0]!.cadenceId).toBe(everyNRounds({ n: 3 }).id)
		expect(copied[0]!.cadenceOptions).toEqual({ n: 3 })
	})
})
