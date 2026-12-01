import { describe, expect, it } from "vitest"
import { CORE_EVENTS, eventIdOf, registrationKeyOf } from "@serene-pub/sdk"
import { autoAdvanceInNewShape, autoAdvanceOf, oldTurnOrderValues, turnOrderOfOldShape } from "./turnControlsMapping"

const options = [
	{ key: "round-robin", strategy: "core:task/turn-round-robin@1" },
	{ key: "by-user", strategy: "core:task/turn-user-split@1" },
	{ key: "random", strategy: "core:task/turn-random@1" },
	{ key: "narrator", strategy: "core:task/turn-narrator@1" },
	{ key: "model", strategy: "core:oracle/turn-advise@1" }
]

describe("turnOrderOfOldShape", () => {
	it("By user is its option", () => {
		expect(turnOrderOfOldShape({ rebind: "core:task/turn-user-split@1" }, options)).toEqual({ option: "by-user", manual: false })
	})
	it("Random is its option", () => {
		expect(turnOrderOfOldShape({ rebind: "core:task/turn-random@1" }, options)).toEqual({ option: "random", manual: false })
	})
	it("Narrator is its option", () => {
		expect(turnOrderOfOldShape({ rebind: "core:task/turn-narrator@1" }, options)).toEqual({ option: "narrator", manual: false })
	})
	it("the model path is the advise option", () => {
		expect(turnOrderOfOldShape({ turnMode: "model" }, options)).toEqual({ option: "model", manual: false })
	})
	it("the model path wins over a rebind beside it", () => {
		expect(turnOrderOfOldShape({ turnMode: "model", rebind: "core:task/turn-manual@1" }, options)).toEqual({
			option: "model",
			manual: false
		})
	})
	it("the model path with no advise option falls to the rebind", () => {
		expect(turnOrderOfOldShape({ turnMode: "model", rebind: "core:task/turn-manual@1" }, options.slice(0, 4))).toEqual({
			option: null,
			manual: true
		})
	})
	it("Manual is manual on the default", () => {
		expect(turnOrderOfOldShape({ rebind: "core:task/turn-manual@1" }, options)).toEqual({ option: null, manual: true })
	})
	it("turn-none is Manual", () => {
		expect(turnOrderOfOldShape({ rebind: "core:task/turn-none@1" }, options)).toEqual({ option: null, manual: true })
	})
	it("Scripted is the default, not manual", () => {
		expect(turnOrderOfOldShape({ rebind: "core:task/turn-scripted@1" }, options)).toEqual({ option: null, manual: false })
	})
	it("round robin is the default, not manual", () => {
		expect(turnOrderOfOldShape({ rebind: "core:task/turn-round-robin@1" }, options)).toEqual({ option: null, manual: false })
	})
	it("a plugin id with an option of that strategy is that option", () => {
		expect(
			turnOrderOfOldShape({ rebind: "acme:task/turn-x@1" }, [...options, { key: "acme-x", strategy: "acme:task/turn-x@1" }])
		).toEqual({ option: "acme-x", manual: false })
	})
	it("a plugin id with no option is the default", () => {
		expect(turnOrderOfOldShape({ rebind: "acme:task/turn-x@1" }, options)).toEqual({ option: null, manual: false })
	})
	it("nothing at all is the default", () => {
		expect(turnOrderOfOldShape({}, options)).toEqual({ option: null, manual: false })
		expect(turnOrderOfOldShape({ rebind: null, turnMode: "fixed" }, options)).toEqual({ option: null, manual: false })
	})
	it("a version other than @1 reads the same", () => {
		expect(turnOrderOfOldShape({ rebind: "core:task/turn-user-split@2" }, options)).toEqual({ option: "by-user", manual: false })
		expect(turnOrderOfOldShape({ rebind: "core:task/turn-manual@2" }, options)).toEqual({ option: null, manual: true })
	})
})

describe("autoAdvanceOf", () => {
	it("an old `next` or `round` is on and says how far", () => {
		expect(autoAdvanceOf("next", undefined)).toEqual({ on: true, runs: "next" })
		expect(autoAdvanceOf("round", undefined)).toEqual({ on: true, runs: "round" })
	})
	it("an old string wins over a conflicting autoAdvanceRuns", () => {
		expect(autoAdvanceOf("next", "round")).toEqual({ on: true, runs: "next" })
		expect(autoAdvanceOf("round", "next")).toEqual({ on: true, runs: "round" })
	})
	it("an old `off` is off", () => {
		expect(autoAdvanceOf("off", "round").on).toBe(false)
	})
	it("true is on and autoAdvanceRuns says how far", () => {
		expect(autoAdvanceOf(true, "next")).toEqual({ on: true, runs: "next" })
		expect(autoAdvanceOf(true, "round")).toEqual({ on: true, runs: "round" })
	})
	it("false is off", () => {
		expect(autoAdvanceOf(false, "round").on).toBe(false)
	})
	it("unset (a genre that does not declare the switch) is off", () => {
		expect(autoAdvanceOf(undefined, undefined).on).toBe(false)
		expect(autoAdvanceOf(undefined, "round").on).toBe(false)
		expect(autoAdvanceOf(null, "next").on).toBe(false)
	})
	it("anything else is off", () => {
		for (const junk of ["yes", "on", 1, 0, {}, []]) expect(autoAdvanceOf(junk, "next").on).toBe(false)
	})
	it("an old Manual turn order forces off whatever the value says", () => {
		for (const value of ["next", "round", true, "off", undefined])
			expect(autoAdvanceOf(value, "round", { manual: true }).on).toBe(false)
	})
	it("the extent is null when autoAdvanceRuns is missing or invalid", () => {
		expect(autoAdvanceOf(true, undefined)).toEqual({ on: true, runs: null })
		expect(autoAdvanceOf(true, "off")).toEqual({ on: true, runs: null })
		expect(autoAdvanceOf(true, 3)).toEqual({ on: true, runs: null })
	})
})

describe("autoAdvanceInNewShape", () => {
	const declared = { runsDeclared: true }
	it("off is false and writes no extent", () => {
		const out = autoAdvanceInNewShape({ autoAdvance: "off" }, declared)
		expect(out).toEqual({ autoAdvance: false })
		expect(out).not.toHaveProperty("autoAdvanceRuns")
	})
	it("next and round are true with that extent, over an extent already there", () => {
		expect(autoAdvanceInNewShape({ autoAdvance: "next", autoAdvanceRuns: "round" }, declared)).toEqual({
			autoAdvance: true,
			autoAdvanceRuns: "next"
		})
		expect(autoAdvanceInNewShape({ autoAdvance: "round", autoAdvanceRuns: "next" }, declared)).toEqual({
			autoAdvance: true,
			autoAdvanceRuns: "round"
		})
	})
	it("a locked wrapper locks both the switch and the extent", () => {
		expect(autoAdvanceInNewShape({ autoAdvance: { value: "round", lock: true } }, declared)).toEqual({
			autoAdvance: { value: true, lock: true },
			autoAdvanceRuns: { value: "round", lock: true }
		})
	})
	it("ask-at-start stays on the switch and the extent is plain", () => {
		expect(autoAdvanceInNewShape({ autoAdvance: { value: "next", askAtStart: true } }, declared)).toEqual({
			autoAdvance: { value: true, askAtStart: true },
			autoAdvanceRuns: "next"
		})
	})
	it("a genre that pins its extent: the pinned extent maps without writing one", () => {
		const out = autoAdvanceInNewShape({ autoAdvance: "next" }, { runsDeclared: false, pinnedRuns: "next" })
		expect(out).toEqual({ autoAdvance: true })
		expect(out).not.toHaveProperty("autoAdvanceRuns")
	})
	it("a genre that pins its extent: a different extent cannot be said", () => {
		expect(autoAdvanceInNewShape({ autoAdvance: "round" }, { runsDeclared: false, pinnedRuns: "next" })).toBeNull()
	})
	it("no old string is null", () => {
		expect(autoAdvanceInNewShape({ autoAdvance: true }, declared)).toBeNull()
		expect(autoAdvanceInNewShape({}, declared)).toBeNull()
		expect(autoAdvanceInNewShape({ autoAdvance: "yes" }, declared)).toBeNull()
	})
	it("never mutates the input and keeps other keys", () => {
		const input = { autoAdvance: { value: "round", lock: true }, other: { a: 1 }, autoAdvanceRuns: "next" }
		const snapshot = structuredClone(input)
		const out = autoAdvanceInNewShape(input, declared)
		expect(input).toEqual(snapshot)
		expect(out).toMatchObject({ other: { a: 1 } })
		expect(out).not.toBe(input)
	})
})

describe("oldTurnOrderValues", () => {
	const handle = { spec: "core:pipeline/turn-order@1" }
	const askKey = registrationKeyOf({ family: "event", event: eventIdOf(CORE_EVENTS.turnOrderAsked) }, handle.spec)
	const oldKey = registrationKeyOf({ family: "event", event: "core:event/other@1" }, handle.spec)
	const randomKey = registrationKeyOf({ family: "event", event: eventIdOf(CORE_EVENTS.turnOrderAsked) }, "core:pipeline/turn-random@1")

	it("the default option's own stored values never reach another option", () => {
		const rows = [{ key: askKey, dropped: false, values: { pool: { others: true } } }]
		expect(oldTurnOrderValues(rows, { handle, ownKey: randomKey, advise: false })).toBeNull()
	})
	it("values on an old per-event key still reach the option they belong to", () => {
		const rows = [{ key: oldKey, dropped: false, values: { pool: { others: true } } }]
		expect(oldTurnOrderValues(rows, { handle, ownKey: randomKey, advise: false })).toEqual({ pool: { others: true } })
		expect(oldTurnOrderValues(rows, { handle, ownKey: askKey, advise: false })).toEqual({ pool: { others: true } })
	})
})
