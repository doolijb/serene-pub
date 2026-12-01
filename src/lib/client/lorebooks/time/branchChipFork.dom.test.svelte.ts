/**
 * The chip's fork form. On a lorebook that keeps a timeline a new fork always
 * carries a date: the moment being read, else where the line stands now
 * (`forkAtNow`), else one the person types. With no timeline the form is the
 * dateless one.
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
const { socket, emitted } = vi.hoisted(() => {
	const emitted: Array<{ event: string; params: any }> = []
	return {
		emitted,
		socket: {
			emit: (event: string, params: any) => {
				emitted.push({ event, params })
			},
			on: () => {},
			off: () => {}
		}
	}
})
vi.mock("$lib/client/sockets/interest.svelte", () => {
	const declareInterest = () => () => {}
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
	toaster: { error() {}, warning() {}, info() {}, success() {} }
}))
vi.mock("$lib/client/utils/notify", () => ({
	notify: { error() {}, warning() {}, info() {}, success() {} }
}))

import BranchChip from "./BranchChip.svelte"
import { openBookTime } from "./bookTime.svelte"
import {
	bookDataContext,
	staticBookData
} from "$lib/client/lorebooks/bookData.svelte"
import type { StoryCalendar } from "$lib/shared/lorebooks/storyDate"

const BOOK = 7
const CALENDAR = {
	months: Array.from({ length: 12 }, (_, i) => ({
		name: `Month${i + 1}`,
		days: 30
	}))
} as unknown as StoryCalendar
const BRANCHES = [
	{
		id: 1,
		lorebookId: BOOK,
		name: "A",
		forkedFromBranchId: null,
		forkYear: 3,
		forkMonth: null,
		forkDay: null
	}
] as any[]

function resetTime(forkAtNow?: unknown) {
	openBookTime.open(null)
	openBookTime.open(BOOK)
	openBookTime.apply({
		lorebookId: BOOK,
		calendar: CALENDAR,
		clocks: { main: null, branches: [] },
		presents: { main: null, branches: [] },
		start: { branchId: null, date: null, cause: "undated" },
		...(forkAtNow ? { forkAtNow } : {})
	} as never)
}

let app: ReturnType<typeof mount> | null = null
beforeEach(() => {
	emitted.length = 0
})
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

const settle = async () => {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}
const text = () => document.body.textContent ?? ""
const all = (sel: string) => [
	...document.body.querySelectorAll<HTMLElement>(sel)
]
const buttons = () => all("button").map((b) => b.textContent?.trim() ?? "")
const button = (label: string) =>
	all("button").find((b) => b.textContent?.trim() === label)
const forkButton = () =>
	all("button").find((b) => b.textContent?.trim().startsWith("Fork ") && b.textContent.trim() !== "Fork it")
const forkIt = () => button("Fork it") as HTMLButtonElement | undefined
const field = (part: string) =>
	document.body.querySelector<HTMLInputElement>(`input[id$="-${part}"]`)!
const type = async (el: HTMLInputElement, v: string) => {
	el.value = v
	el.dispatchEvent(new Event("input", { bubbles: true }))
	await settle()
}
const DATELESS = "with no fork date"

async function mountChip(
	over: {
		timeline?: boolean
		moment?: string
		branchId?: number | null
	} = {}
) {
	app = mount(BranchChip, {
		target: document.body,
		context: bookDataContext(
			staticBookData(() => ({
				lorebookId: BOOK,
				bookAccess: "owner",
				timelineEnabled: over.timeline ?? true
			}))
		),
		props: {
			lorebookId: BOOK,
			branches: BRANCHES,
			branchId: over.branchId ?? null,
			moment: over.moment,
			onSwitch: () => {}
		}
	})
	await settle()
	document.body.querySelector<HTMLElement>("[data-lore-branch]")!.click()
	await settle()
	await settle()
}
async function openForm() {
	forkButton()!.click()
	await settle()
}
const forks = () => emitted.filter((e) => e.event === "amendments:fork")
const reads = () => emitted.filter((e) => e.event === "lorebooks:storyTime")

describe("a fork on a dated lorebook", () => {
	test("reading a moment: the button and the emit carry the moment", async () => {
		resetTime({ main: { year: 9, month: null, day: null }, branches: [] })
		await mountChip({ moment: "Y3-2-4" })
		expect(forkButton()!.textContent!.trim()).toContain("at")
		expect(forkButton()!.textContent).toContain("Year 3")
		expect(buttons()).not.toContain("Fork Main")
		await openForm()
		expect(reads().length).toBe(0)
		expect(text()).not.toContain(DATELESS)
		expect(text()).toContain("the moment you are reading")
		expect(forkIt()!.disabled).toBe(true)
		await type(document.body.querySelector<HTMLInputElement>("#fork-name")!, "x")
		expect(forkIt()!.disabled).toBe(false)
		forkIt()!.click()
		await settle()
		expect(forks()[0]!.params).toMatchObject({
			name: "x",
			forkedFromBranchId: null,
			forkYear: 3,
			forkMonth: 2,
			forkDay: 4
		})
	})

	test("at now with a date for the line: the button reads Fork Main at the date", async () => {
		resetTime({ main: { year: 9, month: null, day: null }, branches: [] })
		await mountChip()
		expect(forkButton()!.textContent).toContain("Fork Main at ")
		expect(forkButton()!.textContent).toContain("9")
		expect(buttons()).not.toContain("Fork Main")
		await openForm()
		expect(reads().length).toBe(1)
		expect(reads()[0]!.params).toEqual({ lorebookId: BOOK })
		expect(text()).not.toContain(DATELESS)
		expect(text()).toContain("where Main stands now")
		expect(has("[data-story-date-field]")).toBe(false)
		await type(document.body.querySelector<HTMLInputElement>("#fork-name")!, "x")
		forkIt()!.click()
		await settle()
		expect(forks()[0]!.params).toMatchObject({
			forkYear: 9,
			forkMonth: null,
			forkDay: null
		})
	})

	test("a branch reads its own entry of forkAtNow", async () => {
		resetTime({
			main: { year: 9, month: null, day: null },
			branches: [{ branchId: 1, date: { year: 12, month: null, day: null } }]
		})
		await mountChip({ branchId: 1 })
		await openForm()
		await type(document.body.querySelector<HTMLInputElement>("#fork-name")!, "x")
		forkIt()!.click()
		await settle()
		expect(forks()[0]!.params).toMatchObject({
			forkedFromBranchId: 1,
			forkYear: 12
		})
	})

	test("no date known: Fork Main at a date…, and the form asks for one", async () => {
		resetTime({ main: null, branches: [] })
		await mountChip()
		expect(forkButton()!.textContent!.trim()).toBe("Fork Main at a date…")
		expect(buttons()).not.toContain("Fork Main")
		await openForm()
		expect(reads().length).toBe(1)
		expect(text()).not.toContain(DATELESS)
		expect(text()).toContain("needs the date it leaves")
		expect(has("[data-story-date-field]")).toBe(true)
		expect(text()).toContain("Fork date")
		await type(document.body.querySelector<HTMLInputElement>("#fork-name")!, "x")
		expect(forkIt()!.disabled).toBe(true)
		await type(field("year"), "5")
		expect(forkIt()!.disabled).toBe(false)
		// Picking a month leaves the popover open and the date set.
		document.body
			.querySelector<HTMLElement>("[data-scope=combobox][data-part=trigger]")!
			.click()
		await settle()
		const option = all("[role=option]").find(
			(o) => o.textContent?.trim() === "Month3"
		)!
		option.click()
		await settle()
		expect(has("#fork-name")).toBe(true)
		expect(forkIt()!.disabled).toBe(false)
		await type(field("day"), "6")
		forkIt()!.click()
		await settle()
		expect(forks()[0]!.params).toMatchObject({
			name: "x",
			forkYear: 5,
			forkMonth: 3,
			forkDay: 6
		})
	})

	test("a date the person typed is not replaced when the line's date arrives", async () => {
		resetTime({ main: null, branches: [] })
		await mountChip()
		await openForm()
		await type(document.body.querySelector<HTMLInputElement>("#fork-name")!, "x")
		await type(field("year"), "5")
		resetTime({ main: { year: 9, month: null, day: null }, branches: [] })
		await settle()
		expect(has("[data-story-date-field]")).toBe(true)
		expect(field("year").value).toBe("5")
		forkIt()!.click()
		await settle()
		expect(forks()[0]!.params).toMatchObject({ name: "x", forkYear: 5 })
	})

	test("a typed date with a problem keeps Fork it disabled", async () => {
		resetTime({ main: null, branches: [] })
		await mountChip()
		await openForm()
		await type(document.body.querySelector<HTMLInputElement>("#fork-name")!, "x")
		await type(field("year"), "5")
		await type(field("year"), "")
		expect(forkIt()!.disabled).toBe(true)
	})

	test("a year typed with a fraction keeps Fork it disabled and says why", async () => {
		resetTime({ main: null, branches: [] })
		await mountChip()
		await openForm()
		await type(document.body.querySelector<HTMLInputElement>("#fork-name")!, "x")
		await type(field("year"), "2026.5")
		expect(forkIt()!.disabled).toBe(true)
		expect(text()).toContain("A date needs a whole year.")
	})
})

describe("a fork on an undated lorebook", () => {
	test("the bare button and the dateless paragraph, with a null date", async () => {
		resetTime()
		await mountChip({ timeline: false })
		expect(forkButton()!.textContent!.trim()).toBe("Fork Main")
		await openForm()
		expect(reads().length).toBe(0)
		expect(text()).toContain(DATELESS)
		expect(text()).not.toContain("Move the moment")
		expect(has("[data-story-date-field]")).toBe(false)
		await type(document.body.querySelector<HTMLInputElement>("#fork-name")!, "x")
		forkIt()!.click()
		await settle()
		expect(forks()[0]!.params).toMatchObject({
			forkYear: null,
			forkMonth: null,
			forkDay: null
		})
	})
})

function has(sel: string) {
	return document.body.querySelector(sel) !== null
}
