/**
 * A plugin genre installed from the REAL built Writing Room package
 * (`serene-pub-plugin-writing-room`, built first): its create document states
 * its own `genre` block without the pinned `settings`, so install fills them
 * from the manifest. Pins the install report's genre list, the pinned
 * Auto-advance extent through the cascade (the plugin's genre and a pub genre
 * copied from it), and a settings form with no bare slug as a heading or label.
 *
 * The genre is made known to the registries through `syncPluginGenres`, the
 * call `syncDeclarations` (sockets/plugins.ts) makes after an install.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import "@serene-pub/core-catalog"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return { ...testDbModule(await createTestDb()), getCryptoSecretKey: () => "writing-room-test-secret" }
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

const WR_DIR = path.resolve(__dirname, "../../../../../serene-pub-plugin-writing-room")
const PLUGIN = "showcase.writing-room"
const GENRE = `${PLUGIN}:genre/writing-room`

let db: TestDb
let dataDir: string
let report: Awaited<ReturnType<typeof import("./install").installPluginPackage>>
let ownerId: number
let n = 0

async function sessionOf(genreId: string): Promise<number> {
	const [s] = await db
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: true, name: `Writing room ${++n}`, genreId } as any)
		.returning()
	return s!.id
}

async function autoAdvanceOfSession(sessionId: number) {
	const { resolveSessionSettings } = await import("$lib/server/sessions/settings")
	const { autoAdvanceOf } = await import("$lib/server/sessions/turnControlsMapping")
	const fields = (await resolveSessionSettings(db as any, sessionId))!.fields as Record<string, unknown>
	return autoAdvanceOf(fields.autoAdvance, fields.autoAdvanceRuns)
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-plugin-writing-room-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	process.env.SP_PLUGINS_ENABLED = "1"
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
	const { installPluginPackage } = await import("./install")
	report = await installPluginPackage(db as any, WR_DIR)
	await db.update(schema.plugins).set({ enabled: true }).where(eq(schema.plugins.pluginId, PLUGIN))
	const { syncPluginGenres } = await import("./pluginGenres")
	await syncPluginGenres(db as any)
	const { projectRegistrations } = await import("$lib/server/pipelines/registrations/project")
	await projectRegistrations(db as any)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "writing-room-owner")).id
}, 180_000)

afterAll(async () => {
	delete process.env.SP_PLUGINS_ENABLED
	await releaseDataDir(dataDir)
})

describe("Writing Room, installed from the real package", () => {
	it("reports its genre", () => {
		expect(report.refused).toEqual([])
		expect(report.genres).toEqual([GENRE])
	})

	it("carries the manifest's pinned Auto-advance extent on its create pipeline's row", async () => {
		const { getSessionGenre } = await import("$lib/server/pipelines/entities/sessionGenres")
		const genre = await getSessionGenre(db as any, GENRE)
		expect((genre?.settings as Record<string, unknown> | undefined)?.autoAdvanceRuns).toBe("next")
	})

	it("a session of the genre reads Auto-advance on, to the next turn, and does not stand still", async () => {
		const id = await sessionOf(GENRE)
		expect(await autoAdvanceOfSession(id)).toEqual({ on: true, runs: "next" })
		const { turnStandstillOf } = await import("$lib/server/sessions/turnOrderPush")
		expect(await turnStandstillOf(id)).toBeNull()
	})

	it("a pub genre copied from it keeps the pinned extent, and so does its session", async () => {
		const { createPubGenre } = await import("$lib/server/pipelines/entities/pubGenres")
		const { getSessionGenre } = await import("$lib/server/pipelines/entities/sessionGenres")
		const { genreId } = await createPubGenre(db as any, {
			ownerSlug: "acme.lab",
			name: "writing-copy",
			label: "Writing copy",
			from: GENRE,
			scope: "all"
		})
		const copy = await getSessionGenre(db as any, genreId)
		expect((copy?.settings as Record<string, unknown> | undefined)?.autoAdvanceRuns).toBe("next")
		expect(await autoAdvanceOfSession(await sessionOf(genreId))).toEqual({ on: true, runs: "next" })
	})

	it("its settings form names no card or field by a bare slug", async () => {
		const { settingsForm } = await import("$lib/server/sessions/settingsForm")
		const form = await settingsForm(db as any, await sessionOf(GENRE), { userId: ownerId, isAdmin: true })
		const slugs = new Set(report.specs.map((s) => s.split("/").pop()!))
		const drawn = form.groups.flatMap((g) => [g.heading, ...g.fields.map((f) => f.label)])
		for (const s of slugs) expect(drawn, `bare '${s}'`).not.toContain(s)
		const answer = form.groups.find((g) => g.kind === "registration" && g.id.endsWith("/answer-form"))
		// The form draws an answer form card for this package; it reads in words.
		expect(answer?.heading).toBe("Answer form")
	})
})
