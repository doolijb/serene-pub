import { describe, expect, test } from "vitest"
import { sessionKindOf } from "./sessionKind"

describe("sessionKindOf", () => {
	test("a session made as a group is a group", () => {
		expect(sessionKindOf({ isGroup: true, characterCount: 3 })).toBe("group")
	})
	test("exactly one character is one character", () => {
		expect(sessionKindOf({ isGroup: false, characterCount: 1 })).toBe("single")
	})
	test("a session with no character is its own kind", () => {
		expect(sessionKindOf({ isGroup: false, characterCount: 0 })).toBe("none")
	})
	test("a group with no character is still a group", () => {
		expect(sessionKindOf({ isGroup: true, characterCount: 0 })).toBe("group")
	})
	test("several characters in a session not made as a group is no kind", () => {
		expect(sessionKindOf({ isGroup: false, characterCount: 2 })).toBeNull()
	})
})
