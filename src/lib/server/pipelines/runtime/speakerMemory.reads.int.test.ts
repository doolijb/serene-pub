/**
 * 🚧 The speaker's Memory through the host's lore read
 * (`sessions/speakerMemory.ts`): *Remembers as of* reads the other line at the
 * earlier date for the speaker's lore, *Nothing before* drops the History days
 * before the bar, what the speaker lived through in this session is theirs
 * (CM5), links formed after the Memory are not told, and a narrator turn, the
 * param off, no Memory and the Timeline off read as the session does.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import "@serene-pub/core-catalog"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import {
	insertCastMember,
	insertCharacterVersions,
	nextWriteOrder
} from "$lib/server/characters/versions"
import { insertLegacy } from "$lib/server/messages/store"
import { entryInsert } from "$lib/server/utils/lorebookEntries"
import { createHost } from "$lib/server/pipelines/runtime/host"
import {
	CHARACTER_LORE_TYPE_ID,
	HISTORY_TYPE_ID,
	WORLD_LORE_TYPE_ID
} from "$lib/shared/entries/types"
import {
	castMemoryColumns,
	type CastMemory
} from "$lib/shared/lorebooks/castMemory"
import { speakerMemoryReceiptsOf } from "$lib/server/sessions/speakerMemory"
import { allocate, render } from "$lib/server/pipelines/prompt/assemble"
import { CORE_TEMPLATE_ENGINE } from "$lib/server/pipelines/prompt/renderers"
import type { Decision } from "$lib/server/pipelines/ranking/select"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "speaker-memory-reads-secret" }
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
vi.mock("$lib/server/sessions/speakerInCast", async (importOriginal) => {
	const m =
		await importOriginal<typeof import("$lib/server/sessions/speakerInCast")>()
	return { ...m, loadSpeakerOfRef: vi.fn(m.loadSpeakerOfRef) }
})
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-speaker-memory-reads-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
}, 120_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

const db = () => testDb as unknown as Db
let n = 0
let position = 0

const NONE: CastMemory = { remembersAsOf: null, nothingBefore: null }

/**
 * A book with main and a line `Alt` forked at year 1200; History days on main
 * (1000, 1100, 1400, 1450) and on Alt (1250, 1350); undated Perpetual world
 * lore; Mira's private lore. Mira (card + member) is renamed *Mira Vale* from
 * year 1400. The session stands on main at year 1500, Mira seated.
 */
async function world() {
	const suffix = ++n
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const user = await createTestUser(testDb, `smr-${suffix}`)
	const [book] = await testDb
		.insert(schema.lorebooks)
		.values({ userId: user.id, name: `Book ${suffix}` } as never)
		.returning()
	const lorebookId = book!.id
	const [alt] = await testDb
		.insert(schema.lorebookBranches)
		.values({ lorebookId, name: "Alt", forkYear: 1200 } as never)
		.returning()
	const [card] = await testDb
		.insert(schema.characters)
		.values({ userId: user.id, name: "Mira", description: "…" } as never)
		.returning()
	const { member, base } = await insertCastMember(testDb as never, {
		lorebookId,
		binding: `{{char:Mira${suffix}}}`,
		characterId: card!.id,
		name: "Mira"
	})
	const { id: _id, ...rest } = base!
	await insertCharacterVersions(db(), [
		{
			...rest,
			year: 1400,
			name: "Mira Vale",
			nickname: null,
			follows: (rest.follows as string[]).filter(
				(f) => f !== "name" && f !== "nickname"
			),
			writeOrder: await nextWriteOrder(db())
		} as never
	])
	const [session] = await testDb
		.insert(schema.sessions)
		.values({
			userId: user.id,
			isGroup: false,
			name: `Run ${suffix}`,
			lorebookId,
			storyClockYear: 1500
		} as never)
		.returning()
	const sessionId = session!.id
	await testDb.insert(schema.sessionCharacters).values({
		sessionId,
		characterId: card!.id,
		castMemberId: member.id,
		position: 0,
		seatedByUserId: user.id
	} as never)

	const entry = async (
		typeId: string,
		name: string,
		over: Record<string, unknown> = {}
	) => {
		const [row] = await testDb
			.insert(schema.lorebookEntries)
			.values(
				entryInsert({
					typeId,
					lorebookId,
					name,
					content: `About ${name}.`,
					position: position++,
					...over
				} as never) as never
			)
			.returning({ id: schema.lorebookEntries.id })
		return row!.id
	}
	const day = (year: number, branchId: number | null = null) =>
		entry(HISTORY_TYPE_ID, `Day ${year}`, {
			year,
			branchId,
			keys: [`Day ${year}`]
		})
	const H = {
		d1000: await day(1000),
		d1100: await day(1100),
		d1400: await day(1400),
		d1450: await day(1450),
		a1250: await day(1250, alt!.id),
		a1350: await day(1350, alt!.id)
	}
	const perpetual = await entry(WORLD_LORE_TYPE_ID, "The Old Law", {
		constant: true
	})
	const secret = await entry(CHARACTER_LORE_TYPE_ID, "Mira's Letters", {
		lorebookBindingId: member.id
	})
	const scene = async (historyEntryId: number | null) => {
		const line = (
			await insertLegacy(db(), {
				sessionId,
				role: "assistant",
				content: "…",
				castMemberId: member.id
			} as never)
		).id
		await testDb.insert(schema.scenes).values({
			sessionId,
			lorebookId,
			channel: "main",
			openedAtMessageId: line,
			closedAtMessageId: line,
			summary: `Summary ${line}.`,
			summaryStatus: "done",
			historyEntryId
		} as never)
	}
	return {
		user,
		book: book!,
		alt: alt!,
		card: card!,
		member,
		sessionId,
		entry,
		H,
		perpetual,
		secret,
		scene
	}
}
type World = Awaited<ReturnType<typeof world>>

const setMemory = (w: World, memory: CastMemory) =>
	testDb
		.update(schema.characterVersions)
		.set(castMemoryColumns(memory) as never)
		.where(eq(schema.characterVersions.castMemberId, w.member.id))

const node = {
	key: "lore",
	definitionId: "core:query/lorebook-entries@1",
	definitionVersion: 1,
	kind: "query"
}
const hostFor = (w: World) =>
	createHost(db(), { sessionId: w.sessionId, userId: w.user.id }) as any
const readOn = (
	host: any,
	w: World,
	q: Record<string, unknown> = {}
): Promise<any[]> =>
	host.read("lorebook_entries", { sessionId: w.sessionId, ...q }, node)
const asMira = (w: World, q: Record<string, unknown> = {}) => ({
	currentCharacterId: w.card.id,
	...q
})
const read = (w: World, q: Record<string, unknown> = {}) =>
	readOn(hostFor(w), w, q)

const dayIds = (rows: any[]) =>
	rows.filter((r) => r.source === "history").map((r) => r.id as number)
const sorted = (ids: number[]) => [...ids].sort((a, b) => a - b)

describe("Remembers as of", () => {
	test("the speaker reads the other line at the earlier date; the session and the narrator read as they did", async () => {
		const w = await world()
		const { H } = w
		await setMemory(w, {
			remembersAsOf: { branchId: w.alt.id, date: { year: 1300 } },
			nothingBefore: null
		})
		const session = [H.d1000, H.d1100, H.d1400, H.d1450]
		expect(sorted(dayIds(await read(w)))).toEqual(sorted(session))
		const mira = await read(w, asMira(w))
		// Main to the fork (1200), Alt to the moment (1300).
		expect(sorted(dayIds(mira))).toEqual(
			sorted([H.d1000, H.d1100, H.a1250])
		)
		expect(speakerMemoryReceiptsOf(mira)).toEqual([
			expect.stringMatching(/^Read as Mira Vale remembers: Alt, /)
		])
		// Not Mira's turn: the session's reading, no receipt.
		expect(speakerMemoryReceiptsOf(await read(w))).toEqual([])
	})

	test("names and tags stay at the session's reading; undated and Perpetual lore are untouched", async () => {
		const w = await world()
		await setMemory(w, {
			remembersAsOf: { branchId: w.alt.id, date: { year: 1300 } },
			nothingBefore: null
		})
		const withMemory = await read(w, asMira(w))
		const plain = await read(w, asMira(w, { speakerMemory: false }))
		const secret = (rows: any[]) => rows.find((r) => r.id === w.secret)
		// The member is read at the session's moment (1500): renamed at 1400.
		expect(secret(plain).castMember).toBe("Mira Vale")
		expect(secret(withMemory).castMember).toBe("Mira Vale")
		const perpetual = (rows: any[]) => rows.find((r) => r.id === w.perpetual)
		expect(JSON.stringify(perpetual(withMemory))).toBe(
			JSON.stringify(perpetual(plain))
		)
	})

	test("a Memory on main reads main to that date", async () => {
		const w = await world()
		await setMemory(w, {
			remembersAsOf: { branchId: null, date: { year: 1150 } },
			nothingBefore: null
		})
		expect(sorted(dayIds(await read(w, asMira(w))))).toEqual(
			sorted([w.H.d1000, w.H.d1100])
		)
	})
})

describe("Nothing before", () => {
	test("drops History days earlier than the bar, keeps the bar's own day, undated and Perpetual lore", async () => {
		const w = await world()
		await setMemory(w, {
			remembersAsOf: null,
			nothingBefore: { year: 1100 }
		})
		const rows = await read(w, asMira(w))
		expect(sorted(dayIds(rows))).toEqual(
			sorted([w.H.d1100, w.H.d1400, w.H.d1450])
		)
		expect(rows.some((r) => r.id === w.perpetual)).toBe(true)
		expect(rows.some((r) => r.id === w.secret)).toBe(true)
		expect(speakerMemoryReceiptsOf(rows)).toEqual([
			expect.stringMatching(
				/^1 event before .*1100.* left out: Mira Vale remembers nothing before it$/
			)
		])
	})

	test("with Remembers as of too: the line's days, then the bar", async () => {
		const w = await world()
		await setMemory(w, {
			remembersAsOf: { branchId: w.alt.id, date: { year: 1300 } },
			nothingBefore: { year: 1200 }
		})
		const rows = await read(w, asMira(w))
		expect(dayIds(rows)).toEqual([w.H.a1250])
		expect(speakerMemoryReceiptsOf(rows)).toHaveLength(2)
	})

	test("a stored pair with the bar later than Remembers as of reads no events and does not throw", async () => {
		const w = await world()
		await setMemory(w, {
			remembersAsOf: { branchId: w.alt.id, date: { year: 1300 } },
			nothingBefore: { year: 1400 }
		})
		const rows = await read(w, asMira(w))
		expect(dayIds(rows)).toEqual([])
		expect(rows.some((r) => r.id === w.perpetual)).toBe(true)
	})
})

describe("what the speaker lived through in this session is theirs (CM5)", () => {
	test("a day behind this session's scenes stays though Remembers as of would cut it; other days follow the Memory", async () => {
		const w = await world()
		await w.scene(w.H.d1450)
		await setMemory(w, {
			remembersAsOf: { branchId: null, date: { year: 1150 } },
			nothingBefore: null
		})
		const rows = await read(w, asMira(w))
		expect(sorted(dayIds(rows))).toEqual(
			sorted([w.H.d1000, w.H.d1100, w.H.d1450])
		)
	})

	test("Nothing before still drops it when earlier", async () => {
		const w = await world()
		await w.scene(w.H.d1450)
		await w.scene(w.H.d1000)
		await setMemory(w, {
			remembersAsOf: { branchId: null, date: { year: 1150 } },
			nothingBefore: { year: 1100 }
		})
		const rows = await read(w, asMira(w))
		expect(sorted(dayIds(rows))).toEqual(sorted([w.H.d1100, w.H.d1450]))
	})
})

describe("links formed after the Memory are not told", () => {
	test("each end is told only of the links that stood by then", async () => {
		const w = await world()
		const x = await w.entry(WORLD_LORE_TYPE_ID, "The Gate")
		const y = await w.entry(WORLD_LORE_TYPE_ID, "The Yard")
		const relate = (values: Record<string, unknown>) =>
			testDb.insert(schema.narrativeRelationships).values({
				lorebookId: w.book.id,
				fromNodeId: null,
				toNodeId: null,
				fromEntryId: x,
				toEntryId: y,
				...values
			} as never)
		await relate({ relationshipType: "opens on", historyEntryId: w.H.d1000 })
		await relate({
			relationshipType: "was barred from",
			historyEntryId: w.H.d1450
		})
		await setMemory(w, {
			remembersAsOf: { branchId: w.alt.id, date: { year: 1300 } },
			nothingBefore: null
		})
		const said = (rows: any[]) =>
			(rows.find((r) => r.id === x)?.links ?? [])
				.map((l: any) => l.linkType)
				.sort()
		const q = { withLinks: true }
		expect(said(await read(w, q))).toEqual(["opens on", "was barred from"])
		expect(said(await read(w, asMira(w, q)))).toEqual(["opens on"])
		expect(said(await read(w, asMira(w, { ...q, speakerMemory: false })))).toEqual(
			["opens on", "was barred from"]
		)
	})
})

/**
 * Mira's ties: one to Bram formed at day 1000 (on main before the fork), one to
 * Cato formed at day 1450 (after the Memory). Both are renamed "… Vale" from
 * year 1400, so the session (year 1500) names them so whatever Mira remembers.
 */
async function withTies(w: World) {
	const addMember = async (name: string) => {
		const [card] = await testDb
			.insert(schema.characters)
			.values({ userId: w.user.id, name, description: "…" } as never)
			.returning()
		const { member, base } = await insertCastMember(testDb as never, {
			lorebookId: w.book.id,
			binding: `{{char:${name}${w.sessionId}}}`,
			characterId: card!.id,
			name
		})
		const { id: _id, ...rest } = base!
		await insertCharacterVersions(db(), [
			{
				...rest,
				year: 1400,
				name: `${name} Vale`,
				nickname: null,
				follows: (rest.follows as string[]).filter(
					(f) => f !== "name" && f !== "nickname"
				),
				writeOrder: await nextWriteOrder(db())
			} as never
		])
		return member
	}
	const bram = await addMember("Bram")
	const cato = await addMember("Cato")
	const tie = (toNodeId: number, relationshipType: string, historyEntryId: number) =>
		testDb.insert(schema.narrativeRelationships).values({
			lorebookId: w.book.id,
			fromNodeId: w.member.id,
			toNodeId,
			relationshipType,
			historyEntryId
		} as never)
	await tie(bram.id, "ally", w.H.d1000)
	await tie(cato.id, "rival", w.H.d1450)
	const x = await w.entry(WORLD_LORE_TYPE_ID, "The Gate")
	const y = await w.entry(WORLD_LORE_TYPE_ID, "The Yard")
	const link = (relationshipType: string, historyEntryId: number) =>
		testDb.insert(schema.narrativeRelationships).values({
			lorebookId: w.book.id,
			fromNodeId: null,
			toNodeId: null,
			fromEntryId: x,
			toEntryId: y,
			relationshipType,
			historyEntryId
		} as never)
	await link("opens on", w.H.d1000)
	await link("was barred from", w.H.d1450)
	return { bram, cato }
}

const REMEMBERS_1300: CastMemory = {
	remembersAsOf: { branchId: null, date: { year: 1300 } },
	nothingBefore: null
}

describe("the graph reads follow the speaker's Memory", () => {
	const graph = (w: World, table: string, q: Record<string, unknown> = {}) =>
		hostFor(w).read(
			table,
			{ sessionId: w.sessionId, currentCharacterId: w.card.id, ...q },
			{ key: "g", definitionId: "core:query/graph-context@1", definitionVersion: 1, kind: "query" }
		) as Promise<any>
	const told = (rows: any[] | null): string[] =>
		(rows ?? []).map((r) => r.counterpart ?? r.name).sort()
	const linkTypes = (rows: any[] | null): string[] =>
		(rows ?? []).map((l) => l.relationshipType).sort()

	test("graph_relationships: the ties formed by then are told, later ones not; names stay the session's", async () => {
		const w = await world()
		await withTies(w)
		const plain = told(await graph(w, "graph_relationships"))
		expect(plain).toEqual(["Bram Vale", "Cato Vale"])
		await setMemory(w, REMEMBERS_1300)
		expect(told(await graph(w, "graph_relationships"))).toEqual(["Bram Vale"])
	})

	test("graph_context (relationships-known) read first on a fresh host gets the Memory", async () => {
		const w = await world()
		await withTies(w)
		const all = JSON.stringify(await graph(w, "graph_context"))
		expect(all).toContain("Cato Vale")
		await setMemory(w, REMEMBERS_1300)
		const said = JSON.stringify(await graph(w, "graph_context"))
		expect(said).toContain("Bram Vale")
		expect(said).not.toContain("Cato")
		expect(JSON.stringify(await graph(w, "graph_context", { speakerMemory: false }))).toBe(all)
	})

	test("graph_entry_links: the links that stood by then", async () => {
		const w = await world()
		await withTies(w)
		expect(linkTypes(await graph(w, "graph_entry_links"))).toEqual([
			"opens on",
			"was barred from"
		])
		await setMemory(w, REMEMBERS_1300)
		expect(linkTypes(await graph(w, "graph_entry_links"))).toEqual(["opens on"])
		expect(
			linkTypes(await graph(w, "graph_entry_links", { speakerMemory: false }))
		).toEqual(["opens on", "was barred from"])
	})

	test("no Memory, or the param off: rows identical to a run with no Memory columns set", async () => {
		const w = await world()
		await withTies(w)
		const baseline = async () =>
			JSON.stringify([
				await graph(w, "graph_relationships"),
				await graph(w, "graph_context"),
				await graph(w, "graph_entry_links")
			])
		const before = await baseline()
		await setMemory(w, REMEMBERS_1300)
		const off = JSON.stringify([
			await graph(w, "graph_relationships", { speakerMemory: false }),
			await graph(w, "graph_context", { speakerMemory: false }),
			await graph(w, "graph_entry_links", { speakerMemory: false })
		])
		expect(off).toBe(before)
		await setMemory(w, NONE)
		expect(await baseline()).toBe(before)
	})

	test("a Memory with only Nothing before changes no tie", async () => {
		const w = await world()
		await withTies(w)
		const before = JSON.stringify(await graph(w, "graph_relationships"))
		await setMemory(w, { remembersAsOf: null, nothingBefore: { year: 1100 } })
		expect(JSON.stringify(await graph(w, "graph_relationships"))).toBe(before)
	})
})

describe("entries-named follows the speaker's Memory", () => {
	const named = async (w: World, params: Record<string, unknown> = {}) => {
		const { coreBindings } = await import(
			"$lib/server/pipelines/runtime/bindings"
		)
		const host = hostFor(w)
		const log: string[] = []
		const r = (await coreBindings()["core:query/entries-named@1"]!(
			{
				scope: { sessionId: w.sessionId, currentCharacterId: w.card.id },
				messages: [
					{
						id: 1,
						content:
							"Day 1000, Day 1100, Day 1250, Day 1350, Day 1400 and Day 1450."
					}
				],
				budget: { total: 100_000 },
				params: { entryTypes: [HISTORY_TYPE_ID], maxEntries: 50, ...params }
			} as never,
			{
				log: (_l: string, line: string) => log.push(line),
				read: (t: string, q?: unknown) => host.read(t, q)
			} as never
		)) as any
		return { rows: r.value.main as { entryId: number; name: string }[], log }
	}
	const ids = (rows: { entryId: number }[]) => sorted(rows.map((r) => r.entryId))

	test("an entry the Memory's line and date does not have is not named; the session's own are", async () => {
		const w = await world()
		await setMemory(w, {
			remembersAsOf: { branchId: w.alt.id, date: { year: 1300 } },
			nothingBefore: null
		})
		const r = await named(w)
		const { H } = w
		// Main to the fork (1200), Alt to the moment (1300).
		expect(ids(r.rows)).toEqual(sorted([H.d1000, H.d1100, H.a1250]))
		expect(r.log).toContainEqual(expect.stringMatching(/^Read as Mira Vale remembers: Alt, /))
		expect(ids((await named(w, { speakerMemory: false })).rows)).toEqual(
			sorted([H.d1000, H.d1100, H.d1400, H.d1450])
		)
	})

	test("Nothing before leaves out an earlier History row and says so", async () => {
		const w = await world()
		await setMemory(w, { remembersAsOf: null, nothingBefore: { year: 1100 } })
		const r = await named(w)
		expect(ids(r.rows)).toEqual(sorted([w.H.d1100, w.H.d1400, w.H.d1450]))
		expect(r.log).toContainEqual(
			expect.stringMatching(/^1 event before .*1100.* left out: Mira Vale remembers nothing before it$/)
		)
	})

	test("no Memory: identical rows and log", async () => {
		const w = await world()
		const a = await named(w)
		const b = await named(w, { speakerMemory: false })
		expect(JSON.stringify(a)).toBe(JSON.stringify(b))
		await setMemory(w, REMEMBERS_1300)
		await setMemory(w, NONE)
		expect(JSON.stringify(await named(w))).toBe(JSON.stringify(a))
	})
})

describe("no Memory set: the Memory reads cost no statement once session_cast was read", () => {
	const castNode = {
		key: "c",
		definitionId: "core:query/session-cast@1",
		definitionVersion: 1,
		kind: "query"
	}
	const statementsOf = async (fn: () => Promise<unknown>): Promise<number> => {
		const client = (
			testDb as unknown as { $client: { query: (...a: unknown[]) => unknown } }
		).$client
		const original = client.query.bind(client)
		let n = 0
		client.query = (...args: unknown[]) => {
			n++
			return original(...args)
		}
		try {
			await fn()
			return n
		} finally {
			client.query = original
		}
	}

	test("speaker_memory adds none; the graph reads add none over the param off", async () => {
		const w = await world()
		await withTies(w)
		const asked = { sessionId: w.sessionId, currentCharacterId: w.card.id }
		const run = async (table: string, q: Record<string, unknown>) => {
			const host = hostFor(w)
			await host.read("session_cast", { sessionId: w.sessionId }, castNode)
			return statementsOf(() => host.read(table, { ...asked, ...q }, node))
		}
		expect(await run("speaker_memory", {})).toBe(0)
		for (const table of ["graph_relationships", "graph_context", "graph_entry_links"])
			expect(await run(table, {})).toBe(await run(table, { speakerMemory: false }))
	})
})

const EXPECTED_NAMED_UNKNOWN_ON = 9
const EXPECTED_NAMED_UNKNOWN_OFF = 5

describe("no Memory set: pays nothing in any read order", () => {
	const GRAPH_TABLES = ["graph_context", "graph_relationships", "graph_entry_links"]
	const statementsOf = async (fn: () => Promise<unknown>): Promise<number> => {
		const client = (
			testDb as unknown as { $client: { query: (...a: unknown[]) => unknown } }
		).$client
		const original = client.query.bind(client)
		let count = 0
		client.query = (...args: unknown[]) => {
			count++
			return original(...args)
		}
		try {
			await fn()
			return count
		} finally {
			client.query = original
		}
	}
	const graphNode = {
		key: "g",
		definitionId: "core:query/graph-context@1",
		definitionVersion: 1,
		kind: "query"
	}
	/** Statements of two graph reads in a row on one fresh host, no `session_cast` read first. */
	const twice = async (w: World, table: string, q: Record<string, unknown>) => {
		const host = hostFor(w)
		const asked = { sessionId: w.sessionId, currentCharacterId: w.card.id, ...q }
		const first = await statementsOf(() => host.read(table, asked, graphNode))
		const second = await statementsOf(() => host.read(table, asked, graphNode))
		return { first, second }
	}

	test("a graph read first pays one existence check with the switch on, memoised for the run", async () => {
		const w = await world()
		await withTies(w)
		for (const table of GRAPH_TABLES) {
			const on = await twice(w, table, {})
			const off = await twice(w, table, { speakerMemory: false })
			expect(on.first).toBe(off.first + 1)
			expect(on.second).toBe(off.second)
		}
	})

	test("with the Timeline off a graph read first pays nothing over the param off", async () => {
		const w = await world()
		await withTies(w)
		await testDb
			.update(schema.lorebooks)
			.set({ timelineEnabled: false } as never)
			.where(eq(schema.lorebooks.id, w.book.id))
		for (const table of GRAPH_TABLES) {
			const on = await twice(w, table, {})
			const off = await twice(w, table, { speakerMemory: false })
			expect(on).toEqual(off)
		}
	})

	test("entries-named first, no Memory: no statement over the param off", async () => {
		const w = await world()
		const { coreBindings } = await import("$lib/server/pipelines/runtime/bindings")
		const named = async (params: Record<string, unknown>) => {
			const host = hostFor(w)
			return statementsOf(async () =>
				coreBindings()["core:query/entries-named@1"]!(
					{
						scope: { sessionId: w.sessionId, currentCharacterId: w.card.id },
						messages: [{ id: 1, content: "Day 1000 and Day 1100." }],
						budget: { total: 100_000 },
						params: { entryTypes: [HISTORY_TYPE_ID], maxEntries: 50, ...params }
					} as never,
					{
						log: () => {},
						read: (t: string, q?: unknown) => host.read(t, q)
					} as never
				)
			)
		}
		const on = await named({})
		const off = await named({ speakerMemory: false })
		// The Memory's lookup hands the session's reading to the match, which
		// does not read it a second time.
		expect(on).toBe(off - 1)
	})

	/** Statements of one `entries-named` run on a fresh host with the free lore read skipped (`knownToSpeaker: false`). */
	const namedUnknown = async (w: World, params: Record<string, unknown>) => {
		const { coreBindings } = await import("$lib/server/pipelines/runtime/bindings")
		const host = hostFor(w)
		return statementsOf(async () =>
			coreBindings()["core:query/entries-named@1"]!(
				{
					scope: { sessionId: w.sessionId, currentCharacterId: w.card.id },
					messages: [{ id: 1, content: "Day 1000 and Day 1100." }],
					budget: { total: 100_000 },
					params: {
						entryTypes: [HISTORY_TYPE_ID],
						maxEntries: 50,
						knownToSpeaker: false,
						...params
					}
				} as never,
				{
					log: () => {},
					read: (t: string, q?: unknown) => host.read(t, q)
				} as never
			)
		)
	}

	test("entries-named with knownToSpeaker off, Timeline on, no Memory: the existence check only, the session reading read once", async () => {
		const w = await world()
		const on = await namedUnknown(w, {})
		const off = await namedUnknown(w, { speakerMemory: false })
		expect(on).toBe(off + 1)
		expect(on).toBe(EXPECTED_NAMED_UNKNOWN_ON)
	})

	test("entries-named with knownToSpeaker off, Timeline off: Memory pays nothing", async () => {
		const w = await world()
		await testDb
			.update(schema.lorebooks)
			.set({ timelineEnabled: false } as never)
			.where(eq(schema.lorebooks.id, w.book.id))
		const on = await namedUnknown(w, {})
		const off = await namedUnknown(w, { speakerMemory: false })
		expect(on).toBe(off)
		expect(on).toBe(EXPECTED_NAMED_UNKNOWN_OFF)
	})

	test("a Memory only on another cast member: a graph read first reads what the param off reads", async () => {
		const w = await world()
		const { bram } = await withTies(w)
		await testDb
			.update(schema.characterVersions)
			.set(castMemoryColumns(REMEMBERS_1300) as never)
			.where(eq(schema.characterVersions.castMemberId, bram.id))
		const asked = { sessionId: w.sessionId, currentCharacterId: w.card.id }
		for (const table of GRAPH_TABLES) {
			const on = await hostFor(w).read(table, asked, graphNode)
			const off = await hostFor(w).read(
				table,
				{ ...asked, speakerMemory: false },
				graphNode
			)
			expect(JSON.stringify(on)).toBe(JSON.stringify(off))
		}
	})

	test("the speaker_memory memo hands out copies and follows a cast write", async () => {
		const w = await world()
		await setMemory(w, REMEMBERS_1300)
		const host = hostFor(w)
		const asked = { sessionId: w.sessionId, currentCharacterId: w.card.id }
		const a = await host.read("speaker_memory", asked, node)
		const b = await host.read("speaker_memory", asked, node)
		expect(a).toEqual(b)
		expect(a).not.toBe(b)
		a.memory.remembersAsOf.date.year = 1
		expect((await host.read("speaker_memory", asked, node)).memory).toEqual(
			b.memory
		)

		const { castWrite } = await import(
			"$lib/server/pipelines/runtime/sessionCastWrites"
		)
		const later: CastMemory = {
			remembersAsOf: { branchId: null, date: { year: 1100 } },
			nothingBefore: null
		}
		await castWrite(async () => {
			await setMemory(w, later)
		})
		const c = await host.read("speaker_memory", asked, node)
		expect(c.memory.remembersAsOf.date.year).toBe(1100)
	})

	test("a host write drops the memo: a commit that moves the session's reading is seen by the next read", async () => {
		const w = await world()
		await setMemory(w, { remembersAsOf: null, nothingBefore: { year: 1050 } })
		const host = hostFor(w)
		const asked = { sessionId: w.sessionId, currentCharacterId: w.card.id }
		const before = await host.read("speaker_memory", asked, node)
		expect(before).not.toBeNull()
		expect(await host.read("speaker_memory", asked, node)).toEqual(before)
		await host.commit(
			{ by: 3, unit: "years", cause: "action" },
			{
				key: "advance",
				definitionId: "core:outlet/advance-story-clock",
				definitionVersion: 1
			}
		)
		const after = await host.read("speaker_memory", asked, node)
		expect(after).not.toBeNull()
		expect(after.reading).not.toEqual(before.reading)
		expect(after.reading).toEqual(
			(await (await import("$lib/server/state/reading")).sessionReadingOf(
				db(),
				w.sessionId
			))
		)
	})
})

describe("where it does not apply", () => {
	const memories: CastMemory[] = [
		{
			remembersAsOf: { branchId: null, date: { year: 1150 } },
			nothingBefore: { year: 1050 }
		}
	]

	test("a narrator turn, the param off and no Memory read identically to a run with no Memory columns set", async () => {
		for (const memory of memories) {
			const w = await world()
			await w.scene(w.H.d1450)
			const baseline = {
				narrator: JSON.stringify(await read(w)),
				mira: JSON.stringify(await read(w, asMira(w)))
			}
			await setMemory(w, memory)
			expect(JSON.stringify(await read(w))).toBe(baseline.narrator)
			expect(
				JSON.stringify(await read(w, asMira(w, { speakerMemory: false })))
			).toBe(baseline.mira)
			await setMemory(w, NONE)
			expect(JSON.stringify(await read(w, asMira(w)))).toBe(baseline.mira)
		}
	})

	test("no Memory set: no further read for the speaker, and none when the param is off", async () => {
		const w = await world()
		const sessions = await import("$lib/server/sessions/speakerInCast")
		vi.mocked(sessions.loadSpeakerOfRef).mockClear()
		await read(w, asMira(w, { speakerInCast: false }))
		expect(sessions.loadSpeakerOfRef).not.toHaveBeenCalled()
		await setMemory(w, memories[0]!)
		await read(w, asMira(w, { speakerInCast: false, speakerMemory: false }))
		expect(sessions.loadSpeakerOfRef).not.toHaveBeenCalled()
		await read(w, asMira(w, { speakerInCast: false }))
		expect(sessions.loadSpeakerOfRef).toHaveBeenCalledTimes(1)
	})

	test("with the Timeline off the Memory is ignored, stored values kept", async () => {
		const w = await world()
		await setMemory(w, {
			remembersAsOf: { branchId: w.alt.id, date: { year: 1300 } },
			nothingBefore: { year: 1100 }
		})
		await testDb
			.update(schema.lorebooks)
			.set({ timelineEnabled: false } as never)
			.where(eq(schema.lorebooks.id, w.book.id))
		const on = JSON.stringify(await read(w, asMira(w)))
		const off = JSON.stringify(await read(w, asMira(w, { speakerMemory: false })))
		expect(on).toBe(off)
		expect(speakerMemoryReceiptsOf(await read(w, asMira(w)))).toEqual([])
		const [row] = await testDb
			.select()
			.from(schema.characterVersions)
			.where(eq(schema.characterVersions.castMemberId, w.member.id))
		expect(row!.nothingBeforeYear).toBe(1100)
	})
})

describe("the session's date and write dating never move with a Memory", () => {
	test("the story clock, the write date and session_cast's story time are the session's", async () => {
		const w = await world()
		const { loreWriteDateOf, sessionStoryNowOf } = await import(
			"$lib/server/state/storyTime"
		)
		const castTime = async () =>
			JSON.stringify(
				(
					(await hostFor(w).read(
						"session_cast",
						{ sessionId: w.sessionId, currentCharacterId: w.card.id },
						{ key: "c", definitionId: "core:query/session-cast@1", definitionVersion: 1, kind: "query" }
					)) as any
				).storyTime
			)
		const before = {
			write: JSON.stringify(await loreWriteDateOf(db(), w.sessionId)),
			now: JSON.stringify(await sessionStoryNowOf(db(), w.sessionId)),
			cast: await castTime()
		}
		await setMemory(w, {
			remembersAsOf: { branchId: w.alt.id, date: { year: 1300 } },
			nothingBefore: { year: 1100 }
		})
		const host = hostFor(w)
		await readOn(host, w, asMira(w))
		expect(JSON.stringify(await loreWriteDateOf(db(), w.sessionId))).toBe(
			before.write
		)
		expect(JSON.stringify(await sessionStoryNowOf(db(), w.sessionId))).toBe(
			before.now
		)
		expect(await castTime()).toBe(before.cast)
		expect(JSON.parse(before.now).year).toBe(1500)
	})
})

describe("currentDate (CM3)", () => {
	const history = (year: number, asRemembered = false): Decision => ({
		candidate: {
			id: `h${year}`,
			source: "history",
			tokens: 5,
			signals: {},
			payload: {
				id: year,
				content: "Things happened.",
				year,
				...(asRemembered ? { asRemembered: true } : {})
			}
		},
		score: 0.5,
		reason: "filled_scored",
		included: true,
		why: "scored"
	})
	const run = (storyTime: unknown, asRemembered = false) =>
		render({
			allocation: allocate([history(1300, asRemembered)], { budgetTotal: 100 }),
			engine: CORE_TEMPLATE_ENGINE,
			messages: [{ id: 1, role: "user", content: "hello" }],
			template: "[{{{currentDate}}}]",
			...(storyTime ? { templateContext: { storyTime } } : {})
		} as never)

	test("a history allocation read at a speaker's Memory (asRemembered) and no present prints no date", async () => {
		const r = await run({ timeline: true, now: null, calendar: null }, true)
		expect(r.rendered).not.toMatch(/1300/)
		expect(r.rendered).not.toMatch(/current date/i)
	})

	test("no Memory, timeline on, no present: the newest allocated day prints, as before", async () => {
		const r = await run({ timeline: true, now: null, calendar: null })
		expect(r.rendered).toContain("1300")
	})

	test("the lore read marks the speaker's own History days asRemembered, never the shared rows or the days behind this session's scenes", async () => {
		const w = await world()
		await w.scene(w.H.d1450)
		await setMemory(w, REMEMBERS_1300)
		const marked = (rows: any[]) =>
			rows
				.filter((r) => r.source === "history" && r.asRemembered === true)
				.map((r) => r.id as number)
		const rows = await read(w, asMira(w))
		expect(sorted(marked(rows))).toEqual(sorted([w.H.d1000, w.H.d1100]))
		expect(sorted(dayIds(rows))).toEqual(sorted([w.H.d1000, w.H.d1100, w.H.d1450]))
		expect(marked(await read(w))).toEqual([])
		expect(marked(await read(w, asMira(w, { speakerMemory: false })))).toEqual([])
	})

	test("the session's own now still wins, and a caller with no timeline reads the newest allocated day as always", async () => {
		const clock = await run({
			timeline: true,
			now: { year: 1500, from: "session" },
			calendar: null
		})
		expect(clock.rendered).toContain("1500")
		const none = await run(undefined)
		expect(none.rendered).toContain("1300")
		const bare = await run({ now: null, calendar: null })
		expect(bare.rendered).toContain("1300")
	})
})

const RECEIPT = /^Read as Mira Vale remembers: the main line, /

/** One graph node through `coreBindings()`, as the `named` helper runs `entries-named`. */
async function viaBindings(
	w: World,
	nodeId: string,
	params: Record<string, unknown> = {}
) {
	const { coreBindings } = await import("$lib/server/pipelines/runtime/bindings")
	const host = hostFor(w)
	const log: string[] = []
	const r = (await coreBindings()[nodeId]!(
		{
			scope: { sessionId: w.sessionId, currentCharacterId: w.card.id },
			messages: [],
			budget: { total: 100_000 },
			params
		} as never,
		{
			log: (_l: string, line: string) => log.push(line),
			countTokens: (t: string) => Math.ceil(t.length / 4),
			read: (t: string, q?: unknown) => host.read(t, q)
		} as never
	)) as any
	return { value: r.value, log }
}

describe("the relationship steps say what the Memory did", () => {
	for (const nodeId of [
		"core:query/relationships-known@1",
		"core:query/relationships-perspectives@1"
	]) {
		test(`${nodeId}: ties formed later are not told and the receipt is logged; off and no Memory read as the session does`, async () => {
			const w = await world()
			const { bram, cato } = await withTies(w)
			// Both seated, each with a tie back to Mira, so both nodes have ties to tell.
			for (const [m, at, i] of [
				[bram, w.H.d1000, 1],
				[cato, w.H.d1450, 2]
			] as const) {
				await testDb.insert(schema.sessionCharacters).values({
					sessionId: w.sessionId,
					characterId: m.characterId,
					castMemberId: m.id,
					position: i,
					seatedByUserId: w.user.id
				} as never)
				await testDb.insert(schema.narrativeRelationships).values({
					lorebookId: w.book.id,
					fromNodeId: m.id,
					toNodeId: w.member.id,
					relationshipType: "regards",
					historyEntryId: at
				} as never)
			}
			const none = await viaBindings(w, nodeId)
			expect(JSON.stringify(none.value)).toContain("Cato Vale")
			expect(none.log.filter((l) => RECEIPT.test(l))).toEqual([])
			expect(JSON.stringify(await viaBindings(w, nodeId, { speakerMemory: false }))).toBe(
				JSON.stringify(none)
			)
			await setMemory(w, REMEMBERS_1300)
			const on = await viaBindings(w, nodeId)
			expect(JSON.stringify(on.value)).toContain("Bram Vale")
			expect(JSON.stringify(on.value)).not.toContain("Cato")
			expect(on.log.filter((l) => RECEIPT.test(l))).toHaveLength(1)
			const off = await viaBindings(w, nodeId, { speakerMemory: false })
			expect(JSON.stringify(off)).toBe(JSON.stringify(none))
		})
	}

	test("relationship-search@1 logs the receipt once, with links present", async () => {
		const w = await world()
		await withTies(w)
		await setMemory(w, REMEMBERS_1300)
		const r = await viaBindings(w, "core:query/relationship-search@1", { share: 0.2 })
		expect(r.log.filter((l) => RECEIPT.test(l))).toHaveLength(1)
		expect(JSON.stringify(r.value)).not.toContain("Cato")
	})
})

describe("what the speaker lived through in this session is theirs: ties and entries-named (CM5)", () => {
	const told = async (w: World) =>
		JSON.stringify(
			(await viaBindings(w, "core:query/relationships-perspectives@1")).value
		)

	test("a tie dated by a History day behind this session's scenes stays told; a tie dated by another later day does not", async () => {
		const w = await world()
		await withTies(w)
		await setMemory(w, REMEMBERS_1300)
		expect(await told(w)).not.toContain("Cato")
		await w.scene(w.H.d1400)
		expect(await told(w)).not.toContain("Cato")
		await w.scene(w.H.d1450)
		const lived = await told(w)
		expect(lived).toContain("Cato Vale")
		expect(lived).toContain("Bram Vale")
	})

	const days = "Day 1000, Day 1100, Day 1400 and Day 1450."
	const named = async (w: World) => {
		const { coreBindings } = await import("$lib/server/pipelines/runtime/bindings")
		const host = hostFor(w)
		const r = (await coreBindings()["core:query/entries-named@1"]!(
			{
				scope: { sessionId: w.sessionId, currentCharacterId: w.card.id },
				messages: [{ id: 1, content: days }],
				budget: { total: 100_000 },
				params: { entryTypes: [HISTORY_TYPE_ID], maxEntries: 50 }
			} as never,
			{
				log: () => {},
				read: (t: string, q?: unknown) => host.read(t, q)
			} as never
		)) as any
		return sorted(
			(r.value.main as { entryId: number }[]).map((e) => e.entryId)
		)
	}

	test("entries-named names a day behind this session's scenes though Remembers as of cuts it", async () => {
		const w = await world()
		await w.scene(w.H.d1450)
		await setMemory(w, {
			remembersAsOf: { branchId: null, date: { year: 1150 } },
			nothingBefore: null
		})
		expect(await named(w)).toEqual(sorted([w.H.d1000, w.H.d1100, w.H.d1450]))
	})

	test("Nothing before later than the lived day still drops it", async () => {
		const w = await world()
		await w.scene(w.H.d1450)
		await setMemory(w, {
			remembersAsOf: { branchId: null, date: { year: 1150 } },
			nothingBefore: { year: 1460 }
		})
		expect(await named(w)).toEqual([])
	})
})
