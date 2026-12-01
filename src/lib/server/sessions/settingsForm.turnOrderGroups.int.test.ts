/**
 * The Turn order control's groups (rulings TQ3, TQ6, TQ7, owner 2026-11-19):
 * the genre's own options first under no heading, a plugin's options under a
 * group headed by the plugin's name, the options made on this pub (an
 * administrator's preset rows only) last under "Made on this pub"; a genre
 * made on this pub has its own options under no heading; no group without an
 * option; nothing a person reads carries an id.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { eq } from "drizzle-orm"
import "@serene-pub/core-catalog"
import { coreEvents, eventIdOf, registrationKeyOf } from "@serene-pub/sdk"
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

const STORY = "core:genre/story"
const ASKED = eventIdOf(coreEvents.turnOrderAsked)
const PUB_GROUP = "Made on this pub"
const stubIo = { to: () => ({ emit: () => {} }), emit: () => {} }

let db: TestDb
let dataDir: string
let srcRoot: string
let priorDataDir: string | undefined
let ownerId: number
let adminId: number
let storyPresetId: number
let seq = 0

const optionKey = (slug: string) => registrationKeyOf({ family: "event", event: ASKED }, `${slug}:spec/turn-order`)

/** A package that adds one turn order option, built in a folder of its own. */
async function makePackage(o: { slug: string; name?: string; label?: string }): Promise<string> {
	const { register } = await import("@serene-pub/sdk")
	const { roundRobinTurnOrder, storyGenre } = await import("@serene-pub/core-catalog")
	const { documentFileName } = await import("$lib/server/plugins/pluginPackage")
	const specId = `${o.slug}:spec/turn-order`
	const doc = roundRobinTurnOrder({ ...storyGenre, id: STORY } as typeof storyGenre, { id: specId })
	const decl = { ...register(coreEvents.turnOrderAsked, doc, { label: o.label ?? "Natural hand-off" }) }
	const dir = await mkdtemp(join(srcRoot, `${o.slug}-`))
	const build = join(dir, "dist/plugin")
	await mkdir(join(build, "pipelines"), { recursive: true })
	await writeFile(join(build, "pipelines", documentFileName(specId)), JSON.stringify(doc))
	await writeFile(
		join(build, "manifest.json"),
		JSON.stringify({
			schemaVersion: 1,
			slug: o.slug,
			name: o.name,
			version: "1.0.0",
			pipelines: [{ id: specId, version: "1.0.0", nodes: doc.nodes.length, presets: [] }],
			turnOrderOptions: [{ genre: STORY, option: decl }]
		})
	)
	return dir
}

/** A package installed, switched on and projected. */
async function plugin(o: { slug: string; name?: string; label?: string }) {
	const { installPluginPackage } = await import("$lib/server/plugins/install")
	await installPluginPackage(db as any, await makePackage(o))
	await db.update(schema.plugins).set({ enabled: true }).where(eq(schema.plugins.pluginId, o.slug))
	const { projectRegistrations } = await import("$lib/server/pipelines/registrations/project")
	await projectRegistrations(db as any)
}

const uninstall = async (slug: string) => {
	const { pluginsUninstall } = await import("$lib/server/sockets/plugins")
	await pluginsUninstall.handler(
		{ user: { id: adminId, isAdmin: true }, io: stubIo } as any,
		{ pluginId: slug } as any,
		vi.fn() as any
	)
	const { settleSessionEvents } = await import("$lib/server/pipelines/runtime/sessionEvents")
	await settleSessionEvents()
}

/** A session of the owner with two characters seated. */
async function makeSession(over: { presetId?: number | null; genreId?: string } = {}): Promise<number> {
	const [s] = await db
		.insert(schema.sessions)
		.values({
			userId: ownerId,
			isGroup: true,
			name: `tq-groups-${++seq}`,
			presetId: over.presetId === undefined ? storyPresetId : over.presetId,
			...(over.genreId ? { genreId: over.genreId } : {})
		})
		.returning()
	for (const [i, name] of ["Alice", "Bram"].entries()) {
		const [c] = await db.insert(schema.characters).values({ userId: ownerId, name: `${name} ${seq}`, description: "x" }).returning()
		await db.insert(schema.sessionCharacters).values({ sessionId: s.id, characterId: c.id, isActive: true, position: i })
	}
	return s.id
}

const turnOrderField = async (sessionId: number) => {
	const { settingsForm, formFields } = await import("$lib/server/sessions/settingsForm")
	const form = await settingsForm(db as any, sessionId, { userId: ownerId, isAdmin: false })
	return formFields(form).find((f) => f.address.kind === "turnOrderOption")!
}
const columnOf = async (sessionId: number) =>
	(await db.select({ o: schema.sessions.turnOrderOption }).from(schema.sessions).where(eq(schema.sessions.id, sessionId)))[0]!.o

/** A published copy of Story's turn order, registered on a preset of an administrator. */
async function presetOption(slug: string, label: string): Promise<{ presetId: number; key: string }> {
	const { register } = await import("@serene-pub/sdk")
	const { roundRobinTurnOrder, storyGenre } = await import("@serene-pub/core-catalog")
	const { saveDocument } = await import("$lib/server/pipelines/boot/store")
	const { writePresetChanges } = await import("$lib/server/pipelines/registrations/presetRows")
	const doc = roundRobinTurnOrder({ ...storyGenre } as typeof storyGenre, { id: `${slug}:spec/turn-order` })
	await saveDocument(db as any, doc, { publish: true })
	const decl = { ...register(coreEvents.turnOrderAsked, doc, { label }) }
	const [preset] = await db.insert(schema.sessionPresets).values({ name: `Admin's ${slug}`, genreId: STORY }).returning()
	await writePresetChanges(db as any, preset!.id, { register: [decl] } as any)
	return { presetId: preset!.id, key: optionKey(slug) }
}

type Member = { key: string; label: string; group?: string; groupKey?: string }
const membersOf = (f: { members?: Member[] }) => f.members ?? []

beforeAll(async () => {
	priorDataDir = process.env.SERENE_PUB_DATA_DIR
	process.env.SP_PLUGINS_ENABLED = "1"
	dataDir = await mkdtemp(join(tmpdir(), "serene-pub-tq3-data-"))
	srcRoot = await mkdtemp(join(tmpdir(), "serene-pub-tq3-src-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "tq3-owner")).id
	const [admin] = await db.insert(schema.users).values({ username: "tq3-admin", isAdmin: true }).returning()
	adminId = admin.id
	const [preset] = await db
		.select({ id: schema.sessionPresets.id })
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.seedKey, "core-story-minimal"))
	storyPresetId = preset!.id
}, 240_000)

afterAll(async () => {
	delete process.env.SP_PLUGINS_ENABLED
	if (priorDataDir === undefined) delete process.env.SERENE_PUB_DATA_DIR
	else process.env.SERENE_PUB_DATA_DIR = priorDataDir
	const { releaseDataDir } = await import("$lib/server/utils/testDb")
	await releaseDataDir(dataDir)
	await rm(srcRoot, { recursive: true, force: true })
}, 60_000)

describe("the Turn order list's groups", () => {
	it("a Story session with no plugin and no preset rows: five options, none grouped", async () => {
		const f = await turnOrderField(await makeSession())
		const members = membersOf(f)
		expect(members).toHaveLength(5)
		for (const m of members) {
			expect(m.group).toBeUndefined()
			expect(m.groupKey).toBeUndefined()
		}
	})

	it("a plugin's option sits after the five under the plugin's name, its label alone, no id on the wire", async () => {
		await plugin({ slug: "demo.tq3a", name: "Turn Tricks", label: "Natural hand-off" })
		try {
			const members = membersOf(await turnOrderField(await makeSession()))
			expect(members).toHaveLength(6)
			expect(members.slice(0, 5).every((m) => m.group === undefined && m.groupKey === undefined)).toBe(true)
			const mine = members[5]!
			expect(mine).toMatchObject({ key: optionKey("demo.tq3a"), label: "Natural hand-off", group: "Turn Tricks" })
			expect(mine.groupKey).toBeTruthy()
			expect(members.some((m) => m.group === PUB_GROUP)).toBe(false)
			for (const m of members)
				for (const text of [m.label, m.group ?? "", m.groupKey ?? ""]) {
					expect(text).not.toContain("demo.tq3a")
					expect(text).not.toContain(":")
				}
		} finally {
			await uninstall("demo.tq3a")
		}
	})

	it("a plugin installed without a display name heads its group with no id", async () => {
		await plugin({ slug: "demo.tq3n", label: "Nameless hand-off" })
		try {
			const mine = membersOf(await turnOrderField(await makeSession())).find((m) => m.key === optionKey("demo.tq3n"))!
			expect(mine).toMatchObject({ label: "Nameless hand-off", group: "A plugin" })
		} finally {
			await uninstall("demo.tq3n")
		}
	})

	it("two plugins are two groups in display-name order; the same display name is two groups in plugin-id order", async () => {
		await plugin({ slug: "demo.tq3z", name: "Alpha Hands", label: "Z option" })
		await plugin({ slug: "demo.tq3b", name: "Beta Hands", label: "B option" })
		await plugin({ slug: "demo.tq3c", name: "Beta Hands", label: "C option" })
		try {
			const members = membersOf(await turnOrderField(await makeSession())).slice(5)
			expect(members.map((m) => [m.label, m.group])).toEqual([
				["Z option", "Alpha Hands"],
				["B option", "Beta Hands"],
				["C option", "Beta Hands"]
			])
			expect(new Set(members.map((m) => m.groupKey)).size).toBe(3)
			expect(members.map((m) => m.groupKey)).toEqual(["plugin-1", "plugin-2", "plugin-3"])
		} finally {
			for (const slug of ["demo.tq3z", "demo.tq3b", "demo.tq3c"]) await uninstall(slug)
		}
	})

	it("an administrator's preset option is last under Made on this pub; no plugin group without a plugin", async () => {
		const { presetId, key } = await presetOption("acme.lab", "Admin hand-off")
		const members = membersOf(await turnOrderField(await makeSession({ presetId })))
		expect(members).toHaveLength(6)
		expect(members[5]).toMatchObject({ key, label: "Admin hand-off", group: PUB_GROUP })
		expect(members[5]!.groupKey).toBeUndefined()
		expect(members.filter((m) => m.group && m.group !== PUB_GROUP)).toEqual([])
	})

	it("a plugin option beside a preset option: plugin group, then Made on this pub", async () => {
		await plugin({ slug: "demo.tq3d", name: "Both Ways" })
		try {
			const { presetId, key } = await presetOption("acme.both", "Admin both")
			const members = membersOf(await turnOrderField(await makeSession({ presetId })))
			expect(members.map((m) => m.group)).toEqual([undefined, undefined, undefined, undefined, undefined, "Both Ways", PUB_GROUP])
			expect(members[6]!.key).toBe(key)
		} finally {
			await uninstall("demo.tq3d")
		}
	})

	it.each([
		["all", "quest-all"],
		["create", "quest-create"]
	] as const)(
		"a genre made on this pub (copied with scope %s) lists all five options under no heading, its default included",
		async (scope, name) => {
			const { createPubGenre } = await import("$lib/server/pipelines/entities/pubGenres")
			// The pub's owner slug is stored on the settings row at the first copy.
			await db.insert(schema.systemSettings).values({ id: 1 }).onConflictDoNothing()
			const { genreId } = await createPubGenre(db as any, {
				ownerSlug: "acme.lab",
				name,
				label: "Quest",
				from: STORY,
				scope
			})
			const f = await turnOrderField(await makeSession({ presetId: null, genreId }))
			const members = membersOf(f)
			expect(members).toHaveLength(5)
			expect(members.every((m) => m.group === undefined && m.groupKey === undefined)).toBe(true)
			expect(members.some((m) => m.key === f.inherited)).toBe(true)
			expect(f.inherited).toBeTruthy()
		}
	)

	it("choosing a grouped option stores its key as it does an ungrouped one", async () => {
		const { updateSetting } = await import("$lib/server/sessions/settingsForm")
		const viewer = { userId: ownerId, isAdmin: false }
		await plugin({ slug: "demo.tq3e", name: "Chosen Hands" })
		try {
			const sessionId = await makeSession()
			expect(await updateSetting(db as any, sessionId, viewer, { kind: "turnOrderOption" }, optionKey("demo.tq3e"))).toEqual({
				changes: "turnOrderOption"
			})
			expect(await columnOf(sessionId)).toBe(optionKey("demo.tq3e"))
		} finally {
			await uninstall("demo.tq3e")
		}
		const { presetId, key } = await presetOption("acme.chosen", "Admin chosen")
		const sessionId = await makeSession({ presetId })
		await updateSetting(db as any, sessionId, viewer, { kind: "turnOrderOption" }, key)
		expect(await columnOf(sessionId)).toBe(key)
	})
})
