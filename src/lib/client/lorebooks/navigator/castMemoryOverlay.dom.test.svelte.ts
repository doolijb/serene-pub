/**
 * The Memory drawing in the line navigator: each member's sentence, the band,
 * the ring and the arrow, both directions, the per-member toggle, the opened
 * member's handles (keyboard), the refusal in words, and the narrow box.
 *
 * Lines: main <- A (id 1, forked at Year 3) <- B (id 2, forked at Year 5).
 * The workspace reads A, whose present is Year 6; main's is Year 8.
 *
 * ⚠ No DOM node is ever handed to `expect`: booleans and strings.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { createRawSnippet, flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: {
		success: vi.fn(),
		error: vi.fn(),
		info: vi.fn(),
		warning: vi.fn()
	}
}))

// Node's own `localStorage` global has no methods without a backing file.
const store = new Map<string, string>()
vi.stubGlobal("localStorage", {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k),
	clear: () => store.clear()
})

import { toaster } from "$lib/client/utils/toaster"
import LineNavigator from "./LineNavigator.svelte"
import type { CastMemory } from "$lib/shared/lorebooks/castMemory"
import type { MemoryDrawing } from "$lib/shared/lorebooks/castMemoryBands"

const BOOK = 7
const branch = (
	id: number,
	name: string,
	from: number | null,
	forkYear: number
) => ({
	id,
	lorebookId: BOOK,
	name,
	forkedFromBranchId: from,
	forkYear,
	forkMonth: null,
	forkDay: null
})
const BRANCHES = [branch(1, "A", null, 3), branch(2, "B", 1, 5)]
const treeLine = (id: number | null, name: string, parent: number | null) => ({
	type: "line" as const,
	value: `line:${id ?? "main"}`,
	branchId: id,
	name,
	parentId: parent,
	depth: id == null ? 0 : id === 1 ? 1 : 2,
	forkDate: null,
	present: null,
	sessions: [],
	points: [],
	pointCount: 0,
	children: []
})
const LINES = [treeLine(null, "Main", null), treeLine(1, "A", null), treeLine(2, "B", 1)]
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
		{ id: 1, points: [point(4, "The schism")], pointCount: 1, sessions: [] },
		{ id: 2, points: [], pointCount: 0, sessions: [] }
	]
}
const PRESENTS = {
	main: { year: 8, month: null, day: null },
	branches: [{ branchId: 1, present: { year: 6, month: null, day: null } }]
}
const y = (year: number) => ({ year, month: null, day: null })

const MAREN: CastMemory = {
	remembersAsOf: { branchId: null, date: y(4) },
	nothingBefore: y(2)
}
const ORRIN: CastMemory = { remembersAsOf: null, nothingBefore: y(3) }

const drawingOf = (
	onSave: MemoryDrawing["onSave"],
	opened: CastMemory = MAREN
): MemoryDrawing => ({
	opened: { castId: 1, name: "Maren", memory: opened },
	others: [{ castId: 2, name: "Orrin", memory: ORRIN }],
	reading: { branchId: 1, present: y(6) },
	...(onSave ? { onSave } : {})
})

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
	localStorage.clear()
	installStubs()
	for (const fn of Object.values(toaster)) (fn as any).mockClear()
})
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
	removeStubs()
})

const settle = async () => {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 50))
	flushSync()
}
const has = (sel: string) => document.body.querySelector(sel) !== null
const all = (sel: string) => [
	...document.body.querySelectorAll<HTMLElement>(sel)
]
const one = (sel: string) => document.body.querySelector<HTMLElement>(sel)!
const words = (el: Element | null | undefined) =>
	(el?.textContent ?? "").replace(/\s+/g, " ").trim()
const bands = () => all('[data-testid="memory-band"]')
const pointsOf = (castId: number) =>
	one(`[data-testid="memory-band"][data-cast-id="${castId}"] polyline`)
		.getAttribute("points")
const rows = () => all('[data-testid="memory-row"]')
const toggle = () => one('[data-testid="memory-toggle"]')
const key = (el: HTMLElement, k: string) => {
	const event = new KeyboardEvent("keydown", {
		key: k,
		bubbles: true,
		cancelable: true
	})
	el.dispatchEvent(event)
	return event
}

async function open(memoryDrawing: MemoryDrawing) {
	const snippet = createRawSnippet(() => ({
		render: () => "<div></div>"
	}))
	app = mount(LineNavigator, {
		target: document.body,
		props: {
			branches: BRANCHES,
			presents: PRESENTS,
			spans: SPANS,
			calendar: null,
			lines: LINES,
			selected: 1,
			inUse: null,
			cursor: null,
			onselect: () => {},
			list: snippet,
			panel: snippet,
			memoryDrawing
		} as never
	})
	await settle()
	fire()
	await settle()
}

describe("Memory drawing › words and picture", () => {
	test("the opened member's sentence is spelled out", async () => {
		await open(drawingOf(undefined))
		expect(words(rows()[0])).toBe(
			"Maren · remembers Main as of Year 4 · nothing before Year 2 · here on Year 6"
		)
		expect(words(rows()[1])).toBe(
			"Orrin · remembers up to here · nothing before Year 3 · here on Year 6"
		)
		expect(words(one('[data-testid="memory-drawing-list"]'))).toContain(
			"Here is the present of A: Year 6."
		)
	})

	test("a band, the bar, the ring and, for a travelled Memory, the arrow are drawn", async () => {
		await open(drawingOf(undefined))
		expect(bands().length).toBe(1)
		expect(has('[data-testid="memory-bar"]')).toBe(true)
		expect(has('[data-testid="memory-ring"]')).toBe(true)
		expect(has('[data-testid="memory-arrow"]')).toBe(true)
		expect(words(one('[data-testid="memory-label"]'))).toBe("Maren")
	})

	test("no arrow when the Memory has not travelled", async () => {
		await open(drawingOf(undefined, { remembersAsOf: null, nothingBefore: null }))
		expect(bands().length).toBe(1)
		expect(has('[data-testid="memory-ring"]')).toBe(true)
		expect(has('[data-testid="memory-arrow"]')).toBe(false)
		expect(has('[data-testid="memory-bar"]')).toBe(false)
	})

	test("both directions draw the band, with different points", async () => {
		await open(drawingOf(undefined))
		const vertical = pointsOf(1)
		all("button")
			.find((b) => b.getAttribute("aria-label") === "Left to right")!
			.click()
		await settle()
		expect(bands().length).toBe(1)
		const horizontal = pointsOf(1)
		expect(!!horizontal && horizontal !== vertical).toBe(true)
	})

	test("another member is listed with a toggle; pressing it draws a second band", async () => {
		await open(drawingOf(undefined))
		expect(toggle().getAttribute("aria-pressed")).toBe("false")
		expect(toggle().getAttribute("aria-label")).toBe("Draw Orrin on the lines")
		expect(bands().length).toBe(1)
		toggle().click()
		await settle()
		expect(toggle().getAttribute("aria-pressed")).toBe("true")
		expect(bands().length).toBe(2)
	})
})

describe("Memory drawing › handles", () => {
	test("are absent when nothing may be saved", async () => {
		await open(drawingOf(undefined))
		// The drawing is there: bands drawn, only the handles are not.
		expect(bands().length).toBe(1)
		expect(has('[data-testid="memory-bar"]')).toBe(true)
		expect(has('[data-testid="memory-handle-end"]')).toBe(false)
		expect(has('[data-testid="memory-handle-bar"]')).toBe(false)
	})

	test("are two sliders with their words when the fold can save", async () => {
		await open(drawingOf(vi.fn(async () => undefined)))
		expect(one('[data-testid="memory-handle-end"]').getAttribute("aria-label")).toBe(
			"Remembers as of"
		)
		expect(
			one('[data-testid="memory-handle-end"]').getAttribute("aria-valuetext")
		).toBe("Year 4 on Main")
		expect(one('[data-testid="memory-handle-bar"]').getAttribute("aria-label")).toBe(
			"Nothing before"
		)
		expect(
			one('[data-testid="memory-handle-bar"]').getAttribute("aria-valuetext")
		).toBe("Year 2")
	})

	test("a keyboard move then Enter saves once with the new Remembers as of", async () => {
		const onSave = vi.fn(async () => undefined)
		await open(drawingOf(onSave))
		const handle = one('[data-testid="memory-handle-end"]')
		const before = pointsOf(1)
		const moved = key(handle, "ArrowDown")
		expect(moved.defaultPrevented).toBe(true)
		await settle()
		expect(pointsOf(1)).not.toBe(before)
		expect(onSave).not.toHaveBeenCalled()
		key(handle, "Enter")
		await settle()
		expect(onSave).toHaveBeenCalledTimes(1)
		expect(onSave).toHaveBeenCalledWith({
			remembersAsOf: { branchId: null, date: y(5) }
		})
	})

	test("the bar handle moves Nothing before", async () => {
		const onSave = vi.fn(async () => undefined)
		await open(drawingOf(onSave))
		const handle = one('[data-testid="memory-handle-bar"]')
		key(handle, "ArrowDown")
		await settle()
		key(handle, "Enter")
		await settle()
		expect(onSave).toHaveBeenCalledTimes(1)
		expect(onSave).toHaveBeenCalledWith({ nothingBefore: y(3) })
	})

	test("Escape after a move saves nothing and the band returns", async () => {
		const onSave = vi.fn(async () => undefined)
		await open(drawingOf(onSave))
		const handle = one('[data-testid="memory-handle-end"]')
		const before = pointsOf(1)
		key(handle, "ArrowDown")
		await settle()
		expect(pointsOf(1)).not.toBe(before)
		const escape = key(handle, "Escape")
		expect(escape.defaultPrevented).toBe(true)
		await settle()
		expect(pointsOf(1)).toBe(before)
		expect(onSave).not.toHaveBeenCalled()
	})

	test("a refused save is said in words under the rows and never toasted", async () => {
		const onSave = vi.fn(async () => {
			throw new Error("That line has gone.")
		})
		await open(drawingOf(onSave))
		const handle = one('[data-testid="memory-handle-end"]')
		key(handle, "ArrowDown")
		await settle()
		key(handle, "Enter")
		await settle()
		expect(words(one('[data-testid="memory-drawing-refusal"]'))).toBe(
			"That line has gone."
		)
		for (const fn of Object.values(toaster))
			expect(fn as any).not.toHaveBeenCalled()
	})

	test("a Memory the rules refuse is said without calling the save", async () => {
		const onSave = vi.fn(async () => undefined)
		await open(
			drawingOf(onSave, { remembersAsOf: MAREN.remembersAsOf, nothingBefore: y(3) })
		)
		const handle = one('[data-testid="memory-handle-end"]')
		// Year 4 back to Year 3, then Year 2: earlier than Nothing before.
		key(handle, "ArrowUp")
		await settle()
		key(handle, "ArrowUp")
		await settle()
		key(handle, "Enter")
		await settle()
		expect(onSave).not.toHaveBeenCalled()
		expect(words(one('[data-testid="memory-drawing-refusal"]'))).toBe(
			"Nothing before can't be later than Remembers as of."
		)
	})
})

const pointer = (el: HTMLElement, type: string, x: number, y: number) => {
	const Event_ = (globalThis as any).PointerEvent ?? MouseEvent
	el.dispatchEvent(
		new Event_(type, {
			bubbles: true,
			cancelable: true,
			clientX: x,
			clientY: y,
			pointerId: 1
		})
	)
}
const endHandle = () => one('[data-testid="memory-handle-end"]')
const topOf = (el: HTMLElement) => Number.parseFloat(el.style.top)
const valueText = () => endHandle().getAttribute("aria-valuetext")

describe("Memory drawing › a deliberate move", () => {
	test("a press and release with a 1px move saves nothing and keeps a stored date past the drawing", async () => {
		const onSave = vi.fn(async () => undefined)
		await open(
			drawingOf(onSave, { remembersAsOf: { branchId: null, date: y(20) }, nothingBefore: y(2) })
		)
		expect(valueText()).toBe("Year 20 on Main")
		const handle = endHandle()
		pointer(handle, "pointerdown", 100, 100)
		pointer(handle, "pointermove", 100, 99)
		pointer(handle, "pointerup", 100, 99)
		await settle()
		expect(onSave).not.toHaveBeenCalled()
		expect(valueText()).toBe("Year 20 on Main")
		// Outward past the threshold does not cut it back either.
		pointer(handle, "pointerdown", 100, 100)
		pointer(handle, "pointermove", 100, 140)
		pointer(handle, "pointerup", 100, 140)
		await settle()
		expect(onSave).not.toHaveBeenCalled()
		expect(valueText()).toBe("Year 20 on Main")
	})

	test("a drag inward from a stored date past the drawing saves once", async () => {
		const onSave = vi.fn(async () => undefined)
		await open(
			drawingOf(onSave, { remembersAsOf: { branchId: null, date: y(20) }, nothingBefore: y(2) })
		)
		const handle = endHandle()
		pointer(handle, "pointerdown", 100, 400)
		pointer(handle, "pointermove", 100, 200)
		pointer(handle, "pointerup", 100, 200)
		await settle()
		expect(onSave).toHaveBeenCalledTimes(1)
		const part = (onSave.mock.calls[0] as any)[0]
		expect(part.remembersAsOf.branchId).toBe(null)
		expect(part.remembersAsOf.date).not.toEqual(y(20))
	})

	test("a real drag saves once with the snapped date", async () => {
		const onSave = vi.fn(async () => undefined)
		await open(drawingOf(onSave))
		const handle = endHandle()
		// One key step up is the tick before Year 4: its distance is the drag.
		const home = topOf(handle)
		key(handle, "ArrowUp")
		await settle()
		const step = topOf(endHandle()) - home
		expect(step).toBeLessThan(0)
		key(handle, "Escape")
		await settle()
		expect(topOf(endHandle())).toBe(home)
		pointer(handle, "pointerdown", 100, 400)
		pointer(handle, "pointermove", 100, 400 + step)
		pointer(handle, "pointerup", 100, 400 + step)
		await settle()
		expect(onSave).toHaveBeenCalledTimes(1)
		expect(onSave).toHaveBeenCalledWith({
			remembersAsOf: { branchId: null, date: y(3) }
		})
	})

	test("a stored date between two dated points, 1px of jitter: nothing saved", async () => {
		const onSave = vi.fn(async () => undefined)
		await open(
			drawingOf(onSave, {
				remembersAsOf: { branchId: null, date: { year: 4, month: 6, day: null } },
				nothingBefore: y(2)
			})
		)
		const before = valueText()
		const handle = endHandle()
		pointer(handle, "pointerdown", 100, 100)
		pointer(handle, "pointermove", 101, 101)
		pointer(handle, "pointerup", 101, 101)
		await settle()
		expect(onSave).not.toHaveBeenCalled()
		expect(valueText()).toBe(before)
	})

	test("an unsaved move is dropped when the handle loses focus", async () => {
		const onSave = vi.fn(async () => undefined)
		await open(drawingOf(onSave))
		const handle = endHandle()
		const before = valueText()
		const points = pointsOf(1)
		key(handle, "ArrowDown")
		await settle()
		expect(valueText()).not.toBe(before)
		handle.dispatchEvent(new FocusEvent("blur"))
		await settle()
		expect(valueText()).toBe(before)
		expect(pointsOf(1)).toBe(points)
		key(endHandle(), "Enter")
		await settle()
		expect(onSave).not.toHaveBeenCalled()
	})
})

describe("Memory drawing › a narrow box", () => {
	test("shows the list and no drawing", async () => {
		measured = 400
		await open(drawingOf(vi.fn(async () => undefined)))
		expect(has('[data-testid="line-drawing"]')).toBe(false)
		expect(rows().length).toBe(2)
		expect(has('[data-testid="memory-toggle"]')).toBe(false)
		expect(has('[data-testid="memory-band"]')).toBe(false)
	})
})
