/**
 * The line navigator (the full view of the line picker): the drawing beside
 * the same list and reading side, one selection, an Undated group, and the
 * hand-over to the list alone on a narrow box.
 *
 * Lines: main <- A (forked at Year 3) <- B (forked at Year 5), and C, a fork
 * with no date, no present and no points: the one line the drawing cannot place.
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
import { BookTime } from "$lib/client/lorebooks/time/bookTime.svelte"
import { interestKey } from "$lib/shared/sockets/interest"
import { formatDate } from "$lib/shared/lorebooks/storyDate"
import { DIRECTION_KEY } from "./direction"

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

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
		{ id: 2, points: [], pointCount: 0, sessions: [] },
		{ id: 3, points: [], pointCount: 0, sessions: [] }
	]
}
const PRESENT = { year: 6, month: 1, day: 2, hour: 9, minute: 30 }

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
let picks: Array<{ branchId: number | null; clock: unknown }> = []
beforeEach(() => {
	picks = []
	measured = 1000
	observed.clear()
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
const row = (name: string) =>
	all('[data-testid="line-row"]').find((r) => r.textContent?.includes(name))!
const node = (line: string) =>
	document.body.querySelector<HTMLElement>(
		`[data-testid="line-drawing-node"][data-line="${line}"]`
	)!
const undatedRows = () => all('[data-testid="line-undated-row"]')
const reading = () =>
	document.body
		.querySelector('[data-testid="line-reading"] h3')
		?.textContent?.trim()

async function openFull() {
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
			onclose: () => {}
		}
	})
	await settle()
	listeners.get(interestKey("lorebooks:lineSpans", BOOK))?.(SPANS)
	await settle()
	button("Show the drawing")!.click()
	// The drawing is a lazy import: on a loaded machine it takes longer than waitFor's default second.
	await vi.waitFor(
		() => {
			if (!has('[data-testid="line-navigator"]')) throw new Error("loading")
		},
		{ timeout: 15_000 }
	)
	await settle()
	fire()
	await settle()
}

describe("LineNavigator › one selection", () => {
	test("a drawing node selects its line in the list and the reading side", async () => {
		await openFull()
		expect(has('[data-testid="line-drawing"]')).toBe(true)
		node("1").click()
		await settle()
		expect(row("A").getAttribute("aria-current")).toBe("true")
		expect(reading()).toBe("A")
		expect(node("1").getAttribute("aria-current")).toBe("true")
	})

	test("key presses with the drawing mounted draw no shortcut warning", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
		try {
			await openFull()
			expect(has('[data-testid="line-drawing"]')).toBe(true)
			for (const type of ["keydown", "keyup"]) {
				window.dispatchEvent(new KeyboardEvent(type, { key: "a" }))
			}
			await settle()
			expect(
				warn.mock.calls.some((c) =>
					String(c[0]).includes("svelte-put/shortcut")
				)
			).toBe(false)
		} finally {
			warn.mockRestore()
		}
	})

	test("a list row marks the matching drawing node", async () => {
		await openFull()
		expect(node("2").getAttribute("aria-current")).toBe(null)
		row("B").click()
		await settle()
		expect(node("2").getAttribute("aria-current")).toBe("true")
		expect(node("1").getAttribute("aria-current")).toBe(null)
		expect(reading()).toBe("B")
	})
})

describe("LineNavigator › the hand-over", () => {
	test("when the drawing's own share is under 480px there is the list and the reading side, no drawing; the list carries the Undated group in its place", async () => {
		await openFull()
		expect(has('[data-testid="line-drawing"]')).toBe(true)
		expect(text().includes("Nothing on these lines is dated")).toBe(true)
		expect(has('[data-testid="line-undated-group"]')).toBe(false)
		measured = 400
		fire()
		await settle()
		expect(has('[data-testid="line-drawing"]')).toBe(false)
		expect(text().includes("Nothing on these lines is dated")).toBe(false)
		expect(has('[data-testid="line-undated-group"]')).toBe(true)
		expect(undatedRows().length).toBe(1)
		expect(has('[data-testid="line-list-half"]')).toBe(true)
		expect(has('[data-testid="line-reading"]')).toBe(true)
		// The drawing's own share is the box less the 24rem column and 1rem gap.
		measured = 879
		fire()
		await settle()
		expect(has('[data-testid="line-drawing"]')).toBe(false)
		measured = 880
		fire()
		await settle()
		expect(has('[data-testid="line-drawing"]')).toBe(true)
	})
})

describe("LineNavigator › the drawing's direction", () => {
	const pressed = (label: string) =>
		document.body
			.querySelector(
				`[data-testid="line-direction"] [aria-label="${label}"]`
			)
			?.getAttribute("aria-pressed")
	const press = async (label: string) => {
		document.body
			.querySelector<HTMLElement>(
				`[data-testid="line-direction"] [aria-label="${label}"]`
			)!
			.click()
		await settle()
	}

	test("Top to bottom is pressed by default; pressing Left to right flips both and remembers it", async () => {
		await openFull()
		expect(pressed("Top to bottom")).toBe("true")
		expect(pressed("Left to right")).toBe("false")
		await press("Left to right")
		expect(pressed("Top to bottom")).toBe("false")
		expect(pressed("Left to right")).toBe("true")
		expect(localStorage.getItem(DIRECTION_KEY)).toBe("horizontal")
	})

	test("the choice survives a remount", async () => {
		await openFull()
		await press("Left to right")
		unmount(app!)
		app = null
		document.body.innerHTML = ""
		await openFull()
		expect(pressed("Left to right")).toBe("true")
		expect(pressed("Top to bottom")).toBe("false")
	})

	test("the date cursor is in Left to right with the spelled date, and not in Top to bottom", async () => {
		await openFull()
		expect(has('[data-testid="line-drawing-cursor"]')).toBe(false)
		await press("Left to right")
		expect(has('[data-testid="line-drawing-cursor"]')).toBe(true)
		const cursor = document.body.querySelector(
			'[data-testid="line-drawing-cursor"]'
		)
		expect(cursor?.textContent?.includes(formatDate(PRESENT, null))).toBe(
			true
		)
		await press("Top to bottom")
		expect(has('[data-testid="line-drawing-cursor"]')).toBe(false)
	})

	test("the switch is absent where the drawing is not shown", async () => {
		await openFull()
		expect(has('[data-testid="line-direction"]')).toBe(true)
		measured = 400
		fire()
		await settle()
		expect(has('[data-testid="line-direction"]')).toBe(false)
		expect(has('[data-testid="line-drawing"]')).toBe(false)
	})
})

describe("LineNavigator › the drawing's accessibility tree", () => {
	test("edges and handles are hidden, handles are not focusable, no raw id is a name", async () => {
		await openFull()
		const edges = all(".svelte-flow__edge")
		const handles = all(".svelte-flow__handle")
		expect(handles.length > 0).toBe(true)
		expect(edges.length > 0).toBe(true)
		expect(
			edges.every((e) => e.getAttribute("aria-hidden") === "true")
		).toBe(true)
		expect(
			handles.every((h) => h.getAttribute("aria-hidden") === "true")
		).toBe(true)
		expect(handles.some((h) => h.hasAttribute("tabindex"))).toBe(false)
		const exposed = all("[aria-label]").filter(
			(el) => !el.closest('[aria-hidden="true"]')
		)
		expect(
			exposed.some((el) =>
				(el.getAttribute("aria-label") ?? "").includes("line:")
			)
		).toBe(false)
	})
})

describe("LineNavigator › Undated", () => {
	test("lists exactly the line with nothing dated, and its row selects in both", async () => {
		await openFull()
		expect(text().includes("Nothing on these lines is dated")).toBe(true)
		expect(undatedRows().length).toBe(1)
		const only = undatedRows()[0]
		expect(only.textContent?.includes("C")).toBe(true)
		expect(only.getAttribute("aria-label")).toBe("C")
		only.click()
		await settle()
		expect(only.getAttribute("aria-current")).toBe("true")
		expect(row("C").getAttribute("aria-current")).toBe("true")
		expect(reading()).toBe("C")
	})
})

describe("LineNavigator › keyboard and labels", () => {
	test("every line has exactly one tabbable control, none with tabindex -1", async () => {
		await openFull()
		const controls = [
			...all('[data-testid="line-drawing-node"]'),
			...undatedRows()
		]
		expect(controls.length).toBe(4)
		expect(controls.some((c) => c.getAttribute("tabindex") === "-1")).toBe(
			false
		)
		const labels = controls.map((c) => c.getAttribute("aria-label") ?? "")
		expect(new Set(labels).size).toBe(4)
		for (const name of ["Main", "A", "B", "C"]) {
			expect(labels.filter((l) => l.split(", ")[0] === name).length).toBe(
				1
			)
		}
	})

	test("a drawing node's label carries its list row's parts", async () => {
		await openFull()
		const labelOf = (line: string) => node(line).getAttribute("aria-label")!
		for (const [line, name] of [
			["main", "Main"],
			["1", "A"],
			["2", "B"]
		] as const) {
			const label = labelOf(line)
			const listed = row(name).textContent ?? ""
			expect(label.split(", ")[0]).toBe(name)
			expect(label.includes("In use")).toBe(listed.includes("In use"))
			expect(label.includes("present ")).toBe(listed.includes("present"))
			expect(label.includes("forked ")).toBe(listed.includes("forked"))
			expect(label.includes("Your session Evening game")).toBe(
				listed.includes("Your session Evening game")
			)
		}
		expect(labelOf("main").includes("In use")).toBe(true)
		expect(labelOf("main").includes("Your session Evening game")).toBe(true)
		expect(labelOf("2").includes("forked ")).toBe(true)
	})

	test("nothing in the dialog is disabled", async () => {
		await openFull()
		// The flow library's own zoom buttons disable themselves at a zoom limit.
		const own = (e: Element) => e.closest(".svelte-flow__controls") === null
		expect(all("[disabled]").filter(own).length).toBe(0)
		expect(has('[aria-disabled="true"]')).toBe(false)
	})
})
