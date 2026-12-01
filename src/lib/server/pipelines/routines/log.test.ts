import { describe, expect, test } from "vitest"
import { routineLineKindOf } from "./log"

describe("routineLineKindOf", () => {
	test("a line's own flag wins, in the order skipped, paused, remarked", () => {
		expect(routineLineKindOf({ skipped: true }, "halt")).toBe("skipped")
		expect(routineLineKindOf({ paused: true }, "halt")).toBe("paused")
		expect(routineLineKindOf({ remarked: true }, "halt")).toBe("remarked")
		expect(routineLineKindOf({ skipped: true, paused: true, remarked: true }, "ok")).toBe("skipped")
		expect(routineLineKindOf({ paused: true, remarked: true }, "halt")).toBe("paused")
	})
	test("without a flag the outcome reads: ok ran, cancelled stopped, anything else failed", () => {
		expect(routineLineKindOf({}, "ok")).toBe("ran")
		expect(routineLineKindOf(null, "ok")).toBe("ran")
		expect(routineLineKindOf({ name: "x" }, "cancelled")).toBe("stopped")
		expect(routineLineKindOf({}, "err")).toBe("failed")
		expect(routineLineKindOf(null, "halt")).toBe("failed")
	})
})
