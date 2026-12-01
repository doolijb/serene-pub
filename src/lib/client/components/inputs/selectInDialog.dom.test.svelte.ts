/**
 * Select inside a modal dialog: the list lives in the dialog's content, out of
 * reach of the modal's `aria-hidden`, and each option is named by its label.
 * Outside a modal the list stays on `document.body`.
 */
import { afterEach, describe, expect, test } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"
import Harness from "./SelectInDialogHarness.test.svelte"
import Select from "./Select.svelte"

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

async function openList() {
	document
		.querySelector<HTMLButtonElement>(
			'button[aria-label="Show Month options"]'
		)!
		.click()
	await settle()
}

describe("Select in a modal dialog", () => {
	test("the list is inside the modal content and under no aria-hidden ancestor", async () => {
		app = mount(Harness, { target: document.body })
		await settle()
		await openList()
		const modal = document.querySelector<HTMLElement>(
			'[aria-modal="true"]'
		)!
		const list = document.querySelector<HTMLElement>('[role="listbox"]')!
		expect(modal).toBeTruthy()
		expect(list).toBeTruthy()
		expect(modal.contains(list)).toBe(true)
		expect(list.closest('[aria-hidden="true"]')).toBeNull()
	})

	test("each option is named by its label; a hint is its description", async () => {
		app = mount(Harness, { target: document.body })
		await settle()
		await openList()
		const options = [
			...document.querySelectorAll<HTMLElement>('[role="option"]')
		]
		expect(options.map((o) => o.getAttribute("aria-label"))).toEqual([
			"January",
			"February",
			"March"
		])
		const hinted = options[1]
		const id = hinted.getAttribute("aria-describedby")!
		expect(document.getElementById(id)?.textContent?.trim()).toBe(
			"Short month"
		)
		expect(options[0].getAttribute("aria-describedby")).toBeNull()
	})

	test("a non-modal dialog is not a target: the list stays on the body", async () => {
		app = mount(Harness, { target: document.body, props: { modal: false } })
		await settle()
		await openList()
		const list = document.querySelector<HTMLElement>('[role="listbox"]')!
		expect(document.querySelector('[aria-modal="true"]')).toBeNull()
		expect(list.closest('[role="dialog"]')).toBeNull()
	})
})

describe("Select outside any dialog", () => {
	test("the list is appended to document.body, outside the Select's subtree", async () => {
		const host = document.createElement("div")
		document.body.append(host)
		app = mount(Select, {
			target: host,
			props: {
				label: "Month",
				options: [{ value: "jan", label: "January" }],
				value: "jan"
			}
		})
		await settle()
		await openList()
		const list = document.querySelector<HTMLElement>('[role="listbox"]')!
		expect(host.contains(list)).toBe(false)
		expect(list.closest("body")).toBe(document.body)
	})
})
