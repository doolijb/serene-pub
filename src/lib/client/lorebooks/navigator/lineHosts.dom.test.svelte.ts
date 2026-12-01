/**
 * The hosts of the line picker in its workspace use: the line chip, Book
 * settings, and the Extend form.
 *
 * Lines: main <- A (id 1, forked at Year 3) <- B (id 2, forked at Year 5).
 * Presents: main Year 6, A Year 7, B none. Stored history rows: main at Year 2
 * and Year 5, and a fork row at Year 1 that is not main's first.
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
const { socket, listeners, emitted, spies } = vi.hoisted(() => {
	const emitted: Array<{ event: string; params: any }> = []
	const fn = () => {
		const calls: unknown[][] = []
		const f = (...args: unknown[]) => {
			calls.push(args)
		}
		f.calls = calls
		return f
	}
	return {
		emitted,
		socket: {
			emit: (event: string, params: any) => {
				emitted.push({ event, params })
			},
			on: () => {},
			off: () => {}
		},
		listeners: new Map<string, (msg: any) => void>(),
		spies: {
			toast: fn(),
			notify: fn()
		}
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
		requestWithInterest: declareInterest,
		getInterestContext: () => ({
			useInterest: declareInterest,
			declareInterest,
			requestWithInterest: declareInterest
		})
	}
})
vi.mock("$lib/client/sockets/loadSockets.client", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/typedSocket", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: {
		error: spies.toast,
		warning: spies.toast,
		info: spies.toast,
		success: spies.toast
	}
}))
vi.mock("$lib/client/utils/notify", () => ({
	notify: {
		error: spies.notify,
		warning: spies.notify,
		info: spies.notify,
		success: spies.notify
	}
}))

import LinePickerDialog from "./LinePickerDialog.svelte"
import BranchChip from "$lib/client/lorebooks/time/BranchChip.svelte"
import BookSettings from "$lib/client/lorebooks/BookSettings.svelte"
import LineHostsSwitchHarness from "./LineHostsSwitchHarness.test.svelte"
import { openBookTime } from "$lib/client/lorebooks/time/bookTime.svelte"
import {
	bookDataContext,
	staticBookData,
	type BookData
} from "$lib/client/lorebooks/bookData.svelte"
import { loreRoute } from "$lib/client/lorebooks/loreRoute.svelte"
import { interestKey } from "$lib/shared/sockets/interest"
import { HISTORY_TYPE_ID } from "$lib/shared/entries/types"
import { formatDate } from "$lib/shared/lorebooks/storyDate"

const BOOK = 7
const PRESENT = { year: 6, month: 1, day: 2, hour: 9, minute: 30 }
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
const BRANCHES = [lineRow(1, "A", null, 3), lineRow(2, "B", 1, 5)] as any[]
const histRow = (year: number, branchId: number | null) =>
	({
		id: year * 10 + (branchId ?? 0),
		branchId,
		year,
		month: null,
		day: null
	}) as any
const ROWS = [histRow(2, null), histRow(5, null), histRow(1, 1)]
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
			points: [point(5, "The flood")],
			pointCount: 1,
			sessions: []
		},
		{ id: 1, points: [], pointCount: 0, sessions: [] },
		{ id: 2, points: [], pointCount: 0, sessions: [] }
	]
}

function resetTime() {
	openBookTime.open(null)
	openBookTime.open(BOOK)
	openBookTime.applyLines({
		lorebookId: BOOK,
		lines: [
			lineRow(null, "Main", null, null),
			lineRow(1, "A", null, 3),
			lineRow(2, "B", 1, 5)
		]
	} as never)
	openBookTime.apply({
		lorebookId: BOOK,
		calendar: null,
		clocks: { main: null, branches: [] },
		presents: {
			main: PRESENT,
			branches: [
				{
					branchId: 1,
					present: {
						year: 7,
						month: null,
						day: null,
						hour: null,
						minute: null
					}
				}
			]
		},
		start: {
			branchId: null,
			date: { year: 10, month: 2, day: 3 },
			cause: "today"
		}
	} as never)
}

function bookData(
	over: Record<string, unknown> = {},
	provided = false
): BookData {
	const data = staticBookData(() => ({
		lorebookId: BOOK,
		rawRows: { [HISTORY_TYPE_ID]: ROWS },
		...over
	}))
	return provided
		? (Object.create(data, { readOnly: { get: () => true } }) as BookData)
		: data
}

let app: ReturnType<typeof mount> | null = null
beforeEach(() => {
	emitted.length = 0
	spies.toast.calls.length = 0
	spies.notify.calls.length = 0
	resetTime()
})
afterEach(() => {
	if (app) unmount(app)
	app = null
	listeners.clear()
	document.body.innerHTML = ""
	vi.restoreAllMocks()
})

const settle = async () => {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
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
const field = (part: string) =>
	document.body.querySelector<HTMLInputElement>(`input[id$="-${part}"]`)!
const type = async (el: HTMLInputElement, v: string) => {
	el.value = v
	el.dispatchEvent(new Event("input", { bubbles: true }))
	await settle()
}
const press = async (label: string) => {
	button(label)!.click()
	await settle()
}
const dialogText = () =>
	document.body.querySelector('[data-testid="line-picker-dialog"]')
		?.textContent ?? ""
const dialogOpen = () =>
	has('[data-testid="line-picker-dialog"]') &&
	dialogText().includes("Lines of this story")
const hint = () =>
	document.body.querySelector("#line-extend-hint")?.textContent?.trim() ?? ""
const refusal = () =>
	document.body
		.querySelector('[data-testid="line-extend-refusal"]')
		?.textContent?.trim() ?? ""
const emittedOf = (event: string) => emitted.filter((e) => e.event === event)

async function mountChip(
	over: { branchId?: number | null; access?: string } = {},
	onSwitch: (id: number | undefined) => void = () => {}
) {
	app = mount(BranchChip, {
		target: document.body,
		context: bookDataContext(
			bookData({ bookAccess: over.access ?? "owner" })
		),
		props: {
			lorebookId: BOOK,
			branches: BRANCHES,
			branchId: over.branchId ?? null,
			onSwitch
		}
	})
	await settle()
}
async function openPopover() {
	document.body.querySelector<HTMLElement>("[data-lore-branch]")!.click()
	await settle()
	await settle()
}
async function openLinesFromChip() {
	await openPopover()
	document.body.querySelector<HTMLElement>("[data-lore-open-lines]")!.click()
	await settle()
	listeners.get(interestKey("lorebooks:lineSpans", BOOK))?.(SPANS)
	await settle()
}

/** One host under two branches of an `{#if}`, as across the workspace's breakpoint. */
const ctl = $state({ wide: true })
async function mountSwitch(host: "chip" | "settings") {
	ctl.wide = true
	app = mount(LineHostsSwitchHarness, {
		target: document.body,
		context: new Map<unknown, unknown>([
			["userSettingsCtx", { settings: { showAdvancedControls: false } }],
			...bookDataContext(bookData())
		]),
		props: { host, ctl, branches: BRANCHES, lorebookId: BOOK }
	})
	await settle()
}
async function flip() {
	ctl.wide = !ctl.wide
	await settle()
	await settle()
}
const openLinesFrom = async (host: "chip" | "settings") => {
	if (host === "chip") await openLinesFromChip()
	else {
		await press("Open lines")
		listeners.get(interestKey("lorebooks:lineSpans", BOOK))?.(SPANS)
		await settle()
	}
}
const linesTrigger = (host: "chip" | "settings") =>
	host === "chip"
		? document.body.querySelector<HTMLElement>("[data-lore-branch]")
		: button("Open lines")

/** The dialog in its workspace use, inside a lorebook context. */
async function mountDialog(
	o: {
		data?: BookData
		branchId?: number | null
		opensFrom?: "workspace" | "session"
		spans?: unknown
	} = {}
) {
	const props: Record<string, unknown> = {
		open: true,
		lorebookId: BOOK,
		time: openBookTime,
		timeline: true,
		branchId: o.branchId ?? null,
		clock: null,
		onpick: () => {},
		onclose: () => {}
	}
	if (o.opensFrom !== "session") props.opensFrom = o.opensFrom ?? "workspace"
	app = mount(LinePickerDialog, {
		target: document.body,
		context: bookDataContext(o.data ?? bookData()),
		props: props as any
	})
	await settle()
	listeners.get(interestKey("lorebooks:lineSpans", BOOK))?.(o.spans ?? SPANS)
	await settle()
}

describe("The line chip opens the dialog", () => {
	test("Open lines opens the workspace dialog; Read this line switches", async () => {
		const switched: Array<number | undefined> = []
		await mountChip({ branchId: null }, (id) => switched.push(id))
		await openLinesFromChip()
		expect(dialogOpen()).toBe(true)
		row("A").click()
		await settle()
		await press("Read this line")
		expect(switched).toEqual([1])
	})

	test("the workspace dialog reads Close beside In use and Cancel beside another line", async () => {
		await mountChip({ branchId: null })
		await openLinesFromChip()
		expect(button("Close") !== undefined).toBe(true)
		expect(button("Cancel") === undefined).toBe(true)
		row("A").click()
		await settle()
		expect(button("Cancel") !== undefined).toBe(true)
		expect(button("Close") === undefined).toBe(true)
	})

	test("choosing main from a fork switches to undefined", async () => {
		const switched: Array<number | undefined> = []
		await mountChip({ branchId: 1 }, (id) => switched.push(id))
		await openLinesFromChip()
		expect(dialogOpen()).toBe(true)
		row("Main").click()
		await settle()
		await press("Read this line")
		expect(switched).toEqual([undefined])
	})
})

describe("The line chip keeps Rename and Delete", () => {
	test("the owner reading A has both; main and a share recipient have neither", async () => {
		await mountChip({ branchId: 1 })
		await openPopover()
		expect(button("Rename A") !== undefined).toBe(true)
		expect(button("Delete A") !== undefined).toBe(true)
		unmount(app!)
		app = null
		document.body.innerHTML = ""

		await mountChip({ branchId: null })
		await openPopover()
		expect(button("Open lines") !== undefined).toBe(true)
		expect(
			all("button").some((b) =>
				/^(Rename|Delete) /.test(b.textContent?.trim() ?? "")
			)
		).toBe(false)
		unmount(app!)
		app = null
		document.body.innerHTML = ""

		await mountChip({ branchId: 1, access: "shared" })
		await openPopover()
		expect(button("Open lines") !== undefined).toBe(true)
		expect(
			all("button").some((b) =>
				/^(Rename|Delete) /.test(b.textContent?.trim() ?? "")
			)
		).toBe(false)
	})

	test("Rename A emits the rename; Delete A emits the delete and switches to main", async () => {
		const switched: Array<number | undefined> = []
		await mountChip({ branchId: 1 }, (id) => switched.push(id))
		await openPopover()
		await press("Rename A")
		const input = document.body.querySelector<HTMLInputElement>(
			'input[aria-label="New name for A"]'
		)!
		await type(input, "Marrow")
		document.body
			.querySelector<HTMLElement>(
				'button[aria-label="Rename this line"]'
			)!
			.click()
		await settle()
		expect(emittedOf("amendments:renameBranch")).toEqual([
			{
				event: "amendments:renameBranch",
				params: { lorebookId: BOOK, id: 1, name: "Marrow" }
			}
		])

		emitted.length = 0
		await openPopover()
		if (!button("Delete A")) await openPopover()
		await press("Delete A")
		await press("Delete A")
		expect(emittedOf("amendments:deleteBranch")).toEqual([
			{
				event: "amendments:deleteBranch",
				params: { lorebookId: BOOK, id: 1 }
			}
		])
		expect(switched).toEqual([undefined])
	})

	test("Delete B, a fork of A, while reading B switches to A, not main", async () => {
		const switched: Array<number | undefined> = []
		await mountChip({ branchId: 2 }, (id) => switched.push(id))
		await openPopover()
		if (!button("Delete B")) await openPopover()
		await press("Delete B")
		await press("Delete B")
		expect(emittedOf("amendments:deleteBranch")).toEqual([
			{
				event: "amendments:deleteBranch",
				params: { lorebookId: BOOK, id: 2 }
			}
		])
		expect(switched).toEqual([1])
	})
})

describe("A share recipient", () => {
	test("switches lines from the chip and sees no Extend", async () => {
		const switched: Array<number | undefined> = []
		await mountChip({ branchId: null, access: "shared" }, (id) =>
			switched.push(id)
		)
		await openLinesFromChip()
		expect(dialogOpen()).toBe(true)
		row("A").click()
		await settle()
		await press("Read this line")
		expect(switched).toEqual([1])
		expect(has('[data-testid="line-extend"]')).toBe(false)
	})
})

describe("Book settings", () => {
	test("Open lines opens the dialog and a choice navigates to setBranch", async () => {
		const navigate = vi
			.spyOn(loreRoute, "navigate")
			.mockResolvedValue(undefined as never)
		app = mount(BookSettings, {
			target: document.body,
			context: new Map<unknown, unknown>([
				[
					"userSettingsCtx",
					{ settings: { showAdvancedControls: false } }
				],
				...bookDataContext(bookData())
			]),
			props: {
				lorebookId: BOOK,
				bookName: "Harbour",
				branchId: null,
				branchName: null,
				branches: BRANCHES,
				present: null,
				onSetClock: () => {},
				counts: { entries: 0, places: 0, cast: 0 },
				rowsByType: {},
				scenes: [],
				relationships: 0,
				readingInto: null,
				primaryRuleset: "core:ruleset/freeform@1",
				loreWriteMode: null,
				hasUnsavedChanges: false,
				onClose: () => {},
				onImport: () => {},
				onDuplicate: () => {},
				onDelete: () => {}
			} as any
		})
		await settle()
		expect(has("[data-book-settings-lines]")).toBe(true)
		expect(has('[data-testid="line-picker-dialog"]')).toBe(false)
		await press("Open lines")
		listeners.get(interestKey("lorebooks:lineSpans", BOOK))?.(SPANS)
		await settle()
		expect(dialogOpen()).toBe(true)
		row("A").click()
		await settle()
		await press("Read this line")
		expect(navigate.mock.calls.map((c) => c[0])).toEqual([
			{ type: "setBranch", branch: 1 }
		])
	})

	test("closing the dialog returns focus to Open lines", async () => {
		app = mount(BookSettings, {
			target: document.body,
			context: new Map<unknown, unknown>([
				[
					"userSettingsCtx",
					{ settings: { showAdvancedControls: false } }
				],
				...bookDataContext(bookData())
			]),
			props: {
				lorebookId: BOOK,
				bookName: "Harbour",
				branchId: null,
				branchName: null,
				branches: BRANCHES,
				present: null,
				onSetClock: () => {},
				counts: { entries: 0, places: 0, cast: 0 },
				rowsByType: {},
				scenes: [],
				relationships: 0,
				readingInto: null,
				primaryRuleset: "core:ruleset/freeform@1",
				loreWriteMode: null,
				hasUnsavedChanges: false,
				onClose: () => {},
				onImport: () => {},
				onDuplicate: () => {},
				onDelete: () => {}
			} as any
		})
		await settle()
		const opener = button("Open lines")!
		await press("Open lines")
		expect(dialogOpen()).toBe(true)
		await press("Close")
		await new Promise((r) => setTimeout(r, 50))
		await settle()
		expect(
			has('[data-testid="line-picker-dialog"][data-state="open"]')
		).toBe(false)
		expect(document.activeElement).toBe(opener)
	})
})

describe("Extend", () => {
	test("the owner on main: a later date moves the present, writing nothing else", async () => {
		await mountDialog()
		expect(has('[data-testid="line-extend"]')).toBe(true)
		await type(field("year"), "8")
		expect(hint()).toBe(
			`Moves the line's present to ${formatDate({ year: 8, month: null, day: null })}; nothing is written.`
		)
		emitted.length = 0
		await press("Extend")
		expect(emitted.filter((e) => e.event !== "lorebooks:lineSpans")).toEqual([
			{
				event: "lorebooks:setClock",
				params: {
					lorebookId: BOOK,
					branchId: null,
					clock: {
						year: 8,
						month: null,
						day: null,
						hour: null,
						minute: null
					}
				}
			}
		])
	})

	test("the owner on main: an earlier date starts an empty day; a refusal shows inline", async () => {
		await mountDialog()
		await type(field("year"), "1")
		expect(hint()).toBe(
			`Starts an empty day at ${formatDate({ year: 1, month: null, day: null })}.`
		)
		emitted.length = 0
		await press("Extend")
		const creates = emittedOf("entries:create")
		expect(creates.length).toBe(1)
		expect(emitted.length).toBe(1)
		const entry = creates[0].params.entry
		expect(entry.typeId).toBe(HISTORY_TYPE_ID)
		expect(entry.lorebookId).toBe(BOOK)
		expect(entry.branchId).toBe(null)
		expect(entry.year).toBe(1)
		expect(entry.content).toBe("")
		expect(entry.keys).toEqual([])
		expect("sessionId" in entry).toBe(false)

		listeners.get("entries:create:error")?.({
			error: "Year 1 is not in this lorebook's calendar."
		})
		await settle()
		expect(refusal()).toBe("Year 1 is not in this lorebook's calendar.")
		expect(spies.toast.calls.length).toBe(0)
		expect(spies.notify.calls.length).toBe(0)
	})

	test("after forwards: the dates are asked again and the sentence shows until another date is typed", async () => {
		await mountDialog()
		await type(field("year"), "8")
		emitted.length = 0
		await press("Extend")
		expect(emittedOf("lorebooks:lineSpans")).toEqual([
			{ event: "lorebooks:lineSpans", params: { lorebookId: BOOK } }
		])
		const done = () =>
			document.body.querySelector('[role="status"][data-testid="line-extend-done"]')
				?.textContent?.trim() ?? ""
		expect(done()).toBe(
			`The present of Main is now ${formatDate({ year: 8, month: null, day: null })}.`
		)
		await type(field("year"), "9")
		expect(done()).toBe("")
	})

	test("after backwards: the dates are asked again and the sentence shows until another line is chosen", async () => {
		await mountDialog()
		await type(field("year"), "1")
		emitted.length = 0
		await press("Extend")
		listeners.get(interestKey("entries:create", BOOK))?.({
			entry: {
				lorebookId: BOOK,
				typeId: HISTORY_TYPE_ID,
				branchId: null,
				year: 1,
				month: null,
				day: null
			}
		})
		await settle()
		expect(emittedOf("lorebooks:lineSpans")).toEqual([
			{ event: "lorebooks:lineSpans", params: { lorebookId: BOOK } }
		])
		const done = () =>
			document.body.querySelector('[role="status"][data-testid="line-extend-done"]')
				?.textContent?.trim() ?? ""
		expect(done()).toBe(
			`Started an empty day at ${formatDate({ year: 1, month: null, day: null })}.`
		)
		row("A").click()
		await settle()
		expect(done()).toBe("")
	})

	test("inside the span: the reason shows, no Extend, main's first from the stored rows", async () => {
		const spans = {
			lorebookId: BOOK,
			lines: [
				{
					id: null,
					points: [point(5, "The flood")],
					pointCount: 1,
					sessions: []
				}
			]
		}
		await mountDialog({ spans })
		await type(field("year"), "3")
		const d = (year: number) => formatDate({ year, month: null, day: null })
		expect(hint()).toBe(
			`${d(3)} is already inside this line, between ${d(2)} and ${formatDate(PRESENT)}.`
		)
		expect(button("Extend") === undefined).toBe(true)
	})

	test("on fork A: forwards extends it; before its present shows the fork reason", async () => {
		await mountDialog({ branchId: 1 })
		await type(field("year"), "9")
		emitted.length = 0
		await press("Extend")
		const sets = emittedOf("lorebooks:setClock")
		expect(sets.length).toBe(1)
		expect(sets[0].params.branchId).toBe(1)
		expect(sets[0].params.clock.year).toBe(9)

		await type(field("year"), "2")
		expect(hint().startsWith("A fork extends only forwards")).toBe(true)
		expect(button("Extend") === undefined).toBe(true)
	})

	test("absent for a share recipient, a provided book, timeline off, and the session use", async () => {
		await mountDialog({ data: bookData({ bookAccess: "shared" }) })
		expect(has('[data-testid="line-extend"]')).toBe(false)
		unmount(app!)
		app = null
		document.body.innerHTML = ""

		await mountDialog({ data: bookData({}, true) })
		expect(has('[data-testid="line-extend"]')).toBe(false)
		unmount(app!)
		app = null
		document.body.innerHTML = ""

		await mountDialog({ data: bookData({ timelineEnabled: false }) })
		expect(has('[data-testid="line-extend"]')).toBe(false)
		unmount(app!)
		app = null
		document.body.innerHTML = ""

		await mountDialog({ opensFrom: "session" })
		expect(has('[data-testid="line-extend"]')).toBe(false)
	})
})

describe("The session use", () => {
	test("keeps its title and its verbs", async () => {
		await mountDialog({ opensFrom: "session" })
		expect(dialogText().includes("Pick a line and date")).toBe(true)
		expect(button("Use this date") !== undefined).toBe(true)
		expect(button("Read this line") === undefined).toBe(true)
	})
})

describe("The presents are asked when the dialog opens", () => {
	test("stale presents are replaced by the reply, with no reload", async () => {
		openBookTime.apply({
			lorebookId: BOOK,
			calendar: null,
			clocks: { main: null, branches: [] },
			presents: { main: null, branches: [] },
			start: null
		} as never)
		listeners.set(
			interestKey("lorebooks:storyTime", BOOK),
			openBookTime.apply as (msg: any) => void
		)
		await mountDialog()
		expect(emittedOf("lorebooks:storyTime")).toEqual([
			{ event: "lorebooks:storyTime", params: { lorebookId: BOOK } }
		])
		const present = () =>
			document.body
				.querySelector('[data-testid="line-present"]')
				?.textContent?.trim() ?? ""
		expect(present()).toBe(
			"Nothing on this line is dated yet, and no clock is set on it."
		)
		listeners.get(interestKey("lorebooks:storyTime", BOOK))?.({
			lorebookId: BOOK,
			calendar: null,
			clocks: { main: null, branches: [] },
			presents: { main: PRESENT, branches: [] },
			start: null
		})
		await settle()
		expect(present()).toBe(`The line's present is ${formatDate(PRESENT)}.`)
	})
})

describe("Extend on the line's first day", () => {
	test("a date on main's first dated day says so", async () => {
		await mountDialog()
		await type(field("year"), "2")
		expect(hint()).toBe(
			`${formatDate({ year: 2, month: null, day: null })} is already this line's first day.`
		)
		expect(button("Extend") === undefined).toBe(true)
	})
})

describe("Focus after Extend", () => {
	const focusInExtend = () =>
		document.activeElement?.tagName === "INPUT" &&
		(document.activeElement?.closest('[data-testid="line-extend"]') ??
			null) !== null

	test("forwards: focus lands on the Extend date field", async () => {
		await mountDialog()
		await type(field("year"), "8")
		await press("Extend")
		await settle()
		expect(focusInExtend()).toBe(true)
	})

	test("backwards: focus lands on the Extend date field", async () => {
		await mountDialog()
		await type(field("year"), "1")
		await press("Extend")
		listeners.get(interestKey("entries:create", BOOK))?.({
			entry: {
				lorebookId: BOOK,
				typeId: HISTORY_TYPE_ID,
				branchId: null,
				year: 1,
				month: null,
				day: null
			}
		})
		await settle()
		expect(focusInExtend()).toBe(true)
	})
})

describe("The words say Main", () => {
	function mountSettings(branchName: string | null = null) {
		app = mount(BookSettings, {
			target: document.body,
			context: new Map<unknown, unknown>([
				["userSettingsCtx", { settings: { showAdvancedControls: false } }],
				...bookDataContext(bookData())
			]),
			props: {
				lorebookId: BOOK,
				bookName: "Harbour",
				branchId: null,
				branchName,
				branches: BRANCHES,
				present: null,
				onSetClock: () => {},
				counts: { entries: 0, places: 0, cast: 0 },
				rowsByType: {},
				scenes: [],
				relationships: 0,
				readingInto: null,
				primaryRuleset: "core:ruleset/freeform@1",
				loreWriteMode: null,
				hasUnsavedChanges: false,
				onClose: () => {},
				onImport: () => {},
				onDuplicate: () => {},
				onDelete: () => {}
			} as any
		})
		return settle()
	}

	test("the chip reads Main on main and Book settings reads Reading Main", async () => {
		await mountChip({ branchId: null })
		expect(
			document.body
				.querySelector("[data-lore-branch]")
				?.textContent?.trim() ?? ""
		).toBe("Main")
		expect(
			document.body
				.querySelector("[data-lore-branch]")
				?.getAttribute("data-lore-branch")
		).toBe("main")
		unmount(app!)
		app = null
		document.body.innerHTML = ""
		await mountSettings()
		expect(text().includes("Reading Main")).toBe(true)
	})

	test("the chip's popover has an accessible name", async () => {
		await mountChip({ branchId: 1 })
		await openPopover()
		const named = all('[role="dialog"]').some(
			(d) => d.getAttribute("aria-label") === "A"
		)
		expect(named).toBe(true)
	})

	describe("closing a dialog raises no derived_inert warning", () => {
		const inert = () => {
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
			return () =>
				warn.mock.calls.some((args) =>
					args.some((a) => String(a).includes("derived_inert"))
				)
		}
		const quiet = async () => {
			await settle()
			await new Promise((r) => setTimeout(r, 50))
			await settle()
		}
		const escape = async () => {
			document.body
				.querySelector('[data-testid="line-picker-dialog"]')
				?.dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "Escape",
						bubbles: true
					})
				)
			await quiet()
		}

		test("Book settings: Read this line", async () => {
			vi.spyOn(loreRoute, "navigate").mockResolvedValue(
				undefined as never
			)
			const warned = inert()
			await mountSettings()
			await press("Open lines")
			listeners.get(interestKey("lorebooks:lineSpans", BOOK))?.(SPANS)
			await settle()
			row("A").click()
			await settle()
			await press("Read this line")
			await quiet()
			expect(warned()).toBe(false)
		})

		test("Book settings: Escape", async () => {
			const warned = inert()
			await mountSettings()
			await press("Open lines")
			await escape()
			expect(warned()).toBe(false)
		})

		test("the line chip: Escape", async () => {
			const warned = inert()
			await mountChip({ branchId: null })
			await openLinesFromChip()
			await escape()
			expect(warned()).toBe(false)
		})

		test("the line chip: Escape, resize across the breakpoint, Escape", async () => {
			const warned = inert()
			await mountSwitch("chip")
			await openLinesFrom("chip")
			await flip()
			await escape()
			await flip()
			await quiet()
			expect(warned()).toBe(false)
		})

		test("Book settings: resize across the breakpoint, Escape, resize, reopen", async () => {
			const warned = inert()
			await mountSwitch("settings")
			await openLinesFrom("settings")
			await flip()
			await escape()
			await flip()
			await openLinesFrom("settings")
			await quiet()
			expect(warned()).toBe(false)
		})
	})
})

describe.each(["chip", "settings"] as const)(
	"The lines dialog survives the layout switch: %s",
	(host) => {
		const stateOpen = () =>
			all('[data-testid="line-picker-dialog"]').some(
				(el) => el.getAttribute("data-state") === "open"
			)
		test("open across the switch and back", async () => {
			await mountSwitch(host)
			await openLinesFrom(host)
			expect(dialogOpen()).toBe(true)
			await flip()
			expect(dialogOpen() && stateOpen()).toBe(true)
			await flip()
			expect(dialogOpen() && stateOpen()).toBe(true)
		})

		test("Escape after the switch closes it and focus returns to the trigger", async () => {
			await mountSwitch(host)
			await openLinesFrom(host)
			await flip()
			document.body
				.querySelector('[data-testid="line-picker-dialog"]')
				?.dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "Escape",
						bubbles: true
					})
				)
			await settle()
			await new Promise((r) => setTimeout(r, 50))
			await settle()
			expect(stateOpen()).toBe(false)
			expect(document.activeElement === linesTrigger(host)).toBe(true)
		})
	}
)
