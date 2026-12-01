/**
 * `RunReads` (p6-12 w4): the genre catalogue (once per run) and the session's
 * reading (the `session_cast` memo's rule), each proved by: a write inside the
 * run is seen by the next read, a write between two runs is seen by the
 * second, a failed read is not remembered, and a second read with no write
 * between sends no statement for that entry. Two hosts share nothing.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { startStatementProfile } from "$lib/server/utils/statementProfile"
import { defineAttributeSlot } from "@serene-pub/sdk"
import "@serene-pub/core-catalog"
import { genreKeeping } from "$lib/server/utils/testGenre"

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
// A call the test controls: `__test: "hold"` waits for `gate`; anything else is the real `hostCall`.
let gate: Promise<void> = Promise.resolve()
vi.mock("$lib/server/pipelines/runtime/host.call", async (importOriginal) => {
	const real =
		await importOriginal<typeof import("$lib/server/pipelines/runtime/host.call")>()
	return {
		...real,
		hostCall: async (args: any, payload: any, ...rest: any[]) => {
			if (payload?.__test === "hold") {
				await gate
				return { ok: true }
			}
			return (real.hostCall as any)(args, payload, ...rest)
		}
	}
})
// The ruleset turn the test controls: `rulesetEffect` runs in place of the
// ruleset's own writes (a line fork, an own-lorebook creation); unset, the real turn.
let rulesetEffect: (() => Promise<void>) | null = null
vi.mock("$lib/server/rulesets/resolve", async (importOriginal) => {
	const real = await importOriginal<typeof import("$lib/server/rulesets/resolve")>()
	return {
		...real,
		resolveRulesetTurn: async (...args: any[]) => {
			if (!rulesetEffect) return (real.resolveRulesetTurn as any)(...args)
			await rulesetEffect()
			return { ok: { facts: {} } }
		}
	}
})
// The catalogue the test controls: the real one, a seats-on genre and a
// dynamic one whose label the test moves; `listCalls` counts catalogue reads
// and `failNextList` fails the next.
let listCalls = 0
let failNextList = false
let dynamicLabel = "Heroine"
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (importOriginal) => {
	const real =
		await importOriginal<typeof import("$lib/server/pipelines/entities/sessionGenres")>()
	const SEATS_ON = {
		genreId: "test:genre/seats-on",
		name: "Seats on",
		shape: { writes: { seats: true } }
	}
	return {
		...real,
		listSessionGenres: async (db: any) => {
			listCalls++
			if (failNextList) {
				failNextList = false
				throw new Error("boom")
			}
			return [
				...(await real.listSessionGenres(db)),
				SEATS_ON,
				{
					genreId: "test:genre/dynamic",
					name: "Dynamic",
					shape: {},
					playerLabel: dynamicLabel
				}
			]
		},
		getSessionGenre: async (db: any, id: string) =>
			id === SEATS_ON.genreId ? SEATS_ON : real.getSessionGenre(db, id)
	}
})

const entriesNode = {
	key: "lore",
	definitionId: "core:query/lorebook-entries@1"
} as never
const castNode = { key: "read", definitionId: "core:query/session-cast@1" } as never
const settingsNode = {
	key: "settings",
	definitionId: "core:query/session-settings@1"
} as never
const BENCH = {
	key: "bench",
	definitionId: "core:outlet/set-seat-bench",
	definitionVersion: 1
} as never
const ADVANCE = {
	key: "advance",
	definitionId: "core:outlet/advance-story-clock",
	definitionVersion: 1
} as never
const stubIo = { to: () => ({ emit() {} }), emit() {} } as never

const LAMPS = "test:slot/runreads-lamps@1"
const WORLD_GENRE = "test:genre/runreads-world"

let userId: number
let characterId: number
let bookId: number
let sessionId: number
let otherSessionId: number
let dynamicSessionId: number
let n = 0

const makeHost = async (forSession?: number, asUser?: number) => {
	const { createHost } = await import("$lib/server/pipelines/runtime/host")
	return createHost(
		db as never,
		{
			sessionId: forSession ?? sessionId,
			userId,
			runId: `runreads-run-${++n}`,
			io: stubIo
		} as never
	)
}
type Host = Awaited<ReturnType<typeof makeHost>>

const entriesOf = (host: Host, forSession = sessionId) =>
	host.read!("lorebook_entries", { sessionId: forSession }, entriesNode) as Promise<unknown>
const castOf = async (host: Host, forSession = sessionId) =>
	(await host.read!("session_cast", { sessionId: forSession }, castNode)) as any
const settingsOf = async (host: Host, forSession = sessionId) =>
	(await host.read!("session_settings", { sessionId: forSession }, settingsNode)) as any

/** Statements `fn` sends whose first app frame is in `file`. */
async function statementsFrom<T>(file: string, fn: () => Promise<T>) {
	const profile = startStatementProfile(db)
	let value: T
	let phases: ReturnType<typeof profile.stop> = []
	try {
		value = await fn()
	} finally {
		phases = profile.stop()
	}
	return {
		value,
		statements: phases.flatMap((p) => p.sites).filter((s) => s.includes(file)).length
	}
}
const readingStatements = <T>(fn: () => Promise<T>) => statementsFrom("state/reading.ts", fn)

const clockOf = async (id: number) => {
	const [row] = await db
		.select({ day: schema.sessions.storyClockDay })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, id))
	return row!.day
}

const messageIn = async (forSession: number) => {
	const [legacy] = await db
		.insert(schema.sessionMessages)
		.values({ sessionId: forSession, role: "assistant", content: "…" })
		.returning()
	await db.insert(schema.messages).values({ id: legacy!.id, sessionId: forSession, role: "assistant" })
}

const ownBookIdOf = async (forSession: number) =>
	(
		await db
			.select({ id: schema.lorebooks.id })
			.from(schema.lorebooks)
			.where(eq(schema.lorebooks.sessionId, forSession))
	)[0]?.id ?? null

const lineOf = async (forSession: number) =>
	(
		await db
			.select({ line: schema.sessions.lorebookBranchId })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, forSession))
	)[0]!.line

/** A person with a lore write mode. */
async function writerWorld(a: { mode: "full" | "review" }) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const user = await createTestUser(db, `runreads-writer-${++n}`)
	await db.insert(schema.userSettings).values({ userId: user.id, loreWriteMode: a.mode })
	return { user }
}

/** A session reading a lorebook its person does not own, with no notes yet. */
async function freshSession(forUser: number, extra: Record<string, unknown> = {}) {
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId: forUser, isGroup: false, name: `runreads-fresh-${++n}`, ...extra } as never)
		.returning()
	return session!.id
}

/** A lorebook, an original session on it and a branch of it still riding its line. */
async function forkWorld() {
	const { user } = await writerWorld({ mode: "full" })
	const { insertOwnBook } = await import("$lib/server/lorebooks/ownBook")
	const [book] = await db
		.insert(schema.lorebooks)
		.values({ userId: user.id, name: `Fork book ${++n}` } as never)
		.returning()
	const on = async (extra: Record<string, unknown>) => {
		const id = await freshSession(user.id, {
			genreId: WORLD_GENRE,
			lorebookId: book!.id,
			storyClockYear: 3,
			storyClockMonth: 2,
			storyClockDay: 5,
			...extra
		})
		await insertOwnBook(db as never, {
			sessionId: id,
			userId: user.id,
			name: null,
			overlayOf: book!.id,
			primaryRuleset: "core:ruleset/freeform@1",
			rulesetVersion: null
		})
		return id
	}
	const original = await on({})
	const branch = await on({ branchOfSessionId: original, lineOnFirstWrite: true })
	return { user, bookId: book!.id, original, branch }
}

const rulesetTask = async (forSession: number) => {
	const { coreBindings } = await import("$lib/server/pipelines/runtime/bindings")
	return (coreBindings() as any)["core:task/ruleset-resolve@1"]!(
		{ scope: { sessionId: forSession } },
		{}
	)
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-run-reads-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await db.insert(schema.systemSettings).values({ id: 1 }).onConflictDoNothing()
	const lamps = defineAttributeSlot(LAMPS, {
		type: "integer",
		descriptor: "How many lamps the world has lit.",
		appliesTo: ["world"],
		scope: "world",
		config: { min: 0, max: 5 }
	})
	genreKeeping(WORLD_GENRE, { name: { en: "Run reads" }, family: "test", slots: [lamps], events: {} })
	const { createTestUser } = await import("$lib/server/utils/testDb")
	userId = (await createTestUser(db, "runreads-owner")).id
	const [character] = await db
		.insert(schema.characters)
		.values({ userId, name: "Alice", description: "A knight." })
		.returning()
	characterId = character!.id
	const [book] = await db
		.insert(schema.lorebooks)
		.values({ userId, name: "Book" } as never)
		.returning()
	bookId = book!.id
	const make = async (name: string, extra: Record<string, unknown>) => {
		const [session] = await db
			.insert(schema.sessions)
			.values({ userId, isGroup: false, name, ...extra } as never)
			.returning()
		await db
			.insert(schema.sessionCharacters)
			.values({ sessionId: session!.id, characterId, isActive: true })
		return session!.id
	}
	sessionId = await make("runreads", {
		genreId: "test:genre/seats-on",
		lorebookId: bookId,
		storyClockYear: 10,
		storyClockMonth: 4,
		storyClockDay: 1
	})
	otherSessionId = await make("runreads-other", { lorebookId: bookId })
	dynamicSessionId = await make("runreads-dynamic", { genreId: "test:genre/dynamic" })
}, 60_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

describe("RunReads: the session's reading", () => {
	it("(d) a second read in one run sends no reading statement", async () => {
		const host = await makeHost()
		const first = await readingStatements(() => entriesOf(host))
		expect(first.statements).toBeGreaterThan(0)
		const second = await readingStatements(() => entriesOf(host))
		expect(second.statements).toBe(0)
		expect(second.value).toStrictEqual(first.value)
	})

	it("(a) a castWrite clock move is seen by the next read", async () => {
		const host = await makeHost()
		await entriesOf(host)
		const before = (await castOf(host)).storyTime.now
		expect((await readingStatements(() => entriesOf(host))).statements).toBe(0)
		const { castWrite } = await import("$lib/server/pipelines/runtime/sessionCastWrites")
		const { advanceSessionStoryClock } = await import("$lib/server/state/storyTime")
		const day = await clockOf(sessionId)
		await castWrite(() => advanceSessionStoryClock(db as never, sessionId, 1, "days"))
		expect(await clockOf(sessionId)).not.toBe(day)
		expect((await readingStatements(() => entriesOf(host))).statements).toBeGreaterThan(0)
		expect((await castOf(host)).storyTime.now).not.toStrictEqual(before)
		// And it is memoised again afterwards.
		expect((await readingStatements(() => entriesOf(host))).statements).toBe(0)
	})

	it("(a) an own-lorebook creation by a create-lore-entry commit is seen by the next read", async () => {
		const w = await writerWorld({ mode: "review" })
		const session = await freshSession(w.user.id, { genreId: WORLD_GENRE, lorebookId: bookId })
		await messageIn(session)
		const host = await makeHost(session, w.user.id)
		await castOf(host, session)
		await entriesOf(host, session)
		expect((await readingStatements(() => entriesOf(host, session))).statements).toBe(0)
		expect(await ownBookIdOf(session)).toBeNull()
		const made: any = await host.commit!(
			{ name: "Mira", content: "A baker." },
			{ key: "file", definitionId: "core:outlet/create-lore-entry" } as never
		)
		expect(made.route).toBe("own-book")
		expect(await ownBookIdOf(session)).not.toBeNull()
		expect((await readingStatements(() => entriesOf(host, session))).statements).toBeGreaterThan(0)
		expect((await readingStatements(() => entriesOf(host, session))).statements).toBe(0)
	})

	it("(a) a line fork by a set-state write is seen by the next read", async () => {
		const w = await forkWorld()
		const host = await makeHost(w.branch, w.user.id)
		await castOf(host, w.branch)
		await entriesOf(host, w.branch)
		expect((await readingStatements(() => entriesOf(host, w.branch))).statements).toBe(0)
		const before = await lineOf(w.branch)
		const { stateBindings } = await import("$lib/server/pipelines/runtime/bindings.state")
		const out: any = await stateBindings({ runId: `runreads-fork-${++n}` })["core:task/set-state@1"]!(
			{
				scope: { sessionId: w.branch },
				params: { mode: "apply" },
				changes: [{ owner: { kind: "lorebook", id: w.bookId }, slotId: LAMPS, value: 2 }]
			},
			{} as never
		)
		expect(out.value.refused ?? []).toEqual([])
		expect(await lineOf(w.branch)).not.toBe(before)
		expect((await readingStatements(() => entriesOf(host, w.branch))).statements).toBeGreaterThan(0)
		expect((await readingStatements(() => entriesOf(host, w.branch))).statements).toBe(0)
	})

	it("(a) a refused set-state value that created the own lorebook is seen by the next read", async () => {
		const w = await writerWorld({ mode: "full" })
		const session = await freshSession(w.user.id, { genreId: WORLD_GENRE, lorebookId: bookId })
		const host = await makeHost(session, w.user.id)
		await castOf(host, session)
		await entriesOf(host, session)
		expect((await readingStatements(() => entriesOf(host, session))).statements).toBe(0)
		expect(await ownBookIdOf(session)).toBeNull()
		const { stateBindings } = await import("$lib/server/pipelines/runtime/bindings.state")
		const out: any = await stateBindings({ runId: `runreads-refuse-${++n}` })[
			"core:query/resolve-state-changes@1"
		]!(
			{ scope: { sessionId: session }, changes: [{ owner: "world", slot: LAMPS, value: 99 }] },
			{} as never
		)
		expect(out.value.refused).toHaveLength(1)
		expect(out.value.changes ?? []).toEqual([])
		expect(await ownBookIdOf(session)).not.toBeNull()
		expect((await readingStatements(() => entriesOf(host, session))).statements).toBeGreaterThan(0)
		expect((await readingStatements(() => entriesOf(host, session))).statements).toBe(0)
	})

	it("(a) a ruleset task that forks the line is seen by the next read", async () => {
		const w = await forkWorld()
		const host = await makeHost(w.branch, w.user.id)
		await castOf(host, w.branch)
		await entriesOf(host, w.branch)
		expect((await readingStatements(() => entriesOf(host, w.branch))).statements).toBe(0)
		const before = await lineOf(w.branch)
		rulesetEffect = async () => {
			const { ensureSessionLine } = await import("$lib/server/lorebooks/sessionLine")
			await ensureSessionLine(db as never, w.branch)
		}
		try {
			await rulesetTask(w.branch)
		} finally {
			rulesetEffect = null
		}
		expect(await lineOf(w.branch)).not.toBe(before)
		expect((await readingStatements(() => entriesOf(host, w.branch))).statements).toBeGreaterThan(0)
		expect((await readingStatements(() => entriesOf(host, w.branch))).statements).toBe(0)
	})

	it("(a) a ruleset task that creates the own lorebook is seen by the next read", async () => {
		const w = await writerWorld({ mode: "full" })
		const session = await freshSession(w.user.id, { genreId: WORLD_GENRE, lorebookId: bookId })
		const host = await makeHost(session, w.user.id)
		await castOf(host, session)
		await entriesOf(host, session)
		expect((await readingStatements(() => entriesOf(host, session))).statements).toBe(0)
		expect(await ownBookIdOf(session)).toBeNull()
		rulesetEffect = async () => {
			const { ownBookFor } = await import("$lib/server/lorebooks/ownBook")
			await ownBookFor(db as never, session)
		}
		try {
			await rulesetTask(session)
		} finally {
			rulesetEffect = null
		}
		expect(await ownBookIdOf(session)).not.toBeNull()
		expect((await readingStatements(() => entriesOf(host, session))).statements).toBeGreaterThan(0)
		expect((await readingStatements(() => entriesOf(host, session))).statements).toBe(0)
	})

	it("(a) a bench commit and an advance-story-clock commit are seen by the next read", async () => {
		const host = await makeHost()
		await entriesOf(host)
		expect((await readingStatements(() => entriesOf(host))).statements).toBe(0)
		const out = (await host.commit!(
			{ seat: `character:${characterId}`, benched: true },
			BENCH
		)) as Record<string, unknown>
		expect(out).toMatchObject({ written: true })
		expect((await readingStatements(() => entriesOf(host))).statements).toBeGreaterThan(0)
		expect((await readingStatements(() => entriesOf(host))).statements).toBe(0)
		const before = (await castOf(host)).storyTime.now
		await host.commit!({ by: 1, unit: "days", cause: "action" }, ADVANCE)
		expect((await readingStatements(() => entriesOf(host))).statements).toBeGreaterThan(0)
		expect((await castOf(host)).storyTime.now).not.toStrictEqual(before)
		await db
			.update(schema.sessionCharacters)
			.set({ isActive: true })
			.where(eq(schema.sessionCharacters.sessionId, sessionId))
	})

	it("a read while a call is in flight goes to the database", async () => {
		const host = await makeHost()
		await entriesOf(host)
		let release!: () => void
		gate = new Promise<void>((r) => (release = r))
		const held = host.call!({ __test: "hold" }, castNode, {} as never)
		try {
			expect((await readingStatements(() => entriesOf(host))).statements).toBeGreaterThan(0)
			expect((await readingStatements(() => entriesOf(host))).statements).toBeGreaterThan(0)
		} finally {
			release()
			await held
		}
		expect((await readingStatements(() => entriesOf(host))).statements).toBeGreaterThan(0)
		expect((await readingStatements(() => entriesOf(host))).statements).toBe(0)
	})

	it("(b) a write between two runs is seen by the second host", async () => {
		const first = await makeHost()
		await entriesOf(first)
		const before = (await castOf(first)).storyTime.now
		await db
			.update(schema.sessions)
			.set({ storyClockDay: (await clockOf(sessionId))! + 1 })
			.where(eq(schema.sessions.id, sessionId))
		const second = await makeHost()
		expect((await readingStatements(() => entriesOf(second))).statements).toBeGreaterThan(0)
		expect((await castOf(second)).storyTime.now).not.toStrictEqual(before)
	})

	it("(c) a failed read is not remembered", async () => {
		const host = await makeHost()
		const c = (db as unknown as { $client: { query: (...a: unknown[]) => unknown } }).$client
		const original = c.query
		let failed = false
		c.query = (...args: unknown[]) => {
			if (!failed && (new Error().stack ?? "").includes("state/reading.ts")) {
				failed = true
				return Promise.reject(new Error("boom"))
			}
			return original.apply(c, args)
		}
		try {
			await expect(entriesOf(host)).rejects.toBeDefined()
		} finally {
			c.query = original
		}
		expect(failed).toBe(true)
		expect((await readingStatements(() => entriesOf(host))).statements).toBeGreaterThan(0)
		expect((await readingStatements(() => entriesOf(host))).statements).toBe(0)
	})

	it("a hit is a copy: mutating one result never shows in the next", async () => {
		const host = await makeHost()
		await entriesOf(host)
		const first = (await castOf(host)) as any
		first.storyTime.now = "mutated"
		const second = await castOf(host)
		expect(second.storyTime.now).not.toBe("mutated")
	})

	it("two hosts (two runs, two sessions) share nothing", async () => {
		const a = await makeHost()
		const b = await makeHost(otherSessionId)
		await entriesOf(a)
		expect((await readingStatements(() => entriesOf(a))).statements).toBe(0)
		expect(
			(await readingStatements(() => entriesOf(b, otherSessionId))).statements
		).toBeGreaterThan(0)
	})
})

describe("RunReads: the genre catalogue", () => {
	const genreStatements = <T>(fn: () => Promise<T>) =>
		statementsFrom("entities/sessionGenres.ts", fn)

	it("(d) a second read in one run sends no catalogue statement", async () => {
		const host = await makeHost(dynamicSessionId)
		const first = await genreStatements(() => settingsOf(host, dynamicSessionId))
		expect(first.statements).toBeGreaterThan(0)
		const second = await genreStatements(() => settingsOf(host, dynamicSessionId))
		expect(second.statements).toBe(0)
		expect(second.value.playerLabel).toBe(first.value.playerLabel)
	})

	it("(a) a read while a call is in flight goes to the database", async () => {
		const host = await makeHost(dynamicSessionId)
		await settingsOf(host, dynamicSessionId)
		let release!: () => void
		gate = new Promise<void>((r) => (release = r))
		const held = host.call!({ __test: "hold" }, castNode, {} as never)
		const calls = listCalls
		try {
			await settingsOf(host, dynamicSessionId)
			await settingsOf(host, dynamicSessionId)
			expect(listCalls).toBeGreaterThanOrEqual(calls + 2)
		} finally {
			release()
			await held
		}
		// Back to the held catalogue once the call has ended.
		const after = listCalls
		await settingsOf(host, dynamicSessionId)
		await settingsOf(host, dynamicSessionId)
		expect(listCalls).toBe(after)
	})

	it("(b) a catalogue change between two runs is seen by the second host", async () => {
		const first = await makeHost(dynamicSessionId)
		expect((await settingsOf(first, dynamicSessionId)).playerLabel).toBe(dynamicLabel)
		dynamicLabel = "Hero"
		try {
			expect((await settingsOf(first, dynamicSessionId)).playerLabel).toBe("Heroine")
			const second = await makeHost(dynamicSessionId)
			expect((await settingsOf(second, dynamicSessionId)).playerLabel).toBe("Hero")
		} finally {
			dynamicLabel = "Heroine"
		}
	})

	it("(c) a failed read is not remembered", async () => {
		const host = await makeHost(dynamicSessionId)
		failNextList = true
		await expect(settingsOf(host, dynamicSessionId)).rejects.toBeDefined()
		const calls = listCalls
		expect((await settingsOf(host, dynamicSessionId)).playerLabel).toBe("Heroine")
		expect(listCalls).toBe(calls + 1)
		await settingsOf(host, dynamicSessionId)
		expect(listCalls).toBe(calls + 1)
	})

	it("a hit is a copy: mutating one result never shows in the next", async () => {
		const host = await makeHost(dynamicSessionId)
		const first = await settingsOf(host, dynamicSessionId)
		first.playerLabel = "mutated"
		expect((await settingsOf(host, dynamicSessionId)).playerLabel).toBe("Heroine")
	})

	it("two hosts share nothing", async () => {
		const a = await makeHost(dynamicSessionId)
		const b = await makeHost(dynamicSessionId)
		await settingsOf(a, dynamicSessionId)
		const calls = listCalls
		await settingsOf(b, dynamicSessionId)
		expect(listCalls).toBe(calls + 1)
	})
})

describe("the status relay's speaker name", () => {
	it("is read once for a run: a second fill sends no card statement and shows the same name", async () => {
		const { createStatusRelay } = await import("$lib/server/pipelines/runtime/runStatus")
		const relay = createStatusRelay({
			db: db as never,
			sessionId,
			runId: `runreads-status-${++n}`,
			live: { status: async () => {} } as never,
			kind: "reply",
			speaker: `character:${characterId}` as never,
			userId
		})
		const text = { i18n: { en: "{speaker} is typing" } }
		const first = await statementsFrom("prompt/seatCards.ts", () => relay.fill(text))
		const second = await statementsFrom("prompt/seatCards.ts", () => relay.fill(text))
		expect(first.statements).toBeGreaterThan(0)
		expect(second.statements).toBe(0)
		expect(second.value).toStrictEqual(first.value)
		expect(first.value.vars?.speaker).toBe("Alice")
	})
})
