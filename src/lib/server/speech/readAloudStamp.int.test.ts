/**
 * The session payload's `speech.readAloud` stamp (spk-1, SP2): a session's Read aloud as it applies — the cascade
 * (the session's own stored value over its preset's over the genre's) and `off` where the read-aloud registration is
 * absent. `sessionReadAloudMode` is the one decision; `worthSpeaking`'s own behaviour is covered by
 * `readAloudRegistration.int.test.ts` ("a preset that drops the on-settle registration", "a genre that registers it
 * reads a settled reply aloud") and `onMessageSettled.int.test.ts`, which this change leaves unchanged.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { releaseDataDir, type TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

let db: TestDb
let dataDir: string
let userId: number

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	db = await createTestDb()
	return { db, dbReady: Promise.resolve() }
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))

const STORY = "core:genre/story"
const ON_SETTLE_KEY = "read-aloud-on-settle"

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-spk-1-stamp-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
	const [user] = await db.insert(schema.users).values({ username: "spk-1-stamp", isAdmin: false }).returning()
	userId = user!.id
	await db.insert(schema.systemSettings).values({ id: 1 }).onConflictDoNothing()
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

let presetSeq = 0
/** A copy of the Story (Living) preset with its own settings, so a change reaches only sessions made on it. */
async function storyPreset(settings: Record<string, unknown>): Promise<number> {
	const [src] = await db.select().from(schema.sessionPresets).where(eq(schema.sessionPresets.seedKey, "core-story-living"))
	const { id: _id, seedKey: _s, ...rest } = src as any
	const [copy] = await db
		.insert(schema.sessionPresets)
		.values({
			...rest,
			settings: { ...(rest.settings ?? {}), ...settings },
			name: `spk-1 preset ${++presetSeq}`,
			isImmutable: false,
			isDefault: false
		} as any)
		.returning()
	return copy!.id
}

async function storySession(over: { presetId?: number; genreFields?: Record<string, unknown> } = {}): Promise<number> {
	const [s] = await db
		.insert(schema.sessions)
		.values({
			userId,
			isGroup: false,
			genreId: STORY,
			genreFields: over.genreFields ?? {},
			...(over.presetId != null ? { presetId: over.presetId } : {})
		} as any)
		.returning()
	return s!.id
}

const stampOf = async (sessionId: number) => {
	const { sessionsGetHandler } = await import("$lib/server/sockets/sessions")
	const res: any = await sessionsGetHandler.handler(
		{ user: { id: userId, isAdmin: false }, io: { to: () => ({ emit: () => {} }) } } as any,
		{ id: sessionId } as any,
		() => {}
	)
	return res.session.speech.readAloud as string
}

/** The statements `work` sent to the database. */
async function statementsOf(work: () => Promise<unknown>): Promise<string[]> {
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

describe("sessions:get carries the Read aloud that applies", () => {
	it("a session storing none, under a preset whose value is Play: play", async () => {
		const presetId = await storyPreset({ speechReadAloud: "play" })
		expect(await stampOf(await storySession({ presetId }))).toBe("play")
	})

	it("the session's own stored 'make' wins over the preset's Play", async () => {
		const presetId = await storyPreset({ speechReadAloud: "play" })
		expect(await stampOf(await storySession({ presetId, genreFields: { speechReadAloud: "make" } }))).toBe("make")
	})

	it("an own stored 'off' is off, and the registrations are not read", async () => {
		const sid = await storySession({ genreFields: { speechReadAloud: "off" } })
		const { sessionReadAloudMode } = await import("$lib/server/pipelines/registrations/readAloudRegistration")
		const sql = await statementsOf(() => sessionReadAloudMode(db as unknown as Db, sid))
		expect(await sessionReadAloudMode(db as unknown as Db, sid)).toBe("off")
		expect(sql.filter((s) => /primary_ruleset/i.test(s))).toEqual([])
	})

	it("a preset that drops read-aloud-on-settle: off, whatever the value", async () => {
		const presetId = await storyPreset({ speechReadAloud: "play" })
		const sid = await storySession({ presetId })
		const { effectiveRegistrations, invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const { parseActionIdentity } = await import("@serene-pub/sdk")
		const resolved = (await effectiveRegistrations(db as unknown as Db, sid))!
		const hit = resolved.effective.find(
			(x) => x.trigger.family === "action" && parseActionIdentity((x.trigger as any).action)?.key === ON_SETTLE_KEY
		)!
		const { upsertRow } = await import("$lib/server/pipelines/registrations/write")
		const { rowOfDrop } = await import("$lib/server/pipelines/registrations/rows")
		await upsertRow(db as unknown as Db, rowOfDrop(hit.key, { kind: "preset", presetId }, "admin"))
		invalidateRegistrations()
		expect(await stampOf(sid)).toBe("off")
	})

	it("reports what the stamp costs in statements", async () => {
		const sid = await storySession({ genreFields: { speechReadAloud: "play" } })
		const { sessionReadAloudMode } = await import("$lib/server/pipelines/registrations/readAloudRegistration")
		const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		invalidateRegistrations()
		const cold = await statementsOf(() => sessionReadAloudMode(db as unknown as Db, sid))
		const warm = await statementsOf(() => sessionReadAloudMode(db as unknown as Db, sid))
		console.log(`[spk-1] sessionReadAloudMode statements: cold ${cold.length}, warm ${warm.length}`)
		expect(warm.length).toBeLessThanOrEqual(cold.length)
	})
})
