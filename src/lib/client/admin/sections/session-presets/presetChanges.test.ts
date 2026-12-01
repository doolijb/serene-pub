/**
 * 🚧 A preset's changes, edited (PLAN-layering §4, R2, A5, A8; lane 7): each
 * edit is a new changes object — a genre default's fields a `change`, its
 * cadence options a re-registration under the same key, drop and restore,
 * a registration added under its derived key, and a `when` built only from
 * a derived property.
 */
import { describe, expect, test } from "vitest"
import { everyNTurns, registrationKeyOf, coreEvents, eventIdOf } from "@serene-pub/sdk"
import {
	addRegistration,
	conditionOf,
	conditionWords,
	dropKey,
	effectiveGroupsOf,
	effectiveOf,
	forSave,
	inWords,
	orderMembers,
	pickedOf,
	placeInGroup,
	restoreKey,
	setCadenceOptions,
	setField,
	setGroupCadenceOptions,
	setGroupField,
	type Reg
} from "./presetChanges"

const SWEEP_TRIGGER = { family: "routine", cadence: everyNTurns({ n: 5 }) }
const SWEEP_KEY = registrationKeyOf(SWEEP_TRIGGER as never, "core:spec/story-sweep")
const REPLY_TRIGGER = { family: "event", event: eventIdOf(coreEvents.messageRespond) }

const DEFAULTS: Reg[] = [
	{
		key: SWEEP_KEY,
		trigger: SWEEP_TRIGGER as never,
		pipeline: "core:spec/story-sweep",
		pipelineName: "Look back over the story",
		mode: "full",
		origin: "genre"
	},
	{
		key: "message-respond→story-respond",
		trigger: { family: "event", event: "core:event/message-respond@1" },
		pipeline: "core:spec/story-respond",
		pipelineName: "Reply",
		origin: "genre"
	}
]

describe("a preset's changes", () => {
	test("a genre default's mode is a change; clearing it leaves nothing", () => {
		const c = setField({}, SWEEP_KEY, "mode", "review")
		expect(c).toEqual({ change: [{ key: SWEEP_KEY, mode: "review" }] })
		const eff = effectiveOf(DEFAULTS, c)
		expect(eff.find((r) => r.key === SWEEP_KEY)).toMatchObject({ mode: "review", standing: "changed" })
		expect(setField(c, SWEEP_KEY, "mode", undefined)).toEqual({})
	})

	test("a default's cadence options re-register it under the same key, its change folded in", () => {
		const changed = setField({}, SWEEP_KEY, "mode", "review")
		const c = setCadenceOptions(changed, DEFAULTS, SWEEP_KEY, { n: 10 })
		expect(c.change).toBeUndefined()
		expect(c.register).toHaveLength(1)
		expect(c.register![0]).toMatchObject({
			key: SWEEP_KEY,
			mode: "review",
			trigger: { family: "routine", cadence: { id: SWEEP_TRIGGER.cadence.id, options: { n: 10 } } }
		})
		const eff = effectiveOf(DEFAULTS, c)
		expect(eff.filter((r) => r.key === SWEEP_KEY)).toHaveLength(1)
		expect(eff.find((r) => r.key === SWEEP_KEY)?.standing).toBe("changed")
	})

	test("drop and restore a default; remove one the preset added", () => {
		const dropped = dropKey({}, DEFAULTS, SWEEP_KEY)
		expect(dropped).toEqual({ drop: [SWEEP_KEY] })
		expect(effectiveOf(DEFAULTS, dropped).some((r) => r.key === SWEEP_KEY)).toBe(false)
		expect(restoreKey(dropped, SWEEP_KEY)).toEqual({})
		const { changes, key } = addRegistration({}, REPLY_TRIGGER, "acme:spec/combat-reply", { pipelineName: "Combat reply" })
		expect(key).toBe(registrationKeyOf(REPLY_TRIGGER as never, "acme:spec/combat-reply"))
		expect(effectiveOf(DEFAULTS, changes).find((r) => r.key === key)?.pipelineName).toBe("Combat reply")
		expect(dropKey(changes, DEFAULTS, key)).toEqual({})
	})

	test("what is saved carries no editor-only names", () => {
		const { changes } = addRegistration({}, REPLY_TRIGGER, "acme:spec/combat-reply", { pipelineName: "Combat reply" })
		expect(JSON.stringify(forSave(changes))).not.toContain("pipelineName")
	})
})

describe("a when, built from derived properties (A5)", () => {
	const props = [
		{ name: "world.inCombat", path: "state.world.inCombat", type: "boolean" as const },
		{ name: "world.weather", path: "state.world.weather", type: "enum" as const, members: ["clear", "storm"] },
		{ name: "cast.any.hp", path: "state.cast.byId.*.hp", type: "number" as const }
	]

	test("each comparison stores the property's path", () => {
		expect(conditionOf({ prop: props[0]!, comparison: "on" })).toEqual({ on: "state.world.inCombat", truthy: true })
		expect(conditionOf({ prop: props[0]!, comparison: "off" })).toEqual({ not: { on: "state.world.inCombat", truthy: true } })
		expect(conditionOf({ prop: props[1]!, comparison: "is", value: "storm" })).toEqual({
			on: "state.world.weather",
			equals: "storm"
		})
		expect(conditionOf({ prop: props[2]!, comparison: "gt", value: 0 })).toEqual({ on: "state.cast.byId.*.hp", gt: 0 })
	})

	test("a stored when reads back, and in words", () => {
		const w = conditionOf({ prop: props[1]!, comparison: "isNot", value: "storm" })
		expect(pickedOf(w, props)).toMatchObject({ comparison: "isNot", value: "storm" })
		expect(conditionWords(w, props)).toBe("the world · weather is not storm")
		expect(conditionWords(undefined, props)).toBe("Always")
		expect(conditionWords({ all: [w, w] }, props)).toBe("A condition this editor cannot show")
	})

	test("an `in` condition reads in words, events by display name", () => {
		const when = { in: ["core:event/message-respond@1", "core:event/message-offered@1"], on: "event.asked" }
		const words = conditionWords(when, props)
		expect(words).toMatch(/^event · asked is one of /)
		expect(words).not.toContain("core:event/")
		expect(words).not.toContain("{")
		expect(inWords({ equals: 1, on: "x" }, props)).toBeNull()
	})
})

describe("a preset's routine groups", () => {
	const CADENCE = everyNTurns({ n: 3 })
	const GENRE_GROUPS = [{ key: "sweeps", cadence: CADENCE, label: "Sweeps", run: "sequential" }]

	test("tidy keeps routine groups; a save always states them whole", () => {
		expect(forSave({})).toEqual({ groups: [], changeGroups: [] })
		const c = setGroupField({}, "sweeps", "allowStacking", true)
		expect(c).toEqual({ changeGroups: [{ key: "sweeps", allowStacking: true }] })
		expect(forSave(c)).toEqual({ groups: [], changeGroups: [{ key: "sweeps", allowStacking: true }] })
		const own = { groups: [{ key: "mine", cadence: CADENCE }] }
		expect(forSave(own)).toEqual({ groups: own.groups, changeGroups: [] })
	})

	test("placing a routine sets its group, and clearing removes the change", () => {
		const c = placeInGroup({}, SWEEP_KEY, "sweeps")
		expect(c).toEqual({ change: [{ key: SWEEP_KEY, group: "sweeps" }] })
		expect(effectiveOf(DEFAULTS, c).find((r) => r.key === SWEEP_KEY)?.group).toBe("sweeps")
		expect(placeInGroup(c, SWEEP_KEY, undefined)).toEqual({})
	})

	test("each routine group is marked where it stands", () => {
		const own = { key: "mine", cadence: CADENCE }
		expect(effectiveGroupsOf(GENRE_GROUPS, {}).map((g) => g.standing)).toEqual(["genre"])
		expect(effectiveGroupsOf(GENRE_GROUPS, { changeGroups: [{ key: "sweeps", run: "parallel" }] })[0]).toMatchObject({
			standing: "changed",
			run: "parallel"
		})
		expect(effectiveGroupsOf(GENRE_GROUPS, { groups: [{ ...GENRE_GROUPS[0]!, label: "Mine" }] })[0]).toMatchObject({
			standing: "changed",
			origin: "preset"
		})
		const both = effectiveGroupsOf(GENRE_GROUPS, { groups: [own] })
		expect(both.map((g) => [g.key, g.standing])).toEqual([
			["mine", "preset"],
			["sweeps", "genre"]
		])
	})

	test("a field is the preset's own declaration's, else a change of the genre's routine group", () => {
		const own = { groups: [{ key: "mine", cadence: CADENCE }] }
		expect(setGroupField(own, "mine", "run", "parallel").groups).toEqual([{ key: "mine", cadence: CADENCE, run: "parallel" }])
		expect(setGroupField(own, "mine", "run", "parallel").changeGroups).toBeUndefined()
		const changed = setGroupField({}, "sweeps", "caps", { maxRunsInRow: 2 })
		expect(changed.changeGroups).toEqual([{ key: "sweeps", caps: { maxRunsInRow: 2 } }])
		expect(setGroupField(changed, "sweeps", "caps", undefined)).toEqual({})
	})

	test("a routine group's cadence options: its own, or a change naming the cadence", () => {
		const own = setGroupCadenceOptions({ groups: [{ key: "mine", cadence: CADENCE }] }, { key: "mine", cadence: CADENCE }, { n: 9 })
		expect(own.groups).toEqual([{ key: "mine", cadence: { id: CADENCE.id, options: { n: 9 } } }])
		const changed = setGroupCadenceOptions({}, { key: "sweeps", cadence: CADENCE }, { n: 7 })
		expect(changed.changeGroups).toEqual([{ key: "sweeps", cadence: { id: CADENCE.id, options: { n: 7 } } }])
		expect(effectiveGroupsOf(GENRE_GROUPS, changed)[0]?.cadence.options).toEqual({ n: 7 })
	})

	test("members are ordered 10 apart in the order given", () => {
		const c = orderMembers({}, ["a", "b", "c"])
		expect(c.change).toEqual([
			{ key: "a", order: 0 },
			{ key: "b", order: 10 },
			{ key: "c", order: 20 }
		])
	})
})
