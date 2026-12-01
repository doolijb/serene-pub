/**
 * The history entry's When fields are the shared story date field: Year is
 * first in the field the Loose ends row focuses, an emptied Year leaves the
 * draft with no year (which Save refuses), and a typed date writes the draft's
 * year, month and day as numbers.
 *
 * ⚠ No DOM node is ever handed to `expect`: booleans, strings and plain data.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false }))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: { success() {}, error() {}, info() {}, warning() {} }
}))
vi.mock("$lib/client/sockets/typedSocket", () => ({
	useTypedSocket: () => ({ emit: () => {}, on: () => {}, off: () => {} })
}))
vi.mock("$lib/client/sockets/interest.svelte", async (original) => ({
	...(await original<Record<string, unknown>>()),
	getInterestContext: () => ({
		useInterest: () => {},
		declareInterest: () => () => {},
		requestWithInterest: () => {}
	})
}))

import { NEEDS_YEAR_SENTENCE } from "$lib/shared/lorebooks/storyDateField"
import { SECTION_DESCRIPTORS } from "./index"
import HistoryEditor from "./HistoryEditor.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

function draw(initial: Record<string, any>) {
	const draft = $state<Record<string, any>>({ ...initial })
	app = mount(HistoryEditor, {
		target: document.body,
		props: {
			lorebookId: 1,
			draft,
			source: null,
			isNew: true,
			bindings: [],
			vectorizationEnabled: false,
			siblings: []
		}
	})
	flushSync()
	return draft
}

const part = (name: string) =>
	document.body.querySelector<HTMLInputElement>(`input[id$="-${name}"]`)!
const type = async (name: string, text: string) => {
	const input = part(name)
	input.value = text
	input.dispatchEvent(new Event("input", { bubbles: true }))
	await tick()
	flushSync()
}
const text = () => document.body.textContent ?? ""

describe("HistoryEditor › the When field", () => {
	test("the date area is the shared field, with Year the first control of data-lore-field=date", () => {
		draw({ year: 2055, month: 3, day: 1, content: "", keywords: [] })
		const field = document.body.querySelector('[data-lore-field="date"]')!
		expect(field.querySelector("[data-story-date-field]") !== null).toBe(true)
		const first = field.querySelector<HTMLElement>(
			'input:not([type="hidden"]):not([disabled])'
		)!
		expect(first.id.endsWith("-year")).toBe(true)
		expect(first.getAttribute("type")).toBe("number")
	})

	test("typing writes the draft's year, month and day as numbers", async () => {
		const draft = draw({ year: null, month: null, day: null })
		await type("year", "2055")
		expect(draft.year).toBe(2055)
		expect(draft.month).toBeNull()
		expect(draft.day).toBeNull()
		await type("month", "3")
		await type("day", "9")
		expect([draft.year, draft.month, draft.day]).toEqual([2055, 3, 9])
	})

	test("an emptied Year leaves the draft with no year, which Save refuses, and says the sentence once", async () => {
		const draft = draw({ year: 2055, month: 3, day: 1 })
		await type("year", "")
		expect(draft.year).toBeNull()
		expect(text().split(NEEDS_YEAR_SENTENCE).length - 1).toBe(1)
		const history = SECTION_DESCRIPTORS.find((d) => d.id === "history")!
		expect(history.validate(draft, [])).toBe(false)
		await type("year", "2056")
		expect(draft.year).toBe(2056)
		expect(draft.month).toBe(3)
		expect(history.validate(draft, [])).toBe(true)
	})

	test("a draft changed from outside is what the field shows", async () => {
		const draft = draw({ year: 2055, month: null, day: null })
		draft.year = 2060
		await tick()
		flushSync()
		expect(part("year").value).toBe("2060")
	})

	test("the heading When stays visible beside the field, and the field's legend is hidden", () => {
		draw({ year: 2055 })
		const field = document.body.querySelector('[data-lore-field="date"]')!
		expect(field.firstElementChild?.textContent?.trim()).toBe("When")
		expect(
			field.querySelector("legend")?.className.includes("sr-only")
		).toBe(true)
	})
})
