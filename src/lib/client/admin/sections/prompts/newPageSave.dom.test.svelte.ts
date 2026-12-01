/**
 * Admin › Prompts › Add prompt: Save and continue editing lands on the new
 * prompt's change form, and the move asks nothing — the draft is the server's.
 *
 * ⚠ No DOM node is ever handed to `expect`: booleans, strings and plain data.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false }))

const { listeners, listen, request, socket, emitted, page, router } = vi.hoisted(() => {
	const listeners = new Map<string, Set<(msg: any) => void>>()
	const listen = (key: string, handler: (msg: any) => void) => {
		let set = listeners.get(key)
		if (!set) listeners.set(key, (set = new Set()))
		set.add(handler)
		return () => set!.delete(handler)
	}
	const emitted: Array<[string, any]> = []
	const router = {
		probes: [] as Array<() => boolean>,
		/** Each move: where to, and whether the page's unsaved-edits probe said "ask" at that moment. */
		moves: [] as Array<{ href: string; asked: boolean }>
	}
	return {
		listeners,
		listen,
		request: (key: string, _params: unknown, handler: (msg: any) => void) => listen(key, handler),
		emitted,
		router,
		socket: {
			emit: (event: string, params: any) => void emitted.push([event, params]),
			on: () => {},
			off: () => {}
		},
		page: { url: new URL("http://localhost/admin/prompts/new"), params: {} }
	}
})
vi.mock("$lib/client/sockets/typedSocket", () => ({ useTypedSocket: () => socket }))
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: listen,
	useInterest: listen,
	requestWithInterest: request
}))
vi.mock("$lib/client/utils/notify", () => ({
	notify: { success: () => {}, error: () => {}, warning: () => {}, info: () => {} }
}))
vi.mock("$lib/client/admin/adminRouter.svelte", () => ({
	adminGoto: (href: string) => {
		router.moves.push({ href, asked: router.probes.some((p) => p()) })
		return Promise.resolve()
	},
	adminPage: page,
	adminUnsavedEdits: (probe: () => boolean) => void router.probes.push(probe),
	adminRouter: { setQuery: () => {}, path: "/admin/prompts/new" },
	interceptAdminLink: () => {}
}))

import NewPage from "./NewPage.svelte"

let app: Record<string, any> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
	listeners.clear()
	emitted.length = 0
	router.probes.length = 0
	router.moves.length = 0
})

const fire = (key: string, msg: unknown) => {
	for (const h of [...(listeners.get(key) ?? [])]) h(msg)
}
const prompt = { id: 7, name: "Mine", poolId: "core:node/reply#prompts", poolLabel: "Reply · Prompts", isImmutable: false, usedBy: [] }
const library = {
	prompts: [prompt],
	pipelines: [
		{
			specId: 5,
			slug: "core:spec/x",
			name: "X",
			label: "X · Story",
			promptPools: ["core:node/reply#prompts"],
			genres: [{ id: "core:genre/story", name: "Story" }]
		}
	]
}

describe("Add prompt after Save and continue editing", () => {
	test("goes to the new prompt's change form and asks nothing", async () => {
		const target = document.createElement("div")
		document.body.append(target)
		// The prompt to start from is picked (`?from=` preselects it); the address then carries no `from`, as after a pick in the control.
		page.url = new URL("http://localhost/admin/prompts/new?from=7")
		app = mount(NewPage, { target })
		flushSync()
		fire("pipelines:library", library)
		await tick()
		page.url = new URL("http://localhost/admin/prompts/new")

		const name = document.body.querySelector<HTMLInputElement>("#prompt-new-name")!
		name.value = "Walk Prompt One"
		name.dispatchEvent(new Event("input", { bubbles: true }))
		await tick()
		expect(router.probes.some((p) => p())).toBe(true)

		const save = [...document.body.querySelectorAll("button")].find((b) =>
			b.textContent?.includes("Save and continue editing")
		)!
		save.click()
		await tick()
		expect(emitted.map((e) => e[0])).toEqual(["pipelines:libraryClonePrompt"])

		fire("pipelines:libraryClonePrompt", { createdId: 65, library: { prompts: [{ ...prompt, id: 65, name: "Walk Prompt One" }] } })
		await tick()
		await tick()
		expect(router.moves).toEqual([{ href: "/admin/prompts/65", asked: false }])
	})
})

describe("Add prompt after Save and add another", () => {
	test("the kept Start from and Pipeline are the baseline: nothing unsaved, and the next change is", async () => {
		const target = document.createElement("div")
		document.body.append(target)
		page.url = new URL("http://localhost/admin/prompts/new?from=7")
		app = mount(NewPage, { target })
		flushSync()
		fire("pipelines:library", library)
		await tick()
		page.url = new URL("http://localhost/admin/prompts/new?from=7")
		expect(router.probes.some((p) => p())).toBe(false)

		// The Pipeline picker is the second combobox: open it, then pick its row.
		const pipelineBox = document.body.querySelectorAll<HTMLElement>('[role="combobox"]')[1]!
		pipelineBox.click()
		flushSync()
		await tick()
		const option = [...document.body.querySelectorAll<HTMLElement>("[role=option]")].find(
			(o) => o.textContent?.includes("X · Story")
		)!
		option.click()
		flushSync()
		await tick()
		expect(router.probes.some((p) => p())).toBe(true)

		const name = document.body.querySelector<HTMLInputElement>("#prompt-new-name")!
		name.value = "Walk Prompt Two"
		name.dispatchEvent(new Event("input", { bubbles: true }))
		await tick()
		const add = [...document.body.querySelectorAll("button")].find((b) =>
			b.textContent?.includes("Save and add another")
		)!
		add.click()
		await tick()
		expect(emitted[0]![1].createdForSpecId).toBe(5)

		fire("pipelines:libraryClonePrompt", { createdId: 66, library: { prompts: [{ ...prompt, id: 66, name: "Walk Prompt Two" }] } })
		await tick()
		await tick()
		expect(router.moves).toEqual([{ href: "/admin/prompts/new?from=7", asked: false }])
		expect(name.value).toBe("")
		expect(router.probes.some((p) => p())).toBe(false)
		expect(document.body.textContent).not.toContain("Unsaved changes")

		name.value = "Walk Prompt Three"
		name.dispatchEvent(new Event("input", { bubbles: true }))
		await tick()
		expect(router.probes.some((p) => p())).toBe(true)
	})
})
