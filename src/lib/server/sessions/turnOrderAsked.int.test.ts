/**
 * The turn-order ask (programme 2.3, TC2, TN1): core raises `turn-order-asked`
 * after an event that can change whose turn it is, and exactly one registration
 * on it runs — the session's stored choice, else the default. A session of a
 * genre that registers none raises nothing.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import {
	coreEvents,
	eventIdOf,
	genre,
	register,
	sessionEvents,
	use,
	withGenreDefaults,
	type RegistrationDecl
} from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, dbReady: Promise.resolve() }
})

const calls: Array<{ specId: string; key: string | undefined; meta: unknown; event: unknown; payload: any }> = []
vi.mock("$lib/server/pipelines/runtime/runTurn", async (orig) => ({
	...(await orig<typeof import("$lib/server/pipelines/runtime/runTurn")>()),
	runSpec: vi.fn(async (req: any) => {
		calls.push({
			specId: req.specId,
			key: req.registration?.key,
			meta: req.meta,
			event: req.input?.event,
			payload: req.input?.payload
		})
		return { runId: req.runId ?? "run", specId: req.specId, outcome: "ok" }
	})
}))

const ASK = eventIdOf(coreEvents.turnOrderAsked)
const ASKED_GENRE = "tc1b:genre/asked"
const QUIET_GENRE = "tc1b:genre/quiet"
const NO_DEFAULT_GENRE = "tc1d:genre/no-default"
const GATED_GENRE = "tc1d:genre/gated"

let db: TestDb
let dataDir: string
let userId: number
let optA: RegistrationDecl
let optB: RegistrationDecl

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-turn-order-asked-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	userId = (await createTestUser(db, "turn-order-asked")).id

	const { publishedSpecs } = await import("$lib/server/pipelines/registrations/resolve")
	const slugs = (await db.select({ slug: schema.pipelineSpecs.slug }).from(schema.pipelineSpecs)).map((r) => r.slug)
	const published = [...(await publishedSpecs(db as any, slugs))].sort()
	const [slugA, slugB] = published
	if (!slugA || !slugB) throw new Error("two published specs are needed")
	optA = register(coreEvents.turnOrderAsked, use(slugA), { label: "A", default: true }) as RegistrationDecl
	optB = register(coreEvents.turnOrderAsked, use(slugB), { label: "B" }) as RegistrationDecl

	withGenreDefaults(genre(ASKED_GENRE, { name: "Asked", family: "story", events: {} } as any), {
		registrations: [optA, optB]
	})
	genre(QUIET_GENRE, { name: "Quiet", family: "story", events: {} } as any)
	const gate = { on: "session.fields.nope", equals: "x" } as any
	const noDefaultA = register(coreEvents.turnOrderAsked, use(slugA), { label: "A" }) as RegistrationDecl
	const noDefaultB = register(coreEvents.turnOrderAsked, use(slugB), { label: "B" }) as RegistrationDecl
	const gatedA = register(coreEvents.turnOrderAsked, use(slugA), { label: "A", default: true, when: gate }) as RegistrationDecl
	const gatedB = register(coreEvents.turnOrderAsked, use(slugB), { label: "B" }) as RegistrationDecl
	withGenreDefaults(genre(NO_DEFAULT_GENRE, { name: "No default", family: "story", events: {} } as any), {
		registrations: [noDefaultA, noDefaultB]
	})
	withGenreDefaults(genre(GATED_GENRE, { name: "Gated", family: "story", events: {} } as any), {
		registrations: [gatedA, gatedB]
	})
	const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
	await db.insert(schema.registrations).values([
		...[optA, optB].map((d) => rowOfDecl(d, { kind: "genre", genreId: ASKED_GENRE }, "genre")),
		...[noDefaultA, noDefaultB].map((d) => rowOfDecl(d, { kind: "genre", genreId: NO_DEFAULT_GENRE }, "genre")),
		...[gatedA, gatedB].map((d) => rowOfDecl(d, { kind: "genre", genreId: GATED_GENRE }, "genre"))
	] as any)
})

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

async function sessionOf(genreId: string, stored: string | null = null): Promise<number> {
	const [s] = await db
		.insert(schema.sessions)
		.values({ userId, isGroup: false, genreId, ...(stored ? { turnOrderOption: stored } : {}) } as any)
		.returning()
	return s!.id
}

/** A line landed, as its own writer would say it; the calls the emit made. */
async function landLine(
	sessionId: number,
	event: string = sessionEvents.messageCompleted,
	extra: Record<string, unknown> = {}
) {
	calls.length = 0
	const { emitSessionEvent, settleSessionEvents } = await import("$lib/server/pipelines/runtime/sessionEvents")
	await emitSessionEvent(db as any, {
		sessionId,
		userId,
		event,
		payload: { cause: { kind: "user", userId }, ...extra } as any,
		wait: true
	})
	await settleSessionEvents(sessionId)
	return calls.filter((c) => c.key === optA.key || c.key === optB.key)
}

describe("the turn-order ask", () => {
	it("exactly one registration on the ask runs", async () => {
		const ran = await landLine(await sessionOf(ASKED_GENRE))
		expect(ran).toHaveLength(1)
		expect(ran[0]!.event).toBe(ASK)
	})

	it("the default runs when the session stored none", async () => {
		const ran = await landLine(await sessionOf(ASKED_GENRE))
		expect(ran.map((c) => c.key)).toEqual([optA.key])
	})

	it("the stored key runs", async () => {
		const id = await sessionOf(ASKED_GENRE)
		await db.update(schema.sessions).set({ turnOrderOption: optB.key }).where(eq(schema.sessions.id, id))
		const ran = await landLine(id)
		expect(ran.map((c) => c.key)).toEqual([optB.key])
	})

	it("a genre that registers none on the ask never raises it", async () => {
		const ran = await landLine(await sessionOf(QUIET_GENRE))
		expect(ran).toEqual([])
		expect(calls.some((c) => c.event === ASK)).toBe(false)
	})

	it("a stored key that no longer exists runs the default and the run says so", async () => {
		const ran = await landLine(await sessionOf(ASKED_GENRE, "gone→nowhere"))
		expect(ran.map((c) => c.key)).toEqual([optA.key])
		expect((ran[0]!.meta as any).turnOrderOption).toEqual({ via: "default", missing: "gone→nowhere" })
	})

	const receiptsOf = async (sessionId: number) =>
		(
			await db
				.select({ haltReason: schema.pipelineRuns.haltReason, outcome: schema.pipelineRuns.outcome })
				.from(schema.pipelineRuns)
				.where(eq(schema.pipelineRuns.sessionId, sessionId))
		).filter((r) => String(r.haltReason ?? "").startsWith("nothing ran on"))

	it("options with none marked default and nothing stored run nothing, and one receipt says so", async () => {
		const id = await sessionOf(NO_DEFAULT_GENRE)
		await landLine(id)
		expect(calls.some((c) => c.event === ASK)).toBe(false)
		const receipts = await receiptsOf(id)
		expect(receipts).toHaveLength(1)
		expect(receipts[0]!.outcome).toBe("halt")
		expect(receipts[0]!.haltReason).toContain("no option is marked default")
	})

	it("a stored key that is gone with none marked default runs nothing, and the receipt says it is gone", async () => {
		const id = await sessionOf(NO_DEFAULT_GENRE, "gone→nowhere")
		await landLine(id)
		expect(calls.some((c) => c.event === ASK)).toBe(false)
		const receipts = await receiptsOf(id)
		expect(receipts).toHaveLength(1)
		expect(receipts[0]!.haltReason).toContain("the stored option 'gone→nowhere' is gone and none is marked default")
	})

	it("a chosen option whose when does not hold runs nothing, writes no receipt, and the other does not stand in", async () => {
		const id = await sessionOf(GATED_GENRE)
		await landLine(id)
		expect(calls.some((c) => c.event === ASK)).toBe(false)
		expect(await receiptsOf(id)).toEqual([])
	})

	it("the ask carries the lineage of the event that raised it", async () => {
		const id = await sessionOf(ASKED_GENRE)
		await landLine(id, sessionEvents.messageCompleted, { lineage: { rootRunId: "r1" } })
		const ask = calls.find((c) => c.event === ASK)
		expect(ask?.payload.lineage).toEqual({ rootRunId: "r1" })
	})
})
