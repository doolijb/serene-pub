/**
 * Select › groups: options that name a `group` are drawn under one heading
 * each, `groupKey` keeps two groups with the same heading apart, and a list
 * with no `group` anywhere stays flat.
 */
import { afterEach, describe, expect, test } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"
import Select from "./Select.svelte"

/** The options' shape as this test uses it (`SelectOption` in `Select.svelte`). */
type SelectOption = { value: string; label: string; group?: string; groupKey?: string }

let app: ReturnType<typeof mount> | null = null
let host: HTMLElement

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

async function open(options: SelectOption[], onValueChange?: (v: string) => void) {
	host = document.createElement("div")
	document.body.append(host)
	app = mount(Select, {
		target: host,
		props: { label: "Turn order", options, value: "a", onValueChange }
	})
	await settle()
	host.querySelector<HTMLButtonElement>('button[aria-label="Show Turn order options"]')!.click()
	await settle()
}

const groups = () => [...document.querySelectorAll<HTMLElement>('[role="group"]')]

/** The text of the element each group's `aria-labelledby` points at. */
const groupNames = () =>
	groups().map((g) => {
		const id = g.getAttribute("aria-labelledby") ?? ""
		return id ? (document.getElementById(id)?.textContent?.trim() ?? "") : ""
	})

const optionLabels = () =>
	[...document.querySelectorAll<HTMLElement>('[role="option"]')].map((o) => o.textContent?.trim())

describe("Select groups", () => {
	test("no option names a group: a flat list, no group, no heading", async () => {
		await open([
			{ value: "a", label: "Alpha" },
			{ value: "b", label: "Beta" }
		])
		expect(groups().length).toBe(0)
		expect(optionLabels()).toEqual(["Alpha", "Beta"])
	})

	test("two groups with the same heading and different keys are two named groups", async () => {
		await open([
			{ value: "a", label: "Alpha" },
			{ value: "b", label: "Beta", group: "Tricks", groupKey: "one" },
			{ value: "c", label: "Gamma", group: "Tricks", groupKey: "one" },
			{ value: "d", label: "Delta", group: "Tricks", groupKey: "two" }
		])
		expect(groups().length).toBe(2)
		expect(groupNames()).toEqual(["Tricks", "Tricks"])
		expect(groups().map((g) => g.querySelectorAll('[role="option"]').length)).toEqual([2, 1])
	})

	test("ungrouped options come first and sit under no heading", async () => {
		await open([
			{ value: "a", label: "Alpha" },
			{ value: "b", label: "Beta" },
			{ value: "c", label: "Gamma", group: "Tricks" }
		])
		expect(groups().length).toBe(1)
		expect(groupNames()).toEqual(["Tricks"])
		expect(groups()[0].querySelectorAll('[role="option"]').length).toBe(1)
		expect(optionLabels()).toEqual(["Alpha", "Beta", "Gamma"])
	})

	test("without a groupKey the heading is the group", async () => {
		await open([
			{ value: "a", label: "Alpha", group: "Tricks" },
			{ value: "b", label: "Beta", group: "Tricks" }
		])
		expect(groups().length).toBe(1)
	})

	test("clicking an option writes its value", async () => {
		const writes: string[] = []
		await open(
			[
				{ value: "a", label: "Alpha" },
				{ value: "c", label: "Gamma", group: "Tricks", groupKey: "one" }
			],
			(v) => writes.push(v)
		)
		const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
			(o) => o.textContent?.trim() === "Gamma"
		)
		option!.click()
		await settle()
		expect(writes).toEqual(["c"])
	})
})

describe("Select trigger", () => {
	test("the chevron is a 24px target", async () => {
		await open([{ value: "a", label: "Alpha" }])
		const trigger = host.querySelector('button[aria-label="Show Turn order options"]')!
		expect((trigger.getAttribute("class") ?? "").split(/\s+/).includes("size-6")).toBe(true)
	})
})
