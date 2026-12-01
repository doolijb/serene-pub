import { describe, expect, test } from "vitest"
import { sessionPageTitle } from "./sessionPageTitle"

describe("sessionPageTitle", () => {
	test("not found", () => expect(sessionPageTitle(true, null)).toBe("Session not found — Serene Pub"))
	test("loaded", () => expect(sessionPageTitle(false, { name: "  Harbor  " })).toBe("Harbor — Serene Pub"))
	test("blank name", () => {
		expect(sessionPageTitle(false, { name: "   " })).toBe("Untitled session — Serene Pub")
		expect(sessionPageTitle(false, { name: null })).toBe("Untitled session — Serene Pub")
	})
	test("still loading", () => expect(sessionPageTitle(false, null)).toBe("Session — Serene Pub"))
})
