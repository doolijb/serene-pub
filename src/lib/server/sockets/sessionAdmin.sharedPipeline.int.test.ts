/**
 * A core pipeline several genres register is nobody's alone: the genre
 * detail names its source genre only when one non-pub genre registers it, or
 * when the copy's source is among the registrants.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, eq, inArray } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { STORY_GENRE_ID } from "@serene-pub/core-catalog"

let testDb: TestDb
let dataDir: string
let admin: { id: number }

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "shared-pipeline-test-secret" }
})

const COPY = "acme.lab:genre/shared"
const asAdmin = () => ({ user: { id: admin.id, isAdmin: true }, io: { to: () => ({ emit: () => {} }) } }) as any

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-shared-pipeline-int-test-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb as any)
	const { syncLayoutPresets } = await import("$lib/server/db/layoutPresets")
	await syncLayoutPresets([STORY_GENRE_ID])
	await testDb.insert(schema.systemSettings).values({ id: 1 }).onConflictDoNothing()
	const { createTestUser } = await import("$lib/server/utils/testDb")
	admin = await createTestUser(testDb, "shared-pipeline-admin")
	await testDb.update(schema.users).set({ isAdmin: true }).where(eq(schema.users.id, admin.id))
}, 120_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

/** Every effective binding of a genre's default preset that answers with one pipeline. */
const bindingsOf = (res: any, slug: string) =>
	Object.values(res.effectiveBindings[res.genre.defaultPresetId] as Record<string, any>).filter(
		(b) => b.slug === slug
	)

describe("a pipeline registered by more than one genre", () => {
	test("reads as the copy's source's when the source is a registrant, and as nobody's on the source itself", async () => {
		const m = await import("$lib/server/sockets/sessionAdmin")
		const made: any = await m.sessionGenresCreate.handler(
			asAdmin(),
			{ ownerSlug: "acme.lab", name: "shared", label: "Shared", from: STORY_GENRE_ID, scope: "create" } as any,
			() => {}
		)
		expect(made.error).toBeUndefined()

		const slug = "core:spec/round-tick"
		const registrants = await testDb
			.select({ genreId: schema.registrations.scopeRef })
			.from(schema.registrations)
			.where(
				and(
					eq(schema.registrations.scopeKind, "genre"),
					eq(schema.registrations.dropped, false),
					inArray(schema.registrations.specSlug, [slug])
				)
			)
		const genres = new Set(registrants.map((r) => r.genreId).filter((g) => g !== COPY))
		expect(genres.size).toBeGreaterThan(1)
		expect(genres.has(STORY_GENRE_ID)).toBe(true)

		const copy: any = await m.sessionGenresDetail.handler(asAdmin(), { genreId: COPY }, () => {})
		const story: any = await m.sessionGenresDetail.handler(asAdmin(), { genreId: STORY_GENRE_ID }, () => {})
		const onCopy = bindingsOf(copy, slug)
		expect(onCopy.length).toBeGreaterThan(0)
		for (const b of onCopy) expect(b.sourceGenre).toBe(story.genre.name)
		for (const b of bindingsOf(story, slug)) expect(b.sourceGenre).toBeUndefined()
	}, 120_000)
})
