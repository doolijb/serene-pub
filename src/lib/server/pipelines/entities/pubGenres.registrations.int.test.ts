/**
 * A genre made on this pub has exactly one set of registrations: rows of
 * origin `pub` at its own scope, written when it is made. The projection
 * writes none for it (`isPubGenre`), a plugin change in the running app
 * doubles nothing, and one boot pass settles a pub whose genres carry
 * `genre`-origin duplicates (`pub-genre-registrations`).
 *
 * A restart is `withdrawPubGenre` for each pub genre (a fresh process holds
 * none), then `bootstrapPipelines`, then `bootstrapPlugins` — the two startup
 * tasks, in that order.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { and, asc, eq, inArray, sql } from "drizzle-orm"
import { SAVE_MESSAGE_SPEC_ID } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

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
const STORY = "core:genre/story"
const ASKED = "core:event/turn-order-asked@1"
const RESPOND = "core:event/message-respond@1"
const CREATED = "core:event/session-created@1"
const MARKER = "pub-genre-registrations"
const idOf = (name: string) => `${OWNER}:genre/${name}`

let db: TestDb
let adminId: number
let dataDir: string
const pubIds: string[] = []

beforeAll(async () => {
	process.env.SP_PLUGINS_ENABLED = "1"
	dataDir = await mkdtemp(join(tmpdir(), "serene-pub-vitest-pgn1-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	// As `db/defaults.ts` seeds the single row the boot markers live in.
	if (!(await db.query.systemSettings.findFirst({ where: (s, { eq }) => eq(s.id, 1) })))
		await db.insert(schema.systemSettings).values({ id: 1 })
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
	const [admin] = await db
		.insert(schema.users)
		.values({ username: "pgn1-registrations-admin", isAdmin: true })
		.returning()
	adminId = admin!.id
}, 240_000)

afterAll(async () => {
	const { shutdownPlugins } = await import("$lib/server/plugins")
	await shutdownPlugins()
	const { releaseDataDir } = await import("$lib/server/utils/testDb")
	await releaseDataDir(dataDir)
})

async function restart() {
	const { withdrawPubGenre } = await import("$lib/server/pipelines/entities/pubGenres")
	for (const id of pubIds) withdrawPubGenre(id)
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
	const { bootstrapPlugins } = await import("$lib/server/plugins")
	await bootstrapPlugins(db as any)
}

async function make(name: string, scope: "all" | "create") {
	const { createPubGenre } = await import("$lib/server/pipelines/entities/pubGenres")
	await createPubGenre(db as any, { ownerSlug: OWNER, name, label: name, from: STORY, scope })
	pubIds.push(idOf(name))
	return idOf(name)
}

const rowsOf = (genreId: string) =>
	db
		.select()
		.from(schema.registrations)
		.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.scopeRef, genreId)))
		.orderBy(asc(schema.registrations.key))

const shape = (rows: Array<typeof schema.registrations.$inferSelect>, name: string, as = "N") => {
	const n = (s: string | null) => (s ? s.split(`${name}-`).join(`${as}-`) : s)
	return rows
		.filter((r) => r.origin !== "admin")
		.map((r) => ({
			key: n(r.key),
			origin: r.origin,
			specSlug: n(r.specSlug),
			triggerRef: n(r.triggerRef),
			isDefault: r.isDefault
		}))
		.sort((a, b) => (a.key! < b.key! ? -1 : a.key! > b.key! ? 1 : 0))
}

async function newSession(genreId: string, turnOrderOption: string | null = null) {
	const [s] = await db
		.insert(schema.sessions)
		.values({ userId: adminId, isGroup: false, name: "pgn1", genreId, turnOrderOption })
		.returning()
	return s!.id
}

const effective = async (sessionId: number) => {
	const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	return (await effectiveRegistrations(db as any, sessionId))!
}
const onEvent = (regs: Array<{ trigger: any; pipeline: string; key: string }>, event: string) =>
	regs.filter((r) => r.trigger.family === "event" && r.trigger.event === event)

const optionOf = async (sessionId: number) =>
	(await db.select({ o: schema.sessions.turnOrderOption }).from(schema.sessions).where(eq(schema.sessions.id, sessionId)))[0]!.o

const allRows = () => db.select().from(schema.registrations).orderBy(asc(schema.registrations.id))
const allSessions = () => db.select().from(schema.sessions).orderBy(asc(schema.sessions.id))
const markerOf = (genreId: string) => `${MARKER}:${genreId}`
const clearMarkerOf = (genreId: string) =>
	db.execute(sql`UPDATE system_settings SET boot_markers = boot_markers - ${markerOf(genreId)}::text WHERE id = 1`)
/** Make every pub genre visited again at the next boot, as one made before the marker was. */
const clearMarkers = async () => {
	for (const key of Object.keys(await markers()))
		if (key.startsWith(`${MARKER}:`))
			await db.execute(sql`UPDATE system_settings SET boot_markers = boot_markers - ${key}::text WHERE id = 1`)
}
const markers = async () => {
	const { readBootMarkers } = await import("$lib/server/startup/bootMarkers")
	return readBootMarkers(db as any)
}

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

describe("cost: a pub with no pub genre", () => {
	it("8 · projection touches nothing of pubGenres.ts; registerPubGenres issues the 3 statements it always did", async () => {
		const { startStatementProfile } = await import("$lib/server/utils/statementProfile")
		const { projectRegistrations } = await import("$lib/server/pipelines/registrations/project")
		const { registerPubGenres } = await import("$lib/server/pipelines/entities/pubGenres")

		const p = startStatementProfile(db)
		await projectRegistrations(db as any)
		const projected = p.stop()[0]!
		// Knowing the pub genres reuses the locks and plugin rows the pass reads anyway.
		expect(projected.count).toBeGreaterThan(0)
		// One of them is the projection's single read of `routine_groups`.
		expect(projected.count).toBeLessThanOrEqual(28)
		expect(projected.sites.filter((s) => s.includes("pipelines/entities/pubGenres.ts"))).toEqual([])

		// The plugin ids read, the active specs read, the mounts read: 3 statements,
		// the same with and without the heal (it runs only when a pub genre exists).
		const q = startStatementProfile(db)
		expect(await registerPubGenres(db as any)).toEqual([])
		const registered = q.stop()[0]!
		expect(registered.count).toBe(3)
		expect(await markers()).not.toHaveProperty(MARKER)
	})
})

describe("creation and the running app", () => {
	let all: string
	let create: string

	it("1 · scope all: one registration per (trigger, pipeline), all `pub`, stable over two restarts", async () => {
		all = await make("quest-all", "all")
		const check = async () => {
			const rows = await rowsOf(all)
			expect(rows.length).toBeGreaterThan(0)
			expect(new Set(rows.map((r) => r.origin))).toEqual(new Set(["pub"]))
			const pairs = rows.map((r) => `${r.triggerFamily}|${r.triggerRef}|${r.specSlug}`)
			expect(new Set(pairs).size).toBe(pairs.length)
			const asked = rows.filter((r) => r.triggerRef === ASKED)
			expect(asked).toHaveLength(5)
			expect(asked.filter((r) => r.isDefault)).toHaveLength(1)
			return rows
		}
		const first = await check()
		await restart()
		await restart()
		expect(shape(await check(), "quest-all")).toEqual(shape(first, "quest-all"))

		const sessionId = await newSession(all)
		const regs = await effective(sessionId)
		const responds = onEvent(regs.effective as any, RESPOND)
		expect(responds).toHaveLength(1)
		expect(responds[0]!.pipeline).toBe(`${OWNER}:spec/quest-all-respond`)

		const { registrationDoor } = await import("$lib/server/pipelines/registrations/door")
		const verdict = await registrationDoor(db as any, regs.effective as any, {
			layer: "session",
			genreId: all,
			sessionId
		})
		expect(verdict.errors).toEqual([])
	}, 240_000)

	it("2 · scope create: the create registration is the copy's, everything else is Story's, once each", async () => {
		create = await make("quest-create", "create")
		const { genreRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const source = await genreRegistrations(db as any, STORY)
		const rows = await rowsOf(create)
		expect(new Set(rows.map((r) => r.origin))).toEqual(new Set(["pub"]))
		expect(rows).toHaveLength(source.length)

		const created = rows.filter((r) => r.triggerRef === CREATED)
		expect(created).toHaveLength(1)
		expect(created[0]!.specSlug?.startsWith(`${OWNER}:spec/quest-create-`)).toBe(true)
		const others = rows.filter((r) => r.triggerRef !== CREATED)
		expect(others.every((r) => !r.specSlug!.startsWith(`${OWNER}:spec/quest-create-`))).toBe(true)
		const sourceRest = source.filter((r) => !(r.trigger.family === "event" && r.trigger.event === CREATED))
		expect(others.map((r) => r.key).sort()).toEqual(sourceRest.map((r) => r.key).sort())
		const asked = rows.filter((r) => r.triggerRef === ASKED)
		expect(asked).toHaveLength(5)
		expect(asked.filter((r) => r.isDefault)).toHaveLength(1)
		expect(asked.every((r) => r.specSlug!.startsWith("core:spec/story-turn-order"))).toBe(true)

		const regs = await effective(await newSession(create))
		const responds = onEvent(regs.effective as any, RESPOND)
		expect(responds).toHaveLength(1)
		expect(responds[0]!.pipeline).toBe("core:spec/story-respond")
	}, 240_000)

	it("3 · a plugin installed in the running app doubles nothing on a pub genre", async () => {
		const h = await import("$lib/server/sockets/plugins")
		await h.pluginsInstallLocal.handler(
			{ user: { id: adminId, isAdmin: true }, io: { to: () => ({ emit: () => {} }) } } as any,
			{ dir: resolve(process.cwd(), "src/lib/server/plugins/fixtures/unified-plugin") } as any,
			(() => {}) as any
		)
		const { projectRegistrations, projectLockedGenre } = await import(
			"$lib/server/pipelines/registrations/project"
		)
		await projectRegistrations(db as any)
		for (const id of [all, create]) await projectLockedGenre(db as any, id)
		for (const id of [all, create]) {
			const rows = await rowsOf(id)
			expect(rows.filter((r) => r.origin === "genre")).toEqual([])
			expect(rows.length).toBeGreaterThan(0)
		}
	}, 240_000)
})

describe("the heal", () => {
	const names = { all: "heal-all", create: "heal-create", bare: "heal-bare" }
	const K1 = "turn-order-asked→story-turn-order-random"
	let K2 = ""
	let all: string
	let create: string
	let bare: string
	let fresh: { all: string; create: string }
	let sessions: { moved: number; unmatched: number; change: number; dropped: number }
	let adminChange: typeof schema.registrations.$inferSelect
	let sessionDrop: typeof schema.registrations.$inferSelect
	let presetDrop: typeof schema.registrations.$inferSelect
	let keptKey: string
	let otherGenreBefore: unknown[]
	let otherGenreAfter: unknown[]
	let sessionsRegsBefore: unknown[]
	let afterHeal: Record<string, ReturnType<typeof shape>>
	let snapshotAfterHeal: { registrations: unknown[]; sessions: unknown[] }

	const nonPubGenreRows = async () => {
		const rows = await allRows()
		return rows
			.filter((r) => r.scopeKind === "genre" && !pubIds.includes(r.scopeRef))
			.map((r) => ({
				id: r.id,
				key: r.key,
				origin: r.origin,
				spec: r.specSlug,
				isDefault: r.isDefault,
				values: r.values
			}))
	}

	/** What the projection wrote before a pub genre was left out of it: the source's declared registrations at the copy's scope, origin `genre`. */
	async function doubled(genreId: string, name: string, project: boolean) {
		const { replaceRows } = await import("$lib/server/pipelines/registrations/write")
		const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
		const { genreDefaultsFor } = await import("$lib/server/pipelines/registrations/genreDefaults")
		const { lockedSpecRows } = await import("$lib/server/pipelines/registrations/project")
		const scope = { kind: "genre" as const, genreId }
		const mine = await rowsOf(genreId)
		// The state to heal: a copy holding only its copied pipelines' registrations and core's save.
		const stale = mine.filter(
			(r) => !r.specSlug!.startsWith(`${OWNER}:spec/${name}-`) && r.specSlug !== SAVE_MESSAGE_SPEC_ID
		)
		if (stale.length)
			await db.delete(schema.registrations).where(
				inArray(
					schema.registrations.id,
					stale.map((r) => r.id)
				)
			)
		if (!project) return stale.length
		const { registrations } = await genreDefaultsFor(STORY, await lockedSpecRows(db as any))
		await replaceRows(db as any, scope, registrations.map((d) => rowOfDecl(d, scope, "genre")), ["genre"])
		return stale.length
	}

	beforeAll(async () => {
		const { rowOfChange, rowOfDrop, rowOfDecl, eventRegistration, genreChangeKey } = await import(
			"$lib/server/pipelines/registrations/rows"
		)
		all = await make(names.all, "all")
		create = await make(names.create, "create")
		bare = await make(names.bare, "create")
		await doubled(all, names.all, true)
		await doubled(create, names.create, true)
		const bareStale = await doubled(bare, names.bare, false)
		expect(bareStale).toBeGreaterThan(0)

		// The doubled state: genre rows beside the pub rows.
		const doubledRows = await rowsOf(all)
		expect(doubledRows.filter((r) => r.origin === "genre").length).toBeGreaterThan(20)
		expect(doubledRows.filter((r) => r.origin === "genre" && r.triggerRef === ASKED)).toHaveLength(5)
		expect((await rowsOf(create)).filter((r) => r.origin === "genre").length).toBeGreaterThan(20)
		expect((await rowsOf(bare)).filter((r) => r.origin === "genre")).toEqual([])
		expect(doubledRows.some((r) => r.origin === "genre" && r.key === K1)).toBe(true)

		// A genre row on a pipeline the copy has no pub row for and Story does not register there.
		const scopeAll = { kind: "genre" as const, genreId: all }
		const orphan = eventRegistration(ASKED, "core:spec/story-respond")
		K2 = orphan.key
		await db.insert(schema.registrations).values(rowOfDecl(orphan, scopeAll, "genre"))

		keptKey = (await rowsOf(all)).find(
			(r) => r.origin === "pub" && r.triggerRef === ASKED && r.specSlug === `${OWNER}:spec/${names.all}-turn-order-random`
		)!.key

		// Sessions of the doubled copy.
		const moved = await newSession(all, K1)
		const unmatched = await newSession(all, K2)
		const change = await newSession(all)
		const dropped = await newSession(all)
		sessions = { moved, unmatched, change, dropped }
		await db
			.insert(schema.registrations)
			.values(rowOfChange({ key: K1, values: { n: { s: 1 } } } as any, { kind: "session", sessionId: change }, "session"))
		// An administrator's edits, made before the heal: a value change at the genre, a drop in a session and in a preset.
		const [adminRow] = await db
			.insert(schema.registrations)
			.values(rowOfChange({ key: genreChangeKey(keptKey), order: 99 } as any, scopeAll, "admin"))
			.returning()
		adminChange = adminRow!
		const [dropRow] = await db
			.insert(schema.registrations)
			.values(rowOfDrop(keptKey, { kind: "session", sessionId: dropped }, "admin"))
			.returning()
		sessionDrop = dropRow!
		const [preset] = await db.select().from(schema.sessionPresets).where(eq(schema.sessionPresets.genreId, all))
		const [presetRow] = await db
			.insert(schema.registrations)
			.values(rowOfDrop(K1, { kind: "preset", presetId: preset!.id }, "admin"))
			.returning()
		presetDrop = presetRow!
		const before = await effective(dropped)
		expect(onEvent(before.effective as any, ASKED).some((r) => r.key === keptKey)).toBe(false)

		// Fresh copies of the same scopes, made by the current rule.
		fresh = { all: await make("fresh-all", "all"), create: await make("fresh-create", "create") }

		// A genre made by `createPubGenre` is born settled; these were made before that.
		for (const id of [all, create, bare, fresh.all, fresh.create])
			expect(await markers()).toHaveProperty([markerOf(id)])
		for (const id of [all, create, bare]) await clearMarkerOf(id)
		for (const id of [all, create, bare]) expect(await markers()).not.toHaveProperty([markerOf(id)])
		otherGenreBefore = await nonPubGenreRows()
		sessionsRegsBefore = (await allRows()).filter((r) => r.scopeKind === "session")
		await restart()
		otherGenreAfter = await nonPubGenreRows()
		afterHeal = {
			all: shape(await rowsOf(all), names.all),
			create: shape(await rowsOf(create), names.create),
			bare: shape(await rowsOf(bare), names.bare)
		}
	}, 600_000)

	it("4 · each genre's rows equal a fresh copy's of its scope; the marker is written; a second boot changes nothing", async () => {
		expect(afterHeal.all).toEqual(shape(await rowsOf(fresh.all), "fresh-all"))
		expect(afterHeal.create).toEqual(shape(await rowsOf(fresh.create), "fresh-create"))
		expect(afterHeal.bare).toEqual(shape(await rowsOf(fresh.create), "fresh-create"))
		for (const id of [all, create, bare])
			expect((await rowsOf(id)).filter((r) => r.origin === "genre")).toEqual([])
		for (const id of [all, create, bare]) expect(await markers()).toHaveProperty([markerOf(id)])

		snapshotAfterHeal = { registrations: await allRows(), sessions: await allSessions() }
		const { registerPubGenres } = await import("$lib/server/pipelines/entities/pubGenres")
		const { withdrawPubGenre } = await import("$lib/server/pipelines/entities/pubGenres")
		for (const id of pubIds) withdrawPubGenre(id)
		const statements = await statementsOf(() => registerPubGenres(db as any))
		expect(statements.length).toBeGreaterThan(0)
		expect(statements.filter((s) => /^\s*(insert|update|delete)\b/i.test(s))).toEqual([])
		expect(statements.some((s) => /boot_markers/.test(s))).toBe(true)
		await restart()
		expect({ registrations: await allRows(), sessions: await allSessions() }).toEqual(snapshotAfterHeal)
	}, 600_000)

	it("5 · an administrator's edits survive the heal", async () => {
		const rows = await allRows()
		expect(rows.find((r) => r.id === adminChange.id)).toEqual(adminChange)
		expect(rows.find((r) => r.id === sessionDrop.id)).toEqual(sessionDrop)
		expect(rows.find((r) => r.id === presetDrop.id)).toEqual(presetDrop)
		const regs = await effective(sessions.dropped)
		expect(onEvent(regs.effective as any, ASKED).some((r) => r.key === keptKey)).toBe(false)
	})

	it("5b · a `pub` row deleted after the heal does not come back on the next restart", async () => {
		const rows = await rowsOf(create)
		const victim = rows.find((r) => r.origin === "pub" && r.triggerFamily === "routine") ?? rows.find((r) => r.triggerRef === RESPOND)!
		await db.delete(schema.registrations).where(eq(schema.registrations.id, victim.id))
		await restart()
		await restart()
		expect((await rowsOf(create)).some((r) => r.key === victim.key)).toBe(false)
	}, 600_000)

	it("6 · sessions land on the copy's option, or on the default; a session change moves with its key", async () => {
		expect(await optionOf(sessions.moved)).toBe(keptKeyOf("random"))
		expect(await optionOf(sessions.unmatched)).toBeNull()
		const own = (await allRows()).filter((r) => r.scopeKind === "session" && r.sessionId === sessions.change)
		expect(own.map((r) => r.key)).toEqual([keptKeyOf("random")])
		expect(own[0]!.values).toEqual({ n: { s: 1 } })
		expect(sessionsRegsBefore.length).toBeGreaterThan(0)
		function keptKeyOf(_name: string) {
			return keptKey
		}
	})

	it("7 · core and plugin genres are untouched by the heal", () => {
		expect(otherGenreBefore.length).toBeGreaterThan(0)
		expect(otherGenreAfter).toEqual(otherGenreBefore)
	})

	it("9 · a plugin's turn order option on the source is not the copy's", async () => {
		const { genreRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const { rowOfDecl, eventRegistration } = await import("$lib/server/pipelines/registrations/rows")
		const scope = { kind: "genre" as const, genreId: STORY }
		const decl = eventRegistration(ASKED, "core:spec/story-respond")
		const [row] = await db
			.insert(schema.registrations)
			.values(rowOfDecl(decl, scope, "package:demo.excluded"))
			.returning()
		try {
			expect((await genreRegistrations(db as any, STORY)).some((r) => r.key === decl.key)).toBe(true)
			const copy = await make("pkg-all", "all")
			expect((await rowsOf(copy)).some((r) => r.key === decl.key)).toBe(false)
			expect((await rowsOf(copy)).some((r) => r.origin !== "pub")).toBe(false)
		} finally {
			await db.delete(schema.registrations).where(eq(schema.registrations.id, row!.id))
		}
	}, 240_000)
})

/** A copy as an older start left it, before its registrations were settled: its own create and core's save as `pub` rows, the source's declared registrations as `genre` rows. */
async function asUnsettledCopy(genreId: string, name: string) {
	const { replaceRows } = await import("$lib/server/pipelines/registrations/write")
	const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
	const { genreDefaultsFor } = await import("$lib/server/pipelines/registrations/genreDefaults")
	const { lockedSpecRows } = await import("$lib/server/pipelines/registrations/project")
	const mine = await rowsOf(genreId)
	const stale = mine.filter(
		(r) => !r.specSlug!.startsWith(`${OWNER}:spec/${name}-`) && r.specSlug !== SAVE_MESSAGE_SPEC_ID
	)
	if (stale.length)
		await db.delete(schema.registrations).where(
			inArray(
				schema.registrations.id,
				stale.map((r) => r.id)
			)
		)
	const scope = { kind: "genre" as const, genreId }
	const { registrations } = await genreDefaultsFor(STORY, await lockedSpecRows(db as any))
	await replaceRows(db as any, scope, registrations.map((d) => rowOfDecl(d, scope, "genre")), ["genre"])
	await clearMarkerOf(genreId)
}

/** A session of the genre on its first preset. */
async function newPresetSession(genreId: string) {
	const [preset] = await db
		.select()
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.genreId, genreId))
		.orderBy(asc(schema.sessionPresets.id))
	const [s] = await db
		.insert(schema.sessions)
		.values({ userId: adminId, isGroup: false, name: "pgn1-fix", genreId, presetId: preset!.id })
		.returning()
	return { sessionId: s!.id, presetId: preset!.id }
}

async function presetRegisters(presetId: number, event: string, pipeline: string, isDefault = false) {
	const { rowOfDecl, eventRegistration } = await import("$lib/server/pipelines/registrations/rows")
	const decl = { ...eventRegistration(event, pipeline), ...(isDefault ? { default: true as const } : {}) }
	await db
		.insert(schema.registrations)
		.values(rowOfDecl(decl as any, { kind: "preset", presetId }, "admin"))
	return decl.key
}

/** The `[genres]` log lines a restart wrote. */
async function genreLogsOf(work: () => Promise<unknown>): Promise<string[]> {
	const lines: string[] = []
	const spy = vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => {
		lines.push(a.map(String).join(" "))
	})
	try {
		await work()
	} finally {
		spy.mockRestore()
	}
	return lines.filter((l) => l.startsWith("[genres]"))
}

describe("item 1 · a create-only copy whose preset binds its own pipeline", () => {
	// Pipelines of another copy of Story (made in the first block): published, and fit for these events.
	const OWN_REPLY = `${OWNER}:spec/quest-all-respond`
	const OWN_OPTION = `${OWNER}:spec/quest-all-turn-order-random`
	let bound: string
	let plain: string
	let boundDefault: string
	let boundOffer: string
	let logs: string[]
	let presetKeys: { default: string; offer: string }
	let sessionOf: Record<string, { sessionId: number; presetId: number }> = {}

	beforeAll(async () => {
		bound = await make("own-reply", "create")
		plain = await make("no-binding", "create")
		boundDefault = await make("own-default", "create")
		boundOffer = await make("own-offer", "create")
		for (const [id, name] of [
			[bound, "own-reply"],
			[plain, "no-binding"],
			[boundDefault, "own-default"],
			[boundOffer, "own-offer"]
		] as const)
			await asUnsettledCopy(id, name)
		for (const id of [bound, plain, boundDefault, boundOffer]) sessionOf[id] = await newPresetSession(id)
		await presetRegisters(sessionOf[bound]!.presetId, RESPOND, OWN_REPLY)
		presetKeys = {
			default: await presetRegisters(sessionOf[boundDefault]!.presetId, ASKED, OWN_OPTION, true),
			offer: await presetRegisters(sessionOf[boundOffer]!.presetId, ASKED, OWN_OPTION, false)
		}
		logs = await genreLogsOf(restart)
	}, 600_000)

	it("ends with exactly one reply: the preset's own where it binds one, the source's where it binds none", async () => {
		const ownRegs = await effective(sessionOf[bound]!.sessionId)
		const replies = onEvent(ownRegs.effective as any, RESPOND)
		expect(replies.map((r) => r.pipeline)).toEqual([OWN_REPLY])
		expect((await rowsOf(bound)).filter((r) => r.triggerRef === RESPOND)).toEqual([])
		expect((await rowsOf(bound)).filter((r) => r.origin === "genre")).toEqual([])

		const plainRegs = await effective(sessionOf[plain]!.sessionId)
		expect(onEvent(plainRegs.effective as any, RESPOND).map((r) => r.pipeline)).toEqual(["core:spec/story-respond"])
	})

	it("counts what it did not write, per genre, in its log line", () => {
		const line = logs.find((l) => l.includes(`'${bound}'`))
		expect(line).toBeDefined()
		expect(Number(/(\d+) not written because a preset binds its own/.exec(line!)?.[1])).toBeGreaterThan(0)
		const other = logs.find((l) => l.includes(`'${plain}'`))
		expect(other).toBeDefined()
		expect(/ 0 not written because a preset binds its own/.test(other!)).toBe(true)
	})

	it("turn order: the source's options are written, and one default runs whether or not the preset marks its own", async () => {
		const sourceDefault = (await rowsOf(plain)).find((r) => r.triggerRef === ASKED && r.isDefault)!.key
		for (const id of [boundDefault, boundOffer]) {
			const genreAsked = (await rowsOf(id)).filter((r) => r.triggerRef === ASKED)
			expect(genreAsked).toHaveLength(5)
			expect(genreAsked.filter((r) => r.isDefault)).toHaveLength(1)
			expect(genreAsked.find((r) => r.isDefault)!.key).toBe(sourceDefault)
		}
		const withDefault = onEvent((await effective(sessionOf[boundDefault]!.sessionId)).effective as any, ASKED)
		expect(withDefault).toHaveLength(6)
		const marked = withDefault.filter((r: any) => r.default === true)
		expect(marked.map((r) => r.key)).toEqual([presetKeys.default])

		const offer = onEvent((await effective(sessionOf[boundOffer]!.sessionId)).effective as any, ASKED)
		expect(offer).toHaveLength(6)
		expect(offer.filter((r: any) => r.default === true).map((r) => r.key)).toEqual([sourceDefault])
		expect(offer.some((r) => r.key === presetKeys.offer)).toBe(true)
	})

	it("a second start writes nothing", async () => {
		const before = { registrations: await allRows(), sessions: await allSessions() }
		await restart()
		expect({ registrations: await allRows(), sessions: await allSessions() }).toEqual(before)
	}, 600_000)
})

describe("item 2 · a copy's pipelines are identified exactly", () => {
	it("`quest` beside `quest-turn`, both of Story with scope all: each keeps its own five turn orders, one default and one reply", async () => {
		const quest = await make("quest", "all")
		const questTurn = await make("quest-turn", "all")
		const { projectRegistrations, projectLockedGenre } = await import(
			"$lib/server/pipelines/registrations/project"
		)
		await projectRegistrations(db as any)
		for (const id of [quest, questTurn]) await projectLockedGenre(db as any, id)
		// Both visited again, as genres made before the marker were.
		await clearMarkerOf(quest)
		await clearMarkerOf(questTurn)
		await restart()

		for (const [id, name] of [
			[quest, "quest"],
			[questTurn, "quest-turn"]
		] as const) {
			const rows = await rowsOf(id)
			expect(new Set(rows.map((r) => r.origin))).toEqual(new Set(["pub"]))
			const asked = rows.filter((r) => r.triggerRef === ASKED)
			expect(asked).toHaveLength(5)
			expect(asked.filter((r) => r.isDefault)).toHaveLength(1)
			expect(asked.every((r) => r.specSlug!.startsWith(`${OWNER}:spec/${name}-turn-order`))).toBe(true)
			const { sessionId } = await newPresetSession(id)
			const regs = (await effective(sessionId)).effective as any
			const replies = onEvent(regs, RESPOND)
			expect(replies.map((r) => r.pipeline)).toEqual([`${OWNER}:spec/${name}-respond`])
			const options = onEvent(regs, ASKED)
			expect(options).toHaveLength(5)
			expect(options.filter((r: any) => r.default === true)).toHaveLength(1)
			expect(options.every((r) => r.pipeline.startsWith(`${OWNER}:spec/${name}-turn-order`))).toBe(true)
		}
	}, 600_000)

	it("the copy rule is one function: the slug the copy got is the slug it gives", async () => {
		const { copySlugOf } = await import("$lib/server/pipelines/entities/pubGenres")
		expect(copySlugOf(OWNER, "quest", STORY, "core:spec/story-turn-order-random")).toBe(
			`${OWNER}:spec/quest-turn-order-random`
		)
		expect(copySlugOf(OWNER, "quest-turn", STORY, "core:spec/story-respond")).toBe(
			`${OWNER}:spec/quest-turn-respond`
		)
		const copied = await db
			.select({ slug: schema.pipelineSpecs.slug })
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, `${OWNER}:spec/quest-turn-order-random`))
		expect(copied).toHaveLength(1)
	})
})

describe("item 3 · pub genres are known before the first projection", () => {
	it("a copy that still carries its create lock keeps no `genre` row over three starts", async () => {
		const id = await make("lock-era", "all")
		const [create] = await db
			.select({ id: schema.pipelineSpecs.activeVersionId })
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, `${OWNER}:spec/lock-era-create`))
		await db
			.update(schema.pipelineSpecVersions)
			.set({ inputGenre: id, inputEvent: CREATED })
			.where(eq(schema.pipelineSpecVersions.id, create!.id!))

		const { withdrawPubGenre, isPubGenre, pubGenreSources } = await import(
			"$lib/server/pipelines/entities/pubGenres"
		)
		const { genreDefaultsFor } = await import("$lib/server/pipelines/registrations/genreDefaults")
		const { lockedSpecRows, projectRegistrations } = await import("$lib/server/pipelines/registrations/project")

		// Not vacuous: left to the projection, the lock gives this genre defaults to write.
		withdrawPubGenre(id)
		expect((await genreDefaultsFor(id, await lockedSpecRows(db as any))).registrations.length).toBeGreaterThan(0)

		// The first projection of a boot runs with an empty registry and still answers.
		for (const g of pubIds) withdrawPubGenre(g)
		expect(pubGenreSources().has(id)).toBe(false)
		expect(isPubGenre(id)).toBe(false)
		await projectRegistrations(db as any)
		expect(pubGenreSources().has(id)).toBe(false)
		expect(isPubGenre(id)).toBe(true)
		expect((await rowsOf(id)).filter((r) => r.origin === "genre")).toEqual([])

		for (let boot = 0; boot < 3; boot++) {
			await restart()
			expect((await rowsOf(id)).filter((r) => r.origin === "genre")).toEqual([])
			expect((await rowsOf(id)).length).toBeGreaterThan(0)
		}
	}, 600_000)

	it("a plugin's or core's genre is not taken for a pub genre", async () => {
		const { isPubGenre } = await import("$lib/server/pipelines/entities/pubGenres")
		expect(isPubGenre(STORY)).toBe(false)
		const { projectRegistrations } = await import("$lib/server/pipelines/registrations/project")
		await projectRegistrations(db as any)
		expect(isPubGenre(STORY)).toBe(false)
		expect((await rowsOf(STORY)).filter((r) => r.origin === "genre").length).toBeGreaterThan(0)
	})
})

describe("item 4 · one marker per genre", () => {
	const CREATE_OF = (name: string) => `${OWNER}:spec/${name}-create`

	it("a genre whose source is unknown is settled at the first start its source is known", async () => {
		const id = await make("late-source", "create")
		await asUnsettledCopy(id, "late-source")
		const [create] = await db
			.select({ id: schema.pipelineSpecs.activeVersionId })
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, CREATE_OF("late-source")))
		const [link] = await db
			.select({ from: schema.pipelineSpecVersions.derivedFromSpecVersionId })
			.from(schema.pipelineSpecVersions)
			.where(eq(schema.pipelineSpecVersions.id, create!.id!))
		expect(link!.from).not.toBeNull()
		const setLink = (value: number | null) =>
			db
				.update(schema.pipelineSpecVersions)
				.set({ derivedFromSpecVersionId: value })
				.where(eq(schema.pipelineSpecVersions.id, create!.id!))

		await setLink(null)
		const before = await rowsOf(id)
		await restart()
		expect(await markers()).not.toHaveProperty([markerOf(id)])
		expect(await rowsOf(id)).toEqual(before)

		await setLink(link!.from)
		await restart()
		expect(await markers()).toHaveProperty([markerOf(id)])
		const rows = await rowsOf(id)
		expect(rows.filter((r) => r.origin === "genre")).toEqual([])
		expect(rows.filter((r) => r.triggerRef === ASKED)).toHaveLength(5)
		expect(rows.some((r) => r.triggerRef === RESPOND)).toBe(true)
	}, 600_000)

	it("a genre already settled is not touched again: a deleted `pub` row stays deleted over two starts", async () => {
		const id = idOf("late-source")
		const victim = (await rowsOf(id)).find((r) => r.origin === "pub" && r.triggerRef === RESPOND)!
		await db.delete(schema.registrations).where(eq(schema.registrations.id, victim.id))
		await restart()
		await restart()
		expect((await rowsOf(id)).some((r) => r.key === victim.key)).toBe(false)
	}, 600_000)

	it("a genre made after the marker is born settled and never visited", async () => {
		const id = await make("born-settled", "create")
		expect(await markers()).toHaveProperty([markerOf(id)])
		const victim = (await rowsOf(id)).find((r) => r.origin === "pub" && r.triggerRef === RESPOND)!
		await db.delete(schema.registrations).where(eq(schema.registrations.id, victim.id))
		await restart()
		expect((await rowsOf(id)).some((r) => r.key === victim.key)).toBe(false)
	}, 600_000)

	it("a genre that fails does not stop the others, and is retried at the next start", async () => {
		const failing = await make("fails-first", "create")
		const passing = await make("passes-after", "create")
		for (const [id, name] of [
			[failing, "fails-first"],
			[passing, "passes-after"]
		] as const)
			await asUnsettledCopy(id, name)
		// A row of another origin on the key the source's registration would take: the write is refused.
		const { rowOfDecl, eventRegistration } = await import("$lib/server/pipelines/registrations/rows")
		const blocker = eventRegistration(RESPOND, "core:spec/story-respond")
		await db
			.delete(schema.registrations)
			.where(
				and(
					eq(schema.registrations.scopeKind, "genre"),
					eq(schema.registrations.scopeRef, failing),
					eq(schema.registrations.key, blocker.key)
				)
			)
		const [held] = await db
			.insert(schema.registrations)
			.values(rowOfDecl(blocker, { kind: "genre", genreId: failing }, "admin"))
			.returning()
		const failingBefore = await rowsOf(failing)

		await restart()
		expect(await markers()).not.toHaveProperty([markerOf(failing)])
		expect(await markers()).toHaveProperty([markerOf(passing)])
		expect(await rowsOf(failing)).toEqual(failingBefore)
		expect((await rowsOf(passing)).filter((r) => r.origin === "genre")).toEqual([])

		await db.delete(schema.registrations).where(eq(schema.registrations.id, held!.id))
		await restart()
		expect(await markers()).toHaveProperty([markerOf(failing)])
		expect((await rowsOf(failing)).filter((r) => r.origin === "genre")).toEqual([])
		expect((await rowsOf(failing)).some((r) => r.triggerRef === RESPOND)).toBe(true)
	}, 600_000)
})
