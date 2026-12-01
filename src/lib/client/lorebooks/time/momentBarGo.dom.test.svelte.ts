/**
 * The moment bar's Go is never a disabled control: pressed (or Entered) while
 * the date has a problem, it says the sentence in the hint line.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: false, building: false, browser: true }))
vi.mock("$lib/client/sockets/socketInstance", () => ({
	getSocket: () => ({ emit: () => {}, on: () => {}, off: () => {} }),
	setSocket: () => {}
}))

import MomentBar from "./MomentBar.svelte"
import { NEEDS_YEAR_SENTENCE } from "$lib/shared/lorebooks/storyDateField"

let app: Record<string, any> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

async function openForm(onMoment: (key?: string) => void) {
	const target = document.createElement("div")
	document.body.append(target)
	app = mount(MomentBar, { target, props: { onMoment, onOpenTimeline: () => {} } })
	flushSync()
	const open = [...document.body.querySelectorAll("button")].find((b) =>
		b.textContent?.includes("Go to date")
	)!
	open.click()
	await tick()
	return document.body.querySelector<HTMLFormElement>("[data-lore-moment-go]")!
}

const goButton = (form: HTMLFormElement) =>
	form.querySelector<HTMLButtonElement>("button[type=submit]")!
const hint = (form: HTMLFormElement) =>
	form.querySelector("[id$='-go-hint']")!.textContent!.trim()
const sentenceCount = (form: HTMLFormElement) =>
	(form.textContent ?? "").split(NEEDS_YEAR_SENTENCE).length - 1

describe("the moment bar's Go", () => {
	test("is enabled with an empty field; pressing it says a date needs a year", async () => {
		const moments: string[] = []
		const form = await openForm((k) => moments.push(k ?? ""))
		expect(goButton(form).disabled).toBe(false)
		expect(hint(form)).not.toContain(NEEDS_YEAR_SENTENCE)
		goButton(form).click()
		await tick()
		expect(hint(form)).not.toContain(NEEDS_YEAR_SENTENCE)
		expect(sentenceCount(form)).toBe(1)
		expect(form.querySelector("[data-story-date-field] [role=alert]")?.textContent).toContain(
			NEEDS_YEAR_SENTENCE
		)
		expect(moments).toEqual([])
		expect(form.querySelector("[data-story-date-field] input")!.getAttribute("aria-describedby")).toContain(
			form.querySelector("[id$='-go-hint']")!.id
		)
	})

	test("Enter in the form behaves like a press", async () => {
		const moments: string[] = []
		const form = await openForm((k) => moments.push(k ?? ""))
		form.requestSubmit()
		await tick()
		expect(sentenceCount(form)).toBe(1)
		expect(moments).toEqual([])
	})

	test("a valid date goes", async () => {
		const moments: string[] = []
		const form = await openForm((k) => moments.push(k ?? ""))
		const year = form.querySelector<HTMLInputElement>("input[id$='-year']")!
		year.value = "5"
		year.dispatchEvent(new Event("input", { bubbles: true }))
		await tick()
		goButton(form).click()
		await tick()
		expect(moments.length).toBe(1)
	})
})
