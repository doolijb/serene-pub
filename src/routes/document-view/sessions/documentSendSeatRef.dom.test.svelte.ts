/**
 * The document view sends a seat reference only when the seat's reference is
 * a `player-seat:` one. A carded seat whose host reference is a card's
 * (`character:<id>`, the member-form switch off) is sent by `personaId`, as
 * before.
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

const { emitted, socket, listeners, listen } = vi.hoisted(() => {
	const emitted: Array<[string, any]> = []
	const listeners = new Map<string, (msg: any) => void>()
	return {
		emitted,
		socket: {
			emit: (event: string, payload: unknown) =>
				emitted.push([event, payload]),
			on: () => {},
			off: () => {}
		},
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
	getInterestContext: () => ({
		requestWithInterest: (key: string, params: unknown, handler: any) => {
			listen(key, handler)
			emitted.push([key, params])
			return () => {}
		},
		useInterest: listen
	}),
	requestWithInterest: (key: string, params: unknown, handler: any) => {
		listen(key, handler)
		emitted.push([key, params])
		return () => {}
	}
}))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: { error: () => {}, info: () => {}, success: () => {} }
}))


import ViewPage from "./[id]/+page.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	listeners.clear()
	emitted.length = 0
	document.body.innerHTML = ""
})

const norm = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ")
const context = (viewerId: number) =>
	new Map<string, unknown>([
		["userCtx", { user: { id: viewerId, isAdmin: false } }],
		["systemSettingsCtx", { settings: { isAccountsEnabled: true } }]
	])

async function sendAs(seat: Record<string, unknown>) {
	app = mount(ViewPage, { target: document.body, context: context(2) })
	flushSync()
	listeners.get("sessions:get#7")!({
		session: {
			id: 7,
			userId: 1,
			name: "The crawl",
			metadata: {},
			sessionMessages: [],
			sessionCharacters: [],
			sessionPersonas: [seat],
			sessionGuests: [{ userId: 2, user: { id: 2, username: "guesty" } }],
			tags: []
		}
	})
	await tick()
	flushSync()
	const box = document.querySelector("#a11y-session-message") as HTMLTextAreaElement
	box.value = "A line."
	box.dispatchEvent(new Event("input", { bubbles: true }))
	flushSync()
	;(document.querySelector("form") as HTMLFormElement).requestSubmit()
	flushSync()
	return emitted.filter(([e]) => e === "sessionMessages:sendPersonaMessage").map(([, p]) => p)
}

describe("the send, by seat", () => {
	test("a carded seat with a card reference is sent by its card, with no seat reference", async () => {
		const sent = await sendAs({
			id: 3,
			personaId: 5,
			userId: 2,
			ref: "character:5",
			persona: { id: 5, userId: 2, name: "Mine" }
		})
		expect(sent).toHaveLength(1)
		expect(sent[0].personaId).toBe(5)
		expect(sent[0]).not.toHaveProperty("seatRef")
	})

	test("a card-less seat is sent by its seat reference", async () => {
		const sent = await sendAs({
			id: 9,
			personaId: null,
			userId: 2,
			seatName: "Quill",
			ref: "player-seat:9"
		})
		expect(sent).toHaveLength(1)
		expect(sent[0].seatRef).toBe("player-seat:9")
	})
})
