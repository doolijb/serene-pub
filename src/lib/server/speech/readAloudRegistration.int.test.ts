/**
 * 🚧 Automatic read aloud runs only where the genre's registration is (cpl-F, F1): a settled reply starts the speak
 * run only for a session whose effective registrations hold `read-aloud-on-settle` and the Read aloud verb. A genre
 * without it, or a preset or session that dropped it, reads nothing aloud by itself: no run, no *Speaking…* mark;
 * the message verb still speaks. The settings card says so in a sentence.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const h = vi.hoisted(() => ({
	/** Replaces `fireAction` for a test; null runs the real one. */
	fire: null as null | ((db: any, req: any) => Promise<any>),
	speakCalls: 0
}))

vi.mock("$lib/server/pipelines/runtime/fireAction", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/pipelines/runtime/fireAction")>()
	return { ...real, fireAction: (db: any, req: any) => (h.fire ? h.fire(db, req) : real.fireAction(db, req)) }
})

vi.mock("$lib/server/pipelines/runtime/dispatchSpeech", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/pipelines/runtime/dispatchSpeech")>()
	return {
		...real,
		dispatchSpeech: async (db: Db, call: any) => {
			h.speakCalls++
			const { storeGeneratedMedia } = await import("$lib/server/media/generatedMedia")
			const data = Buffer.alloc(80)
			const hd = Buffer.alloc(44)
			hd.write("RIFF", 0)
			hd.writeUInt32LE(36 + data.length, 4)
			hd.write("WAVEfmt ", 8)
			hd.writeUInt32LE(16, 16)
			hd.writeUInt16LE(1, 20)
			hd.writeUInt16LE(1, 22)
			hd.writeUInt32LE(8000, 24)
			hd.writeUInt32LE(16000, 28)
			hd.writeUInt16LE(2, 32)
			hd.writeUInt16LE(16, 34)
			hd.write("data", 36)
			hd.writeUInt32LE(data.length, 40)
			const [ref] = await storeGeneratedMedia(
				db,
				[{ kind: "audio", mime: "audio/wav", base64: Buffer.concat([hd, data]).toString("base64"), meta: { spoken: true } } as any],
				{ userId: call.userId ?? 0, sessionId: call.sessionId ?? null }
			)
			const cueMap = { source: "concatenated", spans: [{ startMs: 0, endMs: 10 }] }
			const spokenAs = { voice: "v", model: "m", applied: [], ignored: [] }
			return {
				audio: ref,
				cueMap,
				spokenAs,
				meta: { spokenAs, cueMap, inflection: null, template: null, at: "2026-11-24T00:00:00.000Z" },
				applied: [],
				ignored: [],
				notes: [],
				plan: null,
				isAborted: false
			}
		}
	}
})

// Every capability is served, so the Read aloud verb is offered without a voice model set up.
vi.mock("$lib/server/connections/capabilityTarget", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/connections/capabilityTarget")>()
	return {
		...real,
		resolveCapabilityTarget: async (db: Db, req: Parameters<typeof real.resolveCapabilityTarget>[1]) => {
			const target = await real.resolveCapabilityTarget(db, req)
			if (target.ok) return target
			return {
				ok: true,
				capability: req.capability,
				connection: { id: 1, type: "koboldcpp", promptFormat: "vicuna" },
				sampling: { id: 1 },
				connectionVia: "pipelineConfig",
				samplingVia: "pipelineConfig"
			}
		}
	}
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))

let db: TestDb
let dataDir: string
let userId: number
let adminId: number
let characterId: number

// The app's own handle IS the test database: `fireAction`'s access check reads the default `db`.
vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	db = await createTestDb()
	return { db, dbReady: Promise.resolve() }
})

const STORY = "core:genre/story"
const GUIDE = "core:genre/guide"
const LAIR = "core:genre/lair"
const CHAT = "core:genre/chat"
const DUNGEON_CRAWLER = "core:genre/dungeon-crawler"
const NO_SETTLE = "test:genre/read-aloud-without-registration"

const READ_ALOUD = "core:spec/speak-message#read-aloud"
const ON_SETTLE_KEY = "read-aloud-on-settle"

/** A genre of the test's own: it declares the Read aloud field and registers nothing. */
async function publishNoSettleGenre() {
	const { genre, spec, compile, sessionEvents } = await import("@serene-pub/sdk")
	const C = await import("@serene-pub/contracts")
	const { SPEECH_READ_ALOUD_FIELD, SPEECH_FIELD_KEYS } = await import("@serene-pub/core-catalog")
	const decl = genre(NO_SETTLE, {
		name: { en: "Read aloud without registration" },
		family: "fixture",
		shape: {
			characters: { min: 0 },
			personas: { min: 0 },
			lorebook: "optional",
			composer: "text",
			voice: "narrator",
			greeting: { enabled: false },
			fields: { [SPEECH_FIELD_KEYS.readAloud]: SPEECH_READ_ALOUD_FIELD }
		} as any,
		events: { [sessionEvents.messageRespond]: { required: true } }
	})
	const doc = compile(
		spec("test:spec/read-aloud-without-registration-create", {
			version: "1.0.0",
			taxonomy: { role: "create" },
			genre: {
				name: decl.name,
				family: decl.family,
				shape: decl.shape,
				events: decl.events as Record<string, { required?: boolean; open?: boolean }>
			}
		})
			.inlet("input", C.sessionCreated.v1(), { genre: decl, event: sessionEvents.sessionCreated })
			.query("collect", ($) => C.sessionGreetings.v1({ scope: $.input.sessionScope }))
			.outlet("seed", ($) => C.seedGreetings.v1({ greetings: $.collect.greetings, channel: "main" }))
			.build()
	)
	const { saveDocument } = await import("$lib/server/pipelines/boot/store")
	await saveDocument(db as any, doc, { publish: true })
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-f-w5-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	await publishNoSettleGenre()
	const [user] = await db.insert(schema.users).values({ username: "f-w5-owner", isAdmin: false }).returning()
	userId = user!.id
	const [admin] = await db.insert(schema.users).values({ username: "f-w5-admin", isAdmin: true }).returning()
	adminId = admin!.id
	const [c] = await db.insert(schema.characters).values({ userId, name: "Alice", description: "A knight." }).returning()
	characterId = c!.id
	await db.insert(schema.systemSettings).values({ id: 1 }).onConflictDoNothing()
	// A voice model is set, so the Read aloud verb is offered to a person pressing it.
	const [conn] = await db.insert(schema.connections).values({ name: "Voice", type: "openai", baseUrl: "http://voice/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, conn!.id, "f-w5-voice"))!.id
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->audio", { connectionId: conn!.id, connectionModelId: modelId, samplingConfigId: null } as any)
}, 180_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

beforeEach(() => {
	h.fire = null
	h.speakCalls = 0
})

async function makeSession(
	genreId: string,
	mode: "make" | "play",
	over: { owner?: number; presetId?: number } = {}
): Promise<number> {
	const owner = over.owner ?? userId
	const [s] = await db
		.insert(schema.sessions)
		.values({
			userId: owner,
			isGroup: false,
			genreId,
			genreFields: { speechReadAloud: mode },
			...(over.presetId != null ? { presetId: over.presetId } : {})
		} as any)
		.returning()
	await db.insert(schema.sessionCharacters).values({ sessionId: s!.id, characterId, isActive: true })
	return s!.id
}

async function addLine(sessionId: number): Promise<number> {
	const [m] = await db
		.insert(schema.sessionMessages)
		.values({ sessionId, role: "assistant", content: "A line to say.", characterId } as any)
		.returning()
	return m!.id
}

const payloadOf = (sessionId: number, messageId: number) => ({
	event: "core:event/message-settled@1",
	sessionId,
	at: Date.now(),
	messageId,
	channel: "main",
	step: "write",
	revision: 0,
	speakerRef: `character:${characterId}`,
	kind: "reply" as const
})

const metaOf = async (id: number) =>
	((await db.select().from(schema.sessionMessages).where(eq(schema.sessionMessages.id, id)))[0]!.metadata ?? {}) as any

/** Every metadata state a line passes through while `work` runs: a `spoken.pending` written even once is caught. */
async function pendingEverWritten(messageId: number, work: () => Promise<void>): Promise<boolean> {
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client
	const original = client.query
	const bound = original.bind(client)
	let sawWrite = false
	client.query = (...args: unknown[]) => {
		const q = args[0]
		const text = typeof q === "string" ? q : String((q as { text?: unknown } | null)?.text ?? q)
		if (/update\s+"session_messages"/i.test(text) && JSON.stringify(args).includes("pending")) sawWrite = true
		return bound(...args)
	}
	try {
		await work()
	} finally {
		client.query = original
	}
	return sawWrite || (await metaOf(messageId)).spoken?.pending !== undefined
}

/** The statements `work` sent to the database. */
async function statementsOf(work: () => Promise<void>): Promise<string[]> {
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client
	const original = client.query
	const bound = original.bind(client)
	const seen: string[] = []
	client.query = (...args: unknown[]) => {
		const q = args[0]
		seen.push(typeof q === "string" ? q : String((q as { text?: unknown } | null)?.text ?? q))
		return bound(...args)
	}
	try {
		await work()
	} finally {
		client.query = original
	}
	return seen
}

/** Settle one reply of the session, recording each `fireAction` request; the run is a stub. */
async function settleOne(sessionId: number, messageId: number): Promise<any[]> {
	const fired: any[] = []
	h.fire = async (_db, req) => (fired.push(req), { kind: "ran", runId: req.runId })
	const { onMessageSettled, settleSpeechRuns } = await import("$lib/server/speech/onMessageSettled")
	await onMessageSettled(db, { payload: payloadOf(sessionId, messageId) as any, userId })
	await settleSpeechRuns(sessionId)
	return fired
}

/** A copy of the Story (Living) preset: its own rows, so a change reaches only sessions made on it. */
let presetSeq = 0
async function ownStoryPreset(): Promise<number> {
	const [src] = await db.select().from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, "core-story-living"))
	const { id: _id, seedKey: _s, ...rest } = src as any
	const [copy] = await db
		.insert(schema.sessionPresets)
		.values({ ...rest, name: `F-w5 preset ${++presetSeq}`, isImmutable: false, isDefault: false } as any)
		.returning()
	return copy!.id
}

/** The effective registration on the on-settle action of a session: its key and identity. */
async function onSettleOf(sessionId: number): Promise<{ key: string; identity: string }> {
	const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const { parseActionIdentity } = await import("@serene-pub/sdk")
	const r = (await effectiveRegistrations(db as unknown as Db, sessionId))!
	const hit = r.effective.find(
		(x) => x.trigger.family === "action" && parseActionIdentity((x.trigger as any).action)?.key === ON_SETTLE_KEY
	)!
	return { key: hit.key, identity: (hit.trigger as any).action }
}

/** The line is read aloud on a manual press: the real `fireAction` of the verb reaches the speak step. */
async function pressReadAloud(sessionId: number, messageId: number) {
	const { fireAction } = await import("$lib/server/pipelines/runtime/fireAction")
	h.fire = null
	const before = h.speakCalls
	const outcome = await fireAction(db, {
		sessionId,
		action: READ_ALOUD,
		messageId,
		actor: { userId },
		runId: `manual-${sessionId}-${messageId}`
	} as any)
	return { outcome, spoke: h.speakCalls > before }
}

const tagOf = (g: string) => g.split("/")[1]

describe("a genre that registers it reads a settled reply aloud", () => {
	for (const genre of [STORY, GUIDE, LAIR])
		for (const mode of ["make", "play"] as const)
			it(`${tagOf(genre)} at '${mode}': the settled reply starts the speak run`, async () => {
				const sid = await makeSession(genre, mode)
				const id = await addLine(sid)
				const fired = await settleOne(sid, id)
				expect(fired).toHaveLength(1)
				expect(fired[0]).toMatchObject({ sessionId: sid, action: READ_ALOUD, messageId: id, automatic: true, kind: "maintenance" })
			})
})

describe("a genre that does not register it reads nothing aloud by itself", () => {
	for (const genre of [CHAT, DUNGEON_CRAWLER])
		it(`${tagOf(genre)} at 'make' (stored raw): no run, no pending mark, no registrations read`, async () => {
			const sid = await makeSession(genre, "make")
			const id = await addLine(sid)
			let fired: any[] = []
			let wrote = false
			const sql = await statementsOf(async () => {
				wrote = await pendingEverWritten(id, async () => {
					fired = await settleOne(sid, id)
				})
			})
			expect(fired).toHaveLength(0)
			expect(wrote).toBe(false)
			expect((await metaOf(id)).spoken).toBeUndefined()
			// The settle path never resolves the session's registrations (that read selects `primary_ruleset`); the
			// only registrations statement is the genre lookup of the settings read that every settle pays.
			expect(sql.filter((s) => /primary_ruleset/i.test(s))).toEqual([])
			expect(sql.filter((s) => /"registrations"/i.test(s) && !/"scope_ref", "spec_slug"/.test(s))).toEqual([])
		})

	it("a made-up genre that declares Read aloud but registers no on-settle: no run and no mark ever written", async () => {
		const sid = await makeSession(NO_SETTLE, "make")
		const id = await addLine(sid)
		let fired: any[] = []
		const wrote = await pendingEverWritten(id, async () => {
			fired = await settleOne(sid, id)
		})
		expect(fired).toHaveLength(0)
		expect(wrote).toBe(false)
		expect((await metaOf(id)).spoken).toBeUndefined()
	})
})

describe("a preset or a session that leaves it out", () => {
	it("a preset that drops the on-settle registration: no run, no mark; the manual press still speaks", async () => {
		const presetId = await ownStoryPreset()
		const sid = await makeSession(STORY, "play", { presetId })
		const before = await onSettleOf(sid)
		const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
		const { rowOfDrop } = await import("$lib/server/pipelines/registrations/rows")
		const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		await upsertRow(db as unknown as Db, rowOfDrop(before.key, { kind: "preset", presetId }, "admin"))
		invalidateRegistrations()
		const id = await addLine(sid)
		let fired: any[] = []
		const wrote = await pendingEverWritten(id, async () => {
			fired = await settleOne(sid, id)
		})
		expect(fired).toHaveLength(0)
		expect(wrote).toBe(false)
		const pressed = await pressReadAloud(sid, id)
		expect(pressed.outcome.kind, JSON.stringify(pressed.outcome)).not.toBe("refused")
		expect(pressed.spoke).toBe(true)
	})

	it("a session whose own rows drop it: no run, no mark; the manual press still speaks", async () => {
		const sid = await makeSession(STORY, "play")
		const { key, identity } = await onSettleOf(sid)
		const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
		const { rowOfDrop } = await import("$lib/server/pipelines/registrations/rows")
		const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		await upsertRow(db as unknown as Db, {
			...rowOfDrop(key, { kind: "session", sessionId: sid }, "owner"),
			triggerRef: identity
		})
		invalidateRegistrations()
		const id = await addLine(sid)
		let fired: any[] = []
		const wrote = await pendingEverWritten(id, async () => {
			fired = await settleOne(sid, id)
		})
		expect(fired).toHaveLength(0)
		expect(wrote).toBe(false)
		const pressed = await pressReadAloud(sid, id)
		expect(pressed.outcome.kind, JSON.stringify(pressed.outcome)).not.toBe("refused")
		expect(pressed.spoke).toBe(true)
	})
})

describe("the settings card says so", () => {
	it("a preset's drop: the short sentence for the owner, the full one for an administrator; a plain Story session carries none", async () => {
		const { settingsForm } = await import("$lib/server/sessions/settingsForm")
		const { READ_ALOUD_ABSENT } = await import("$lib/server/pipelines/registrations/readAloudRegistration")
		const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
		const { rowOfDrop } = await import("$lib/server/pipelines/registrations/rows")
		const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")

		const plain = await makeSession(STORY, "make")
		expect((await settingsForm(db, plain, { userId, isAdmin: false })).readAloudAbsent).toBeUndefined()

		const presetId = await ownStoryPreset()
		const ownerSession = await makeSession(STORY, "make", { presetId })
		const adminSession = await makeSession(STORY, "make", { presetId, owner: adminId })
		const { key } = await onSettleOf(ownerSession)
		await upsertRow(db as unknown as Db, rowOfDrop(key, { kind: "preset", presetId }, "admin"))
		invalidateRegistrations()

		expect((await settingsForm(db, ownerSession, { userId, isAdmin: false })).readAloudAbsent).toBe(READ_ALOUD_ABSENT.short)
		expect((await settingsForm(db, adminSession, { userId: adminId, isAdmin: true })).readAloudAbsent).toBe(READ_ALOUD_ABSENT.full)
	})

	it("a genre that registers none draws the short sentence", async () => {
		const { settingsForm } = await import("$lib/server/sessions/settingsForm")
		const { READ_ALOUD_ABSENT } = await import("$lib/server/pipelines/registrations/readAloudRegistration")
		const sid = await makeSession(NO_SETTLE, "make", { owner: adminId })
		const form = await settingsForm(db, sid, { userId: adminId, isAdmin: true })
		expect(form.readAloudAbsent).toBe(READ_ALOUD_ABSENT.short)
	})
})

describe("boot twice", () => {
	it("the registrations rows are identical after a second projection; Story, Guide and The Lair hold the on-settle row", async () => {
		const { projectRegistrations } = await import("$lib/server/pipelines/registrations/project")
		const rows = async () =>
			(await db.select().from(schema.registrations)).sort((a, b) => a.id - b.id)
		const first = await rows()
		await projectRegistrations(db as unknown as Db)
		expect(await rows()).toEqual(first)
		const held = (genreId: string) =>
			first.some(
				(r) =>
					r.scopeKind === "genre" &&
					r.scopeRef === genreId &&
					typeof r.triggerRef === "string" &&
					r.triggerRef.endsWith(`#${ON_SETTLE_KEY}`)
			)
		for (const g of [STORY, GUIDE, LAIR]) expect(held(g), g).toBe(true)
		for (const g of [CHAT, DUNGEON_CRAWLER]) expect(held(g), g).toBe(false)
	})
})
