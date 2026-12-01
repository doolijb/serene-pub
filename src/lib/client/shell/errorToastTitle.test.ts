import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { ERROR_TITLES, GENERIC_ERROR_TITLE, errorToastTitle } from "./errorToastTitle"

const EVENTS = [
	"scenes:list:error",
	"scenes:scenedMessageIds:error",
	"state:ledger:error",
	"state:proposals:error",
	"state:get:error",
	"scenes:cues:error",
	"attachments:readers:error",
	"attachments:list:error",
	"characters:update:error"
]

describe("errorToastTitle", () => {
	test.each(EVENTS)("%s gets the generic title, none of its own words", (event) => {
		const title = errorToastTitle(event)
		expect(title).toBe(GENERIC_ERROR_TITLE)
		expect(title).not.toContain("failed")
		for (const word of event.split(":")) expect(title.toLowerCase()).not.toContain(word.toLowerCase())
	})
	test("each listed event keeps its title", () => {
		for (const [event, title] of Object.entries(ERROR_TITLES)) expect(errorToastTitle(event)).toBe(title)
	})
	test("Layout builds no title from an event name", () => {
		const layout = readFileSync(resolve(process.cwd(), "src/lib/client/components/Layout.svelte"), "utf8")
		expect(layout).not.toContain("humanizeErrorEvent")
		expect(layout).toContain("errorToastTitle(event)")
	})
})
