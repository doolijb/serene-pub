/**
 * The line picker dialog: the tree, the find row, the reading side, the
 * scrubber, and each choice it commits.
 *
 * Lines: main <- A (forked at Year 3) <- B (forked at Year 5). Main has points
 * at Year 2 and Year 5, A at Year 4.
 *
 * ⚠ No DOM node is ever handed to `expect`: booleans and strings.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount, type ComponentProps } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))
const { socket, listeners, emitted } = vi.hoisted(() => {
	const emitted: Array<{ event: string; params: any }> = []
	return {
		emitted,
		socket: {
			emit: (event: string, params: any) => {
				emitted.push({ event, params })
			},
			on: () => {},
			off: () => {}
		},
		listeners: new Map<string, (msg: any) => void>()
	}
})
vi.mock("$lib/client/sockets/interest.svelte", () => {
	const declareInterest = (key: string, handler: (msg: any) => void) => {
		listeners.set(key, handler)
		return () => {
			if (listeners.get(key) === handler) listeners.delete(key)
		}
	}
	return {
		declareInterest,
		useInterest: declareInterest,
		requestWithInterest: declareInterest
	}
})
vi.mock("$lib/client/sockets/loadSockets.client", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/typedSocket", () => ({
	useTypedSocket: () => socket
}))

import LinePickerDialog from "./LinePickerDialog.svelte"
import SessionLorebookReading from "$lib/client/components/sessionForms/SessionLorebookReading.svelte"
import { BookTime } from "$lib/client/lorebooks/time/bookTime.svelte"
import { interestKey } from "$lib/shared/sockets/interest"

const BOOK = 7
const lineRow = (
	id: number | null,
	name: string,
	from: number | null,
	forkYear: number | null
) => ({
	id,
	name,
	forkedFromBranchId: from,
	forkYear,
	forkMonth: null,
	forkDay: null,
	memoryCharacters: 0,
	memoryLaterThanFork: false
})
const point = (year: number, label: string) => ({
	year,
	month: null,
	day: null,
	kind: "history" as const,
	label
})
const SPANS = {
	lorebookId: BOOK,
	lines: [
		{
			id: null,
			points: [point(2, "The founding"), point(5, "The flood")],
			pointCount: 2,
			sessions: [{ id: 3, name: "Evening game" }]
		},
		{
			id: 1,
			points: [point(4, "The schism")],
			pointCount: 1,
			sessions: []
		},
		{ id: 2, points: [], pointCount: 0, sessions: [] }
	]
}
const PRESENT = { year: 6, month: 1, day: 2, hour: 9, minute: 30 }

function makeTime(over: { presents?: unknown; start?: unknown } = {}) {
	const time = new BookTime()
	time.open(BOOK)
	time.applyLines({
		lorebookId: BOOK,
		lines: [
			lineRow(null, "Main", null, null),
			lineRow(1, "A", null, 3),
			lineRow(2, "B", 1, 5)
		]
	})
	time.apply({
		lorebookId: BOOK,
		calendar: null,
		clocks: { main: null, branches: [] },
		presents: over.presents ?? { main: PRESENT, branches: [] },
		start: over.start ?? {
			branchId: null,
			date: { year: 10, month: 2, day: 3 },
			cause: "today"
		}
	} as never)
	return time
}

let app: ReturnType<typeof mount> | null = null
let picks: Array<{ branchId: number | null; clock: unknown }> = []
let closes = 0
beforeEach(() => {
	picks = []
	closes = 0
	emitted.length = 0
})
afterEach(() => {
	if (app) unmount(app)
	app = null
	listeners.clear()
	document.body.innerHTML = ""
})

const settle = async () => {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}
async function render(
	over: Record<string, unknown> = {},
	spans: unknown = SPANS
) {
	app = mount(LinePickerDialog, {
		target: document.body,
		props: {
			open: true,
			lorebookId: BOOK,
			time: makeTime(),
			timeline: true,
			branchId: null,
			clock: null,
			onpick: (c: any) => picks.push(c),
			onclose: () => (closes += 1),
			...over
		}
	})
	await settle()
	if (spans) listeners.get(interestKey("lorebooks:lineSpans", BOOK))?.(spans)
	await settle()
}

const text = () => document.body.textContent ?? ""
const has = (sel: string) => document.body.querySelector(sel) !== null
const all = (sel: string) => [
	...document.body.querySelectorAll<HTMLElement>(sel)
]
const button = (label: string) =>
	all("button").find((b) => b.textContent?.trim() === label)
const row = (name: string) =>
	all('[data-testid="line-row"]').find((r) => r.textContent?.includes(name))!
const pointRow = (label: string) =>
	all('[data-testid="line-point"]').find((r) =>
		r.textContent?.includes(label)
	)!
const field = (part: string) =>
	document.body.querySelector<HTMLInputElement>(`input[id$="-${part}"]`)!
const slider = () =>
	document.body.querySelector<HTMLElement>('[role="slider"]')!
const key = async (el: Element, k: string) => {
	el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }))
	await settle()
}
const type = async (el: HTMLInputElement, v: string) => {
	el.value = v
	el.dispatchEvent(new Event("input", { bubbles: true }))
	await settle()
}
const press = async (label: string) => {
	button(label)!.click()
	await settle()
}
const reading = () =>
	document.body
		.querySelector('[data-testid="line-reading"] h3')
		?.textContent?.trim()

describe("LinePickerDialog › the tree", () => {
	test("asks for the lines' spans while open and builds the tree before they arrive", async () => {
		await render({}, null)
		expect(
			emitted.some(
				(e) =>
					e.event === "lorebooks:lineSpans" &&
					e.params.lorebookId === BOOK
			)
		).toBe(true)
		expect(row("A") !== undefined).toBe(true)
		expect(has('[data-testid="line-point"]')).toBe(false)
	})

	test("arrow keys move through rows", async () => {
		await render({ branchId: 2 })
		const first = row("Main")
		first.focus()
		await key(first, "ArrowDown")
		const focused =
			(document.activeElement as HTMLElement | null)?.textContent ?? ""
		expect(focused.includes("The founding")).toBe(true)
	})

	test("Home and End go to the first and last row", async () => {
		await render({ branchId: 2 })
		const b = row("B")
		b.focus()
		await key(b, "Home")
		expect(
			(
				(document.activeElement as HTMLElement).textContent ?? ""
			).includes("Main")
		).toBe(true)
		await key(document.activeElement!, "End")
		const last = (document.activeElement as HTMLElement).textContent ?? ""
		expect(last.includes("B") || last.includes("The flood")).toBe(true)
	})

	test("the find row narrows and says N of M", async () => {
		await render()
		expect(has('[data-testid="line-filter-count"]')).toBe(false)
		const input =
			document.body.querySelector<HTMLInputElement>('input[type="text"]')!
		await type(input, "b")
		expect(
			document.body
				.querySelector('[data-testid="line-filter-count"]')
				?.textContent?.trim()
		).toBe("1 of 3")
		expect(
			all('[data-testid="line-row"]')
				.map((r) => r.textContent?.includes("B"))
				.includes(true)
		).toBe(true)
	})

	test("Enter on a row makes it the line being read and commits nothing", async () => {
		await render()
		const a = row("A")
		a.focus()
		await key(a, "Enter")
		expect(reading()).toBe("A")
		expect(picks.length).toBe(0)
		expect(closes).toBe(0)
	})

	test("a point row sets the draft date and keeps hour and minute", async () => {
		// Hour and Minute are drawn only while a month is chosen, so this point has one.
		await render(
			{ clock: { year: 6, month: 1, day: 2, hour: 9, minute: 30 } },
			{
				...SPANS,
				lines: SPANS.lines.map((l) =>
					l.id === 1 ? { ...l, points: [{ ...point(4, "The schism"), month: 1 }] } : l
				)
			}
		)
		pointRow("The schism").click()
		await settle()
		expect(reading()).toBe("A")
		expect([
			field("year").value,
			field("hour").value,
			field("minute").value
		]).toEqual(["4", "9", "30"])
		expect(picks.length).toBe(0)
	})
})

describe("LinePickerDialog › the scrubber", () => {
	test("arrows snap to points and the value text spells the date", async () => {
		await render({
			clock: { year: 3, month: null, day: null, hour: 8, minute: 15 }
		})
		const s = slider()
		expect(s.getAttribute("aria-valuetext")).toBe("Year 3, 08:15")
		await key(s, "ArrowRight")
		expect(slider().getAttribute("aria-valuetext")).toBe("Year 5, 08:15")
		// The point has no month, so Hour is not drawn; the draft keeps it (the value text above).
		expect(field("hour")).toBeNull()
		await key(slider(), "ArrowLeft")
		expect(slider().getAttribute("aria-valuetext")).toBe("Year 2, 08:15")
		await key(slider(), "End")
		expect(slider().getAttribute("aria-valuenow")).toBe("2")
		await key(slider(), "Home")
		expect(slider().getAttribute("aria-valuenow")).toBe("1")
	})

	test("stepping Back and Forward by Hours moves the draft", async () => {
		await render({
			clock: { year: 3, month: 1, day: 1, hour: 8, minute: 0 }
		})
		const unit = document.body.querySelector<HTMLInputElement>(
			"input[role='combobox']"
		)!
		unit.focus()
		unit.dispatchEvent(
			new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
		)
		await settle()
		await new Promise((r) => setTimeout(r, 20))
		flushSync()
		const hours = all("[role='option']").find((o) =>
			o.textContent?.includes("Hours")
		)!
		hours.click()
		await settle()
		await press("Forward")
		expect(field("hour").value).toBe("9")
		await press("Back")
		await press("Back")
		expect(field("hour").value).toBe("7")
	})
})

describe("LinePickerDialog › what it commits", () => {
	test("Follow the line's present picks the line with no clock", async () => {
		await render({ clock: { year: 3 } })
		row("A").click()
		await settle()
		expect(text()).toContain("Stands at")
		await press("Follow the line's present")
		expect(picks).toEqual([{ branchId: 1, clock: null }])
		expect(closes).toBe(1)
	})

	test("the line already followed carries In use and no Follow button", async () => {
		await render()
		expect(button("Follow the line's present") === undefined).toBe(true)
	})

	test("Use this date writes the full clock with hour and minute", async () => {
		await render({
			clock: { year: 3, month: 1, day: 1, hour: 8, minute: 20 }
		})
		await type(field("year"), "4")
		await press("Use this date")
		expect(picks).toEqual([
			{
				branchId: null,
				clock: { year: 4, month: 1, day: 1, hour: 8, minute: 20 }
			}
		])
		expect(closes).toBe(1)
	})

	test("the first own clock starts from the followed present", async () => {
		await render()
		expect([
			field("year").value,
			field("hour").value,
			field("minute").value
		]).toEqual(["6", "9", "30"])
	})

	test("with no present it starts from the start date", async () => {
		await render({
			time: makeTime({ presents: { main: null, branches: [] } })
		})
		expect([
			field("year").value,
			field("month").value,
			field("day").value
		]).toEqual(["10", "2", "3"])
	})

	test("with neither the field is empty, never Year 1", async () => {
		await render({
			time: makeTime({
				presents: { main: null, branches: [] },
				start: { branchId: null, date: null, cause: "undated" }
			})
		})
		expect(field("year").value).toBe("")
		await press("Use this date")
		expect(picks.length).toBe(0)
		expect(text().split("A date needs a year.").length - 1).toBe(1)
	})

	test("a valid date's hint says where it stands", async () => {
		await render({ clock: { year: 3, month: 1, day: 1 } })
		await type(field("year"), "4")
		expect(
			document
				.getElementById("session-story-clock-hint")
				?.textContent?.includes("Stands at ")
		).toBe(true)
	})

	test("clearing the year keeps the own fieldset and Use this date picks nothing", async () => {
		await render({ clock: { year: 3, month: 1, day: 1 } })
		await type(field("year"), "")
		expect(has('[data-testid="session-story-clock"]')).toBe(true)
		await press("Use this date")
		expect(picks.length).toBe(0)
		expect(
			document
				.getElementById("session-story-clock-hint")
				?.textContent?.trim()
		).toBe("")
		expect(text().split("A date needs a year.").length - 1).toBe(1)
	})

	test("an unmoved start-date seed carries no Stands-at hint beside the nothing-dated sentence", async () => {
		await render({
			time: makeTime({ presents: { main: null, branches: [] } })
		})
		expect(field("year").value).toBe("10")
		expect(text()).toContain("Nothing on this line is dated yet")
		expect(
			document
				.getElementById("session-story-clock-hint")
				?.textContent?.trim()
		).toBe("")
		await type(field("year"), "11")
		expect(
			document
				.getElementById("session-story-clock-hint")
				?.textContent?.includes("Stands at ")
		).toBe(true)
	})

	test("a stored clock carries the Stands-at hint", async () => {
		await render({
			clock: { year: 3, month: 1, day: 1 },
			time: makeTime({ presents: { main: null, branches: [] } })
		})
		expect(
			document
				.getElementById("session-story-clock-hint")
				?.textContent?.includes("Stands at ")
		).toBe(true)
	})

	test("a set clock says one Stands-at sentence, the line's present only while following", async () => {
		await render({ clock: { year: 3, month: 1, day: 1 } })
		expect(text().split("Stands at ").length - 1).toBe(1)
		expect(text()).not.toContain("the line's present. It moves")
		unmount(app!)
		app = null
		document.body.innerHTML = ""
		await render()
		expect(text().split("Stands at ").length - 1).toBe(1)
		expect(text()).toContain("the line's present. It moves")
	})

	test("until the presents have arrived the reading side says nothing about dates", async () => {
		const time = makeTime()
		time.presents = null
		await render({ time })
		expect(text()).not.toContain("Nothing on this line is dated yet")
		expect(text()).not.toContain("Stands at")
	})

	test("Enter in an empty Year acts as Use this date: the sentence once, nothing picked, still open", async () => {
		await render({
			time: makeTime({
				presents: { main: null, branches: [] },
				start: { branchId: null, date: null, cause: "undated" }
			})
		})
		expect(field("year").value).toBe("")
		await key(field("year"), "Enter")
		expect(picks.length).toBe(0)
		expect(closes).toBe(0)
		expect(text().split("A date needs a year.").length - 1).toBe(1)
	})

	test("Enter in an emptied Year keeps the dialog open and says the sentence once", async () => {
		await render({ clock: { year: 3, month: 1, day: 1 } })
		await type(field("year"), "")
		await key(field("year"), "Enter")
		expect(picks.length).toBe(0)
		expect(closes).toBe(0)
		expect(text().split("A date needs a year.").length - 1).toBe(1)
	})

	test("Enter with a valid date picks it like Use this date", async () => {
		await render({ clock: { year: 3, month: 1, day: 1 } })
		await type(field("year"), "4")
		await key(field("year"), "Enter")
		expect(picks.length).toBe(1)
		expect(closes).toBe(1)
	})

	test("each open starts from the stored date, not the Year a cancelled edit emptied", async () => {
		const props = $state<Record<string, any>>({
			open: true,
			lorebookId: BOOK,
			time: makeTime(),
			timeline: true,
			branchId: null,
			clock: { year: 1200, month: 1, day: 1 },
			onpick: (c: any) => picks.push(c),
			onclose: () => {
				closes += 1
				props.open = false
			}
		})
		app = mount(LinePickerDialog, {
			target: document.body,
			props: props as ComponentProps<typeof LinePickerDialog>
		})
		await settle()
		await type(field("year"), "")
		expect(field("year").value).toBe("")
		await press("Cancel")
		expect(closes).toBe(1)
		props.open = true
		await settle()
		expect(field("year").value).toBe("1200")
		expect(text().includes("A date needs a year.")).toBe(false)
	})

	test("changing the line re-seeds an untouched draft from that line's present", async () => {
		await render({
			time: makeTime({
				presents: {
					main: PRESENT,
					branches: [{ branchId: 1, present: { year: 8 } }]
				}
			})
		})
		row("A").click()
		await settle()
		expect(field("year").value).toBe("8")
	})
})

describe("LinePickerDialog › Undated in the list", () => {
	const withUndated = () => {
		const time = makeTime()
		time.applyLines({
			lorebookId: BOOK,
			lines: [
				lineRow(null, "Main", null, null),
				lineRow(1, "A", null, 3),
				lineRow(2, "B", 1, 5),
				lineRow(3, "C", 1, null)
			]
		})
		return time
	}
	const SPANS_C = {
		...SPANS,
		lines: [
			...SPANS.lines,
			{ id: 3, points: [], pointCount: 0, sessions: [] }
		]
	}
	const undatedRows = () => all('[data-testid="line-undated-row"]')

	test("lists the line with nothing dated, names its parent, and selects it", async () => {
		await render({ time: withUndated() }, SPANS_C)
		expect(has('[data-testid="line-undated-group"]')).toBe(true)
		expect(text()).toContain("Undated")
		expect(undatedRows().length).toBe(1)
		expect(undatedRows()[0]!.textContent).toContain("C")
		expect(undatedRows()[0]!.textContent).toContain("Forked from A")
		undatedRows()[0]!.click()
		await settle()
		expect(reading()).toBe("C")
		expect(undatedRows()[0]!.getAttribute("aria-current")).toBe("true")
	})

	test("no group while every line is dated, or before the spans arrive", async () => {
		await render({}, SPANS)
		expect(has('[data-testid="line-undated-group"]')).toBe(false)
		unmount(app!)
		app = null
		document.body.innerHTML = ""
		await render({ time: withUndated() }, null)
		expect(has('[data-testid="line-undated-group"]')).toBe(false)
	})
})

describe("LinePickerDialog › without a timeline", () => {
	test("the line alone: no clock, no Follow, no dates, and Use this line keeps the clock", async () => {
		const held = { year: 3, month: 1, day: 1, hour: 4, minute: 5 }
		await render({ timeline: false, clock: held })
		expect(has('[data-testid="session-story-clock"]')).toBe(false)
		expect(button("Follow the line's present") === undefined).toBe(true)
		expect(has('[data-testid="line-point"]')).toBe(false)
		expect(has('[role="slider"]')).toBe(false)
		expect(text()).not.toContain("Pick a line and date")
		expect(text()).toContain("Pick a line")
		row("A").click()
		await settle()
		await press("Use this line")
		expect(picks).toEqual([{ branchId: 1, clock: held }])
		expect(closes).toBe(1)
	})
})

describe("LinePickerDialog › read-only", () => {
	test("no verbs, the rows still open", async () => {
		await render({ readOnly: true })
		expect(button("Use this date") === undefined).toBe(true)
		expect(button("Follow the line's present") === undefined).toBe(true)
		expect(has('[data-testid="session-story-clock"]')).toBe(false)
		expect(has('[role="slider"]')).toBe(false)
		expect(has('[data-testid="session-story-clock-followed"]')).toBe(true)
		row("A").click()
		await settle()
		expect(reading()).toBe("A")
	})

	test("without a timeline there is no Use this line", async () => {
		await render({ readOnly: true, timeline: false })
		row("A").click()
		await settle()
		expect(button("Use this line") === undefined).toBe(true)
	})
})

describe("SessionLorebookReading › the host of the line picker", () => {
	const held = $state<{ branchId: number | null; clock: any }>({
		branchId: null,
		clock: null
	})
	async function host(over: Record<string, unknown> = {}, bound = {}) {
		Object.assign(held, { branchId: null, clock: null }, bound)
		app = mount(SessionLorebookReading, {
			target: document.body,
			props: {
				lorebookId: BOOK,
				get branchId() {
					return held.branchId
				},
				set branchId(v: number | null) {
					held.branchId = v
				},
				get clock() {
					return held.clock
				},
				set clock(v: any) {
					held.clock = v
				},
				...over
			}
		})
		await settle()
		listeners.get(interestKey("lorebooks:lines", BOOK))?.({
			lorebookId: BOOK,
			lines: [
				lineRow(null, "Main", null, null),
				lineRow(1, "A", null, 3),
				lineRow(2, "B", 1, 5)
			]
		})
		listeners.get(interestKey("lorebooks:storyTime", BOOK))?.({
			lorebookId: BOOK,
			calendar: null,
			clocks: { main: null, branches: [] },
			presents: { main: PRESENT, branches: [] },
			start: {
				branchId: null,
				date: { year: 10, month: 2, day: 3 },
				cause: "today"
			}
		})
		await settle()
	}
	const open = async () => {
		await press(
			button("Pick a line and date")
				? "Pick a line and date"
				: "Pick a line"
		)
		listeners.get(interestKey("lorebooks:lineSpans", BOOK))?.(SPANS)
		await settle()
	}
	const focusedText = () =>
		(document.activeElement as HTMLElement | null)?.textContent?.trim() ??
		""

	test("the button reads Pick a line and date, or Pick a line with the timeline off", async () => {
		await host()
		expect(button("Pick a line and date") !== undefined).toBe(true)
		expect(text()).toContain("Story clock")
		unmount(app!)
		app = null
		document.body.innerHTML = ""
		await host({ timeline: false })
		expect(button("Pick a line") !== undefined).toBe(true)
		expect(button("Pick a line and date") === undefined).toBe(true)
		expect(text()).not.toContain("Story clock")
	})

	test("Follow the line's present binds a null clock and the chosen line", async () => {
		await host({}, { clock: { year: 3 } })
		await open()
		row("A").click()
		await settle()
		await press("Follow the line's present")
		expect(held.clock === null).toBe(true)
		expect(held.branchId).toBe(1)
		expect(text()).toContain("A")
	})

	test("Use this date binds the full clock with hour and minute", async () => {
		await host(
			{},
			{ clock: { year: 3, month: 1, day: 1, hour: 8, minute: 20 } }
		)
		await open()
		await type(field("year"), "4")
		await press("Use this date")
		expect(held.clock).toEqual({
			year: 4,
			month: 1,
			day: 1,
			hour: 8,
			minute: 20
		})
		expect(held.branchId === null).toBe(true)
	})

	test("Use this line binds the line and keeps the clock with the timeline off", async () => {
		await host({ timeline: false }, { clock: { year: 3 } })
		await open()
		row("A").click()
		await settle()
		await press("Use this line")
		expect(held.branchId).toBe(1)
		expect(held.clock.year).toBe(3)
	})

	test("focus returns to the button after a pick and after the X", async () => {
		await host({}, { clock: { year: 3 } })
		await open()
		await press("Follow the line's present")
		await settle()
		expect(focusedText()).toBe("Pick a line and date")
		await open()
		document.body
			.querySelector<HTMLElement>('button[aria-label="Close"]')!
			.click()
		await settle()
		await settle()
		expect(focusedText()).toBe("Pick a line and date")
	})

	test("a read-only form has no button and none of the verbs", async () => {
		await host({ readOnly: true })
		expect(button("Pick a line and date") === undefined).toBe(true)
		expect(button("Pick a line") === undefined).toBe(true)
		expect(button("Follow the line's present") === undefined).toBe(true)
		expect(button("Use this date") === undefined).toBe(true)
		expect(button("Use this line") === undefined).toBe(true)
		expect(has('[data-testid="line-picker-dialog"]')).toBe(false)
	})

	const dialogOpen = () =>
		all('[data-testid="line-picker-dialog"]').some(
			(el) => el.getAttribute("data-state") === "open"
		)
	const notInUse = () =>
		document.body
			.querySelector('[data-testid="line-not-in-use"]')
			?.textContent?.replace(/\s+/g, " ")
			.trim()

	test("Cancel after looking at another line leaves the line and clock unchanged and closes", async () => {
		const clock = { year: 3, month: 1, day: 1, hour: 8, minute: 20 }
		await host({}, { clock })
		await open()
		row("A").click()
		await settle()
		expect(reading()).toBe("A")
		await press("Cancel")
		expect(dialogOpen()).toBe(false)
		expect(held.branchId === null).toBe(true)
		expect(held.clock).toEqual(clock)
	})

	test("Escape after looking at another line leaves the line and clock unchanged and closes", async () => {
		const clock = { year: 3, month: 1, day: 1, hour: 8, minute: 20 }
		await host({}, { clock })
		await open()
		row("A").click()
		await settle()
		document.body
			.querySelector('[data-testid="line-picker-dialog"]')!
			.dispatchEvent(
				new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
			)
		await settle()
		await settle()
		expect(dialogOpen()).toBe(false)
		expect(held.branchId === null).toBe(true)
		expect(held.clock).toEqual(clock)
	})

	test("Not in use yet shows only while the line looked at differs from the one in use", async () => {
		await host({}, { clock: { year: 3 } })
		await open()
		expect(notInUse() === undefined).toBe(true)
		row("A").click()
		await settle()
		expect(notInUse()).toBe(
			"Not in use yet. Press Follow the line's present or Use this date to read A."
		)
		row("Main").click()
		await settle()
		expect(notInUse() === undefined).toBe(true)
	})

	test("Not in use yet reads Use this line alone with the timeline off", async () => {
		await host({ timeline: false }, { clock: { year: 3 } })
		await open()
		row("A").click()
		await settle()
		expect(notInUse()).toBe(
			"Not in use yet. Press Use this line to read A."
		)
		expect(button("Cancel") !== undefined).toBe(true)
	})
})

describe("LinePickerDialog › closing without a pick", () => {
	test("Cancel sits before the filled verb, commits nothing and closes", async () => {
		await render()
		row("A").click()
		await settle()
		const labels = all("button").map((b) => b.textContent?.trim())
		expect(labels.indexOf("Cancel") < labels.indexOf("Use this date")).toBe(
			true
		)
		expect(labels.indexOf("Cancel") >= 0).toBe(true)
		await press("Cancel")
		expect(picks.length).toBe(0)
		expect(closes).toBe(1)
	})

	test("Cancel sits beside Use this line with the timeline off", async () => {
		await render({ timeline: false })
		row("A").click()
		await settle()
		const labels = all("button").map((b) => b.textContent?.trim())
		expect(labels.indexOf("Cancel") < labels.indexOf("Use this line")).toBe(
			true
		)
		expect(labels.indexOf("Cancel") >= 0).toBe(true)
		await press("Cancel")
		expect(picks.length).toBe(0)
		expect(closes).toBe(1)
	})

	test("with the timeline off the lone button reads Close beside In use", async () => {
		await render({ timeline: false })
		expect(button("Close") !== undefined).toBe(true)
		expect(button("Cancel") === undefined).toBe(true)
		row("A").click()
		await settle()
		expect(button("Cancel") !== undefined).toBe(true)
		expect(button("Close") === undefined).toBe(true)
	})

	test("read-only has no Cancel and no sentence", async () => {
		await render({ readOnly: true })
		row("A").click()
		await settle()
		expect(button("Cancel") === undefined).toBe(true)
		expect(has('[data-testid="line-not-in-use"]')).toBe(false)
	})
})

describe("LinePickerDialog › one column on a narrow dialog", () => {
	const UNDER = "@min-[42rem]/line-picker:"
	const tokens = (el: Element | null) =>
		(el?.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

	test("the fixed height and the halves' flex-1 appear only under the wide variant", async () => {
		await render()
		const content = document.body.querySelector(
			'[data-testid="line-picker-dialog"]'
		)
		const positioner = content!.parentElement
		expect(tokens(positioner).includes("@container/line-picker")).toBe(true)
		const own = tokens(content)
		expect(own.includes("h-[min(90vh,720px)]")).toBe(false)
		expect(own.includes(`${UNDER}h-[min(90vh,720px)]`)).toBe(true)
		expect(own.includes("max-h-[calc(100dvh-2rem)]")).toBe(true)
		for (const sel of [
			'[data-testid="line-list-half"]',
			'[data-testid="line-reading"]'
		]) {
			const half = tokens(document.body.querySelector(sel))
			expect(half.includes("flex-1")).toBe(false)
			expect(half.includes("overflow-y-auto")).toBe(false)
			expect(half.includes("min-h-0")).toBe(false)
			expect(half.includes(`${UNDER}flex-1`)).toBe(true)
		}
		const body = tokens(
			document.body.querySelector('[data-testid="line-picker-body"]')
		)
		expect(body.includes("overflow-y-auto")).toBe(true)
		expect(
			all("*").some((el) =>
				tokens(el).some((t) => t.startsWith("@min-[40rem]:"))
			)
		).toBe(false)
	})
})

describe("LinePickerDialog › the full view", () => {
	const seen = new Set<Element>()
	const cbs: Array<(entries: unknown[]) => void> = []
	const keep: Record<string, unknown> = {}
	const fire = () => {
		for (const cb of cbs) {
			try {
				cb([...seen].map((target) => ({ target })))
			} catch {
				// the flow's own observers want measured boxes the stub has none of
			}
		}
	}
	beforeEach(() => {
		seen.clear()
		keep.RO = (globalThis as any).ResizeObserver
		keep.DM = (globalThis as any).DOMMatrixReadOnly
		;(globalThis as any).ResizeObserver = class {
			constructor(cb: (entries: unknown[]) => void) {
				cbs.push(cb)
			}
			observe(el: Element) {
				seen.add(el)
			}
			unobserve(el: Element) {
				seen.delete(el)
			}
			disconnect() {}
		}
		;(globalThis as any).DOMMatrixReadOnly = class {
			m22 = 1
		}
		for (const [name, value] of [
			["clientWidth", 1000],
			["offsetWidth", 800],
			["offsetHeight", 600]
		] as const)
			Object.defineProperty(HTMLElement.prototype, name, {
				configurable: true,
				get: () => value
			})
	})
	afterEach(() => {
		;(globalThis as any).ResizeObserver = keep.RO
		;(globalThis as any).DOMMatrixReadOnly = keep.DM
		delete (HTMLElement.prototype as any).clientWidth
		delete (HTMLElement.prototype as any).offsetWidth
		delete (HTMLElement.prototype as any).offsetHeight
	})

	const openDrawing = async () => {
		button("Show the drawing")!.click()
		await vi.waitFor(() => {
			if (!has('[data-testid="line-navigator"]'))
				throw new Error("loading")
		})
		await new Promise((r) => setTimeout(r, 50))
		fire()
		await new Promise((r) => setTimeout(r, 50))
		flushSync()
	}
	const drawn = (line: string) =>
		document.body.querySelector<HTMLElement>(
			`[data-testid="line-drawing-node"][data-line="${line}"]`
		)!

	test("Show the drawing is there with the timeline on and absent with it off", async () => {
		await render()
		expect(button("Show the drawing") !== undefined).toBe(true)
		unmount(app!)
		app = null
		document.body.innerHTML = ""
		await render({ timeline: false })
		expect(button("Show the drawing") === undefined).toBe(true)
	})

	test("it opens the navigator and Show the list goes back to the two halves", async () => {
		await render()
		await openDrawing()
		expect(has('[data-testid="line-drawing"]')).toBe(true)
		expect(button("Show the drawing") === undefined).toBe(true)
		await press("Show the list")
		expect(has('[data-testid="line-navigator"]')).toBe(false)
		expect(has('[data-testid="line-list-half"]')).toBe(true)
		expect(button("Show the drawing") !== undefined).toBe(true)
	})

	test("narrowing the window below the drawing's width shows the list, and widening again returns the drawing the person chose", async () => {
		await render()
		await openDrawing()
		expect(has('[data-testid="line-navigator"]')).toBe(true)
		const was = window.innerWidth
		;(window as any).innerWidth = 600
		window.dispatchEvent(new Event("resize"))
		await new Promise((r) => setTimeout(r, 50))
		flushSync()
		expect(has('[data-testid="line-navigator"]')).toBe(false)
		expect(has('[data-testid="line-list-half"]')).toBe(true)
		expect(button("Show the drawing") === undefined).toBe(true)
		;(window as any).innerWidth = was
		window.dispatchEvent(new Event("resize"))
		await new Promise((r) => setTimeout(r, 50))
		flushSync()
		expect(has('[data-testid="line-navigator"]')).toBe(true)
		expect(button("Show the list") !== undefined).toBe(true)
	})

	test("reopening the dialog starts in list mode", async () => {
		await render()
		await openDrawing()
		app && unmount(app)
		app = null
		document.body.innerHTML = ""
		await render()
		expect(has('[data-testid="line-navigator"]')).toBe(false)
		expect(has('[data-testid="line-list-half"]')).toBe(true)
	})

	test("a pick made in the drawing commits as in list mode", async () => {
		await render()
		await openDrawing()
		drawn("1").click()
		await settle()
		expect(reading()).toBe("A")
		await press("Follow the line's present")
		expect(picks).toEqual([{ branchId: 1, clock: null }])
		expect(closes).toBe(1)
	})

	test("Use this date from the drawing commits the line and the draft", async () => {
		await render({
			clock: { year: 6, month: 1, day: 2, hour: 9, minute: 30 }
		})
		await openDrawing()
		drawn("1").click()
		await settle()
		await press("Use this date")
		expect(picks.length).toBe(1)
		expect(picks[0].branchId).toBe(1)
		expect(closes).toBe(1)
	})
})

describe("LinePickerDialog › a fork made while open", () => {
	test("the new line's row is shown and its parent opens to hold it", async () => {
		const time = new BookTime()
		time.open(BOOK)
		const lines = [
			lineRow(null, "Main", null, null),
			lineRow(1, "Rider lives", null, 3)
		]
		time.applyLines({ lorebookId: BOOK, lines })
		const props = $state({ branchId: null as number | null })
		app = mount(LinePickerDialog, {
			target: document.body,
			props: {
				open: true,
				lorebookId: BOOK,
				time,
				timeline: true,
				get branchId() {
					return props.branchId
				},
				clock: null,
				onpick: () => {},
				onclose: () => {}
			}
		})
		await settle()
		// The line in use changes first, on its own (the walk read Rider lives, then forked it).
		props.branchId = 1
		await settle()
		time.applyLines({
			lorebookId: BOOK,
			lines: [...lines, lineRow(2, "Grandchild", 1, 4)]
		})
		await settle()
		expect(row("Grandchild") !== undefined).toBe(true)
		expect(row("Rider lives").getAttribute("data-state")).toBe("open")
	})
})

describe("LinePickerDialog › the list stays as the person left it when lines change", () => {
	const lines = [
		lineRow(null, "Main", null, null),
		lineRow(1, "Alpha", null, 3),
		lineRow(2, "Beta", 1, 5)
	]
	async function mountLive() {
		const time = new BookTime()
		time.open(BOOK)
		time.applyLines({ lorebookId: BOOK, lines })
		app = mount(LinePickerDialog, {
			target: document.body,
			props: {
				open: true,
				lorebookId: BOOK,
				time,
				timeline: true,
				branchId: 2,
				clock: null,
				onpick: () => {},
				onclose: () => {}
			}
		})
		await settle()
		return time
	}
	const rowEl = (name: string) =>
		all('[data-testid="line-row"]').find((r) =>
			r.textContent?.includes(name)
		)!

	test("a row the person collapsed stays collapsed when an unrelated line is added", async () => {
		const time = await mountLive()
		expect(rowEl("Alpha").getAttribute("data-state")).toBe("open")
		rowEl("Alpha").focus()
		rowEl("Alpha").dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "ArrowLeft",
				bubbles: true
			})
		)
		await settle()
		expect(rowEl("Alpha").getAttribute("data-state")).toBe("closed")
		time.applyLines({
			lorebookId: BOOK,
			lines: [...lines, lineRow(3, "Gamma", null, 6)]
		})
		await settle()
		expect(rowEl("Gamma") !== undefined).toBe(true)
		expect(rowEl("Alpha").getAttribute("data-state")).toBe("closed")
		expect(rowEl("Main").getAttribute("data-state")).toBe("open")
	})

	test("focus on a row survives a line being added", async () => {
		const time = await mountLive()
		const before = rowEl("Main")
		before.focus()
		expect(document.activeElement === before).toBe(true)
		time.applyLines({
			lorebookId: BOOK,
			lines: [...lines, lineRow(3, "Gamma", null, 6)]
		})
		await settle()
		expect(document.activeElement === rowEl("Main")).toBe(true)
		expect(document.activeElement === before).toBe(true)
	})

	test("a line that is deleted drops out and the rest stay as they were", async () => {
		const time = await mountLive()
		time.applyLines({ lorebookId: BOOK, lines: lines.slice(0, 2) })
		await settle()
		expect(
			all('[data-testid="line-row"]').some((r) =>
				r.textContent?.includes("Beta")
			)
		).toBe(false)
		expect(rowEl("Main").getAttribute("data-state")).toBe("open")
	})
})
