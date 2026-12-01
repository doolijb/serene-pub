import { describe, expect, test } from "vitest"
import { restoredShellState } from "./shellRestore"

const opts = { isKnownView: (k: string) => k !== "gone", maxOpenViews: 3, desktop: true }
const saved = (openViews: unknown, activeView: unknown) => JSON.stringify({ openViews, activeView })

describe("restoredShellState", () => {
	test("desktop restores the saved active view", () => {
		expect(restoredShellState(saved(["a", "b"], "b"), opts)).toEqual({ openViews: ["a", "b"], activeView: "b" })
	})
	test("below desktop the tabs return, none active", () => {
		expect(restoredShellState(saved(["a", "b"], "b"), { ...opts, desktop: false })).toEqual({
			openViews: ["a", "b"],
			activeView: null
		})
	})
	test("unknown keys are dropped", () => {
		expect(restoredShellState(saved(["a", "gone", 5, "b"], "a"), opts).openViews).toEqual(["a", "b"])
	})
	test("capped at maxOpenViews", () => {
		expect(restoredShellState(saved(["a", "b", "c", "d"], "d"), opts)).toEqual({
			openViews: ["a", "b", "c"],
			activeView: null
		})
	})
	test("an active view not among the kept keys is null", () => {
		expect(restoredShellState(saved(["a"], "gone"), opts).activeView).toBeNull()
	})
	test("null, bad JSON and a non-array are empty", () => {
		const empty = { openViews: [], activeView: null }
		expect(restoredShellState(null, opts)).toEqual(empty)
		expect(restoredShellState("{nope", opts)).toEqual(empty)
		expect(restoredShellState(saved("a", "a"), opts)).toEqual(empty)
	})
})
