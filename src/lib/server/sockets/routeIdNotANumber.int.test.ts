/**
 * nan-1 — the server refuses a route id that is not a number.
 *
 * Several pages read `Number(params.id)` from the address and send it in a
 * socket event unchecked (found 2026-11-21). A non-numeric address is `NaN`,
 * which Socket.IO's JSON sends as `null`; a handler called directly can also
 * get `undefined` or a string. This file calls every event those pages send,
 * with each bad id, as an admin and as a plain owner, on a database holding
 * two of everything, and asserts two things: the reply is a refusal or a
 * not-found (never a success), and no row of any table the events can reach
 * was changed or deleted.
 *
 * A handler that fails is a FINDING: its case is `it.fails` with the finding
 * in the title, not a fix (the fix is a proposal, not this file's job).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import(
		"$lib/server/utils/testDb"
	)
	return testDbModule(await createTestDb())
})

let adminId = 0
let ownerId = 0
let otherId = 0

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-route-id-nan-int-test-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb

	// Accounts on: `users:update` / `users:delete` refuse outright without them,
	// which would hide what they do with a bad id.
	await testDb
		.insert(schema.systemSettings)
		.values({ id: 1, isAccountsEnabled: true })
		.onConflictDoUpdate({
			target: schema.systemSettings.id,
			set: { isAccountsEnabled: true }
		})

	const mk = async (username: string, isAdmin: boolean) =>
		(
			await testDb
				.insert(schema.users)
				.values({ username, isAdmin, lastLoginAt: new Date() })
				.returning()
		)[0].id
	adminId = await mk("nan1-admin", true)
	ownerId = await mk("nan1-owner", false)
	otherId = await mk("nan1-other", false)

	// Two of everything, owned by the plain owner, so a handler that matched
	// "every row" would have something to change.
	for (const n of [1, 2]) {
		await testDb.insert(schema.sessions).values({
			userId: ownerId,
			name: `nan1 session ${n}`,
			isGroup: false,
			scenario: "kept"
		} as any)
		await testDb.insert(schema.characters).values({
			userId: ownerId,
			name: `nan1 character ${n}`,
			description: "kept"
		})
		await testDb.insert(schema.connections).values({
			name: `nan1 connection ${n}`,
			type: "ollama",
			baseUrl: `http://nan1-${n}.test:11434`
		} as any)
		await testDb.insert(schema.userTokens).values({
			userId: otherId,
			token: `nan1-token-${n}`,
			browser: "test",
			os: "test",
			expiresAt: new Date(Date.now() + 3600_000)
		} as any)
	}
	await testDb.insert(schema.sessionGuests).values([
		{ sessionId: (await testDb.select().from(schema.sessions))[0].id, userId: otherId }
	] as any)

	// Editable library rows (a shipped one is immutable, which would refuse a
	// write for the wrong reason).
	for (const n of [1, 2]) {
		const [ct] = await testDb.select().from(schema.completionTemplates).limit(1)
		const { id: _a, seedKey: _b, ...ctRest } = ct as any
		await testDb.insert(schema.completionTemplates).values({
			...ctRest,
			key: `nan1-ct-${n}`,
			name: `nan1 completion ${n}`,
			isImmutable: false
		})
		await testDb.insert(schema.sessionPresets).values({
			name: `nan1 preset ${n}`,
			genreId: "core:genre/story"
		} as any)
		await testDb.insert(schema.pipelineContextTemplates).values({
			nodeDefinitionId: "nan1-node",
			name: `nan1 context ${n}`,
			source: "kept"
		} as any)
		await testDb.insert(schema.pipelineVariableTemplates).values({
			variableId: "nan1-variable",
			name: `nan1 variable ${n}`,
			source: "kept"
		} as any)
	}
}, 120_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

/** Every table an event below can write or delete from, as one string. */
async function fingerprint(): Promise<Record<string, string>> {
	const tables: Record<string, any> = {
		users: schema.users,
		userTokens: schema.userTokens,
		sessions: schema.sessions,
		sessionGuests: schema.sessionGuests,
		sessionPersonas: schema.sessionPersonas,
		sessionCharacters: schema.sessionCharacters,
		characters: schema.characters,
		connections: schema.connections,
		connectionDefaults: schema.connectionDefaults,
		completionTemplates: schema.completionTemplates,
		sessionPresets: schema.sessionPresets,
		pipelineContextTemplates: schema.pipelineContextTemplates,
		pipelineVariableTemplates: schema.pipelineVariableTemplates
	}
	const out: Record<string, string> = {}
	for (const [name, table] of Object.entries(tables))
		out[name] = JSON.stringify(
			(await testDb.select().from(table))
				.map((row) => JSON.stringify(row))
				.sort()
		)
	return out
}

const BAD_IDS: [string, unknown][] = [
	["null", null],
	["NaN", Number.NaN],
	["undefined", undefined],
	["a non-numeric string", "abc"]
]

function socketFor(userId: number, isAdmin: boolean) {
	const sink = { emit: () => {}, disconnectSockets: () => {} }
	return {
		user: { id: userId, isAdmin },
		io: { to: () => sink },
		server: { to: () => sink }
	} as any
}

const ACTORS: [string, () => any][] = [
	["admin", () => socketFor(adminId, true)],
	["owner", () => socketFor(ownerId, false)]
]

type Outcome =
	| { threw: string }
	| { replied: any; emitted: string[] }

async function run(handler: any, socket: any, params: any): Promise<Outcome> {
	const emitted: string[] = []
	const emit = (event: string) => {
		emitted.push(event)
	}
	const silence = vi.spyOn(console, "error").mockImplementation(() => {})
	const silenceLog = vi.spyOn(console, "log").mockImplementation(() => {})
	const silenceWarn = vi.spyOn(console, "warn").mockImplementation(() => {})
	try {
		const replied = await handler.handler(socket, params, emit as any)
		return { replied, emitted }
	} catch (e: any) {
		return { threw: e?.message ?? String(e) }
	} finally {
		silence.mockRestore()
		silenceLog.mockRestore()
		silenceWarn.mockRestore()
	}
}

/** A refusal, a not-found, or an empty answer: anything but "it worked". */
function refused(o: Outcome): boolean {
	if ("threw" in o) return true
	if (o.emitted.some((e) => e.endsWith(":error") || e === "error")) return true
	const r = o.replied
	if (r == null) return true
	if (r.error) return true
	if (r.ok === false || r.success === false) return true
	// Gets: an answer that carries no row is "not found".
	for (const key of ["session", "character", "connection", "completionTemplate", "user"])
		if (key in r && !r[key]) return true
	return false
}

interface Case {
	event: string
	/** The module and export of the handler. */
	load: () => Promise<any>
	params: (id: unknown) => any
	/** A reply that is empty rather than a refusal, and just as harmless. */
	empty?: (reply: any) => boolean
}

const CASES: Case[] = [
	// users (settings/users/[id]/edit)
	{ event: "users:update", load: async () => (await import("./users")).usersUpdate, params: (id) => ({ id, username: "nan1-hacked", isAdmin: false }) },
	{ event: "users:delete", load: async () => (await import("./users")).usersDelete, params: (id) => ({ id }) },
	// sessions (sessions/[id], sessions/[id]/edit)
	{ event: "sessions:get", load: async () => (await import("./sessions")).sessionsGetHandler, params: (id) => ({ id }) },
	{ event: "sessions:view", load: async () => (await import("./sessions")).sessionsViewHandler, params: (id) => ({ sessionId: id }), empty: (r) => r?.modePanels?.length === 0 && !r.language },
	{ event: "sessions:update", load: async () => (await import("./sessions.update")).sessionsUpdateHandler, params: (id) => ({ session: { id, name: "nan1-hacked" } }) },
	{ event: "sessions:delete", load: async () => (await import("./sessions")).sessionsDeleteHandler, params: (id) => ({ id }) },
	{ event: "sessions:addGuest", load: async () => (await import("./sessions")).sessionsAddGuestHandler, params: (id) => ({ sessionId: id, guestUserId: adminId }) },
	{ event: "sessions:removeGuest", load: async () => (await import("./sessions")).sessionsRemoveGuestHandler, params: (id) => ({ sessionId: id, guestUserId: otherId }) },
	{ event: "sessions:fireTurn", load: async () => (await import("./sessions.turns")).sessionsFireTurnHandler, params: (id) => ({ sessionId: id }) },
	// characters
	{ event: "characters:get", load: async () => (await import("./characters")).charactersGet, params: (id) => ({ id }) },
	{ event: "characters:update", load: async () => (await import("./characters")).charactersUpdate, params: (id) => ({ character: { id, name: "nan1-hacked" } }) },
	{ event: "characters:delete", load: async () => (await import("./characters")).charactersDelete, params: (id) => ({ id }) },
	// connections
	{ event: "connections:get", load: async () => (await import("./connections")).connectionsGet, params: (id) => ({ id }) },
	{ event: "connections:update", load: async () => (await import("./connections")).connectionsUpdate, params: (id) => ({ connection: { id, name: "nan1-hacked" } }) },
	{ event: "connections:delete", load: async () => (await import("./connections")).connectionsDelete, params: (id) => ({ id }) },
	{ event: "connections:models", load: async () => (await import("./connections")).connectionsModels, params: (id) => ({ id }) },
	{ event: "connections:capabilities", load: async () => (await import("./connections")).connectionsCapabilities, params: (id) => ({ id }) },
	{ event: "connections:setCapability", load: async () => (await import("./connections")).connectionsSetCapability, params: (id) => ({ id, capability: "tools", value: false }) },
	// completion templates (admin/completion-templates/[id])
	{ event: "completionTemplates:get", load: async () => (await import("./completionTemplates")).completionTemplatesGet, params: (id) => ({ id }) },
	{ event: "completionTemplates:update", load: async () => (await import("./completionTemplates")).completionTemplatesUpdate, params: (id) => ({ completionTemplate: { id, name: "nan1-hacked" } }) },
	{ event: "completionTemplates:clone", load: async () => (await import("./completionTemplates")).completionTemplatesClone, params: (id) => ({ id }) },
	{ event: "completionTemplates:delete", load: async () => (await import("./completionTemplates")).completionTemplatesDelete, params: (id) => ({ id }) },
	// session presets (admin/session-presets/[id])
	{ event: "sessionPresets:editor", load: async () => (await import("./presetEditor")).sessionPresetsEditorHandler, params: (id) => ({ presetId: id }) },
	{ event: "sessionPresets:update", load: async () => (await import("./sessionAdmin")).sessionPresetsUpdate, params: (id) => ({ id, name: "nan1-hacked" }) },
	{ event: "sessionPresets:delete", load: async () => (await import("./sessionAdmin")).sessionPresetsDelete, params: (id) => ({ id }) },
	// context templates and variable layouts (admin/context-templates/[id], admin/variable-layouts/[variable]/[id])
	...(["context", "variable"] as const).flatMap((kind) => [
		{ event: `pipelines:libraryUpdateTemplate (${kind})`, load: async () => (await import("./pipelines")).pipelinesLibraryUpdateTemplate, params: (id: unknown) => ({ kind, id, name: "nan1-hacked" }) },
		{ event: `pipelines:libraryCloneTemplate (${kind})`, load: async () => (await import("./pipelines")).pipelinesLibraryCloneTemplate, params: (id: unknown) => ({ kind, id }) },
		{ event: `pipelines:libraryDeleteTemplate (${kind})`, load: async () => (await import("./pipelines")).pipelinesLibraryDeleteTemplate, params: (id: unknown) => ({ kind, id }) }
	])
]

/**
 * FINDINGS: the ids an event answers with a success it did not earn. The rows
 * are untouched (that half is asserted for every case); what is wrong is the
 * reply: it says the thing was deleted.
 */
const FINDINGS: Record<string, { ids: string[]; actors: string[]; title: string }> = {}

for (const c of CASES) {
	describe(`${c.event} with a route id that is not a number`, () => {
		for (const [actorName, actor] of ACTORS)
			for (const [badName, bad] of BAD_IDS) {
				const finding = FINDINGS[c.event]?.ids.includes(badName) &&
					FINDINGS[c.event].actors.includes(actorName)
					? FINDINGS[c.event]
					: undefined
				const name = `${actorName}, id ${badName}`
				const attempt = async () => {
					const handler = await c.load()
					// A wrong import here would "refuse" everything by throwing.
					expect(handler?.handler).toBeTypeOf("function")
					const before = await fingerprint()
					const outcome = await run(handler, actor(), c.params(bad))
					const after = await fingerprint()
					return { before, after, outcome }
				}
				const isRefused = (o: Outcome) =>
					refused(o) || ("replied" in o && !!c.empty?.(o.replied))
				if (!finding) {
					it(`${name}: refused or empty, nothing written`, async () => {
						const { before, after, outcome } = await attempt()
						expect(after).toEqual(before)
						expect(
							isRefused(outcome),
							`replied ${JSON.stringify(outcome)}`
						).toBe(true)
					})
				} else {
					it(`${name}: nothing written`, async () => {
						const { before, after } = await attempt()
						expect(after).toEqual(before)
					})
					it.fails(
						`${name}: refused — FINDING: ${finding.title}`,
						async () => {
							const { outcome } = await attempt()
							expect(isRefused(outcome)).toBe(true)
						}
					)
				}
			}
	})
}
