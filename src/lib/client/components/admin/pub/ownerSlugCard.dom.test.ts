/**
 * Admin › General › Owner slug: unset with a suggestion, the field is
 * prefilled and the line says nothing is set yet; Save sends the typed slug.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false, browser: true }))

const { listeners, listen, emitted, socket } = vi.hoisted(() => {
	const listeners = new Map<string, Set<(msg: any) => void>>()
	const emitted: Array<[string, any]> = []
	return {
		listeners,
		emitted,
		listen: (key: string, handler: (msg: any) => void) => {
			let set = listeners.get(key)
			if (!set) listeners.set(key, (set = new Set()))
			set.add(handler)
			return () => set!.delete(handler)
		},
		socket: {
			emit: (event: string, payload: unknown) => emitted.push([event, payload]),
			on: () => {},
			off: () => {}
		}
	}
})
vi.mock("$lib/client/sockets/loadSockets.client", () => ({ useTypedSocket: () => socket }))
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: listen,
	requestWithInterest: (key: string, params: unknown, handler: any) => {
		emitted.push([key, params])
		return listen(key, handler)
	}
}))

import OwnerSlugCard from "./OwnerSlugCard.svelte"

const feed = (key: string, msg: unknown) => {
	for (const h of [...(listeners.get(key) ?? [])]) h(msg)
	flushSync()
}

let app: Record<string, any> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
	listeners.clear()
	emitted.length = 0
})

describe("OwnerSlugCard", () => {
	test("unset with a suggestion: prefilled, says it is not set yet, and Save sends the slug", () => {
		app = mount(OwnerSlugCard, { target: document.body })
		flushSync()
		expect(emitted.some(([e]) => e === "systemSettings:getOwnerSlug")).toBe(true)
		feed("systemSettings:getOwnerSlug", { ownerSlug: null, suggested: "acme" })
		const input = document.querySelector("input")!
		expect(input.value).toBe("acme")
		expect(document.body.textContent).toContain(
			"Not set yet — the first thing you copy or make here asks for it."
		)
		const save = [...document.querySelectorAll("button")].find(
			(b) => b.textContent?.trim() === "Save"
		)!
		save.click()
		flushSync()
		expect(emitted.filter(([e]) => e === "systemSettings:updateOwnerSlug")).toEqual([
			["systemSettings:updateOwnerSlug", { ownerSlug: "acme" }]
		])
	})

	test("a saved slug is confirmed in words, and the confirmation and a refusal clear when the field changes", () => {
		app = mount(OwnerSlugCard, { target: document.body })
		flushSync()
		feed("systemSettings:getOwnerSlug", { ownerSlug: "acme.lab", suggested: null })
		const input = document.querySelector("input")!
		const retype = (v: string) => {
			input.value = v
			input.dispatchEvent(new Event("input", { bubbles: true }))
			flushSync()
		}
		const save = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Save")!
		retype("walkpub")
		save.click()
		flushSync()
		feed("systemSettings:updateOwnerSlug", { success: true, ownerSlug: "walkpub" })
		expect(document.querySelector("[data-owner-slug-saved]")!.textContent).toContain("Saved")
		retype("walkpub2")
		expect(document.querySelector("[data-owner-slug-saved]")!.textContent!.trim()).toBe("")
		retype("core")
		save.click()
		flushSync()
		expect(document.querySelector('[role="alert"]')).not.toBeNull()
		retype("walkpub3")
		expect(document.querySelector('[role="alert"]')).toBeNull()
	})

	test("a refusal is one alert under the field, and an unusable slug is not sent", () => {
		app = mount(OwnerSlugCard, { target: document.body })
		flushSync()
		feed("systemSettings:getOwnerSlug", { ownerSlug: "acme.lab", suggested: null })
		expect(document.body.textContent).toContain(
			"Changing it names new items only; existing ids stay as they are."
		)
		const input = document.querySelector("input")!
		input.value = "core"
		input.dispatchEvent(new Event("input", { bubbles: true }))
		flushSync()
		const save = [...document.querySelectorAll("button")].find(
			(b) => b.textContent?.trim() === "Save"
		)!
		save.click()
		flushSync()
		expect(emitted.some(([e]) => e === "systemSettings:updateOwnerSlug")).toBe(false)
		expect(document.querySelector('[role="alert"]')!.textContent).toContain("'core' is Serene Pub's own name")
	})
})
