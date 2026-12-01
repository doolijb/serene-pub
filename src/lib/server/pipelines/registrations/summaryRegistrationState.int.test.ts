/**
 * 🚧 A switched-off summarizer (CP6, 2026-11-20): where "switched off" is stored for the summarize actions and the
 * close-out, where each stored form lands in `effective` / `offered` / `defaults`, what the readers answer for it,
 * and that a pressed Summarize, *Summarize all* and Close out refuse it in words before anything starts, while the
 * routine and On-close paths keep running the declared spec. Story (Living), real handlers; the model is a fake adapter.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 300_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "summary-registration-state-int-test-secret" }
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
		const text = JSON.stringify(this.injected ?? { systemPrompt: this.opts?.systemPrompt ?? null })
		const answer = text.includes("Generate a short title")
			? "A Walk Past The Mill"
			: text.includes("Drafts:")
				? "<content>They stop at the mill and walk on.</content>"
				: text.includes("Output ONLY in this exact format") && text.includes("<content>")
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

let ownerId: number
let adminId: number
let guestId: number
let storyPresetId: number

const quietIo = () => ({
	sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => undefined, values: () => [].values() } },
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number, isAdmin = false) => ({ user: { id: uid, isAdmin }, io: quietIo() }) as any

/** A handler's emits, recorded; a thunk is awaited. */
function emitRecorder() {
	const events: Array<{ event: string; payload: any }> = []
	const pending: Promise<void>[] = []
	const emitRec = (event: string, data: any) => {
		pending.push(
			(async () => {
				events.push({ event, payload: typeof data === "function" ? await data() : data })
			})()
		)
	}
	return { emitRec, events, settled: () => Promise.all(pending) }
}

async function settle() {
	await (await import("$lib/server/pipelines/runtime/sessionEvents")).settleSessionEvents()
}

beforeAll(async () => {
	vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true, now: new Date("2026-11-20T10:00:00Z") })
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-d2-w5-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "w5-owner")).id
	guestId = (await createTestUser(db, "w5-guest")).id
	const [admin] = await db
		.insert(schema.users)
		.values({ username: "w5-admin", isAdmin: true } as any)
		.returning()
	adminId = admin!.id
	const [textConn] = await db.insert(schema.connections).values({ name: "Text", type: "openai", baseUrl: "http://text/v1" }).returning()
	const { ensureConnectionModel } = await import("$lib/server/connections/models")
	const modelId = (await ensureConnectionModel(db, textConn!.id, "w5-7b"))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "W5 sampling",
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
	const [preset] = await db.select().from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, "core-story-living"))
	storyPresetId = preset!.id
}, 180_000)

afterAll(async () => {
	vi.useRealTimers()
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

let seq = 0
/** A copy of the Story (Living) preset: its own preset rows, so a change to it reaches only the sessions made on it. */
async function ownPreset(): Promise<number> {
	const [src] = await db.select().from(schema.sessionPresets).where(eq(schema.sessionPresets.id, storyPresetId))
	const { id: _id, seedKey: _s, ...rest } = src as any
	const [copy] = await db
		.insert(schema.sessionPresets)
		.values({ ...rest, name: `W5 preset ${++seq}`, isImmutable: false, isDefault: false } as any)
		.returning()
	return copy!.id
}

interface World {
	sessionId: number
	userId: number
	isAdmin: boolean
	presetId: number
	bookId: number
	sceneId: number
}

/** A Story session of `who` on `presetId` with its book attached, the guest joined, two lines and one closed scene over them. */
async function world(who: { id: number; isAdmin: boolean }, presetId = storyPresetId): Promise<World> {
	const [book] = await db.insert(schema.lorebooks).values({ userId: who.id, name: `Book ${++seq}` }).returning()
	const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsCreateHandler.handler(
		fakeSocket(who.id, who.isAdmin),
		{ session: { name: `W5 ${++seq}`, presetId, lorebookId: book!.id }, characterIds: [], personaIds: [], characterPositions: {}, tags: [] } as any,
		() => {}
	)
	expect(res?.error, res?.error).toBeUndefined()
	await settle()
	const sessionId = res.session.id as number
	await db.insert(schema.sessionGuests).values({ sessionId, userId: guestId, isPlayer: false })
	const { insertLegacy } = await import("$lib/server/messages/store")
	const line = async (content: string) =>
		(await insertLegacy(db as any, { sessionId, role: "user", userId: who.id, content, channel: "main" } as any)).id
	const first = await line("We stop at the mill.")
	const second = await line("We walk on.")
	const [scene] = await db
		.insert(schema.scenes)
		.values({ sessionId, lorebookId: book!.id, channel: "main", openedAtMessageId: first, closedAtMessageId: second, name: "Scene 1" } as any)
		.returning()
	return { sessionId, userId: who.id, isAdmin: who.isAdmin, presetId, bookId: book!.id, sceneId: scene!.id }
}

const asDb = () => db as unknown as Db

type Kind = "scene" | "world" | "character" | "close-out"
const KINDS: readonly Kind[] = ["scene", "world", "character", "close-out"]
const actionKeyOf = (k: Kind) => (k === "close-out" ? "close-out" : `summarize-${k}`)

/** Where the candidates on action `key` sit in the three lists. */
async function placesOf(sessionId: number, key: string) {
	const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const { parseActionIdentity } = await import("@serene-pub/sdk")
	const r = (await effectiveRegistrations(asDb(), sessionId))!
	const on = (list: readonly any[]) =>
		list.filter((x) => x.trigger.family === "action" && parseActionIdentity(x.trigger.action)?.key === key)
	return { effective: on(r.effective), offered: on(r.offered), defaults: on(r.defaults) }
}

async function keyOf(sessionId: number, key: string): Promise<{ key: string; identity: string }> {
	const hit = (await placesOf(sessionId, key)).effective[0]!
	return { key: hit.key, identity: hit.trigger.action }
}

type Form = "session-dropped" | "preset-dropped" | "preset-mode-off" | "session-mode-off"
const FORMS: readonly Form[] = ["session-dropped", "preset-dropped", "preset-mode-off", "session-mode-off"]
/** The state each form answers. */
const BY: Record<Form, "session" | "preset" | "mode"> = {
	"session-dropped": "session",
	"preset-dropped": "preset",
	"preset-mode-off": "mode",
	"session-mode-off": "mode"
}

/** Write `form` for each of `kinds`, the way its layer stores it: a drop row as `setSessionFunction` writes one (reset-is-delete aside), a change row carrying `mode`. */
async function switchOff(form: Form, w: World, kinds: readonly Kind[] = KINDS) {
	const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
	const { rowOfDrop, scopeColumns } = await import("$lib/server/pipelines/registrations/rows")
	for (const kind of kinds) {
		const { key, identity } = await keyOf(w.sessionId, actionKeyOf(kind))
		if (form === "session-dropped")
			await upsertRow(asDb(), { ...rowOfDrop(key, { kind: "session", sessionId: w.sessionId }, "owner"), triggerRef: identity })
		else if (form === "preset-dropped") await upsertRow(asDb(), rowOfDrop(key, { kind: "preset", presetId: w.presetId }, "admin"))
		else {
			const scope =
				form === "preset-mode-off"
					? ({ kind: "preset", presetId: w.presetId } as const)
					: ({ kind: "session", sessionId: w.sessionId } as const)
			await upsertRow(asDb(), {
				...scopeColumns(scope),
				key,
				triggerFamily: null,
				triggerRef: null,
				cadenceOptions: null,
				specSlug: null,
				mode: "off",
				dropped: false,
				origin: "admin"
			} as any)
		}
	}
}

/** A handler's refusal sentence (the throw), or null when it did not refuse. */
async function refusal(run: () => Promise<unknown>): Promise<string | null> {
	try {
		await run()
		return null
	} catch (e) {
		return e instanceof Error ? e.message : String(e)
	}
}

/** Waits until nothing of `userId`'s is running: no `running` scene and no scene or summarize activity, three polls in a row. */
async function quiesce(userId: number) {
	const { activityStore } = await import("$lib/server/utils/activityStore")
	const started = Date.now()
	let stable = 0
	while (stable < 3) {
		await settle()
		const running = await db.select({ id: schema.scenes.id }).from(schema.scenes).where(eq(schema.scenes.summaryStatus, "running"))
		const open = activityStore
			.getFor(userId, false)
			.filter((a) => (a.kind === "scene_summarize" || a.kind === "session_summarize") && (a as any).status === "running")
		stable = running.length || open.length ? 0 : stable + 1
		if (Date.now() - started > 60_000) throw new Error("did not go quiet in 60 s")
		await new Promise((r) => setTimeout(r, 30))
	}
}

async function activitiesOf(userId: number, sessionId: number, sceneId?: number) {
	const { activityStore } = await import("$lib/server/utils/activityStore")
	return activityStore
		.getFor(userId, false)
		.filter(
			(a: any) =>
				(a.kind === "session_summarize" && a.sessionId === sessionId) ||
				(sceneId != null && a.kind === "scene_summarize" && a.sceneId === sceneId)
		)
}

async function runsOf(sessionId: number) {
	return db.select({ slug: schema.pipelineRuns.specSlug }).from(schema.pipelineRuns).where(eq(schema.pipelineRuns.sessionId, sessionId))
}

async function summaryStatusOf(sceneId: number) {
	const [row] = await db.select({ s: schema.scenes.summaryStatus }).from(schema.scenes).where(eq(schema.scenes.id, sceneId))
	return row?.s ?? null
}

const STORY_SCENE_SPEC = "core:spec/story-summarize-scene"

/* ── Step 0: the stored forms, as they stand ─────────────────────────── */

describe("Step 0 — where a switched-off summarizer is stored and what the readers answer", () => {
	it("no listing offers the summarize actions, so a session's own switch refuses them", async () => {
		const w = await world({ id: ownerId, isAdmin: false })
		const { setSessionFunction, listSessionFunctions } = await import("$lib/server/pipelines/entities/sessionGenres")
		for (const action of ["summarize-scene", "summarize-world", "summarize-character", "close-out"]) {
			const r = await setSessionFunction(asDb(), w.sessionId, "core:genre/story", action, false, { userId: ownerId, isAdmin: false })
			expect(r.ok, action).toBe(false)
		}
		const listed = (await listSessionFunctions(asDb(), w.sessionId, "core:genre/story", ownerId)).map((f) => f.key)
		for (const k of KINDS) expect(listed).not.toContain(actionKeyOf(k))
	})

	for (const form of FORMS) {
		it(`${form}: where each action lands, and what summaryRegistrationOf and resolveSummarizeSceneSpec answer`, async () => {
			const w = await world({ id: ownerId, isAdmin: false }, await ownPreset())
			for (const k of KINDS) {
				const live = await placesOf(w.sessionId, actionKeyOf(k))
				expect(live.effective.length, k).toBe(1)
				expect(live.offered.length, k).toBe(1)
				expect(live.defaults.length, k).toBe(1)
			}
			await switchOff(form, w)
			const { summaryRegistrationOf } = await import("./summaryRegistration")
			const { resolveSummarizeSceneSpec } = await import("$lib/server/scenes/liveScenes")
			const dropped = form === "session-dropped" || form === "preset-dropped"
			for (const k of KINDS) {
				const where = await placesOf(w.sessionId, actionKeyOf(k))
				const found = await summaryRegistrationOf(asDb(), w.sessionId, k)
				if (dropped) {
					expect(where.effective, `${form} ${k} effective`).toEqual([])
					expect(where.offered.length, `${form} ${k} offered`).toBe(form === "session-dropped" ? 1 : 0)
					expect(where.defaults.length, `${form} ${k} defaults`).toBe(1)
					expect(found, `${form} ${k} reader`).toBeNull()
				} else {
					expect(where.effective.map((x: any) => x.mode), `${form} ${k} effective`).toEqual(["off"])
					expect(where.offered.length).toBe(1)
					expect(where.defaults.length).toBe(1)
					// A switched-off summarize registration is still found; a switched-off close-out is not.
					if (k === "close-out") expect(found).toBeNull()
					else expect(found?.spec, `${form} ${k} reader`).toBeTruthy()
				}
			}
			// The scene spec falls through to the genre's declared one in every form.
			expect((await resolveSummarizeSceneSpec(asDb(), w.sessionId)).specId).toBe(STORY_SCENE_SPEC)
		})
	}
})

/* ── The state reader over the stored forms ──────────────────────────── */

describe("summaryRegistrationStateOf over the stored forms", () => {
	for (const form of FORMS) {
		it(`${form}: every summarizer reads switched off by ${BY[form]}`, async () => {
			const w = await world({ id: ownerId, isAdmin: false }, await ownPreset())
			const { summaryRegistrationStateOf } = await import("./summaryRegistration")
			for (const k of KINDS) expect((await summaryRegistrationStateOf(asDb(), w.sessionId, k)).state).toBe("found")
			await switchOff(form, w)
			for (const k of KINDS)
				expect(await summaryRegistrationStateOf(asDb(), w.sessionId, k), `${form} ${k}`).toEqual({ state: "switchedOff", by: BY[form] })
		})
	}

	it("one summarizer off leaves the others found; a session with no genre registration reads none", async () => {
		const w = await world({ id: ownerId, isAdmin: false }, await ownPreset())
		const { summaryRegistrationStateOf } = await import("./summaryRegistration")
		await switchOff("preset-dropped", w, ["world"])
		expect((await summaryRegistrationStateOf(asDb(), w.sessionId, "world")).state).toBe("switchedOff")
		for (const k of ["scene", "character", "close-out"] as const)
			expect((await summaryRegistrationStateOf(asDb(), w.sessionId, k)).state, k).toBe("found")
		expect(await summaryRegistrationStateOf(asDb(), 999_999, "world")).toEqual({ state: "none" })
	})
})

/* ── The presses ─────────────────────────────────────────────────────── */

describe("a switched-off summarizer refuses the press, before anything starts", () => {
	for (const form of FORMS) {
		it(`${form}: Summarize world and character, scenes:process, Summarize all and Close out refuse in words`, async () => {
			const { SUMMARIZER_OFF } = await import("./summaryRegistration")
			const { sessionsSummarizeHandler } = await import("$lib/server/sockets/summarize")
			const { sceneProcessHandler, sceneProcessAllHandler } = await import("$lib/server/sockets/scenes")
			const { sessionsCloseOutHandler } = await import("$lib/server/sockets/sessionArchive")
			const w = await world({ id: ownerId, isAdmin: false }, await ownPreset())
			await switchOff(form, w)
			const runsBefore = (await runsOf(w.sessionId)).length
			const statusBefore = await summaryStatusOf(w.sceneId)
			const owner = fakeSocket(ownerId)
			const rec = emitRecorder()

			for (const loreType of ["world", "character"] as const)
				expect(
					await refusal(() =>
						sessionsSummarizeHandler.handler(owner, { sessionId: w.sessionId, messageIds: "all", loreType } as any, rec.emitRec)
					),
					loreType
				).toBe(SUMMARIZER_OFF.short[loreType])
			expect(
				await refusal(() => sceneProcessHandler.handler(owner, { sceneId: w.sceneId } as any, rec.emitRec))
			).toBe(SUMMARIZER_OFF.short.scene)
			expect(
				await refusal(() => sceneProcessAllHandler.handler(owner, { sessionId: w.sessionId } as any, rec.emitRec))
			).toBe(SUMMARIZER_OFF.short.scene)
			expect(
				await refusal(() => sessionsCloseOutHandler.handler(owner, { sessionId: w.sessionId } as any, rec.emitRec))
			).toBe(SUMMARIZER_OFF.short["close-out"])
			await rec.settled()

			// Nothing started: no card, no run, no status change, nothing queued, no reply.
			await quiesce(ownerId)
			expect(await activitiesOf(ownerId, w.sessionId, w.sceneId)).toEqual([])
			expect((await runsOf(w.sessionId)).length).toBe(runsBefore)
			expect(await summaryStatusOf(w.sceneId)).toBe(statusBefore)
			expect(rec.events.filter((e) => e.event === "scenes:processAll" || e.event === "sessions:closeOut")).toEqual([])
			const scenes = await db.select().from(schema.scenes).where(eq(schema.scenes.sessionId, w.sessionId))
			expect(scenes.map((s) => s.id)).toEqual([w.sceneId])
		})
	}

	it("each summarizer is refused on its own: world off leaves the scene press running", async () => {
		const { sceneProcessHandler } = await import("$lib/server/sockets/scenes")
		const { sessionsSummarizeHandler } = await import("$lib/server/sockets/summarize")
		const { SUMMARIZER_OFF } = await import("./summaryRegistration")
		const w = await world({ id: ownerId, isAdmin: false }, await ownPreset())
		await switchOff("preset-dropped", w, ["world"])
		const rec = emitRecorder()
		expect(
			await refusal(() =>
				sessionsSummarizeHandler.handler(fakeSocket(ownerId), { sessionId: w.sessionId, messageIds: "all", loreType: "world" } as any, rec.emitRec)
			)
		).toBe(SUMMARIZER_OFF.short.world)
		expect(await refusal(() => sceneProcessHandler.handler(fakeSocket(ownerId), { sceneId: w.sceneId } as any, rec.emitRec))).toBeNull()
		await quiesce(ownerId)
		expect(await summaryStatusOf(w.sceneId)).not.toBe("none")
	})

	it("an administrator who owns the session reads the full sentence when a preset switched it off, the short one otherwise", async () => {
		const { SUMMARIZER_OFF } = await import("./summaryRegistration")
		const { sessionsSummarizeHandler } = await import("$lib/server/sockets/summarize")
		const { sceneProcessHandler, sceneProcessAllHandler } = await import("$lib/server/sockets/scenes")
		const { sessionsCloseOutHandler } = await import("$lib/server/sockets/sessionArchive")
		const admin = { id: adminId, isAdmin: true }
		const rec = emitRecorder()
		const press = async (w: World) => ({
			world: await refusal(() =>
				sessionsSummarizeHandler.handler(fakeSocket(adminId, true), { sessionId: w.sessionId, messageIds: "all", loreType: "world" } as any, rec.emitRec)
			),
			character: await refusal(() =>
				sessionsSummarizeHandler.handler(fakeSocket(adminId, true), { sessionId: w.sessionId, messageIds: "all", loreType: "character" } as any, rec.emitRec)
			),
			scene: await refusal(() => sceneProcessHandler.handler(fakeSocket(adminId, true), { sceneId: w.sceneId } as any, rec.emitRec)),
			all: await refusal(() => sceneProcessAllHandler.handler(fakeSocket(adminId, true), { sessionId: w.sessionId } as any, rec.emitRec)),
			closeOut: await refusal(() => sessionsCloseOutHandler.handler(fakeSocket(adminId, true), { sessionId: w.sessionId } as any, rec.emitRec))
		})
		const byPreset = await world(admin, await ownPreset())
		await switchOff("preset-dropped", byPreset)
		expect(await press(byPreset)).toEqual({
			world: SUMMARIZER_OFF.full.world,
			character: SUMMARIZER_OFF.full.character,
			scene: SUMMARIZER_OFF.full.scene,
			all: SUMMARIZER_OFF.full.scene,
			closeOut: SUMMARIZER_OFF.full["close-out"]
		})
		for (const sentence of Object.values(SUMMARIZER_OFF.full)) expect(sentence).toContain("Session presets")
		for (const form of ["session-dropped", "preset-mode-off"] as const) {
			const w = await world(admin, await ownPreset())
			await switchOff(form, w)
			expect(await press(w), form).toEqual({
				world: SUMMARIZER_OFF.short.world,
				character: SUMMARIZER_OFF.short.character,
				scene: SUMMARIZER_OFF.short.scene,
				all: SUMMARIZER_OFF.short.scene,
				closeOut: SUMMARIZER_OFF.short["close-out"]
			})
		}
	})

	it("a guest never reaches the sentence: the presses refuse them first", async () => {
		const { sessionsSummarizeHandler } = await import("$lib/server/sockets/summarize")
		const { sceneProcessHandler, sceneProcessAllHandler } = await import("$lib/server/sockets/scenes")
		const { sessionsCloseOutHandler } = await import("$lib/server/sockets/sessionArchive")
		const w = await world({ id: ownerId, isAdmin: false }, await ownPreset())
		await switchOff("preset-dropped", w)
		const rec = emitRecorder()
		const guest = fakeSocket(guestId)
		expect(
			await refusal(() => sessionsSummarizeHandler.handler(guest, { sessionId: w.sessionId, messageIds: "all", loreType: "world" } as any, rec.emitRec))
		).toBe("Session not found or access denied.")
		expect(await refusal(() => sceneProcessHandler.handler(guest, { sceneId: w.sceneId } as any, rec.emitRec))).toBe("Scene not found or access denied.")
		expect(await refusal(() => sceneProcessAllHandler.handler(guest, { sessionId: w.sessionId } as any, rec.emitRec))).toBe(
			"Only the session's owner summarizes its scenes."
		)
		const closed = await sessionsCloseOutHandler.handler(guest, { sessionId: w.sessionId } as any, rec.emitRec).catch((e: Error) => e.message)
		expect(String(closed)).not.toContain("switched off")
	})
})

describe("a summarizer that is on, and a session with none, are pressed as before", () => {
	it("on: Summarize world starts a card, Summarize all queues the scene, scenes:process runs", async () => {
		const { sessionsSummarizeHandler } = await import("$lib/server/sockets/summarize")
		const { sceneProcessHandler, sceneProcessAllHandler } = await import("$lib/server/sockets/scenes")
		const w = await world({ id: ownerId, isAdmin: false }, await ownPreset())
		const rec = emitRecorder()
		const owner = fakeSocket(ownerId)
		expect(
			await refusal(() => sessionsSummarizeHandler.handler(owner, { sessionId: w.sessionId, messageIds: "all", loreType: "world" } as any, rec.emitRec))
		).toBeNull()
		expect((await activitiesOf(ownerId, w.sessionId)).some((a: any) => a.kind === "session_summarize")).toBe(true)
		await quiesce(ownerId)
		const all: any = await sceneProcessAllHandler.handler(owner, { sessionId: w.sessionId } as any, rec.emitRec)
		expect(all.sceneIds).toEqual([w.sceneId])
		await quiesce(ownerId)
		expect(await summaryStatusOf(w.sceneId)).not.toBe("none")
		await db.update(schema.scenes).set({ summaryStatus: "none" }).where(eq(schema.scenes.id, w.sceneId))
		expect(await refusal(() => sceneProcessHandler.handler(owner, { sceneId: w.sceneId } as any, rec.emitRec))).toBeNull()
		await quiesce(ownerId)
		expect(await summaryStatusOf(w.sceneId)).not.toBe("none")
	})

	it("none: a session whose genre registers no world summary fails its run in the card's words, as before", async () => {
		const { sessionsSummarizeHandler } = await import("$lib/server/sockets/summarize")
		const { summaryRegistrationStateOf } = await import("./summaryRegistration")
		const [book] = await db.insert(schema.lorebooks).values({ userId: ownerId, name: "Bare book" }).returning()
		const [session] = await db
			.insert(schema.sessions)
			.values({ userId: ownerId, name: "Bare", lorebookId: book!.id, isGroup: false, genreId: "core:genre/standard" } as any)
			.returning()
		const { insertLegacy } = await import("$lib/server/messages/store")
		await insertLegacy(db as any, { sessionId: session!.id, role: "user", userId: ownerId, content: "one", channel: "main" } as any)
		expect(await summaryRegistrationStateOf(asDb(), session!.id, "world")).toEqual({ state: "none" })
		const rec = emitRecorder()
		await sessionsSummarizeHandler.handler(
			fakeSocket(ownerId),
			{ sessionId: session!.id, messageIds: "all", loreType: "world" } as any,
			rec.emitRec
		)
		await rec.settled()
		expect(rec.events.find((e) => e.event === "sessions:summarize:error")?.payload.error).toBe(
			"This session's genre registers no world summary."
		)
	})
})

/* ── The routine and On close: today's behaviour, unchanged ──────────── */

describe("the routine and On-close summaries read the declared spec whatever the summarizer's switch", () => {
	for (const form of FORMS) {
		it(`${form}: runSceneSummaries (no press) still runs the genre's declared scene spec`, async () => {
			const { runSceneSummaries } = await import("$lib/server/sockets/scenes")
			const { resolveSummarizeSceneSpec } = await import("$lib/server/scenes/liveScenes")
			const w = await world({ id: ownerId, isAdmin: false }, await ownPreset())
			await switchOff(form, w, ["scene"])
			expect((await resolveSummarizeSceneSpec(asDb(), w.sessionId)).specId).toBe(STORY_SCENE_SPEC)
			await runSceneSummaries([w.sceneId], ownerId, () => {})
			await quiesce(ownerId)
			expect(await summaryStatusOf(w.sceneId)).not.toBe("none")
			expect((await runsOf(w.sessionId)).some((r) => r.slug === STORY_SCENE_SPEC)).toBe(true)
		})
	}
})
