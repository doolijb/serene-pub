/**
 * An envoy's line in the asker's own channel lane (owner ruling 2026-10-15):
 * a player may swipe/retry the Planner's reply in their private Planner lane
 * (`parley:n`), and only there — the owner's lane and the Story (`main`) stay
 * the owner's; edit, hide and delete stay the owner's everywhere.
 * Lane membership is read from the session's lane register (`channel_lanes`)
 * alone; the genre's annex map `dungeon-crawler-lanes` is read for nothing, so
 * a lane named only there is nobody's.
 * `messages/permissions.ts` `canActOnMessage(…, "rerun")`.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-lane-envoy-swipe-int-test-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb)
}, 60_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

function fakeSocket(userId: number) {
	return { user: { id: userId }, io: { to: () => ({ emit: () => {} }) } } as any
}

describe("rerun an envoy's line in one's own channel lane (PGlite integration)", () => {
	test("guest swipes the Planner in their lane; not in the owner's lane, not the Story's narrator", async () => {
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const { sessionMessagesSwipeLeftHandler, sessionMessagesDeleteHandler } = await import("./sessions")
		const { canActOnMessage } = await import("$lib/server/messages/permissions")
		const owner = await createTestUser(testDb, "lane-envoy-owner")
		const guest = await createTestUser(testDb, "lane-envoy-guest")
		const [session] = await testDb
			.insert(schema.sessions)
			.values({
				userId: owner.id,
				isGroup: true,
				genreId: "core:genre/dungeon-crawler"
			} as any)
			.returning()
		await testDb.insert(schema.sessionGuests).values({ sessionId: session.id, userId: guest.id })
		const { laneFor } = await import("$lib/server/channels/lanes")
		const ownerOpened = await laneFor(testDb as any, session.id, "parley", owner.id)
		const guestOpened = await laneFor(testDb as any, session.id, "parley", guest.id)
		expect(guestOpened.channel).toBe("parley:2")

		const row = async (channel: string, extra: Record<string, unknown>) =>
			(
				await testDb
					.insert(schema.sessionMessages)
					.values({
						sessionId: session.id,
						role: "assistant",
						channel,
						content: "b",
						...extra,
						metadata: {
							...((extra.metadata as object) ?? {}),
							swipes: { currentIdx: 1, history: ["a", "b"] }
						}
					} as any)
					.returning()
			)[0]
		const planner = { metadata: { speaker: "envoy:planner" } }
		const guestLane = await row(guestOpened.channel, planner)
		const ownerLane = await row(ownerOpened.channel, planner)
		const story = await row("main", { isNarratorResponse: true })

		const swipe = (id: number) =>
			sessionMessagesSwipeLeftHandler.handler(fakeSocket(guest.id), { id } as any, () => {})

		const allowed = await swipe(guestLane.id)
		expect(allowed.error).toBeUndefined()
		expect(allowed.sessionMessage?.content).toBe("a")

		expect((await swipe(ownerLane.id)).error).toMatch(/permission/i)
		expect((await swipe(story.id)).error).toMatch(/permission/i)

		// Change verbs stay the owner's, even in the guest's own lane.
		expect(await canActOnMessage(testDb as any, guestLane.id, guest.id)).toBe(false)
		expect(await canActOnMessage(testDb as any, guestLane.id, guest.id, "rerun")).toBe(true)
		const del = await sessionMessagesDeleteHandler.handler(
			fakeSocket(guest.id),
			{ id: guestLane.id } as any,
			() => {}
		)
		expect(del.error).toBeTruthy()
	}, 60_000)

	test("the annex map alone names nobody's lane: the guest acts on nothing, then opens a fresh lane", async () => {
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const { canActOnMessage } = await import("$lib/server/messages/permissions")
		const { laneFor, laneViewFor, laneViewAllows } = await import("$lib/server/channels/lanes")
		const owner = await createTestUser(testDb, "lane-map-owner")
		const guest = await createTestUser(testDb, "lane-map-guest")
		const [session] = await testDb
			.insert(schema.sessions)
			.values({
				userId: owner.id,
				isGroup: true,
				genreId: "core:genre/dungeon-crawler",
				annex: { core: { "dungeon-crawler-lanes": { [`user:${owner.id}`]: "parley", [`user:${guest.id}`]: "parley:2" } } }
			} as any)
			.returning()
		await testDb.insert(schema.sessionGuests).values({ sessionId: session.id, userId: guest.id })
		const insert = async (channel: string, extra: Record<string, unknown>) =>
			(
				await testDb
					.insert(schema.sessionMessages)
					.values({ sessionId: session.id, role: "assistant", channel, content: "b", ...extra } as any)
					.returning()
			)[0]!
		const planner = { metadata: { speaker: "envoy:planner" } }
		const guestPlanner = await insert("parley:2", planner)
		const guestOwn = await insert("parley:2", { role: "user", userId: guest.id })
		const ownerPlanner = await insert("parley", planner)
		const { eq } = await import("drizzle-orm")
		const registerRows = () =>
			testDb.select().from(schema.channelLanes).where(eq(schema.channelLanes.sessionId, session.id))
		expect(await registerRows()).toEqual([])

		for (const m of [guestPlanner, guestOwn, ownerPlanner]) {
			expect(await canActOnMessage(testDb as any, m.id, guest.id)).toBe(false)
			expect(await canActOnMessage(testDb as any, m.id, guest.id, "rerun")).toBe(false)
		}
		expect(await canActOnMessage(testDb as any, guestPlanner.id, owner.id)).toBe(true)

		// The guest's next message opens a quiet fresh lane, past the highest lane any row was written on.
		expect(await laneFor(testDb as any, session.id, "parley", guest.id)).toEqual({
			channel: "parley:3",
			lane: 3,
			opened: true
		})
		const view = await laneViewFor(testDb as any, session.id, guest.id)
		expect(laneViewAllows(view, "parley:3")).toBe(true)
		expect(laneViewAllows(view, "parley:2")).toBe(false)
	}, 60_000)
})
