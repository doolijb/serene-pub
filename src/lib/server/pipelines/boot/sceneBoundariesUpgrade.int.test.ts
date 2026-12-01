/**
 * 🚧 The scenes routine's lane-aware document reaches a pub that already has
 * sessions (cpl-D1): `core:spec/scene-boundaries` reads each boundary's lane
 * (`boundary.item.lane`, wired into the outlet's `channel`); an earlier
 * document placed every boundary on the literal `"main"`.
 *
 * The earlier version here is the current document with the `boundary.item.lane`
 * node, its edges and its preset value removed and `place`'s `channel` the
 * literal `"main"` — any document with a different canonical hash stands for the
 * version an older pub holds. It is made the slug's active version, a session
 * stores its own scenes-routine `mode`, `find.params.depth` and `place.params.ask`
 * (a `registrations` row of the session), and a boot:
 *
 *  · makes the current document the slug's active version again;
 *  · leaves the session holding all three values;
 *  · a second boot changes `registrations`, `routine_groups` and `scene_cues`
 *    not at all.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { asc, eq } from "drizzle-orm"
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
vi.mock("$lib/server/embedding/vectorizationQueue", () => ({
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {},
	autoEnqueueLorebook: async () => {}
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

const SCENES = "core:spec/scene-boundaries"
const BOUNDARIES_KEY = "every-n-rounds→scene-boundaries"
const LANE = "boundary.item.lane"
const PLACE = "boundary.item.place"
const VALUES = { find: { params: { depth: 3 } }, [PLACE]: { params: { ask: true } } }

let db: TestDb
let dataDir: string
let ownerId: number
let sessionId: number

const quietIo = () => ({
	sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => undefined, values: () => [].values() } },
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number) => ({ user: { id: uid, isAdmin: false }, io: quietIo() }) as any
async function settle() {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-scene-boundaries-upgrade-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("./bootstrap")
	await bootstrapPipelines(db as any)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "scene-boundaries-upgrade-owner")).id
}, 240_000)

afterAll(async () => {
	const { releaseDataDir } = await import("$lib/server/utils/testDb")
	await releaseDataDir(dataDir)
})

const registrationRows = () => db.select().from(schema.registrations).orderBy(asc(schema.registrations.id))
const groupTable = () => db.select().from(schema.routineGroups).orderBy(asc(schema.routineGroups.id))
const cueTable = () => db.select().from(schema.sceneCues).orderBy(asc(schema.sceneCues.id))

async function activeHash() {
	const { publishedVersionOf } = await import("./bootstrap")
	return (await publishedVersionOf(db as any, SCENES))?.canonicalHash
}

describe("a pub that holds the scenes routine's earlier document", () => {
	let currentHash: string
	let earlierHash: string

	it("the earlier document is the slug's active version, and a session stores its own three values", async () => {
		const { sceneBoundariesSpec } = await import("@serene-pub/core-catalog")
		const { canonicalHash } = await import("@serene-pub/sdk")
		const { saveDocument } = await import("./store")
		const current = sceneBoundariesSpec() as any
		currentHash = canonicalHash(current)
		expect(await activeHash()).toBe(currentHash)

		const earlier = JSON.parse(JSON.stringify(current))
		earlier.nodes = earlier.nodes.filter((n: any) => n.key !== LANE)
		earlier.edges = earlier.edges.filter((e: any) => e.from !== LANE && e.to !== LANE)
		for (const preset of earlier.presets) preset.values = preset.values.filter((v: any) => v.nodeKey !== LANE)
		earlier.nodes.find((n: any) => n.key === PLACE).config.channel = "main"
		earlierHash = canonicalHash(earlier)
		expect(earlierHash).not.toBe(currentHash)
		await saveDocument(db as any, earlier, { publish: true, name: "Find where scenes begin" })
		expect(await activeHash()).toBe(earlierHash)

		const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: "The Mill upgrade" }).returning()
		const [p] = await db
			.select({ id: schema.sessionPresets.id })
			.from(schema.sessionPresets)
			.where(eq(schema.sessionPresets.seedKey, "core-story-living"))
		const [c] = await db
			.insert(schema.characters)
			.values({ userId: ownerId, name: "Maren upgrade", description: "A miller.", isPersona: false })
			.returning()
		const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
		const res: any = await sessionsCreateHandler.handler(
			fakeSocket(ownerId),
			{ session: { name: "upgrade", presetId: p!.id }, characterIds: [c!.id], personaIds: [], characterPositions: {}, tags: [] } as any,
			() => {}
		)
		expect(res?.error, res?.error).toBeUndefined()
		await settle()
		sessionId = res.session.id as number
		await db.update(schema.sessions).set({ lorebookId: book!.id }).where(eq(schema.sessions.id, sessionId))
		const { scopeColumns } = await import("$lib/server/pipelines/registrations/rows")
		await db
			.insert(schema.registrations)
			.values({ ...scopeColumns({ kind: "session", sessionId }), key: BOUNDARIES_KEY, origin: "owner", mode: "review", values: VALUES } as any)
		await db.insert(schema.sceneCues).values({ sessionId, channel: "main", atMessageId: null, trigger: "timeAction", state: "pending" } as any)
	}, 240_000)

	it("a boot makes the current document the active version, and the session still holds its mode and both values", async () => {
		const { bootstrapPipelines } = await import("./bootstrap")
		const { invalidateRegistrations, effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		await bootstrapPipelines(db as any)
		invalidateRegistrations()
		expect(await activeHash()).toBe(currentHash)

		const [row] = await db
			.select()
			.from(schema.registrations)
			.where(eq(schema.registrations.sessionId, sessionId))
		expect(row).toMatchObject({ key: BOUNDARIES_KEY, mode: "review", values: VALUES })
		const reg = (await effectiveRegistrations(db as never, sessionId))!.effective.find((r) => r.pipeline === SCENES)
		expect(reg?.mode).toBe("review")
		expect(reg?.values).toMatchObject(VALUES)
	}, 240_000)

	it("a second boot leaves registrations, routine_groups and scene_cues row for row as they were", async () => {
		const { bootstrapPipelines } = await import("./bootstrap")
		const before = { registrations: await registrationRows(), groups: await groupTable(), cues: await cueTable() }
		expect(before.cues).toHaveLength(1)
		await bootstrapPipelines(db as any)
		expect({ registrations: await registrationRows(), groups: await groupTable(), cues: await cueTable() }).toEqual(before)
		expect(await activeHash()).toBe(currentHash)
	}, 240_000)
})
