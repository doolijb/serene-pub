/**
 * 🚧 Do timed effects end? (fx-1, 2026-11-26) What each duration shape does
 * TODAY in the ruleset engine's `expireTimed`, pinned for the pr-9 notes:
 * turn-counted pieces end on the replies counted since they began; clock
 * units end on the minutes that pass; a scene-long or rest-long effect is
 * skipped by the countdown for good (`UNTIMED_EXPIRY` / `UNTIMED_UNITS`), and
 * nothing in the engine reacts to a scene closing or to a rest for a held
 * piece. The tests that say "known limit, pr-9" record behaviour that reads as
 * a bug; they pass today and are to be rewritten when the pr-10 rulesets
 * overhaul gives these shapes an end.
 */
import { beforeAll, describe, expect, test } from "vitest"
import "@serene-pub/core-catalog"
import { d20StyleTemplate, dicelessPoolsTemplate, dicePoolTemplate } from "@serene-pub/core-catalog"
import { getRepertoire, getRuleset, type RulesetDecl } from "@serene-pub/sdk"
import { runApply, timedOf } from "./engine"
import { countsAsRound } from "./rounds"
import type { EngineInput, HeldPiece, OwnerView } from "./types"

const VIS_ITINERIS = "core:ruleset/vis-itineris@1"
const CONDITIONS = "test:slot/fx1-conditions@1"

let visItineris: RulesetDecl
beforeAll(() => {
	visItineris = getRuleset(VIS_ITINERIS)!
})

const piece = (props: Record<string, unknown>): HeldPiece => ({
	key: String(props.name).toLowerCase(),
	props: { description: "", ...props } as HeldPiece["props"],
	count: 1,
	form: "inline",
	item: { kind: "inline", description: "", ...props } as HeldPiece["item"]
})

const holder = (duration: Record<string, unknown>): OwnerView => ({
	key: "character:1",
	owner: { kind: "session_cast", id: 1 },
	name: "Ann",
	stats: [],
	repertoires: [{ slotId: CONDITIONS, repertoire: getRepertoire(`${VIS_ITINERIS}#conditions`)!, pieces: [piece({ name: "Marked", duration })] }],
	custom: [],
	bag: {}
})

/** One moment: `turn` replies in, `elapsed` rounds passed (Vis Itineris keeps its time in 6-second rounds). */
const moment = (duration: Record<string, unknown>, at: { turn?: number; elapsed?: number }) =>
	runApply({
		ruleset: visItineris,
		rigour: "mechanics",
		owners: [holder(duration)],
		actions: {},
		deltas: [],
		elapsed: at.elapsed ?? 0,
		ties: [],
		turn: at.turn ?? 0
	} as EngineInput)

/** Whether the piece leaves on this moment, and whether the engine touched it at all. */
const ends = (out: ReturnType<typeof moment>) => out.outcomes.some((o) => o.text === "Ann: Marked ends")
const touched = (out: ReturnType<typeof moment>) => out.changes.length > 0

describe("turn-counted effects (units: turn)", () => {
	for (const expiry of ["turn-start", "turn-end", "elapsed"]) {
		test(`units turn, expiry ${expiry}: ends on the third reply after it began, and not before`, () => {
			const d = { units: "turn", value: 3, expiry, startedAt: { turn: 2 } }
			expect(ends(moment(d, { turn: 4 }))).toBe(false)
			expect(touched(moment(d, { turn: 4 }))).toBe(false)
			expect(ends(moment(d, { turn: 5 }))).toBe(true)
		})
	}

	test("the story clock does not move a turn-counted effect: elapsed time with no new reply ends nothing", () => {
		expect(touched(moment({ units: "turn", value: 3, startedAt: { turn: 2 } }, { turn: 3, elapsed: 100000 }))).toBe(false)
	})

	test("a turn-counted effect with no recorded start never ends (the engine stamps it when it is added)", () => {
		expect(touched(moment({ units: "turn", value: 1 }, { turn: 500 }))).toBe(false)
	})

	test("what counts as a turn: an assistant reply on the default channel; a person's own line, a side channel and a table line do not", () => {
		expect(countsAsRound({ role: "assistant", channel: "main" })).toBe(true)
		expect(countsAsRound({ role: "assistant" })).toBe(true)
		expect(countsAsRound({ role: "user", channel: "main" })).toBe(false)
		expect(countsAsRound({ role: "assistant", channel: "table" })).toBe(false)
	})

	test("an effect tied to the turn but ending 'scene-end' or 'rest' is never counted down, whatever the turns (known limit, pr-9)", () => {
		for (const expiry of ["scene-end", "rest", "never"]) {
			const d = { units: "turn", value: 1, expiry, startedAt: { turn: 1 } }
			const out = moment(d, { turn: 50 })
			expect(touched(out)).toBe(false)
			expect(ends(out)).toBe(false)
		}
	})
})

describe("effects counted on the clock (round, minute, hour, day)", () => {
	test("units round: counts the rounds that pass (a 6-second round), keeps what it has spent, ends when they are used up", () => {
		const d = { units: "round", value: 3, expiry: "elapsed" }
		const part = moment(d, { elapsed: 1 })
		expect(ends(part)).toBe(false)
		expect(part.changes[0]!.note).toContain("time passes")
		expect(ends(moment({ ...d, spent: 2 }, { elapsed: 1 }))).toBe(true)
	})

	test("units round ignores the expiry words turn-start and turn-end: they end by rounds passed, not at a turn's edge", () => {
		for (const expiry of ["turn-start", "turn-end"]) expect(ends(moment({ units: "round", value: 1, expiry }, { elapsed: 1 }))).toBe(true)
	})

	test("units minute, hour, day: end on the story minutes that pass (no clock in the session: counted down from what elapsed)", () => {
		// Ten 6-second rounds are one minute; 600 are an hour; 14400 a day.
		expect(ends(moment({ units: "minute", value: 1, expiry: "elapsed" }, { elapsed: 10 }))).toBe(true)
		expect(ends(moment({ units: "minute", value: 2, expiry: "elapsed" }, { elapsed: 10 }))).toBe(false)
		expect(ends(moment({ units: "hour", value: 1, expiry: "elapsed" }, { elapsed: 599 }))).toBe(false)
		expect(ends(moment({ units: "hour", value: 1, expiry: "elapsed" }, { elapsed: 600 }))).toBe(true)
		expect(ends(moment({ units: "day", value: 1, expiry: "elapsed" }, { elapsed: 14400 }))).toBe(true)
	})

	test("a clock-counted effect never ends from replies alone: turns passing with no time passing change nothing", () => {
		expect(touched(moment({ units: "hour", value: 1, expiry: "elapsed" }, { turn: 99, elapsed: 0 }))).toBe(false)
	})
})

describe("scene-long and rest-long effects", () => {
	test("a scene-long effect is still there after the scene closes (known limit, pr-9)", () => {
		// A scene closing hands the engine no input at all: no turn change, no time. Whatever else passes, the effect stays.
		const d = { units: "scene", value: 1, expiry: "scene-end", startedAt: { turn: 1 } }
		for (const at of [{}, { turn: 40 }, { turn: 40, elapsed: 1_000_000 }]) {
			const out = moment(d, at)
			expect(touched(out)).toBe(false)
			expect(ends(out)).toBe(false)
		}
	})

	test("units scene on its own (any expiry word) is never counted down either (known limit, pr-9)", () => {
		for (const expiry of ["elapsed", "turn-end", undefined]) {
			const d = { units: "scene", value: 2, ...(expiry ? { expiry } : {}), startedAt: { turn: 1 } }
			expect(touched(moment(d, { turn: 40, elapsed: 1_000_000 }))).toBe(false)
		}
	})

	test("a rest-long effect is still there after a night's rest (known limit, pr-9)", () => {
		// Vis Itineris's long rest is 480 minutes = 4800 rounds of 6 seconds: a rest is an advance of at least that, and it refills the spell pool only.
		const rest = { elapsed: 4800 }
		for (const d of [
			{ units: "until-removed", value: 1, expiry: "rest" },
			{ units: "hour", value: 1, expiry: "rest", startedAt: { turn: 0 } }
		]) {
			const out = moment(d, rest)
			expect(touched(out)).toBe(false)
			expect(ends(out)).toBe(false)
		}
	})

	test("until-removed and never are never counted down (they leave only by hand): the lasting kind works as meant", () => {
		for (const d of [
			{ units: "until-removed", value: 1, expiry: "never" },
			{ units: "until-dispelled", value: 1 },
			{ units: "instant", value: 1 }
		])
			expect(touched(moment(d, { turn: 999, elapsed: 1_000_000 }))).toBe(false)
	})

	test("a piece with no value at all (Wherewithal's Shaken and Worn out) is not timed to the engine: it reads as no timing", () => {
		expect(timedOf({ duration: { units: "scene", expiry: "scene-end" } })).toBeNull()
		expect(timedOf({ duration: { units: "until-removed", expiry: "rest" } })).toBeNull()
		expect(timedOf({ duration: { units: "scene", value: 1, expiry: "scene-end" } })).not.toBeNull()
	})
})

describe("which shipped pieces use the shapes that never end", () => {
	const shapes = (decl: unknown): string[] => {
		const found = new Set<string>()
		const walk = (v: unknown): void => {
			if (Array.isArray(v)) return v.forEach(walk)
			if (!v || typeof v !== "object") return
			const o = v as Record<string, unknown>
			const d = o.duration
			if (d && typeof d === "object" && !Array.isArray(d)) {
				const { units, expiry } = d as { units?: unknown; expiry?: unknown }
				if (units === "scene" || expiry === "scene-end" || expiry === "rest") found.add(`${String(o.name ?? o.id ?? "?")}: ${String(units)}/${String(expiry)}`)
			}
			Object.values(o).forEach(walk)
		}
		walk(decl)
		return [...found].sort()
	}

	test("Wherewithal's Shaken (scene-end) and Worn out (rest) are the shipped ones, and neither carries a value, so nothing times them", () => {
		const hits = shapes(getRuleset("core:ruleset/wherewithal@1"))
		expect(hits.some((h) => h.startsWith("Shaken") && h.endsWith("scene/scene-end"))).toBe(true)
		expect(hits.some((h) => h.startsWith("Worn out") && h.endsWith("until-removed/rest"))).toBe(true)
	})

	test("the dice-pool ruleset template ships Afraid as a scene-long condition (copied into authored rulesets)", () => {
		expect(shapes(dicePoolTemplate).some((h) => h.startsWith("Afraid") && h.endsWith("scene/scene-end"))).toBe(true)
	})

	test("Freeform, Vis Itineris, the d20 template and the diceless-pools template ship none", () => {
		expect(shapes(getRuleset("core:ruleset/freeform@1"))).toEqual([])
		expect(shapes(getRuleset(VIS_ITINERIS))).toEqual([])
		expect(shapes(d20StyleTemplate)).toEqual([])
		expect(shapes(dicelessPoolsTemplate)).toEqual([])
	})
})
