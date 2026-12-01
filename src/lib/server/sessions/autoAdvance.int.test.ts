/**
 * Auto-advance (PLAN-turn-order §4.6, unit A7): the `turn-order-changed`
 * listener — whether the head turn fires by itself once the order is
 * written, and how far.
 *
 * The listener's fire path (`fireTurnEntry`) is stubbed to a recorder that
 * keeps the real `entryIsPersons`, so a person's entry still ends the round
 * through the real rule; everything else is the real listener against a real
 * session. A session is Story (the standard genre) unless a test names
 * another genre. Auto-advance is read in both shapes through `autoAdvanceOf`:
 * the switch `autoAdvance` (a boolean, default `true`; a stored old `off` ·
 * `next` · `round` is read as it was) and how far, `autoAdvanceRuns` (Story:
 * `round` by default; Chat, the Guide, the Lair and Dungeon Crawler pin
 * `next`). A genre that does not declare the switch never auto-advances, and
 * a session on an old Manual turn order reads off.
 *
 * What is pinned:
 *
 *  1. **`next` fires the head once on a person's send** — and only on that
 *     send: an edit, a settings save, a system recompute and an auto run's
 *     cause all refuse (`reason: 'cause'`).
 *  2. **`round` continues** on an auto run's own cause, **stops at an empty
 *     order**, and **stops at a person's entry** (their turn, shown, budget
 *     handed back).
 *  3. **`off` never fires**, even on a person's send.
 *  4. **The cap** stops a runaway round at `MAX_AUTO_ADVANCE_PER_SEND`.
 *  5. The head passes through untouched: a **narrator entry** (`ref: null`)
 *     is fired as the head, and the respond-with-no-speaker conversion is
 *     the fire road's own (pinned in `fireTurn.int.test.ts`).
 */

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import {
	createTestDb,
	createTestUser,
	type TestDb
} from "$lib/server/utils/testDb"
import { bootstrapPipelines } from "$lib/server/pipelines/boot/bootstrap"
import {
	readTurnOrder,
	type TurnEntryV1,
	type TurnOrderV1
} from "@serene-pub/sdk"
import {
	onTurnOrderChanged,
	MAX_AUTO_ADVANCE_PER_SEND,
	_resetAutoAdvance
} from "./autoAdvance"
import { EMPTY_TURN_ORDER } from "@serene-pub/sdk"
import { chatGenre, dungeonCrawlerGenre, guideGenre, lairGenre, storyGenre } from "@serene-pub/core-catalog"

let db: TestDb
let userId: number

/** The entries the listener fired, in order, through the stubbed fire road. */
const fires: TurnEntryV1[] = []

/** Settings documents a test hands in place of the session's own (a genre the catalogue does not declare the switch for). */
const stubbedSettings = new Map<number, unknown>()

vi.mock("$lib/server/sessions/settings", async (importOriginal) => {
	const actual = await importOriginal<typeof import("$lib/server/sessions/settings")>()
	return {
		...actual,
		resolveSessionSettings: (dbin: any, sessionId: number, ...rest: any[]) =>
			stubbedSettings.has(sessionId)
				? Promise.resolve(stubbedSettings.get(sessionId))
				: (actual.resolveSessionSettings as any)(dbin, sessionId, ...rest)
	}
})

vi.mock("$lib/server/sessions/fireTurn", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("$lib/server/sessions/fireTurn")>()
	return {
		...actual,
		fireTurnEntry: vi.fn(
			async (
				dbin: any,
				opts: { sessionId: number; entry: TurnEntryV1 }
			) => {
				const person = await actual.entryIsPersons(
					dbin,
					opts.sessionId,
					opts.entry
				)
				if (person) return { fired: false, reason: "person" }
				fires.push(opts.entry)
				return { fired: true, runId: `run-auto-${fires.length}` }
			}
		)
	}
})

const entry = (ref: string, via = "strategy"): TurnEntryV1 => ({
	ref: ref as never,
	via
})

const orderWith = (
	head: TurnEntryV1 | null,
	basedOnAt: number
): TurnOrderV1 => ({
	...EMPTY_TURN_ORDER,
	order: head ? [head] : [],
	basedOnAt,
	computedAt: basedOnAt + 1,
	runId: `run-${basedOnAt}`,
	event: "core:event/message-completed@1",
	strategy: "core:task/turn-round-robin@1"
})

/**
 * A session carrying what a real one stores on `genre_fields`: an old
 * `autoAdvance` string, or the stored fields themselves.
 */
async function makeSession(
	stored?: "off" | "next" | "round" | Record<string, unknown>,
	opts: { genreId?: string; presetId?: number } = {}
) {
	const genreFields = typeof stored === "string" ? { autoAdvance: stored } : stored
	const [session] = await db
		.insert(schema.sessions)
		.values({
			userId,
			isGroup: false,
			...(genreFields ? { genreFields } : {}),
			...(opts.genreId ? { genreId: opts.genreId } : {}),
			...(opts.presetId ? { presetId: opts.presetId } : {})
		})
		.returning()
	return session
}

beforeAll(async () => {
	db = await createTestDb()
	await bootstrapPipelines(db)
	userId = (await createTestUser(db, "auto-advance-owner")).id
}, 60_000)

const sendOf = (id: number) => ({ kind: "user" as const, userId: id })
const autoOf = (id: number) =>
	({
		kind: "run",
		runId: "run-last",
		auto: true,
		userId: id
	}) as const

async function on(sessionId: number, cause: unknown, order: TurnOrderV1) {
	return onTurnOrderChanged(db, {
		sessionId,
		userId,
		cause: cause as any,
		turnOrder: order
	})
}

describe("auto-advance — the listener", () => {
	beforeEach(() => {
		fires.length = 0
	})

	it("`next` fires the head once on a person's send, and refuses every other cause", async () => {
		const s = await makeSession("next")
		const head = entry("character:3")
		const first = await on(s.id, sendOf(userId), orderWith(head, 1000))
		expect(first).toMatchObject({ fired: true, mode: "next" })
		expect(fires).toEqual([head])

		// A recompute that is not the send never fires under `next` — an
		// edit, a settings save, a system turn, or the continuation of a
		// round an auto run's own completion triggered.
		for (const [label, cause] of [
			["edit", { kind: "edit", userId }],
			["settings", { kind: "settings", userId }],
			["system", { kind: "system" }],
			["auto run", autoOf(userId)]
		] as const) {
			fires.length = 0
			const out = await on(
				s.id,
				cause as any,
				orderWith(entry("character:3"), 1100)
			)
			expect(out, label).toMatchObject({ fired: false, reason: "cause" })
			expect(fires, label).toEqual([])
		}
	})

	it("`round` continues on an auto run's own cause and stops at an empty order", async () => {
		const s = await makeSession("round")
		const bella = entry("character:3")
		const carla = entry("character:4")
		await on(s.id, sendOf(userId), orderWith(bella, 2000))
		const continued = await on(s.id, autoOf(userId), orderWith(carla, 2100))
		expect(continued).toMatchObject({ fired: true, mode: "round" })
		expect(fires).toEqual([bella, carla])
		// Empty order: the round ends — not a fault, just nothing left.
		const done = await on(s.id, autoOf(userId), orderWith(null, 2200))
		expect(done).toMatchObject({
			fired: false,
			mode: "round",
			reason: "empty"
		})
		expect(fires).toEqual([bella, carla])
	})

	it("`round` stops at a person's entry, and the budget is handed back", async () => {
		const [persona] = await db
			.insert(schema.characters)
			.values({
				userId,
				name: "a persona",
				description: "…",
				metadata: {}
			})
			.returning()
		const [session] = await db
			.insert(schema.sessions)
			.values({
				userId,
				isGroup: false,
				genreFields: { autoAdvance: "round" }
			})
			.returning()
		await db
			.insert(schema.sessionPersonas)
			.values({ sessionId: session.id, personaId: persona.id })

		const bella = entry("character:3")
		await on(session.id, sendOf(userId), orderWith(bella, 3000))
		expect(fires).toEqual([bella])
		const theirs = entry(`character:${persona.id}`)
		const stopped = await on(
			session.id,
			autoOf(userId),
			orderWith(theirs, 3100)
		)
		expect(stopped).toMatchObject({
			fired: false,
			mode: "round",
			reason: "person"
		})
		expect(fires).toEqual([bella])
		// Their turn spent, the next send starts with a full budget again.
		const again = await on(
			session.id,
			sendOf(userId),
			orderWith(entry("character:5"), 3200)
		)
		expect(again).toMatchObject({ fired: true, mode: "round" })
		expect(fires).toEqual([bella, entry("character:5")])
	})

	it("`off` never fires, even on a person's send", async () => {
		const s = await makeSession("off")
		const out = await on(
			s.id,
			sendOf(userId),
			orderWith(entry("character:3"), 4000)
		)
		expect(out).toMatchObject({ fired: false, mode: "off", reason: "off" })
		expect(fires).toEqual([])
	})

	it("a narrator entry passes through as the head and is fired untouched", async () => {
		const s = await makeSession("next")
		const narrator: TurnEntryV1 = { ref: null, via: "voice" }
		const out = await on(s.id, sendOf(userId), orderWith(narrator, 5000))
		expect(out).toMatchObject({ fired: true, mode: "next" })
		expect(fires).toEqual([narrator])
	})

	it("a Stop ends the round, whichever release wins the fence (R34)", async () => {
		const s = await makeSession("round")
		const sessionId = s.id
		const order = orderWith(entry("character:1", "strategy"), 1)
		// The run's own finalisation (liveRow.finish): a run cause with no auto.
		const byRun = await onTurnOrderChanged(db, {
			sessionId,
			userId,
			cause: { kind: "run", runId: "run-stopped" },
			turnOrder: order
		})
		// The person's release (sessionMessages:cancel): an edit cause.
		const byPerson = await onTurnOrderChanged(db, {
			sessionId,
			userId,
			cause: { kind: "edit", userId },
			turnOrder: order
		})
		expect(byRun.fired).toBe(false)
		expect(byPerson.fired).toBe(false)
		expect(fires).toEqual([])
	})

	it("a runaway round stops at the cap", async () => {
		const s = await makeSession("round")
		_resetAutoAdvance(s.id)
		let last: { reason?: string } = {}
		for (let i = 0; i < MAX_AUTO_ADVANCE_PER_SEND; i++)
			last = await on(
				s.id,
				autoOf(userId),
				orderWith(entry(`character:${i}`), 6000 + i)
			)
		expect(last).toMatchObject({ fired: true, mode: "round" })
		const cap = await on(
			s.id,
			autoOf(userId),
			orderWith(entry("character:99"), 7000)
		)
		expect(cap).toMatchObject({
			fired: false,
			mode: "round",
			reason: "cap"
		})
		expect(fires).toHaveLength(MAX_AUTO_ADVANCE_PER_SEND)
		_resetAutoAdvance(s.id)
	})

	it("the order it fires is the stored order — the listener reads state, it writes nothing", async () => {
		const s = await makeSession("next")
		const head = entry("character:3")
		await on(s.id, sendOf(userId), orderWith(head, 8000))
		const [row] = await db
			.select({ turnOrder: schema.sessions.turnOrder })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, s.id))
		// The listener wrote no order of its own — the recompute did.
		expect(readTurnOrder(row!).order).toEqual([])
	})
})

/**
 * **A planned turn is the rest of a turn already taken** (Lair character
 * turns, owner ruling 2026-09-30). An entry the standing turn plan prepared
 * (`via: 'plan'`) fires on a run's own cause whoever started that run — a
 * person's Continue as much as auto-advance — and under `next` as well as
 * `round`, because the Castellan's run that planned it IS the turn the send
 * asked for. Still never on an edit, a settings save or a system recompute,
 * and never under `off`; a Stop ends the plan in the strategy itself.
 */
describe("auto-advance — planned turns", () => {
	beforeEach(() => {
		fires.length = 0
	})

	const planned = (ref: string) => entry(ref, "plan")
	/** A run's own cause with no `auto`: the Castellan's run a person pressed. */
	const pressedRunOf = (id: number) =>
		({ kind: "run", runId: "run-pressed", userId: id }) as const

	it("fires a planned turn on the cause of a run a person started, under `next`", async () => {
		const s = await makeSession("next")
		const out = await on(
			s.id,
			pressedRunOf(userId),
			orderWith(planned("character:3"), 9000)
		)
		expect(out).toMatchObject({ fired: true, mode: "next" })
		expect(fires).toEqual([planned("character:3")])
		_resetAutoAdvance(s.id)
	})

	it("fires a planned turn on an auto run's cause under `next`, where a strategy's entry is refused", async () => {
		const s = await makeSession("next")
		const out = await on(
			s.id,
			autoOf(userId),
			orderWith(planned("character:4"), 9100)
		)
		expect(out).toMatchObject({ fired: true, mode: "next" })
		const strategy = await on(
			s.id,
			autoOf(userId),
			orderWith(entry("character:5"), 9200)
		)
		expect(strategy).toMatchObject({ fired: false, reason: "cause" })
		expect(fires).toEqual([planned("character:4")])
		_resetAutoAdvance(s.id)
	})

	it("never fires a planned turn on an edit, a settings save or a system recompute, nor under `off`", async () => {
		const s = await makeSession("next")
		for (const cause of [
			{ kind: "edit", userId },
			{ kind: "settings", userId },
			{ kind: "system" }
		])
			expect(
				await on(s.id, cause, orderWith(planned("character:6"), 9300))
			).toMatchObject({
				fired: false,
				reason: "cause"
			})
		const off = await makeSession("off")
		expect(
			await on(
				off.id,
				pressedRunOf(userId),
				orderWith(planned("character:6"), 9400)
			)
		).toMatchObject({
			fired: false,
			reason: "off"
		})
		expect(fires).toEqual([])
	})
})

/**
 * No session auto-advances differently than before the switch and its extent
 * were two fields: every stored value gives the answer it always gave, through
 * a real session of the genre with the value on `genre_fields`.
 */
describe("auto-advance — the stored values, in either shape", () => {
	beforeEach(() => {
		fires.length = 0
		stubbedSettings.clear()
	})

	let at = 20_000
	/** One person's send on the session: the outcome and what fired. */
	const sendOn = async (sessionId: number) => {
		_resetAutoAdvance(sessionId)
		fires.length = 0
		return on(sessionId, sendOf(userId), orderWith(entry("character:3"), at++))
	}
	/** Does it continue on an auto run's own cause (round) or stop there (next)? */
	const continuesOn = async (sessionId: number) => {
		fires.length = 0
		return on(sessionId, autoOf(userId), orderWith(entry("character:4"), at++))
	}

	describe("Story", () => {
		it("unset: round", async () => {
			const s = await makeSession({})
			expect(await sendOn(s.id)).toMatchObject({ fired: true, mode: "round" })
			expect(await continuesOn(s.id)).toMatchObject({ fired: true, mode: "round" })
		})
		it("`off`: off", async () => {
			const s = await makeSession("off")
			expect(await sendOn(s.id)).toMatchObject({ fired: false, mode: "off", reason: "off" })
			expect(fires).toEqual([])
		})
		it("`next`: next", async () => {
			const s = await makeSession("next")
			expect(await sendOn(s.id)).toMatchObject({ fired: true, mode: "next" })
			expect(await continuesOn(s.id)).toMatchObject({ fired: false, mode: "next", reason: "cause" })
		})
		it("`round`: round", async () => {
			const s = await makeSession("round")
			expect(await sendOn(s.id)).toMatchObject({ fired: true, mode: "round" })
			expect(await continuesOn(s.id)).toMatchObject({ fired: true, mode: "round" })
		})
		it("a preset's old `next` string: next", async () => {
			const [preset] = await db
				.insert(schema.sessionPresets)
				.values({ name: "old next", genreId: storyGenre.id, settings: { autoAdvance: "next" } } as any)
				.returning()
			const s = await makeSession({}, { presetId: preset!.id })
			expect(await sendOn(s.id)).toMatchObject({ fired: true, mode: "next" })
			expect(await continuesOn(s.id)).toMatchObject({ fired: false, reason: "cause" })
		})
	})

	for (const [name, genre] of [
		["Chat", chatGenre],
		["the Guide", guideGenre],
		["the Lair", lairGenre],
		["Dungeon Crawler", dungeonCrawlerGenre]
	] as const)
		it(`${name}, unset: next (the switch is on by default, the extent is pinned)`, async () => {
			const s = await makeSession({}, { genreId: genre.id })
			expect(await sendOn(s.id)).toMatchObject({ fired: true, mode: "next" })
			expect(await continuesOn(s.id)).toMatchObject({ fired: false, mode: "next", reason: "cause" })
		})

	describe("the stored shape: a switch and an extent", () => {
		it("on, runs next: next", async () => {
			const s = await makeSession({ autoAdvance: true, autoAdvanceRuns: "next" })
			expect(await sendOn(s.id)).toMatchObject({ fired: true, mode: "next" })
			expect(await continuesOn(s.id)).toMatchObject({ fired: false, reason: "cause" })
		})
		it("on, runs round: round", async () => {
			const s = await makeSession({ autoAdvance: true, autoAdvanceRuns: "round" })
			expect(await sendOn(s.id)).toMatchObject({ fired: true, mode: "round" })
			expect(await continuesOn(s.id)).toMatchObject({ fired: true, mode: "round" })
		})
		it("off: off", async () => {
			const s = await makeSession({ autoAdvance: false })
			expect(await sendOn(s.id)).toMatchObject({ fired: false, mode: "off", reason: "off" })
			expect(fires).toEqual([])
		})
	})

	it("a genre that does not declare the switch fires nothing (a stubbed settings document with no fields)", async () => {
		const s = await makeSession()
		stubbedSettings.set(s.id, { genreId: storyGenre.id, pipelines: {}, fields: {} })
		expect(await sendOn(s.id)).toMatchObject({ fired: false, mode: "off", reason: "off" })
		expect(fires).toEqual([])
	})

	it("a declared switch with no extent fires nothing, and says so", async () => {
		const s = await makeSession()
		stubbedSettings.set(s.id, { genreId: storyGenre.id, pipelines: {}, fields: { autoAdvance: true } })
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
		try {
			expect(await sendOn(s.id)).toMatchObject({ fired: false, mode: "off", reason: "no-extent" })
			expect(warn).toHaveBeenCalledWith(
				`[autoAdvance] session ${s.id}: Auto-advance is on, but this genre does not say how far it runs.`
			)
		} finally {
			warn.mockRestore()
		}
		expect(fires).toEqual([])
	})

	it("a settings document that cannot be read fires nothing", async () => {
		const s = await makeSession("round")
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
		try {
			// A stubbed value that is not a document makes the read throw in `oldManualOf`.
			stubbedSettings.set(s.id, { get genreId(): string { throw new Error("gone") } })
			expect(await sendOn(s.id)).toMatchObject({ fired: false, mode: "off", reason: "settings" })
		} finally {
			warn.mockRestore()
		}
		expect(fires).toEqual([])
	})

	describe("an old Manual turn order", () => {
		const OLD_SPEC = "core:spec/story-turn-order"
		const manualSession = async (stored: Record<string, unknown>) => {
			const s = await makeSession(stored)
			const [spec] = await db
				.select({ id: schema.pipelineSpecs.id })
				.from(schema.pipelineSpecs)
				.where(eq(schema.pipelineSpecs.slug, OLD_SPEC))
			await db.insert(schema.pipelineNodeRebinds).values({
				specId: spec!.id,
				scopeKind: "session",
				scopeId: s.id,
				nodeKey: "decide.rules.strategy",
				definitionId: "core:task/turn-manual@1"
			})
			return s
		}

		it("reads off, whatever string is stored", async () => {
			for (const stored of [{ autoAdvance: "round" }, { autoAdvance: "next" }, {}]) {
				const s = await manualSession(stored)
				expect(await sendOn(s.id)).toMatchObject({ fired: false, mode: "off", reason: "off" })
			}
			expect(fires).toEqual([])
		})

		it("fires again once the session's own row states the switch (its own switch wins)", async () => {
			const s = await manualSession({ autoAdvance: "round" })
			expect(await sendOn(s.id)).toMatchObject({ fired: false, reason: "off" })
			await db
				.update(schema.sessions)
				.set({ genreFields: { autoAdvance: true } })
				.where(eq(schema.sessions.id, s.id))
			expect(await sendOn(s.id)).toMatchObject({ fired: true, mode: "round" })
		})
	})
})
