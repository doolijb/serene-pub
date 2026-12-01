/**
 * The book row's counts are named in words, with the figure, for the title and
 * for assistive tech; a kind at zero draws none. The fit line is left-aligned.
 *
 * ⚠ No DOM node is ever handed to `expect`: every check compares a boolean or a string.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))
vi.mock("$app/navigation", () => ({
	replaceState: vi.fn(),
	goto: vi.fn(),
	pushState: vi.fn(),
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn(),
	onNavigate: vi.fn()
}))
vi.mock("$app/state", () => ({
	page: { url: new URL("http://localhost/"), state: {}, params: {} }
}))

import LorebookListItem from "./LorebookListItem.svelte"
import {
	HISTORY_TYPE_ID,
	LOCATION_TYPE_ID,
	WORLD_LORE_TYPE_ID
} from "$lib/shared/entries/types"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

const render = (props: Record<string, unknown>) => {
	const host = document.createElement("div")
	document.body.append(host)
	app = mount(LorebookListItem, {
		target: host,
		props: {
			lorebook: { id: 1, name: "Saltmarsh" },
			showControls: false,
			...props
		}
	})
	flushSync()
	return host
}
const count = (host: Element, key: string) =>
	host.querySelector<HTMLElement>(`[data-lorebook-count="${key}"]`)

describe("the book row's counts", () => {
	test("each count is a phrase in words, singular or plural", () => {
		const host = render({
			bindingsCount: 7,
			entryCounts: {
				[WORLD_LORE_TYPE_ID]: 11,
				[LOCATION_TYPE_ID]: 1,
				[HISTORY_TYPE_ID]: 0
			}
		})
		const cases: Array<[string, string]> = [
			["cast", "7 cast members"],
			[WORLD_LORE_TYPE_ID, "11 world lore entries"],
			[LOCATION_TYPE_ID, "1 place"]
		]
		for (const [key, words] of cases) {
			expect(count(host, key)?.getAttribute("title")).toBe(words)
			expect(
				count(host, key)?.querySelector(".sr-only")?.textContent
			).toBe(words)
		}
		expect(count(host, HISTORY_TYPE_ID) === null).toBe(true)
	})

	test("the fit line is left-aligned", () => {
		const host = render({
			lorebook: { id: 1, name: "Saltmarsh" }
		})
		expect(
			host
				.querySelector("[data-rules-fit]")
				?.classList.contains("text-left")
		).toBe(true)
	})
})
