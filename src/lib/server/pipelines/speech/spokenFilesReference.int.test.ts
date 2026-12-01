/**
 * 🚧 The spoken-files reference: what speaking a line does to its stored files, parts, spoken record and socket
 * frames. A fake speech backend answers the real `dispatchSpeech`, the real `core:spec/speak-message` run and the real
 * `attach-audio` commit; a Read aloud press goes through `fireAction`, a swipe and a delete through their built-ins.
 *
 * Cases: one voice, two voices, a line over the service's input limit, a re-speak, a regenerate (a new alternative
 * recorded, spoken, the first selected again), a delete, and a stored line written before the spoken record named a
 * list. Per step it records the requests the backend received, the `files` rows, the message's parts, the spoken
 * record, the frames announced, the statements sent and the files deleted — into `fixtures/spokenFilesReference.json`,
 * compared on every run, so a change to what happens to the answers shows as an exact diff and the requests of a line
 * stay byte-for-byte comparable. Record with `SPK_1_RECORD=1`; only this file's own fixture is ever written.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { asc, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { GATED_EVENTS } from "$lib/shared/sockets/interest"
import type { TestDb } from "$lib/server/utils/testDb"

// An int test that opens a DB inside an `it` needs room under load.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

/** The fake backend: every request it was asked, and a counter that keeps every answer's bytes distinct. */
const backend = vi.hoisted(() => ({
	requests: [] as unknown[],
	answers: 0
}))

function wav(seed: number): Buffer {
	const samples = 80
	const data = Buffer.alloc(samples * 2)
	for (let i = 0; i < samples; i++) data.writeInt16LE(((i * 37 + seed * 101) % 2000) - 1000, i * 2)
	const h = Buffer.alloc(44)
	h.write("RIFF", 0)
	h.writeUInt32LE(36 + data.length, 4)
	h.write("WAVEfmt ", 8)
	h.writeUInt32LE(16, 16)
	h.writeUInt16LE(1, 20)
	h.writeUInt16LE(1, 22)
	h.writeUInt32LE(8000, 24)
	h.writeUInt32LE(16000, 28)
	h.writeUInt16LE(2, 32)
	h.writeUInt16LE(16, 34)
	h.write("data", 36)
	h.writeUInt32LE(data.length, 40)
	return Buffer.concat([h, data])
}

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, dbReady: Promise.resolve(), getCryptoSecretKey: () => "spoken-files-reference-int-test-secret" }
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

// The service's input limit is the Ollama profile's: a small one makes a long line several requests.
vi.mock("$lib/server/connectionAdapters/speech/profiles/ollama", async (importOriginal) => ({
	...(await importOriginal<typeof import("$lib/server/connectionAdapters/speech/profiles/ollama")>()),
	OLLAMA_SPEECH_INPUT_LIMIT: 90
}))
vi.mock("$lib/server/connections/capabilityTarget", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/connections/capabilityTarget")>()
	return {
		...real,
		resolveCapabilityTarget: async (db: Db, req: Parameters<typeof real.resolveCapabilityTarget>[1]) => {
			if (req.capability !== "text->audio") return real.resolveCapabilityTarget(db, req)
			return {
				ok: true,
				capability: req.capability,
				connection: { id: 1, name: "Fake voice", type: "ollama", model: "fake-voice", connectionModelId: null },
				sampling: null,
				connectionVia: "pipelineConfig",
				samplingVia: "pipelineConfig"
			}
		}
	}
})
vi.mock("$lib/server/connectionAdapters/speech/getSpeechAdapter", () => ({
	getSpeechAdapter: async () => ({
		Adapter: class {
			async synthesizeSpeech(req: any) {
				backend.requests.push(JSON.parse(JSON.stringify(req)))
				const seed = ++backend.answers
				return {
					isAborted: false,
					applied: ["voice"],
					ignored: [],
					spokenAs: { voice: req.voice ?? "v", model: "fake-voice" },
					media: [{ kind: "audio", mime: "audio/wav", base64: wav(seed).toString("base64") }]
				}
			}
		}
	})
}))
// The speaker and the narrator get different voices, so a two-voice line makes two groups.
vi.mock("$lib/server/speech/resolveVoice", async (importOriginal) => ({
	...(await importOriginal<typeof import("$lib/server/speech/resolveVoice")>()),
	speakerSilent: async () => false,
	sessionSpeechSetting: async () => null,
	resolveVoice: async (input: { cueVoice?: string }) => ({
		ok: true,
		voiceId: input.cueVoice === "narrator" ? "voice-narrator" : "voice-speaker",
		language: "en",
		settings: null,
		description: null,
		skipped: [],
		from: "default"
	})
}))

let db: TestDb
let dataDir: string
let ownerId: number
let characterId: number

const READ_ALOUD = "core:spec/speak-message#read-aloud"

/* ── The recording socket server ─────────────────────────────────────── */

const frameLog: Array<{ event: string; payload: any }> = []
const io = {
	sockets: {
		adapter: {
			rooms: { get: (room: string) => (room === `user_${ownerId}` ? new Set(["socket-owner"]) : undefined) }
		},
		sockets: {
			get: (id: string) => (id === "socket-owner" ? ownerSocket() : undefined),
			values: () => [ownerSocket()].values()
		}
	},
	to: () => ({ emit: (event: string, payload: any) => void frameLog.push({ event, payload }) })
} as any
const ownerSocket = () => ({ id: "socket-owner", user: { id: ownerId, isAdmin: false }, interest: new Set<string>(GATED_EVENTS) })

/**
 * How many statements `db` sends while `work` runs: `statements` on the client
 * itself, `transactionStatements` on the handle a `db.transaction` callback is
 * given (the client's own `query` never sees those).
 */
async function statementsOf(work: () => Promise<void>): Promise<{ statements: number; transactionStatements: number }> {
	type Query = (...args: unknown[]) => unknown
	const client = (db as unknown as { $client: { query: Query; transaction: (fn: (tx: { query: Query }) => unknown, ...rest: unknown[]) => unknown } }).$client
	const original = client.query
	const originalTransaction = client.transaction
	const bound = original.bind(client)
	let count = 0
	let inTransaction = 0
	client.query = (...args: unknown[]) => {
		count++
		return bound(...args)
	}
	client.transaction = (fn, ...rest) =>
		originalTransaction.call(
			client,
			(tx) =>
				fn(
					new Proxy(tx, {
						get(target, key, receiver) {
							const value = Reflect.get(target, key, receiver)
							if (key !== "query" || typeof value !== "function") return typeof value === "function" ? value.bind(target) : value
							return (...args: unknown[]) => {
								inTransaction++
								return (value as Query).apply(target, args)
							}
						}
					})
				),
			...rest
		)
	try {
		await work()
	} finally {
		client.query = original
		client.transaction = originalTransaction
	}
	return { statements: count, transactionStatements: inTransaction }
}

async function settle() {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-spk-1-ref-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "spk-owner")).id
	const [c] = await db.insert(schema.characters).values({ userId: ownerId, name: "Maren", description: "A miller." }).returning()
	characterId = c!.id
	// A voice model is set, so the Read aloud verb is offered.
	const [conn] = await db.insert(schema.connections).values({ name: "Voice", type: "openai", baseUrl: "http://voice/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, conn!.id, "spk-voice"))!.id
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->audio", { connectionId: conn!.id, connectionModelId: modelId, samplingConfigId: null } as any)
}, 180_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

/* ── Setting up a case ───────────────────────────────────────────────── */

async function newSession(): Promise<number> {
	const [s] = await db
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: false, genreId: "core:genre/story", genreFields: { speechReadAloud: "off" } } as any)
		.returning()
	await db.insert(schema.sessionCharacters).values({ sessionId: s!.id, characterId, isActive: true })
	return s!.id
}

async function newLine(sessionId: number, content: string, metadata: Record<string, unknown> = {}): Promise<number> {
	const { insertLegacy } = await import("$lib/server/messages/store")
	const row = await insertLegacy(db as any, {
		sessionId,
		role: "assistant",
		content,
		characterId,
		metadata: metadata as any
	} as any)
	return row.id
}

/** A case's own record of which file is which: ids are replaced by the order the case first saw them in. */
class Case {
	order = new Map<number, number>()
	constructor(
		readonly sessionId: number,
		readonly messageId: number
	) {}
	/** The `files` rows of the session in id order, numbering the new ones. */
	async files() {
		const rows = await db.select().from(schema.files).where(eq(schema.files.sessionId, this.sessionId)).orderBy(asc(schema.files.id))
		for (const r of rows) if (!this.order.has(r.id)) this.order.set(r.id, this.order.size)
		return rows
	}
	fileIndex = (id: unknown): number | string => (typeof id === "number" ? (this.order.get(id) ?? "gone") : "gone")
	/** `JSON.parse(JSON.stringify(x))` with timestamps made `<time>`, `at` made `<at>` and file ids made their order index. */
	norm = (x: unknown): any => {
		const walk = (v: any, key: string | null): any => {
			if (key === "at") return "<at>"
			if (key === "assetId") return this.fileIndex(v)
			if (key === "assetIds" && Array.isArray(v)) return v.map((i) => this.fileIndex(i))
			if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}T/.test(v) ? "<time>" : v
			if (Array.isArray(v)) return v.map((e) => walk(e, null))
			if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, val]) => [k, walk(val, k)]))
			return v
		}
		return walk(x === undefined ? null : JSON.parse(JSON.stringify(x)), null)
	}
	async parts() {
		const rows = await db.select().from(schema.messageParts).where(eq(schema.messageParts.messageId, this.messageId)).orderBy(asc(schema.messageParts.id))
		return rows.map((p) =>
			this.norm({ type: p.type, step: p.step, revision: p.revision, ordinal: p.ordinal, ...(p.content != null ? { content: p.content } : {}), data: p.data })
		)
	}
	async metadata() {
		const [row] = await db.select({ metadata: schema.sessionMessages.metadata }).from(schema.sessionMessages).where(eq(schema.sessionMessages.id, this.messageId))
		return (row?.metadata ?? {}) as any
	}
	/** What a frame shows of a message row: its parts and spoken record. */
	frame(f: { event: string; payload: any }) {
		const row = f.payload?.sessionMessage
		if (!row) return { event: f.event }
		const md = row.metadata ?? {}
		return {
			event: f.event,
			message: row.id === this.messageId ? "<message>" : `<other ${row.id}>`,
			parts: Array.isArray(row.parts)
				? row.parts.map((p: any) => this.norm({ type: p.type, step: p.step, revision: p.revision, ordinal: p.ordinal, data: p.data }))
				: null,
			spoken: this.norm(md.spoken ?? null),
			spokenHistory: this.norm(md.swipes?.spokenHistory ?? null)
		}
	}

	/** One step of a case, measured around `work`. */
	async step(name: string, work: () => Promise<unknown>) {
		const beforeFiles = new Set((await this.files()).map((r) => r.id))
		const requestFloor = backend.requests.length
		const frameFloor = frameLog.length
		let result: unknown
		const { statements, transactionStatements } = await statementsOf(async () => {
			result = await work()
			await settle()
			const { settleSpeechRuns } = await import("$lib/server/speech/onMessageSettled")
			await settleSpeechRuns(this.sessionId)
			await settle()
		})
		const rows = await this.files()
		// Rows numbered at the snapshot, so every frame and part below reads the same indexes.
		const live = new Set(rows.map((r) => r.id))
		const md = await this.metadata()
		const bytes = await Promise.all(
			rows.map(async (r) => {
				const [v] = await db.select({ b: schema.variants.bytes }).from(schema.variants).where(eq(schema.variants.id, r.displayVariantId ?? -1))
				return v?.b ?? null
			})
		)
		return {
			name,
			outcome: this.norm((result as any)?.kind ?? (result as any)?.error ?? null),
			requests: backend.requests.slice(requestFloor),
			files: rows.map((r, i) => ({
				index: this.fileIndex(r.id),
				kind: r.kind,
				mime: r.displayMime,
				bytes: r.displayBytes ?? bytes[i] ?? null,
				filename: r.filename,
				durationMs: r.durationMs,
				transcript: r.transcript,
				meta: this.norm(Object.fromEntries(Object.entries((r.meta ?? {}) as object).filter(([k]) => k !== "runId")))
			})),
			parts: await this.parts(),
			spoken: this.norm(md.spoken ?? null),
			spokenHistory: this.norm(md.swipes?.spokenHistory ?? null),
			frames: frameLog.slice(frameFloor).map((f) => this.frame(f)),
			statements,
			transactionStatements,
			deletedFiles: [...beforeFiles].filter((id) => !live.has(id)).map((id) => this.fileIndex(id))
		}
	}

	async press() {
		const { fireAction } = await import("$lib/server/pipelines/runtime/fireAction")
		return fireAction(db, {
			sessionId: this.sessionId,
			action: READ_ALOUD,
			messageId: this.messageId,
			actor: { userId: ownerId },
			runId: `spk-1-${this.sessionId}-${this.messageId}-${Math.random().toString(36).slice(2)}`,
			io
		} as any)
	}

	async builtIn(kind: "swipe" | "delete", payload: Record<string, unknown>) {
		const { runBuiltIn } = await import("$lib/server/pipelines/runtime/builtins")
		const out = await runBuiltIn(db, { kind, sessionId: this.sessionId, actor: ownerId, payload: { target: this.messageId, ...payload } as any, io })
		expect(out.ok, out.error).toBe(true)
		return { kind: out.ok ? "ok" : "refused" }
	}
}

async function caseOf(content: string, metadata: Record<string, unknown> = {}) {
	const sessionId = await newSession()
	return new Case(sessionId, await newLine(sessionId, content, metadata))
}

const FIXTURE = path.join(__dirname, "fixtures", "spokenFilesReference.json")
const recorded: Record<string, any> = {}
const recording = process.env.SPK_1_RECORD === "1"

const ONE_VOICE = '"Hello there, traveller."'
const TWO_VOICES = 'The door creaked open. "Hello there," she said. Rain fell on the mill.'
const LONG =
	'"I have walked the river road for nine days. The mill stands where you said it would stand. Nobody has lived in it for years, and the wheel is still."'

describe("the spoken-files reference", () => {
	it("one voice, short line", async () => {
		const c = await caseOf(ONE_VOICE)
		recorded.oneVoice = { steps: [await c.step("press", () => c.press())] }
		expect(recorded.oneVoice.steps[0].requests.length, "the line was spoken").toBeGreaterThan(0)
	})

	it("two voices", async () => {
		const c = await caseOf(TWO_VOICES)
		recorded.twoVoices = { steps: [await c.step("press", () => c.press())] }
		expect(recorded.twoVoices.steps[0].requests.length, "the line was spoken").toBeGreaterThan(0)
	})

	it("over the service limit", async () => {
		const c = await caseOf(LONG)
		recorded.overLimit = { steps: [await c.step("press", () => c.press())] }
		expect(recorded.overLimit.steps[0].requests.length, "the line was split").toBeGreaterThan(1)
	})

	it("re-speak", async () => {
		const c = await caseOf(ONE_VOICE)
		const first = await c.step("first press", () => c.press())
		const second = await c.step("second press", () => c.press())
		recorded.reSpeak = { steps: [first, second] }
	})

	it("regenerate", async () => {
		const c = await caseOf(ONE_VOICE)
		const spoken = await c.step("first alternative spoken", () => c.press())
		const recordedAlt = await c.step("new alternative recorded", () => c.builtIn("swipe", { text: '"Goodbye now, traveller."' }))
		const spokenAlt = await c.step("new alternative spoken", () => c.press())
		const selected = await c.step("first alternative selected again", () => c.builtIn("swipe", { index: 0 }))
		recorded.regenerate = { steps: [spoken, recordedAlt, spokenAlt, selected] }
	})

	it("delete", async () => {
		const c = await caseOf(ONE_VOICE)
		const spoken = await c.step("spoken", () => c.press())
		const deleted = await c.step("deleted", () => c.builtIn("delete", {}))
		const remaining = await db.select({ id: schema.sessionMessages.id }).from(schema.sessionMessages).where(eq(schema.sessionMessages.id, c.messageId))
		const partRows = await db.select({ id: schema.messageParts.id }).from(schema.messageParts).where(eq(schema.messageParts.messageId, c.messageId))
		recorded.delete = { steps: [spoken, deleted], messageRows: remaining.length, partRows: partRows.length }
	})

	it("stored legacy line", async () => {
		const sessionId = await newSession()
		const { createMedia } = await import("$lib/server/media")
		const { file } = await createMedia(db as any, {
			userId: ownerId,
			sessionId,
			bytes: wav(9000),
			allowMedia: true,
			filename: "spoken-reply.wav",
			meta: { spoken: true }
		})
		const spokenMeta = {
			spokenAs: { voice: "voice-speaker", model: "fake-voice", applied: ["voice"], ignored: [] },
			cueMap: { source: "concatenated", spans: [{ startMs: 0, endMs: 100 }] },
			inflection: null,
			template: "core:template/spoken-line-whole@1",
			at: "2026-10-28T12:00:00.000Z"
		}
		const id = await newLine(sessionId, ONE_VOICE, { spoken: spokenMeta })
		const { appendParts } = await import("$lib/server/messages/store")
		await appendParts(db as any, id, [{ type: "core:audio", data: { assetId: file.id } }])
		const c = new Case(sessionId, id)
		const before = await c.step("stored", async () => null)
		const pressed = await c.step("press", () => c.press())
		recorded.legacyLine = { steps: [before, pressed] }
	})
})

describe("the spoken-files reference: the fixture", () => {
	it("matches the fixture", async () => {
		const roundTrip = JSON.parse(JSON.stringify(recorded))
		if (recording) {
			await fs.mkdir(path.dirname(FIXTURE), { recursive: true })
			const ordered = Object.fromEntries(Object.keys(roundTrip).sort().map((k) => [k, roundTrip[k]]))
			await fs.writeFile(FIXTURE, JSON.stringify(ordered, null, 2) + "\n")
			return
		}
		const fixture = JSON.parse(await fs.readFile(FIXTURE, "utf8"))
		// Every key is compared, so one run names every place the behaviour moved.
		for (const key of Object.keys(fixture)) expect.soft(roundTrip[key], key).toEqual(fixture[key])
		expect(Object.keys(roundTrip).sort()).toEqual(Object.keys(fixture).sort())
	})
})
