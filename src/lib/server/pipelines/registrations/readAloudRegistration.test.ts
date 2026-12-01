/**
 * 🚧 Which registration reads aloud automatically: `readAloudOnSettleIn` is true only with a live
 * `read-aloud-on-settle` registration AND a live *Read aloud* verb registration; `readAloudRegistrationStateIn` says
 * where it is missing; the sentence pick.
 */
import { describe, expect, test } from "vitest"
import type { EffectiveRegistration } from "@serene-pub/sdk"
import {
	READ_ALOUD_ABSENT,
	readAloudAbsentSentence,
	readAloudOnSettleIn,
	readAloudRegistrationStateIn
} from "./readAloudRegistration"

const reg = (action: string, key: string, mode = "on"): EffectiveRegistration =>
	({
		key,
		mode,
		pipeline: action.split("#")[0],
		trigger: { family: "action", action }
	}) as unknown as EffectiveRegistration

const VERB = "core:spec/speak-message#read-aloud"
const SETTLE = "core:spec/speak-message#read-aloud-on-settle"

const verb = (mode = "on") => reg(VERB, "verb", mode)
const settle = (mode = "on", key = "settle") => reg(SETTLE, key, mode)

describe("readAloudOnSettleIn", () => {
	test("true only with both, live", () => {
		expect(readAloudOnSettleIn([verb(), settle()])).toBe(true)
		expect(readAloudOnSettleIn([settle(), verb()])).toBe(true)
	})

	test("an acme spec's on-settle action counts: the action key is what is found", () => {
		expect(readAloudOnSettleIn([verb(), reg("acme:spec/own#read-aloud-on-settle", "own")])).toBe(true)
	})

	test("false with the on-settle one off or absent", () => {
		expect(readAloudOnSettleIn([verb(), settle("off")])).toBe(false)
		expect(readAloudOnSettleIn([verb()])).toBe(false)
	})

	test("false with the verb absent or off", () => {
		expect(readAloudOnSettleIn([settle()])).toBe(false)
		expect(readAloudOnSettleIn([verb("off"), settle()])).toBe(false)
		expect(readAloudOnSettleIn([])).toBe(false)
	})

	test("an event registration is never an action candidate", () => {
		const ev = { key: "e", mode: "on", pipeline: "x", trigger: { family: "event", event: SETTLE } } as unknown as EffectiveRegistration
		expect(readAloudOnSettleIn([verb(), ev])).toBe(false)
	})
})

describe("readAloudRegistrationStateIn", () => {
	const lists = (effective: EffectiveRegistration[], offered = effective, defaults = offered) => ({ effective, offered, defaults })

	test("found", () => {
		expect(readAloudRegistrationStateIn(lists([verb(), settle()]))).toEqual({ state: "found" })
	})

	test("switched off by its mode", () => {
		expect(readAloudRegistrationStateIn(lists([verb(), settle("off")]))).toEqual({ state: "switchedOff", by: "mode" })
	})

	test("switched off by the session's own row: offered, not effective", () => {
		const r = readAloudRegistrationStateIn({ effective: [verb()], offered: [verb(), settle()], defaults: [verb(), settle()] })
		expect(r).toEqual({ state: "switchedOff", by: "session" })
	})

	test("switched off by the preset: only in the genre's defaults", () => {
		const r = readAloudRegistrationStateIn({ effective: [verb()], offered: [verb()], defaults: [verb(), settle()] })
		expect(r).toEqual({ state: "switchedOff", by: "preset" })
	})

	test("none when no layer has one", () => {
		expect(readAloudRegistrationStateIn(lists([verb()]))).toEqual({ state: "none" })
	})

	test("with the verb off and the on-settle one live, it is not found and not a switch-off of the on-settle one", () => {
		expect(readAloudRegistrationStateIn(lists([verb("off"), settle()]))).toEqual({ state: "switchedOff", by: "mode" })
	})
})

describe("readAloudAbsentSentence", () => {
	test("the full sentence only for an administrator when a preset left it out", () => {
		expect(readAloudAbsentSentence({ state: "switchedOff", by: "preset" }, { isAdmin: true })).toBe(READ_ALOUD_ABSENT.full)
	})

	test("the short one for everyone else and for every other state", () => {
		expect(readAloudAbsentSentence({ state: "switchedOff", by: "preset" }, { isAdmin: false })).toBe(READ_ALOUD_ABSENT.short)
		expect(readAloudAbsentSentence({ state: "switchedOff", by: "session" }, { isAdmin: true })).toBe(READ_ALOUD_ABSENT.short)
		expect(readAloudAbsentSentence({ state: "switchedOff", by: "mode" }, { isAdmin: true })).toBe(READ_ALOUD_ABSENT.short)
		expect(readAloudAbsentSentence({ state: "none" }, { isAdmin: true })).toBe(READ_ALOUD_ABSENT.short)
		expect(readAloudAbsentSentence({ state: "none" }, {})).toBe(READ_ALOUD_ABSENT.short)
	})
})
