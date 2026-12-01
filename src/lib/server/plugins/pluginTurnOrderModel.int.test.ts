/**
 * "Model decides who speaks" with no model at all: core's own option and a
 * plugin's option built with `modelTurnOrder` degrade the same way. No
 * connection exists in this file and the connection adapter is not mocked, so
 * the advise step has nothing to call; a turn order is still written, every
 * entry `via: "strategy"`, and the run's notes carry the sentence that says
 * round robin stands.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { and, desc, eq } from "drizzle-orm"
import "@serene-pub/core-catalog"
import {
	coreEvents,
	eventIdOf,
	readTurnOrder,
	registrationKeyOf,
	roundRobinOrder,
	sessionEvents
} from "@serene-pub/sdk"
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
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

const SLUG = "demo.tqm"
const CORE_MODEL_SPEC = "core:spec/story-turn-order-model"
const PLUGIN_MODEL_SPEC = `${SLUG}:spec/model-order`
const ASKED = eventIdOf(coreEvents.turnOrderAsked)
const keyOf = (spec: string) => registrationKeyOf({ family: "event", event: ASKED }, spec)

const NO_MODEL_NOTE =
	"warn: the model call failed (No model is set for Reply, and one is never picked automatically. An admin chooses it with Use in Reply beside a model in Connections.) — round robin stands"

let db: TestDb
let dataDir: string
let srcRoot: string
let priorDataDir: string | undefined
let userId: number
let alice: number
let bram: number

beforeAll(async () => {
	priorDataDir = process.env.SERENE_PUB_DATA_DIR
	process.env.SP_PLUGINS_ENABLED = "1"
	dataDir = await mkdtemp(join(tmpdir(), "serene-pub-tq2m-data-"))
	srcRoot = await mkdtemp(join(tmpdir(), "serene-pub-tq2m-src-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	userId = (await createTestUser(db, "tq-model")).id
	const [a] = await db.insert(schema.characters).values({ userId, name: "Alice", description: "A guide." }).returning()
	const [b] = await db.insert(schema.characters).values({ userId, name: "Bram", description: "A smith." }).returning()
	alice = a.id
	bram = b.id

	// A package whose Story option is a model turn order, built with the catalogue's builder.
	const { register } = await import("@serene-pub/sdk")
	const { modelTurnOrder, storyGenre } = await import("@serene-pub/core-catalog")
	const { documentFileName } = await import("./pluginPackage")
	const { installPluginPackage } = await import("./install")
	const doc = modelTurnOrder(storyGenre, { id: PLUGIN_MODEL_SPEC })
	const decl = { ...register(coreEvents.turnOrderAsked, doc, { label: "Model of its own" }) }
	const dir = await mkdtemp(join(srcRoot, "pkg-"))
	const build = join(dir, "dist/plugin")
	await mkdir(join(build, "pipelines"), { recursive: true })
	await writeFile(join(build, "pipelines", documentFileName(PLUGIN_MODEL_SPEC)), JSON.stringify(doc))
	await writeFile(
		join(build, "manifest.json"),
		JSON.stringify({
			schemaVersion: 1,
			slug: SLUG,
			name: "Model Tricks",
			version: "1.0.0",
			pipelines: [{ id: PLUGIN_MODEL_SPEC, version: "1.0.0", nodes: doc.nodes.length, presets: [] }],
			turnOrderOptions: [{ genre: "core:genre/story", option: decl }]
		})
	)
	await installPluginPackage(db as any, dir)
	await db.update(schema.plugins).set({ enabled: true }).where(eq(schema.plugins.pluginId, SLUG))
	const { projectRegistrations } = await import("$lib/server/pipelines/registrations/project")
	await projectRegistrations(db as any)
}, 240_000)

afterAll(async () => {
	delete process.env.SP_PLUGINS_ENABLED
	if (priorDataDir === undefined) delete process.env.SERENE_PUB_DATA_DIR
	else process.env.SERENE_PUB_DATA_DIR = priorDataDir
	const { releaseDataDir } = await import("$lib/server/utils/testDb")
	await releaseDataDir(dataDir)
	const { rm } = await import("node:fs/promises")
	await rm(srcRoot, { recursive: true, force: true })
}, 60_000)

/** A Story session on `option`: Alice and Bram seated, one line from the person. */
async function makeSession(option: string): Promise<number> {
	const [preset] = await db
		.select({ id: schema.sessionPresets.id })
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.seedKey, "core-story-minimal"))
	const [s] = await db
		.insert(schema.sessions)
		.values({ userId, isGroup: true, name: "no model", presetId: preset!.id })
		.returning()
	for (const [i, characterId] of [alice, bram].entries())
		await db.insert(schema.sessionCharacters).values({ sessionId: s.id, characterId, isActive: true, position: i })
	await db
		.insert(schema.sessionMessages)
		.values({ sessionId: s.id, userId, role: "user", content: "Who knows the way?", metadata: {} } as any)
	const { setTurnOrderOption } = await import("$lib/server/sessions/settings")
	expect(await setTurnOrderOption(db as any, s.id, option)).toEqual({})
	return s.id
}

/** Recompute the order through an edit event and read what the run left. */
async function recompute(sessionId: number, spec: string) {
	const { emitSessionEvent } = await import("$lib/server/pipelines/runtime/sessionEvents")
	await emitSessionEvent(db as any, {
		sessionId,
		userId,
		event: sessionEvents.messageEdited,
		payload: { sessionId, cause: { kind: "edit", userId } },
		wait: true
	})
	const [row] = await db
		.select({ turnOrder: schema.sessions.turnOrder })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
	const [run] = await db
		.select()
		.from(schema.pipelineRuns)
		.where(and(eq(schema.pipelineRuns.sessionId, sessionId), eq(schema.pipelineRuns.specSlug, spec)))
		.orderBy(desc(schema.pipelineRuns.id))
		.limit(1)
	const receipt = (run as any)?.receipt
	return {
		run: run as any,
		turnOrder: readTurnOrder(row!),
		ran: (receipt?.nodes ?? []).map((n: any) => n.nodeKey) as string[],
		notes: (receipt?.nodes ?? []).flatMap((n: any) => n.notes ?? []) as string[]
	}
}

describe("a model turn order with no model", () => {
	it("core's option: the order is written round robin, via strategy, and the notes say so", async () => {
		const out = await recompute(await makeSession(keyOf(CORE_MODEL_SPEC)), CORE_MODEL_SPEC)
		const why = JSON.stringify({ status: out.run?.status, ran: out.ran, notes: out.notes })
		expect(out.ran, why).toContain("advise")
		expect(out.turnOrder.order.length, why).toBeGreaterThan(0)
		expect(out.turnOrder.order.every((e) => e.via === "strategy"), why).toBe(true)
		expect(out.notes.some((n) => n.includes("round robin stands")), why).toBe(true)
		// The binding's own fallback (`core:oracle/turn-advise@1`, a failed call): the executor ran the node.
		expect(out.notes, why).toEqual([NO_MODEL_NOTE])
	})

	it("a plugin's option built with modelTurnOrder: the same entries and the same notes", async () => {
		const out = await recompute(await makeSession(keyOf(PLUGIN_MODEL_SPEC)), PLUGIN_MODEL_SPEC)
		const why = JSON.stringify({ status: out.run?.status, ran: out.ran, notes: out.notes })
		expect(out.ran, why).toContain("advise")
		expect(out.turnOrder.order.length, why).toBeGreaterThan(0)
		expect(out.turnOrder.order.every((e) => e.via === "strategy"), why).toBe(true)
		expect(out.notes, why).toEqual([NO_MODEL_NOTE])
		// Round robin over the same cast: every candidate in candidate order, none skipped.
		const robin = roundRobinOrder(out.turnOrder.candidates, []).map((e) => e.ref)
		expect(robin.length, why).toBe(2)
		expect(
			out.turnOrder.order.map((e) => e.ref),
			why
		).toEqual(robin)
	})
})
