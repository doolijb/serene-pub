import { describe, expect, it } from "vitest"
import { runCardName, runCardStatus } from "./runCardWords"

describe("runCardName", () => {
	it("prefers the shown name over the label", () => {
		expect(runCardName("Time passes", "rest")).toBe("Time passes")
	})
	it("upper-cases only the first letter", () => {
		expect(runCardName("the reply", "respond")).toBe("The reply")
	})
	it("falls back to the label, spaced out, first letter only", () => {
		expect(runCardName(undefined, "adventure-look")).toBe("Adventure look")
		expect(runCardName("", "adventure_look")).toBe("Adventure look")
	})
	it("falls back to Working with neither", () => {
		expect(runCardName(undefined, undefined)).toBe("Working")
	})
})

describe("runCardStatus", () => {
	it("is empty while a row stops", () => {
		expect(runCardStatus({ status: "Nell is typing", stage: "gen", rowStops: true })).toBe("")
	})
	it("shows the status otherwise", () => {
		expect(runCardStatus({ status: "Nell is typing", stage: "gen", rowStops: false })).toBe(
			"Nell is typing"
		)
	})
	it("falls back to the stage", () => {
		expect(runCardStatus({ status: "", stage: "gen", rowStops: false })).toBe("gen")
	})
	it("is empty with neither", () => {
		expect(runCardStatus({ status: "", rowStops: false })).toBe("")
	})
})
