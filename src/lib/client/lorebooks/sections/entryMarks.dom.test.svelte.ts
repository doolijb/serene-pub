/**
 * An entry's priority chip names the priority in words: in its title, to
 * assistive tech at the row size, and as visible text at the editor size.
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

import EntryMarks from "./EntryMarks.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

const draw = (entry: Record<string, any>, size: "sm" | "lg" = "sm") => {
	const host = document.createElement("div")
	document.body.append(host)
	app = mount(EntryMarks, {
		target: host,
		props: { entry, vectorizationEnabled: false, size }
	})
	flushSync()
	return host
}
const mark = (host: Element) =>
	host.querySelector<HTMLElement>("[data-priority-mark]")

describe("the priority chip", () => {
	test("row size: title in words, accessible name in words, glyphs hidden", () => {
		const chip = mark(draw({ priority: 3 }))!
		expect(
			chip
				.getAttribute("title")
				?.startsWith("Very high priority. Higher priorities")
		).toBe(true)
		expect(chip.querySelector(".sr-only")?.textContent).toBe(
			"Very high priority"
		)
		const glyphs = [...chip.querySelectorAll("svg")]
		expect(glyphs.length).toBe(3)
		expect(
			glyphs.every((g) => g.getAttribute("aria-hidden") === "true")
		).toBe(true)
	})

	test("editor size: the visible text is the sentence-case words", () => {
		const chip = mark(draw({ priority: 2 }, "lg"))!
		expect(chip.textContent?.trim()).toBe("High priority")
	})

	test("a pinned entry has no priority chip", () => {
		expect(mark(draw({ priority: 2, constant: true })) === null).toBe(true)
	})
})
