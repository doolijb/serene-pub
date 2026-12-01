/**
 * A plugin's turn order options end to end (rulings TQ1, TQ4, TQ5, TQ8, owner
 * 2026-11-19): installed and projected as genre-scope rows that are never a
 * default, refused at install before anything is written, waiting for a genre
 * that is not installed, cleared from the sessions that chose them when the
 * plugin is uninstalled or disabled, and restored to no session by a reinstall
 * or a re-enable. A second boot changes nothing.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { and, asc, eq } from "drizzle-orm"
import "@serene-pub/core-catalog"
import { coreEvents, eventIdOf, registrationKeyOf, sessionEvents } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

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
vi.mock("$lib/server/embedding/vectorizationQueue", () => ({
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {}
}))
vi.mock("$lib/server/sockets/utils/userPush", async (orig) => ({
	...(await orig<Record<string, unknown>>()),
	pushToUser: vi.fn()
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", async (orig) => ({
	...(await orig<Record<string, unknown>>()),
	emitToUserRedacted: vi.fn(async () => {}),
	broadcastToSessionUsers: vi.fn(async () => {})
}))
// The real emit, observed: `session-updated` is the event under test.
vi.mock("$lib/server/pipelines/runtime/sessionEvents", async (orig) => {
	const actual = await orig<Record<string, any>>()
	return { ...actual, emitSessionEvent: vi.fn(actual.emitSessionEvent) }
})

// The real row writer, observed: its last call in a pass marks the pass's end.
vi.mock("$lib/server/pipelines/registrations/write", async (orig) => {
	const actual = await orig<Record<string, any>>()
	return { ...actual, replaceRows: vi.fn(actual.replaceRows) }
})

const FIXTURE = resolve(process.cwd(), "src/lib/server/plugins/fixtures/unified-plugin")
const STORY = "core:genre/story"
const TALLY = "demo.unified:genre/tally"
const ASKED = eventIdOf(coreEvents.turnOrderAsked)
const PUSH_IO_KEY = Symbol.for("serene-pub.pluginPushIo")
const stubIo = { to: () => ({ emit: () => {} }), emit: () => {} }

let db: TestDb
let dataDir: string
let srcRoot: string
let priorDataDir: string | undefined
let ownerId: number
let adminId: number
let aliceId: number
let bramId: number
let storyPresetId: number

const optionKey = (slug: string) => registrationKeyOf({ family: "event", event: ASKED }, `${slug}:spec/turn-order`)
const randomKey = () => registrationKeyOf({ family: "event", event: ASKED }, "core:spec/story-turn-order-random")

type PackageOptions = {
	slug: string
	name?: string
	genre?: string
	label?: string
	/** The option's registration after `register()`, for a refusal case. */
	option?: (decl: Record<string, unknown>) => Record<string, unknown>
	/** False: the manifest and the folder ship no pipeline. */
	ship?: boolean
}

/** A package that adds one turn order option, built in a folder of its own. */
async function makePackage(o: PackageOptions): Promise<string> {
	const { register } = await import("@serene-pub/sdk")
	const { roundRobinTurnOrder, storyGenre } = await import("@serene-pub/core-catalog")
	const { documentFileName } = await import("./pluginPackage")
	const genre = o.genre ?? STORY
	const specId = `${o.slug}:spec/turn-order`
	const doc = roundRobinTurnOrder({ ...storyGenre, id: genre } as typeof storyGenre, { id: specId })
	const decl = { ...register(coreEvents.turnOrderAsked, doc, { label: o.label ?? "Natural hand-off" }) }
	const dir = await mkdtemp(join(srcRoot, `${o.slug}-`))
	const build = join(dir, "dist/plugin")
	await mkdir(join(build, "pipelines"), { recursive: true })
	const ship = o.ship !== false
	if (ship) await writeFile(join(build, "pipelines", documentFileName(specId)), JSON.stringify(doc))
	await writeFile(
		join(build, "manifest.json"),
		JSON.stringify({
			schemaVersion: 1,
			slug: o.slug,
			name: o.name ?? "Turn Tricks",
			version: "1.0.0",
			pipelines: ship ? [{ id: specId, version: "1.0.0", nodes: doc.nodes.length, presets: [] }] : [],
			turnOrderOptions: [{ genre, option: o.option ? o.option(decl) : decl }]
		})
	)
	return dir
}

const install = async (dir: string) => (await import("./install")).installPluginPackage(db as any, dir)
const switchOn = (slug: string) =>
	db.update(schema.plugins).set({ enabled: true }).where(eq(schema.plugins.pluginId, slug))
const project = async () =>
	(await import("$lib/server/pipelines/registrations/project")).projectRegistrations(db as any)
const boot = async () => (await import("$lib/server/pipelines/boot/bootstrap")).bootstrapPipelines(db as any)

const optionRows = (slug: string) =>
	db
		.select()
		.from(schema.registrations)
		.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.origin, `package:${slug}`)))
		.orderBy(asc(schema.registrations.id))
const pluginRows = (slug: string) => db.select().from(schema.plugins).where(eq(schema.plugins.pluginId, slug))

/** The key of the genre's own default on Turn order asked. */
const genreDefaultKey = async (genreId: string) => {
	const rows = await db
		.select()
		.from(schema.registrations)
		.where(
			and(
				eq(schema.registrations.scopeKind, "genre"),
				eq(schema.registrations.scopeRef, genreId),
				eq(schema.registrations.triggerRef, ASKED),
				eq(schema.registrations.isDefault, true)
			)
		)
	return rows.map((r) => r.key)
}

/** A Story session of the owner with two characters seated. */
async function makeStory(): Promise<number> {
	const [s] = await db
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: true, name: "tq", presetId: storyPresetId })
		.returning()
	for (const [i, characterId] of [aliceId, bramId].entries())
		await db
			.insert(schema.sessionCharacters)
			.values({ sessionId: s.id, characterId, isActive: true, position: i })
	return s.id
}
const columnOf = async (sessionId: number) =>
	(await db.select({ o: schema.sessions.turnOrderOption }).from(schema.sessions).where(eq(schema.sessions.id, sessionId)))[0]!.o
const choose = async (sessionId: number, key: string) => {
	const { setTurnOrderOption } = await import("$lib/server/sessions/settings")
	expect(await setTurnOrderOption(db as any, sessionId, key)).toEqual({})
}
/** A package installed, switched on and projected. */
async function plugin(o: PackageOptions) {
	const dir = await makePackage(o)
	const report = await install(dir)
	await switchOn(o.slug)
	await project()
	return { dir, report }
}
const turnOrderField = async (sessionId: number) => {
	const { settingsForm, formFields } = await import("$lib/server/sessions/settingsForm")
	const form = await settingsForm(db as any, sessionId, { userId: ownerId, isAdmin: false })
	return formFields(form).find((f) => f.address.kind === "turnOrderOption")
}

const pushedForms = async () => {
	const { pushToUser } = await import("$lib/server/sockets/utils/userPush")
	return vi
		.mocked(pushToUser)
		.mock.calls.filter((c) => c[1] === "sessions:settingsForm")
		.map((c) => ({ userId: c[0], form: c[2] as any }))
}
const pushedFrames = async () => {
	const { emitToUserRedacted } = await import("$lib/server/sockets/utils/broadcastHelpers")
	return vi
		.mocked(emitToUserRedacted)
		.mock.calls.filter((c) => c[2] === "sessions:turnOrder")
		.map((c) => ({ userId: c[1], data: c[3] as any }))
}
const sessionUpdates = async () => {
	const { emitSessionEvent } = await import("$lib/server/pipelines/runtime/sessionEvents")
	return vi
		.mocked(emitSessionEvent)
		.mock.calls.map((c) => c[1])
		.filter((o) => o.event === sessionEvents.sessionUpdated)
		.map((o) => o.payload as { sessionId: number; changed: string[]; cause: unknown })
}
const settle = async () => (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
const resetObservers = async () => {
	vi.clearAllMocks()
}

const adminSocket = () => ({ user: { id: adminId, isAdmin: true }, io: stubIo }) as any

beforeAll(async () => {
	priorDataDir = process.env.SERENE_PUB_DATA_DIR
	process.env.SP_PLUGINS_ENABLED = "1"
	dataDir = await mkdtemp(join(tmpdir(), "serene-pub-tq2-data-"))
	srcRoot = await mkdtemp(join(tmpdir(), "serene-pub-tq2-src-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await boot()
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "tq-owner")).id
	const [admin] = await db.insert(schema.users).values({ username: "tq-admin", isAdmin: true }).returning()
	adminId = admin.id
	const [a] = await db.insert(schema.characters).values({ userId: ownerId, name: "Alice", description: "A guide." }).returning()
	const [b] = await db.insert(schema.characters).values({ userId: ownerId, name: "Bram", description: "A smith." }).returning()
	aliceId = a.id
	bramId = b.id
	const [preset] = await db
		.select({ id: schema.sessionPresets.id })
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.seedKey, "core-story-minimal"))
	storyPresetId = preset!.id
}, 240_000)

afterEach(async () => {
	await settle()
	delete (globalThis as Record<symbol, unknown>)[PUSH_IO_KEY]
	process.env.SP_PLUGINS_ENABLED = "1"
})

afterAll(async () => {
	delete process.env.SP_PLUGINS_ENABLED
	if (priorDataDir === undefined) delete process.env.SERENE_PUB_DATA_DIR
	else process.env.SERENE_PUB_DATA_DIR = priorDataDir
	const { releaseDataDir } = await import("$lib/server/utils/testDb")
	await releaseDataDir(dataDir)
	await rm(srcRoot, { recursive: true, force: true })
}, 60_000)

describe("a plugin's turn order options", () => {
	it("1 · installs without a warning, projects one row that is no default, and is offered to a session", async () => {
		const before = await genreDefaultKey(STORY)
		const { report } = await plugin({ slug: "demo.tq1" })
		expect(report.warnings.filter((w) => /turn order/i.test(w))).toEqual([])
		const rows = await optionRows("demo.tq1")
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({
			scopeKind: "genre",
			scopeRef: STORY,
			origin: "package:demo.tq1",
			isDefault: false,
			key: optionKey("demo.tq1")
		})
		expect(await genreDefaultKey(STORY)).toEqual(before)

		const sessionId = await makeStory()
		const { registrationsOn } = await import("$lib/server/pipelines/registrations/resolve")
		const { run } = await registrationsOn(db as any, sessionId, ASKED)
		expect(run.map((r) => r.key)).toEqual(before)
		await choose(sessionId, optionKey("demo.tq1"))
		expect(await columnOf(sessionId)).toBe(optionKey("demo.tq1"))
		await db.update(schema.sessions).set({ turnOrderOption: null }).where(eq(schema.sessions.id, sessionId))

		const field = await turnOrderField(sessionId)
		expect(field?.members?.find((m) => m.key === optionKey("demo.tq1"))?.label).toBe("Natural hand-off")
		expect(field?.value).toBe(before[0])
	})

	it("2 · never a default: a stored option marked default projects as no default", async () => {
		await plugin({ slug: "demo.tq2" })
		const before = await genreDefaultKey(STORY)
		const [row] = await pluginRows("demo.tq2")
		const manifest = row!.manifest as any
		manifest.turnOrderOptions[0].option.default = true
		await db.update(schema.plugins).set({ manifest }).where(eq(schema.plugins.pluginId, "demo.tq2"))
		await project()
		const rows = await optionRows("demo.tq2")
		expect(rows).toHaveLength(1)
		expect(rows[0]!.isDefault).toBe(false)
		expect(await genreDefaultKey(STORY)).toEqual(before)
		const { registrationsOn } = await import("$lib/server/pipelines/registrations/resolve")
		const { run } = await registrationsOn(db as any, await makeStory(), ASKED)
		expect(run.map((r) => r.key)).toEqual(before)
	})

	it("3 · a second projection writes nothing", async () => {
		await plugin({ slug: "demo.tq3" })
		const before = await optionRows("demo.tq3")
		expect(before).toHaveLength(1)
		const again = await project()
		expect(again.turnOrderOptions).toEqual({ changed: false, cleared: [] })
		expect(await optionRows("demo.tq3")).toEqual(before)
	})

	describe("4 · refusals write nothing", () => {
		const refused = async (slug: string, o: Partial<PackageOptions>, fragment: RegExp) => {
			const dir = await makePackage({ slug, ...o })
			await expect(install(dir)).rejects.toThrow(new RegExp(`'${slug}' cannot install: .*${fragment.source}`))
			expect(await pluginRows(slug)).toEqual([])
			expect(
				await db.select().from(schema.registrations).where(eq(schema.registrations.origin, `package:${slug}`))
			).toEqual([])
		}
		it("an option that marks default", () =>
			refused("demo.tq4a", { option: (d) => ({ ...d, default: true }) }, /never changes a genre's default/))
		it("an option running a pipeline the package does not ship", () =>
			refused("demo.tq4b", { ship: false }, /which this package does not ship/))
		it("an unknown core genre", () =>
			refused("demo.tq4c", { genre: "core:genre/nonesuch" }, /core ships no genre 'core:genre\/nonesuch'/))
		it("the package's own genre", () =>
			refused("demo.tq4d", { genre: "demo.tq4d:genre/own" }, /own genre has its options in its defaults/))
	})

	describe("5 · a genre that is not installed", () => {
		it("waits with a warning, and is written once the genre arrives (TQ4)", async () => {
			const slug = "demo.tq5"
			const dir = await makePackage({ slug, genre: TALLY })
			const report = await install(dir)
			const sentence = `"Turn Tricks" offers the turn order "Natural hand-off" for the genre "${TALLY}", which is not installed; it will be offered once that genre is.`
			expect(report.warnings.filter((w) => w === sentence)).toHaveLength(1)
			await switchOn(slug)
			await project()
			expect(await optionRows(slug)).toEqual([])
			await boot()
			expect(await optionRows(slug)).toEqual([])

			const tallyDir = await mkdtemp(join(srcRoot, "tally-"))
			await cp(FIXTURE, tallyDir, { recursive: true })
			// The genre's package arrives through the install tail the socket and the upload share:
			// the option's row appears with no projection called here.
			const { installPackageFromDir } = await import("$lib/server/sockets/plugins")
			await installPackageFromDir(tallyDir, { via: "test" })
			const rows = await optionRows(slug)
			expect(rows).toHaveLength(1)
			expect(rows[0]).toMatchObject({ scopeRef: TALLY, isDefault: false, key: optionKey(slug) })

			const booted = await boot()
			expect(booted.registrations?.turnOrderOptions.changed).toBe(false)
			expect(await optionRows(slug)).toEqual(rows)
		}, 240_000)
	})

	describe("withdrawing an option", () => {
		it("6 · uninstall clears the choice and tells the owner (TQ5)", async () => {
			const slug = "demo.tq6"
			await plugin({ slug })
			const key = optionKey(slug)
			const sessionA = await makeStory()
			const sessionB = await makeStory()
			const sessionC = await makeStory()
			await choose(sessionA, key)
			await choose(sessionB, randomKey())
			// An administrator's preset naming the option.
			const [preset] = await db
				.insert(schema.sessionPresets)
				.values({ name: "Admin's story", genreId: STORY })
				.returning()
			const { rowOfChange } = await import("$lib/server/pipelines/registrations/rows")
			await db
				.insert(schema.registrations)
				.values(rowOfChange({ key, default: true }, { kind: "preset", presetId: preset!.id }, "admin"))
			await resetObservers()

			const { pluginsUninstall } = await import("$lib/server/sockets/plugins")
			await pluginsUninstall.handler(adminSocket(), { pluginId: slug } as any, vi.fn() as any)
			await settle()

			expect(await columnOf(sessionA)).toBeNull()
			expect(await columnOf(sessionB)).toBe(randomKey())
			expect(await columnOf(sessionC)).toBeNull()
			expect(await optionRows(slug)).toEqual([])
			const adminRows = await db
				.select()
				.from(schema.registrations)
				.where(and(eq(schema.registrations.scopeKind, "preset"), eq(schema.registrations.scopeRef, String(preset!.id))))
			expect(adminRows.map((r) => r.key)).toEqual([key])

			const forms = await pushedForms()
			expect(forms.map((f) => [f.userId, f.form.sessionId])).toEqual([[ownerId, sessionA]])
			const field = (await import("$lib/server/sessions/settingsForm")).formFields(forms[0]!.form).find(
				(f) => f.address.kind === "turnOrderOption"
			)
			expect(field?.value).toBe((await genreDefaultKey(STORY))[0])
			expect(field?.members?.map((m) => m.key)).not.toContain(key)
			expect((await pushedFrames()).map((f) => [f.userId, f.data.sessionId])).toEqual([[ownerId, sessionA]])
			// Observed on a spy over the real `emitSessionEvent`.
			const updates = await sessionUpdates()
			expect(updates).toHaveLength(1)
			expect(updates[0]).toMatchObject({ sessionId: sessionA, changed: ["turnOrderOption"], cause: { kind: "system" } })
			expect(updates[0]!.cause).toEqual({ kind: "system" })
		})

		// The push stubs cannot express a user with no socket, so this checks the subsystem-off path only.
		it("7 · uninstall with the plugin subsystem off clears the choice and throws nothing", async () => {
			const slug = "demo.tq7"
			await plugin({ slug })
			const sessionId = await makeStory()
			await choose(sessionId, optionKey(slug))
			await resetObservers()
			process.env.SP_PLUGINS_ENABLED = "0"
			const { pluginsUninstall } = await import("$lib/server/sockets/plugins")
			await expect(
				pluginsUninstall.handler(adminSocket(), { pluginId: slug } as any, vi.fn() as any)
			).resolves.toBeDefined()
			expect(await columnOf(sessionId)).toBeNull()
			expect(await optionRows(slug)).toEqual([])
			expect(await pluginRows(slug)).toEqual([])
		})

		it("8 · disable with the subsystem on clears at once; re-enabling restores no choice (TQ8)", async () => {
			const slug = "demo.tq8"
			await plugin({ slug })
			const sessionId = await makeStory()
			await choose(sessionId, optionKey(slug))
			;(globalThis as Record<symbol, unknown>)[PUSH_IO_KEY] = stubIo
			await resetObservers()
			const { pluginsSetEnabled } = await import("$lib/server/sockets/plugins")
			await pluginsSetEnabled.handler(adminSocket(), { pluginId: slug, enabled: false } as any, vi.fn() as any)
			await settle()
			expect(await columnOf(sessionId)).toBeNull()
			expect(await optionRows(slug)).toEqual([])
			const forms = await pushedForms()
			expect(forms.map((f) => [f.userId, f.form.sessionId])).toEqual([[ownerId, sessionId]])
			expect(
				(await import("$lib/server/sessions/settingsForm"))
					.formFields(forms[0]!.form)
					.find((f) => f.address.kind === "turnOrderOption")?.value
			).toBe((await genreDefaultKey(STORY))[0])

			await pluginsSetEnabled.handler(adminSocket(), { pluginId: slug, enabled: true } as any, vi.fn() as any)
			await settle()
			expect(await optionRows(slug)).toHaveLength(1)
			expect(await columnOf(sessionId)).toBeNull()
		})

		it("8b · the form pushed on a disable does not list the withdrawn option", async () => {
			const slug = "demo.tq8b"
			await plugin({ slug })
			const sessionId = await makeStory()
			await choose(sessionId, optionKey(slug))
			;(globalThis as Record<symbol, unknown>)[PUSH_IO_KEY] = stubIo
			await resetObservers()
			const { pluginsSetEnabled } = await import("$lib/server/sockets/plugins")
			await pluginsSetEnabled.handler(adminSocket(), { pluginId: slug, enabled: false } as any, vi.fn() as any)
			await settle()
			const forms = await pushedForms()
			expect(forms).toHaveLength(1)
			expect(
				(await import("$lib/server/sessions/settingsForm"))
					.formFields(forms[0]!.form)
					.find((f) => f.address.kind === "turnOrderOption")
					?.members?.map((m) => m.key)
			).not.toContain(optionKey(slug))
		})

		it("8c · the owner is told after the whole projection pass, not part way through it", async () => {
			const slug = "demo.tq8c"
			await plugin({ slug })
			const sessionId = await makeStory()
			await choose(sessionId, optionKey(slug))
			await db.update(schema.plugins).set({ enabled: false }).where(eq(schema.plugins.pluginId, slug))
			;(globalThis as Record<symbol, unknown>)[PUSH_IO_KEY] = stubIo
			await resetObservers()
			const report = await project()
			await settle()
			expect(report.turnOrderOptions.cleared).toEqual([sessionId])
			const { replaceRows } = await import("$lib/server/pipelines/registrations/write")
			const { pushToUser } = await import("$lib/server/sockets/utils/userPush")
			const writes = vi.mocked(replaceRows).mock.invocationCallOrder
			const pushes = vi
				.mocked(pushToUser)
				.mock.calls.flatMap((c, i) =>
					c[1] === "sessions:settingsForm" ? [vi.mocked(pushToUser).mock.invocationCallOrder[i]!] : []
				)
			expect(writes.length).toBeGreaterThan(1)
			expect(pushes).toHaveLength(1)
			expect(Math.max(...writes)).toBeLessThan(pushes[0]!)
		})

		it("9 · disable with the subsystem off takes effect at the next boot, and a second boot changes nothing (TQ8)", async () => {
			const slug = "demo.tq9"
			await plugin({ slug })
			const sessionId = await makeStory()
			await choose(sessionId, optionKey(slug))
			process.env.SP_PLUGINS_ENABLED = "0"
			const { pluginsSetEnabled } = await import("$lib/server/sockets/plugins")
			await pluginsSetEnabled.handler(adminSocket(), { pluginId: slug, enabled: false } as any, vi.fn() as any)
			expect(await columnOf(sessionId)).toBe(optionKey(slug))

			const first = await boot()
			expect(await columnOf(sessionId)).toBeNull()
			expect(await optionRows(slug)).toEqual([])
			expect(first.registrations?.turnOrderOptions.cleared).toEqual([sessionId])

			const snapshot = async () => ({
				sessions: await db.select().from(schema.sessions).orderBy(asc(schema.sessions.id)),
				registrations: await db.select().from(schema.registrations).orderBy(asc(schema.registrations.id))
			})
			const before = await snapshot()
			const second = await boot()
			expect(second.registrations?.turnOrderOptions).toEqual({ changed: false, cleared: [] })
			expect(await snapshot()).toEqual(before)
		}, 240_000)

		it("10 · a reinstall restores the row and no session's choice", async () => {
			const slug = "demo.tq10"
			const { dir } = await plugin({ slug })
			const sessionId = await makeStory()
			await choose(sessionId, optionKey(slug))
			const { pluginsUninstall } = await import("$lib/server/sockets/plugins")
			await pluginsUninstall.handler(adminSocket(), { pluginId: slug } as any, vi.fn() as any)
			expect(await pluginRows(slug)).toEqual([])
			expect(await columnOf(sessionId)).toBeNull()

			await install(dir)
			await switchOn(slug)
			await project()
			expect(await optionRows(slug)).toHaveLength(1)
			expect(await columnOf(sessionId)).toBeNull()
			const field = await turnOrderField(sessionId)
			expect(field?.value).toBe((await genreDefaultKey(STORY))[0])
			expect(field?.members?.map((m) => m.key)).toContain(optionKey(slug))
		})
	})
})

/** A package of `specs.length` options on Story, one pipeline each, at `version`. */
async function makeVersion(slug: string, version: string, specs: string[]): Promise<string> {
	const { register } = await import("@serene-pub/sdk")
	const { roundRobinTurnOrder, storyGenre } = await import("@serene-pub/core-catalog")
	const { documentFileName } = await import("./pluginPackage")
	const dir = await mkdtemp(join(srcRoot, `${slug}-`))
	const build = join(dir, "dist/plugin")
	await mkdir(join(build, "pipelines"), { recursive: true })
	const pipelines: unknown[] = []
	const options: unknown[] = []
	for (const name of specs) {
		const specId = `${slug}:spec/${name}`
		const doc = roundRobinTurnOrder(storyGenre, { id: specId })
		await writeFile(join(build, "pipelines", documentFileName(specId)), JSON.stringify(doc))
		pipelines.push({ id: specId, version: "1.0.0", nodes: doc.nodes.length, presets: [] })
		options.push({ genre: STORY, option: { ...register(coreEvents.turnOrderAsked, doc, { label: `Order ${name}` }) } })
	}
	await writeFile(
		join(build, "manifest.json"),
		JSON.stringify({ schemaVersion: 1, slug, name: "Versioned", version, pipelines, turnOrderOptions: options })
	)
	return dir
}

describe("an update that drops an option", () => {
	it("11 · clears the choice of the dropped option, tells the owner once, leaves the others; a second boot writes nothing", async () => {
		const slug = "demo.tq11"
		const keyOf = (name: string) => registrationKeyOf({ family: "event", event: ASKED }, `${slug}:spec/${name}`)
		await install(await makeVersion(slug, "1.0.0", ["first", "second"]))
		await switchOn(slug)
		await project()
		expect((await optionRows(slug)).map((r) => r.key).sort()).toEqual([keyOf("first"), keyOf("second")].sort())
		const onSecond = await makeStory()
		const onFirst = await makeStory()
		await choose(onSecond, keyOf("second"))
		await choose(onFirst, keyOf("first"))
		;(globalThis as Record<symbol, unknown>)[PUSH_IO_KEY] = stubIo
		await resetObservers()

		await install(await makeVersion(slug, "2.0.0", ["first"]))
		await settle()

		expect((await optionRows(slug)).map((r) => r.key)).toEqual([keyOf("first")])
		expect(await columnOf(onSecond)).toBeNull()
		expect(await columnOf(onFirst)).toBe(keyOf("first"))
		const forms = await pushedForms()
		expect(forms.map((f) => [f.userId, f.form.sessionId])).toEqual([[ownerId, onSecond]])
		const updates = await sessionUpdates()
		expect(updates).toHaveLength(1)
		expect(updates[0]).toMatchObject({ sessionId: onSecond, changed: ["turnOrderOption"], cause: { kind: "system" } })

		await project()
		const snapshot = async () => ({
			sessions: await db.select().from(schema.sessions).orderBy(asc(schema.sessions.id)),
			registrations: await db.select().from(schema.registrations).orderBy(asc(schema.registrations.id))
		})
		const before = await snapshot()
		const second = await boot()
		expect(second.registrations?.turnOrderOptions).toEqual({ changed: false, cleared: [] })
		expect(await snapshot()).toEqual(before)
	}, 240_000)
})

describe("a pub without the feature pays nothing for it", () => {
	const ownSites = (phase: { sites: readonly string[] }) =>
		phase.sites.filter((s) => s.startsWith("lib/server/plugins/turnOrderOptions.ts"))

	it("12 · no plugin, then a plugin that declares no option: projection runs no statement of the feature; an uninstall runs none beyond the cull's delete", async () => {
		const { startStatementProfile } = await import("$lib/server/utils/statementProfile")
		const { pluginsUninstall } = await import("$lib/server/sockets/plugins")
		const { notCoreRow } = await import("./frameHost")
		const rows = await db.select({ pluginId: schema.plugins.pluginId }).from(schema.plugins).where(notCoreRow())
		for (const r of rows)
			await pluginsUninstall.handler(adminSocket(), { pluginId: r.pluginId } as any, vi.fn() as any)
		expect(await db.select().from(schema.plugins).where(notCoreRow())).toEqual([])

		const measure = async (work: () => Promise<unknown>) => {
			const p = startStatementProfile(db)
			await work().finally(() => {})
			return p.stop()[0]!
		}
		const none = await measure(project)
		expect(none.count).toBeGreaterThan(0)
		expect(ownSites(none)).toEqual([])

		const dir = await mkdtemp(join(srcRoot, "plain-"))
		await cp(FIXTURE, dir, { recursive: true })
		await install(dir)
		await switchOn("demo.unified")
		const plain = await measure(project)
		expect(ownSites(plain)).toEqual([])
		// The same pass, one plugin more: the only addition is that plugin's own presets and genres, never the feature's.
		expect(plain.count).toBeGreaterThanOrEqual(none.count)

		const gone = await measure(() =>
			pluginsUninstall.handler(adminSocket(), { pluginId: "demo.unified" } as any, vi.fn() as any)
		)
		expect(ownSites(gone)).toEqual([])
	}, 240_000)
})
