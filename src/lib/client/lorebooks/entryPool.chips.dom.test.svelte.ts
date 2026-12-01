/**
 * The list's filter chips: one that would match nothing is not drawn unless it
 * is pressed, and the library chip says it adds.
 *
 * ⚠ No DOM node is ever handed to `expect`: every check compares a boolean or a string.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))
vi.mock("$lib/client/sockets/typedSocket", () => ({
	useTypedSocket: () => ({ emit: () => {}, on: () => {}, off: () => {} })
}))
vi.mock("$lib/client/utils/awaitReply", () => ({
	awaitReply: async (o: { params: any }) => ({ ...o.params })
}))

import EntryPool from "./EntryPool.svelte"
import { bookDataContext, staticBookData } from "./bookData.svelte"
import { descriptorForKind } from "./sections"
import { emptyFilters } from "./poolFilter"
import { WORLD_LORE_TYPE_ID } from "$lib/shared/entries/types"

const BOOK = 7
const descriptor = descriptorForKind(WORLD_LORE_TYPE_ID)!

const NONE = {
	readIn: 0,
	pinned: 0,
	off: 0,
	archived: 0,
	machineWritten: 0,
	needsKeywords: 0,
	library: 0,
	total: 0
}

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

async function draw(
	facets: Partial<typeof NONE>,
	filters: Record<string, any> = {},
	libraryName: string | null = null
) {
	const data = staticBookData(
		() =>
			({
				lorebookId: BOOK,
				rawRows: { [WORLD_LORE_TYPE_ID]: [] },
				bookAccess: "owner",
				timelineEnabled: true
			}) as any
	)
	app = mount(EntryPool, {
		target: document.body,
		props: {
			items: [],
			sourceOf: () => undefined,
			descriptorOf: () => descriptor,
			descriptor,
			libraryName,
			bindings: [],
			vectorizationEnabled: false,
			selectedKey: null,
			lens: "list",
			filters: { ...emptyFilters(), ...filters },
			facets: { ...NONE, ...facets },
			summary: "0 entries",
			orderBy: "name",
			mode: "desk",
			dimmedKeys: new Set(),
			onSelect: vi.fn(),
			onDelete: vi.fn(),
			onFilters: vi.fn(),
			onOrderBy: vi.fn(),
			onReorder: vi.fn()
		} as any,
		context: bookDataContext(data)
	})
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}

const group = (name: string) =>
	document.body.querySelector<HTMLElement>(
		`[role="group"][aria-label="${name}"]`
	)
const labels = (el: Element | null) =>
	[...(el?.querySelectorAll("button") ?? [])].map((b) =>
		(b.textContent ?? "").replace(/\s+/g, " ").trim()
	)

describe("filter chips", () => {
	test("only chips with something to match are drawn", async () => {
		await draw({ pinned: 2, total: 2 })
		expect(labels(group("States"))).toEqual(["Pinned 2"])
		const all = [...document.body.querySelectorAll("button")].map(
			(b) => b.textContent ?? ""
		)
		for (const gone of [
			"Off",
			"Archived",
			"Machine-written",
			"Read in last turn"
		])
			expect(all.some((t) => t.includes(gone))).toBe(false)
		expect(group("Chores") === null).toBe(true)
	})

	test("a pressed chip with no matches stays, pressed", async () => {
		await draw({}, { archived: true })
		const chip = [...group("States")!.querySelectorAll("button")].find(
			(b) => b.textContent?.includes("Archived")
		)
		expect(chip?.getAttribute("aria-pressed")).toBe("true")
	})

	test("the library chip says it adds, with the figure and a title", async () => {
		await draw({ library: 51 }, {}, "Vis Itineris library")
		const btn = document.body.querySelector<HTMLButtonElement>(
			"[data-library-chip] button"
		)!
		expect((btn.textContent ?? "").replace(/\s+/g, " ").trim()).toBe(
			"Include the Vis Itineris library 51"
		)
		expect(btn.getAttribute("title")).toBe(
			"Adds its 51 ready-made entries to this list, beside the book's own. They stay the library's until you edit a copy."
		)
		expect(btn.getAttribute("aria-pressed")).toBe("false")
	})

	test("a library with nothing for this list, not on, draws no chip", async () => {
		await draw({ library: 0 }, {}, "Vis Itineris library")
		expect(
			document.body.querySelector("[data-library-chip]") === null
		).toBe(true)
	})

	test("releasing a pressed zero-count chip moves focus to the next chip, else the previous", async () => {
		await draw(
			{ pinned: 2, archived: 0, off: 1, total: 3 },
			{ archived: true }
		)
		const chip = (name: string) =>
			[...group("States")!.querySelectorAll("button")].find((b) =>
				b.textContent?.includes(name)
			)!
		// Row order: Off, Archived. Archived is last, so the previous chip.
		chip("Archived").focus()
		chip("Archived").click()
		expect(document.activeElement === chip("Off")).toBe(true)
	})

	test("releasing a pressed zero-count chip with a chip after it focuses that one", async () => {
		await draw(
			{ pinned: 2, archived: 1, total: 3 },
			{ off: true }
		)
		const chip = (name: string) =>
			[...group("States")!.querySelectorAll("button")].find((b) =>
				b.textContent?.includes(name)
			)!
		// Row order: Pinned, Off (pressed, 0), Archived.
		chip("Off").focus()
		chip("Off").click()
		expect(document.activeElement === chip("Archived")).toBe(true)
	})

	test("releasing the only drawn chip focuses the sort control", async () => {
		await draw({}, { archived: true })
		const archived = [...group("States")!.querySelectorAll("button")].find(
			(b) => b.textContent?.includes("Archived")
		)!
		archived.focus()
		archived.click()
		expect(
			document.activeElement?.getAttribute("role") === "combobox"
		).toBe(true)
	})
})
