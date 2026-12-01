/**
 * A preset's Scenario default follows its genre's declaration: absent when the
 * genre declares none and the preset holds none, present when declared, and
 * kept while the preset holds text, whatever the genre declares.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false }))

const { socket, listeners, listen, request, page } = vi.hoisted(() => {
	const listeners = new Map<string, Set<(msg: any) => void>>()
	const listen = (key: string, handler: (msg: any) => void) => {
		let set = listeners.get(key)
		if (!set) listeners.set(key, (set = new Set()))
		set.add(handler)
		return () => set!.delete(handler)
	}
	return {
		listeners,
		listen,
		request: (key: string, _params: unknown, handler: (msg: any) => void) =>
			listen(key, handler),
		socket: { emit: () => {}, on: () => {}, off: () => {} },
		page: {
			url: new URL("http://localhost/admin/session-presets/7"),
			params: { id: "7" } as Record<string, string>
		}
	}
})
vi.mock("$lib/client/sockets/typedSocket", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/loadSockets.client", () => ({
	useTypedSocket: () => socket
}))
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
	toaster: {
		error: () => {},
		warning: () => {},
		info: () => {},
		success: () => {}
	}
}))
vi.mock("$lib/client/admin/adminRouter.svelte", () => ({
	adminGoto: () => Promise.resolve(),
	adminPage: page,
	adminUnsavedEdits: () => {},
	adminRouter: { setQuery: () => {}, path: "/admin/session-presets" },
	interceptAdminLink: () => {}
}))
const store = new Map<string, string>()
vi.stubGlobal("localStorage", {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k)
})

import IdPage from "./IdPage.svelte"

const GENRE = "core:genre/dungeon-crawler"
const feed = (key: string, msg: unknown) => {
	for (const h of [...(listeners.get(key) ?? [])]) h(msg)
	flushSync()
}
const settle = async () => {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}
const field = () =>
	[...document.querySelectorAll("label")].find((l) =>
		l.textContent?.trim().startsWith("Scenario")
	)
const textarea = () => field()?.querySelector("textarea") ?? null

let app: Record<string, any> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
	listeners.clear()
})

async function render(scenario: boolean | null, stored?: string) {
	app = mount(IdPage, {
		target: document.body,
		context: new Map<string, unknown>([
			["userCtx", { user: { id: 1, isAdmin: true } }]
		])
	})
	await settle()
	feed("sessionPresets:list", {
		presets: [
			{
				id: 7,
				name: "Delve",
				description: null,
				genreId: GENRE,
				enabled: true,
				isDefault: false,
				isImmutable: false,
				bindings: {},
				registrations: {},
				settings: {},
				defaults: stored === undefined ? {} : { scenario: stored }
			}
		]
	})
	feed("sessionPresets:editor", {
		presetId: 7,
		changes: {},
		defaults: [],
		effective: [],
		defaultGroups: [],
		catalogue: { events: [], actions: [], cadences: [] },
		settings: []
	})
	if (scenario !== null)
		feed("sessions:genres", {
			genres: [{ genreId: GENRE, shape: { scenario } }]
		})
	await settle()
}

describe("a preset's Scenario default", () => {
	test("is absent when the genre declares none and the preset holds none", async () => {
		await render(false)
		expect(document.body.textContent).toContain("Delve")
		expect(field()).toBeUndefined()
	})

	test("is present when the genre declares a scenario", async () => {
		await render(true)
		expect(field()).toBeDefined()
	})

	test("stays while the preset holds text, and after the box is cleared", async () => {
		await render(false, "A flooded crypt.")
		const box = textarea()!
		expect(box.value).toBe("A flooded crypt.")
		box.value = ""
		box.dispatchEvent(new Event("input", { bubbles: true }))
		await settle()
		expect(field()).toBeDefined()
	})
})
