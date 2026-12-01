/**
 * No stored session plays a different turn order than it did before turn order
 * options. Each old shape, written the way 0.6 stored it, lands a person's line
 * through the real runner and the stored order is what that shape always gave:
 *
 *  - a session-scope rebind of `decide.rules.strategy` on Story's old spec:
 *    By user, Random, Narrator, Scripted (no script: round robin), Manual and
 *    `turn-none` (the default option runs, Auto-advance reads off: nothing
 *    fires until Continue);
 *  - the genre field `turnMode = 'model'` (the turn-advise oracle);
 *  - a stored `turn_order_option` wins over an old rebind;
 *  - a session whose own rows (or an administrator's genre-scope row) dropped
 *    the old per-event registration of a cause runs nothing on that cause;
 *  - a Lair session's option answers four causes, not `cast-changed`;
 *  - values written at the old per-event keys are the option's values.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, eq } from "drizzle-orm"
import { lairGenre, storyGenre, TURN_ORDER_BY_GENRE } from "@serene-pub/core-catalog"
import { coreEvents, eventIdOf, readTurnOrder, registrationKeyOf, sessionEvents } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	return { db: await createTestDb() }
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

/** The entries the auto-advance listener fired, through the stubbed fire road: a reply run starting is one entry here. */
const fires: unknown[] = []
vi.mock("$lib/server/sessions/fireTurn", async (importOriginal) => {
	const actual = await importOriginal<typeof import("$lib/server/sessions/fireTurn")>()
	return {
		...actual,
		fireTurnEntry: vi.fn(async (dbin: any, opts: { sessionId: number; entry: unknown }) => {
			if (await actual.entryIsPersons(dbin, opts.sessionId, opts.entry as any)) return { fired: false, reason: "person" }
			fires.push(opts.entry)
			return { fired: true, runId: `run-auto-${fires.length}` }
		})
	}
})

/** What the next model call answers — the advise oracle reads it as its JSON. */
let answer = ""
class FakeAdapter {
	constructor(_p: any) {}
	abort() {}
	async preflight() {}
	withStops() {
		return this
	}
	withCompiledPrompt() {
		return this
	}
	withStreaming() {
		return this
	}
	async generateText() {
		return {
			compiledPrompt: { prompt: "p", messages: undefined, meta: {} as any },
			isAborted: false,
			completionResult: answer
		}
	}
}
vi.mock("$lib/server/utils/getConnectionAdapter", () => ({
	getConnectionAdapter: async () => ({ Adapter: FakeAdapter })
}))

const ASK = eventIdOf(coreEvents.turnOrderAsked)
const OLD_SPEC = "core:spec/story-turn-order"
const STORY_OPTIONS = TURN_ORDER_BY_GENRE.find((t) => t.genre.id === storyGenre.id)!.options
const optionKeyOf = (spec: string) => registrationKeyOf({ family: "event", event: ASK }, spec)
const oldKeyOf = (event: string, spec: string = OLD_SPEC) => registrationKeyOf({ family: "event", event: eventIdOf(event as never) }, spec)

let userId: number
let otherUserId: number
let alice: number
let bram: number
let persona: number

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-turn-controls-old-shapes-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	userId = (await createTestUser(db, "old-shapes-a")).id
	otherUserId = (await createTestUser(db, "old-shapes-b")).id
	const card = async (owner: number, name: string) =>
		(await db.insert(schema.characters).values({ userId: owner, name, description: `${name}.` } as any).returning())[0]!.id
	alice = await card(userId, "Alice")
	bram = await card(otherUserId, "Bram")
	persona = (
		await db.insert(schema.characters).values({ userId, name: "You", description: "You.", isPersona: true } as any).returning()
	)[0]!.id
	const [conn] = await db.insert(schema.connections).values({ name: "Text", type: "koboldcpp", baseUrl: "http://text" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const model = (await ensureConnectionModel(db, conn.id, "default-7b"))!
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Default",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 200, temperature: 0.5 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", {
		connectionId: conn.id,
		connectionModelId: model.id,
		samplingConfigId: sampling.id
	})
})

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

beforeEach(() => {
	fires.length = 0
})

const quietIo = () => ({
	sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => undefined, values: () => [].values() } },
	to: () => ({ emit: () => {} })
})
const socketOf = () => ({ user: { id: userId, isAdmin: true }, io: quietIo() }) as any

/**
 * A session with Alice (the person's own card) and Bram (another person's)
 * seated and the person's persona seated, created the way a person creates one
 * (a Story preset through the create road, so the seats are real cast members);
 * `lines` are said before as that persona. Any other genre is a bare row of that
 * genre: its turn order reads no seats.
 */
async function makeSession(
	opts: { genreId?: string; genreFields?: Record<string, unknown>; presetId?: number | null; lines?: string[] } = {}
) {
	let sessionId: number
	if (opts.genreId && opts.genreId !== storyGenre.id) {
		const [row] = await db
			.insert(schema.sessions)
			.values({ userId, isGroup: true, name: "old shape", genreId: opts.genreId, genreFields: opts.genreFields ?? {} } as any)
			.returning()
		sessionId = row!.id
	} else {
		const [preset] = await db
			.select({ id: schema.sessionPresets.id })
			.from(schema.sessionPresets)
			.where(eq(schema.sessionPresets.seedKey, "core-story-minimal"))
		const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
		// The create road seats only cards the creator owns; Bram is the other person's once the seat exists.
		await db.update(schema.characters).set({ userId }).where(eq(schema.characters.id, bram))
		const res: any = await sessionsCreateHandler.handler(
			socketOf(),
			{
				session: { name: "old shape", presetId: preset!.id },
				characterIds: [alice, bram],
				personaIds: [persona],
				characterPositions: {},
				tags: []
			} as any,
			() => {}
		)
		expect(res?.error, res?.error).toBeUndefined()
		sessionId = res.session.id
		const { settleSessionEvents } = await import("$lib/server/pipelines/runtime/sessionEvents")
		await settleSessionEvents(sessionId)
		await db.update(schema.characters).set({ userId: otherUserId }).where(eq(schema.characters.id, bram))
		// The create road asked for an order already; a stored session's choice was made before any order existed.
		await db
			.update(schema.sessions)
			.set({
				turnOrder: null,
				genreFields: opts.genreFields ?? {},
				...(opts.presetId != null ? { presetId: opts.presetId } : {})
			} as any)
			.where(eq(schema.sessions.id, sessionId))
		fires.length = 0
	}
	const { insertLegacy } = await import("$lib/server/messages/store")
	for (const content of opts.lines ?? [])
		await insertLegacy(db as any, {
			sessionId,
			userId,
			personaId: persona,
			role: "user",
			content,
			metadata: {}
		} as any)
	return sessionId
}

/** Story's old spec slug's row id — a rebind's address. */
const specIdOf = async (slug: string) =>
	(await db.select({ id: schema.pipelineSpecs.id }).from(schema.pipelineSpecs).where(eq(schema.pipelineSpecs.slug, slug)))[0]!.id

/** The old stored shape: a session-scope rebind of the strategy node. */
async function oldRebind(sessionId: number, definitionId: string, nodeKey = "decide.rules.strategy") {
	await db.insert(schema.pipelineNodeRebinds).values({
		specId: await specIdOf(OLD_SPEC),
		scopeKind: "session",
		scopeId: sessionId,
		nodeKey,
		definitionId
	})
}

/**
 * A person's line landed, and what the session's stored turn order then is. A
 * line is a real send as the person's persona (the road that stamps the seat on
 * the row); any other event is emitted with a person's cause.
 */
async function landLine(
	sessionId: number,
	event: string = sessionEvents.messageCompleted,
	content = "Who knows the way?"
) {
	const { emitSessionEvent, settleSessionEvents } = await import("$lib/server/pipelines/runtime/sessionEvents")
	if (event === sessionEvents.messageCompleted) {
		const { sessionMessagesSendPersonaMessageHandler } = await import("$lib/server/sockets/sessions")
		await sessionMessagesSendPersonaMessageHandler.handler(
			{ user: { id: userId, isAdmin: true }, io: {} } as any,
			{ sessionId, personaId: persona, content, channel: "main" } as any,
			() => {}
		)
	} else
		await emitSessionEvent(db as any, {
			sessionId,
			userId,
			event,
			payload: { sessionId, cause: { kind: "user", userId } } as any,
			wait: true
		})
	await settleSessionEvents(sessionId)
	const [row] = await db
		.select({ turnOrder: schema.sessions.turnOrder })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
	const names = await seatNames(sessionId)
	const named = (ref: string | null) => (ref == null ? null : (names.get(ref) ?? ref))
	const stored = readTurnOrder(row!)
	return {
		...stored,
		order: stored.order.map((e) => ({ ...e, ref: named(e.ref) })),
		candidates: stored.candidates.map((c) => ({ ...c, ref: named(c.ref) as string }))
	}
}

/** The session's seats by the ref the turn order names them with: "alice", "bram", "you". */
async function seatNames(sessionId: number) {
	const names = new Map<string, string>()
	const characters = await db
		.select({ member: schema.sessionCharacters.castMemberId, characterId: schema.sessionCharacters.characterId })
		.from(schema.sessionCharacters)
		.where(eq(schema.sessionCharacters.sessionId, sessionId))
	for (const c of characters)
		if (c.member != null)
			names.set(`seated-member:${c.member}`, c.characterId === alice ? "alice" : c.characterId === bram ? "bram" : String(c.characterId))
	const personas = await db
		.select({ member: schema.sessionPersonas.castMemberId })
		.from(schema.sessionPersonas)
		.where(eq(schema.sessionPersonas.sessionId, sessionId))
	for (const p of personas) if (p.member != null) names.set(`seated-member:${p.member}`, "you")
	return names
}

/** The ref a seat is named with in the session's turn order — what a model answers with. */
async function seatRef(sessionId: number, name: "alice" | "bram") {
	for (const [ref, n] of await seatNames(sessionId)) if (n === name) return ref
	throw new Error(`no seat ${name}`)
}

const refs = (o: { order: Array<{ ref: string | null }> }) => o.order.map((e) => e.ref)
const NEXT = { autoAdvance: "next" }

describe("an old stored shape plays the turn order it always did", () => {
	it("round robin (no rebind): everyone who has not spoken since the person did, in seat order", async () => {
		const out = await landLine(await makeSession({ genreFields: NEXT }))
		expect(out.strategy).toBe("core:task/turn-round-robin@1")
		expect(refs(out)).toEqual(["alice", "bram"])
		expect(out.event).toBe(ASK)
	})

	it("By user: only the sender's own characters, the persona's own turn consumed", async () => {
		const id = await makeSession({ genreFields: NEXT })
		await oldRebind(id, "core:task/turn-user-split@1")
		const out = await landLine(id)
		expect(out.strategy).toBe("core:task/turn-user-split@1")
		expect(refs(out)).toEqual(["alice"])
	})

	it("Random: exactly one of those who have not spoken", async () => {
		const id = await makeSession({ genreFields: NEXT })
		await oldRebind(id, "core:task/turn-random@1")
		const out = await landLine(id)
		expect(out.strategy).toBe("core:task/turn-random@1")
		expect(out.order).toHaveLength(1)
		expect(["alice", "bram"]).toContain(out.order[0]!.ref)
	})

	it("Narrator: one entry in nobody's name", async () => {
		const id = await makeSession({ genreFields: NEXT })
		await oldRebind(id, "core:task/turn-narrator@1")
		const out = await landLine(id)
		expect(out.strategy).toBe("core:task/turn-narrator@1")
		expect(out.order).toEqual([{ ref: null, via: "voice" }])
	})

	it("Scripted with no script: round robin's order", async () => {
		const id = await makeSession({ genreFields: NEXT })
		await oldRebind(id, "core:task/turn-scripted@1")
		const out = await landLine(id)
		expect(out.strategy).toBe("core:task/turn-round-robin@1")
		expect(refs(out)).toEqual(["alice", "bram"])
	})

	it("the model (turnMode 'model'): the advise oracle's order stands, via model", async () => {
		const id = await makeSession({ genreFields: { turnMode: "model" } })
		answer = JSON.stringify({ order: [await seatRef(id, "bram"), await seatRef(id, "alice")] })
		const out = await landLine(id)
		expect(out.strategy).toBe("core:oracle/turn-advise@1")
		expect(out.order).toEqual([
			{ ref: "bram", via: "model" },
			{ ref: "alice", via: "model" }
		])
	})

	it("the model wins over a rebind, as it always did", async () => {
		const id = await makeSession({ genreFields: { turnMode: "model" } })
		answer = JSON.stringify({ order: [await seatRef(id, "bram")] })
		await oldRebind(id, "core:task/turn-narrator@1")
		expect((await landLine(id)).strategy).toBe("core:oracle/turn-advise@1")
	})

	it("round robin and Manual differ only in whether anything fires: the control fires the head", async () => {
		const out = await landLine(await makeSession({ genreFields: NEXT }))
		expect(out.order.length).toBeGreaterThan(0)
		await vi.waitFor(() => expect(fires.length).toBeGreaterThan(0))
	})

	for (const definition of ["core:task/turn-manual@1", "core:task/turn-none@1"])
		it(`${definition.split("/")[1]}: the default option runs as for round robin, and nothing fires by itself until Continue`, async () => {
			const plainId = await makeSession({ genreFields: NEXT })
			const plain = await landLine(plainId)
			await vi.waitFor(() => expect(fires.length).toBeGreaterThan(0))
			fires.length = 0

			const id = await makeSession({ genreFields: NEXT })
			await oldRebind(id, definition)
			const out = await landLine(id)
			// The default option runs: the order is not empty (the Turn line shows who is next).
			expect(out.order.length).toBeGreaterThan(0)
			expect(out.strategy).toBe("core:task/turn-round-robin@1")
			// Its voices, candidates and composer gate are a round-robin session's.
			expect(refs(out)).toEqual(refs(plain))
			expect(out.order.map((e) => e.via)).toEqual(plain.order.map((e) => e.via))
			// (A card-less seat's ref carries its own row id: compared without it.)
			const kindOf = (ref: string) => ref.replace(/\d+$/, "")
			expect(out.candidates.map((c) => kindOf(c.ref))).toEqual(plain.candidates.map((c) => kindOf(c.ref)))
			const composerOf = async (sessionId: number) =>
				(await db.select({ c: schema.sessions.composerStates }).from(schema.sessions).where(eq(schema.sessions.id, sessionId)))[0]!.c
			expect(await composerOf(id)).toEqual(await composerOf(plainId))
			const optionRuns = async (sessionId: number) =>
				(await db.select({ slug: schema.pipelineRuns.specSlug }).from(schema.pipelineRuns).where(eq(schema.pipelineRuns.sessionId, sessionId)))
					.map((r) => String(r.slug))
					.filter((s) => s.startsWith("core:spec/story-turn-order"))
					.sort()
			expect(await optionRuns(id)).toEqual(await optionRuns(plainId))

			// Nothing fires by itself: Auto-advance reads off on a person's cause.
			const { settleSessionEvents } = await import("$lib/server/pipelines/runtime/sessionEvents")
			await settleSessionEvents(id)
			expect(fires).toEqual([])
			const { onTurnOrderChanged } = await import("$lib/server/sessions/autoAdvance")
			expect(
				await onTurnOrderChanged(db as any, {
					sessionId: id,
					userId,
					cause: { kind: "user", userId },
					turnOrder: readTurnOrder(
						(await db.select({ turnOrder: schema.sessions.turnOrder }).from(schema.sessions).where(eq(schema.sessions.id, id)))[0]!
					)
				})
			).toMatchObject({ fired: false, reason: "off" })
			expect(fires).toEqual([])

			// Continue fires the next seat.
			const { fireTurnEntry } = await import("$lib/server/sessions/fireTurn")
			const head = readTurnOrder(
				(await db.select({ turnOrder: schema.sessions.turnOrder }).from(schema.sessions).where(eq(schema.sessions.id, id)))[0]!
			).order[0]!
			expect(
				await fireTurnEntry(db as any, { sessionId: id, userId, entry: head, cause: { kind: "user", userId } } as any)
			).toMatchObject({ fired: true })
			expect(fires).toEqual([head])
		})

	it("an old rebind at the retired pipelines' node key `strategy` reads the same", async () => {
		const id = await makeSession({ genreFields: NEXT })
		await oldRebind(id, "core:task/turn-narrator@1", "strategy")
		expect((await landLine(id)).strategy).toBe("core:task/turn-narrator@1")
	})

	it("a stored turn_order_option wins over an old rebind", async () => {
		const id = await makeSession({ genreFields: NEXT })
		await oldRebind(id, "core:task/turn-narrator@1")
		await db
			.update(schema.sessions)
			.set({ turnOrderOption: optionKeyOf("core:spec/story-turn-order-random") })
			.where(eq(schema.sessions.id, id))
		const out = await landLine(id)
		expect(out.strategy).toBe("core:task/turn-random@1")
		expect(out.order).toHaveLength(1)
	})

	it("a session whose own rows dropped message-completed→story-turn-order runs nothing on that cause", async () => {
		const id = await makeSession({ genreFields: NEXT })
		const { rowOfDrop } = await import("$lib/server/pipelines/registrations/rows")
		await db
			.insert(schema.registrations)
			.values(rowOfDrop(oldKeyOf(sessionEvents.messageCompleted), { kind: "session", sessionId: id }, "test") as any)
		const out = await landLine(id)
		expect(out.order).toEqual([])
		expect(out.strategy).toBeNull()
		expect(fires).toEqual([])
		// …and the other causes still ask: only the dropped one is silent.
		expect((await landLine(id, sessionEvents.messageEdited)).strategy).toBe("core:task/turn-round-robin@1")
	})

	it("a Lair session's option answers message-completed and not cast-changed (its causes are four)", async () => {
		const id = await makeSession({ genreId: lairGenre.id, genreFields: NEXT })
		const afterCast = await landLine(id, sessionEvents.castChanged)
		expect(afterCast.strategy).toBeNull()
		expect(afterCast.order).toEqual([])
		const afterLine = await landLine(id, sessionEvents.messageCompleted)
		expect(afterLine.strategy).toBe("core:task/turn-narrator@1")
		expect(afterLine.event).toBe(ASK)
	})
})

describe("values written at the old per-event keys are the option's values", () => {
	const layersOf = async (sessionId: number, spec = OLD_SPEC) => {
		const { registrationValueLayers } = await import("$lib/server/pipelines/registrations/values")
		return registrationValueLayers(db as any, { specSlug: spec, sessionId, registrationKey: optionKeyOf(spec) })
	}
	const writeOldRow = async (
		scope: { kind: "session"; sessionId: number } | { kind: "preset"; presetId: number } | { kind: "genre"; genreId: string },
		values: Record<string, Record<string, unknown>>,
		event: string = sessionEvents.messageCompleted,
		spec: string = OLD_SPEC
	) => {
		const { rowOfChange } = await import("$lib/server/pipelines/registrations/rows")
		await db.insert(schema.registrations).values(rowOfChange({ key: oldKeyOf(event, spec), values }, scope, "test") as any)
	}

	it("a session with no old rows reads the option's own defaults, and its candidates include the persona", async () => {
		const id = await makeSession({ genreFields: NEXT })
		const layers = await layersOf(id)
		expect(layers.key).toBe(optionKeyOf(OLD_SPEC))
		expect(layers.session).toBeNull()
		const out = await landLine(id)
		expect(out.candidates).toHaveLength(3)
	})

	it("a session's own rows at the old keys: `pool` params narrow the candidates the run writes", async () => {
		const id = await makeSession({ genreFields: NEXT })
		await writeOldRow({ kind: "session", sessionId: id }, { pool: { params: { personas: "none" } } })
		expect((await layersOf(id)).session).toEqual({ pool: { params: { personas: "none" } } })
		const out = await landLine(id)
		expect(out.candidates.map((c) => c.ref)).toEqual(["alice", "bram"])
	})

	it("a session's own rows at the old keys: `mentioned` params move the named seat first", async () => {
		// Bram is named two lines back: the default scans one line, the stated `lookback` two.
		const lines = ["Bram, what do you think?"]
		const plain = await landLine(await makeSession({ genreFields: NEXT, lines }), undefined, "ok")
		expect(refs(plain)).toEqual(["alice", "bram"])
		const id = await makeSession({ genreFields: NEXT, lines })
		await writeOldRow({ kind: "session", sessionId: id }, { mentioned: { params: { lookback: 2 } } })
		expect((await layersOf(id)).session).toEqual({ mentioned: { params: { lookback: 2 } } })
		expect(refs(await landLine(id, undefined, "ok"))).toEqual(["bram", "alice"])
	})

	it("a preset's values at the old keys likewise", async () => {
		const [preset] = await db.insert(schema.sessionPresets).values({ name: "old keys", genreId: storyGenre.id } as any).returning()
		await writeOldRow({ kind: "preset", presetId: preset!.id }, { pool: { params: { personas: "none" } } })
		const id = await makeSession({ genreFields: NEXT, presetId: preset!.id })
		expect((await layersOf(id)).preset).toEqual({ pool: { params: { personas: "none" } } })
		const out = await landLine(id)
		expect(out.candidates.map((c) => c.ref)).toEqual(["alice", "bram"])
	})

	it("an administrator's genre-scope change row at an old key: its `pool` values are read for the option", async () => {
		const key = oldKeyOf(sessionEvents.messageCompleted)
		await writeOldRow({ kind: "genre", genreId: storyGenre.id }, { pool: { params: { personas: "none" } } })
		try {
			const id = await makeSession({ genreFields: NEXT })
			expect((await layersOf(id)).genre).toMatchObject({ pool: { params: { personas: "none" } } })
			const out = await landLine(id)
			expect(out.candidates.map((c) => c.ref)).toEqual(["alice", "bram"])
		} finally {
			await db.delete(schema.registrations).where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.key, key)))
		}
	})

	it("a genre-scope `dropped` row at the old key of one cause: the option runs nothing for that cause", async () => {
		const key = oldKeyOf(sessionEvents.messageCompleted)
		const { rowOfDrop } = await import("$lib/server/pipelines/registrations/rows")
		await db.insert(schema.registrations).values(rowOfDrop(key, { kind: "genre", genreId: storyGenre.id }, "test") as any)
		try {
			const id = await makeSession({ genreFields: NEXT })
			const out = await landLine(id)
			expect(out.order).toEqual([])
			expect(out.strategy).toBeNull()
			// …and the other causes still ask.
			expect((await landLine(id, sessionEvents.messageEdited)).strategy).toBe("core:task/turn-round-robin@1")
		} finally {
			await db.delete(schema.registrations).where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.key, key)))
		}
	})

	it("the model option reads `decide.model.advise` values as `advise`", async () => {
		const modelSpec = STORY_OPTIONS.find((o) => o.strategy.startsWith("core:oracle/turn-advise"))!.spec
		const id = await makeSession({ genreFields: { turnMode: "model" } })
		const advise = { prompts: { turnAdvice: "Pick the quietest." } }
		await writeOldRow({ kind: "session", sessionId: id }, { "decide.model.advise": advise })
		const layers = await layersOf(id, modelSpec)
		expect(layers.key).toBe(optionKeyOf(modelSpec))
		expect(layers.session).toEqual({ advise })
	})
})
