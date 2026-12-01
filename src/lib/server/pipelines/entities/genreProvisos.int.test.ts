/**
 * Genre provisos, read by the host: a genre that names its own fields for the rules core
 * enforces gets them enforced from those fields (A); a stored genre written before provisos
 * keeps the rules on the core spellings and is warned, and a boot changes nothing of it (B);
 * a genre that declares `provisos` and names none has none of them (C).
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { defineRuleset, genreWarnings, rulesetAttributeSlotId, sessionEvents } from "@serene-pub/sdk"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "genre-provisos-test-secret" }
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

const SHEET_LEVELS = ["as-ruled", "no-edits", "all-own", "all-any"]
const MOVE_LEVELS = ["follow-sheet", "no-moves", "own-items", "any-items"]

const A = "test:genre/provisos-other-keys"
const B = "test:genre/provisos-core-spellings"
const C = "test:genre/provisos-none-named"

const shapeA = {
	channels: ["main"],
	fields: {
		hardcore: { type: "boolean", default: true },
		strict: { type: "enum", of: SHEET_LEVELS, default: "as-ruled" },
		carry: { type: "enum", of: MOVE_LEVELS, default: "follow-sheet" },
		kit: { type: "string[]", default: [] }
	},
	provisos: {
		turnKeeping: "hardcore",
		sheetLatitude: { player: "strict" },
		itemMoveLatitude: { player: "carry" },
		toolKinds: "kit"
	}
}
const shapeB = {
	channels: ["main"],
	fields: {
		keepEveryTurn: { type: "boolean", default: true },
		playerSheetLatitude: { type: "enum", of: SHEET_LEVELS, default: "as-ruled" },
		tools: { type: "string[]", default: [] }
	}
}
const shapeC = {
	channels: ["main"],
	fields: { keepEveryTurn: { type: "boolean", default: true } },
	provisos: {}
}

/** A genre as `listSessionGenres` finds it: a published create spec version carrying the genre, locked to its id. */
async function storeGenre(genreId: string, shape: Record<string, unknown>) {
	const slug = `${genreId.replace(/[^a-z-]/g, "-")}-create`
	const [spec] = await testDb
		.insert(schema.pipelineSpecs)
		.values({ slug: `test:spec/${slug}`, name: slug } as any)
		.returning()
	const [row] = await testDb
		.insert(schema.pipelineSpecVersions)
		.values({
			specId: spec!.id,
			semver: "1.0.0",
			status: "published",
			canonicalHash: `test-${slug}`,
			inputGenre: genreId,
			inputEvent: sessionEvents.sessionCreated,
			genre: { name: { en: slug }, family: "assistant", shape }
		} as any)
		.returning()
	await testDb
		.update(schema.pipelineSpecs)
		.set({ activeVersionId: row!.id })
		.where(eq(schema.pipelineSpecs.id, spec!.id))
	return row!.id
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-genre-provisos-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb as any)
	for (const [id, shape] of [
		[A, shapeA],
		[B, shapeB],
		[C, shapeC]
	] as const)
		await storeGenre(id, shape)
}, 180_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

const R = "test:ruleset/genre-provisos@1"
defineRuleset(R, {
	name: { en: "Genre provisos" },
	attributes: [{ id: "free", name: { en: "Free" }, kind: "number", prose: "Anyone's." }]
})
const FREE = rulesetAttributeSlotId(R, "free")

let n = 0

/** A session of `genreId` holding the stored `fields`: its owner and one playing guest with a card-less seat. */
async function table(genreId: string, fields: Record<string, unknown> = {}) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const suffix = `${++n}`
	const owner = (await createTestUser(testDb, `prov-owner-${suffix}`))!
	const cara = (await createTestUser(testDb, `prov-cara-${suffix}`))!
	const [session] = await testDb
		.insert(schema.sessions)
		.values({
			userId: owner.id,
			isGroup: true,
			name: `Provisos ${suffix}`,
			genreId,
			primaryRuleset: R,
			genreFields: fields
		} as any)
		.returning()
	const sessionId = session!.id
	await testDb.insert(schema.sessionGuests).values([{ sessionId, userId: cara.id, isPlayer: true }] as any)
	const [seat] = await testDb
		.insert(schema.sessionPersonas)
		.values({ sessionId, personaId: null, userId: cara.id, seatName: "Cara" } as any)
		.returning()
	return { sessionId, owner, cara, own: { kind: "player_seat" as const, id: seat!.id } }
}

async function handEditCause(t: Awaited<ReturnType<typeof table>>) {
	const { handEditJudge } = await import("$lib/server/state/handEdits")
	const judge = await handEditJudge(testDb as any, t.sessionId, t.cara.id)
	await judge.know(t.own)
	return judge.refusal({ owner: t.own, slotId: FREE, act: "set" })?.cause ?? null
}

describe("A: a genre that names other keys", () => {
	test("keep every turn follows the field provisos.turnKeeping names", async () => {
		const { sessionKeepsEveryTurn } = await import("$lib/server/sessions/settings")
		const on = await table(A)
		expect(await sessionKeepsEveryTurn(testDb as any, on.sessionId)).toBe(true)
		const off = await table(A, { hardcore: false })
		expect(await sessionKeepsEveryTurn(testDb as any, off.sessionId)).toBe(false)
	})

	test("a player's hand edit follows the field provisos.sheetLatitude names", async () => {
		expect(await handEditCause(await table(A, { strict: "no-edits" }))).toBe("no-edits")
		expect(await handEditCause(await table(A, { strict: "all-any" }))).toBeNull()
	})

	test("the tool kinds follow the field provisos.toolKinds names", async () => {
		const { webToolsAllowed } = await import("$lib/server/pipelines/runtime/tools/webTools")
		const { writeToolsAllowed } = await import("$lib/server/pipelines/runtime/tools/writeTools")
		const t = await table(A, { kit: ["web", "lorebook-write"] })
		expect(await webToolsAllowed(testDb as any, t.sessionId)).toBe(true)
		expect((await writeToolsAllowed(testDb as any, t.sessionId)).has("write_entry")).toBe(true)
		const bare = await table(A)
		expect(await webToolsAllowed(testDb as any, bare.sessionId)).toBe(false)
		expect((await writeToolsAllowed(testDb as any, bare.sessionId)).has("write_entry")).toBe(false)
	})
})

describe("B: a genre stored without provisos, on core's spellings", () => {
	test("the rules still apply", async () => {
		const { sessionKeepsEveryTurn } = await import("$lib/server/sessions/settings")
		const { webToolsAllowed } = await import("$lib/server/pipelines/runtime/tools/webTools")
		const { writeToolsAllowed } = await import("$lib/server/pipelines/runtime/tools/writeTools")
		const off = await table(B, { keepEveryTurn: false })
		expect(await sessionKeepsEveryTurn(testDb as any, off.sessionId)).toBe(false)
		expect(await sessionKeepsEveryTurn(testDb as any, (await table(B)).sessionId)).toBe(true)
		expect(await handEditCause(await table(B, { playerSheetLatitude: "no-edits" }))).toBe("no-edits")
		const t = await table(B, { tools: ["web", "lorebook-write"] })
		expect(await webToolsAllowed(testDb as any, t.sessionId)).toBe(true)
		expect((await writeToolsAllowed(testDb as any, t.sessionId)).has("write_entry")).toBe(true)
	})

	test("the genre is warned that provisos names no field for them", () => {
		const warnings = genreWarnings({ id: B, shape: shapeB as never })
		expect(warnings.some((w) => w.includes("'keepEveryTurn'") && w.includes("provisos names no field for it"))).toBe(true)
		expect(warnings.some((w) => w.includes("'tools'") && w.includes("provisos names no field for it"))).toBe(true)
	})

	test("a boot twice changes nothing of its stored row, and writes no data-upgrade note", async () => {
		const snapshot = async () => {
			const [row] = await testDb
				.select({
					id: schema.pipelineSpecVersions.id,
					canonicalHash: schema.pipelineSpecVersions.canonicalHash,
					genre: schema.pipelineSpecVersions.genre
				})
				.from(schema.pipelineSpecVersions)
				.where(eq(schema.pipelineSpecVersions.inputGenre, B))
			return row
		}
		const notes = async () =>
			(
				await testDb
					.select({ id: schema.adminLogbook.id })
					.from(schema.adminLogbook)
					.where(eq(schema.adminLogbook.objectType, "data-upgrade"))
			).length
		const before = await snapshot()
		const notesBefore = await notes()
		const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
		await bootstrapPipelines(testDb as any)
		await bootstrapPipelines(testDb as any)
		const after = await snapshot()
		expect(after!.id).toBe(before!.id)
		expect(after!.canonicalHash).toBe(before!.canonicalHash)
		expect(after!.genre).toEqual(before!.genre)
		expect((after!.genre as any).shape.provisos).toBeUndefined()
		expect(await notes()).toBe(notesBefore)
	})
})

describe("C: a genre that declares provisos and names none", () => {
	test("it has no Keep every turn, whatever its fields are spelled", async () => {
		const { sessionKeepsEveryTurn } = await import("$lib/server/sessions/settings")
		for (const fields of [{}, { keepEveryTurn: true }, { keepEveryTurn: false }]) {
			const t = await table(C, fields)
			expect(await sessionKeepsEveryTurn(testDb as any, t.sessionId)).toBeUndefined()
		}
	})

	test("the genre is warned that provisos does not name it", () => {
		const warnings = genreWarnings({ id: C, shape: shapeC as never })
		expect(warnings.some((w) => w.includes("'keepEveryTurn'") && w.includes("provisos does not name it"))).toBe(true)
	})
})
