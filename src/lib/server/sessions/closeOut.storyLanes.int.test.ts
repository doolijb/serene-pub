/**
 * 🚧 Close out per story lane (CP5; owner ruling 2026-11-20): each story channel's open scene is closed and
 * summarized by itself, and a summary settles only its own channel's lines (CP10, owner ruling 2026-11-21); a story channel a person cannot read reaches them nowhere (CP8).
 *
 * The genre is a stand-in built over Story: it carries Story's declaration and defaults (so its sessions have core's
 * close-out registration, projected at boot of the test) with the channels `main`, `side` (public story channel),
 * `sanctum` (owner-only story channel) and `parley` (personal lanes). The real push path runs against a recording
 * socket server of two sockets, the owner's and the guest's.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { asc, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 240_000, hookTimeout: 180_000 })

const FIXTURE_GENRE = "test:genre/cpl-d2-w4-close-out"
const CHANNELS = [
	{ slug: "main" },
	{ slug: "side", lore: "story" },
	{ slug: "sanctum", audience: "owner", lore: "story" },
	{ slug: "parley", lanes: "personal", lore: "story" }
]

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "close-out-story-lanes-int-test-secret" }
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
vi.mock("@serene-pub/sdk", async (importOriginal) => {
	const real = await importOriginal<typeof import("@serene-pub/sdk")>()
	const fixtureGenre = () => {
		const story = real.getGenre("core:genre/story") as any
		return { ...story, id: FIXTURE_GENRE, name: "Close out story lanes", shape: { ...story.shape, channels: CHANNELS } }
	}
	return { ...real, getGenre: (id: string) => (id === FIXTURE_GENRE ? fixtureGenre() : real.getGenre(id)) }
})
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (orig) => {
	const real = (await orig()) as Record<string, any>
	return {
		...real,
		getSessionGenre: async (db: unknown, genreId: string) => {
			if (genreId !== FIXTURE_GENRE) return real.getSessionGenre(db, genreId)
			const { getGenre } = await import("@serene-pub/sdk")
			return { genreId, name: "Close out story lanes", shape: (getGenre(genreId) as any).shape }
		},
		sessionGenreAvailable: async () => ({ available: true })
	}
})

/** Which marker the owner-only lane's lines carry; the fake model echoes it into the name and the summary. */
const SECRET = "SANCTUM-SECRET"
const SECRET_NAME = "Sanctum-name-SECRET"
const SECRET_SUMMARY = "Sanctum-summary-SECRET"

class FakeAdapter {
	injected: any
	opts: any
	constructor(opts?: any) {
		this.opts = opts
	}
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
		const text = JSON.stringify(
			this.injected ?? {
				systemPrompt: this.opts?.systemPrompt ?? null,
				user: (this.opts?.session?.sessionMessages ?? []).map((m: any) => m?.content)
			}
		)
		const secret = text.includes(SECRET) || text.includes(SECRET_SUMMARY)
		const kind = text.includes("You keep the record of a story")
			? "reckoning"
			: text.includes("You keep the books of a story")
				? "sweep"
				: text.includes("Generate a short title")
					? "naming"
					: text.includes("Drafts:")
						? "synthesis"
						: text.includes("Known characters") || text.includes("Scene summary:")
							? "cast"
							: text.includes("Output ONLY in this exact format") && text.includes("<content>")
								? "batch"
								: "reply"
		const answer =
			kind === "reckoning"
				? JSON.stringify({ deltas: [], clock: [], place: [] })
				: kind === "sweep"
					? JSON.stringify({ summary: { name: "", content: "" }, lore: [], cast: [], worldState: [], relationships: [], scenes: [], goals: "" })
					: kind === "naming"
						? secret
							? SECRET_NAME
							: "A Walk Past The Mill"
						: kind === "synthesis"
							? `<content>${secret ? SECRET_SUMMARY : "They stop at the mill and walk on."}</content>`
							: kind === "cast"
								? JSON.stringify({ participants: [], mentioned: [] })
								: kind === "batch"
									? `<content>${secret ? SECRET_SUMMARY : "They stop at the mill."}</content>`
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

let db: TestDb
let dataDir: string
let ownerId: number
let guestId: number
let rawQuery: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-d2-w4-closeout-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => any } }).$client
	rawQuery = client.query.bind(client)
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	// The stand-in genre's defaults are Story's, so its sessions have core's close-out registration.
	const { projectLockedGenre } = await import("$lib/server/pipelines/registrations/project")
	await projectLockedGenre(db as unknown as Db, FIXTURE_GENRE)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "w4-owner")).id
	guestId = (await createTestUser(db, "w4-guest")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "w4-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "w4 sampling",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 300, temperature: 0.2 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as any)
		.returning()
	const { setCapabilityDefault } = await import("$lib/server/connections/capabilityDefaults")
	await setCapabilityDefault(db, "text->text", { connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id })
	await db
		.update(schema.loadouts)
		.set({ connectionId: textConn!.id, connectionModelId: modelId, samplingConfigId: sampling!.id, mergedInto: null })
		.where(eq(schema.loadouts.seedKey, "core:loadout/extraction@1"))
}, 180_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

const norm = (x: unknown): any => JSON.parse(JSON.stringify(x === undefined ? null : x))

/** Two sockets, the owner's and the guest's, each in its user room and each holding the four scene keys of the session. */
function recordingIo(sessionId: number) {
	const log: Array<{ room: string; event: string; payload: any }> = []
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
				interest: new Set(["list", "cues", "scenedMessageIds", "openScenes"].map((k) => `scenes:${k}#${sessionId}`))
			}
		])
	)
	const toWho = (room: string) => members.find((m) => room === `user_${m.id}` || room === `socket-${m.who}`)?.who ?? null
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
			sockets: { get: (id: string) => sockets.get(id), values: () => sockets.values() }
		},
		to: (room: string) => ({
			emit: (event: string, payload: any) => {
				log.push({ room, event, payload: norm(payload) })
			}
		})
	}
	return { io: io as any, pushesTo: (who: "owner" | "guest") => log.filter((e) => toWho(e.room) === who) }
}

const quietIo = () => ({
	sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => undefined, values: () => [].values() } },
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number, io: unknown = quietIo()) => ({ user: { id: uid, isAdmin: false }, io }) as any

/** A handler's emit, recorded: a thunk is awaited and its payload kept. */
function emitRecorder() {
	const events: Array<{ event: string; payload: any }> = []
	const pending: Promise<void>[] = []
	const emitRec = (event: string, data: any) => {
		pending.push(
			(async () => {
				const payload = typeof data === "function" ? await data() : data
				events.push({ event, payload: norm(payload) })
			})()
		)
	}
	return { emitRec, events, settled: () => Promise.all(pending) }
}

async function settle() {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
}

/** Waits until the session's background summaries have finished: no `running` scene and no running scene-summarize activity, three polls in a row. */
async function quiesce(sessionId: number) {
	const { activityStore } = await import("$lib/server/utils/activityStore")
	const started = Date.now()
	let stable = 0
	let still = ""
	while (stable < 3) {
		await settle()
		const running = await rawQuery(`select id from scenes where session_id = $1 and summary_status = 'running'`, [sessionId])
		const open = activityStore.getFor(ownerId, false).filter((a) => a.kind === "scene_summarize" && (a as any).status === "running")
		still = [...running.rows.map((r) => `scene ${r.id} is running`), ...open.map((a) => `activity for scene ${(a as any).sceneId} is running`)].join("; ")
		stable = still ? 0 : stable + 1
		if (Date.now() - started > 60_000) throw new Error(`Session ${sessionId} did not go quiet in 60 s: ${still}`)
		await new Promise((r) => setTimeout(r, 30))
	}
}

let seq = 0
/** A session of `genreId` with a lorebook and the guest joined. */
async function newSession(genreId: string) {
	const { forgetLaneShapes } = await import("$lib/server/channels/lanes")
	forgetLaneShapes()
	const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: `The Mill ${++seq}` }).returning()
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId: ownerId, name: `w4 ${seq}`, isGroup: true, genreId, lorebookId: book!.id } as any)
		.returning()
	await db.insert(schema.sessionGuests).values({ sessionId: session!.id, userId: guestId })
	return session!.id
}

async function line(sessionId: number, channel: string, content: string): Promise<number> {
	const { insertLegacy } = await import("$lib/server/messages/store")
	return (await insertLegacy(db as any, { sessionId, role: "user", userId: ownerId, content, channel } as any)).id
}

const scenesOf = async (sessionId: number) =>
	db.select().from(schema.scenes).where(eq(schema.scenes.sessionId, sessionId)).orderBy(asc(schema.scenes.id))

/** Presses Close out as the owner; waits for the summaries; returns the reply (or the error) and every recorded emit. */
async function closeOut(sessionId: number, rec = recordingIo(sessionId)) {
	const { sessionsCloseOutHandler } = await import("$lib/server/sockets/sessionArchive")
	const { emitRec, events, settled } = emitRecorder()
	let reply: any
	try {
		reply = norm(await sessionsCloseOutHandler.handler(fakeSocket(ownerId, rec.io), { sessionId } as any, emitRec))
	} catch (e) {
		reply = { error: e instanceof Error ? e.message : String(e) }
	}
	await settle()
	await quiesce(sessionId)
	await settled()
	return { reply, events, rec }
}

describe("Close out per story lane (CP5)", () => {
	it("(a) lines on main and on side, no scene: two scenes, one per lane, summarized one after the other", async () => {
		const sid = await newSession(FIXTURE_GENRE)
		const m1 = await line(sid, "main", "Main one.")
		const m2 = await line(sid, "main", "Main two.")
		const s1 = await line(sid, "side", "Side one.")
		const s2 = await line(sid, "side", "Side two.")
		const { closeOutStretchesOf } = await import("$lib/server/sessions/closeOut")
		expect(await closeOutStretchesOf(db as unknown as Db, sid)).toEqual([
			{ channel: "main", fromMessageId: m1, throughMessageId: m2, lines: 2 },
			{ channel: "side", fromMessageId: s1, throughMessageId: s2, lines: 2 }
		])
		const { reply, events } = await closeOut(sid)
		expect(reply.error, reply.error).toBeUndefined()
		const rows = await scenesOf(sid)
		expect(rows.map((r) => ({ channel: r.channel, opened: r.openedAtMessageId, closed: r.closedAtMessageId }))).toEqual([
			{ channel: "main", opened: m1, closed: m2 },
			{ channel: "side", opened: s1, closed: s2 }
		])
		expect(reply.sceneIds).toEqual(rows.map((r) => r.id))
		// One queue: the second scene's run starts only after the first's has completed.
		const [a, b] = rows.map((r) => r.id)
		const at = (pred: (e: { event: string; payload: any }) => boolean) => events.findIndex(pred)
		const firstEnds = at((e) => e.event === "scenes:process:complete" && e.payload?.sceneId === a)
		const secondStarts = at((e) => e.event.startsWith("scenes:process") && e.payload?.sceneId === b)
		expect(firstEnds).toBeGreaterThanOrEqual(0)
		expect(secondStarts).toBeGreaterThan(firstEnds)
		expect(events.filter((e) => e.event === "scenes:process:complete").map((e) => e.payload.sceneId)).toEqual([a, b])
	})

	it("(b) an open scene on side and play on main: side's is closed at its newest line, a gap scene is filed, main gets its own", async () => {
		const sid = await newSession(FIXTURE_GENRE)
		const { sceneOpenHandler } = await import("$lib/server/sockets/scenes")
		const s1 = await line(sid, "side", "Side one.")
		const s2 = await line(sid, "side", "Side two.")
		const s3 = await line(sid, "side", "Side three.")
		const m1 = await line(sid, "main", "Main one.")
		const m2 = await line(sid, "main", "Main two.")
		const opened: any = await sceneOpenHandler.handler(fakeSocket(ownerId), { sessionId: sid, channel: "side", atMessageId: s2 } as any, () => {})
		const { reply } = await closeOut(sid)
		expect(reply.error, reply.error).toBeUndefined()
		const rows = await scenesOf(sid)
		const view = rows.map((r) => ({ id: r.id, channel: r.channel, opened: r.openedAtMessageId, closed: r.closedAtMessageId }))
		expect(view).toContainEqual({ id: opened.scene.id, channel: "side", opened: s2, closed: s3 })
		expect(view).toContainEqual(expect.objectContaining({ channel: "side", opened: s1, closed: s1 }))
		expect(view).toContainEqual(expect.objectContaining({ channel: "main", opened: m1, closed: m2 }))
		expect(rows).toHaveLength(3)
		expect(rows.every((r) => r.closedAtMessageId != null)).toBe(true)
		// main first, then side's gap scene, then side's closed scene
		expect(reply.sceneIds).toHaveLength(3)
		expect((await scenesOf(sid)).find((r) => r.id === reply.sceneIds[0])?.channel).toBe("main")
	})

	it("(c) lines only on side: Close out files side's scene, a second press has nothing to close out", async () => {
		const sid = await newSession(FIXTURE_GENRE)
		const s1 = await line(sid, "side", "Side one.")
		const s2 = await line(sid, "side", "Side two.")
		const first = await closeOut(sid)
		expect(first.reply.error, first.reply.error).toBeUndefined()
		const rows = await scenesOf(sid)
		expect(rows.map((r) => ({ channel: r.channel, opened: r.openedAtMessageId, closed: r.closedAtMessageId }))).toEqual([
			{ channel: "side", opened: s1, closed: s2 }
		])
		const { CLOSE_OUT_REFUSALS } = await import("$lib/shared/sessions/archive")
		const again = await closeOut(sid)
		expect(JSON.stringify(again.reply)).toContain(CLOSE_OUT_REFUSALS.nothing)
		expect(await scenesOf(sid)).toHaveLength(1)
	})

	it("(d) closeOutStretchOf on a main-only session is today's answer, with no extra statement for the plural reader", async () => {
		const sid = await newSession("core:genre/story")
		const m1 = await line(sid, "main", "Main one.")
		await line(sid, "main", "Main two.")
		const m3 = await line(sid, "main", "Main three.")
		await line(sid, "side", "Side, which Story does not close out.")
		const { closeOutStretchOf, closeOutStretchesOf } = await import("$lib/server/sessions/closeOut")
		const stretch = await closeOutStretchOf(db as unknown as Db, sid)
		expect(stretch).toEqual({ fromMessageId: m1, throughMessageId: m3, lines: 3 })
		expect(await closeOutStretchesOf(db as unknown as Db, sid)).toEqual([{ channel: "main", ...stretch }])
		const client = (db as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client
		const original = client.query
		const bound = original.bind(client)
		const count = async (work: () => Promise<unknown>) => {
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
		const single = await count(() => closeOutStretchOf(db as unknown as Db, sid))
		const plural = await count(() => closeOutStretchesOf(db as unknown as Db, sid))
		expect(plural).toBe(single)
	})

	it("(d2) the catch-up offer counts the unfiled lines of every story lane its owner closes out", async () => {
		const older = await newSession(FIXTURE_GENRE)
		await line(older, "main", "Main one.")
		await line(older, "side", "Side one.")
		await line(older, "side", "Side two.")
		const [olderRow] = await db.select().from(schema.sessions).where(eq(schema.sessions.id, older))
		await db.update(schema.sessions).set({ updatedAt: new Date(Date.now() - 60_000) }).where(eq(schema.sessions.id, older))
		const [fresh] = await db
			.insert(schema.sessions)
			.values({ userId: ownerId, isGroup: false, genreId: FIXTURE_GENRE, lorebookId: olderRow!.lorebookId } as any)
			.returning()
		const { insertLegacy } = await import("$lib/server/messages/store")
		await insertLegacy(db as any, { sessionId: fresh!.id, role: "assistant", content: "Welcome.", channel: "main", metadata: { isGreeting: true } } as any)
		const { catchUpOfferFor } = await import("$lib/server/sessions/closeOut")
		expect(await catchUpOfferFor(db as unknown as Db, fresh!.id)).toMatchObject({ fromSessionId: older, lines: 3 })
	})

	it("(e) CP8: an owner-only story lane is closed out and summarized, and nothing of it reaches a guest", async () => {
		const sid = await newSession(FIXTURE_GENRE)
		await line(sid, "main", "Main one.")
		const k1 = await line(sid, "sanctum", `${SECRET} one.`)
		const k2 = await line(sid, "sanctum", `${SECRET} two.`)
		const { reply, events, rec } = await closeOut(sid)
		expect(reply.error, reply.error).toBeUndefined()
		const sanctum = (await scenesOf(sid)).find((r) => r.channel === "sanctum")
		expect(sanctum, "a sanctum scene").toBeDefined()
		expect(sanctum!.openedAtMessageId).toBe(k1)
		expect(sanctum!.closedAtMessageId).toBe(k2)
		expect(reply.sceneIds).toContain(sanctum!.id)

		const ownerSaw = JSON.stringify([...events, ...rec.pushesTo("owner")])
		expect(ownerSaw).toContain(SECRET_NAME)
		expect(ownerSaw).toContain(SECRET_SUMMARY)
		expect(ownerSaw).toContain(`"sanctum"`)

		// What the guest is told: every push recorded for them, and the list they would ask for.
		const { sceneListHandler } = await import("$lib/server/sockets/scenes")
		const guestList = norm(await sceneListHandler.handler(fakeSocket(guestId), { sessionId: sid } as any, () => {}))
		expect(JSON.stringify(guestList)).toContain(`"main"`)
		const guestEvents = [...rec.pushesTo("guest"), { room: "reply", event: "scenes:list", payload: guestList }]
		const text = JSON.stringify(guestEvents)
		expect(text).not.toContain(SECRET)
		expect(text).not.toContain(SECRET_NAME)
		expect(text).not.toContain(SECRET_SUMMARY)
		expect(text).not.toContain(`"sanctum"`)
		const walk = (v: any, visit: (key: string, value: any, holder: any) => void) => {
			if (Array.isArray(v)) for (const x of v) walk(x, visit)
			else if (v && typeof v === "object")
				for (const [k, x] of Object.entries(v)) {
					visit(k, x, v)
					walk(x, visit)
				}
		}
		for (const e of guestEvents)
			walk(e.payload, (key, value, holder) => {
				if (key === "sceneId") expect(value).not.toBe(sanctum!.id)
				if (key === "id" && "openedAtMessageId" in holder) expect(value).not.toBe(sanctum!.id)
				if (/messageids/i.test(key) && Array.isArray(value)) {
					expect(value).not.toContain(k1)
					expect(value).not.toContain(k2)
				}
			})
	})
})
