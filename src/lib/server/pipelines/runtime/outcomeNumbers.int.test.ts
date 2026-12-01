/**
 * 🚧 `session-history@1`'s `outcomeNumbers`: the read's own wiring decides whether an outcome
 * row reaches a prompt as its numbers or as its words (`metadata.diceWords`). Through the real
 * roads — the executor, the real `session-history` binding, the real host, the seeded
 * `read-path` script — with a fake model where a model is called.
 *
 *  a. A made-up genre whose Show outcomes field is spelled `showChecks` wires it; its value decides.
 *  b. The wired value beats the core spelling: `showDice: false` beside a wired `showChecks: true`.
 *  c. An unwired read (a plugin genre's spec from before) reads the core spelling `showDice`.
 *  d. An administrator's frozen copy of the Lair reply (no `outcomeNumbers` on its history reads)
 *     still shows its planner the words when `showDice` is off.
 *  e. Nothing is written: a second boot changes nothing of a stored plugin genre, its unwired
 *     spec or the session's fields.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { JSON_INSTRUCTION } from "$lib/server/connections/structuredOutput"
import { compile, run, spec, sessionEvents } from "@serene-pub/sdk"
import * as C from "@serene-pub/contracts"

vi.setConfig({ testTimeout: 300_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "outcome-numbers-int-test-secret" }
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
	broadcastToSessionUsers: async () => {},
	emitToUserRedacted: async () => {}
}))

/* ── The fake model ──────────────────────────────────────────────────── */

const calls = vi.hoisted(() => [] as Array<{ kind: string; prompt: string }>)

const PLAN = {
	beats: ["Brannoc eyes the door."],
	speakers: [{ name: "Brannoc", intent: "check the door" }],
	risks: [],
	unknownExit: "",
	knockQuestion: "",
	worldHints: { location: "The Old Well" }
}

const TEXT_KINDS: Array<[string, string]> = [
	["in the Sanctum, your table outside the story", "sanctum"],
	["asked you to narrate what happens next", "narration"],
	["taking your turn in a dungeon you chose to walk into", "voice"],
	["the Dungeon Master wants the party to notice something", "reveal"]
]

const ANSWERS: Record<string, string> = {
	scratchpad: JSON.stringify({ scratchpad: "- The vault door is trapped." }),
	planner: JSON.stringify(PLAN),
	keeper: JSON.stringify({ deltas: [] }),
	json: JSON.stringify({}),
	sanctum: "Noted, Dungeon Master.",
	narration: "The water rises.",
	voice: "Brannoc checks the door."
}

function jsonKindOf(prompt: string): string {
	if (prompt.includes("you keep a scratchpad")) return "scratchpad"
	if (prompt.includes("You plan the PARTY only")) return "planner"
	if (prompt.includes("You keep the record of a delver")) return "keeper"
	return "json"
}

class FakeAdapter {
	injected: any
	responseFormat: any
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
		const prompt = JSON.stringify(this.injected ?? "")
		const json =
			this.responseFormat === "json" ||
			prompt.includes(JSON.stringify(JSON_INSTRUCTION).slice(1, 40))
		const kind = json
			? jsonKindOf(prompt)
			: (TEXT_KINDS.find(([marker]) => prompt.includes(marker))?.[1] ?? "reply")
		calls.push({ kind, prompt })
		const answer = ANSWERS[kind] ?? "A line."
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

/* ── The table ───────────────────────────────────────────────────────── */

let ownerId: number
let rawQuery: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>

const quietIo = () => ({
	sockets: {
		adapter: { rooms: { get: () => undefined } },
		sockets: { get: () => undefined, values: () => [].values() }
	},
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number) => ({ user: { id: uid, isAdmin: false }, io: quietIo() }) as any
const emit = () => {}

async function settle() {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
}

const NUMBERS = "Bram — Stealth: 7 against 12. Failure."
const WORDS = "Bram — Stealth: Failure."

/** The two stored plugin genres: one declares `showDice`, the other another field and no `showDice`. */
const G_DICE = "test:genre/outcome-numbers-show-dice"
const G_OTHER = "test:genre/outcome-numbers-other-field"

async function storeGenre(genreId: string, fields: Record<string, unknown>) {
	const slug = `${genreId.replace(/[^a-z-]/g, "-")}-create`
	const [row0] = await db
		.insert(schema.pipelineSpecs)
		.values({ slug: `test:spec/${slug}`, name: slug } as any)
		.returning()
	const [row] = await db
		.insert(schema.pipelineSpecVersions)
		.values({
			specId: row0!.id,
			semver: "1.0.0",
			status: "published",
			canonicalHash: `test-${slug}`,
			inputGenre: genreId,
			inputEvent: sessionEvents.sessionCreated,
			genre: { name: { en: slug }, family: "assistant", shape: { channels: ["main"], fields } }
		} as any)
		.returning()
	await db
		.update(schema.pipelineSpecs)
		.set({ activeVersionId: row!.id })
		.where(eq(schema.pipelineSpecs.id, row0!.id))
}

beforeAll(async () => {
	vi.useFakeTimers({
		toFake: ["Date"],
		shouldAdvanceTime: true,
		now: new Date("2026-11-20T10:00:00Z")
	})
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-outcome-numbers-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => any } }).$client
	rawQuery = client.query.bind(client)
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "outcome-owner")).id
	await storeGenre(G_DICE, { showDice: { type: "boolean", default: true } })
	await storeGenre(G_OTHER, { showChecks: { type: "boolean", default: true } })
	const [textConn] = await db
		.insert(schema.connections)
		.values({ name: "Text", type: "openai", baseUrl: "http://text/v1" })
		.returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "outcome-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Outcome numbers sampling",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 200, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", {
		connectionId: textConn!.id,
		connectionModelId: modelId,
		samplingConfigId: sampling!.id
	})
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(true)
}, 180_000)

afterAll(async () => {
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(false)
	;(await import("$lib/server/pipelines/routines/tick")).stopSystemTick()
	vi.useRealTimers()
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

/** A session of `genreId` holding `fields`, with a person's line and one outcome row. */
async function sessionWithOutcome(genreId: string | null, fields: Record<string, unknown>) {
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: false, genreId, genreFields: fields } as any)
		.returning()
	const sessionId = session!.id
	await db.insert(schema.sessionMessages).values([
		{ sessionId, role: "user", content: "I sneak past.", channel: "main", isGenerating: false },
		{
			sessionId,
			role: "assistant",
			content: NUMBERS,
			channel: "main",
			isGenerating: false,
			metadata: { speaker: "envoy:oracle", diceWords: WORDS }
		}
	] as any)
	return sessionId
}

/** A spec that reads the history, with `outcomeNumbers` wired from `field` of the inlet's fields (a read-path step, as the Lair does), or unwired. */
function historySpec(slug: string, wiredFrom: string | null) {
	let b: any = spec(slug, { version: "1.0.0" }).inlet("input", C.userMessage.v1())
	if (wiredFrom)
		b = b.task("showOutcomes", ($: any) =>
			C.runScript.v1({ input: { from: $.input.fields, path: wiredFrom } })
		)
	return compile(
		b
			.query("history", ($: any) =>
				C.sessionHistory.v1({
					scope: $.input.sessionScope,
					...(wiredFrom ? { outcomeNumbers: $.showOutcomes.main } : {})
				})
			)
			.build()
	)
}

/** The outcome row's text as the history read handed it on: through the executor, the real binding and the real host. */
async function outcomeRowRead(
	sessionId: number,
	doc: ReturnType<typeof historySpec>,
	fields: Record<string, unknown>
): Promise<string> {
	const { coreBindings } = await import("$lib/server/pipelines/runtime/bindings")
	const { createHost } = await import("$lib/server/pipelines/runtime/host")
	const { makeScriptApplier } = await import("$lib/server/pipelines/scripts/chains")
	const [readPath] = await db
		.select({ id: schema.pipelineScripts.id })
		.from(schema.pipelineScripts)
		.where(eq(schema.pipelineScripts.seedKey, "core:script/read-path"))
	expect(readPath, "the seeded read-path script").toBeDefined()
	const receipt: any = await run(doc, {
		world: {
			overrides: [
				{ nodeKey: "showOutcomes", slot: "scripts", path: "", value: [readPath!.id], scopeKind: "session" }
			],
			samplingConfigs: [],
			connections: [],
			activeConnection: {}
		} as any,
		input: { text: "go", sessionScope: { sessionId }, fields },
		seed: "outcome-numbers",
		triggerSource: "ui",
		applyScripts: makeScriptApplier(db as any, { seed: "seed", nowMs: 1_000_000 }),
		bindings: {
			...coreBindings(),
			"core:inlet/user-message@1": async (i: any) => ({ kind: "ok", value: i }) as any
		},
		host: createHost(db as any, { sessionId, userId: ownerId })
	})
	expect(receipt.outcome, JSON.stringify(receipt.nodes?.map((n: any) => [n.nodeKey, n.result, n.reason]))).toBe("ok")
	const history = receipt.nodes.find((n: any) => n.nodeKey === "history")!
	const rows = (history.output as any).messages as Array<{ role: string; content: string }>
	const row = rows.find((m) => m.role === "assistant")
	expect(row, "the outcome row is read").toBeDefined()
	return row!.content
}

describe("a. a made-up genre wires its own key", () => {
	it("its Show outcomes field, under another key, decides", async () => {
		const doc = historySpec("test:spec/outcome-wired-a", "showChecks")
		const off = await sessionWithOutcome(G_OTHER, { showChecks: false })
		expect(await outcomeRowRead(off, doc, { showChecks: false })).toBe(WORDS)
		const on = await sessionWithOutcome(G_OTHER, { showChecks: true })
		expect(await outcomeRowRead(on, doc, { showChecks: true })).toBe(NUMBERS)
	})
})

describe("b. the wire beats the spelling", () => {
	it("showDice off beside a wired showChecks on reads the numbers", async () => {
		const doc = historySpec("test:spec/outcome-wired-b", "showChecks")
		const sessionId = await sessionWithOutcome(G_DICE, { showDice: false, showChecks: true })
		expect(await outcomeRowRead(sessionId, doc, { showDice: false, showChecks: true })).toBe(NUMBERS)
	})
})

describe("c. no wire, the core spelling", () => {
	it("an unwired read hides on showDice off, shows on on; a genre without showDice shows", async () => {
		const doc = historySpec("test:spec/outcome-unwired-c", null)
		const hidden = await sessionWithOutcome(G_DICE, { showDice: false })
		expect(await outcomeRowRead(hidden, doc, { showDice: false })).toBe(WORDS)
		const shown = await sessionWithOutcome(G_DICE, { showDice: true })
		expect(await outcomeRowRead(shown, doc, { showDice: true })).toBe(NUMBERS)
		const none = await sessionWithOutcome(G_OTHER, { showChecks: false })
		expect(await outcomeRowRead(none, doc, { showChecks: false })).toBe(NUMBERS)
	})
})

/* ── d. An administrator's frozen copy of the Lair reply ─────────────── */

async function settleToQuiet(sessionId: number) {
	const facts = (globalThis as any)[Symbol.for("serene-pub.routineRuntime")]
	const started = Date.now()
	let last = ""
	let stable = 0
	while (stable < 5) {
		for (let i = 0; i < 6; i++) await settle()
		const r = await rawQuery(
			`select (select count(*) from session_messages where session_id = $1) as m,
			        (select count(*) from session_messages where session_id = $1 and is_generating) as g,
			        (select count(*) from pipeline_runs where session_id = $1) as r`,
			[sessionId]
		)
		const row = r.rows[0]
		const sig = `${row.m}/${row.r}`
		const quiet = Number(row.g) === 0 && (facts?.runs?.size ?? 0) === 0
		stable = quiet && sig === last ? stable + 1 : 0
		last = sig
		if (Date.now() - started > 90_000) throw new Error(`Session ${sessionId} did not go quiet in 90 s: ${sig}`)
		await new Promise((r) => setTimeout(r, 40))
	}
}

async function lairSession(showDice: boolean) {
	const [book] = await db
		.insert(schema.lorebooks)
		.values({ userId: ownerId, name: `The delve ${showDice}` })
		.returning()
	const ids: number[] = []
	for (const [name, personality] of [["Brannoc", "Wary."], ["Vell", "Bold."]] as const) {
		const [c] = await db
			.insert(schema.characters)
			.values({ userId: ownerId, name, description: `${name} is a traveller.`, isPersona: false, personality } as any)
			.returning()
		ids.push(c!.id)
	}
	const [p] = await db
		.select({ id: schema.sessionPresets.id })
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.seedKey, "core-lair-default"))
	expect(p, "preset core-lair-default").toBeDefined()
	const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsCreateHandler.handler(
		fakeSocket(ownerId),
		{
			session: { name: `Lair outcome ${showDice}`, presetId: p!.id, lorebookId: book!.id },
			characterIds: ids,
			personaIds: [],
			characterPositions: Object.fromEntries(ids.map((id, i) => [id, i])),
			tags: []
		} as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
	const sessionId = res.session.id as number
	const [row] = await db
		.select({ genreFields: schema.sessions.genreFields })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
	await db
		.update(schema.sessions)
		.set({ genreFields: { ...((row?.genreFields as object) ?? {}), showDice } })
		.where(eq(schema.sessions.id, sessionId))
	await db.insert(schema.sessionMessages).values({
		sessionId,
		role: "assistant",
		content: NUMBERS,
		channel: "main",
		isGenerating: false,
		metadata: { speaker: "envoy:oracle", diceWords: WORDS }
	} as any)
	return sessionId
}

/** The stored Lair reply, as an administrator's frozen copy from before `outcomeNumbers`: no history read carries the port. */
async function freezeLairReply(sessionId: number): Promise<string> {
	const { LAIR_REPLY_SPEC_ID } = await import("@serene-pub/core-catalog")
	const { loadDocument, saveDocument } = await import("$lib/server/pipelines/boot/store")
	const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const { eventRegistration, eventOf, rowOfDecl, rowOfDrop } = await import(
		"$lib/server/pipelines/registrations/rows"
	)
	const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
	const [shipped] = await db
		.select({ activeVersionId: schema.pipelineSpecs.activeVersionId })
		.from(schema.pipelineSpecs)
		.where(eq(schema.pipelineSpecs.slug, LAIR_REPLY_SPEC_ID))
	const doc: any = structuredClone(await loadDocument(db as any, shipped!.activeVersionId!))
	const historyNodes = new Set<string>(
		doc.nodes
			.filter((n: any) => n.definitionId === "core:query/session-history" && n.definitionVersion === 1)
			.map((n: any) => n.key)
	)
	expect(historyNodes.size, "the Lair reply reads the history").toBeGreaterThan(0)
	for (const n of doc.nodes) if (historyNodes.has(n.key)) delete n.config?.outcomeNumbers
	doc.edges = doc.edges.filter((e: any) => !(historyNodes.has(e.to) && e.toPort === "outcomeNumbers"))
	const slug = "test:spec/lair-reply-frozen-copy"
	doc.id = slug
	await saveDocument(db as any, doc, { name: "Lair reply (frozen copy)", publish: true })

	const scope = { kind: "session" as const, sessionId }
	const reg = (await effectiveRegistrations(db as never, sessionId))!.effective.find(
		(r) => r.pipeline === LAIR_REPLY_SPEC_ID
	)
	expect(reg, "the session's reply registration").toBeDefined()
	await upsertRow(db as never, rowOfDrop(reg!.key, scope, "owner"))
	await upsertRow(db as never, rowOfDecl(eventRegistration(eventOf(reg!)!, slug), scope, "owner"))
	return slug
}

async function plannerPrompts(sessionId: number, content: string) {
	calls.length = 0
	const { sessionMessagesSendPersonaMessageHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionMessagesSendPersonaMessageHandler.handler(
		fakeSocket(ownerId),
		{ sessionId, personaId: null, content, channel: "main" } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
	await settleToQuiet(sessionId)
	return calls.filter((c) => c.kind === "planner").map((c) => c.prompt)
}

describe("d. an administrator's frozen copy of the Lair reply", () => {
	it("with showDice off, its planner reads the words, from the core spelling", async () => {
		const sessionId = await lairSession(false)
		const slug = await freezeLairReply(sessionId)
		const prompts = await plannerPrompts(sessionId, "The party reach the vault door.")
		const ran = await db
			.select({ specSlug: schema.pipelineRuns.specSlug })
			.from(schema.pipelineRuns)
			.where(and(eq(schema.pipelineRuns.sessionId, sessionId), eq(schema.pipelineRuns.specSlug, slug)))
		expect(ran.length, "the copy ran, not the shipped reply").toBeGreaterThan(0)
		expect(prompts.length, "the planner was asked").toBeGreaterThan(0)
		for (const p of prompts) {
			expect(p).toContain(WORDS)
			expect(p).not.toContain("7 against 12")
		}
	})

	it("with showDice on, the same copy's planner reads the numbers", async () => {
		const sessionId = await lairSession(true)
		await freezeLairReply(sessionId)
		const prompts = await plannerPrompts(sessionId, "The party reach the vault door.")
		expect(prompts.length).toBeGreaterThan(0)
		for (const p of prompts) expect(p).toContain("7 against 12")
	})
})

/* ── e. Nothing is written ───────────────────────────────────────────── */

describe("e. nothing is written; a second boot changes nothing", () => {
	it("a stored plugin genre with showDice and an unwired spec", async () => {
		const { saveDocument } = await import("$lib/server/pipelines/boot/store")
		const slug = "test:spec/outcome-unwired-e"
		await saveDocument(db as any, historySpec(slug, null), { name: "Unwired history", publish: true })
		const sessionId = await sessionWithOutcome(G_DICE, { showDice: false })

		const snapshot = async () => {
			const genreRows = await db
				.select()
				.from(schema.pipelineSpecVersions)
				.where(eq(schema.pipelineSpecVersions.inputGenre, G_DICE))
			const [specRow] = await db.select().from(schema.pipelineSpecs).where(eq(schema.pipelineSpecs.slug, slug))
			const specVersions = await db
				.select()
				.from(schema.pipelineSpecVersions)
				.where(eq(schema.pipelineSpecVersions.specId, specRow!.id))
			const nodes = await db.select().from(schema.pipelineNodes).where(eq(schema.pipelineNodes.specVersionId, specVersions[0]!.id))
			const [session] = await db
				.select({ genreFields: schema.sessions.genreFields, genreId: schema.sessions.genreId })
				.from(schema.sessions)
				.where(eq(schema.sessions.id, sessionId))
			return JSON.stringify({ genreRows, specRow, specVersions, nodes, session })
		}

		// The read itself writes nothing either.
		const before = await snapshot()
		expect(await outcomeRowRead(sessionId, historySpec(slug, null), { showDice: false })).toBe(WORDS)
		expect(await snapshot()).toBe(before)

		const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
		await bootstrapPipelines(db as any)
		expect(await snapshot()).toBe(before)
		await bootstrapPipelines(db as any)
		expect(await snapshot()).toBe(before)
	})
})
