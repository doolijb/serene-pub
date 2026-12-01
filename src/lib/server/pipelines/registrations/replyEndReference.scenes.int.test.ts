/**
 * 🚧 The scene hook's reference: what `watchSceneBoundaries` (with
 * `followOpenSceneCast`) does at the end of every landed line, recorded into
 * `fixtures/replyEndReference.scenes.json` and compared on every run. The hook
 * binds a pending *End scene here* cue to the line and opens (Automatic) or
 * offers (Suggested) the next scene; binds a time action's pending marker to
 * the line; and refreshes the open scene's stored cast. Per send the file
 * records the cue rows, the scene rows with their stored cast, the frames the
 * members received, the runs the send created and the statements it cost, for
 * Story (Automatic, Suggested, Manual; Living with a time action; Minimal), the
 * Lair, the Dungeon Crawler, Chat and Guide. Every shipped genre and preset
 * records the same thing whatever decides which sessions run the hook.
 *
 * The registration cache is ON for the whole file, the pub's production
 * posture. Record with `CPL_F_RECORD=1`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq, gt, inArray, isNotNull, isNull } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 240_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "reply-end-scenes-reference-int-test-secret" }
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

/** Every call the fake model answered, by what it was asked for. */
const asked = vi.hoisted(() => [] as string[])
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
		const kind = text.includes("You keep the record of a story")
			? "reckoning"
			: text.includes("You keep the books of a story")
				? "sweep"
				: "reply"
		asked.push(kind)
		const answer =
			kind === "reckoning"
				? JSON.stringify({ deltas: [], clock: [], place: [] })
				: kind === "sweep"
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
let guestId: number

/* ── The recording socket server ─────────────────────────────────────── */

type Rec = ReturnType<typeof recordingIo>

/** Two sockets, the owner's and the guest's, each in its own user room and each holding the four scene keys of the session. */
function recordingIo(sessionId: number) {
	const log: Array<{ room: string; event: string }> = []
	const members = [
		{ who: "owner" as const, id: ownerId },
		{ who: "guest" as const, id: guestId }
	]
	const sockets = new Map(
		members.map((m) => [
			`socket-${m.who}`,
			{
				id: `socket-${m.who}`,
				user: { id: m.id, isAdmin: false },
				interest: new Set([
					`scenes:list#${sessionId}`,
					`scenes:cues#${sessionId}`,
					`scenes:scenedMessageIds#${sessionId}`,
					`scenes:openScenes#${sessionId}`
				])
			}
		])
	)
	const toWho = (room: string): string => {
		for (const m of members) if (room === `user_${m.id}` || room === `socket-${m.who}`) return m.who
		return `room:${room.replace(/\d+/g, "#")}`
	}
	const io = {
		sockets: {
			adapter: {
				rooms: {
					get: (room: string) => {
						const m = members.find((x) => room === `user_${x.id}`)
						return m ? new Set([`socket-${m.who}`]) : undefined
					}
				}
			},
			sockets: {
				get: (id: string) => sockets.get(id),
				values: () => sockets.values()
			}
		},
		to: (room: string) => ({
			emit: (event: string) => {
				log.push({ room, event })
			}
		})
	}
	/** The frames recorded from `from` on: who got which event, in emit order. */
	const frames = (from = 0) => log.slice(from).map((e) => `${toWho(e.room)} ${e.event}`)
	return { io: io as any, log, frames }
}

const recorders = new Map<number, Rec>()
function recorderOf(sessionId: number): Rec {
	let r = recorders.get(sessionId)
	if (!r) {
		r = recordingIo(sessionId)
		recorders.set(sessionId, r)
	}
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
	// A new book's story day is the real calendar's today: the reference reads one fixed day, whenever it runs.
	vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true, now: new Date("2026-11-20T10:00:00Z") })
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-f-scenes-ref-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "ref-owner")).id
	guestId = (await createTestUser(db, "ref-guest")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "reference-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "Scene hook reference sampling",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 300, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", { connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id })
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(true)
	;(await import("$lib/server/pipelines/registrations/resolve")).setRegistrationCacheEnabled(true)
}, 180_000)

afterAll(async () => {
	;(await import("$lib/server/pipelines/registrations/resolve")).setRegistrationCacheEnabled(false)
	;(await import("$lib/server/pipelines/routines/runs")).setRoutinesEnabled(false)
	;(await import("$lib/server/pipelines/routines/tick")).stopSystemTick()
	vi.useRealTimers()
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

/* ── Sessions and the lines in them ───────────────────────────────────── */

/** The lines of a session by a stable label: `<send>.line` is the sent line, `<send>.reply` a reply to it. */
const labels = new Map<number, Map<number, string>>()
const labelOf = (sessionId: number, id: number | null): string => (id == null ? "none" : (labels.get(sessionId)?.get(id) ?? "unlabelled"))

/** A session of a seeded preset, with `characters` character seats, its own book, and the guest as a guest. */
async function session(name: string, seedKey: string, characters = 2, over: Record<string, unknown> = {}, withGuest = true, personaIds: number[] = []) {
	const [p] = await db.select({ id: schema.sessionPresets.id }).from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, seedKey))
	expect(p, `preset ${seedKey}`).toBeDefined()
	const characterIds: number[] = []
	const names = ["Maren", "Joss"]
	for (let i = 0; i < characters; i++) {
		const [c] = await db
			.insert(schema.characters)
			.values({ userId: ownerId, name: `${names[i]} ${name}`, description: "A miller.", isPersona: false })
			.returning()
		characterIds.push(c!.id)
	}
	const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: `The Mill ${name}` }).returning()
	const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsCreateHandler.handler(
		fakeSocket(ownerId),
		{ session: { name, presetId: p!.id, ...over }, characterIds, personaIds, characterPositions: {}, tags: [] } as any,
		emit
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
	const sessionId = res.session.id as number
	await db.update(schema.sessions).set({ lorebookId: book!.id }).where(eq(schema.sessions.id, sessionId))
	if (withGuest) await db.insert(schema.sessionGuests).values({ sessionId, userId: guestId, isPlayer: false })
	labels.set(sessionId, new Map())
	return sessionId
}

async function setMode(sessionId: number, mode: "automatic" | "suggested" | "manual") {
	const { writeSceneSettings } = await import("$lib/server/sessions/sceneSettings")
	await writeSceneSettings(db as any, sessionId, { mode })
}

/** The SQL text of every statement `db` sends while `work` runs. */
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

async function maxRunId(): Promise<number> {
	const rows = await db.select({ id: schema.pipelineRuns.id }).from(schema.pipelineRuns)
	return rows.reduce((m, x) => Math.max(m, x.id), 0)
}

async function runsAfter(sessionId: number, afterId: number): Promise<string[]> {
	const r = schema.pipelineRuns
	const rows = await db
		.select({ slug: r.specSlug, family: r.triggerFamily, outcome: r.outcome })
		.from(r)
		.where(and(eq(r.sessionId, sessionId), gt(r.id, afterId)))
	return rows.map((x) => `${x.slug} ${x.family ?? "-"} ${x.outcome}`).sort()
}

async function maxMessageId(sessionId: number): Promise<number> {
	const rows = await db.select({ id: schema.sessionMessages.id }).from(schema.sessionMessages).where(eq(schema.sessionMessages.sessionId, sessionId))
	return rows.reduce((m, x) => Math.max(m, x.id), 0)
}

/** The cue rows, the scene rows and each scene's stored cast, with every line named by its label. */
async function stateOf(sessionId: number) {
	const cues = await db.select().from(schema.sceneCues).where(eq(schema.sceneCues.sessionId, sessionId)).orderBy(asc(schema.sceneCues.id))
	const scenes = await db.select().from(schema.scenes).where(eq(schema.scenes.sessionId, sessionId)).orderBy(asc(schema.scenes.id))
	const { readSceneCasts } = await import("$lib/server/utils/sceneCast")
	const casts = await readSceneCasts(
		scenes.map((s) => s.id),
		db as any
	)
	const bindingIds = [...casts.values()].flatMap((c) => [...c.participantCharacters, ...c.mentionedCharacters])
	const bindings = bindingIds.length
		? await db
				.select({ id: schema.lorebookBindings.id, name: schema.characters.name })
				.from(schema.lorebookBindings)
				.leftJoin(schema.characters, eq(schema.characters.id, schema.lorebookBindings.characterId))
				.where(inArray(schema.lorebookBindings.id, bindingIds))
		: []
	const nameOf = (id: number) => bindings.find((b) => b.id === id)?.name ?? "<unnamed member>"
	return {
		cues: cues.map((c) => ({
			channel: c.channel,
			trigger: c.trigger,
			state: c.state,
			atMessage: labelOf(sessionId, c.atMessageId)
		})),
		scenes: scenes.map((s) => ({
			channel: s.channel,
			opened: labelOf(sessionId, s.openedAtMessageId),
			closed: labelOf(sessionId, s.closedAtMessageId),
			castParticipants: (casts.get(s.id)?.participantCharacters ?? []).map(nameOf),
			castMentioned: (casts.get(s.id)?.mentionedCharacters ?? []).map(nameOf)
		}))
	}
}

/** One send through the real handler; the lines it created take the labels `<tag>.line` and `<tag>.reply`. */
const personaOf = new Map<number, number>()
async function send(sessionId: number, tag: string, content = `Line ${tag}.`) {
	const rec = recorderOf(sessionId)
	const { sessionMessagesSendPersonaMessageHandler } = await import("$lib/server/sockets/sessions")
	asked.length = 0
	const runsBefore = await maxRunId()
	const messageBefore = await maxMessageId(sessionId)
	const from = rec.log.length
	const sql = await statementsOf(async () => {
		const res: any = await sessionMessagesSendPersonaMessageHandler.handler(
			fakeSocket(ownerId, rec.io),
			{ sessionId, personaId: personaOf.get(sessionId) ?? null, content, channel: "main" } as any,
			emit
		)
		expect(res?.error, res?.error).toBeUndefined()
		await settle()
	})
	const made = await db
		.select({ id: schema.sessionMessages.id })
		.from(schema.sessionMessages)
		.where(and(eq(schema.sessionMessages.sessionId, sessionId), gt(schema.sessionMessages.id, messageBefore)))
		.orderBy(asc(schema.sessionMessages.id))
	made.forEach((m, i) => labels.get(sessionId)!.set(m.id, i === 0 ? `${tag}.line` : made.length > 2 ? `${tag}.reply${i}` : `${tag}.reply`))
	return {
		send: tag,
		linesMade: made.length,
		asked: [...asked],
		runs: await runsAfter(sessionId, runsBefore),
		statements: sql.length,
		frames: rec.frames(from),
		...(await stateOf(sessionId))
	}
}

/** A person's action through a real handler or writer: the state and the frames it left. */
async function acted(sessionId: number, tag: string, work: () => Promise<void>) {
	const rec = recorderOf(sessionId)
	const from = rec.log.length
	await work()
	await settle()
	return { action: tag, frames: rec.frames(from), ...(await stateOf(sessionId)) }
}

/** *Start scene here* by hand, as the owner, on the newest line of send `tag`: the scene starts holding only its last speaker. */
async function openByHand(sessionId: number, tag: string) {
	const [at, label] = [...labels.get(sessionId)!.entries()].filter(([, l]) => l.startsWith(`${tag}.`)).sort((x, y) => y[0] - x[0])[0]!
	const { sceneOpenHandler } = await import("$lib/server/sockets/scenes")
	return acted(sessionId, `open at ${label}`, async () => {
		const res: any = await sceneOpenHandler.handler(fakeSocket(ownerId, recorderOf(sessionId).io), { sessionId, channel: "main", atMessageId: at } as any, () => {})
		expect(res?.error, res?.error).toBeUndefined()
	})
}

/** *End scene here* on the open `main` scene at the channel's newest live line, through the real handler. */
async function endSceneHere(sessionId: number) {
	const [open] = await db
		.select()
		.from(schema.scenes)
		.where(
			and(
				eq(schema.scenes.sessionId, sessionId),
				eq(schema.scenes.channel, "main"),
				isNotNull(schema.scenes.openedAtMessageId),
				isNull(schema.scenes.closedAtMessageId)
			)
		)
		.orderBy(asc(schema.scenes.id))
	if (!open) throw new Error(`No open scene on main in session ${sessionId} to end.`)
	const m = schema.sessionMessages
	const lines = await db
		.select({ id: m.id })
		.from(m)
		.where(and(eq(m.sessionId, sessionId), eq(m.channel, "main"), isNull(m.rewindOrdinal)))
	const atMessageId = lines.reduce((max, r) => Math.max(max, r.id), 0)
	const { sceneCloseHandler } = await import("$lib/server/sockets/scenes")
	return acted(sessionId, `end scene at ${labelOf(sessionId, atMessageId)}`, async () => {
		const res: any = await sceneCloseHandler.handler(
			fakeSocket(ownerId, recorderOf(sessionId).io),
			{ sceneId: open.id, atMessageId } as any,
			(() => {}) as any
		)
		expect(res?.error, res?.error).toBeUndefined()
	})
}

const FIXTURE = path.join(__dirname, "fixtures", "replyEndReference.scenes.json")
const recorded: Record<string, any> = {}
const recording = process.env.CPL_F_RECORD === "1"

/** Play a session until a scene is open, a newcomer's line refreshes its cast, the scene is ended, and one more line lands. */
async function storyRun(name: string, seedKey: string, mode: "automatic" | "suggested" | "manual") {
	const id = await session(name, seedKey)
	await setMode(id, mode)
	const steps: unknown[] = []
	steps.push(await send(id, "s1"))
	steps.push(await openByHand(id, "s1"))
	steps.push(await send(id, "s2"))
	steps.push(await endSceneHere(id))
	steps.push(await send(id, "s3"))
	return steps
}

describe("the scene hook reference", () => {
	it("Story (its default preset), Automatic", async () => {
		recorded.storyAutomatic = await storyRun("Story Automatic", "core-story-living", "automatic")
	})

	it("Story (its default preset), Suggested", async () => {
		recorded.storySuggested = await storyRun("Story Suggested", "core-story-living", "suggested")
	})

	it("Story (its default preset), Manual", async () => {
		recorded.storyManual = await storyRun("Story Manual", "core-story-living", "manual")
	})

	it("Story · Living, Automatic: a time action, then a send", async () => {
		const id = await session("Living Time", "core-story-living")
		await setMode(id, "automatic")
		const { noteTimeAction } = await import("$lib/server/scenes/boundaryWatcher")
		const steps: unknown[] = []
		steps.push(await send(id, "s1"))
		steps.push(await acted(id, "time passes", () => noteTimeAction(db as any, { sessionId: id, cause: "person" })))
		steps.push(await send(id, "s2"))
		recorded.livingTimeAction = steps
	})

	it("Story · Minimal, Automatic: an open scene, a newcomer, an ended scene", async () => {
		recorded.storyMinimal = await storyRun("Story Minimal", "core-story-minimal", "automatic")
	})

	it("The Lair, Automatic", async () => {
		const id = await session("Lair", "core-lair-default")
		await setMode(id, "automatic")
		const steps: unknown[] = []
		steps.push(await send(id, "s1"))
		steps.push(await openByHand(id, "s1"))
		steps.push(await endSceneHere(id))
		steps.push(await send(id, "s2"))
		recorded.lair = steps
	})

	it("Dungeon Crawler, Automatic", async () => {
		const [persona] = await db.insert(schema.characters).values({ userId: ownerId, name: "Ann the Bold", description: "A ranger.", isPersona: true }).returning()
		const id = await session("Crawler", "core-dungeon-crawler-default", 0, { primaryRuleset: "core:ruleset/vis-itineris@1", rigour: "scripts" }, false, [persona!.id])
		personaOf.set(id, persona!.id)
		// The genre closes the owner's Story composer until the hero is made; the reference opens it, as the genre does when the sheet is done.
		const { writeComposerState } = await import("$lib/server/sessions/composerStates")
		await writeComposerState(db as any, id, { channel: "main", open: true, person: `user:${ownerId}` })
		await setMode(id, "automatic")
		const steps: unknown[] = []
		steps.push(await send(id, "s1"))
		steps.push(await openByHand(id, "s1"))
		steps.push(await endSceneHere(id))
		steps.push(await send(id, "s2"))
		recorded.dungeonCrawler = steps
	})

	it("Chat: two sends write no scene", async () => {
		const id = await session("Chat", "core-chat-basic", 0)
		recorded.chat = [await send(id, "s1"), await send(id, "s2")]
	})

	it("Guide: two sends write no scene", async () => {
		const id = await session("Guide", "core-guide-default", 0)
		recorded.guide = [await send(id, "s1"), await send(id, "s2")]
	})

	it("matches the fixture", async () => {
		if (recording) {
			await fs.mkdir(path.dirname(FIXTURE), { recursive: true })
			await fs.writeFile(FIXTURE, JSON.stringify(recorded, null, 2) + "\n")
			return
		}
		const fixture = JSON.parse(await fs.readFile(FIXTURE, "utf8"))
		const roundTrip = JSON.parse(JSON.stringify(recorded))
		// Every key is compared, so one run names every place the behaviour moved.
		for (const key of Object.keys(fixture)) expect.soft(roundTrip[key], key).toEqual(fixture[key])
		expect(Object.keys(roundTrip).sort()).toEqual(Object.keys(fixture).sort())
	})
})
