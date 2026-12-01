/**
 * `lorebook_bindings.created_by`: the person who made a cast member. A guest
 * naming their seat, an owner adding one by hand, a shared-card copy and a
 * person's Apply of a graph build record that person; a run's mint records
 * nobody.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import(
		"$lib/server/utils/testDb"
	)
	return testDbModule(await createTestDb())
})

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
		path.join(os.tmpdir(), "serene-pub-vitest-created-by-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

let n = 0
const db = () => testDb as unknown as Db
const mkUser = async () => {
	const [u] = await testDb
		.insert(schema.users)
		.values({ username: `created-by-user-${++n}` })
		.returning()
	return u!
}
const mkSession = async (ownerId: number) => {
	const [s] = await testDb
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: true, name: `Run ${++n}` })
		.returning()
	const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
	return { session: s!, own: await ownBookFor(db(), s!.id) }
}
const memberNamed = async (lorebookId: number, name: string) =>
	(
		await testDb
			.select()
			.from(schema.lorebookBindings)
			.where(eq(schema.lorebookBindings.lorebookId, lorebookId))
	).find((m) => m.name === name)

describe("who made a cast member", () => {
	test("a guest naming their own seat is the maker", async () => {
		const owner = await mkUser()
		const guest = await mkUser()
		const { session, own } = await mkSession(owner.id)
		await testDb
			.insert(schema.sessionGuests)
			.values({ sessionId: session.id, userId: guest.id, isPlayer: true })
		const { writeSeatName } = await import("$lib/server/sessions/seatName")
		await writeSeatName(db(), {
			sessionId: session.id,
			userId: guest.id,
			isOwner: false,
			name: "Guest Hero",
			createdBy: guest.id
		})
		expect((await memberNamed(own.id, "Guest Hero"))?.createdBy).toBe(guest.id)
	})

	test("a run naming a seat records no maker", async () => {
		const owner = await mkUser()
		const guest = await mkUser()
		const { session, own } = await mkSession(owner.id)
		await testDb
			.insert(schema.sessionGuests)
			.values({ sessionId: session.id, userId: guest.id, isPlayer: true })
		const { writeSeatName } = await import("$lib/server/sessions/seatName")
		await writeSeatName(db(), {
			sessionId: session.id,
			userId: guest.id,
			isOwner: false,
			name: "Run Hero"
		})
		expect((await memberNamed(own.id, "Run Hero"))?.createdBy).toBeNull()
	})

	test("the owner adding a member by hand is the maker", async () => {
		const owner = await mkUser()
		const [book] = await testDb
			.insert(schema.lorebooks)
			.values({ name: "Hand Book", userId: owner.id })
			.returning()
		const { createLorebookBindingHandler } = await import(
			"$lib/server/sockets/lorebooks"
		)
		await createLorebookBindingHandler.handler(
			{ user: { id: owner.id } } as any,
			{
				lorebookBinding: {
					lorebookId: book!.id,
					name: "By Hand",
					// A client-sent maker is never believed.
					createdBy: null
				} as any
			},
			() => {}
		)
		expect((await memberNamed(book!.id, "By Hand"))?.createdBy).toBe(owner.id)
	})

	test("a shared-card copy is the copier's", async () => {
		const owner = await mkUser()
		const copier = await mkUser()
		const { insertCard } = await import("$lib/server/characters/versions")
		const { card } = await insertCard(testDb, {
			userId: owner.id,
			name: "Shared Sam",
			description: "A person."
		})
		await testDb
			.insert(schema.characterShares)
			.values({ characterId: card.id, userId: copier.id })
		const { session } = await mkSession(copier.id)
		const { copySharedCard } = await import("$lib/server/cast/sharedCardCopy")
		const copied = await copySharedCard(db(), {
			sessionId: session.id,
			cardId: card.id,
			userId: copier.id
		})
		const [member] = await testDb
			.select()
			.from(schema.lorebookBindings)
			.where(eq(schema.lorebookBindings.id, copied.castMemberId))
		expect(member!.createdBy).toBe(copier.id)
		expect(member!.copiedFromCharacterId).toBe(card.id)
	})

	test("a lorebook duplicate nulls the card a copy came from", async () => {
		const owner = await mkUser()
		const copier = owner
		const sharer = await mkUser()
		const { insertCard } = await import("$lib/server/characters/versions")
		const { card } = await insertCard(testDb, {
			userId: sharer.id,
			name: "Dup Sam",
			description: "A person."
		})
		await testDb
			.insert(schema.characterShares)
			.values({ characterId: card.id, userId: copier.id })
		const [own] = await testDb
			.insert(schema.lorebooks)
			.values({ name: "Dup Source", userId: owner.id })
			.returning()
		await testDb.insert(schema.lorebookBindings).values({
			lorebookId: own!.id,
			binding: "{{char:1}}",
			name: "Dup Copy",
			createdBy: copier.id,
			copiedFromCharacterId: card.id
		})
		const { lorebooksDuplicateHandler } = await import(
			"$lib/server/sockets/lorebooks"
		)
		const { lorebook: dup } = await lorebooksDuplicateHandler.handler(
			{ user: { id: owner.id }, id: `s-${owner.id}` } as any,
			{ lorebookId: own!.id },
			() => {}
		)
		const rows = await testDb
			.select()
			.from(schema.lorebookBindings)
			.where(eq(schema.lorebookBindings.lorebookId, dup.id))
		expect(rows.length).toBeGreaterThan(0)
		for (const r of rows) expect(r.copiedFromCharacterId).toBeNull()
	})

	test("a client-sent copiedFromCharacterId is never written or sent", async () => {
		const owner = await mkUser()
		const other = await mkUser()
		const { insertCard } = await import("$lib/server/characters/versions")
		const { card } = await insertCard(testDb, {
			userId: other.id,
			name: "Forged Fay",
			description: "A person."
		})
		const [book] = await testDb
			.insert(schema.lorebooks)
			.values({ name: "Forge Book", userId: owner.id })
			.returning()
		const handlers = await import("$lib/server/sockets/lorebooks")
		const sock = { user: { id: owner.id } } as any
		const created = await handlers.createLorebookBindingHandler.handler(
			sock,
			{
				lorebookBinding: {
					lorebookId: book!.id,
					name: "Forged",
					copiedFromCharacterId: card.id
				} as any
			},
			() => {}
		)
		expect(created.lorebookBinding.copiedFromCharacterId).toBeNull()
		const stored = async () =>
			(await memberNamed(book!.id, "Forged"))!.copiedFromCharacterId
		expect(await stored()).toBeNull()

		await handlers.updateLorebookBindingHandler.handler(
			sock,
			{
				lorebookBinding: {
					id: created.lorebookBinding.id,
					lorebookId: book!.id,
					copiedFromCharacterId: card.id
				} as any
			},
			() => {}
		)
		expect(await stored()).toBeNull()

		// A real copy stores the card id; the list sends null.
		await testDb
			.insert(schema.characterShares)
			.values({ characterId: card.id, userId: owner.id })
		const { session, own } = await mkSession(owner.id)
		const { copySharedCard } = await import("$lib/server/cast/sharedCardCopy")
		const copied = await copySharedCard(db(), {
			sessionId: session.id,
			cardId: card.id,
			userId: owner.id
		})
		const [stored2] = await testDb
			.select()
			.from(schema.lorebookBindings)
			.where(eq(schema.lorebookBindings.id, copied.castMemberId))
		expect(stored2!.copiedFromCharacterId).toBe(card.id)
		const list = await handlers.buildLorebookBindingList(owner.id, own!.id)
		expect(list.lorebookBindingList.length).toBeGreaterThan(0)
		for (const row of list.lorebookBindingList)
			expect(row.copiedFromCharacterId).toBeNull()
	})

	test("the owner seating a guest by name is the maker; the guest is only its person", async () => {
		const owner = await mkUser()
		const guest = await mkUser()
		const { session, own } = await mkSession(owner.id)
		await testDb
			.insert(schema.sessionGuests)
			.values({ sessionId: session.id, userId: guest.id, isPlayer: true })
		const { sessionsUpdateHandler } = await import("$lib/server/sockets/sessions")
		await sessionsUpdateHandler.handler(
			{
				id: `s-${owner.id}`,
				user: { id: owner.id, isAdmin: false },
				io: { to: () => ({ emit: () => {} }) }
			} as any,
			{
				session: { id: session.id },
				playerSeatsFor: [{ seatName: "Handed Hero", toUserId: guest.id }]
			} as any,
			() => {}
		)
		expect((await memberNamed(own.id, "Handed Hero"))?.createdBy).toBe(owner.id)
		const [seat] = await testDb
			.select()
			.from(schema.sessionPersonas)
			.where(eq(schema.sessionPersonas.sessionId, session.id))
		expect(seat!.userId).toBe(guest.id)
	})

	test("a run's mint, with no person, is nobody's", async () => {
		const owner = await mkUser()
		const { own } = await mkSession(owner.id)
		const { insertBackgroundBinding } = await import(
			"$lib/server/sockets/lorebooks"
		)
		const member = await insertBackgroundBinding(db(), own.id, {
			name: "Run Minted"
		})
		expect(member.createdBy).toBeNull()
	})
})
