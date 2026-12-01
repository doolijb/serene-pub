/**
 * The shared story date field: one behaviour for every date typed in a book.
 *
 * ⚠ No DOM node is ever handed to `expect`: booleans, strings and plain data.
 */
import { afterEach, describe, expect, test } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"
import type { StoryCalendar, StoryClock } from "$lib/shared/lorebooks/storyDate"
import { NEEDS_YEAR_SENTENCE } from "$lib/shared/lorebooks/storyDateField"
import StoryDateField from "./StoryDateField.svelte"

const CALENDAR = {
	months: Array.from({ length: 12 }, (_, i) => ({
		name: `Month${i + 1}`,
		days: 30
	}))
} as unknown as StoryCalendar

let app: Record<string, any> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

interface Host {
	value: StoryClock | null
	problem: string | null
	start: StoryClock | null
}

function draw(extra: Record<string, unknown> = {}, initial: StoryClock | null = null) {
	const { start = null, ...rest } = extra as { start?: StoryClock | null }
	const host = $state<Host>({ value: initial, problem: null, start })
	const target = document.createElement("div")
	document.body.append(target)
	app = mount(StoryDateField, {
		target,
		props: {
			get value() {
				return host.value
			},
			set value(v: StoryClock | null) {
				host.value = v
			},
			get problem() {
				return host.problem
			},
			set problem(v: string | null) {
				host.problem = v
			},
			get start() {
				return host.start
			},
			calendar: null,
			legend: "A date",
			...rest
		}
	})
	flushSync()
	return host
}

const part = (name: string) =>
	document.body.querySelector<HTMLInputElement>(`input[id$="-${name}"]`)
const type = async (name: string, text: string) => {
	const input = part(name)!
	input.value = text
	input.dispatchEvent(new Event("input", { bubbles: true }))
	await tick()
}
const alertText = () =>
	document.body.querySelector("[role=alert]")?.textContent?.trim() ?? null
const invalidParts = () =>
	[...document.body.querySelectorAll("[aria-invalid=true]")].map((n) =>
		n.id.replace(/^.*-/, "")
	)

describe("the story date field", () => {
	test("empty and untouched shows no error, and problem is the needs-year sentence", () => {
		const host = draw()
		expect(alertText()).toBeNull()
		expect(host.problem).toBe(NEEDS_YEAR_SENTENCE)
		expect(host.value).toBeNull()
	})

	test("typing a year writes value", async () => {
		const host = draw()
		await type("year", "12")
		expect(host.value).toEqual({
			year: 12,
			month: null,
			day: null,
			hour: null,
			minute: null
		})
		expect(host.problem).toBeNull()
	})

	test("emptying the year keeps value and says a date needs a year, on Year only", async () => {
		const host = draw()
		await type("year", "12")
		await type("year", "")
		expect(host.value?.year).toBe(12)
		expect(host.problem).toBe(NEEDS_YEAR_SENTENCE)
		expect(alertText()).toBe(NEEDS_YEAR_SENTENCE)
		expect(invalidParts()).toEqual(["year"])
		expect(part("year")!.getAttribute("aria-describedby")).toBe(
			document.body.querySelector("[role=alert]")!.id
		)
	})

	test("Day and Hour are absent until a month is set, Minute until an hour", async () => {
		draw({ parts: "clock" })
		expect(part("day")).toBeNull()
		expect(part("hour")).toBeNull()
		expect(part("minute")).toBeNull()
		await type("month", "2")
		expect(part("hour") !== null).toBe(true)
		expect(part("minute")).toBeNull()
		await type("hour", "9")
		expect(part("day") !== null).toBe(true)
		expect(part("minute") !== null).toBe(true)
		expect(document.body.querySelectorAll("[disabled]").length).toBe(0)
	})

	test("a date-only field draws no Hour or Minute", () => {
		draw()
		expect(part("hour")).toBeNull()
		expect(part("minute")).toBeNull()
	})

	test("a calendar draws a Month select with a No month row and the month names", async () => {
		draw({ calendar: CALENDAR })
		expect(part("month")).toBeNull()
		const trigger = document.body.querySelector<HTMLElement>(
			"[data-scope=combobox][data-part=trigger]"
		)!
		trigger.click()
		await tick()
		const rows = [...document.body.querySelectorAll("[role=option]")].map(
			(n) => n.textContent?.trim()
		)
		expect(rows[0]).toBe("No month")
		expect(rows).toContain("Month1")
		expect(rows.length).toBe(13)
	})

	test("an out-of-range month marks only Month invalid", async () => {
		const host = draw({ calendar: null })
		await type("year", "1")
		await type("month", "13")
		expect(host.problem).toBeNull()
		unmount(app!)
		document.body.innerHTML = ""
		draw(
			{ calendar: { ...CALENDAR, months: CALENDAR.months.slice(0, 3) } },
			{ year: 1, month: 5, day: null }
		)
		await tick()
		expect(alertText()).toContain("no month 5")
		expect(invalidParts().includes("year")).toBe(false)
		expect(invalidParts().includes("day")).toBe(false)
	})

	test("an hour out of range marks only Hour", async () => {
		draw({ parts: "clock" })
		await type("year", "1")
		await type("month", "1")
		await type("hour", "24")
		expect(invalidParts()).toEqual(["hour"])
	})

	test("extraProblem shows when the field has none", () => {
		draw({ extraProblem: "That date is taken." }, { year: 4, month: null, day: null })
		expect(alertText()).toBe("That date is taken.")
		expect(invalidParts()).toEqual([])
	})

	test("the reads line spells the date", () => {
		draw({ reads: true }, { year: 4, month: null, day: null })
		const text = document.body.querySelector("[data-story-date-reads]")?.textContent
		expect(text).toContain("Reads as")
		expect(text).toContain("4")
	})

	test("Enter calls onenter", async () => {
		let calls = 0
		draw({ onenter: () => (calls += 1) })
		const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
		part("year")!.dispatchEvent(event)
		expect(calls).toBe(1)
		expect(event.defaultPrevented).toBe(true)
	})

	test("describedBy is appended beside the field's own error id", async () => {
		draw({ describedBy: "host-hint" })
		expect(part("year")!.getAttribute("aria-describedby")).toBe("host-hint")
		await type("year", "1")
		await type("year", "")
		const alertId = document.body.querySelector("[role=alert]")!.id
		expect(part("year")!.getAttribute("aria-describedby")).toBe(`${alertId} host-hint`)
	})

	test("a new start after the person typed leaves the draft alone", async () => {
		const host = draw({ start: { year: 7, month: null, day: null } })
		await type("year", "9")
		host.start = { year: 20, month: null, day: null }
		await tick()
		expect(part("year")!.value).toBe("9")
		expect(host.value?.year).toBe(9)
	})

	test("No month draws no Hour or Minute; they come back with a month", async () => {
		const host = draw({ parts: "clock" })
		await type("year", "3")
		await type("month", "2")
		await type("hour", "9")
		await type("minute", "5")
		await type("month", "")
		expect(part("hour")).toBeNull()
		expect(part("minute")).toBeNull()
		expect(host.value).toMatchObject({ month: null, hour: null, minute: null })
		await type("month", "4")
		expect(part("hour")!.value).toBe("9")
		expect(part("minute")!.value).toBe("5")
	})

	test("the Month select and parts carry the wrap-whole-parts rule", () => {
		draw({ calendar: CALENDAR, parts: "clock" })
		const parts = document.body.querySelector("[data-story-date-parts]")!
		expect(parts.className).toContain("flex-wrap")
		expect(parts.parentElement!.className).not.toContain("@container")
		expect(
			[...parts.children].every((c) => c.className.includes("shrink-0"))
		).toBe(true)
		const month = parts.querySelector<HTMLElement>("[data-story-date-month]")!
		expect(month.style.minWidth).toBe("12ch")
	})

	test("the Month part's label and control are the number parts' size, weight, gap and height", () => {
		draw({ calendar: CALENDAR })
		const tokens = (el: Element | null) =>
			(el?.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)
		const year = part("year")!
		const yearLabel = document.body.querySelector(`label[for="${year.id}"]`)
		const root = document.body.querySelector(
			"[data-story-date-month] [data-scope=combobox][data-part=root]"
		)
		const label = document.body.querySelector(
			"[data-story-date-month] [data-scope=combobox][data-part=label]"
		)
		expect(tokens(yearLabel)).toEqual(["text-xs", "font-semibold"])
		expect(tokens(root)).toContain("text-xs")
		expect(tokens(root)).toContain("gap-1")
		expect(tokens(label)).toContain("font-semibold")
		expect(tokens(year)).toContain("min-h-11")
		expect(tokens(root)).toContain("[&_input]:min-h-11")
		expect(label?.textContent?.trim()).toBe("Month")
	})

	test("a day hidden by No month comes back once a month is set", async () => {
		const host = draw()
		await type("year", "3")
		await type("month", "2")
		await type("day", "5")
		await type("month", "")
		expect(part("day")).toBeNull()
		expect(host.value?.day).toBeNull()
		await type("month", "4")
		expect(part("day")!.value).toBe("5")
		expect(host.value).toMatchObject({ year: 3, month: 4, day: 5 })
	})

	test("start seeds the field and writes value", () => {
		const host = draw({ start: { year: 7, month: 3, day: 2 } })
		expect(part("year")!.value).toBe("7")
		expect(part("day")!.value).toBe("2")
		expect(host.value).toEqual({
			year: 7,
			month: 3,
			day: 2,
			hour: null,
			minute: null
		})
	})

	test("a host's new value from outside replaces the draft", async () => {
		const host = draw({}, { year: 1, month: null, day: null })
		host.value = { year: 9, month: 4, day: 5 }
		await tick()
		expect(part("year")!.value).toBe("9")
		expect(part("day")!.value).toBe("5")
		host.value = null
		await tick()
		expect(part("year")!.value).toBe("")
		expect(host.problem).toBe(NEEDS_YEAR_SENTENCE)
	})
})
