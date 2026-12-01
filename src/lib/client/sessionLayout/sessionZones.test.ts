import { describe, expect, test } from "vitest"
import {
	SessionZones,
	rovingStep,
	rovingStop,
	switchOn,
	zoneSwitchLabels
} from "./sessionZones.svelte"
import { STAGE_MEASURE_PX } from "./tuckedSides"

const base = {
	narrow: false,
	bodyPx: 1400,
	leftPx: 300,
	rightPx: 300,
	gapPx: 16
}

describe("switchOn", () => {
	test("narrow is always on", () => {
		expect(switchOn({ ...base, narrow: true, bodyPx: 0 })).toBe(true)
	})
	test("wide enough is off", () => {
		expect(switchOn(base)).toBe(false)
	})
	test("too narrow is on", () => {
		expect(switchOn({ ...base, bodyPx: 900 })).toBe(true)
	})
	test("unmeasured on a desktop is off", () => {
		expect(switchOn({ ...base, bodyPx: 0 })).toBe(false)
	})
	test("no sides is off on a desktop", () => {
		expect(switchOn({ ...base, bodyPx: 300, leftPx: 0, rightPx: 0 })).toBe(
			false
		)
	})
})

describe("switchOn — a 1px wobble cannot flip it", () => {
	const edge = 300 + 300 + 32 + STAGE_MEASURE_PX
	/** Feeds each width in turn, passing the answer before as `wasOn`. */
	const walk = (widths: number[]) => {
		let was: boolean | undefined
		return widths.map((bodyPx) => (was = switchOn({ ...base, bodyPx, wasOn: was })))
	}
	test("going down: kept off at -1, on at -9", () => {
		expect(walk([edge + 20, edge - 1])).toEqual([false, false])
		expect(walk([edge + 20, edge - 1, edge - 9])).toEqual([false, false, true])
	})
	test("going up: kept on at +1, off at +8", () => {
		expect(walk([edge - 20, edge + 1])).toEqual([true, true])
		expect(walk([edge - 20, edge + 1, edge + 8])).toEqual([true, true, false])
	})
	test("no previous answer is exact", () => {
		expect(switchOn({ ...base, bodyPx: edge - 1 })).toBe(true)
		expect(switchOn({ ...base, bodyPx: edge })).toBe(false)
	})
})

describe("SessionZones", () => {
	const all = ["left", "middle", "right"] as const
	test("on opens at opening", () => {
		const z = new SessionZones()
		z.publish({ switchOn: true, available: all, opening: "middle" })
		expect(z.shown).toBe("middle")
		expect(z.available).toEqual(["left", "middle", "right"])
	})
	test("a choice survives a re-publish", () => {
		const z = new SessionZones()
		z.publish({ switchOn: true, available: all, opening: "middle" })
		z.show("right")
		z.publish({ switchOn: true, available: all, opening: "middle" })
		expect(z.shown).toBe("right")
	})
	test("shown removed from available falls to opening", () => {
		const z = new SessionZones()
		z.publish({ switchOn: true, available: all, opening: "middle" })
		z.show("right")
		z.publish({
			switchOn: true,
			available: ["left", "middle"],
			opening: "middle"
		})
		expect(z.shown).toBe("middle")
	})
	test("opening unavailable falls to the first available", () => {
		const z = new SessionZones()
		z.publish({
			switchOn: true,
			available: ["left", "right"],
			opening: "middle"
		})
		expect(z.shown).toBe("left")
	})
	test("off clears shown", () => {
		const z = new SessionZones()
		z.publish({ switchOn: true, available: all, opening: "middle" })
		z.publish({ switchOn: false, available: all, opening: "middle" })
		expect(z.shown).toBeNull()
		expect(z.switchOn).toBe(false)
	})
	test("show ignored when off or unavailable", () => {
		const z = new SessionZones()
		z.publish({ switchOn: false, available: all, opening: "middle" })
		z.show("left")
		expect(z.shown).toBeNull()
		z.publish({
			switchOn: true,
			available: ["middle", "right"],
			opening: "middle"
		})
		z.show("left")
		expect(z.shown).toBe("middle")
	})
	test("one available zone: the switch is off", () => {
		const z = new SessionZones()
		z.publish({ switchOn: true, available: ["middle"], opening: "middle" })
		expect(z.switchOn).toBe(false)
		expect(z.shown).toBeNull()
	})
	test("reset", () => {
		const z = new SessionZones()
		z.publish({ switchOn: true, available: all, opening: "middle" })
		z.reset()
		expect([z.switchOn, z.available.length, z.shown]).toEqual([
			false,
			0,
			null
		])
	})
	test("the same labels twice write once; reset clears them", () => {
		const z = new SessionZones()
		const mk = () => ({
			left: { label: "Cast", title: "Cast" },
			middle: { label: "Story", title: "Story" }
		})
		z.publish({
			switchOn: true,
			available: all,
			opening: "middle",
			labels: mk()
		})
		const first = z.labels
		z.publish({
			switchOn: true,
			available: all,
			opening: "middle",
			labels: mk()
		})
		expect(z.labels).toBe(first)
		z.publish({
			switchOn: true,
			available: all,
			opening: "middle",
			labels: { ...mk(), middle: { label: "Tale", title: "Tale" } }
		})
		expect(z.labels).not.toBe(first)
		expect(z.labels.middle?.label).toBe("Tale")
		z.reset()
		expect(z.labels).toEqual({})
	})
})

describe("zoneSwitchLabels", () => {
	const tab = (instanceId: string) => ({ instanceId })
	const title = (id: string) =>
		({ a: "Cast", b: "Notes", c: "Story", d: "World", e: "  ", f: "cast" })[
			id
		] ?? id
	const none = { left: [], middle: [], right: [] }

	test("the first tab of the top panel; the title lists every tab, top panel first", () => {
		const out = zoneSwitchLabels(
			{
				...none,
				left: [{ tabs: [tab("a"), tab("b")] }, { tabs: [tab("d")] }],
				middle: [{ tabs: [tab("c")] }]
			},
			title
		)
		expect(out.left).toEqual({
			label: "Cast",
			title: "Cast · Notes · World"
		})
		expect(out.middle).toEqual({ label: "Story", title: "Story" })
	})
	test("a zone with no panel has no entry", () => {
		const out = zoneSwitchLabels(
			{ ...none, middle: [{ tabs: [tab("c")] }] },
			title
		)
		expect(Object.keys(out)).toEqual(["middle"])
	})
	test("two zones reading alike read their position words; a third keeps its title", () => {
		const out = zoneSwitchLabels(
			{
				left: [{ tabs: [tab("a")] }],
				middle: [{ tabs: [tab("c")] }],
				right: [{ tabs: [tab("f")] }]
			},
			title
		)
		expect(out.left).toEqual({ label: "Left", title: "Cast" })
		expect(out.right).toEqual({ label: "Right", title: "cast" })
		expect(out.middle).toEqual({ label: "Story", title: "Story" })
	})
	test("a blank title falls back to the position word", () => {
		const out = zoneSwitchLabels(
			{ ...none, right: [{ tabs: [tab("e")] }] },
			title
		)
		expect(out.right?.label).toBe("Right")
	})
})

describe("roving", () => {
	test("rovingStep wraps and jumps", () => {
		expect(rovingStep("ArrowRight", 2, 3)).toBe(0)
		expect(rovingStep("ArrowLeft", 0, 3)).toBe(2)
		expect(rovingStep("ArrowDown", 0, 3)).toBe(1)
		expect(rovingStep("ArrowUp", 1, 3)).toBe(0)
		expect(rovingStep("Home", 2, 3)).toBe(0)
		expect(rovingStep("End", 0, 3)).toBe(2)
		expect(rovingStep("Tab", 0, 3)).toBeNull()
		expect(rovingStep("ArrowRight", 0, 0)).toBeNull()
	})
	test("rovingStop clamps", () => {
		expect(rovingStop(undefined, 3)).toBe(0)
		expect(rovingStop(5, 3)).toBe(2)
		expect(rovingStop(-1, 3)).toBe(0)
		expect(rovingStop(1, 0)).toBe(0)
	})
})
