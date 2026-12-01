/**
 * 🚧 The scene hook follows Scene keeping ("the scene hook is part of Scene
 * keeping"): the open scene's cast refresh (`followOpenSceneCast`) does nothing
 * for a session whose genre has no Scene keeping at all, while the *End scene
 * here* binding runs in every session that places scenes; the presence check
 * costs no statement of its own (the context read is one registrations
 * resolution, with the cache on or off). A Story session without Scene
 * keeping is made by deleting the genre's registrations of the two scene
 * routines. No model.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm"
import { SCENE_BOUNDARIES_SPEC_ID, SCENE_SUMMARIES_SPEC_ID } from "@serene-pub/core-catalog"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "scene-keeping-hook-int-test-secret" }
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

class FakeAdapter {
	injected: any
	abort() {}
	async preflight() {}
	withStops() {
		return this
	}
	withStreaming() {
		return this
	}
	withCompiledPrompt(p: any) {
		this.injected = p
		return this
	}
	async generateText() {
		const text = JSON.stringify(this.injected ?? {})
		const answer = text.includes("You keep the record of a story")
			? JSON.stringify({ deltas: [], clock: [], place: [] })
			: text.includes("You keep the books of a story")
				? JSON.stringify({ summary: { name: "", content: "" }, lore: [], cast: [], worldState: [], relationships: [], scenes: [], goals: "" })
				: "They walk on."
		return {
			compiledPrompt: this.injected ?? { prompt: "p", messages: undefined, meta: {} },
			isAborted: false,
			completionResult: async (onContent: (c: string) => void) => onContent(answer)
		}
	}
}
vi.mock("$lib/server/utils/getConnectionAdapter", () => ({
	getConnectionAdapter: async () => ({ Adapter: FakeAdapter })
}))

let ownerId: number
let bookId: number

/** A socket server that records every scene push, one owner socket in its user room. */
function recordingIo(sessionId: number) {
	const log: Array<{ room: string; event: string; payload: unknown }> = []
	const socket = {
		id: "socket-owner",
		user: { id: ownerId, isAdmin: false },
		interest: new Set([
			`scenes:list#${sessionId}`,
			`scenes:cues#${sessionId}`,
			`scenes:scenedMessageIds#${sessionId}`,
			`scenes:openScenes#${sessionId}`
		])
	}
	const io = {
		sockets: {
			adapter: { rooms: { get: (room: string) => (room === `user_${ownerId}` ? new Set(["socket-owner"]) : undefined) } },
			sockets: { get: (id: string) => (id === "socket-owner" ? socket : undefined), values: () => [socket].values() }
		},
		to: (room: string) => ({ emit: (event: string, payload: unknown) => void log.push({ room, event, payload }) })
	}
	return { io: io as any, scenePushes: (from = 0) => log.slice(from).filter((e) => e.event.startsWith("scenes:")).map((e) => e.event), size: () => log.length }
}
const recorders = new Map<number, ReturnType<typeof recordingIo>>()
const recorderOf = (sessionId: number) => {
	let r = recorders.get(sessionId)
	if (!r) recorders.set(sessionId, (r = recordingIo(sessionId)))
	return r
}

const quietIo = () => ({
	sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => undefined, values: () => [].values() } },
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number, io: unknown = quietIo()) => ({ user: { id: uid, isAdmin: false }, io }) as any
const emit = () => {}

async function settle() {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
}

beforeAll(async () => {
	vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true, now: new Date("2026-11-20T10:00:00Z") })
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-f-w4-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	await (await import("$lib/server/pipelines/boot/bootstrap")).bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "keeping-owner")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "keeping-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Scene keeping sampling",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 300, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", { connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id })
	const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: "The Mill" }).returning()
	bookId = book!.id
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(true)
}, 180_000)

afterAll(async () => {
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(false)
	;(await import("$lib/server/pipelines/routines/tick")).stopSystemTick()
	vi.useRealTimers()
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

/** A Story · Living session reading the book, with two seated characters. */
async function storySession(name: string) {
	const [p] = await db.select({ id: schema.sessionPresets.id }).from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, "core-story-living"))
	expect(p, "preset core-story-living").toBeDefined()
	const characterIds: number[] = []
	for (const who of ["Maren", "Bram"]) {
		const [c] = await db.insert(schema.characters).values({ userId: ownerId, name: `${who} ${name}`, description: "A miller.", isPersona: false }).returning()
		characterIds.push(c!.id)
	}
	const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsCreateHandler.handler(
		fakeSocket(ownerId),
		{ session: { name, presetId: p!.id }, characterIds, personaIds: [], characterPositions: {}, tags: [] } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
	const sessionId = res.session.id as number
	await db.update(schema.sessions).set({ lorebookId: bookId }).where(eq(schema.sessions.id, sessionId))
	return { sessionId, characterIds }
}

async function send(sessionId: number, content: string) {
	const { sessionMessagesSendPersonaMessageHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionMessagesSendPersonaMessageHandler.handler(
		fakeSocket(ownerId, recorderOf(sessionId).io),
		{ sessionId, personaId: null, content, channel: "main" } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
}

/** The number of statements `db` sends while `work` runs. */
async function statementsOf(work: () => Promise<unknown>): Promise<number> {
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client
	const original = client.query
	const bound = original.bind(client)
	let n = 0
	client.query = (...args: unknown[]) => {
		n++
		return bound(...args)
	}
	try {
		await work()
	} finally {
		client.query = original
	}
	return n
}

async function lineBy(sessionId: number, characterId: number, content: string) {
	const { insertLegacy } = await import("$lib/server/messages/store")
	return (await insertLegacy(db as any, { sessionId, role: "assistant", characterId, content, channel: "main" } as any)).id
}

const openScenesOf = (sessionId: number) =>
	db
		.select()
		.from(schema.scenes)
		.where(and(eq(schema.scenes.sessionId, sessionId), isNotNull(schema.scenes.openedAtMessageId), isNull(schema.scenes.closedAtMessageId)))
		.orderBy(asc(schema.scenes.id))

const cuesOf = (sessionId: number) =>
	db.select().from(schema.sceneCues).where(eq(schema.sceneCues.sessionId, sessionId)).orderBy(asc(schema.sceneCues.id))

/** A scene opened at Maren's line, the stored cast read back, the hook run on Bram's line. */
async function castFlow(sessionId: number, characterIds: number[]) {
	const { openScene } = await import("./liveScenes")
	const { readSceneCast } = await import("$lib/server/utils/sceneCast")
	const { watchSceneBoundaries } = await import("./boundaryWatcher")
	const first = await lineBy(sessionId, characterIds[0]!, "Maren opens the mill door.")
	const { scene } = await openScene(db as any, { sessionId, userId: ownerId, channel: "main", atMessageId: first })
	const before = (await readSceneCast(scene.id, db as any)).participantCharacters
	const rec = recorderOf(sessionId)
	const from = rec.size()
	const second = await lineBy(sessionId, characterIds[1]!, "Bram steps in from the road.")
	await watchSceneBoundaries(db as any, { sessionId, messageId: second, io: rec.io })
	const after = (await readSceneCast(scene.id, db as any)).participantCharacters
	return { before, after, pushes: rec.scenePushes(from) }
}

/** *End scene here* at the newest line of the open scene, then one send. */
async function endHereFlow(sessionId: number) {
	const [open] = await openScenesOf(sessionId)
	expect(open, "an open scene to end").toBeDefined()
	const m = schema.sessionMessages
	const lines = await db.select({ id: m.id }).from(m).where(and(eq(m.sessionId, sessionId), eq(m.channel, "main"), isNull(m.rewindOrdinal)))
	const atMessageId = lines.reduce((max, r) => Math.max(max, r.id), 0)
	const { sceneCloseHandler } = await import("$lib/server/sockets/scenes")
	const pending: Promise<unknown>[] = []
	await sceneCloseHandler.handler(
		fakeSocket(ownerId, recorderOf(sessionId).io),
		{ sceneId: open!.id, atMessageId } as any,
		((_e: string, data: unknown) => void pending.push(Promise.resolve(typeof data === "function" ? (data as () => unknown)() : data))) as any
	)
	await settle()
	await Promise.all(pending)
	const cuesBefore = (await cuesOf(sessionId)).filter((c) => c.trigger === "endedHere")
	await send(sessionId, "The morning comes.")
	const cues = (await cuesOf(sessionId)).filter((c) => c.trigger === "endedHere")
	return { cuesBefore, cues, open: await openScenesOf(sessionId) }
}

const ctxStatements = async (sessionId: number) => {
	const { sessionSceneContext } = await import("$lib/server/sessions/sceneSettings")
	let ctx: Awaited<ReturnType<typeof sessionSceneContext>> = null
	const n = await statementsOf(async () => void (ctx = await sessionSceneContext(db as any, sessionId)))
	return { n, keeping: ctx!.sceneKeeping }
}

describe("the scene hook follows Scene keeping", () => {
	const totals: Record<string, number> = {}

	it("a Story session with Scene keeping refreshes the open scene's cast and binds an End scene here cue", async () => {
		const { sessionId, characterIds } = await storySession("With")
		const cast = await castFlow(sessionId, characterIds)
		expect(cast.before.length).toBe(1)
		expect(cast.after.length).toBe(2)
		expect(cast.pushes).toContain("scenes:list")

		const ended = await endHereFlow(sessionId)
		expect(ended.cuesBefore.map((c) => c.atMessageId)).toEqual([null])
		expect(ended.cues.length).toBe(1)
		expect(ended.cues[0]!.atMessageId).not.toBeNull()
		expect((await db.select().from(schema.scenes).where(eq(schema.scenes.sessionId, sessionId))).length).toBeGreaterThan(1)
		expect(ended.open.length).toBe(1)
	})

	it("the presence check costs no statement: the context read is the same with or without Scene keeping, cache on or off", async () => {
		const { setRegistrationCacheEnabled, invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const withKeeping = await storySession("Context")
		const noop = await storySession("Noop with")
		const noopWithout = await storySession("Noop without")
		const { sessionId } = withKeeping

		// A send with nothing for the hook to do: no open scene, no pending cue.
		totals.sendWith = await statementsOf(() => send(noop.sessionId, "Line one."))
		const ctxWith: Record<string, { n: number; keeping: boolean }> = {}
		for (const cache of [false, true]) {
			setRegistrationCacheEnabled(cache)
			invalidateRegistrations()
			await ctxStatements(sessionId) // warm
			ctxWith[`cache ${cache}`] = await ctxStatements(sessionId)
		}

		const slugs = [SCENE_BOUNDARIES_SPEC_ID, SCENE_SUMMARIES_SPEC_ID]
		await db.delete(schema.registrations).where(and(eq(schema.registrations.scopeKind, "genre"), inArray(schema.registrations.specSlug, slugs)))
		setRegistrationCacheEnabled(false)
		invalidateRegistrations()
		const ctxWithout: Record<string, { n: number; keeping: boolean }> = {}
		for (const cache of [false, true]) {
			setRegistrationCacheEnabled(cache)
			invalidateRegistrations()
			await ctxStatements(sessionId)
			ctxWithout[`cache ${cache}`] = await ctxStatements(sessionId)
		}
		setRegistrationCacheEnabled(false)
		invalidateRegistrations()
		totals.sendWithout = await statementsOf(() => send(noopWithout.sessionId, "Line one."))
		console.log("[cpl-f-w4] context read statements, with:", JSON.stringify(ctxWith), "without:", JSON.stringify(ctxWithout))
		console.log("[cpl-f-w4] one send, nothing for the hook to do, with Scene keeping:", totals.sendWith, "without:", totals.sendWithout)

		expect(ctxWith["cache false"]!.keeping).toBe(true)
		expect(ctxWithout["cache false"]!.keeping).toBe(false)
		expect(ctxWithout["cache true"]!.keeping).toBe(false)
		expect(ctxWithout["cache false"]!.n).toBe(ctxWith["cache false"]!.n)
		expect(ctxWithout["cache true"]!.n).toBe(ctxWith["cache true"]!.n)
		// The hook has nothing to do in either; without Scene keeping the cast refresh stops at the context read.
		expect(totals.sendWithout).toBeLessThanOrEqual(totals.sendWith!)
	})

	it("a Story session without Scene keeping leaves the stored cast alone and still binds an End scene here cue", async () => {
		const { sessionId, characterIds } = await storySession("Without")
		const cast = await castFlow(sessionId, characterIds)
		expect(cast.before.length).toBe(1)
		expect(cast.after).toEqual(cast.before)
		expect(cast.pushes).not.toContain("scenes:list")

		// The button's follow-up runs in every session that places scenes.
		const ended = await endHereFlow(sessionId)
		expect(ended.cuesBefore.map((c) => c.atMessageId)).toEqual([null])
		expect(ended.cues.length).toBe(1)
		expect(ended.cues[0]!.atMessageId).not.toBeNull()
		expect(ended.open.length).toBe(1)
	})
})
