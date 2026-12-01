/**
 * 🚧 Statement baseline for a lean genre (`utils/leanGenreFixture.ts`: one
 * reply pipeline, nothing else registered, a lorebook with the timeline off)
 * over the real reply road (`runReply`, real handlers, real DB); only the
 * model is faked.
 *
 * Counts the SQL statements of one reply in two phases: during the reply, and
 * after it returns until the session's events have settled. Each phase has a
 * `<=` ceiling pinned at the measured value. Rule: a change that raises a
 * ceiling must say why in its report.
 */
import { appendFileSync } from "node:fs"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { createHash } from "crypto"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { LEAN_GENRE_ID, publishLeanGenre } from "$lib/server/utils/leanGenreFixture"
import {
	describePhases,
	startStatementProfile,
	type StatementPhase
} from "$lib/server/utils/statementProfile"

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

/** Every prompt the fake model was sent, whole. */
const prompts: string[] = []

class FakeAdapter {
	injected: unknown
	constructor(_p: unknown) {}
	abort() {}
	async preflight() {}
	withStops() {
		return this
	}
	withCompiledPrompt(p: unknown) {
		this.injected = p
		return this
	}
	withStreaming() {
		return this
	}
	async generateText() {
		const { prompt, messages } = (this.injected ?? {}) as {
			prompt?: unknown
			messages?: unknown
		}
		prompts.push(JSON.stringify({ prompt, messages }))
		return {
			compiledPrompt: this.injected,
			isAborted: false,
			completionResult: async (onContent: (c: string) => void) => {
				onContent("A voice answers.")
			}
		}
	}
}
vi.mock("$lib/server/utils/getConnectionAdapter", () => ({
	getConnectionAdapter: async () => ({ Adapter: FakeAdapter })
}))

/** Statements during the reply and after it returns (events settled), second world. */
const DURING_CEILING = 317
const AFTER_CEILING = 10
// The split falls where the await order puts it; the total is the stable quantity.
const TOTAL_CEILING = 327

const AT = new Date("2026-01-01T00:00:00.000Z")
let userId: number

/** A lean-genre session, its lorebook's timeline off, with one waiting line. */
async function world() {
	const [book] = await db
		.insert(schema.lorebooks)
		.values({ userId, name: "Book", timelineEnabled: false } as never)
		.returning()
	const [session] = await db
		.insert(schema.sessions)
		.values({
			userId,
			isGroup: false,
			name: "Session",
			genreId: LEAN_GENRE_ID,
			lorebookId: book!.id
		} as never)
		.returning()
	await db.insert(schema.sessionMessages).values({
		sessionId: session!.id,
		userId,
		role: "user",
		content: "Hello there.",
		createdAt: AT,
		updatedAt: AT
	} as never)
	return { sessionId: session!.id }
}

const fakeSocket = (uid: number) => ({ user: { id: uid }, io: {} }) as never

/** One reply: its prompt and the statements it cost, by phase. */
async function reply(w: { sessionId: number }) {
	const { runReply } = await import("$lib/server/utils/runReply")
	const { settleSessionEvents } = await import(
		"$lib/server/pipelines/runtime/sessionEvents"
	)
	prompts.length = 0
	const profile = startStatementProfile(db, "during")
	let out
	let phases: StatementPhase[]
	try {
		out = await runReply({
			socket: fakeSocket(userId),
			emitToUser: () => {},
			sessionId: w.sessionId,
			userId,
			turn: { kind: "respond" } as never
		})
		profile.phase("after")
		await settleSessionEvents()
	} finally {
		phases = profile.stop()
	}
	expect(out.ok, out.error).toBe(true)
	expect(prompts.length).toBe(1)
	return { prompt: prompts[0]!, phases }
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex")
/** With `KN2_SHA_LOG` set, each evidence line is also appended there. */
const note = (line: string) => {
	console.info(line)
	if (process.env.KN2_SHA_LOG) appendFileSync(process.env.KN2_SHA_LOG, line + "\n")
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-statement-floor-lean-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const { bootstrapPipelines } = await import(
		"$lib/server/pipelines/boot/bootstrap"
	)
	await bootstrapPipelines(db)
	await publishLeanGenre(db)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	userId = (await createTestUser(db, "statement-floor-lean")).id

	const [textConn] = await db
		.insert(schema.connections)
		.values({ name: "Text", type: "koboldcpp", baseUrl: "http://text" })
		.returning()
	const { ensureConnectionModel } = await import(
		"$lib/server/connections/models"
	)
	const modelId = (await ensureConnectionModel(
		db,
		textConn!.id,
		"default-7b"
	))!.id
	const [sampling] = await db
		.insert(schema.samplingConfigs)
		.values({
			name: "default",
			isImmutable: false,
			values: { contextTokens: 8192, responseTokens: 200, temperature: 0.1 },
			enabled: ["contextTokens", "responseTokens", "temperature"]
		} as never)
		.returning()
	const { setCapabilityDefault } = await import(
		"$lib/server/connections/capabilityDefaults"
	)
	await setCapabilityDefault(db, "text->text", {
		connectionId: textConn!.id,
		connectionModelId: modelId,
		samplingConfigId: sampling!.id
	})
})

afterAll(async () => {
	await releaseDataDir(dataDir)
})

describe("Lean genre: statements per reply", () => {
	it("a reply costs no more than its ceilings, and two fresh worlds give one prompt", async () => {
		const first = await reply(await world())
		const second = await reply(await world())
		note(
			`[statement floor lean genre] sha256=${sha(first.prompt)} first ${first.phases[0]!.count}+${first.phases[1]!.count}; second ${describePhases(second.phases)}`
		)
		expect(first.prompt).toContain("Hello there.")
		expect(second.prompt).toBe(first.prompt)
		// Ceilings are the measured values. A change that raises one says why in its report.
		expect(second.phases[0]!.count).toBeLessThanOrEqual(DURING_CEILING)
		expect(second.phases[1]!.count).toBeLessThanOrEqual(AFTER_CEILING)
		expect(second.phases[0]!.count + second.phases[1]!.count).toBeLessThanOrEqual(TOTAL_CEILING)
	})
})
