/**
 * 🚧 The field-shaping reference: what the four genre fields that shape a
 * prompt do over one send each, recorded into
 * `fixtures/fieldShapingReference.json` and compared on every run.
 *
 *  - The Lair · Show outcomes (`showDice`) at `true` and `false`: a person's
 *    send on `main`, a send in the Sanctum and a Reveal, each over a history
 *    that holds one outcome row;
 *  - Story · Character detail (`characterDetail`) at `full`, `brief` and
 *    `speaker-only`, two characters seated;
 *  - Story · Author's note (`authorsNote`) set and empty;
 *  - Story · Narrator's turn (`narratorInterjections`) at `off` and
 *    `every-round`.
 *
 * Per window it records the exact compiled prompt of every model call in call
 * order (each labelled by a stable kind), the text of every row written, with
 * `metadata.turnCause` and `metadata.diceWords` when present, and the number of
 * SQL statements sent until the run went quiet. A change to how core reads a
 * genre's prompt-shaping fields leaves every recorded byte equal, or this test
 * says where it moved. Record with `CPL_H2_RECORD=1`; a missing fixture fails.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, gt } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { JSON_INSTRUCTION } from "$lib/server/connections/structuredOutput"

vi.setConfig({ testTimeout: 300_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return {
		db,
		getCryptoSecretKey: () => "field-shaping-reference-int-test-secret"
	}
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

/** Every call the fake model took, in order: its kind and its compiled prompt as a string. */
const calls = vi.hoisted(() => [] as Array<{ kind: string; prompt: string }>)

const PLAN = {
	beats: ["Brannoc eyes the door."],
	speakers: [{ name: "Brannoc", intent: "check the door" }],
	risks: [],
	unknownExit: "",
	knockQuestion: "",
	worldHints: { location: "The Old Well" }
}

/** A plain-text call's kind, by text its prompt always holds; the first match wins. */
const TEXT_KINDS: Array<[string, string]> = [
	["in the Sanctum, your table outside the story", "sanctum"],
	["asked you to narrate what happens next", "narration"],
	["taking your turn in a dungeon you chose to walk into", "voice"],
	["You are Narrator. You only narrate the environment", "narrator"],
	["the Dungeon Master wants the party to notice something", "reveal"]
]

/** What the fake model answers, by kind; a kind not listed answers one line. */
const ANSWERS: Record<string, string> = {
	scratchpad: JSON.stringify({ scratchpad: "- The vault door is trapped." }),
	planner: JSON.stringify(PLAN),
	keeper: JSON.stringify({ deltas: [] }),
	json: JSON.stringify({}),
	sanctum: "Noted, Dungeon Master.",
	narration: "The water rises.",
	voice: "Brannoc checks the door.",
	narrator: "The water rises.",
	reveal: "A name is cut into the doorframe."
}

/** The kind of a JSON call, by text its prompt always holds. */
function jsonKindOf(prompt: string): string {
	if (prompt.includes("you keep a scratchpad")) return "scratchpad"
	if (prompt.includes("You plan the PARTY only")) return "planner"
	if (prompt.includes("You keep the record of a delver")) return "keeper"
	return "json"
}

class FakeAdapter {
	injected: any
	responseFormat: any
	responseSchema: any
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
			: (TEXT_KINDS.find(([marker]) => prompt.includes(marker))?.[1] ??
				"reply")
		calls.push({ kind, prompt })
		const answer = ANSWERS[kind] ?? "A line."
		return {
			compiledPrompt: this.injected ?? {
				prompt: "p",
				messages: undefined,
				meta: {}
			},
			isAborted: false,
			completionResult: async (onContent: (c: string) => void) =>
				onContent(answer)
		}
	}
}
vi.mock("$lib/server/utils/getConnectionAdapter", () => ({
	getConnectionAdapter: async () => ({ Adapter: FakeAdapter })
}))

/* ── The table ───────────────────────────────────────────────────────── */

let ownerId: number
/** The database client's own `query`, taken before any statement counting patches it: the quiescence poll uses it, so polls are never counted. */
let rawQuery: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>

const quietIo = () => ({
	sockets: {
		adapter: { rooms: { get: () => undefined } },
		sockets: { get: () => undefined, values: () => [].values() }
	},
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number) =>
	({ user: { id: uid, isAdmin: false }, io: quietIo() }) as any
const emit = () => {}

async function settle() {
	await (
		await import("$lib/server/pipelines/runtime/sessionEvents")
	).settleSessionEvents()
}

beforeAll(async () => {
	// A new book's story day is the real calendar's today: the reference reads one fixed day, whenever it runs.
	vi.useFakeTimers({
		toFake: ["Date"],
		shouldAdvanceTime: true,
		now: new Date("2026-11-20T10:00:00Z")
	})
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-cpl-h2-ref-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const client = (
		db as unknown as { $client: { query: (...args: unknown[]) => any } }
	).$client
	rawQuery = client.query.bind(client)
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import(
		"$lib/server/pipelines/boot/bootstrap"
	)
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "h2-owner")).id
	const [textConn] = await db
		.insert(schema.connections)
		.values({ name: "Text", type: "openai", baseUrl: "http://text/v1" })
		.returning()
	const { ensureConnectionModel } = await import(
		"$lib/server/connections/models"
	)
	const modelId = (await ensureConnectionModel(
		db,
		textConn!.id,
		"reference-7b"
	))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Field shaping reference sampling",
			isImmutable: false,
			values: {
				contextTokens: 8192,
				responseTokens: 200,
				temperature: 0.2
			},
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import(
		"$lib/server/connections/capabilityDefaults"
	)
	await setCapabilityDefault(db, "text->text", {
		connectionId: textConn!.id,
		connectionModelId: modelId,
		samplingConfigId: sampling!.id
	})
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(
		true
	)
}, 180_000)

afterAll(async () => {
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(
		false
	)
	;(await import("$lib/server/pipelines/routines/tick")).stopSystemTick()
	vi.useRealTimers()
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

/** A string with every ISO timestamp made `<time>` and every uuid `<uuid>`. */
function normText(s: string): string {
	return s
		.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, "<time>")
		.replace(
			/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
			"<uuid>"
		)
}

/** A genre-field patch on top of what the session already stores. */
async function setFields(sessionId: number, fields: Record<string, unknown>) {
	const [row] = await db
		.select({ genreFields: schema.sessions.genreFields })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
	await db
		.update(schema.sessions)
		.set({
			genreFields: { ...((row?.genreFields as object) ?? {}), ...fields }
		})
		.where(eq(schema.sessions.id, sessionId))
}

async function createSession(
	name: string,
	seedKey: string,
	characterIds: number[],
	lorebookId?: number
) {
	const [p] = await db
		.select({ id: schema.sessionPresets.id })
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.seedKey, seedKey))
	expect(p, `preset ${seedKey}`).toBeDefined()
	const { sessionsCreateHandler } = await import(
		"$lib/server/sockets/sessions"
	)
	const res: any = await sessionsCreateHandler.handler(
		fakeSocket(ownerId),
		{
			session: {
				name,
				presetId: p!.id,
				...(lorebookId ? { lorebookId } : {})
			},
			characterIds,
			personaIds: [],
			characterPositions: Object.fromEntries(
				characterIds.map((id, i) => [id, i])
			),
			tags: []
		} as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
	return res.session.id as number
}

async function character(name: string, extra: Record<string, unknown> = {}) {
	const [c] = await db
		.insert(schema.characters)
		.values({
			userId: ownerId,
			name,
			description: `${name} is a traveller.`,
			isPersona: false,
			...extra
		} as any)
		.returning()
	return c!.id
}

/** Waits until the session's run has gone quiet: no generating row, no routine run in flight, and nothing new written, five polls in a row. */
async function quiesce(sessionId: number) {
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
		if (Date.now() - started > 90_000)
			throw new Error(
				`Session ${sessionId} did not go quiet in 90 s: ${sig}`
			)
		await new Promise((r) => setTimeout(r, 40))
	}
}

/** The SQL text of every statement `db` sends while `work` runs. */
async function statementsOf(work: () => Promise<void>): Promise<string[]> {
	const client = (
		db as unknown as { $client: { query: (...args: unknown[]) => unknown } }
	).$client
	const original = client.query
	const bound = original.bind(client)
	const seen: string[] = []
	client.query = (...args: unknown[]) => {
		const q = args[0]
		seen.push(
			typeof q === "string"
				? q
				: String((q as { text?: unknown } | null)?.text ?? q)
		)
		return bound(...args)
	}
	try {
		await work()
	} finally {
		client.query = original
	}
	return seen
}

const counts = (sql: string[]) => ({
	total: sql.length,
	sessionsSelects: sql.filter((s) => /from "sessions"/i.test(s)).length
})

async function maxMessageId(sessionId: number): Promise<number> {
	const rows = await db
		.select({ id: schema.sessionMessages.id })
		.from(schema.sessionMessages)
		.where(eq(schema.sessionMessages.sessionId, sessionId))
	return rows.reduce((m, r) => Math.max(m, r.id), 0)
}

/** One press or send, to quiescence: the model calls it made, the rows it wrote, the statements it sent. */
async function measured(sessionId: number, work: () => Promise<void>) {
	const after = await maxMessageId(sessionId)
	calls.length = 0
	const sql = await statementsOf(async () => {
		await work()
		await quiesce(sessionId)
	})
	const m = schema.sessionMessages
	const rows = await db
		.select()
		.from(m)
		.where(and(eq(m.sessionId, sessionId), gt(m.id, after)))
		.orderBy(asc(m.id))
	return {
		modelCalls: calls.map((c) => ({
			kind: c.kind,
			prompt: normText(c.prompt)
		})),
		written: rows.map((r) => {
			const meta = (r.metadata ?? {}) as Record<string, any>
			return {
				channel: r.channel,
				role: r.role,
				isNarratorResponse: r.isNarratorResponse,
				content: normText(r.content ?? ""),
				...(meta.turnCause !== undefined
					? { turnCause: meta.turnCause }
					: {}),
				...(meta.diceWords !== undefined
					? { diceWords: meta.diceWords }
					: {})
			}
		}),
		statements: counts(sql)
	}
}

async function send(sessionId: number, content: string, channel = "main") {
	const { sessionMessagesSendPersonaMessageHandler } = await import(
		"$lib/server/sockets/sessions"
	)
	const res: any = await sessionMessagesSendPersonaMessageHandler.handler(
		fakeSocket(ownerId),
		{ sessionId, personaId: null, content, channel } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
}

async function pressAction(sessionId: number, action: string, text: string) {
	const { fireAction } = await import(
		"$lib/server/pipelines/runtime/fireAction"
	)
	const out: any = await fireAction(db as any, {
		sessionId,
		action,
		text,
		actor: { userId: ownerId },
		io: quietIo() as any
	})
	expect(out.kind, JSON.stringify(out)).toBe("ran")
	await settle()
}

/* ── The scenarios ───────────────────────────────────────────────────── */

const FIXTURE = path.join(__dirname, "fixtures", "fieldShapingReference.json")
const recorded: Record<string, any> = {}
const recording = process.env.CPL_H2_RECORD === "1"

/** A Lair session with the outcome row on `main`, as the create-message outlet writes one for a check. */
async function lairSession(showDice: boolean) {
	const [book] = await db
		.insert(schema.lorebooks)
		.values({ userId: ownerId, name: `The delve ${showDice}` })
		.returning()
	const party = [
		await character("Brannoc", { personality: "Wary." }),
		await character("Vell", { personality: "Bold." })
	]
	const sessionId = await createSession(
		`Lair showDice ${showDice}`,
		"core-lair-default",
		party,
		book!.id
	)
	await setFields(sessionId, { showDice })
	await db.insert(schema.sessionMessages).values({
		sessionId,
		role: "assistant",
		content: "Bram — Stealth: 7 against 12. Failure.",
		channel: "main",
		isGenerating: false,
		metadata: {
			speaker: "envoy:oracle",
			diceWords: "Bram — Stealth: Failure."
		}
	} as any)
	return sessionId
}

/** A Story · Minimal session with two characters seated whose cards differ, one round per send. */
async function storySession(name: string, fields: Record<string, unknown>) {
	const ids = [
		await character(`Ash ${name}`, {
			personality: "Quiet and watchful.",
			scenario: "Ash guards the ford.",
			exampleDialogues: ["Ash: The ford is cold."]
		}),
		await character(`Bram ${name}`, {
			personality: "Loud and kind.",
			scenario: "Bram keeps the inn.",
			exampleDialogues: ["Bram: Sit, eat."]
		})
	]
	const sessionId = await createSession(name, "core-story-minimal", ids)
	await setFields(sessionId, { autoAdvance: "round", ...fields })
	return sessionId
}

describe("the field-shaping reference", () => {
	it("The Lair · Show outcomes: a send on main, a send in the Sanctum, a Reveal, at true and at false", async () => {
		for (const showDice of [true, false]) {
			const sessionId = await lairSession(showDice)
			const out: Record<string, unknown> = {}
			out.sendOnMain = await measured(sessionId, () =>
				send(sessionId, "The party reach the vault door.")
			)
			out.sendInSanctum = await measured(sessionId, () =>
				send(sessionId, "Plan a trap in the vault.", "sanctum")
			)
			out.reveal = await measured(sessionId, () =>
				pressAction(
					sessionId,
					"core:spec/lair-reveal#reveal",
					"A name cut into the doorframe: VESS."
				)
			)
			recorded[`lair.showDice.${showDice}`] = out
		}
	})

	it("Story · Character detail: full, brief, speaker-only", async () => {
		for (const level of ["full", "brief", "speaker-only"]) {
			const sessionId = await storySession(`detail ${level}`, {
				characterDetail: level
			})
			recorded[`story.characterDetail.${level}`] = await measured(
				sessionId,
				() => send(sessionId, "Well?")
			)
		}
	})

	it("Story · Author's note: set and empty", async () => {
		const notes: Record<string, unknown> = {
			set: {
				text: "The storm is close.",
				depth: 0,
				interval: 1,
				role: "system"
			},
			empty: { text: "", depth: 0, interval: 1, role: "system" }
		}
		for (const key of ["set", "empty"]) {
			const sessionId = await storySession(`note ${key}`, {
				authorsNote: notes[key]
			})
			recorded[`story.authorsNote.${key}`] = await measured(
				sessionId,
				() => send(sessionId, "Well?")
			)
		}
	})

	it("Story · Narrator's turn: off and every-round", async () => {
		for (const cadence of ["off", "every-round"]) {
			const sessionId = await storySession(`narrator ${cadence}`, {
				narratorInterjections: cadence
			})
			recorded[`story.narratorInterjections.${cadence}`] = await measured(
				sessionId,
				() => send(sessionId, "Well?")
			)
		}
		const everyRound = recorded["story.narratorInterjections.every-round"]
		expect(
			everyRound.written.filter(
				(r: any) => r.isNarratorResponse && r.turnCause
			),
			"every-round writes one narrator turn with its cause"
		).toHaveLength(1)
	})

	it("matches the fixture", async () => {
		if (recording) {
			await fs.mkdir(path.dirname(FIXTURE), { recursive: true })
			await fs.writeFile(
				FIXTURE,
				JSON.stringify(recorded, null, 2) + "\n"
			)
			return
		}
		const text = await fs.readFile(FIXTURE, "utf8").catch(() => null)
		expect(
			text,
			`${FIXTURE} is missing: record it once with CPL_H2_RECORD=1`
		).not.toBeNull()
		const fixture = JSON.parse(text!)
		const roundTrip = JSON.parse(JSON.stringify(recorded))
		for (const key of Object.keys(fixture))
			expect(roundTrip[key], key).toEqual(fixture[key])
		expect(Object.keys(roundTrip).sort()).toEqual(
			Object.keys(fixture).sort()
		)
	})
})
