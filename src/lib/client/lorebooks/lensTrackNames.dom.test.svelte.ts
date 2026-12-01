/**
 * The Show as track's icon buttons each carry their name in words: an
 * `aria-label` (the lens's label) and a `title` naming the lens and its
 * shortcut, so an icon is never the only thing that says what it does.
 *
 * ⚠ No DOM node is ever handed to `expect`: every check compares strings.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))

import LensTrack from "./LensTrack.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

async function settle() {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}

describe("Show as buttons are named in words", () => {
	test("each of the five buttons has an accessible name and a title", async () => {
		app = mount(LensTrack, {
			target: document.body,
			props: {
				value: "list",
				advancedControls: false,
				onselect: () => {}
			}
		})
		await settle()
		const buttons = [
			...document.querySelectorAll<HTMLButtonElement>(
				'[role="group"][aria-label="Show as"] button[data-lore-lens]'
			)
		].map((b) => ({
			name: b.getAttribute("aria-label"),
			title: b.getAttribute("title")
		}))
		expect(buttons.map((b) => b.name)).toEqual([
			"List",
			"Cards",
			"Tree",
			"Time",
			"Map"
		])
		expect(buttons.map((b) => b.title)).toEqual([
			"List (Alt+Shift+1)",
			"Cards (Alt+Shift+2)",
			"Tree (Alt+Shift+3)",
			"Time (Alt+Shift+5)",
			"Map (Alt+Shift+7)"
		])
	})
})
