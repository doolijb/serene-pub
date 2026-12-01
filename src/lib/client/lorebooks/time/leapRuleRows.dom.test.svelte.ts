/**
 * The leap rule's rows. ⚠ No DOM node is ever handed to `expect`.
 */
import { afterEach, describe, expect, test } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"
import LeapRuleRows from "./LeapRuleRows.svelte"
import type { StoryLeapRule } from "@serene-pub/sdk"

const MONTHS = [{ name: "Frost" }, { name: "February" }]

let app: Record<string, any> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

function draw(rule: StoryLeapRule | null) {
	const state = $state<{ rule: StoryLeapRule | null }>({ rule })
	const target = document.createElement("div")
	document.body.append(target)
	app = mount(LeapRuleRows, {
		target,
		props: {
			get rule() {
				return state.rule
			},
			set rule(v: StoryLeapRule | null) {
				state.rule = v
			},
			months: MONTHS
		}
	})
	flushSync()
	return state
}

const inputs = () =>
	[...document.body.querySelectorAll<HTMLInputElement>("input[type=number]")]
const buttons = () => [...document.body.querySelectorAll("button")]
const button = (text: string) =>
	buttons().find((b) => b.textContent?.includes(text))
const byLabel = (label: string) =>
	buttons().find((b) => b.getAttribute("aria-label") === label)
const type = async (el: HTMLInputElement, v: string) => {
	el.value = v
	el.dispatchEvent(new Event("input", { bubbles: true }))
	await tick()
}

describe("the leap rule rows", () => {
	test("no rows: only Add a leap day, no month select, and opening writes nothing", () => {
		const s = draw(null)
		expect(!!button("Add a leap day")).toBe(true)
		expect(inputs().length).toBe(0)
		expect(document.body.textContent?.includes("The month that takes the leap day")).toBe(false)
		expect(s.rule).toBeNull()
	})

	test("opening a stored rule writes nothing", () => {
		const s = draw({ every: 4, month: 2, skipEvery: 100, keepEvery: 400 })
		expect(JSON.stringify(s.rule)).toBe(
			'{"every":4,"month":2,"skipEvery":100,"keepEvery":400}'
		)
		expect(inputs().map((i) => i.value)).toEqual(["4", "100", "400"])
	})

	test("Add a leap day seeds 4 in month 1 and focuses the input", async () => {
		const s = draw(null)
		button("Add a leap day")!.click()
		await tick()
		await tick()
		expect(s.rule).toEqual({ every: 4, month: 1 })
		expect(document.activeElement === inputs()[0]).toBe(true)
		expect(document.body.textContent?.includes("The month that takes the leap day")).toBe(true)
	})

	test("Add an exception seeds double the row above, and is absent at eight rows", async () => {
		const s = draw({ every: 4, month: 1 })
		button("Add an exception")!.click()
		await tick()
		expect(s.rule).toEqual({ every: 4, month: 1, skipEvery: 8 })
		button("Add an exception")!.click()
		await tick()
		expect(s.rule).toEqual({ every: 4, month: 1, skipEvery: 8, keepEvery: 16 })
		expect(!!button("Add an exception")).toBe(true)
		button("Add an exception")!.click()
		await tick()
		expect(s.rule).toEqual({ every: 4, month: 1, skipEvery: 8, keepEvery: 16, more: [32] })
		for (let n = 5; n <= 8; n++) {
			expect(!!button("Add an exception")).toBe(true)
			button("Add an exception")!.click()
			await tick()
		}
		expect(inputs().length).toBe(8)
		expect(s.rule?.more).toEqual([32, 64, 128, 256, 512])
		expect(!!button("Add an exception")).toBe(false)
	})

	test("rows from the fourth carry their number in the input name and alternate their words", () => {
		draw({ every: 4, month: 2, skipEvery: 100, keepEvery: 400, more: [2000, 4000] })
		expect(inputs().map((i) => i.getAttribute("aria-label"))).toEqual([
			"Leap day every how many years",
			"Except every how many years",
			"Unless every how many years",
			"Row 4: except every how many years",
			"Row 5: unless every how many years"
		])
		const labels = buttons()
			.map((b) => b.getAttribute("aria-label"))
			.filter((l) => l?.startsWith("Remove"))
		expect(labels).toEqual(['Remove "unless every 4000 years"'])
		expect(document.body.textContent?.includes("except every")).toBe(true)
	})

	test("a five-row rule reads back as one sentence", () => {
		draw({ every: 4, month: 2, skipEvery: 100, keepEvery: 400, more: [2000, 4000] })
		expect(inputs().map((i) => i.value)).toEqual(["4", "100", "400", "2000", "4000"])
		expect(inputs()[4].getAttribute("aria-label")).toBe("Row 5: unless every how many years")
		expect(document.body.querySelector("[aria-live=polite]")?.textContent?.trim()).toBe(
			"A leap day in February every 4 years, except every 100 years, unless the year is also a 400th, except every 2000 years, unless the year is also a 4000th."
		)
	})

	test("only the last row has Remove, named in quotes; Remove focuses the new last input", async () => {
		const s = draw({ every: 4, month: 2, skipEvery: 100, keepEvery: 400 })
		const removes = buttons().filter((b) =>
			b.getAttribute("aria-label")?.startsWith("Remove")
		)
		expect(removes.map((b) => b.getAttribute("aria-label"))).toEqual([
			'Remove "unless every 400 years"'
		])
		removes[0].click()
		await tick()
		await tick()
		expect(s.rule).toEqual({ every: 4, month: 2, skipEvery: 100 })
		expect(document.activeElement === inputs()[1]).toBe(true)
		expect(!!byLabel('Remove "except every 100 years"')).toBe(true)
	})

	test("removing row 1 removes the leap day and focuses Add a leap day", async () => {
		const s = draw({ every: 4, month: 2 })
		expect(!!byLabel('Remove "Every 4 years"')).toBe(true)
		byLabel('Remove "Every 4 years"')!.click()
		await tick()
		await tick()
		expect(s.rule).toBeNull()
		expect(document.activeElement === button("Add a leap day")).toBe(true)
	})

	test("a value that does not divide shows its error on that row only", async () => {
		draw({ every: 4, month: 2, skipEvery: 100, keepEvery: 400 })
		await type(inputs()[2], "250")
		const flagged = inputs().map((i) => i.getAttribute("aria-invalid"))
		expect(flagged).toEqual([null, null, "true"])
		const id = inputs()[2].getAttribute("aria-describedby")!
		expect(document.getElementById(id)?.textContent?.trim()).toBe(
			"This must be a multiple of 100."
		)
	})

	test("the live sentence reads the rule, and keeps the last valid wording while a row has a problem", async () => {
		draw({ every: 4, month: 2, skipEvery: 100 })
		const live = () => document.body.querySelector("[aria-live=polite]")?.textContent?.trim()
		expect(live()).toBe("A leap day in February every 4 years, except every 100 years.")
		await type(inputs()[1], "150")
		expect(live()).toBe("A leap day in February every 4 years, except every 100 years.")
		await type(inputs()[1], "200")
		expect(live()).toBe("A leap day in February every 4 years, except every 200 years.")
	})
})
