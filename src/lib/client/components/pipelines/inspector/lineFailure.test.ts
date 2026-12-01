/** `failureOfRow` keeps a row's stored connection failure only when it says something. */
import { describe, expect, test } from "vitest"
import { failureOfRow } from "./lineFailure.svelte"

describe("failureOfRow", () => {
	test("a name only", () => {
		expect(failureOfRow({ error: { connection: { name: "Local" } } })).toEqual({ name: "Local" })
	})
	test("a detail only", () => {
		expect(failureOfRow({ error: { connection: { detail: "boom" } } })).toEqual({ detail: "boom" })
	})
	test("neither", () => {
		expect(failureOfRow({ error: { connection: { model: "m", type: "t" } } })).toBeNull()
	})
	test("no error or no connection", () => {
		expect(failureOfRow({})).toBeNull()
		expect(failureOfRow({ error: {} })).toBeNull()
		expect(failureOfRow(undefined)).toBeNull()
	})
})
