/**
 * 🚧 The session's actions listing (`listSessionFunctions`): its entries, their order and their fields are the
 * recorded ones (`fixtures/sessionFunctionsListing.json`) for Story, Guide, Lair and a plain session, each with
 * and without the summarizer and read-aloud registrations in force. An in-force action the genre's list judged
 * and left out is not loaded a second time; one the genre never offered still is, and the statements say so.
 * Record with `RP2_RECORD=1`.
 */
import { beforeAll, describe, expect, it } from "vitest"
import fs from "fs/promises"
import path from "path"
import { createTestDb, type TestDb } from "$lib/server/utils/testDb"
import * as schema from "$lib/server/db/schema"
import { bootstrapPipelines } from "$lib/server/pipelines/boot/bootstrap"
import { listSessionFunctions } from "$lib/server/pipelines/entities/sessionGenres"
import { effectiveRegistrations } from "$lib/server/pipelines/registrations/resolve"
import { actionRegistration, rowOfDecl, rowOfDrop } from "$lib/server/pipelines/registrations/rows"
import { upsertRow } from "$lib/server/pipelines/registrations/write"

const FIXTURE = path.join(__dirname, "fixtures", "sessionFunctionsListing.json")
const GENRES = {
	story: "core:genre/story",
	guide: "core:genre/guide",
	lair: "core:genre/lair",
	plain: "core:genre/chat"
} as const

let db: TestDb
let userId: number
let seq = 0

beforeAll(async () => {
	db = await createTestDb()
	await bootstrapPipelines(db)
	const [u] = await db.insert(schema.users).values({ username: "rp2-lister", isAdmin: false }).returning()
	userId = u!.id
}, 60_000)

const newSession = async (genreId: string): Promise<number> => {
	seq++
	const [s] = await db.insert(schema.sessions).values({ userId, isGroup: false, genreId }).returning()
	return s!.id
}

const actionIdentitiesOf = (regs: ReadonlyArray<{ trigger: { family: string } }>) =>
	regs.filter((r) => r.trigger.family === "action").map((r) => (r.trigger as unknown as { action: string }).action)

const isSummarizerOrReadAloud = (identity: string) => /#(summarize-|close-out|read-aloud-on-settle)/.test(identity)

/** Every summarizer and read-aloud action the session has in force, dropped by a row of the session's own. */
const dropThem = async (sessionId: number) => {
	const resolved = await effectiveRegistrations(db, sessionId)
	for (const r of resolved!.effective)
		if (r.trigger.family === "action" && isSummarizerOrReadAloud((r.trigger as unknown as { action: string }).action))
			await upsertRow(db, rowOfDrop(r.key, { kind: "session", sessionId }, "owner"))
}

/** The summarizer and read-aloud actions every genre may carry, registered on the session by rows of its own. */
const registerThem = async (sessionId: number, identities: readonly string[]) => {
	for (const identity of identities) {
		const decl = actionRegistration(identity)
		await upsertRow(db, rowOfDecl(decl, { kind: "session", sessionId }, "owner"))
	}
}

const statementsOf = async (work: () => Promise<unknown>): Promise<string[]> => {
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client
	const original = client.query
	const bound = original.bind(client)
	const seen: string[] = []
	client.query = (...args: unknown[]) => {
		const q = args[0]
		seen.push(typeof q === "string" ? q : String((q as { text?: unknown } | null)?.text ?? q))
		return bound(...args)
	}
	try {
		await work()
	} finally {
		client.query = original
	}
	return seen
}

/** The by-identity reload: a `pipeline_specs` select that names one slug and takes one row. */
const reloads = (sql: string[]) => sql.filter((s) => /from "pipeline_specs"/.test(s) && /limit \$2/.test(s) && /"slug" = \$1/.test(s)).length

describe("the actions listing", () => {
	it("lists the recorded entries, in the recorded order, with the recorded fields", async () => {
		const shapes: Record<string, unknown> = {}
		for (const [name, genreId] of Object.entries(GENRES)) {
			const inForce = await newSession(genreId)
			shapes[`${name}.default`] = await listSessionFunctions(db, inForce, genreId, userId)

			const without = await newSession(genreId)
			await dropThem(without)
			shapes[`${name}.without`] = await listSessionFunctions(db, without, genreId, userId)
		}
		// A plain session carrying the registrations its genre does not offer.
		const story = await newSession(GENRES.story)
		const storyIdentities = actionIdentitiesOf((await effectiveRegistrations(db, story))!.effective).filter(isSummarizerOrReadAloud)
		const plain = await newSession(GENRES.plain)
		await registerThem(plain, storyIdentities)
		shapes["plain.registered"] = await listSessionFunctions(db, plain, GENRES.plain, userId)

		const wire = JSON.parse(JSON.stringify(shapes))
		if (process.env.RP2_RECORD) await fs.writeFile(FIXTURE, JSON.stringify(wire, null, "\t") + "\n")
		expect(wire).toEqual(JSON.parse(await fs.readFile(FIXTURE, "utf8")))
	})

	it("loads no judged action a second time; loads a never-offered one", async () => {
		for (const genreId of Object.values(GENRES)) {
			const s = await newSession(genreId)
			const sql = await statementsOf(() => listSessionFunctions(db, s, genreId, userId))
			expect(reloads(sql), genreId).toBe(0)
		}
		const story = await newSession(GENRES.story)
		const storyIdentities = actionIdentitiesOf((await effectiveRegistrations(db, story))!.effective).filter(isSummarizerOrReadAloud)
		const plain = await newSession(GENRES.plain)
		const offered = actionIdentitiesOf((await effectiveRegistrations(db, plain))!.offered)
		const foreign = storyIdentities.filter((i) => !offered.includes(i))
		expect(foreign.length).toBeGreaterThan(0)
		await registerThem(plain, foreign)
		const sql = await statementsOf(() => listSessionFunctions(db, plain, GENRES.plain, userId))
		expect(reloads(sql)).toBe(foreign.length)
	})
})
