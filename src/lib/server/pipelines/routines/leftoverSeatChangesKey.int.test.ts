/**
 * A stored genre whose shape still carries `turnSeatChanges` loads and behaves
 * as a genre without it; a second boot changes nothing (owner CP7 2026-11-20).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, asc, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { insertCastMember } from "$lib/server/characters/versions"
import { insertLegacy } from "$lib/server/messages/store"
import { recordSessionChange } from "$lib/server/messages/sessionChanges"
import { announceSeatChanges, seatCast } from "$lib/server/sessions/seats"
import { sessionEvents } from "@serene-pub/sdk"
import { noteLineLanded } from "./moments"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let db: TestDb
let dataDir: string
let n = 0

const turnEnded = vi.hoisted(() => [] as Array<Record<string, any>>)

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import(
		"$lib/server/utils/testDb"
	)
	return {
		...testDbModule(await createTestDb()),
		getCryptoSecretKey: () => "leftover-seats-secret"
	}
})
// Only `turn-ended` is captured, not dispatched.
vi.mock(
	"$lib/server/pipelines/runtime/sessionEvents",
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import("$lib/server/pipelines/runtime/sessionEvents")
			>()
		return {
			...actual,
			emitSessionEvent: async (d: any, opts: any) => {
				if (opts.event === "core:event/turn-ended@1") {
					turnEnded.push(opts.payload)
					return
				}
				return actual.emitSessionEvent(d, opts)
			}
		}
	}
)
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))
vi.mock("$lib/server/embedding/vectorizationQueue", () => ({
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {},
	autoEnqueueLorebook: async () => {},
	autoEnqueueCharacter: async () => {}
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-leftover-seats-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import(
		"$lib/server/pipelines/boot/bootstrap"
	)
	await bootstrapPipelines(db as any)
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const asDb = (d: unknown) => d as Db
const io = { to: () => ({ emit: () => {} }) } as never

async function world() {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const user = await createTestUser(db, `leftover-seats-${++n}`)
	const [book] = await db
		.insert(schema.lorebooks)
		.values({ userId: user.id, name: `Book ${n}` } as any)
		.returning()
	const [session] = await db
		.insert(schema.sessions)
		.values({
			userId: user.id,
			isGroup: false,
			name: `Run ${n}`,
			lorebookId: book!.id
		})
		.returning()
	return { userId: user.id, bookId: book!.id, sessionId: session!.id }
}

type World = Awaited<ReturnType<typeof world>>

async function bareMember(w: World, name: string) {
	const { member } = await insertCastMember(db, {
		lorebookId: w.bookId,
		binding: `{{char:${name}-${++n}}}`,
		characterId: null,
		name,
		ownName: name
	})
	return member
}

/** A line lands the real way: the row, then its `message-completed` on the ledger. */
async function land(w: World) {
	const row = await insertLegacy(asDb(db), {
		sessionId: w.sessionId,
		role: "assistant",
		userId: w.userId,
		content: `Line ${++n}`,
		channel: "main"
	} as any)
	await recordSessionChange(asDb(db), {
		event: sessionEvents.messageCompleted,
		sessionId: w.sessionId,
		messageId: row.id
	} as any)
	return row.id
}

async function castMember(w: World, castMemberId: number) {
	const r = await db.transaction(async (tx) =>
		seatCast(tx as any, {
			sessionId: w.sessionId,
			castMemberId,
			seatedBy: w.userId
		})
	)
	if (!r.ok) throw new Error("seat refused")
	await announceSeatChanges(
		asDb(db),
		io,
		{ sessionId: w.sessionId, userId: w.userId },
		r.changes
	)
	return r
}

/** The active version row that holds the genre's declaration. */
async function storedRowOf(genreId: string) {
	const rows = await db
		.select({
			versionId: schema.pipelineSpecVersions.id,
			genre: schema.pipelineSpecVersions.genre,
			inputGenre: schema.pipelineSpecVersions.inputGenre,
			slug: schema.pipelineSpecs.slug
		})
		.from(schema.pipelineSpecs)
		.innerJoin(
			schema.pipelineSpecVersions,
			and(
				eq(schema.pipelineSpecVersions.specId, schema.pipelineSpecs.id),
				eq(schema.pipelineSpecVersions.id, schema.pipelineSpecs.activeVersionId)
			)
		)
		.orderBy(asc(schema.pipelineSpecs.id))
	const direct = rows.find((r: any) => r.inputGenre === genreId && r.genre?.shape)
	if (direct) return direct
	const [reg] = await db
		.select({ specSlug: schema.registrations.specSlug })
		.from(schema.registrations)
		.where(
			and(
				eq(schema.registrations.scopeKind, "genre"),
				eq(schema.registrations.scopeRef, genreId),
				eq(schema.registrations.triggerFamily, "event"),
				eq(schema.registrations.triggerRef, sessionEvents.sessionCreated),
				eq(schema.registrations.dropped, false)
			)
		)
	return rows.find((r: any) => r.slug === reg?.specSlug && r.genre?.shape)
}

async function snapshot() {
	return db
		.select({
			id: schema.pipelineSpecVersions.id,
			genre: schema.pipelineSpecVersions.genre
		})
		.from(schema.pipelineSpecVersions)
		.orderBy(asc(schema.pipelineSpecVersions.id))
}

describe("a stored genre shape that still carries turnSeatChanges", () => {
	it("loads untouched; turn-ended is the flag-off payload; a second boot changes nothing", async () => {
		const { sessionGenreOf } = await import("$lib/server/sessions/annexFields")
		const { getSessionGenre } = await import(
			"$lib/server/pipelines/entities/sessionGenres"
		)
		const { bootstrapPipelines } = await import(
			"$lib/server/pipelines/boot/bootstrap"
		)
		const w = await world()
		const genreId = await sessionGenreOf(asDb(db), w.sessionId)
		const stored = await storedRowOf(genreId)
		expect(stored).toBeDefined()

		// (a) the row carries the key; the reader passes it through
		const genre = stored!.genre as any
		await db
			.update(schema.pipelineSpecVersions)
			.set({
				genre: { ...genre, shape: { ...genre.shape, turnSeatChanges: true } }
			} as any)
			.where(eq(schema.pipelineSpecVersions.id, stored!.versionId))
		const loaded = await getSessionGenre(asDb(db), genreId)
		expect(loaded).not.toBeNull()
		expect((loaded!.shape as any).turnSeatChanges).toBe(true)

		// (b) the payload is the flag-off payload
		await land(w)
		await castMember(w, (await bareMember(w, "Hal")).id)
		turnEnded.length = 0
		await noteLineLanded(asDb(db), {
			sessionId: w.sessionId,
			userId: w.userId,
			messageId: await land(w)
		})
		expect(turnEnded).toHaveLength(1)
		const keys = Object.keys(turnEnded[0]!).sort()
		expect(keys).not.toContain("turnSeatChanges")
		expect(keys).toEqual(
			["lane", "messageId", "sessionId", "speaker", "turn", "turnsBy"].concat(
				"round" in turnEnded[0]! ? ["round"] : []
			).sort()
		)

		// (c) a second boot changes nothing
		await bootstrapPipelines(asDb(db) as any)
		const first = await snapshot()
		await bootstrapPipelines(asDb(db) as any)
		const second = await snapshot()
		expect(second).toEqual(first)
		const after = second.find((r: any) => r.id === stored!.versionId)
		expect((after?.genre as any)?.shape?.turnSeatChanges).toBe(true)
	})
})
