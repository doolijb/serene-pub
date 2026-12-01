/**
 * Reference: the play rules each core genre gives a session — Keep every turn,
 * sheet latitude and item moves, and the tool kinds — read only through the
 * public deciders (`sessionKeepsEveryTurn`, `turnDeleteVerdict`,
 * `turnDeleteRefusedThrough`, `handEditJudge`, `webToolsAllowed`,
 * `writeToolsAllowed`). A genre that pins a level answers it whatever the
 * session stores; a genre that declares it answers what the session stores.
 * The stored values are written by key (stored data); no key is asserted
 * from inside a decider.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import { defineRuleset, rulesetAttributeSlotId } from "@serene-pub/sdk"
import {
	CHAT_GENRE_ID,
	DUNGEON_CRAWLER_GENRE_ID,
	GUIDE_GENRE_ID,
	LAIR_GENRE_ID,
	STORY_GENRE_ID
} from "@serene-pub/core-catalog"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "proviso-reference-test-secret" }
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

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-proviso-reference-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import(
		"$lib/server/pipelines/boot/bootstrap"
	)
	await bootstrapPipelines(testDb as any)
}, 180_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

// ── fixtures ────────────────────────────────────────────────────────────────

/** A ruleset of two marks: anyone's, and the rules' alone. */
const R = "test:ruleset/proviso-reference@1"
defineRuleset(R, {
	name: { en: "Proviso reference" },
	attributes: [
		{
			id: "free",
			name: { en: "Free" },
			kind: "number",
			prose: "Anyone's."
		},
		{
			id: "sealed",
			name: { en: "Sealed" },
			kind: "number",
			changedBy: ["rules"],
			prose: "The rules' alone."
		}
	]
})
const FREE = rulesetAttributeSlotId(R, "free")
const SEALED = rulesetAttributeSlotId(R, "sealed")
const INVENTORY = "core:slot/inventory@1"
const CONSUMABLES = "core:slot/crawl-consumables@1"

let n = 0

/** A session of `genreId` holding the stored `fields`: its owner, two playing guests (each with a card-less seat). */
async function table(genreId: string, fields: Record<string, unknown> = {}) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const suffix = `${++n}`
	const owner = (await createTestUser(testDb, `ref-owner-${suffix}`))!
	const cara = (await createTestUser(testDb, `ref-cara-${suffix}`))!
	const bo = (await createTestUser(testDb, `ref-bo-${suffix}`))!
	const [session] = await testDb
		.insert(schema.sessions)
		.values({
			userId: owner.id,
			isGroup: true,
			name: `Reference ${suffix}`,
			genreId,
			primaryRuleset: R,
			genreFields: fields
		} as any)
		.returning()
	const sessionId = session!.id
	await testDb.insert(schema.sessionGuests).values([
		{ sessionId, userId: cara.id, isPlayer: true },
		{ sessionId, userId: bo.id, isPlayer: true }
	] as any)
	const seat = async (userId: number, seatName: string) =>
		(
			await testDb
				.insert(schema.sessionPersonas)
				.values({ sessionId, personaId: null, userId, seatName } as any)
				.returning()
		)[0]!.id
	const caraSeat = await seat(cara.id, "Cara")
	const boSeat = await seat(bo.id, "Bo")
	return {
		sessionId,
		owner,
		cara,
		bo,
		own: { kind: "player_seat" as const, id: caraSeat },
		other: { kind: "player_seat" as const, id: boSeat }
	}
}
type Table = Awaited<ReturnType<typeof table>>

/** What the judge says of a hand edit: the refusal's cause and sentence, or null when it is allowed. */
async function judged(
	t: Table,
	userId: number,
	owner: { kind: any; id: number },
	slotId: string,
	act: "set" | "take-from" | "put-on" = "set"
) {
	const { handEditJudge } = await import("$lib/server/state/handEdits")
	const judge = await handEditJudge(testDb as any, t.sessionId, userId)
	await judge.know(owner)
	const verdict = judge.refusal({ owner, slotId, act })
	return verdict ? { cause: verdict.cause, sentence: verdict.sentence } : null
}

const causeOf = async (...a: Parameters<typeof judged>) =>
	(await judged(...a))?.cause ?? null

// ── 1. Keep every turn ──────────────────────────────────────────────────────

describe("keep every turn", () => {
	test("the Dungeon Crawler keeps every turn by default, and follows the stored value", async () => {
		const { sessionKeepsEveryTurn } = await import(
			"$lib/server/sessions/settings"
		)
		const on = await table(DUNGEON_CRAWLER_GENRE_ID)
		expect(await sessionKeepsEveryTurn(testDb as any, on.sessionId)).toBe(
			true
		)
		const off = await table(DUNGEON_CRAWLER_GENRE_ID, {
			keepEveryTurn: false
		})
		expect(await sessionKeepsEveryTurn(testDb as any, off.sessionId)).toBe(
			false
		)
		const stored = await table(DUNGEON_CRAWLER_GENRE_ID, {
			keepEveryTurn: true
		})
		expect(
			await sessionKeepsEveryTurn(testDb as any, stored.sessionId)
		).toBe(true)
	})

	test("the Dungeon Crawler's delete reads open before any turn is taken, whatever the setting", async () => {
		const { turnDeleteVerdict, turnDeleteRefusedThrough } = await import(
			"$lib/server/messages/verbs"
		)
		for (const fields of [{}, { keepEveryTurn: false }]) {
			const t = await table(DUNGEON_CRAWLER_GENRE_ID, fields)
			expect(
				await turnDeleteVerdict(
					testDb as any,
					t.sessionId,
					987_654,
					t.owner.id
				)
			).toBeNull()
			expect(
				await turnDeleteRefusedThrough(
					testDb as any,
					t.sessionId,
					t.owner.id
				)
			).toBeNull()
		}
	})

	test.each([
		["Story", STORY_GENRE_ID],
		["Chat", CHAT_GENRE_ID],
		["Guide", GUIDE_GENRE_ID],
		["Lair", LAIR_GENRE_ID]
	])(
		"%s does not keep its turns, and the stored value changes nothing",
		async (_name, genreId) => {
			const { sessionKeepsEveryTurn } = await import(
				"$lib/server/sessions/settings"
			)
			const { turnDeleteVerdict, turnDeleteRefusedThrough } =
				await import("$lib/server/messages/verbs")
			for (const fields of [
				{},
				{ keepEveryTurn: true },
				{ keepEveryTurn: false }
			]) {
				const t = await table(genreId, fields)
				expect(
					await sessionKeepsEveryTurn(testDb as any, t.sessionId)
				).toBeUndefined()
				expect(
					await turnDeleteVerdict(
						testDb as any,
						t.sessionId,
						987_654,
						t.owner.id
					)
				).toBeNull()
				expect(
					await turnDeleteRefusedThrough(
						testDb as any,
						t.sessionId,
						t.owner.id
					)
				).toBeNull()
			}
		}
	)

	test("the refusal sentences are the three the delete speaks", async () => {
		const { TURN_DELETE_REFUSALS } = await import(
			"$lib/server/messages/verbs"
		)
		expect(Object.keys(TURN_DELETE_REFUSALS).sort()).toEqual([
			"keepEveryTurn",
			"notOwner",
			"older"
		])
	})
})

// ── 2. Sheet latitude and item moves ────────────────────────────────────────

describe("Dungeon Crawler: sheet latitude and item moves", () => {
	const NO_EDITS =
		"Players don't edit sheets by hand in this session. The session owner can change that in the session's settings, under Players."
	const NO_MOVES =
		"Players don't move items by hand in this session. The session owner can change that in the session's settings, under Players."

	test("a player's set on their own and another's value, at each stored level", async () => {
		const expected: Record<
			string,
			{ own: string | null; other: string | null }
		> = {
			"as-ruled": { own: null, other: "not-theirs" },
			"no-edits": { own: "no-edits", other: "no-edits" },
			"all-own": { own: null, other: "not-theirs" },
			"all-any": { own: null, other: null }
		}
		for (const [level, want] of Object.entries(expected)) {
			const t = await table(DUNGEON_CRAWLER_GENRE_ID, {
				playerSheetLatitude: level
			})
			expect({
				level,
				own: await causeOf(t, t.cara.id, t.own, FREE)
			}).toEqual({ level, own: want.own })
			expect({
				level,
				other: await causeOf(t, t.cara.id, t.other, FREE)
			}).toEqual({ level, other: want.other })
		}
	})

	test("a rules-only stat is set aside on a player's own value from all-own up", async () => {
		for (const [level, want] of [
			["as-ruled", "changed-by"],
			["all-own", null],
			["all-any", null]
		] as const) {
			const t = await table(DUNGEON_CRAWLER_GENRE_ID, {
				playerSheetLatitude: level
			})
			expect({
				level,
				cause: await causeOf(t, t.cara.id, t.own, SEALED)
			}).toEqual({ level, cause: want })
		}
	})

	test("the no-edits refusal speaks of the session's settings (the player's level is exposed)", async () => {
		const t = await table(DUNGEON_CRAWLER_GENRE_ID, {
			playerSheetLatitude: "no-edits"
		})
		expect((await judged(t, t.cara.id, t.own, FREE))?.sentence).toBe(
			NO_EDITS
		)
	})

	test("the default item moves: a player moves their own items, not another's", async () => {
		const t = await table(DUNGEON_CRAWLER_GENRE_ID, {
			playerSheetLatitude: "all-any"
		})
		expect(
			await causeOf(t, t.cara.id, t.own, CONSUMABLES, "take-from")
		).toBeNull()
		expect(
			await causeOf(t, t.cara.id, t.own, CONSUMABLES, "put-on")
		).toBeNull()
		expect(
			await causeOf(t, t.cara.id, t.other, CONSUMABLES, "take-from")
		).toBe("not-theirs")
		expect(
			await causeOf(t, t.cara.id, t.other, CONSUMABLES, "put-on")
		).toBe("not-theirs")
	})

	test("stored no-moves refuses a player's item move in the session's words (the moves level is exposed)", async () => {
		const t = await table(DUNGEON_CRAWLER_GENRE_ID, {
			playerItemMoves: "no-moves"
		})
		expect(
			await judged(t, t.cara.id, t.own, CONSUMABLES, "take-from")
		).toEqual({
			cause: "no-moves",
			sentence: NO_MOVES
		})
	})

	test("the owner is pinned at all-any, whatever the session stores", async () => {
		for (const fields of [
			{},
			{ ownerSheetLatitude: "no-edits", ownerItemMoves: "no-moves" },
			{ ownerSheetLatitude: "as-ruled", playerSheetLatitude: "no-edits" }
		]) {
			const t = await table(DUNGEON_CRAWLER_GENRE_ID, fields)
			expect(await causeOf(t, t.owner.id, t.own, FREE)).toBeNull()
			expect(await causeOf(t, t.owner.id, t.other, FREE)).toBeNull()
			expect(await causeOf(t, t.owner.id, t.other, SEALED)).toBeNull()
			expect(
				await causeOf(t, t.owner.id, t.other, CONSUMABLES, "take-from")
			).toBeNull()
			expect(
				await causeOf(t, t.owner.id, t.other, CONSUMABLES, "put-on")
			).toBeNull()
		}
	})
})

describe.each([
	["Story", STORY_GENRE_ID],
	["Lair", LAIR_GENRE_ID]
])("%s: sheet latitude and item moves are pinned", (_name, genreId) => {
	test("a player sets as ruled, whatever the session stores for players", async () => {
		for (const fields of [
			{},
			{ playerSheetLatitude: "as-ruled" },
			{ playerSheetLatitude: "no-edits", playerItemMoves: "no-moves" },
			{ playerSheetLatitude: "all-any", playerItemMoves: "any-items" }
		]) {
			const t = await table(genreId, fields)
			expect(await causeOf(t, t.cara.id, t.own, FREE)).toBeNull()
			expect(await causeOf(t, t.cara.id, t.other, FREE)).toBe(
				"not-theirs"
			)
			expect(await causeOf(t, t.cara.id, t.own, SEALED)).toBe(
				"changed-by"
			)
		}
	})

	test("a player's item moves follow the sheet, whatever the session stores", async () => {
		for (const fields of [
			{},
			{ playerItemMoves: "no-moves" },
			{ playerItemMoves: "any-items" }
		]) {
			const t = await table(genreId, fields)
			expect(
				await causeOf(t, t.cara.id, t.own, INVENTORY, "take-from")
			).toBeNull()
			expect(
				await causeOf(t, t.cara.id, t.own, INVENTORY, "put-on")
			).toBeNull()
			expect(
				await causeOf(t, t.cara.id, t.other, INVENTORY, "take-from")
			).toBe("not-theirs")
		}
	})

	test("the owner is at all-any, whatever the session stores", async () => {
		for (const fields of [
			{},
			{ ownerSheetLatitude: "no-edits", ownerItemMoves: "no-moves" }
		]) {
			const t = await table(genreId, fields)
			expect(await causeOf(t, t.owner.id, t.other, FREE)).toBeNull()
			expect(await causeOf(t, t.owner.id, t.other, SEALED)).toBeNull()
			expect(
				await causeOf(t, t.owner.id, t.other, INVENTORY, "take-from")
			).toBeNull()
			expect(
				await causeOf(t, t.owner.id, t.other, INVENTORY, "put-on")
			).toBeNull()
		}
	})
})

// ── 3. Tools ────────────────────────────────────────────────────────────────

describe("tool kinds", () => {
	const KINDS = ["web", "lorebook-write", "image"]

	test("Chat: the stored kinds switch the web tools and the filing tools on", async () => {
		const { webToolsAllowed } = await import(
			"$lib/server/pipelines/runtime/tools/webTools"
		)
		const { writeToolsAllowed, writeEntry, generateImage } = await import(
			"$lib/server/pipelines/runtime/tools/writeTools"
		)
		const t = await table(CHAT_GENRE_ID, { tools: KINDS })
		expect(await webToolsAllowed(testDb as any, t.sessionId)).toBe(true)
		const allowed = await writeToolsAllowed(testDb as any, t.sessionId)
		expect(allowed.has(writeEntry.name)).toBe(true)
		expect(allowed.has(generateImage.name)).toBe(true)
	})

	test("Chat: stored empty kinds switch the web tools off", async () => {
		const { webToolsAllowed } = await import(
			"$lib/server/pipelines/runtime/tools/webTools"
		)
		const { writeToolsAllowed, writeEntry, generateImage } = await import(
			"$lib/server/pipelines/runtime/tools/writeTools"
		)
		const t = await table(CHAT_GENRE_ID, { tools: [] })
		expect(await webToolsAllowed(testDb as any, t.sessionId)).toBe(false)
		const allowed = await writeToolsAllowed(testDb as any, t.sessionId)
		expect(allowed.has(writeEntry.name)).toBe(false)
		expect(allowed.has(generateImage.name)).toBe(false)
	})

	test.each([
		["Story", STORY_GENRE_ID],
		["Guide", GUIDE_GENRE_ID]
	])(
		"%s: the same stored kinds give no web tools and no filing tools by kind",
		async (_name, genreId) => {
			const { webToolsAllowed } = await import(
				"$lib/server/pipelines/runtime/tools/webTools"
			)
			const { writeToolsAllowed, writeEntry, generateImage } =
				await import("$lib/server/pipelines/runtime/tools/writeTools")
			const t = await table(genreId, { tools: KINDS })
			expect(await webToolsAllowed(testDb as any, t.sessionId)).toBe(
				false
			)
			const allowed = await writeToolsAllowed(testDb as any, t.sessionId)
			expect(allowed.has(writeEntry.name)).toBe(false)
			expect(allowed.has(generateImage.name)).toBe(false)
		}
	)
})
