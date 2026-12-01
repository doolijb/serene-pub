/**
 * 🚧 `sessions:summarize` takes a channel (CP5): with `messageIds: "all"` the lines of one story channel are
 * summarized — `main` when none is named, or when the one named is not a story channel of the session the caller may
 * read. The ids the run read are the save step's sources, parked on the summarize activity.
 *
 * The genre is a stand-in built over Story (its declaration and defaults) with the channels `main`, `side` (story),
 * `sanctum` (owner-only story) and `notes` (a plain channel).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 240_000, hookTimeout: 180_000 })

const FIXTURE_GENRE = "test:genre/cpl-d2-w4-summarize"
const CHANNELS = [{ slug: "main" }, { slug: "side", lore: "story" }, { slug: "sanctum", audience: "owner", lore: "story" }, { slug: "notes" }]

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "summarize-channel-int-test-secret" }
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
		return { ...story, id: FIXTURE_GENRE, name: "Summarize channel", shape: { ...story.shape, channels: CHANNELS } }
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
			return { genreId, name: "Summarize channel", shape: (getGenre(genreId) as any).shape }
		},
		sessionGenreAvailable: async () => ({ available: true })
	}
})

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
		const kind = text.includes("Generate a short title")
			? "naming"
			: text.includes("Drafts:")
				? "synthesis"
				: text.includes("Known characters") || text.includes("Scene summary:")
					? "cast"
					: text.includes("Output ONLY in this exact format") && text.includes("<content>")
						? "batch"
						: "reply"
		const answer =
			kind === "naming"
				? "A Walk Past The Mill"
				: kind === "synthesis"
					? "<content>They stop at the mill and walk on.</content>"
					: kind === "cast"
						? JSON.stringify({ participants: [], mentioned: [] })
						: kind === "batch"
							? "<content>They stop at the mill.</content>"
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

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-d2-w4-summarize-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	// The stand-in genre's defaults are Story's, so its sessions register core's world summary.
	const { projectLockedGenre } = await import("$lib/server/pipelines/registrations/project")
	await projectLockedGenre(db as unknown as Db, FIXTURE_GENRE)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "w4s-owner")).id
	guestId = (await createTestUser(db, "w4s-guest")).id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "w4s-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "w4s sampling",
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

const quietIo = () => ({
	sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => undefined, values: () => [].values() } },
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number) => ({ user: { id: uid, isAdmin: false }, io: quietIo() }) as any

type Lines = Record<"main" | "side" | "sanctum" | "notes", number[]>

let seq = 0
/** A session of the stand-in genre with two lines on each channel and the guest joined. */
async function newSession() {
	const { forgetLaneShapes } = await import("$lib/server/channels/lanes")
	forgetLaneShapes()
	const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: `The Mill ${++seq}` }).returning()
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId: ownerId, name: `w4s ${seq}`, isGroup: true, genreId: FIXTURE_GENRE, lorebookId: book!.id } as any)
		.returning()
	const sessionId = session!.id
	await db.insert(schema.sessionGuests).values({ sessionId, userId: guestId })
	const { insertLegacy } = await import("$lib/server/messages/store")
	const lines = { main: [], side: [], sanctum: [], notes: [] } as Lines
	for (const channel of ["main", "side", "sanctum", "notes"] as const)
		for (const n of [1, 2])
			lines[channel].push((await insertLegacy(db as any, { sessionId, role: "user", userId: ownerId, content: `${channel} ${n}`, channel } as any)).id)
	return { sessionId, lines }
}

/** Presses *Summarize* for the world as `userId`; the ids the run read are the save step's sources on the activity. */
async function summarize(userId: number, params: Record<string, unknown>) {
	const { sessionsSummarizeHandler } = await import("$lib/server/sockets/summarize")
	const { activityStore } = await import("$lib/server/utils/activityStore")
	let error: string | null = null
	try {
		await sessionsSummarizeHandler.handler(fakeSocket(userId), { loreType: "world", ...params } as any, () => {})
	} catch (e) {
		error = e instanceof Error ? e.message : String(e)
	}
	const activities = activityStore
		.getFor(ownerId, false)
		.filter((a) => a.kind === "session_summarize" && (a as any).sessionId === params.sessionId) as any[]
	const sourceIds: number[] | null = activities.at(-1)?.pendingResult?.sourceIds ?? null
	return { error, sourceIds: sourceIds ? [...sourceIds].sort((a, b) => a - b) : null, activities: activities.length }
}

describe("sessions:summarize channel (CP5)", () => {
	it("(a) no channel: the run reads main's lines", async () => {
		const { sessionId, lines } = await newSession()
		const out = await summarize(ownerId, { sessionId, messageIds: "all" })
		expect(out.error).toBeNull()
		expect(out.sourceIds).toEqual(lines.main)
	})

	it("(b) side: only side's lines", async () => {
		const { sessionId, lines } = await newSession()
		const out = await summarize(ownerId, { sessionId, messageIds: "all", channel: "side" })
		expect(out.error).toBeNull()
		expect(out.sourceIds).toEqual(lines.side)
	})

	it("(c) sanctum: the owner reads it, so its lines", async () => {
		const { sessionId, lines } = await newSession()
		const out = await summarize(ownerId, { sessionId, messageIds: "all", channel: "sanctum" })
		expect(out.error).toBeNull()
		expect(out.sourceIds).toEqual(lines.sanctum)
	})

	it("(d) a channel that is not a story channel: main's lines", async () => {
		const { sessionId, lines } = await newSession()
		const out = await summarize(ownerId, { sessionId, messageIds: "all", channel: "notes" })
		expect(out.error).toBeNull()
		expect(out.sourceIds).toEqual(lines.main)
	})

	it("(e) a channel the session does not have: main's lines", async () => {
		const { sessionId, lines } = await newSession()
		const out = await summarize(ownerId, { sessionId, messageIds: "all", channel: "nope" })
		expect(out.error).toBeNull()
		expect(out.sourceIds).toEqual(lines.main)
	})

	it("(f) a guest is refused whole, before anything, whatever channel they name (the handler is owner-only)", async () => {
		const { sessionId } = await newSession()
		for (const channel of ["side", "sanctum"]) {
			const out = await summarize(guestId, { sessionId, messageIds: "all", channel })
			expect(out.error).toBe("Session not found or access denied.")
			expect(out.activities).toBe(0)
		}
	})

	it("(g) a picked id list ignores the channel: exactly the picked ids", async () => {
		const { sessionId, lines } = await newSession()
		const picked = [lines.main[0]!, lines.notes[1]!]
		const out = await summarize(ownerId, { sessionId, messageIds: picked, channel: "side" })
		expect(out.error).toBeNull()
		expect(out.sourceIds).toEqual([...picked].sort((a, b) => a - b))
	})
})
