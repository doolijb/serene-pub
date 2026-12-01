/**
 * The accessible Edit session page's Scenario field follows the session's
 * genre: absent when the genre declares none and the session holds none,
 * present when declared, and kept while the session holds scenario text.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))
vi.mock("$env/dynamic/public", () => ({ env: {} }))
vi.mock("$app/navigation", () => ({
	replaceState: vi.fn(),
	goto: vi.fn(),
	pushState: vi.fn(),
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn(),
	onNavigate: vi.fn()
}))
vi.mock("$app/state", () => ({
	page: { url: new URL("http://localhost/"), state: {}, params: { id: "7" } }
}))

const { socket, listeners, listen } = vi.hoisted(() => {
	const listeners = new Map<string, (msg: any) => void>()
	return {
		socket: { emit: () => {}, on: () => {}, off: () => {} },
		listeners,
		listen: (key: string, handler: (msg: any) => void) => {
			listeners.set(key, handler)
			return () => {
				if (listeners.get(key) === handler) listeners.delete(key)
			}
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
	requestWithInterest: (key: string, _params: unknown, handler: any) => {
		listen(key, handler)
		return () => {}
	}
}))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: { error: () => {}, info: () => {}, success: () => {} }
}))

import EditPage from "./[id]/edit/+page.svelte"

const GENRE = "test:genre/crawl@1"
let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	listeners.clear()
	document.body.innerHTML = ""
})

const settle = async () => {
	await tick()
	flushSync()
}
const box = () =>
	document.getElementById(
		"a11y-session-scenario"
	) as HTMLTextAreaElement | null

async function open(scenario: boolean | null, stored = "") {
	app = mount(EditPage, {
		target: document.body,
		context: new Map<string, unknown>([
			["userCtx", { user: { id: 1, isAdmin: false } }],
			["systemSettingsCtx", { settings: { isAccountsEnabled: true } }]
		])
	})
	flushSync()
	listeners.get("sessions:get#7")!({
		session: {
			id: 7,
			userId: 1,
			name: "The crawl",
			scenario: stored,
			genreId: GENRE,
			genreFields: {},
			metadata: {},
			sessionCharacters: [],
			sessionPersonas: [],
			sessionGuests: [],
			tags: []
		}
	})
	await settle()
	if (scenario !== null)
		listeners.get("sessions:genres")!({
			genres: [{ genreId: GENRE, shape: { scenario } }]
		})
	await settle()
}

describe("the Edit session page's Scenario field", () => {
	test("is absent when the genre declares none and the session holds none", async () => {
		await open(false)
		expect(document.getElementById("a11y-session-name")).not.toBeNull()
		expect(box()).toBeNull()
	})

	test("is absent until the genres have loaded", async () => {
		await open(null)
		expect(box()).toBeNull()
	})

	test("is present when the genre declares a scenario", async () => {
		await open(true)
		expect(box()).not.toBeNull()
	})

	test("stays while the session holds text, and after the box is cleared", async () => {
		await open(false, "A long stair")
		expect(box()!.value).toBe("A long stair")
		box()!.value = ""
		box()!.dispatchEvent(new Event("input", { bubbles: true }))
		await settle()
		expect(box()).not.toBeNull()
	})
})
