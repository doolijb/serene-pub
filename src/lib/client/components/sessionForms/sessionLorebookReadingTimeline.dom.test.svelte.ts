/**
 * SessionLorebookReading › `timeline`: off, the reading shows the Line picker
 * only; on (or left out), the story clock as before.
 *
 * ⚠ No DOM node is ever handed to `expect`: booleans and strings.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))
const { socket, listeners } = vi.hoisted(() => ({
	socket: { emit: () => {}, on: () => {}, off: () => {} },
	listeners: new Map<string, (msg: any) => void>()
}))
vi.mock("$lib/client/sockets/interest.svelte", () => {
	const declareInterest = (key: string, handler: (msg: any) => void) => {
		listeners.set(key, handler)
		return () => {
			if (listeners.get(key) === handler) listeners.delete(key)
		}
	}
	return { declareInterest, useInterest: declareInterest, requestWithInterest: declareInterest }
})
vi.mock("$lib/client/sockets/loadSockets.client", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/typedSocket", () => ({
	useTypedSocket: () => socket
}))

import SessionLorebookReading from "./SessionLorebookReading.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	listeners.clear()
	document.body.innerHTML = ""
})

async function render(over: Record<string, unknown> = {}) {
	app = mount(SessionLorebookReading, {
		target: document.body,
		props: { lorebookId: 7, branchId: null, clock: null, ...over }
	})
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}
const text = () => document.body.textContent ?? ""
const has = (sel: string) => document.body.querySelector(sel) !== null

describe("SessionLorebookReading › timeline", () => {
	test("off: the Line select stays, no story clock", async () => {
		await render({ timeline: false })
		expect(text()).toContain("Line")
		expect(text()).not.toContain("Story clock")
		expect(has('[data-testid="session-story-clock-followed"]')).toBe(false)
		expect(text()).not.toContain("Nothing on this line is dated yet")
		expect(has('[data-testid="session-story-clock"]')).toBe(false)
	})

	test("off with a clock held: still none drawn", async () => {
		await render({ timeline: false, clock: { year: 1, month: 1, day: 1 } })
		expect(text()).not.toContain("Story clock")
		expect(has('[data-testid="session-story-clock"]')).toBe(false)
	})

	test("off, read-only: the line alone, no story clock", async () => {
		await render({ timeline: false, readOnly: true })
		expect(text()).toContain("Line")
		expect(text()).not.toContain("Story clock")
		expect(text()).not.toContain("story clock")
		expect(has('[data-testid="session-story-clock-readonly"]')).toBe(false)
	})

	test("on, read-only: the story clock shows", async () => {
		await render({ readOnly: true })
		expect(has('[data-testid="session-story-clock-readonly"]')).toBe(true)
	})

	test.each([[true], [undefined]])(
		"on (%s): the story clock shows",
		async (v) => {
			await render(v === undefined ? {} : { timeline: v })
			expect(text()).toContain("Line")
			expect(text()).toContain("Story clock")
			expect(has('[data-testid="session-story-clock-followed"]')).toBe(
				true
			)
		}
	)
})

describe("SessionLorebookReading › an own clock's first value", () => {
	const reply = (start: unknown) => ({
		lorebookId: 7,
		calendar: null,
		clocks: { main: null, branches: [] },
		presents: { main: null, branches: [] },
		start
	})
	const settle = async () => {
		flushSync()
		await tick()
		await new Promise((r) => setTimeout(r, 0))
		flushSync()
	}
	/** Open the picker: the own clock's fieldset is inside the dialog. */
	async function chooseOwn() {
		;[...document.body.querySelectorAll("button")]
			.find((b) => b.textContent?.trim() === "Pick a line and date")!
			.click()
		await settle()
	}
	const inputs = () => [...document.body.querySelectorAll<HTMLInputElement>('[data-testid="session-story-clock"] input')]

	test("with no present it starts at the book's start date, never Year 1", async () => {
		await render({})
		listeners.get("lorebooks:storyTime#7")!(
			reply({ branchId: null, date: { year: 2026, month: 11, day: 16, hour: 12, minute: 30 }, cause: "today" })
		)
		flushSync()
		await chooseOwn()
		expect(inputs()[0]?.value).toBe("2026")
		expect(inputs()[1]?.value).toBe("11")
	})

	test("with no present and no start date the inputs are empty and ask for a year", async () => {
		await render({})
		listeners.get("lorebooks:storyTime#7")!(reply({ branchId: null, date: null, cause: "asks" }))
		flushSync()
		await chooseOwn()
		// Year and Month are drawn, empty (Day, Hour and Minute wait for a month); Step by and its unit follow.
		expect(inputs().slice(0, 2).map((i) => i.value)).toEqual(["", ""])
		expect(has('[data-testid="session-story-clock"] [role=alert]')).toBe(false)
		expect(document.body.querySelector("#session-story-clock-hint")?.textContent?.trim()).toBe("")
	})

	const alertText = () =>
		document.body.querySelector('[data-testid="session-story-clock"] [role=alert]')?.textContent?.trim() ?? ""
	const THAW = {
		months: [
			{ name: "Thaw", days: 30 },
			{ name: "Bloom", days: 31 },
			{ name: "Ember", days: 28 }
		],
		weekdays: ["Moonday", "Ashday", "Restday"],
		firstWeekday: 0,
		yearLabel: "Year",
		leap: null,
		eras: [{ name: "AR", start: 1 }]
	}

	test("clearing the year in own mode keeps the mode, the field and the clock, and says a date needs a year", async () => {
		const held = $state<{ clock: any }>({ clock: { year: 5, month: 2, day: 3, hour: null, minute: null } })
		await render({
			get clock() {
				return held.clock
			},
			set clock(v: any) {
				held.clock = v
			}
		})
		await chooseOwn()
		const year = () => document.body.querySelector<HTMLInputElement>('[data-testid="session-story-clock"] input[id$="-year"]')!
		year().value = ""
		year().dispatchEvent(new Event("input", { bubbles: true }))
		await tick()
		flushSync()
		expect(has('[data-testid="session-story-clock"]')).toBe(true)
		// The form itself never flips to Follow: its own followed sentence stays out.
		expect(has('[data-testid="session-lorebook-reading"] > [data-testid="session-story-clock-followed"]')).toBe(false)
		expect(held.clock === null).toBe(false)
		expect(held.clock.year).toBe(5)
		expect(alertText()).toBe("A date needs a year.")
		expect(document.body.querySelector("#session-story-clock-hint")?.textContent?.trim()).toBe("")
	})

	test("an out-of-range month shows the calendar's sentence and the hint stays quiet", async () => {
		await render({ clock: { year: 1, month: 4, day: null, hour: null, minute: null } })
		listeners.get("lorebooks:storyTime#7")!({
			lorebookId: 7,
			calendar: THAW,
			clocks: { main: null, branches: [] },
			presents: { main: null, branches: [] },
			start: null
		})
		flushSync()
		await tick()
		flushSync()
		await chooseOwn()
		expect(alertText().length > 0).toBe(true)
		expect(alertText()).not.toBe("A date needs a year.")
		expect(document.body.querySelector("#session-story-clock-hint")?.textContent?.trim()).toBe("")
	})
})
