/**
 * Played order in the line navigator: the toggle, the numbered marks over the
 * drawing, the list in words, the one chosen played date, and the dialog's
 * read of `sessions:playedDates`.
 *
 * Lines: main <- A (forked at Year 3) <- B (forked at Year 5), and C, a fork
 * with no date: the one line the drawing cannot place. The session reads main.
 *
 * ⚠ No DOM node is ever handed to `expect`: booleans and strings.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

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

// Node's own `localStorage` global has no methods without a backing file.
const store = new Map<string, string>()
vi.stubGlobal("localStorage", {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k),
	clear: () => store.clear()
})

import LinePickerDialog from "./LinePickerDialog.svelte"
import * as overlay from "./PlayedOrderOverlay.svelte"
import { BookTime } from "$lib/client/lorebooks/time/bookTime.svelte"
import { interestKey } from "$lib/shared/sockets/interest"
import { lineColumns } from "$lib/shared/lorebooks/lineColumns"
import type { PlayedDate } from "$lib/shared/lorebooks/playedOrder"
import { DIRECTION_KEY } from "./direction"

/** The `*.svelte` module shim types no named exports; the component's module script exports this. */
const playedMarks = (
	overlay as unknown as {
		playedMarks: (
			model: ReturnType<typeof lineColumns>,
			dates: readonly PlayedDate[],
			line: number | null,
			orientation: "vertical" | "horizontal"
		) => { n: number; x: number; y: number }[]
	}
).playedMarks

const BOOK = 7
const SESSION = 41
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
			sessions: []
		},
		{
			id: 1,
			points: [point(4, "The schism")],
			pointCount: 1,
			sessions: []
		},
		{ id: 2, points: [], pointCount: 0, sessions: [] },
		{ id: 3, points: [], pointCount: 0, sessions: [] }
	]
}
const PRESENT = { year: 6, month: 1, day: 2, hour: 9, minute: 30 }

const day = (year: number) => ({ year, month: null, day: null })
const played = (
	n: number,
	year: number,
	count = 1,
	sceneName?: string
): PlayedDate => ({
	n,
	date: day(year),
	count,
	firstMessageId: n * 10,
	...(sceneName ? { sceneName } : {})
})
/** Year 2, Year 5, back to Year 2, Year 4. */
const DATES = [
	played(1, 2, 3, "The market"),
	played(2, 5, 1),
	played(3, 2, 12),
	played(4, 4, 2)
]
const reply = (over: Record<string, unknown> = {}) => ({
	sessionId: SESSION,
	dates: DATES,
	total: DATES.length,
	undated: 0,
	...over
})

function makeTime() {
	const time = new BookTime()
	time.open(BOOK)
	time.applyLines({
		lorebookId: BOOK,
		lines: [
			lineRow(null, "Main", null, null),
			lineRow(1, "A", null, 3),
			lineRow(2, "B", 1, 5),
			lineRow(3, "C", null, null)
		]
	})
	time.apply({
		lorebookId: BOOK,
		calendar: null,
		clocks: { main: null, branches: [] },
		presents: { main: PRESENT, branches: [] },
		start: {
			branchId: null,
			date: { year: 10, month: 2, day: 3 },
			cause: "today"
		}
	} as never)
	return time
}

// --- happy-dom stubs the drawing needs, and a measured width we control ---
let measured = 1000
const observed = new Set<Element>()
const callbacks: Array<(entries: unknown[]) => void> = []
class StubResizeObserver {
	constructor(cb: (entries: unknown[]) => void) {
		callbacks.push(cb)
	}
	observe(el: Element) {
		observed.add(el)
	}
	unobserve(el: Element) {
		observed.delete(el)
	}
	disconnect() {}
}
class StubDOMMatrixReadOnly {
	m22 = 1
}
const saved: Record<string, unknown> = {}
function installStubs() {
	saved.RO = (globalThis as any).ResizeObserver
	saved.DM = (globalThis as any).DOMMatrixReadOnly
	;(globalThis as any).ResizeObserver = StubResizeObserver
	;(globalThis as any).DOMMatrixReadOnly = StubDOMMatrixReadOnly
	Object.defineProperty(HTMLElement.prototype, "clientWidth", {
		configurable: true,
		get: () => measured
	})
	Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
		configurable: true,
		get: () => 800
	})
	Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
		configurable: true,
		get: () => 600
	})
}
function removeStubs() {
	;(globalThis as any).ResizeObserver = saved.RO
	;(globalThis as any).DOMMatrixReadOnly = saved.DM
	delete (HTMLElement.prototype as any).clientWidth
	delete (HTMLElement.prototype as any).offsetWidth
	delete (HTMLElement.prototype as any).offsetHeight
}
const fire = () => {
	for (const cb of callbacks) {
		try {
			cb([...observed].map((target) => ({ target })))
		} catch {
			// the flow's own observers want measured boxes the stub has none of
		}
	}
}

let app: ReturnType<typeof mount> | null = null
beforeEach(() => {
	measured = 1000
	observed.clear()
	emitted.length = 0
	localStorage.clear()
	installStubs()
})
afterEach(() => {
	if (app) unmount(app)
	app = null
	listeners.clear()
	document.body.innerHTML = ""
	removeStubs()
})

const settle = async () => {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 50))
	flushSync()
}
const text = () => document.body.textContent ?? ""
const has = (sel: string) => document.body.querySelector(sel) !== null
const all = (sel: string) => [
	...document.body.querySelectorAll<HTMLElement>(sel)
]
const button = (label: string) =>
	all("button").find((b) => b.textContent?.trim() === label)
const toggle = () => button("Played order")
const marks = () => all('[data-testid="played-mark"]')
const rows = () => all('[data-testid="played-row"]')
const rowOf = (n: number) =>
	rows().find((r) => r.getAttribute("data-played-n") === String(n))!
const markOf = (n: number) =>
	marks().find((m) => m.getAttribute("data-played-n") === String(n))!

async function openFull(
	props: {
		sessionId?: number | null
		opensFrom?: "session" | "workspace"
		branchId?: number | null
	} = {
		sessionId: SESSION
	},
	answer: Record<string, unknown> | null = reply()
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
			onpick: () => {},
			onclose: () => {},
			...props
		}
	})
	await settle()
	listeners.get(interestKey("lorebooks:lineSpans", BOOK))?.(SPANS)
	await settle()
	button("Show the drawing")!.click()
	await vi.waitFor(() => {
		if (!has('[data-testid="line-navigator"]')) throw new Error("loading")
	})
	await settle()
	if (answer)
		listeners.get(interestKey("sessions:playedDates", SESSION))?.(answer)
	await settle()
	fire()
	await settle()
}

describe("Played order › the toggle", () => {
	test("is absent from the workspace, which asks nothing and is told nothing", async () => {
		await openFull({ opensFrom: "workspace", sessionId: SESSION })
		expect(has('[data-testid="line-drawing"]')).toBe(true)
		expect(toggle()).toBeUndefined()
		expect(emitted.some((e) => e.event === "sessions:playedDates")).toBe(
			false
		)
	})

	test("is absent when there is no session", async () => {
		await openFull({ sessionId: null })
		expect(toggle()).toBeUndefined()
		expect(emitted.some((e) => e.event === "sessions:playedDates")).toBe(
			false
		)
	})

	test("is absent with no played dates, and with a refused read", async () => {
		await openFull({ sessionId: SESSION }, reply({ dates: [], total: 0 }))
		expect(toggle()).toBeUndefined()
		listeners.get(interestKey("sessions:playedDates", SESSION))?.(
			reply({ error: "No access." })
		)
		await settle()
		expect(toggle()).toBeUndefined()
	})

	test("is absent where the drawing is not shown", async () => {
		await openFull()
		expect(toggle() !== undefined).toBe(true)
		measured = 400
		fire()
		await settle()
		expect(has('[data-testid="line-drawing"]')).toBe(false)
		expect(toggle()).toBeUndefined()
	})

	test("asks for the played dates when the full view shows, with the session's id", async () => {
		await openFull()
		expect(
			emitted.some(
				(e) =>
					e.event === "sessions:playedDates" &&
					e.params.sessionId === SESSION
			)
		).toBe(true)
	})
})

describe("Played order › drawn and listed", () => {
	test("off by default; pressed it draws a numbered mark per date and lists them in words", async () => {
		await openFull()
		expect(toggle()!.getAttribute("aria-pressed")).toBe("false")
		expect(marks().length).toBe(0)
		expect(has('[data-testid="played-order-list"]')).toBe(false)
		toggle()!.click()
		await settle()
		expect(toggle()!.getAttribute("aria-pressed")).toBe("true")
		expect(marks().map((m) => m.textContent?.trim())).toEqual([
			"1",
			"2",
			"3",
			"4"
		])
		expect(rows().length).toBe(4)
		expect(rowOf(1).textContent?.replace(/\s+/g, " ").trim()).toBe(
			"1 · Year 2 · The market · 3 messages"
		)
		expect(rowOf(2).textContent?.includes("1 message")).toBe(true)
		expect(rowOf(2).textContent?.includes("1 messages")).toBe(false)
		expect(rowOf(3).textContent?.includes("12 messages")).toBe(true)
		expect(
			text()
				.replace(/\s+/g, " ")
				.includes("drawn on the line it reads now: Main.")
		).toBe(true)
	})

	test("choosing a list row marks it and its mark; clicking a mark marks its row", async () => {
		await openFull()
		toggle()!.click()
		await settle()
		rowOf(2).click()
		await settle()
		expect(rowOf(2).getAttribute("aria-current")).toBe("true")
		expect(rowOf(1).getAttribute("aria-current")).toBe(null)
		expect(markOf(2).className.includes("preset-filled-primary-500")).toBe(
			true
		)
		expect(markOf(1).className.includes("preset-filled-primary-500")).toBe(
			false
		)
		markOf(4).click()
		await settle()
		expect(rowOf(4).getAttribute("aria-current")).toBe("true")
		expect(rowOf(2).getAttribute("aria-current")).toBe(null)
		expect(markOf(4).className.includes("preset-filled-primary-500")).toBe(
			true
		)
	})

	test("draws in both directions", async () => {
		await openFull()
		toggle()!.click()
		await settle()
		expect(marks().length).toBe(4)
		all("button")
			.find((b) => b.getAttribute("aria-label") === "Left to right")!
			.click()
		await settle()
		expect(localStorage.getItem(DIRECTION_KEY)).toBe("horizontal")
		expect(marks().length).toBe(4)
		expect(has('[data-testid="played-order-list"]')).toBe(true)
	})

	test("says the line has nothing dated when it is not placed", async () => {
		await openFull({ sessionId: SESSION, branchId: 3 })
		toggle()!.click()
		await settle()
		expect(marks().length).toBe(0)
		expect(rows().length).toBe(4)
		expect(
			text()
				.replace(/\s+/g, " ")
				.includes(
					"The line it reads now, C, has nothing dated, so they are listed here only."
				)
		).toBe(true)
	})

	test("says the cap and the undated messages", async () => {
		await openFull(
			{ sessionId: SESSION },
			reply({ total: 250, undated: 1 })
		)
		toggle()!.click()
		await settle()
		const said = text().replace(/\s+/g, " ")
		expect(said.includes("The newest 4 of 250 played dates.")).toBe(true)
		expect(
			said.includes("1 message has no story date and is left out.")
		).toBe(true)
		listeners.get(interestKey("sessions:playedDates", SESSION))?.(
			reply({ undated: 3 })
		)
		await settle()
		expect(
			text()
				.replace(/\s+/g, " ")
				.includes("3 messages have no story date and are left out.")
		).toBe(true)
	})
})

describe("playedMarks", () => {
	const model = lineColumns(
		[],
		[{ id: null, points: [point(2, "a"), point(5, "b")] }],
		null,
		null,
		DATES.map((d) => d.date)
	)

	test("places by x in one direction and by y in the other", () => {
		const v = playedMarks(model, DATES, null, "vertical")
		const h = playedMarks(model, DATES, null, "horizontal")
		expect(v.map((m) => m.n)).toEqual([1, 2, 3, 4])
		// Year 2, Year 5 and Year 4 are three distinct places along the axis.
		expect(new Set(v.map((m) => m.y)).size).toBe(3)
		expect(new Set(h.map((m) => m.x)).size).toBe(3)
		expect(v[0].y).toBeLessThan(v[3].y)
		expect(v[3].y).toBeLessThan(v[1].y)
		expect(h[0].x).toBeLessThan(h[3].x)
		expect(v[0].x).toBe(v[1].x)
		expect(h[0].y).toBe(h[1].y)
	})

	test("moves a repeated date's second mark 22px across the rail", () => {
		const v = playedMarks(model, DATES, null, "vertical")
		expect(v[2].y).toBe(v[0].y)
		expect(v[2].x - v[0].x).toBe(22)
		const h = playedMarks(model, DATES, null, "horizontal")
		expect(h[2].x).toBe(h[0].x)
		expect(h[2].y - h[0].y).toBe(22)
	})

	test("has no marks for a line that is not placed", () => {
		expect(playedMarks(model, DATES, 3, "vertical")).toEqual([])
	})
})
