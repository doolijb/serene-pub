/**
 * A preset's default mark (programme 2.3, TC1): a preset's `change { key,
 * default: true }` is stored and read back, replaces the genre's mark for a
 * session on the preset, and never reaches a session row; the preset door
 * judges a runs-one event whole.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import {
	coreEvents,
	eventIdOf,
	genre,
	register,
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

const ASK = eventIdOf(coreEvents.turnOrderAsked)
const GENRE = "tc1d:genre/marked"

let db: TestDb
let dataDir: string
let userId: number
let optA: RegistrationDecl
let optB: RegistrationDecl

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-preset-default-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	userId = (await createTestUser(db, "preset-default")).id

	const { publishedSpecs } = await import("$lib/server/pipelines/registrations/resolve")
	const slugs = (await db.select({ slug: schema.pipelineSpecs.slug }).from(schema.pipelineSpecs)).map((r) => r.slug)
	const [slugA, slugB] = [...(await publishedSpecs(db as any, slugs))].sort()
	if (!slugA || !slugB) throw new Error("two published specs are needed")
	optA = register(coreEvents.turnOrderAsked, use(slugA), { label: "A", default: true }) as RegistrationDecl
	optB = register(coreEvents.turnOrderAsked, use(slugB), { label: "B" }) as RegistrationDecl

	withGenreDefaults(genre(GENRE, { name: "Marked", family: "story", events: {} } as any), {
		registrations: [optA, optB]
	})
	const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
	await db
		.insert(schema.registrations)
		.values([optA, optB].map((d) => rowOfDecl(d, { kind: "genre", genreId: GENRE }, "genre")) as any)
})

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

async function presetMarking(name: string, changes: any): Promise<number> {
	const [p] = await db
		.insert(schema.sessionPresets)
		.values({ name, genreId: GENRE, bindings: {}, enabled: true, isDefault: false, isImmutable: false } as any)
		.returning()
	const { writePresetChanges } = await import("$lib/server/pipelines/registrations/presetRows")
	await writePresetChanges(db as any, p!.id, changes)
	return p!.id
}

async function sessionOn(presetId: number, stored: string | null = null): Promise<number> {
	const [s] = await db
		.insert(schema.sessions)
		.values({
			userId,
			isGroup: false,
			genreId: GENRE,
			presetId,
			...(stored ? { turnOrderOption: stored } : {})
		} as any)
		.returning()
	return s!.id
}

describe("a preset's default mark", () => {
	it("a change's default survives the save and the read", async () => {
		const id = await presetMarking("marks B", { change: [{ key: optB.key, default: true }] })
		const { presetChangesOfPreset } = await import("$lib/server/pipelines/registrations/presetRows")
		const read = await presetChangesOfPreset(db as any, id)
		expect(read.change).toEqual([{ key: optB.key, default: true }])
	})

	it("normalizePresetChanges keeps a change's default", async () => {
		const { normalizePresetChanges } = await import("$lib/server/pipelines/registrations/presetRows")
		const out = normalizePresetChanges({ change: [{ key: optB.key, default: true }] })
		expect(out.ok && out.changes.change).toEqual([{ key: optB.key, default: true }])
	})

	it("the preset's mark replaces the genre's, and a stored option still wins", async () => {
		const id = await presetMarking("marks B again", { change: [{ key: optB.key, default: true }] })
		const { registrationsOn } = await import("$lib/server/pipelines/registrations/resolve")
		const bare = await registrationsOn(db as any, await sessionOn(id), ASK)
		expect(bare.run.map((r) => r.key)).toEqual([optB.key])
		const chosen = await registrationsOn(db as any, await sessionOn(id, optA.key), ASK)
		expect(chosen.run.map((r) => r.key)).toEqual([optA.key])
	})

	it("a session row never carries the mark", async () => {
		const { rowOfDecl, rowOfChange } = await import("$lib/server/pipelines/registrations/rows")
		const scope = { kind: "session" as const, sessionId: 1 }
		expect(rowOfDecl({ ...optA, default: true } as RegistrationDecl, scope, "owner").isDefault).toBe(false)
		expect(rowOfChange({ key: optA.key, default: true }, scope, "owner").isDefault).toBe(false)
		expect(rowOfDecl(optA, { kind: "genre", genreId: GENRE }, "genre").isDefault).toBe(true)
	})

	it("the door is not given a false 'none marked' for a preset that touches one option", async () => {
		const { presetChangesRefusal } = await import("$lib/server/pipelines/registrations/presetRows")
		const marks = { change: [{ key: optB.key, default: true as const }] }
		// The test genre's pipelines are arbitrary, so the door may name a fit
		// finding; it must never name the default mark.
		const noMark = /default|marked/i
		expect((await presetChangesRefusal(db as any, { genreId: GENRE, name: "marks" }, marks)) ?? "").not.toMatch(noMark)
		const touchesB = { change: [{ key: optB.key, label: "Bee" }] }
		expect((await presetChangesRefusal(db as any, { genreId: GENRE, name: "touches" }, touchesB)) ?? "").not.toMatch(noMark)
	})
})
