/**
 * 🚧 `core:query/earlier-scenes@1`, the binding: the session's eligible scenes
 * with the block's share of the budget. Which scenes show is Assemble's call
 * (`assembleTranscriptFit.int.test.ts`).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import { historyValues } from "$lib/server/pipelines/testing/fixtures"
import { CORE_TEMPLATE_ENGINE } from "$lib/server/pipelines/prompt/renderers"
import { SHIPPED_CONTEXT_TEMPLATE } from "$lib/server/pipelines/entities/contextTemplateDefaults"
import { SEED_MESSAGE_ID } from "$lib/server/pipelines/prompt/messages"
import type { TestDb } from "$lib/server/utils/testDb"

let testDb: TestDb
let dataDir: string
let ownerId: number

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "earlier-scenes-query-secret" }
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
	autoEnqueueLorebook: async () => {}
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-earlier-scenes-query-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import(
		"$lib/server/pipelines/boot/bootstrap"
	)
	await bootstrapPipelines(testDb)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(testDb, "earlier-scenes-query-owner")).id
}, 240_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

let seq = 0
async function makeSession() {
	const [lorebook] = await testDb
		.insert(schema.lorebooks)
		.values({ name: `Earlier Query Book ${++seq}`, userId: ownerId })
		.returning()
	await testDb
		.insert(schema.lorebookEntries)
		.values(
			historyValues([
				{ lorebookId: lorebook.id, year: 5, month: 1, day: 2 }
			])
		)
	const [session] = await testDb
		.insert(schema.sessions)
		.values({
			userId: ownerId,
			isGroup: false,
			lorebookId: lorebook.id,
			storyClockYear: 5,
			storyClockMonth: 1,
			storyClockDay: 2,
			metadata: {}
		})
		.returning()
	return { ...session, lorebookId: lorebook.id }
}

async function addScene(
	sessionId: number,
	lorebookId: number,
	start: number,
	over: Partial<typeof schema.scenes.$inferInsert> = {}
) {
	await testDb.insert(schema.scenes).values({
		sessionId,
		lorebookId,
		channel: "main",
		openedAtMessageId: start,
		closedAtMessageId: start + 3,
		summary: `Summary from ${start}.`,
		summaryStatus: "done",
		...over
	})
}

async function query(input: Record<string, unknown>) {
	const { coreBindings } = await import(
		"$lib/server/pipelines/runtime/bindings"
	)
	const { createHost } = await import("$lib/server/pipelines/runtime/host")
	const sessionId = (input as any)?.scope?.sessionId
	const host = createHost(testDb as unknown as Db, {
		sessionId,
		userId: ownerId
	})
	return (await coreBindings()["core:query/earlier-scenes@1"]!(
		input as never,
		// The host answers what the speaker's cast did (`speakerInCast`, on by default).
		{
			log: () => {},
			read: (t: string, q?: unknown) => (host as any).read(t, q)
		} as never
	)) as any
}

describe("core:query/earlier-scenes@1", () => {
	it("returns the eligible scenes and floor(0.15 x total) by default", async () => {
		const s = await makeSession()
		await addScene(s.id, s.lorebookId, 10)
		const r = await query({
			scope: { sessionId: s.id },
			budget: { total: 1001 },
			params: {}
		})
		expect(r.kind).toBe("ok")
		expect(r.value.main.maxTokens).toBe(150)
		expect(r.value.main.scenes).toEqual([
			expect.objectContaining({
				summary: "Summary from 10.",
				firstLineId: 10,
				openedStoryClock: null
			})
		])
	}, 60_000)

	it("honours share, and falls back to 0.15 for one outside [0, 1]", async () => {
		const s = await makeSession()
		const at = async (share: unknown) =>
			(
				await query({
					scope: { sessionId: s.id },
					budget: { total: 2000 },
					params: { share }
				})
			).value.main.maxTokens
		expect(await at(0.5)).toBe(1000)
		expect(await at(0)).toBe(0)
		expect(await at(1.5)).toBe(300)
		expect(await at("x")).toBe(300)
	}, 60_000)

	it("gives null with no budget, or one without a positive total", async () => {
		const s = await makeSession()
		for (const budget of [
			undefined,
			{},
			{ total: 0 },
			{ total: Number.NaN }
		]) {
			const r = await query({
				scope: { sessionId: s.id },
				budget,
				params: {}
			})
			expect(r.value.main.maxTokens).toBeNull()
		}
	}, 60_000)

	it("halts with its sentence when the run is not scoped to a session", async () => {
		const r = await query({
			scope: {},
			budget: { total: 1000 },
			params: {}
		})
		expect(r).toMatchObject({
			kind: "halt",
			reason: expect.stringContaining(
				"there is no session to read earlier scenes from — the run is not scoped to a session"
			)
		})
	}, 60_000)

	it("a session with no done scene reads no scenes, and Assemble renders it as with no port", async () => {
		const s = await makeSession()
		await addScene(s.id, s.lorebookId, 10, {
			summaryStatus: "none",
			summary: ""
		})
		const r = await query({
			scope: { sessionId: s.id },
			budget: { total: 1000 },
			params: {}
		})
		expect(r.value.main.scenes).toEqual([])
		const { coreBindings } = await import(
			"$lib/server/pipelines/runtime/bindings"
		)
		const lines = [
			{ id: 1, role: "user", name: "Jody", message: "Hello." },
			{
				id: SEED_MESSAGE_ID,
				role: "assistant",
				name: "Aria",
				message: ""
			}
		]
		const run = async (extra: Record<string, unknown>) =>
			(
				(await coreBindings()["core:task/assemble@2"]!(
					{
						template: {
							source: SHIPPED_CONTEXT_TEMPLATE,
							engine: CORE_TEMPLATE_ENGINE
						},
						decisions: [],
						messages: lines,
						budget: { total: 1000 },
						templateContext: { instructions: "You're Aria." },
						connection: {
							metadata: { wireMode: "chat", midSystem: "fold" }
						},
						...extra
					} as never,
					{
						countTokens: (t: string) => Math.ceil(t.length / 4)
					} as never
				)) as any
			).value
		const withPort = await run({ earlierScenes: r.value.main })
		const without = await run({})
		expect(JSON.stringify(withPort.context)).toBe(
			JSON.stringify(without.context)
		)
	}, 60_000)

	it("Story's reply spec carries the earlier-scenes query, so Story Minimal (which keeps the reply) has the node", async () => {
		const { storyRespondSpec } = await import("@serene-pub/core-catalog")
		expect(JSON.stringify(storyRespondSpec())).toMatch(
			/"definitionId":"core:query\/earlier-scenes"/
		)
	})
})

describe("core:query/earlier-scenes@1 with the speaker's Nothing before", () => {
	/** Mira speaks every scene, opened in year 1000 and year 1450; a card-less scene clock is kept. */
	async function memoryWorld(bar: { year: number } | null) {
		const { insertCastMember } = await import("$lib/server/characters/versions")
		const { insertLegacy } = await import("$lib/server/messages/store")
		const { castMemoryColumns } = await import(
			"$lib/shared/lorebooks/castMemory"
		)
		const s = await makeSession()
		const [card] = await testDb
			.insert(schema.characters)
			.values({ userId: ownerId, name: "Mira", description: "…" } as never)
			.returning()
		const { member } = await insertCastMember(testDb as never, {
			lorebookId: s.lorebookId,
			binding: `{{char:Mira${s.id}}}`,
			characterId: card!.id,
			name: "Mira"
		})
		await testDb.insert(schema.sessionCharacters).values({
			sessionId: s.id,
			characterId: card!.id,
			castMemberId: member.id,
			position: 0,
			seatedByUserId: ownerId
		} as never)
		const { eq } = await import("drizzle-orm")
		await testDb
			.update(schema.characterVersions)
			.set(
				castMemoryColumns({ remembersAsOf: null, nothingBefore: bar }) as never
			)
			.where(eq(schema.characterVersions.castMemberId, member.id))
		const scene = async (year: number | null) => {
			const line = (
				await insertLegacy(testDb as unknown as Db, {
					sessionId: s.id,
					role: "assistant",
					content: "…",
					castMemberId: member.id
				} as never)
			).id
			await addScene(s.id, s.lorebookId, line, {
				closedAtMessageId: line,
				openedStoryClockYear: year
			})
			return line
		}
		return {
			s,
			card: card!,
			early: await scene(1000),
			late: await scene(1450),
			unclocked: await scene(null)
		}
	}

	const ask = async (
		w: Awaited<ReturnType<typeof memoryWorld>>,
		extra: Record<string, unknown>,
		lore: boolean
	) => {
		const { coreBindings } = await import(
			"$lib/server/pipelines/runtime/bindings"
		)
		const { createHost } = await import("$lib/server/pipelines/runtime/host")
		const host = createHost(testDb as unknown as Db, {
			sessionId: w.s.id,
			userId: ownerId
		}) as any
		const log: string[] = []
		const tables: string[] = []
		const scope = { sessionId: w.s.id, currentCharacterId: w.card.id }
		// A lore read earlier in the run, as the lanes make, carries the Memory.
		if (lore)
			await host.read("lorebook_entries", scope, {
				key: "lore",
				definitionId: "core:query/lorebook-entries@1",
				definitionVersion: 1,
				kind: "query"
			})
		// The run's cast read, as every respond run makes it first.
		await host.read("session_cast", { sessionId: w.s.id }, {
			key: "c",
			definitionId: "core:query/session-cast@1",
			definitionVersion: 1,
			kind: "query"
		})
		const { statements, result } = await countStatements(async () =>
			(await coreBindings()["core:query/earlier-scenes@1"]!(
				{ scope, budget: { total: 1000 }, params: {}, ...extra } as never,
				{
					log: (_l: string, line: string) => log.push(line),
					read: (t: string, q?: unknown) => {
						tables.push(t)
						return host.read(t, q)
					}
				} as never
			)) as any
		)
		const r = result as any
		return {
			starts: (r.value.main.scenes as { firstLineId: number }[]).map(
				(x) => x.firstLineId
			),
			log,
			tables,
			statements
		}
	}

	it("scenes before the bar are left out, scenes with no clock kept: no firsthandFor and no prior lore read needed", async () => {
		const w = await memoryWorld({ year: 1100 })
		const r = await ask(w, {}, false)
		expect(r.starts).toEqual([w.late, w.unclocked])
		expect(r.log).toContainEqual(
			expect.stringMatching(
				/^1 scene summary before .*1100.* left out: Mira remembers nothing before it$/
			)
		)
	})

	it("with the in-cast behaviour off the bar still applies and speaker_in_cast is not asked", async () => {
		const w = await memoryWorld({ year: 1100 })
		const r = await ask(w, { params: { speakerInCast: false } }, false)
		expect(r.starts).toEqual([w.late, w.unclocked])
		expect(r.tables).toContain("speaker_memory")
		expect(r.tables).not.toContain("speaker_in_cast")
	})

	it("the param off: unchanged, whatever the Memory", async () => {
		const w = await memoryWorld({ year: 1100 })
		const r = await ask(w, { params: { speakerMemory: false } }, true)
		expect(r.starts).toEqual([w.early, w.late, w.unclocked])
		expect(r.log.some((l) => l.includes("remembers nothing"))).toBe(false)
		expect(r.tables).not.toContain("speaker_memory")
	})

	it("no Memory set: every scene kept, and no statement beyond what the same read costs with the param off", async () => {
		const none = await memoryWorld(null)
		const off = await ask(
			none,
			{ params: { speakerInCast: false, speakerMemory: false } },
			false
		)
		const on = await ask(none, { params: { speakerInCast: false } }, false)
		expect(on.starts).toHaveLength(3)
		expect(on.tables).not.toContain("speaker_in_cast")
		expect(on.statements).toBe(off.statements)
	})
})

async function countStatements<T>(
	fn: () => Promise<T>
): Promise<{ result: T; statements: number }> {
	const client = (
		testDb as unknown as { $client: { query: (...a: unknown[]) => unknown } }
	).$client
	const original = client.query.bind(client)
	let statements = 0
	client.query = (...args: unknown[]) => {
		statements++
		return original(...args)
	}
	try {
		return { result: await fn(), statements }
	} finally {
		client.query = original
	}
}
