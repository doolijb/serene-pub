/**
 * Manual is Auto-advance off, wherever it arrives from: a SillyTavern group
 * whose activation strategy is manual imports with `autoAdvance: false` on its
 * session (and the warning that says so), the other strategies write nothing;
 * a create whose turn-order swap maps to Manual starts on the default option
 * with `autoAdvance: false`.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import encode from "png-chunks-encode"
import extract from "png-chunks-extract"
import text from "png-chunk-text"
import { PNG } from "pngjs"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import {
	isRelevantImportPath,
	isSillyTavernChatHistoryPath,
	relativeToDataRoot,
	resolveSillyTavernDataRoot
} from "$lib/shared/utils/sillyTavernPaths"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let testDb: TestDb
let dataDir: string
let stDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "auto-advance-manual-test-secret" }
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))
vi.mock("$lib/server/embedding/vectorizationQueue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {},
	autoEnqueueLorebook: async () => {}
}))
vi.mock("$lib/server/annotations/queue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	enqueueLorebookAnnotation: vi.fn(() => {})
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

function pngBytes(): Buffer {
	const png = new PNG({ width: 1, height: 1 })
	png.data.fill(255)
	return PNG.sync.write(png)
}

function cardPng(name: string): Buffer {
	const chunks = extract(pngBytes())
	const card = {
		spec: "chara_card_v2",
		spec_version: "2.0",
		data: {
			name,
			description: `${name}, a regular.`,
			personality: "",
			scenario: "",
			first_mes: "Hello.",
			mes_example: "",
			creator_notes: "",
			system_prompt: "",
			post_history_instructions: "",
			alternate_greetings: [],
			tags: [],
			creator: "",
			character_version: "",
			extensions: {}
		}
	}
	chunks.splice(
		chunks.findIndex((c) => c.name === "IEND"),
		0,
		text.encode("chara", Buffer.from(JSON.stringify(card), "utf8").toString("base64"))
	)
	return Buffer.from(encode(chunks))
}

const group = (id: string, name: string, strategy: number) =>
	JSON.stringify({
		id,
		name,
		members: ["Aria.png", "Bram.png"],
		disabled_members: [],
		allow_self_responses: false,
		activation_strategy: strategy,
		generation_mode: 0,
		chat_metadata: {},
		chat_id: `${id}-chat`,
		chats: [`${id}-chat`]
	})

const TREE: Record<string, string | Buffer> = {
	"SillyTavern/data/default-user/characters/Aria.png": cardPng("Aria"),
	"SillyTavern/data/default-user/characters/Bram.png": cardPng("Bram"),
	"SillyTavern/data/default-user/groups/1.json": group("1", "Manual Night", 2),
	"SillyTavern/data/default-user/groups/2.json": group("2", "Natural Night", 0)
}

const noopEmit = () => {}
const adminSocket = (userId: number) => ({ user: { id: userId, isAdmin: true } }) as any
const fakeSocket = (uid: number) =>
	({
		user: { id: uid, isAdmin: false },
		io: {
			sockets: {
				adapter: { rooms: { get: () => undefined } },
				sockets: { get: () => undefined, values: () => [].values() }
			},
			to: () => ({ emit: () => {} })
		}
	}) as any

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-auto-advance-manual-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	stDir = path.join(dataDir, "picked")
	for (const [rel, contents] of Object.entries(TREE)) {
		const abs = path.join(stDir, rel)
		await fs.mkdir(path.dirname(abs), { recursive: true })
		await fs.writeFile(abs, contents)
	}
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb)
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const fieldsOf = async (sessionId: number) =>
	(await testDb.select({ g: schema.sessions.genreFields }).from(schema.sessions).where(eq(schema.sessions.id, sessionId)))[0]!
		.g as Record<string, unknown> | null

describe("a SillyTavern group's activation strategy", () => {
	test("manual imports with Auto-advance off and says so; the others write nothing", async () => {
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const user = await createTestUser(testDb, "auto-advance-import")
		const { importStartSillyTavernSession, importStageSillyTavernFiles, importScanSillyTavern, importExecuteSillyTavern } =
			await import("./import")
		const socket = adminSocket(user.id)

		const all = (await fs.readdir(stDir, { recursive: true })).map((p) => String(p).split(path.sep).join("/"))
		const files: string[] = []
		for (const p of all) if ((await fs.stat(path.join(stDir, p))).isFile()) files.push(p)
		const root = resolveSillyTavernDataRoot(files)!
		const relevant = files
			.map((p) => ({ picked: p, relativePath: relativeToDataRoot(p, root) }))
			.filter((f) => isRelevantImportPath(f.relativePath) && !isSillyTavernChatHistoryPath(f.relativePath))

		const started = await importStartSillyTavernSession.handler(socket, {}, noopEmit)
		const importSessionId = started.importSessionId!
		const manifest: Array<{ relativePath: string; length: number }> = []
		const chunks: Buffer[] = []
		for (const f of relevant) {
			const buf = await fs.readFile(path.join(stDir, f.picked))
			manifest.push({ relativePath: f.relativePath, length: buf.length })
			chunks.push(buf)
		}
		const staged = await importStageSillyTavernFiles.handler(
			socket,
			{ importSessionId, manifest, blob: Buffer.concat(chunks) },
			noopEmit
		)
		expect(staged.success).toBe(true)
		const scan = await importScanSillyTavern.handler(socket, { importSessionId, deferredSessionPaths: [] }, noopEmit)
		expect(scan.success).toBe(true)
		const result = await importExecuteSillyTavern.handler(socket, { importSessionId, selectedData: scan.data! }, noopEmit)
		expect(result.errors ?? []).toEqual([])

		const named = async (name: string) =>
			(await testDb.select().from(schema.sessions).where(eq(schema.sessions.name, name)))[0]!
		const manual = await named("Manual Night")
		const natural = await named("Natural Night")
		expect((await fieldsOf(manual.id))?.autoAdvance).toBe(false)
		expect(natural.genreFields == null || !("autoAdvance" in (natural.genreFields as object))).toBe(true)
		const warnings = result.warnings ?? []
		expect(warnings.filter((w) => w.includes("Auto-advance off"))).toEqual([
			expect.stringContaining("Manual Night")
		])
		expect(warnings.some((w) => w.includes("Natural Night"))).toBe(false)
	})
})

describe("a create that swaps Story's turn order to Manual", () => {
	test("starts on the default option with Auto-advance off", async () => {
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const user = await createTestUser(testDb, "auto-advance-create")
		const { sessionsCreateHandler } = await import("$lib/server/sockets/sessions")
		const res: any = await sessionsCreateHandler.handler(
			fakeSocket(user.id),
			{
				session: {
					name: "Swapped to Manual",
					genreId: "core:genre/story",
					swaps: [
						{
							spec: "core:spec/story-turn-order",
							node: "decide.rules.strategy",
							definition: "core:task/turn-manual@1"
						}
					]
				},
				characterIds: [],
				personaIds: [],
				characterPositions: {},
				tags: []
			} as any,
			() => {}
		)
		expect(res?.error, res?.error).toBeUndefined()
		const [row] = await testDb.select().from(schema.sessions).where(eq(schema.sessions.id, res.session.id))
		expect(row!.turnOrderOption).toBeNull()
		expect((row!.genreFields as Record<string, unknown>).autoAdvance).toBe(false)
	})
})
