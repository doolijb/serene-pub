import { describe, expect, it } from "vitest"
import { PRESET_STATUS_ORDER, presetDeletion, presetStatus, visibleSettingRows } from "./presetsAdmin"

const base = { id: 1, name: "Chat", genreId: "core:chat", enabled: true, isDefault: false, isImmutable: false }

describe("presetStatus", () => {
	it("puts an unavailable binding before hidden and available", () => {
		expect(presetStatus({ ...base, staleBindings: [{ event: "e", bound: "x", reason: "gone", fallbackSpec: null }] })).toBe("stale")
		expect(presetStatus({ ...base, danglingVariableLayouts: [{ variableId: "core:var/characters@1", reference: "gone/x@1" }] })).toBe("layouts")
		expect(
			presetStatus({
				...base,
				enabled: false,
				staleBindings: [{ event: "e", bound: "x", reason: "gone", fallbackSpec: null }],
				danglingVariableLayouts: [{ variableId: "v", reference: "r" }]
			})
		).toBe("stale")
		expect(
			presetStatus({ ...base, enabled: false, danglingVariableLayouts: [{ variableId: "v", reference: "r" }] })
		).toBe("layouts")
		expect(PRESET_STATUS_ORDER.indexOf("layouts")).toBeGreaterThan(PRESET_STATUS_ORDER.indexOf("stale"))
		expect(PRESET_STATUS_ORDER.indexOf("layouts")).toBeLessThan(PRESET_STATUS_ORDER.indexOf("hidden"))
		expect(presetStatus({ ...base, enabled: false })).toBe("hidden")
		expect(presetStatus(base)).toBe("available")
	})
})

describe("presetDeletion", () => {
	it("keeps built-ins and names the default a delete releases", () => {
		const d = presetDeletion(
			[
				{ ...base, isImmutable: true },
				{ ...base, id: 2, name: "Mine", isDefault: true }
			],
			() => "Chat"
		)
		expect(d.objects).toEqual([
			{ label: "Mine", related: [{ label: "No longer the default for", items: ["Chat"] }] }
		])
		expect(d.summary).toContain("keep running")
	})
})

describe("visibleSettingRows", () => {
	const sw = { key: "autoAdvance", declared: false }
	const extent = { key: "autoAdvanceExtent", declared: "round", showIf: { field: "autoAdvance", equals: true } }
	const keys = (rows: { key: string }[]) => rows.map((r) => r.key)

	it("hides the extent row while the switch is off and shows it when on", () => {
		expect(keys(visibleSettingRows([sw, extent], () => null))).toEqual(["autoAdvance"])
		expect(keys(visibleSettingRows([{ ...sw, genre: { value: true } }, extent], () => null))).toEqual(["autoAdvance", "autoAdvanceExtent"])
	})

	it("this preset's draft wins over the genre's value", () => {
		const genreOn = { ...sw, genre: { value: true } }
		const draft = (k: string) => (k === "autoAdvance" ? { value: false } : null)
		expect(keys(visibleSettingRows([genreOn, extent], draft))).toEqual(["autoAdvance"])
		const genreOff = { ...sw, genre: { value: false } }
		expect(keys(visibleSettingRows([genreOff, extent], (k) => (k === "autoAdvance" ? { value: true } : null)))).toEqual([
			"autoAdvance",
			"autoAdvanceExtent"
		])
	})

	it("a row with no showIf is always drawn", () => {
		expect(keys(visibleSettingRows([sw], () => null))).toEqual(["autoAdvance"])
	})
})
