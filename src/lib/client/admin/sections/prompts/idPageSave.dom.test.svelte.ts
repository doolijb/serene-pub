/**
 * Admin › Prompts › a prompt: after a save that stays on the page, the form
 * is clean — its saved snapshot is what the server answered.
 *
 * ⚠ No DOM node is ever handed to `expect`: booleans, strings and plain data.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false }))

const { listeners, listen, request, socket, emitted, page } = vi.hoisted(() => {
	const listeners = new Map<string, Set<(msg: any) => void>>()
	const listen = (key: string, handler: (msg: any) => void) => {
		let set = listeners.get(key)
		if (!set) listeners.set(key, (set = new Set()))
		set.add(handler)
		return () => set!.delete(handler)
	}
	const emitted: Array<[string, any]> = []
	return {
		listeners,
		listen,
		request: (key: string, _params: unknown, handler: (msg: any) => void) =>
			listen(key, handler),
		emitted,
		socket: {
			emit: (event: string, params: any) => void emitted.push([event, params]),
			on: () => {},
			off: () => {}
		},
		page: { url: new URL("http://localhost/admin/prompts/7"), params: { id: "7" } }
	}
})
vi.mock("$lib/client/sockets/typedSocket", () => ({ useTypedSocket: () => socket }))
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: listen,
	useInterest: listen,
	requestWithInterest: request,
	getAdminInterestContext: () => ({
		declareInterest: listen,
		useInterest: listen,
		requestWithInterest: request
	})
}))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: { error: () => {}, warning: () => {}, info: () => {}, success: () => {} }
}))
vi.mock("$lib/client/admin/adminRouter.svelte", () => ({
	adminGoto: () => Promise.resolve(),
	adminPage: page,
	adminUnsavedEdits: () => {},
	adminRouter: { setQuery: () => {}, path: "/admin/prompts/7" },
	interceptAdminLink: () => {}
}))

import IdPage from "./IdPage.svelte"

let app: Record<string, any> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
	listeners.clear()
	emitted.length = 0
})

const prompt = (over: Record<string, unknown> = {}) => ({
	id: 7,
	poolId: "core:node/reply#prompts",
	poolLabel: "Reply · Prompts",
	createdForSpecId: 5,
	name: "Mine",
	isImmutable: false,
	hidden: false,
	fields: { system: "Be brief." },
	archived: {},
	usedBy: [],
	...over
})
const library = (p: Record<string, unknown>) => ({
	prompts: [p],
	pipelines: [
		{
			specId: 5,
			slug: "core:spec/x",
			name: "X",
			label: "X · Story",
			promptPools: ["core:node/reply#prompts"],
			genres: [{ id: "core:genre/story", name: "Story" }]
		}
	],
	promptPools: []
})
const fire = (key: string, msg: unknown) => {
	for (const h of [...(listeners.get(key) ?? [])]) h(msg)
}
const unsaved = () => document.body.textContent!.includes("Unsaved changes")

describe("a prompt's page after Save and continue editing", () => {
	test("is clean when the server answers with the saved row", async () => {
		const target = document.createElement("div")
		document.body.append(target)
		app = mount(IdPage, { target })
		flushSync()
		fire("pipelines:library", library(prompt()))
		await tick()
		await tick()
		expect(unsaved()).toBe(false)

		const area = document.body.querySelector<HTMLTextAreaElement>(
			"#prompt-admin-field-system"
		)!
		area.value = "Be brief.\r\nAnd kind."
		area.dispatchEvent(new Event("input", { bubbles: true }))
		await tick()
		expect(unsaved()).toBe(true)

		const save = [...document.body.querySelectorAll("button")].find((b) =>
			b.textContent?.includes("Save and continue editing")
		)!
		save.click()
		await tick()
		expect(emitted.map((e) => e[0])).toEqual(["pipelines:libraryUpdatePrompt"])

		const saved = prompt({ fields: { system: "Be brief.\nAnd kind." } })
		fire("pipelines:libraryUpdatePrompt", { library: library(saved) })
		await tick()
		await tick()
		expect(unsaved()).toBe(false)
	})
})
