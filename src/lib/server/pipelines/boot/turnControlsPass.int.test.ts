/**
 * The turn controls stored-data pass: no stored session behaves differently
 * after it, and a second run writes nothing.
 *
 * Every fixture is a stored old shape (an own Auto-advance string, a preset's,
 * `turnMode`, a rebind of the old strategy node, a preset's swaps, values at
 * the old per-event keys). Each session is read through the real readers
 * (`registrationsOn` for the option that runs, `resolveSessionSettings` +
 * `oldManualOf` + `autoAdvanceOf` for Auto-advance, `registrationValueLayers`
 * for values) before the pass and after it. The pass runs once; every `it`
 * asserts its own fixture.
 *
 * "Equal" is the same option key, the same `on`, and the same `runs` when `on`
 * is true (while off nothing fires, so the extent is not behaviour).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, eq, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/pglite"
import {
	chatGenre,
	guideGenre,
	storyGenre,
	TURN_ORDER_BY_GENRE
} from "@serene-pub/core-catalog"
import {
	coreEvents,
	eventIdOf,
	i18nText,
	registrationKeyOf,
	sessionEvents
} from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { createTestDb, createTestUser } from "$lib/server/utils/testDb"
import { registrationsOn } from "$lib/server/pipelines/registrations/resolve"
import { registrationValueLayers } from "$lib/server/pipelines/registrations/values"
import {
	baseKeyOf,
	genreChangeKey,
	rowOfChange,
	rowOfDrop
} from "$lib/server/pipelines/registrations/rows"
import { resolveSessionSettings } from "$lib/server/sessions/settings"
import {
	autoAdvanceOf,
	oldManualOf
} from "$lib/server/sessions/turnControlsMapping"
import { normalizePresetSettings } from "$lib/server/sessions/presetEditor"
import {
	MANUAL_UNDER_LOCK_NOTE,
	PRESET_EXTENT_PINNED_NOTE,
	SCRIPTED_SESSION_NOTE,
	SESSION_EXTENT_PINNED_NOTE,
	TURN_CONTROLS_NOTE_EVENT,
	turnControlsPass,
	type TurnControlsPassReport
} from "./turnControlsPass"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 300_000 })

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	return { db: await createTestDb() }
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

const ASK = eventIdOf(coreEvents.turnOrderAsked)
/** A cause every Story option answers. */
const CAUSE = eventIdOf(sessionEvents.messageCompleted)

const STORY = TURN_ORDER_BY_GENRE.find((t) => t.genre.id === storyGenre.id)!
const GUIDE = TURN_ORDER_BY_GENRE.find((t) => t.genre.id === guideGenre.id)!
const ASSISTANT = TURN_ORDER_BY_GENRE.find((t) => t.genre.id === chatGenre.id)!
const OLD_SPEC = "core:spec/story-turn-order"
const keyOfSpec = (spec: string) =>
	registrationKeyOf({ family: "event", event: ASK }, spec)
const ROUND = keyOfSpec(OLD_SPEC)
const BY_USER = keyOfSpec("core:spec/story-turn-order-by-user")
const RANDOM = keyOfSpec("core:spec/story-turn-order-random")
const NARRATOR = keyOfSpec("core:spec/story-turn-order-narrator")
const MODEL = keyOfSpec("core:spec/story-turn-order-model")
const STORY_KEYS = STORY.options.map((o) => keyOfSpec(o.spec))
const oldKeyOf = (event: string, spec: string = OLD_SPEC) =>
	registrationKeyOf({ family: "event", event }, spec)

const STORY_NAME_PREFIX = "tcp "
/** The Chat genre's display name, as a note names it. */
const CHAT_NAME = i18nText(chatGenre.name)!
/** Statements the boot that converts a Chat session with its own `round` costs (measured). */
const COST_FIRST = 17
const SUFFIXES = TURN_ORDER_BY_GENRE.map((h) =>
	registrationKeyOf(
		{ family: "event", event: "core:event/x@1" },
		h.spec
	).replace(/^[^→]*/, "")
)
const ASK_TRIGGER = registrationKeyOf(
	{ family: "event", event: ASK },
	"x"
).split("→")[0]!

/** Rows at an old per-event key that a pass leaves alone as `dropped`: counted the way the pass counts them. */
async function oldDroppedCount(dbh: TestDb): Promise<number> {
	const rows = await dbh
		.select({ key: schema.registrations.key })
		.from(schema.registrations)
		.where(eq(schema.registrations.dropped, true))
	return rows.filter((r) => {
		const key = baseKeyOf(r.key)
		return (
			!key.includes("#") &&
			!key.startsWith(`${ASK_TRIGGER}→`) &&
			SUFFIXES.some((s) => key.endsWith(s))
		)
	}).length
}

const ZERO = (oldDropped: number): TurnControlsPassReport => ({
	sessions: 0,
	presets: 0,
	genres: 0,
	rebindsDeleted: 0,
	valueRowsDeleted: 0,
	notes: 0,
	left: { sessions: [], presets: [], pluginRebinds: 0, registeringRows: 0 },
	oldDropped
})

/** A drizzle handle over the same client that records every statement. */
function logging(dbh: TestDb, sink: string[]): TestDb {
	return drizzle((dbh as any).$client, {
		schema,
		logger: { logQuery: (q: string) => void sink.push(q) }
	}) as unknown as TestDb
}

let db: TestDb
let dataDir: string
let userId: number
let freshDropped = 0
let goneSessionId = 0

const S: Record<string, number> = {}
const P: Record<string, number> = {}
const specIds: Record<string, number> = {}

interface Reading {
	judged: string | null
	unjudged: string | null
	withPipelines: { on: boolean; runs: string | null }
	withoutPipelines: { on: boolean; runs: string | null }
}
const before: Record<string, Reading> = {}
const after: Record<string, Reading> = {}

async function specId(slug: string): Promise<number> {
	if (specIds[slug]) return specIds[slug]!
	const [found] = await db
		.select({ id: schema.pipelineSpecs.id })
		.from(schema.pipelineSpecs)
		.where(eq(schema.pipelineSpecs.slug, slug))
	if (found) return (specIds[slug] = found.id)
	const [row] = await db
		.insert(schema.pipelineSpecs)
		.values({ slug, name: slug })
		.returning()
	return (specIds[slug] = row!.id)
}

async function makeSession(
	key: string,
	over: Record<string, unknown> = {}
): Promise<number> {
	const [row] = await db
		.insert(schema.sessions)
		.values({
			userId,
			isGroup: false,
			name: `${STORY_NAME_PREFIX}${key}`,
			genreId: storyGenre.id,
			...over
		} as any)
		.returning()
	S[key] = row!.id
	return row!.id
}

async function makePreset(
	key: string,
	over: Record<string, unknown>
): Promise<number> {
	const [row] = await db
		.insert(schema.sessionPresets)
		.values({
			name: `${STORY_NAME_PREFIX}${key}`,
			genreId: storyGenre.id,
			...over
		} as any)
		.returning()
	P[key] = row!.id
	return row!.id
}

async function rebind(
	sessionId: number,
	spec: string,
	nodeKey: string,
	definitionId: string
) {
	await db.insert(schema.pipelineNodeRebinds).values({
		specId: await specId(spec),
		scopeKind: "session",
		scopeId: sessionId,
		nodeKey,
		definitionId,
		updatedBy: userId
	})
}
const storyRebind = (
	sessionId: number,
	definition: string,
	node = "decide.rules.strategy"
) => rebind(sessionId, OLD_SPEC, node, definition)

async function sessionRow(key: string) {
	const [row] = await db
		.select({
			column: schema.sessions.turnOrderOption,
			fields: schema.sessions.genreFields
		})
		.from(schema.sessions)
		.where(eq(schema.sessions.id, S[key]!))
	return {
		column: row!.column,
		fields: (row!.fields ?? {}) as Record<string, unknown>
	}
}

async function rebindCount(key: string): Promise<number> {
	const rows = await db
		.select({ id: schema.pipelineNodeRebinds.id })
		.from(schema.pipelineNodeRebinds)
		.where(
			and(
				eq(schema.pipelineNodeRebinds.scopeKind, "session"),
				eq(schema.pipelineNodeRebinds.scopeId, S[key]!)
			)
		)
	return rows.length
}

async function presetRow(key: string) {
	const [row] = await db
		.select()
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.id, P[key]!))
	return row!
}

async function presetRegs(key: string) {
	return db
		.select()
		.from(schema.registrations)
		.where(
			and(
				eq(schema.registrations.scopeKind, "preset"),
				eq(schema.registrations.scopeRef, String(P[key]))
			)
		)
}

async function sessionRegs(key: string) {
	return db
		.select()
		.from(schema.registrations)
		.where(
			and(
				eq(schema.registrations.scopeKind, "session"),
				eq(schema.registrations.scopeRef, String(S[key]))
			)
		)
}

async function genreRegs() {
	return db
		.select()
		.from(schema.registrations)
		.where(
			and(
				eq(schema.registrations.scopeKind, "genre"),
				eq(schema.registrations.scopeRef, storyGenre.id)
			)
		)
}

async function read(dbh: TestDb, id: number): Promise<Reading> {
	const judged =
		(
			await registrationsOn(dbh, id, ASK, {
				payload: { sessionId: id, at: Date.now(), asked: CAUSE }
			})
		).run[0]?.key ?? null
	const unjudged = (await registrationsOn(dbh, id, ASK)).run[0]?.key ?? null
	const doc = (await resolveSessionSettings(dbh, id))!
	const norm = (s: { on: boolean; runs: string | null }) => ({
		on: s.on,
		runs: s.on ? s.runs : null
	})
	const f = doc.fields as Record<string, unknown>
	const withManual = await oldManualOf(dbh, {
		sessionId: id,
		genreId: doc.genreId,
		pipelines: doc.pipelines
	})
	const withoutManual = await oldManualOf(dbh, {
		sessionId: id,
		genreId: doc.genreId
	})
	return {
		judged,
		unjudged,
		withPipelines: norm(
			autoAdvanceOf(f.autoAdvance, f.autoAdvanceRuns, {
				manual: withManual
			})
		),
		withoutPipelines: norm(
			autoAdvanceOf(f.autoAdvance, f.autoAdvanceRuns, {
				manual: withoutManual
			})
		)
	}
}

const layersOf = (id: number, spec: string, key: string) =>
	registrationValueLayers(db, {
		specSlug: spec,
		sessionId: id,
		registrationKey: key
	})

const VALUES = {
	pool: { limit: 3 },
	mentioned: { on: true },
	voices: { count: 2 },
	unprompted: { chance: 0.5 },
	history: { depth: 4 }
}
const valueLayersBefore: Record<string, unknown> = {}
const valueLayersAfter: Record<string, unknown> = {}

let first: TurnControlsPassReport
let logbookBefore = 0

const logbookRows = () =>
	db
		.select()
		.from(schema.adminLogbook)
		.where(eq(schema.adminLogbook.objectType, "data-upgrade"))

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-turn-controls-pass-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const { bootstrapPipelines } = await import(
		"$lib/server/pipelines/boot/bootstrap"
	)
	await bootstrapPipelines(db)
	freshDropped = await oldDroppedCount(db)
	userId = (await createTestUser(db, "turn-controls-pass")).id

	// 1. Own old Auto-advance strings.
	await makeSession("f1-off", { genreFields: { autoAdvance: "off" } })
	await makeSession("f1-next", { genreFields: { autoAdvance: "next" } })
	await makeSession("f1-round", { genreFields: { autoAdvance: "round" } })

	// 2. Preset old strings, and a session under each.
	await makePreset("f2-plain", { settings: { autoAdvance: "next" } })
	await makePreset("f2-locked", {
		settings: { autoAdvance: { value: "round", lock: true } }
	})
	await makeSession("f2-plain-s", { presetId: P["f2-plain"] })
	await makeSession("f2-locked-s", { presetId: P["f2-locked"] })

	// 3. turnMode.
	await makeSession("f3-own", { genreFields: { turnMode: "model" } })
	await makePreset("f3-preset", { settings: { turnMode: "model" } })
	await makeSession("f3-preset-s", { presetId: P["f3-preset"] })

	// 4. Rebinds on decide.rules.strategy.
	for (const [key, def] of [
		["f4-user", "core:task/turn-user-split@1"],
		["f4-random", "core:task/turn-random@1"],
		["f4-narrator", "core:task/turn-narrator@1"],
		["f4-round", "core:task/turn-round-robin@1"],
		["f4-scripted", "core:task/turn-scripted@1"],
		["f4-manual", "core:task/turn-manual@1"],
		["f4-none", "core:task/turn-none@1"]
	] as const) {
		await storyRebind(await makeSession(key), def)
	}

	// 5. The other old node.
	await storyRebind(
		await makeSession("f5-random"),
		"core:task/turn-random@1",
		"strategy"
	)
	await storyRebind(
		await makeSession("f5-manual"),
		"core:task/turn-manual@1",
		"strategy"
	)

	// 6. Speaker and retired rows.
	await rebind(
		await makeSession("f6-story-speaker"),
		"core:spec/story-respond",
		"speaker",
		"core:task/turn-user-split@1"
	)
	const [guideSession] = await db
		.insert(schema.sessions)
		.values({
			userId,
			isGroup: false,
			name: `${STORY_NAME_PREFIX}f6-guide`,
			genreId: guideGenre.id
		} as any)
		.returning()
	S["f6-guide"] = guideSession!.id
	await rebind(
		S["f6-guide"]!,
		"core:spec/guide-respond",
		"speaker",
		"core:task/turn-random@1"
	)
	const [chatSession] = await db
		.insert(schema.sessions)
		.values({
			userId,
			isGroup: false,
			name: `${STORY_NAME_PREFIX}f6-chat`,
			genreId: chatGenre.id
		} as any)
		.returning()
	S["f6-chat"] = chatSession!.id
	await rebind(
		S["f6-chat"]!,
		"core:spec/turn-order",
		"strategy",
		"core:task/turn-random@1"
	)

	// 7–9. Manual with an own value or turnMode.
	await storyRebind(
		await makeSession("f7", { genreFields: { autoAdvance: true } }),
		"core:task/turn-manual@1"
	)
	await storyRebind(
		await makeSession("f8", { genreFields: { autoAdvance: "round" } }),
		"core:task/turn-manual@1"
	)
	await storyRebind(
		await makeSession("f9", { genreFields: { turnMode: "model" } }),
		"core:task/turn-manual@1"
	)

	// 10. A locked true above, and Manual below it.
	await makePreset("f10", {
		settings: { autoAdvance: { value: true, lock: true } }
	})
	await storyRebind(
		await makeSession("f10-s", { presetId: P["f10"] }),
		"core:task/turn-manual@1"
	)

	// 11. A plugin's rebind.
	await storyRebind(await makeSession("f11"), "acme:task/turn-x@1")

	// 12. Preset swaps.
	await makePreset("f12-user", {
		defaults: {
			swaps: [
				{
					spec: OLD_SPEC,
					node: "decide.rules.strategy",
					definition: "core:task/turn-user-split@1"
				}
			]
		}
	})
	await makeSession("f12-user-s", { presetId: P["f12-user"] })
	await makePreset("f12-manual", {
		defaults: {
			swaps: [
				{
					spec: OLD_SPEC,
					node: "decide.rules.strategy",
					definition: "core:task/turn-manual@1"
				}
			]
		}
	})
	await makeSession("f12-manual-s", { presetId: P["f12-manual"] })

	// 13. Values at the old per-event keys, per layer.
	const addRow = (row: any) => db.insert(schema.registrations).values(row)
	await storyRebind(await makeSession("f13a"), "core:task/turn-user-split@1")
	await addRow(
		rowOfChange(
			{ key: oldKeyOf(CAUSE), values: VALUES },
			{ kind: "session", sessionId: S["f13a"]! },
			"owner"
		)
	)
	await makeSession("f13b", { genreFields: { turnMode: "model" } })
	await addRow(
		rowOfChange(
			{
				key: oldKeyOf(CAUSE),
				values: { "decide.model.advise": { prompt: "who next" } } as any
			},
			{ kind: "session", sessionId: S["f13b"]! },
			"owner"
		)
	)
	await makePreset("f13c", {})
	await makeSession("f13c-s", { presetId: P["f13c"] })
	await addRow(
		rowOfChange(
			{ key: oldKeyOf(CAUSE), values: { pool: { limit: 7 } } },
			{ kind: "preset", presetId: P["f13c"]! },
			"admin"
		)
	)
	await makeSession("f13d")
	await addRow(
		rowOfChange(
			{
				key: genreChangeKey(oldKeyOf(CAUSE)),
				values: { mentioned: { on: false } }
			},
			{ kind: "genre", genreId: storyGenre.id },
			"admin"
		)
	)

	// 14. A dropped old row.
	await makeSession("f14")
	await addRow(
		rowOfDrop(
			oldKeyOf(CAUSE),
			{ kind: "session", sessionId: S["f14"]! },
			"owner"
		)
	)

	// 15. A plugin-owned preset.
	await makePreset("f15", {
		ownerPluginId: 4242,
		settings: { autoAdvance: "round" }
	})

	// 16. TN3.
	const script = {
		"decide.rules.strategy": { scripts: { select: [999] } }
	} as any
	await storyRebind(
		await makeSession("f16-script"),
		"core:task/turn-scripted@1"
	)
	await addRow(
		rowOfChange(
			{ key: oldKeyOf(CAUSE), values: script },
			{ kind: "session", sessionId: S["f16-script"]! },
			"owner"
		)
	)
	const [guideScripted] = await db
		.insert(schema.sessions)
		.values({
			userId,
			isGroup: false,
			name: `${STORY_NAME_PREFIX}f16-guide`,
			genreId: guideGenre.id
		} as any)
		.returning()
	S["f16-guide"] = guideScripted!.id
	await rebind(
		S["f16-guide"]!,
		GUIDE.spec,
		"strategy",
		"core:task/turn-scripted@1"
	)
	await addRow(
		rowOfChange(
			{ key: oldKeyOf(CAUSE, GUIDE.spec), values: script },
			{ kind: "session", sessionId: S["f16-guide"]! },
			"owner"
		)
	)

	// 17. A stored column wins.
	await storyRebind(
		await makeSession("f17", { turnOrderOption: RANDOM }),
		"core:task/turn-user-split@1"
	)

	// 21. Rebind rows whose session is gone: a known task, and a plugin's.
	const [{ top }] = (await db
		.select({ top: sql<number>`coalesce(max(${schema.sessions.id}), 0)` })
		.from(schema.sessions)) as [{ top: number }]
	goneSessionId = Number(top) + 100000
	await storyRebind(goneSessionId, "core:task/turn-user-split@1")
	await storyRebind(goneSessionId, "acme:task/turn-y@1", "strategy")

	// 22. An old row of another genre's spec, on a Story session.
	await makeSession("f22")
	await addRow(
		rowOfChange(
			{
				key: oldKeyOf(CAUSE, ASSISTANT.spec),
				values: { pool: { limit: 2 } }
			},
			{ kind: "session", sessionId: S["f22"]! },
			"owner"
		)
	)

	// 23. A row at an old Story key that registers an option.
	await makeSession("f23")
	await addRow({
		...rowOfChange(
			{ key: oldKeyOf(CAUSE), values: { pool: { limit: 5 } } },
			{ kind: "session", sessionId: S["f23"]! },
			"owner"
		),
		triggerFamily: "event",
		triggerRef: CAUSE,
		specSlug: OLD_SPEC
	})

	// 24. A strategy row the person has beats a speaker row.
	await rebind(
		await makeSession("f24"),
		"core:spec/story-respond",
		"speaker",
		"core:task/turn-user-split@1"
	)
	await storyRebind(S["f24"]!, "core:task/turn-random@1")

	// 25. Rebinds on other nodes and in other scopes are not this pass's.
	await rebind(
		await makeSession("f25"),
		"core:spec/story-respond",
		"gather",
		"core:task/rank-hybrid@1"
	)
	await db.insert(schema.pipelineNodeRebinds).values({
		specId: await specId("core:spec/story-respond"),
		scopeKind: "pub",
		scopeId: 0,
		nodeKey: "speaker",
		definitionId: "core:task/turn-random@1",
		updatedBy: userId
	})

	// 26. An own Auto-advance string no new shape can say.
	await makeSession("f26", { genreFields: { autoAdvance: "yes" } })

	// Readings before the pass: every session, and the values the runner reads.
	for (const [key, id] of Object.entries(S)) before[key] = await read(db, id)
	valueLayersBefore.a = await layersOf(
		S["f13a"]!,
		"core:spec/story-turn-order-by-user",
		BY_USER
	)
	valueLayersBefore.b = await layersOf(
		S["f13b"]!,
		"core:spec/story-turn-order-model",
		MODEL
	)
	valueLayersBefore.c = await layersOf(S["f13c-s"]!, OLD_SPEC, ROUND)
	valueLayersBefore.d = await layersOf(S["f13d"]!, OLD_SPEC, ROUND)

	logbookBefore = (await logbookRows()).length
	first = await turnControlsPass(db)

	for (const [key, id] of Object.entries(S)) after[key] = await read(db, id)
	valueLayersAfter.a = await layersOf(
		S["f13a"]!,
		"core:spec/story-turn-order-by-user",
		BY_USER
	)
	valueLayersAfter.b = await layersOf(
		S["f13b"]!,
		"core:spec/story-turn-order-model",
		MODEL
	)
	valueLayersAfter.c = await layersOf(S["f13c-s"]!, OLD_SPEC, ROUND)
	valueLayersAfter.d = await layersOf(S["f13d"]!, OLD_SPEC, ROUND)
})

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

const same = (...keys: string[]) => {
	for (const key of keys) {
		expect(after[key], `${key}: reading after the pass`).toEqual(
			before[key]
		)
		expect(
			after[key]!.withPipelines,
			`${key}: Auto-advance with and without the settings document`
		).toEqual(after[key]!.withoutPipelines)
	}
}

describe("turnControlsPass: the fixtures read the same after the pass", () => {
	it("1. own old Auto-advance strings", async () => {
		same("f1-off", "f1-next", "f1-round")
		expect((await sessionRow("f1-off")).fields.autoAdvance).toBe(false)
		expect(
			(await sessionRow("f1-off")).fields.autoAdvanceRuns
		).toBeUndefined()
		expect(await sessionRow("f1-next")).toMatchObject({
			fields: { autoAdvance: true, autoAdvanceRuns: "next" }
		})
		expect(await sessionRow("f1-round")).toMatchObject({
			fields: { autoAdvance: true, autoAdvanceRuns: "round" }
		})
		expect(before["f1-next"]!.withPipelines).toEqual({
			on: true,
			runs: "next"
		})
		expect(before["f1-off"]!.withPipelines.on).toBe(false)
	})

	it("2. a preset's old strings", async () => {
		same("f2-plain-s", "f2-locked-s")
		expect((await presetRow("f2-plain")).settings).toEqual({
			autoAdvance: true,
			autoAdvanceRuns: "next"
		})
		expect((await presetRow("f2-locked")).settings).toEqual({
			autoAdvance: { value: true, lock: true },
			autoAdvanceRuns: { value: "round", lock: true }
		})
		expect(before["f2-plain-s"]!.withPipelines).toEqual({
			on: true,
			runs: "next"
		})
	})

	it("3. turnMode: a session's own, and a preset's", async () => {
		same("f3-own", "f3-preset-s")
		expect(before["f3-own"]!.judged).toBe(MODEL)
		expect(before["f3-preset-s"]!.judged).toBe(MODEL)
		const own = await sessionRow("f3-own")
		expect(own.column).toBe(MODEL)
		expect(own.fields.turnMode).toBeUndefined()
		const preset = await presetRow("f3-preset")
		expect(
			(preset.settings as Record<string, unknown> | null)?.turnMode
		).toBeUndefined()
		const rows = (await presetRegs("f3-preset")).filter(
			(r) => r.key === MODEL
		)
		expect(rows).toHaveLength(1)
		expect(rows[0]!.isDefault).toBe(true)
	})

	it("4. rebinds on decide.rules.strategy", async () => {
		same(
			"f4-user",
			"f4-random",
			"f4-narrator",
			"f4-round",
			"f4-scripted",
			"f4-manual",
			"f4-none"
		)
		const columns: Record<string, string | null> = {
			"f4-user": BY_USER,
			"f4-random": RANDOM,
			"f4-narrator": NARRATOR,
			"f4-round": null,
			"f4-scripted": null,
			"f4-manual": null,
			"f4-none": null
		}
		for (const [key, column] of Object.entries(columns)) {
			expect((await sessionRow(key)).column, `${key}: column`).toBe(
				column
			)
			expect(await rebindCount(key), `${key}: rebind rows`).toBe(0)
		}
		expect((await sessionRow("f4-manual")).fields.autoAdvance).toBe(false)
		expect((await sessionRow("f4-none")).fields.autoAdvance).toBe(false)
		expect(before["f4-manual"]!.withPipelines.on).toBe(false)
		expect(before["f4-user"]!.judged).toBe(BY_USER)
	})

	it("5. a rebind on the strategy node", async () => {
		same("f5-random", "f5-manual")
		expect((await sessionRow("f5-random")).column).toBe(RANDOM)
		expect((await sessionRow("f5-manual")).column).toBeNull()
		expect((await sessionRow("f5-manual")).fields.autoAdvance).toBe(false)
		expect(await rebindCount("f5-random")).toBe(0)
		expect(await rebindCount("f5-manual")).toBe(0)
	})

	it("6. speaker and retired rows have no effect: deleted, nothing written", async () => {
		// A Story speaker row was moved onto Story's turn-order spec before any reader saw it.
		expect(after["f6-story-speaker"]!.judged).toBe(BY_USER)
		expect(after["f6-story-speaker"]!.unjudged).toBe(BY_USER)
		expect(await rebindCount("f6-story-speaker")).toBe(0)
		same("f6-guide", "f6-chat")
		for (const key of ["f6-guide", "f6-chat"]) {
			expect(await rebindCount(key), `${key}: rebind rows`).toBe(0)
			const row = await sessionRow(key)
			expect(row.column, `${key}: column`).toBeNull()
			expect(
				row.fields.autoAdvance,
				`${key}: Auto-advance`
			).toBeUndefined()
		}
	})

	it("7. Manual and an own boolean: the boolean wins", async () => {
		same("f7")
		expect(before["f7"]!.withPipelines.on).toBe(true)
		expect((await sessionRow("f7")).fields.autoAdvance).toBe(true)
		expect(await rebindCount("f7")).toBe(0)
	})

	it("8. Manual and an own old string: off", async () => {
		same("f8")
		expect(before["f8"]!.withPipelines.on).toBe(false)
		expect((await sessionRow("f8")).fields.autoAdvance).toBe(false)
		expect(await rebindCount("f8")).toBe(0)
	})

	it("9. turnMode model and a Manual rebind: the model option, on", async () => {
		same("f9")
		expect(before["f9"]!.judged).toBe(MODEL)
		expect(before["f9"]!.withPipelines.on).toBe(true)
		const row = await sessionRow("f9")
		expect(row.column).toBe(MODEL)
		expect(row.fields.turnMode).toBeUndefined()
		expect(await rebindCount("f9")).toBe(0)
	})

	it("10. TCP1: a locked true above and Manual below: the lock wins, one note names the session", async () => {
		expect(before["f10-s"]!.withPipelines.on).toBe(false)
		expect(first.left.sessions).not.toContain(S["f10-s"])
		expect(await rebindCount("f10-s")).toBe(0)
		const row = await sessionRow("f10-s")
		expect(row.column).toBe(before["f10-s"]!.unjudged)
		expect(after["f10-s"]!.unjudged).toBe(before["f10-s"]!.unjudged)
		expect(after["f10-s"]!.judged).toBe(before["f10-s"]!.judged)
		expect(after["f10-s"]!.withPipelines.on).toBe(true)
		expect(after["f10-s"]!.withoutPipelines.on).toBe(true)
		expect((await presetRow("f10")).settings).toEqual({
			autoAdvance: { value: true, lock: true }
		})
		const name = `${STORY_NAME_PREFIX}f10-s`
		const notes = (await logbookRows()).filter(
			(r) => r.objectLabel === name
		)
		expect(notes).toHaveLength(1)
		expect(notes[0]).toMatchObject({
			objectType: "data-upgrade",
			objectId: "wiring",
			event: TURN_CONTROLS_NOTE_EVENT,
			objectLabel: name,
			summary: MANUAL_UNDER_LOCK_NOTE(name, "preset")
		})
	})

	it("10d. no session left under a lock; the dropped old rows are not deleted", async () => {
		expect(first.left.sessions).not.toContain(S["f10-s"])
		expect(first.oldDropped).toBe(await oldDroppedCount(db))
		expect(first.oldDropped).toBe(freshDropped + 1)
	})

	it("11. a plugin's rebind is never touched", async () => {
		same("f11")
		expect(await rebindCount("f11")).toBe(1)
		expect(first.left.pluginRebinds).toBeGreaterThanOrEqual(1)
		expect((await sessionRow("f11")).column).toBeNull()
	})

	it("12. preset swaps become the preset's default, and existing sessions read the same", async () => {
		same("f12-user-s", "f12-manual-s")
		expect(before["f12-user-s"]!.judged).toBe(ROUND)
		const user = await presetRow("f12-user")
		const swaps =
			(user.defaults as { swaps?: Array<{ spec: string }> } | null)
				?.swaps ?? []
		expect(swaps.filter((s) => s.spec === OLD_SPEC)).toEqual([])
		const defaults = (await presetRegs("f12-user")).filter(
			(r) => r.key === BY_USER
		)
		expect(defaults).toHaveLength(1)
		expect(defaults[0]!.isDefault).toBe(true)
		// The preset's default moved to By user, so the session's own column keeps Round robin.
		expect([ROUND, null]).toContain((await sessionRow("f12-user-s")).column)

		const manual = await presetRow("f12-manual")
		expect((manual.settings as Record<string, unknown>).autoAdvance).toBe(
			false
		)
		const manualSwaps =
			(manual.defaults as { swaps?: Array<{ spec: string }> } | null)
				?.swaps ?? []
		expect(manualSwaps.filter((s) => s.spec === OLD_SPEC)).toEqual([])
	})

	it("13a. session values at the old key move to the option's key", async () => {
		same("f13a")
		const rows = await sessionRegs("f13a")
		expect(rows.find((r) => r.key === BY_USER)?.values).toEqual(VALUES)
		expect(rows.filter((r) => r.key === oldKeyOf(CAUSE))).toEqual([])
		expect(valueLayersAfter.a).toEqual(valueLayersBefore.a)
		expect((valueLayersBefore.a as any).session).toEqual(VALUES)
	})

	it("13b. decide.model.advise becomes advise at the model option's key", async () => {
		same("f13b")
		const rows = await sessionRegs("f13b")
		expect(rows.find((r) => r.key === MODEL)?.values).toEqual({
			advise: { prompt: "who next" }
		})
		expect(rows.filter((r) => r.key === oldKeyOf(CAUSE))).toEqual([])
		expect(valueLayersAfter.b).toEqual(valueLayersBefore.b)
		expect((valueLayersBefore.b as any).session).toEqual({
			advise: { prompt: "who next" }
		})
	})

	it("13c. preset values at the old key reach every option's key", async () => {
		same("f13c-s")
		const rows = await presetRegs("f13c")
		for (const key of STORY_KEYS)
			expect(rows.find((r) => r.key === key)?.values, key).toEqual({
				pool: { limit: 7 }
			})
		expect(rows.filter((r) => r.key === oldKeyOf(CAUSE))).toEqual([])
		expect(valueLayersAfter.c).toEqual(valueLayersBefore.c)
		expect((valueLayersBefore.c as any).preset).toEqual({
			pool: { limit: 7 }
		})
	})

	it("13d. an administrator's genre values at the old key reach every option's key", async () => {
		same("f13d")
		const rows = await genreRegs()
		for (const key of STORY_KEYS) {
			const row = rows.find((r) => r.key === genreChangeKey(key))
			expect(row?.values, key).toEqual({ mentioned: { on: false } })
			expect(row?.origin).toBe("admin")
		}
		expect(
			rows.filter((r) => r.key === genreChangeKey(oldKeyOf(CAUSE)))
		).toEqual([])
		expect(valueLayersAfter.d).toEqual(valueLayersBefore.d)
		expect((valueLayersBefore.d as any).genre).toMatchObject({
			mentioned: { on: false }
		})
	})

	it("14. a dropped old row stays and is counted", async () => {
		same("f14")
		expect(before["f14"]!.judged).toBeNull()
		expect(
			(await sessionRegs("f14")).filter(
				(r) => r.key === oldKeyOf(CAUSE) && r.dropped
			)
		).toHaveLength(1)
		expect(first.oldDropped).toBe(freshDropped + 1)
	})

	it("15. a plugin-owned preset is untouched", async () => {
		const row = await presetRow("f15")
		expect(row.settings).toEqual({ autoAdvance: "round" })
		expect(first.left.presets).not.toContain(P["f15"])
		expect(await presetRegs("f15")).toEqual([])
	})

	it("16. TN3: one upgrade note, for the Story session that played a script", async () => {
		const notes = (await logbookRows()).filter(
			(r) =>
				r.event === TURN_CONTROLS_NOTE_EVENT &&
				r.objectLabel !== `${STORY_NAME_PREFIX}f10-s`
		)
		const name = `${STORY_NAME_PREFIX}f16-script`
		expect(notes).toHaveLength(1)
		expect(notes[0]).toMatchObject({
			objectType: "data-upgrade",
			objectId: "wiring",
			event: TURN_CONTROLS_NOTE_EVENT,
			objectLabel: name,
			summary: SCRIPTED_SESSION_NOTE(name)
		})
		expect(first.notes).toBe(2)
		same("f16-script", "f16-guide")
		expect(
			notes.filter(
				(r) => r.objectLabel === `${STORY_NAME_PREFIX}f4-scripted`
			)
		).toEqual([])
		expect(
			notes.filter(
				(r) => r.objectLabel === `${STORY_NAME_PREFIX}f16-guide`
			)
		).toEqual([])
	})

	it("17. a stored column wins over a rebind", async () => {
		same("f17")
		expect(before["f17"]!.judged).toBe(RANDOM)
		expect((await sessionRow("f17")).column).toBe(RANDOM)
		expect(await rebindCount("f17")).toBe(0)
	})

	it("21. a rebind whose session is gone: a known task's row is deleted, a plugin's stays", async () => {
		const rows = await db
			.select()
			.from(schema.pipelineNodeRebinds)
			.where(
				and(
					eq(schema.pipelineNodeRebinds.scopeKind, "session"),
					eq(schema.pipelineNodeRebinds.scopeId, goneSessionId)
				)
			)
		expect(rows.map((r) => r.definitionId)).toEqual(["acme:task/turn-y@1"])
	})

	it("22. an old row of another genre's spec is deleted, and the reading is the same", async () => {
		same("f22")
		expect(
			(await sessionRegs("f22")).filter(
				(r) => r.key === oldKeyOf(CAUSE, ASSISTANT.spec)
			)
		).toEqual([])
	})

	it("23. a row at an old key that registers is untouched and counted", async () => {
		same("f23")
		const rows = (await sessionRegs("f23")).filter(
			(r) => r.key === oldKeyOf(CAUSE)
		)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({
			triggerFamily: "event",
			triggerRef: CAUSE,
			specSlug: OLD_SPEC,
			values: { pool: { limit: 5 } }
		})
		expect(first.left.registeringRows).toBeGreaterThanOrEqual(1)
	})

	it("24. the rows the pass writes for a session and a preset carry origin upgrade", async () => {
		expect(
			(await sessionRegs("f13a")).find((r) => r.key === BY_USER)?.origin
		).toBe("upgrade")
		const presetValueRows = await presetRegs("f13c")
		for (const key of STORY_KEYS)
			expect(
				presetValueRows.find((r) => r.key === key)?.origin,
				key
			).toBe("upgrade")
		const folded = (await presetRegs("f12-user")).find(
			(r) => r.key === BY_USER && r.isDefault
		)
		expect(folded?.origin).toBe("upgrade")
	})

	it("24. a strategy row the person already has beats a speaker row", async () => {
		same("f24")
		expect(before["f24"]!.judged).toBe(RANDOM)
		expect((await sessionRow("f24")).column).toBe(RANDOM)
		expect(await rebindCount("f24")).toBe(0)
	})

	it("25. rebinds on other nodes and in other scopes are left alone", async () => {
		same("f25")
		const rows = await db
			.select({
				nodeKey: schema.pipelineNodeRebinds.nodeKey,
				definitionId: schema.pipelineNodeRebinds.definitionId
			})
			.from(schema.pipelineNodeRebinds)
			.where(
				and(
					eq(schema.pipelineNodeRebinds.scopeKind, "session"),
					eq(schema.pipelineNodeRebinds.scopeId, S["f25"]!)
				)
			)
		expect(rows).toEqual([
			{ nodeKey: "gather", definitionId: "core:task/rank-hybrid@1" }
		])
		const [pub] = await db
			.select({ nodeKey: schema.pipelineNodeRebinds.nodeKey })
			.from(schema.pipelineNodeRebinds)
			.where(eq(schema.pipelineNodeRebinds.scopeKind, "pub"))
		expect(pub!.nodeKey).toBe("speaker")
	})

	it("26. a session whose own string cannot be converted keeps it, and is listed", async () => {
		same("f26")
		expect((await sessionRow("f26")).fields.autoAdvance).toBe("yes")
		expect(first.left.sessions).toContain(S["f26"])
	})

	it("20. a converted preset passes the preset editor's normalisation and equals what is stored", async () => {
		const stored = (await presetRow("f2-locked")).settings
		const normalised = await normalizePresetSettings(
			db,
			storyGenre.id,
			stored
		)
		expect(normalised.ok).toBe(true)
		if (normalised.ok) expect(normalised.settings).toEqual(stored)
	})
})

describe("turnControlsPass: a second run writes nothing", () => {
	it("18. no insert, update or delete; the same report apart from what it changed", async () => {
		const statements: string[] = []
		const counted = logging(db, statements)
		const logbookAfterFirst = (await logbookRows()).length
		const second = await turnControlsPass(counted)
		expect(
			statements.filter((q) => /^\s*(insert|update|delete)/i.test(q))
		).toEqual([])
		expect(second).toEqual({ ...ZERO(first.oldDropped), left: first.left })
		expect((await logbookRows()).length).toBe(logbookAfterFirst)
		expect(logbookAfterFirst).toBe(logbookBefore + first.notes)
	})
})

describe("turnControlsPass: a plugin preset's Auto-advance is read as declared", () => {
	it("27. an unlocked old string in a plugin's preset still wins over a session's own extent, through two boots", async () => {
		const fresh = await createTestDb()
		const { bootstrapPipelines } = await import(
			"$lib/server/pipelines/boot/bootstrap"
		)
		const { syncPluginPresets } = await import(
			"$lib/server/pipelines/boot/registrySync"
		)
		await bootstrapPipelines(fresh)
		const owner = (await createTestUser(fresh, "tc-plugin-preset")).id
		await fresh.insert(schema.plugins).values({
			pluginId: "acme.tcpreset",
			name: "Tc preset",
			bundleSource: "//",
			bundleHash: "sha256:test",
			backends: ["quickjs"],
			backend: "quickjs",
			enabled: true,
			manifest: {
				schemaVersion: 1,
				slug: "acme.tcpreset",
				name: "Tc preset",
				version: "0.1.0",
				presets: [
					{
						slug: "round-by-default",
						genre: storyGenre.id,
						label: "Round by default",
						settings: { autoAdvance: "round" }
					}
				]
			} as Record<string, unknown>
		})
		await syncPluginPresets(fresh)
		const [preset] = await fresh
			.select()
			.from(schema.sessionPresets)
			.where(eq(schema.sessionPresets.seedKey, "plugin:acme.tcpreset:round-by-default"))
		expect(preset!.settings).toEqual({ autoAdvance: "round" })
		const [session] = await fresh
			.insert(schema.sessions)
			.values({
				userId: owner,
				isGroup: false,
				name: "under a plugin preset",
				genreId: storyGenre.id,
				presetId: preset!.id,
				genreFields: { autoAdvanceRuns: "next" }
			} as any)
			.returning()
		const readOf = async () =>
			(await read(fresh, session!.id)).withPipelines
		expect(await readOf()).toEqual({ on: true, runs: "round" })
		for (let boot = 0; boot < 2; boot++) {
			await syncPluginPresets(fresh)
			await turnControlsPass(fresh)
			const [row] = await fresh
				.select({ settings: schema.sessionPresets.settings })
				.from(schema.sessionPresets)
				.where(eq(schema.sessionPresets.id, preset!.id))
			expect(row!.settings).toEqual({ autoAdvance: "round" })
			expect(await readOf()).toEqual({ on: true, runs: "round" })
		}
	})
})

describe("turnControlsPass: a preset and the sessions that compensate for it commit together", () => {
	it("28. a session write that fails leaves the preset as it was; the next run converts both", async () => {
		const fresh = await createTestDb()
		const { bootstrapPipelines } = await import(
			"$lib/server/pipelines/boot/bootstrap"
		)
		await bootstrapPipelines(fresh)
		const owner = (await createTestUser(fresh, "tc-group")).id
		const [preset] = await fresh
			.insert(schema.sessionPresets)
			.values({
				name: "swap to by user",
				genreId: storyGenre.id,
				defaults: {
					swaps: [
						{
							spec: OLD_SPEC,
							node: "decide.rules.strategy",
							definition: "core:task/turn-user-split@1"
						}
					]
				}
			} as any)
			.returning()
		const [session] = await fresh
			.insert(schema.sessions)
			.values({
				userId: owner,
				isGroup: false,
				name: "compensated",
				genreId: storyGenre.id,
				presetId: preset!.id
			} as any)
			.returning()
		const presetState = async () => {
			const [row] = await fresh
				.select({ defaults: schema.sessionPresets.defaults })
				.from(schema.sessionPresets)
				.where(eq(schema.sessionPresets.id, preset!.id))
			const rows = await fresh
				.select({ key: schema.registrations.key })
				.from(schema.registrations)
				.where(
					and(
						eq(schema.registrations.scopeKind, "preset"),
						eq(schema.registrations.scopeRef, String(preset!.id))
					)
				)
			return { defaults: row!.defaults, keys: rows.map((r) => r.key) }
		}
		const untouched = await presetState()
		expect(untouched.keys).toEqual([])

		await fresh.execute(
			sql.raw(
				`create function tc_inject_fail() returns trigger language plpgsql as $$ begin raise exception 'tc-1c-fix injected failure'; end $$`
			)
		)
		await fresh.execute(
			sql.raw(
				`create trigger tc_inject_fail before update on sessions for each row when (new.id = ${session!.id}) execute function tc_inject_fail()`
			)
		)
		await expect(turnControlsPass(fresh)).rejects.toThrow()
		expect(await presetState()).toEqual(untouched)

		await fresh.execute(sql.raw(`drop trigger tc_inject_fail on sessions`))
		await turnControlsPass(fresh)
		const converted = await presetState()
		expect(converted.keys).toContain(BY_USER)
		expect(
			(converted.defaults as { swaps?: unknown[] } | null)?.swaps ?? []
		).toEqual([])
		const [row] = await fresh
			.select({ column: schema.sessions.turnOrderOption })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, session!.id))
		expect(row!.column).toBe(ROUND)
	})
})

describe("turnControlsPass: a Chat session whose own extent the genre pins differently", () => {
	it("29. TCP3: the genre's extent wins: on, no extent stored, runs to the next turn, one note, and a second pass writes nothing", async () => {
		const fresh = await createTestDb()
		const { bootstrapPipelines } = await import(
			"$lib/server/pipelines/boot/bootstrap"
		)
		await bootstrapPipelines(fresh)
		const user = (await createTestUser(fresh, "turn-controls-left")).id
		const [session] = await fresh
			.insert(schema.sessions)
			.values({
				userId: user,
				isGroup: false,
				name: "tcp left",
				genreId: chatGenre.id,
				genreFields: { autoAdvance: "round" }
			} as any)
			.returning()
		const id = session!.id
		const [spec] = await fresh
			.insert(schema.pipelineSpecs)
			.values({ slug: ASSISTANT.spec, name: ASSISTANT.spec })
			.onConflictDoNothing()
			.returning()
		const specRow =
			spec ??
			(
				await fresh
					.select()
					.from(schema.pipelineSpecs)
					.where(eq(schema.pipelineSpecs.slug, ASSISTANT.spec))
			)[0]!
		await fresh.insert(schema.pipelineNodeRebinds).values({
			specId: specRow.id,
			scopeKind: "session",
			scopeId: id,
			nodeKey: "strategy",
			definitionId: "core:task/turn-random@1",
			updatedBy: user
		})
		const oldRow = rowOfChange(
			{
				key: oldKeyOf(CAUSE, ASSISTANT.spec),
				values: { pool: { limit: 2 } } as any
			},
			{ kind: "session", sessionId: id },
			"owner"
		)
		await fresh.insert(schema.registrations).values(oldRow)

		const stateOf = async () => {
			const [row] = await fresh
				.select({
					column: schema.sessions.turnOrderOption,
					fields: schema.sessions.genreFields
				})
				.from(schema.sessions)
				.where(eq(schema.sessions.id, id))
			const rebinds = await fresh
				.select({ key: schema.pipelineNodeRebinds.nodeKey })
				.from(schema.pipelineNodeRebinds)
				.where(eq(schema.pipelineNodeRebinds.scopeId, id))
			const rows = await fresh
				.select({ key: schema.registrations.key })
				.from(schema.registrations)
				.where(
					and(
						eq(schema.registrations.scopeKind, "session"),
						eq(schema.registrations.scopeRef, String(id))
					)
				)
			return {
				column: row!.column,
				fields: row!.fields,
				rebinds: rebinds.length,
				rows: rows.map((r) => r.key).sort()
			}
		}
		const readingBefore = await read(fresh, id)
		const stateBefore = await stateOf()
		expect(stateBefore.fields).toEqual({ autoAdvance: "round" })
		expect(stateBefore.rebinds).toBe(1)

		const statements: string[] = []
		const report = await turnControlsPass(logging(fresh, statements))
		const stateAfter = await stateOf()

		expect(report.left.sessions).toEqual([])
		expect(report.sessions).toBe(1)
		expect(report.notes).toBe(1)
		expect(report.rebindsDeleted).toBe(1)
		expect(stateAfter.fields).toEqual({ autoAdvance: true })
		expect(stateAfter.rebinds).toBe(0)
		// Written: the switch, the moved value row, the deleted old one and rebind; the column stays null (Chat has one option, the default).
		expect(stateAfter.column).toBeNull()
		expect(stateAfter.rows).toEqual([
			stateBefore.rows[0]!.replace("message-completed", "turn-order-asked")
		])
		expect(report.valueRowsDeleted).toBe(1)
		// The reading changes by ruling in one place only: the extent is the genre's.
		expect(readingBefore.withPipelines).toEqual({ on: true, runs: "round" })
		expect(await read(fresh, id)).toEqual({
			...readingBefore,
			withPipelines: { on: true, runs: "next" },
			withoutPipelines: { on: true, runs: "next" }
		})
		const written = (
			await fresh
				.select()
				.from(schema.adminLogbook)
				.where(eq(schema.adminLogbook.objectType, "data-upgrade"))
		).filter((r) => r.event === TURN_CONTROLS_NOTE_EVENT)
		expect(written).toHaveLength(1)
		expect(written[0]).toMatchObject({
			objectId: "wiring",
			objectLabel: "tcp left",
			summary: SESSION_EXTENT_PINNED_NOTE("tcp left", CHAT_NAME)
		})
		// The cost of converting boot (measured): COST_FIRST statements.
		expect(statements).toHaveLength(COST_FIRST)

		const again: string[] = []
		const second = await turnControlsPass(logging(fresh, again))
		// Later boots cost what a database with nothing old costs.
		expect(again).toHaveLength(4)
		expect(again.filter((q) => !/^\s*select/i.test(q))).toEqual([])
		expect(second).toEqual(ZERO(await oldDroppedCount(fresh)))
		expect(await stateOf()).toEqual(stateAfter)
		expect(
			(
				await fresh
					.select()
					.from(schema.adminLogbook)
					.where(eq(schema.adminLogbook.objectType, "data-upgrade"))
			).filter((r) => r.event === TURN_CONTROLS_NOTE_EVENT)
		).toHaveLength(1)
	})
})

describe("turnControlsPass: TCP1 under a genre's lock", () => {
	/** A fresh database whose Story genre locks Auto-advance on. */
	async function lockedGenreDb() {
		const fresh = await createTestDb()
		const { bootstrapPipelines } = await import(
			"$lib/server/pipelines/boot/bootstrap"
		)
		await bootstrapPipelines(fresh)
		const [spec] = await fresh
			.select({
				activeVersionId: schema.pipelineSpecs.activeVersionId
			})
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, "core:spec/story-create"))
		const [version] = await fresh
			.select({ genre: schema.pipelineSpecVersions.genre })
			.from(schema.pipelineSpecVersions)
			.where(eq(schema.pipelineSpecVersions.id, spec!.activeVersionId!))
		const genre = version!.genre as Record<string, unknown>
		await fresh
			.update(schema.pipelineSpecVersions)
			.set({
				genre: {
					...genre,
					settings: {
						...((genre.settings as object | undefined) ?? {}),
						autoAdvance: { value: true, lock: true }
					}
				}
			} as any)
			.where(eq(schema.pipelineSpecVersions.id, spec!.activeVersionId!))
		const owner = (await createTestUser(fresh, "tc-1i-genre")).id
		const [storySpec] = await fresh
			.insert(schema.pipelineSpecs)
			.values({ slug: OLD_SPEC, name: OLD_SPEC })
			.onConflictDoNothing()
			.returning()
		const storySpecId =
			storySpec?.id ??
			(
				await fresh
					.select({ id: schema.pipelineSpecs.id })
					.from(schema.pipelineSpecs)
					.where(eq(schema.pipelineSpecs.slug, OLD_SPEC))
			)[0]!.id
		const manualSession = async (name: string) => {
			const [row] = await fresh
				.insert(schema.sessions)
				.values({
					userId: owner,
					isGroup: false,
					name,
					genreId: storyGenre.id
				} as any)
				.returning()
			await fresh.insert(schema.pipelineNodeRebinds).values({
				specId: storySpecId,
				scopeKind: "session",
				scopeId: row!.id,
				nodeKey: "decide.rules.strategy",
				definitionId: "core:task/turn-manual@1",
				updatedBy: owner
			})
			return row!.id
		}
		const stateOf = async (id: number) => {
			const [row] = await fresh
				.select({
					column: schema.sessions.turnOrderOption,
					fields: schema.sessions.genreFields
				})
				.from(schema.sessions)
				.where(eq(schema.sessions.id, id))
			const rebinds = await fresh
				.select({ id: schema.pipelineNodeRebinds.id })
				.from(schema.pipelineNodeRebinds)
				.where(
					and(
						eq(schema.pipelineNodeRebinds.scopeKind, "session"),
						eq(schema.pipelineNodeRebinds.scopeId, id)
					)
				)
			return {
				column: row!.column,
				fields: row!.fields,
				rebinds: rebinds.length
			}
		}
		const notes = () =>
			fresh
				.select()
				.from(schema.adminLogbook)
				.where(eq(schema.adminLogbook.objectType, "data-upgrade"))
		return { fresh, manualSession, stateOf, notes }
	}

	it("converts, names a genre, and a second pass costs four selects and writes no note", async () => {
		const { fresh, manualSession, stateOf, notes } = await lockedGenreDb()
		const id = await manualSession("genre locked")
		const first = await turnControlsPass(fresh)
		expect(first.left.sessions).toEqual([])
		expect(first.sessions).toBe(1)
		expect(first.notes).toBe(1)
		const written = (await notes()).filter(
			(r) => r.event === TURN_CONTROLS_NOTE_EVENT
		)
		expect(written).toHaveLength(1)
		expect(written[0]).toMatchObject({
			objectId: "wiring",
			objectLabel: "genre locked",
			summary: MANUAL_UNDER_LOCK_NOTE("genre locked", "genre")
		})
		const state = await stateOf(id)
		expect(state.rebinds).toBe(0)
		expect(state.column).not.toBeNull()
		const doc = (await resolveSessionSettings(fresh, id))!
		const f = doc.fields as Record<string, unknown>
		expect(autoAdvanceOf(f.autoAdvance, f.autoAdvanceRuns).on).toBe(true)

		const statements: string[] = []
		const second = await turnControlsPass(logging(fresh, statements))
		expect(statements).toHaveLength(4)
		expect(statements.filter((q) => !/^\s*select/i.test(q))).toEqual([])
		expect(second).toEqual(ZERO(await oldDroppedCount(fresh)))
		expect(await stateOf(id)).toEqual(state)
		expect(
			(await notes()).filter((r) => r.event === TURN_CONTROLS_NOTE_EVENT)
		).toHaveLength(1)
	})

	it("a failing note write leaves the session as it was; the next run converts it with one note", async () => {
		const { fresh, manualSession, stateOf, notes } = await lockedGenreDb()
		const id = await manualSession("lock crash")
		const untouched = await stateOf(id)
		expect(untouched).toMatchObject({ column: null, rebinds: 1 })

		await fresh.execute(
			sql.raw(
				`create function tc_1i_fail() returns trigger language plpgsql as $$ begin raise exception 'tc-1i injected failure'; end $$`
			)
		)
		await fresh.execute(
			sql.raw(
				`create trigger tc_1i_fail before insert on admin_logbook for each row execute function tc_1i_fail()`
			)
		)
		await expect(turnControlsPass(fresh)).rejects.toThrow()
		expect(await stateOf(id)).toEqual(untouched)
		expect(
			(await notes()).filter((r) => r.event === TURN_CONTROLS_NOTE_EVENT)
		).toEqual([])

		await fresh.execute(sql.raw(`drop trigger tc_1i_fail on admin_logbook`))
		await turnControlsPass(fresh)
		const state = await stateOf(id)
		expect(state.rebinds).toBe(0)
		expect(state.column).not.toBeNull()
		expect(
			(await notes()).filter((r) => r.event === TURN_CONTROLS_NOTE_EVENT)
		).toHaveLength(1)
	})
})

describe("turnControlsPass: TCP3 for a preset and the sessions under it, and what stays left", () => {
	async function chatDb() {
		const fresh = await createTestDb()
		const { bootstrapPipelines } = await import(
			"$lib/server/pipelines/boot/bootstrap"
		)
		await bootstrapPipelines(fresh)
		const owner = (await createTestUser(fresh, "tc-1j")).id
		const [preset] = await fresh
			.insert(schema.sessionPresets)
			.values({
				name: "whole round",
				genreId: chatGenre.id,
				settings: { autoAdvance: "round" }
			} as any)
			.returning()
		const session = async (name: string, genreFields: object) => {
			const [row] = await fresh
				.insert(schema.sessions)
				.values({
					userId: owner,
					isGroup: false,
					name,
					genreId: chatGenre.id,
					presetId: preset!.id,
					genreFields
				} as any)
				.returning()
			return row!.id
		}
		const own = await session("own round", { autoAdvance: "round" })
		const plain = await session("plain", {})
		const stored = async () => {
			const [p] = await fresh
				.select({ settings: schema.sessionPresets.settings })
				.from(schema.sessionPresets)
				.where(eq(schema.sessionPresets.id, preset!.id))
			const rows = await fresh
				.select({
					id: schema.sessions.id,
					fields: schema.sessions.genreFields
				})
				.from(schema.sessions)
			return {
				preset: p!.settings,
				sessions: rows.map((r) => [r.id, r.fields]).sort()
			}
		}
		const notes = async () =>
			(
				await fresh
					.select()
					.from(schema.adminLogbook)
					.where(eq(schema.adminLogbook.objectType, "data-upgrade"))
			).filter((r) => r.event === TURN_CONTROLS_NOTE_EVENT)
		return { fresh, preset: preset!.id, own, plain, stored, notes }
	}

	it("a preset's own extent the genre does not offer converts with its sessions: each note, the right sessions, a second boot nothing", async () => {
		const { fresh, own, plain, stored, notes } = await chatDb()
		expect((await read(fresh, plain)).withPipelines).toEqual({
			on: true,
			runs: "round"
		})
		const report = await turnControlsPass(fresh)
		expect(report.left).toEqual({
			sessions: [],
			presets: [],
			pluginRebinds: 0,
			registeringRows: 0
		})
		expect(report.presets).toBe(1)
		expect(report.notes).toBe(2)
		const state = await stored()
		expect(state.preset).toEqual({ autoAdvance: true })
		expect(state.sessions).toEqual(
			[
				[own, { autoAdvance: true }],
				[plain, {}]
			].sort()
		)
		const written = await notes()
		expect(written.map((r) => r.summary).sort()).toEqual(
			[
				PRESET_EXTENT_PINNED_NOTE("whole round", CHAT_NAME),
				SESSION_EXTENT_PINNED_NOTE("own round", CHAT_NAME)
			].sort()
		)
		for (const id of [own, plain])
			expect((await read(fresh, id)).withPipelines).toEqual({
				on: true,
				runs: "next"
			})

		const statements: string[] = []
		const second = await turnControlsPass(logging(fresh, statements))
		expect(statements).toHaveLength(4)
		expect(statements.filter((q) => !/^\s*select/i.test(q))).toEqual([])
		expect(second).toEqual(ZERO(await oldDroppedCount(fresh)))
		expect(await stored()).toEqual(state)
		expect(await notes()).toHaveLength(2)
	})

	it("a failing note write leaves the preset and its sessions as they were; the next run converts all", async () => {
		const { fresh, stored, notes } = await chatDb()
		const untouched = await stored()
		await fresh.execute(
			sql.raw(
				`create function tc_1j_fail() returns trigger language plpgsql as $$ begin raise exception 'tc-1j injected failure'; end $$`
			)
		)
		await fresh.execute(
			sql.raw(
				`create trigger tc_1j_fail before insert on admin_logbook for each row execute function tc_1j_fail()`
			)
		)
		await expect(turnControlsPass(fresh)).rejects.toThrow()
		expect(await stored()).toEqual(untouched)
		expect(await notes()).toEqual([])

		await fresh.execute(sql.raw(`drop trigger tc_1j_fail on admin_logbook`))
		await turnControlsPass(fresh)
		expect((await stored()).preset).toEqual({ autoAdvance: true })
		expect(await notes()).toHaveLength(2)
	})

	it("a session alone: a failing note write leaves it as it was; the next run converts it with one note", async () => {
		const fresh = await createTestDb()
		const { bootstrapPipelines } = await import(
			"$lib/server/pipelines/boot/bootstrap"
		)
		await bootstrapPipelines(fresh)
		const owner = (await createTestUser(fresh, "tc-1j-solo")).id
		const [row] = await fresh
			.insert(schema.sessions)
			.values({
				userId: owner,
				isGroup: false,
				name: "solo",
				genreId: chatGenre.id,
				genreFields: { autoAdvance: "round" }
			} as any)
			.returning()
		const fieldsOf = async () =>
			(
				await fresh
					.select({ f: schema.sessions.genreFields })
					.from(schema.sessions)
					.where(eq(schema.sessions.id, row!.id))
			)[0]!.f
		await fresh.execute(
			sql.raw(
				`create function tc_1j_fail() returns trigger language plpgsql as $$ begin raise exception 'tc-1j injected failure'; end $$`
			)
		)
		await fresh.execute(
			sql.raw(
				`create trigger tc_1j_fail before insert on admin_logbook for each row execute function tc_1j_fail()`
			)
		)
		await expect(turnControlsPass(fresh)).rejects.toThrow()
		expect(await fieldsOf()).toEqual({ autoAdvance: "round" })
		await fresh.execute(sql.raw(`drop trigger tc_1j_fail on admin_logbook`))
		await turnControlsPass(fresh)
		expect(await fieldsOf()).toEqual({ autoAdvance: true })
		expect(
			(
				await fresh
					.select()
					.from(schema.adminLogbook)
					.where(eq(schema.adminLogbook.objectType, "data-upgrade"))
			).filter((r) => r.event === TURN_CONTROLS_NOTE_EVENT)
		).toHaveLength(1)
	})

	it("a preset left for its fold conflict (P2) stays left", async () => {
		const fresh = await createTestDb()
		const { bootstrapPipelines } = await import(
			"$lib/server/pipelines/boot/bootstrap"
		)
		await bootstrapPipelines(fresh)
		const owner = (await createTestUser(fresh, "tc-1j-p2")).id
		const swaps = [
			{
				spec: OLD_SPEC,
				node: "decide.rules.strategy",
				definition: "core:task/turn-user-split@1"
			}
		]
		const [preset] = await fresh
			.insert(schema.sessionPresets)
			.values({
				name: "conflicting",
				genreId: storyGenre.id,
				defaults: { swaps }
			} as any)
			.returning()
		await fresh.insert(schema.registrations).values(
			rowOfChange(
				{ key: RANDOM, default: true },
				{ kind: "preset", presetId: preset!.id },
				"admin"
			)
		)
		const report = await turnControlsPass(fresh)
		expect(report.left.presets).toEqual([preset!.id])
		const [after] = await fresh
			.select({ defaults: schema.sessionPresets.defaults })
			.from(schema.sessionPresets)
			.where(eq(schema.sessionPresets.id, preset!.id))
		expect((after!.defaults as { swaps: unknown[] }).swaps).toEqual(swaps)
	})
})

describe("turnControlsPass: Manual under a lock and the whole round under a pin, in one session", () => {
	it("both rulings apply in one write, each with its note, and a second boot writes nothing", async () => {
		const fresh = await createTestDb()
		const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
		await bootstrapPipelines(fresh)
		const owner = (await createTestUser(fresh, "tc-1k")).id
		const [preset] = await fresh
			.insert(schema.sessionPresets)
			.values({
				name: "locked on",
				genreId: chatGenre.id,
				settings: { autoAdvance: { value: true, lock: true } }
			} as any)
			.returning()
		const [row] = await fresh
			.insert(schema.sessions)
			.values({
				userId: owner,
				isGroup: false,
				name: "both",
				genreId: chatGenre.id,
				presetId: preset!.id,
				genreFields: { autoAdvance: "round" }
			} as any)
			.returning()
		const id = row!.id
		await fresh
			.insert(schema.pipelineSpecs)
			.values({ slug: ASSISTANT.spec, name: ASSISTANT.spec })
			.onConflictDoNothing()
		const [specRow] = await fresh
			.select()
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, ASSISTANT.spec))
		await fresh.insert(schema.pipelineNodeRebinds).values({
			specId: specRow!.id,
			scopeKind: "session",
			scopeId: id,
			nodeKey: "strategy",
			definitionId: "core:task/turn-manual@1",
			updatedBy: owner
		})
		const stateOf = async () => {
			const [s] = await fresh
				.select({ fields: schema.sessions.genreFields })
				.from(schema.sessions)
				.where(eq(schema.sessions.id, id))
			const rebinds = await fresh
				.select({ id: schema.pipelineNodeRebinds.id })
				.from(schema.pipelineNodeRebinds)
				.where(eq(schema.pipelineNodeRebinds.scopeId, id))
			return { fields: s!.fields, rebinds: rebinds.length }
		}
		const notes = async () =>
			(
				await fresh
					.select()
					.from(schema.adminLogbook)
					.where(eq(schema.adminLogbook.objectType, "data-upgrade"))
			).filter((r) => r.event === TURN_CONTROLS_NOTE_EVENT)

		const first = await turnControlsPass(fresh)
		expect(first.left.sessions).toEqual([])
		expect(first.sessions).toBe(1)
		expect(first.notes).toBe(2)
		const after = await stateOf()
		expect(after).toEqual({ fields: { autoAdvance: true }, rebinds: 0 })
		expect((await notes()).map((n) => n.summary).sort()).toEqual(
			[MANUAL_UNDER_LOCK_NOTE("both", "preset"), SESSION_EXTENT_PINNED_NOTE("both", CHAT_NAME)].sort()
		)

		const second = await turnControlsPass(fresh)
		expect(second).toEqual(ZERO(await oldDroppedCount(fresh)))
		expect(await stateOf()).toEqual(after)
		expect(await notes()).toHaveLength(2)
	})
})

describe("turnControlsPass: nothing old", () => {
	it("19. costs four reads and reports zero", async () => {
		const fresh = await createTestDb()
		const { bootstrapPipelines } = await import(
			"$lib/server/pipelines/boot/bootstrap"
		)
		await bootstrapPipelines(fresh)
		const statements: string[] = []
		const report = await turnControlsPass(logging(fresh, statements))
		expect(statements).toHaveLength(4)
		expect(statements.filter((q) => !/^\s*select/i.test(q))).toEqual([])
		expect(report).toEqual(ZERO(await oldDroppedCount(fresh)))
	})
})
