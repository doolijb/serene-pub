import { describe, expect, test } from "vitest"
import { checkedLine } from "./checkedLine"

const ago = () => "just now"

describe("checkedLine", () => {
	test("no check time says nothing", () => {
		expect(checkedLine(null, undefined, ago)).toBeNull()
		expect(checkedLine(undefined, null, ago)).toBeNull()
	})
	test("the time this page first saw is only the last check", () => {
		expect(checkedLine("a", undefined, ago)).toBe("Connections last checked just now")
		expect(checkedLine("a", "a", ago)).toBe("Connections last checked just now")
	})
	test("a later time is the check this opening caused", () => {
		expect(checkedLine("b", "a", ago)).toBe("Checked when you opened this page, just now")
		expect(checkedLine("b", null, ago)).toBe("Checked when you opened this page, just now")
	})
})
