/**
 * A child run is about the channel its parent is about: a child action fired
 * from a line on the owner-only channel is heard by the owner alone, and
 * lists for no guest.
 *
 * The genre is a stand-in (as `channels/visibility.int.test.ts`): `sanctum` is
 * the owner's alone. The child's own pipeline is not run: `runSpec` is held at
 * the moment the child is registered, and the run frames are read there.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const GENRE = "test:genre/child-channel"

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (orig) => {
	const real = (await orig()) as Record<string, unknown>
	return {
		...real,
		getSessionGenre: async (_db: unknown, genreId: string) =>
			genreId === GENRE ? { genreId, name: "Child", shape: { channels: [{ slug: "sanctum", audience: "owner" }] } } : null,
		sessionGenreAvailable: async () => ({ available: true })
	}
})
vi.mock("$lib/server/pipelines/registrations/resolve", async (orig) => {
	const real = (await orig()) as Record<string, unknown>
	return {
		...real,
		registrationsOn: async () => ({ run: [{ pipeline: "test:spec/child", key: "child", trigger: { family: "event" } }], skipped: [] })
	}
})
/** The runs registered while the child "runs", as each person is told of them. */
const seen = vi.hoisted(() => ({ runId: "" as string, handleChannel: undefined as string | undefined }))
vi.mock("$lib/server/pipelines/runtime/runTurn", async (orig) => {
	const real = (await orig()) as Record<string, unknown>
	return {
		...real,
		runSpec: async (req: { runId: string }) => {
			const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
			seen.runId = req.runId
			seen.handleChannel = runRegistry.active().find((h) => h.runId === req.runId)?.aboutChannel
			const { runsInProgressFor } = await import("$lib/server/pipelines/runtime/runsInProgress")
			const { db } = await import("$lib/server/db")
			runRegistry.setStatus(req.runId, { i18n: { en: "Tidying" } })
			const guestFrames = await runsInProgressFor(db as any, (seen as any).sessionId, (seen as any).guestId)
			;(seen as any).guestFrames = guestFrames
			;(seen as any).pages = {
				guest: guestFrames.map((f) => f.runId),
				owner: (await runsInProgressFor(db as any, (seen as any).sessionId, (seen as any).ownerId)).map((f) => f.runId)
			}
			return { outcome: "ok", nodes: [] }
		}
	}
})

let db: TestDb
let dataDir: string

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-child-channel-int-test-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
}, 120_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

async function run(parentChannel: string | undefined) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const runRegistry = await import("$lib/server/pipelines/runtime/runRegistry")
	const { dispatchSessionEvent } = await import("$lib/server/pipelines/runtime/sessionEvents")
	const { forgetLaneShapes } = await import("$lib/server/channels/lanes")
	forgetLaneShapes()
	const owner = await createTestUser(db, `owner-${Math.random().toString(36).slice(2, 7)}`)
	const guest = await createTestUser(db, `guest-${Math.random().toString(36).slice(2, 7)}`)
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId: owner.id, isGroup: true, genreId: GENRE } as any)
		.returning()
	await db.insert(schema.sessionGuests).values({ sessionId: session!.id, userId: guest.id })
	Object.assign(seen, { sessionId: session!.id, guestId: guest.id, ownerId: owner.id })
	const parentRunId = `child-parent-${session!.id}`
	runRegistry.start({
		runId: parentRunId,
		userId: owner.id,
		sessionId: session!.id,
		kind: "action",
		...(parentChannel ? { aboutChannel: parentChannel } : {})
	})
	try {
		const out = await dispatchSessionEvent(db as any, {
			sessionId: session!.id,
			userId: owner.id,
			genreId: GENRE,
			event: "test:event/child",
			input: {},
			lineage: { parentRunId, rootRunId: parentRunId, depth: 1 }
		})
		expect(out?.specSlug).toBe("test:spec/child")
	} finally {
		runRegistry.finish(parentRunId)
	}
	return { owner, guest, pages: (seen as any).pages as { guest: string[]; owner: string[] } }
}

describe("a child action is about its parent's channel", () => {
	it("fired from a line on the owner-only channel: a guest is listed only the neutral line, the owner the run", async () => {
		const { HIDDEN_RUN_WORDS } = await import("$lib/shared/sessions/runsInProgress")
		const { pages } = await run("sanctum")
		expect(seen.handleChannel).toBe("sanctum")
		// The child and its parent (both about the Sanctum) are listed, each as the neutral line.
		expect(pages.guest).toContain(seen.runId)
		for (const neutral of (seen as any).guestFrames) {
			expect(neutral).toMatchObject({ kind: "action", name: HIDDEN_RUN_WORDS, mayStop: false })
			expect(JSON.stringify(neutral)).not.toContain("Tidying")
			expect(JSON.stringify(neutral)).not.toContain("sanctum")
		}
		expect(pages.owner).toContain(seen.runId)
	})

	it("fired from a run about no channel: the child is heard by all", async () => {
		const { pages } = await run(undefined)
		expect(seen.handleChannel).toBeUndefined()
		expect(pages.guest).toContain(seen.runId)
		expect(pages.owner).toContain(seen.runId)
	})
})
