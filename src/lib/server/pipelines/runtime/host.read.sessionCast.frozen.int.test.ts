/**
 * The `session_cast` read and `membersAsRead`, frozen: one file snapshot of
 * what each fixture session reads, so the values a cast read passes in hand
 * (the reading, the overlay chain, the genre, the member ids) are held to the
 * document the separate reads gave. The real genre helpers run.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import "@serene-pub/core-catalog"
import { HISTORY_TYPE_ID } from "$lib/shared/entries/types"
import { membersAsRead } from "$lib/server/cast/memberAsRead"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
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
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

const castNode = {
	key: "read",
	definitionId: "core:query/session-cast@1"
} as never
const stubIo = { to: () => ({ emit() {} }), emit() {} } as never

let userId: number
let n = 0
const sessions: Record<string, number> = {}
const memberIds: Record<string, number> = {}

async function book(values: Record<string, unknown> = {}) {
	const [row] = await db
		.insert(schema.lorebooks)
		.values({ userId, name: `Book ${++n}`, ...values } as never)
		.returning()
	return row!
}
async function member(
	lorebookId: number,
	characterId: number | null,
	extra: Record<string, unknown> = {}
) {
	const [row] = await db
		.insert(schema.lorebookBindings)
		.values({
			lorebookId,
			binding: `{{char:frozen-${++n}}}`,
			characterId,
			name: "",
			...extra
		} as never)
		.returning()
	return row!
}
let order = 0
async function castVersion(
	memberId: number,
	lorebookId: number,
	extra: Record<string, unknown> = {}
) {
	await db.insert(schema.characterVersions).values({
		castMemberId: memberId,
		lorebookId,
		nodeState: "active",
		nodeVisibility: "normal",
		writeOrder: ++order,
		...extra
	} as never)
}
async function history(lorebookId: number, fields: Record<string, unknown>) {
	await db.insert(schema.lorebookEntries).values({
		lorebookId,
		typeId: HISTORY_TYPE_ID,
		typeVersion: 1,
		position: ++n,
		title: null,
		content: "…",
		fields
	} as never)
}
async function session(values: Record<string, unknown>) {
	const [row] = await db
		.insert(schema.sessions)
		.values({ userId, isGroup: false, name: `s${++n}`, ...values } as never)
		.returning()
	return row!
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-session-cast-frozen-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await db
		.insert(schema.systemSettings)
		.values({ id: 1 })
		.onConflictDoNothing()
	const { bootstrapPipelines } = await import(
		"$lib/server/pipelines/boot/bootstrap"
	)
	await bootstrapPipelines(db as never)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	userId = (await createTestUser(db, "frozen-owner")).id
	const [alice] = await db
		.insert(schema.characters)
		.values({
			userId,
			name: "Alice",
			description: "A knight.",
			aliases: ["Al"]
		})
		.returning()
	const [bram] = await db
		.insert(schema.characters)
		.values({
			userId,
			name: "Bram",
			description: "A bard.",
			isPersona: true,
			aliases: []
		} as never)
		.returning()

	// The attached lorebook: two members, one bound to a card, one carrying
	// what a merge absorbed; history on its line.
	const lore = await book()
	await history(lore.id, { year: 10, month: 2 })
	const mAlice = await member(lore.id, alice!.id, { name: "Alice" })
	await castVersion(mAlice.id, lore.id, { name: "Alice of the Book" })
	const mAbsorbs = await member(lore.id, null, {
		name: "Dara",
		absorbedAliases: ["Dee", "D."]
	})
	await castVersion(mAbsorbs.id, lore.id, { name: "Dara", aliases: ["Dar"] })
	memberIds.mAlice = mAlice.id
	memberIds.mAbsorbs = mAbsorbs.id

	// 1. A session on its own book: card seats, a card-less character seat and
	// a card-less player seat with stored members; clock unset.
	const own = await session({})
	sessions.own = own.id
	const ownNotes = await book({ sessionId: own.id })
	await history(ownNotes.id, { year: 3 })
	const ownNight = (
		await db
			.insert(schema.lorebookBranches)
			.values({ lorebookId: ownNotes.id, name: "Night" })
			.returning()
	)[0]!
	await db
		.update(schema.sessions)
		.set({ lorebookBranchId: ownNight.id })
		.where(eq(schema.sessions.id, own.id))
	const mCora = await member(ownNotes.id, null, { name: "Cora" })
	await castVersion(mCora.id, ownNotes.id, { name: "Cora" })
	await castVersion(mCora.id, ownNotes.id, {
		name: "Cora by night",
		branchId: ownNight.id,
		year: 5
	})
	const mDax = await member(ownNotes.id, null, { name: "Dax" })
	await castVersion(mDax.id, ownNotes.id, {
		name: "Dax",
		description: "A drover."
	})
	memberIds.mCora = mCora.id
	memberIds.mDax = mDax.id
	await db.insert(schema.sessionCharacters).values([
		{ sessionId: own.id, characterId: alice!.id, isActive: true },
		{ sessionId: own.id, castMemberId: mCora.id, isActive: true }
	] as never)
	await db.insert(schema.sessionPersonas).values([
		{ sessionId: own.id, personaId: bram!.id, userId, isActive: true },
		{
			sessionId: own.id,
			castMemberId: mDax.id,
			seatName: "Dax the drover",
			userId,
			isActive: false
		}
	] as never)

	// 2. An attached lorebook, its own notes holding history days, a set
	// clock, a genre declaring `characterDetail` / `authorsNote` and a stored
	// player label.
	const attached = await session({
		lorebookId: lore.id,
		storyClockYear: 12,
		storyClockMonth: 4,
		storyClockDay: 1,
		genreFields: { characterDetail: "brief", authorsNote: { interval: 1 } },
		metadata: { playerLabel: "Narrator Pat" }
	})
	sessions.attached = attached.id
	const attachedNotes = await book({ sessionId: attached.id })
	await history(attachedNotes.id, { year: 30, month: 1 })
	await db.insert(schema.sessionCharacters).values({
		sessionId: attached.id,
		characterId: alice!.id,
		castMemberId: mAlice.id,
		isActive: true
	} as never)
	await db.insert(schema.sessionPersonas).values([
		{ sessionId: attached.id, personaId: bram!.id, userId, isActive: true },
		{
			sessionId: attached.id,
			castMemberId: mAbsorbs.id,
			seatName: "Dara",
			userId,
			isActive: true
		}
	] as never)
	await db.insert(schema.sessionMessages).values([
		{
			sessionId: attached.id,
			role: "assistant",
			channel: "main",
			content: "one",
			isGenerating: false
		},
		{
			sessionId: attached.id,
			role: "assistant",
			channel: "main",
			content: "two",
			isGenerating: false
		}
	] as never)

	// 3. The Lair, on the same lorebook, its clock unset: it follows its line.
	const lair = await session({
		lorebookId: lore.id,
		genreId: "core:genre/lair"
	})
	sessions.lair = lair.id
	await book({ sessionId: lair.id })
	await db.insert(schema.sessionCharacters).values({
		sessionId: lair.id,
		characterId: alice!.id,
		isActive: true
	} as never)

	// The Lair with the session's own label over the genre's.
	const lairRenamed = await session({
		genreId: "core:genre/lair",
		metadata: { playerLabel: "Game Master" }
	})
	sessions.lairRenamed = lairRenamed.id
	await book({ sessionId: lairRenamed.id })

	// 4. A branch of the first: its ancestry names the line the parent read
	// its notes on, so the overlay chain holds two books and `ancestorLinesOf`
	// returns a line. A card-less seat on the parent's member.
	const branch = await session({
		branchAncestry: [
			{ sessionId: own.id, mark: 1_000_000, lineId: ownNight.id }
		]
	})
	sessions.branch = branch.id
	await book({ sessionId: branch.id })
	await db.insert(schema.sessionCharacters).values({
		sessionId: branch.id,
		castMemberId: mCora.id,
		isActive: true
	} as never)

	// 5. A branch of the first that also attaches the lorebook.
	const branchAttached = await session({
		lorebookId: lore.id,
		storyClockYear: 7,
		branchAncestry: [{ sessionId: own.id, mark: 1_000_000 }]
	})
	sessions.branchAttached = branchAttached.id
	await book({ sessionId: branchAttached.id })
	await db.insert(schema.sessionPersonas).values({
		sessionId: branchAttached.id,
		castMemberId: mDax.id,
		seatName: "Dax",
		userId,
		isActive: true
	} as never)
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

/** A value with the instants and uuids a fresh run stamps replaced. */
function stable(value: unknown): unknown {
	if (value instanceof Date) return "<date>"
	if (value instanceof Map)
		return Object.fromEntries(
			[...value.entries()].map(([k, v]) => [String(k), stable(v)])
		)
	if (Array.isArray(value)) return value.map(stable)
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value).map(([k, v]) => [
				k,
				k === "uuid" ? "<uuid>" : stable(v)
			])
		)
	return value
}

describe("session_cast read, frozen", () => {
	it("every fixture session reads the same document and members", async () => {
		const { createHost } = await import(
			"$lib/server/pipelines/runtime/host"
		)
		const all = Object.values(memberIds)
		const out: Record<string, unknown> = {}
		let run = 0
		for (const [name, id] of Object.entries(sessions)) {
			const host = await createHost(
				db as never,
				{
					sessionId: id,
					userId,
					runId: `frozen-run-${++run}`,
					io: stubIo
				} as never
			)
			const cast = await host.read!(
				"session_cast",
				{ sessionId: id },
				castNode
			)
			const members = await membersAsRead(db as never, all, {
				sessionId: id
			})
			out[name] = { cast: stable(cast), members: stable(members) }
		}
		await expect(JSON.stringify(out, null, "\t")).toMatchFileSnapshot(
			"./__snapshots__/host.read.sessionCast.frozen.json"
		)
	})
})
