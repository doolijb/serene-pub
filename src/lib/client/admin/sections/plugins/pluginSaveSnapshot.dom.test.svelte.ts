/**
 * The plugin page's saved snapshot. "Approve the ticked permissions" is a
 * one-shot request, never a saved value: once the server has answered it the
 * page holds nothing unsaved, and a refused approval is still an unsaved ask.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"
import { interestKey } from "$lib/shared/sockets/interest"

vi.mock("$app/environment", () => ({ dev: true, building: false }))

const { listeners, listen, fire, emitted, replies, dirtyOf } = vi.hoisted(
	() => {
		const listeners = new Map<string, Set<(msg: any) => void>>()
		const emitted: Array<[string, any]> = []
		const replies = new Map<string, (params: any) => void>()
		const dirtyOf = { read: (() => false) as () => boolean }
		return {
			listeners,
			emitted,
			replies,
			dirtyOf,
			fire: (key: string, msg: any) => {
				for (const h of [...(listeners.get(key) ?? [])]) h(msg)
			},
			listen: (key: string, handler: (msg: any) => void) => {
				if (!listeners.has(key)) listeners.set(key, new Set())
				listeners.get(key)!.add(handler)
				return () => {
					listeners.get(key)?.delete(handler)
				}
			}
		}
	}
)
const socket = {
	emit: (e: string, p: any) => {
		emitted.push([e, p])
		const reply = replies.get(e)
		if (reply) setTimeout(() => reply(p), 0)
	},
	on: () => {},
	off: () => {}
}
vi.mock("$lib/client/sockets/loadSockets.client", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: listen,
	useInterest: listen,
	getInterestContext: () => ({
		useInterest: listen,
		declareInterest: listen,
		requestWithInterest: (k: string, _p: unknown, h: any) => listen(k, h)
	}),
	getAdminInterestContext: () => ({
		useInterest: listen,
		declareInterest: listen,
		requestWithInterest: (k: string, _p: unknown, h: any) => listen(k, h)
	})
}))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: { error() {}, info() {}, success() {}, warning() {} }
}))
vi.mock("$lib/client/admin/adminRouter.svelte", () => ({
	adminGoto: () => {},
	adminPage: {
		url: new URL("http://localhost/admin/plugins"),
		params: { id: "acme.lab" }
	},
	adminRouter: {
		setQuery: () => {},
		path: "/admin/plugins",
		confirmDiscard: async () => true
	},
	interceptAdminLink: () => {},
	adminUnsavedEdits: (read: () => boolean) => {
		dirtyOf.read = read
	},
	adminReplaceState: () => {}
}))

import IdPage from "./IdPage.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
	listeners.clear()
	emitted.length = 0
	replies.clear()
})
const settle = async () => {
	for (let i = 0; i < 3; i++) {
		await new Promise((r) => setTimeout(r, 0))
		flushSync()
	}
}

const row = (enabled: boolean) => ({
	pluginId: "acme.lab",
	name: "Acme Lab",
	version: "1.0.0",
	bundleHash: "h",
	backends: ["quickjs"],
	backend: "quickjs",
	sequential: false,
	enabled,
	hasSettings: false,
	providedBooks: []
})
const permission = (pending: boolean) => ({
	key: "net.fetch",
	kind: "system" as const,
	label: "Fetch from the network",
	accountAffecting: false,
	granted: !pending,
	pending
})
const permissionsKey = interestKey("plugins:permissions", "acme.lab")

/** The page mounted with one pending permission; the fake server answers as told. */
async function render(approval: "answered" | "refused") {
	let enabled = false
	let pending = true
	replies.set("plugins:setEnabled", (p) => {
		enabled = p.enabled
		fire("plugins:list", {
			plugins: [row(enabled)],
			sandboxEnabled: true,
			sandboxFromEnv: false
		})
	})
	replies.set("plugins:list", () =>
		fire("plugins:list", {
			plugins: [row(enabled)],
			sandboxEnabled: true,
			sandboxFromEnv: false
		})
	)
	replies.set("plugins:permissions", () =>
		fire(permissionsKey, {
			pluginId: "acme.lab",
			permissions: [permission(pending)]
		})
	)
	replies.set("plugins:reviewPermissions", () => {
		if (approval === "refused")
			return fire("plugins:reviewPermissions:error", { error: "No." })
		pending = false
		fire(permissionsKey, {
			pluginId: "acme.lab",
			permissions: [permission(false)]
		})
	})
	app = mount(IdPage, {
		target: document.body,
		context: new Map([["userCtx", { user: { id: 1, isAdmin: true } }]])
	})
	flushSync()
	fire("plugins:list", {
		plugins: [row(false)],
		sandboxEnabled: true,
		sandboxFromEnv: false
	})
	await settle()
}
const button = (text: string) =>
	Array.from(document.querySelectorAll("button")).find(
		(b) => b.textContent?.trim() === text
	)!
const enabledBox = () =>
	Array.from(document.querySelectorAll("label"))
		.find((l) => l.textContent?.trim() === "Enabled")!
		.querySelector<HTMLInputElement>("input")!
const unsaved = () => document.body.textContent!.includes("Unsaved changes")

describe("the plugin page's saved snapshot", () => {
	test("after a save that approved, nothing is left unsaved", async () => {
		await render("answered")
		enabledBox().click()
		button("Approve the ticked permissions").click()
		await settle()
		expect(unsaved()).toBe(true)
		expect(dirtyOf.read()).toBe(true)
		button("Save").click()
		for (let i = 0; i < 4; i++) await settle()
		expect(emitted.some(([e]) => e === "plugins:setEnabled")).toBe(true)
		expect(emitted.some(([e]) => e === "plugins:reviewPermissions")).toBe(
			true
		)
		expect(unsaved()).toBe(false)
		expect(dirtyOf.read()).toBe(false)
	})

	test("a refused approval leaves the tick and the page unsaved", async () => {
		await render("refused")
		enabledBox().click()
		button("Approve the ticked permissions").click()
		await settle()
		button("Save").click()
		for (let i = 0; i < 4; i++) await settle()
		expect(document.body.textContent).toContain(
			"Approval ready — saved with the save row"
		)
		expect(unsaved()).toBe(true)
		expect(dirtyOf.read()).toBe(true)
	})
})
