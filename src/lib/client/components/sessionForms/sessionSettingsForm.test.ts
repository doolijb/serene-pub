import { describe, expect, test } from "vitest"
import {
	drawnFields,
	groupAdminFieldsOf,
	groupCadenceChoiceFieldOf,
	groupedFields,
	isLatestWrite,
	keepRunningFieldsOf,
	routineItemsOf,
	withPending
} from "./sessionSettingsForm"

describe("routine groups", () => {
	const routine = (key: string, group?: string) => ({ registrationKey: key, ...(group ? { group } : {}), fields: [] }) as never
	const keys = (items: ReturnType<typeof routineItemsOf>) =>
		items.map((i) => (i.kind === "group" ? `${i.group.key}[${i.routines.map((r) => r.registrationKey).join(",")}]` : i.routine.registrationKey))

	test("a group stands at its first routine and holds all its routines in list order", () => {
		const items = routineItemsOf({
			routines: [routine("a"), routine("b", "g"), routine("c"), routine("d", "g")],
			routineGroups: [{ key: "g", fields: [] } as never]
		})
		expect(keys(items)).toEqual(["a", "g[b,d]", "c"])
	})

	test("a routine whose group is not declared is a plain item; no groups at all changes nothing", () => {
		expect(keys(routineItemsOf({ routines: [routine("a"), routine("b", "gone")], routineGroups: [] }))).toEqual(["a", "b"])
		expect(keys(routineItemsOf({ routines: [routine("a"), routine("b")] }))).toEqual(["a", "b"])
		expect(routineItemsOf({})).toEqual([])
	})

	const gf = (field: string, reach = "admin") =>
		({ id: field, address: { kind: "routineGroup", groupKey: "g", field }, reach }) as never
	test("the cadence field is the owner's choice; every other field, in order, is the administrator's", () => {
		const fields = [gf("cadence", "owner"), gf("cadence.n"), gf("allowStacking"), gf("run")]
		expect(groupCadenceChoiceFieldOf({ fields })?.id).toBe("cadence")
		expect(groupAdminFieldsOf({ fields }).map((f) => f.id)).toEqual(["cadence.n", "allowStacking", "run"])
		expect(groupCadenceChoiceFieldOf({ fields: [gf("run")] })).toBeUndefined()
	})

	test("keep running: each of the two fields only when sent", () => {
		const idle = (field: string) => ({ id: field, address: { kind: "idleRun", field } }) as never
		const other = { id: "x", address: { kind: "genre", key: "x" } } as never
		expect(keepRunningFieldsOf({ fields: [other] })).toEqual({})
		expect(Object.keys(keepRunningFieldsOf({ fields: [idle("on")] }))).toEqual(["on"])
		const both = keepRunningFieldsOf({ fields: [other, idle("minutes"), idle("on")] })
		expect([both.on?.id, both.minutes?.id]).toEqual(["on", "minutes"])
	})
})

const genre = (key: string, value: unknown) =>
	({ id: JSON.stringify(["genre", key]), address: { kind: "genre", key }, value }) as never

describe("what is drawn while a write is in flight", () => {
	const sw = genre("autoAdvance", true)
	const runs = genre("autoAdvanceRuns", "round")
	const decls = { autoAdvanceRuns: { showIf: { field: "autoAdvance", equals: true } } }

	test("a pending value stands in for the stored one", () => {
		const pending = new Map([[(sw as { id: string }).id, false]])
		expect(withPending(sw as { id: string; value: unknown }, pending).value).toBe(false)
		expect(withPending(runs as { id: string; value: unknown }, pending).value).toBe("round")
	})

	test("a row whose showIf fails under the pending value is left out", () => {
		const pending = new Map([[(sw as { id: string }).id, false]])
		const drawn = drawnFields([sw, runs], pending, decls)
		expect(drawn.map((f) => (f.address as { key: string }).key)).toEqual(["autoAdvance"])
		expect(drawnFields([sw, runs], new Map(), decls)).toHaveLength(2)
	})

	describe("a row the server marked showIfUnmet", () => {
		const off = genre("autoAdvance", false)
		const marked = { ...(genre("autoAdvanceRuns", "round") as object), showIfUnmet: true } as never
		const keys = (fs: unknown[]) => (fs as { address: { key: string } }[]).map((f) => f.address.key)

		test("is drawn once the pending values meet its declaration's showIf", () => {
			const pending = new Map([[(off as { id: string }).id, true]])
			expect(keys(drawnFields([off, marked], pending, decls))).toEqual(["autoAdvance", "autoAdvanceRuns"])
		})

		test("stays out while the values as drawn do not meet it", () => {
			expect(keys(drawnFields([off, marked], new Map(), decls))).toEqual(["autoAdvance"])
		})

		test("with no declaration follows the server's mark", () => {
			const unmarked = genre("autoAdvanceRuns", "round")
			expect(keys(drawnFields([off, marked], new Map(), {}))).toEqual(["autoAdvance"])
			expect(keys(drawnFields([off, unmarked], new Map(), {}))).toEqual(["autoAdvance", "autoAdvanceRuns"])
		})
	})

	test("only the latest request for a field settles it", () => {
		const latest = new Map([["f", "b"]])
		expect(isLatestWrite(latest, "f", "a")).toBe(false)
		expect(isLatestWrite(latest, "f", "b")).toBe(true)
		expect(isLatestWrite(latest, "g", "b")).toBe(false)
	})
})

describe("groupedFields", () => {
	const f = (key: string, group?: string) =>
		({ id: JSON.stringify(["genre", key]), address: { kind: "genre", key }, ...(group ? { group } : {}) }) as never
	const keys = (fs: unknown[]) => (fs as { address: { key: string } }[]).map((x) => x.address.key)

	test("fields with no group first, then each group in order of first appearance", () => {
		const out = groupedFields([f("a", "Turns"), f("b"), f("c", "Time"), f("d", "Turns"), f("e"), f("g", "Time")])
		expect(keys(out.ungrouped)).toEqual(["b", "e"])
		expect(out.groups.map((g) => g.name)).toEqual(["Turns", "Time"])
		expect(keys(out.groups[0].fields)).toEqual(["a", "d"])
		expect(keys(out.groups[1].fields)).toEqual(["c", "g"])
	})

	test("a group of one setting keeps its heading", () => {
		const out = groupedFields([f("a", "Turns"), f("b"), f("c", "Time"), f("d", "Turns")])
		expect(keys(out.ungrouped)).toEqual(["b"])
		expect(out.groups.map((g) => g.name)).toEqual(["Turns", "Time"])
		expect(groupedFields([f("a", "Turns")]).groups.map((g) => g.name)).toEqual(["Turns"])
	})

	test("no fields, no groups; a group whose fields were all dropped upstream is not here", () => {
		expect(groupedFields([])).toEqual({ ungrouped: [], groups: [] })
		expect(groupedFields([f("b")]).groups).toEqual([])
	})
})
