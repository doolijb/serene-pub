/**
 * `provisoValueOf`: the field a genre names for a rule, with its value in force.
 */
import { describe, expect, test } from "vitest"
import { provisoValueOf } from "$lib/server/pipelines/entities/genreProvisos"
import type { SessionGenre } from "$lib/server/pipelines/entities/sessionGenres"

const genre = (shape: Record<string, unknown>, settings?: Record<string, unknown>) =>
	({ genreId: "test:genre/x", name: "X", description: "", shape, ...(settings ? { settings } : {}) }) as unknown as SessionGenre

describe("provisoValueOf", () => {
	test("a declared proviso answers the field it names and that field's value", () => {
		const g = genre({
			fields: { hardcore: { type: "boolean" }, strict: { type: "enum" } },
			provisos: { turnKeeping: "hardcore", sheetLatitude: { player: "strict" } }
		})
		expect(provisoValueOf(g, { hardcore: true }, "turnKeeping")).toEqual({ field: "hardcore", value: true })
		expect(provisoValueOf(g, { strict: "no-edits" }, "sheetLatitude", "player")).toEqual({
			field: "strict",
			value: "no-edits"
		})
	})

	test("a named field without a value answers undefined", () => {
		const g = genre({ fields: { hardcore: { type: "boolean" } }, provisos: { turnKeeping: "hardcore" } })
		expect(provisoValueOf(g, {}, "turnKeeping")).toEqual({ field: "hardcore", value: undefined })
	})

	test("a proviso a declaring genre does not name is null, whatever its fields are spelled", () => {
		const g = genre({ fields: { keepEveryTurn: { type: "boolean" } }, provisos: {} })
		expect(provisoValueOf(g, { keepEveryTurn: true }, "turnKeeping")).toBeNull()
		expect(provisoValueOf(g, {}, "sheetLatitude", "owner")).toBeNull()
	})

	test("a genre with no provisos answers the core spelling, whatever its fields hold", () => {
		const g = genre({ fields: { keepEveryTurn: { type: "boolean" } } })
		expect(provisoValueOf(g, { keepEveryTurn: true }, "turnKeeping")).toEqual({
			field: "keepEveryTurn",
			value: true
		})
		expect(provisoValueOf(g, {}, "toolKinds")).toEqual({ field: "tools", value: undefined })
	})

	test("a per-side proviso asked without a side is null", () => {
		const g = genre({ fields: { s: { type: "enum" } }, provisos: { sheetLatitude: { owner: "s" } } })
		expect(provisoValueOf(g, { s: "all-any" }, "sheetLatitude")).toBeNull()
		expect(provisoValueOf(g, { s: "all-any" }, "sheetLatitude", "owner")).toEqual({ field: "s", value: "all-any" })
	})

	test("no genre answers the core spelling", () => {
		expect(provisoValueOf(null, { anything: 1 }, "turnKeeping")).toEqual({ field: "keepEveryTurn", value: undefined })
	})
})
