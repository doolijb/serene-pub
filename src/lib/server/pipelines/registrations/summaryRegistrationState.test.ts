/**
 * 🚧 `summaryRegistrationStateIn` (CP6): found, switched off (by mode, by the session, by the preset) or none, and the
 * sentence a reader gets for each.
 */
import { describe, expect, test } from "vitest"
import type { EffectiveRegistration } from "@serene-pub/sdk"
import { SUMMARIZER_OFF, summarizerOffSentence, summaryRegistrationStateIn } from "./summaryRegistration"

const reg = (action: string, key: string, mode?: string): EffectiveRegistration =>
	({
		key,
		...(mode ? { mode } : {}),
		pipeline: action.split("#")[0],
		trigger: { family: "action", action }
	}) as unknown as EffectiveRegistration

const WORLD = "core:spec/summarize-world#summarize-world"
const CLOSE_OUT = "core:spec/summarize-scene#close-out"
const RULES_WORLD = "core:spec/rules-action#summarize-world"
const none: readonly EffectiveRegistration[] = []

describe("summaryRegistrationStateIn", () => {
	test("a live candidate in effective is found, whatever the other layers hold", () => {
		const r = reg(WORLD, "k")
		const s = summaryRegistrationStateIn({ effective: [r], offered: [r], defaults: [r] }, "world")
		expect(s).toMatchObject({ state: "found", found: { key: "k", spec: "core:spec/summarize-world" } })
	})

	test("mode off in effective is switched off by mode; a live one beside it is found", () => {
		const off = reg(WORLD, "off", "off")
		expect(summaryRegistrationStateIn({ effective: [off], offered: [off], defaults: [off] }, "world")).toEqual({
			state: "switchedOff",
			by: "mode"
		})
		const live = reg("acme:spec/own#summarize-world", "live")
		expect(summaryRegistrationStateIn({ effective: [off, live], offered: none, defaults: none }, "world")).toMatchObject({
			state: "found",
			found: { key: "live" }
		})
	})

	test("absent from effective but offered: by the session; only in the defaults: by the preset", () => {
		const r = reg(WORLD, "k")
		expect(summaryRegistrationStateIn({ effective: none, offered: [r], defaults: [r] }, "world")).toEqual({
			state: "switchedOff",
			by: "session"
		})
		expect(summaryRegistrationStateIn({ effective: none, offered: none, defaults: [r] }, "world")).toEqual({
			state: "switchedOff",
			by: "preset"
		})
	})

	test("no candidate anywhere, another kind, or a rules action only: none", () => {
		expect(summaryRegistrationStateIn({ effective: none, offered: none, defaults: none }, "world")).toEqual({ state: "none" })
		const other = reg("core:spec/summarize-character#summarize-character", "c")
		expect(summaryRegistrationStateIn({ effective: [other], offered: [other], defaults: [other] }, "world")).toEqual({
			state: "none"
		})
		const rules = reg(RULES_WORLD, "r")
		expect(summaryRegistrationStateIn({ effective: [rules], offered: [rules], defaults: [rules] }, "world")).toEqual({
			state: "none"
		})
	})

	test("close-out: an off one is switched off by mode, not found and not none", () => {
		const off = reg(CLOSE_OUT, "co", "off")
		expect(summaryRegistrationStateIn({ effective: [off], offered: [off], defaults: [off] }, "close-out")).toEqual({
			state: "switchedOff",
			by: "mode"
		})
		const live = reg(CLOSE_OUT, "co")
		expect(summaryRegistrationStateIn({ effective: [live], offered: [live], defaults: [live] }, "close-out").state).toBe("found")
	})
})

describe("summarizerOffSentence", () => {
	test("the full sentence only for an administrator when a preset switched it off", () => {
		for (const kind of ["scene", "world", "character", "close-out"] as const) {
			expect(summarizerOffSentence(kind, "preset", { isAdmin: true })).toBe(SUMMARIZER_OFF.full[kind])
			for (const by of ["mode", "session"] as const)
				expect(summarizerOffSentence(kind, by, { isAdmin: true })).toBe(SUMMARIZER_OFF.short[kind])
			expect(summarizerOffSentence(kind, "preset", { isAdmin: false })).toBe(SUMMARIZER_OFF.short[kind])
			expect(summarizerOffSentence(kind, "preset", {})).toBe(SUMMARIZER_OFF.short[kind])
			expect(SUMMARIZER_OFF.full[kind].startsWith(SUMMARIZER_OFF.short[kind])).toBe(true)
		}
	})
})
