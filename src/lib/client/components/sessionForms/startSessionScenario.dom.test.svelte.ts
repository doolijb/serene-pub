/**
 * Start a session › Scenario: the field and *Add a scenario* follow the
 * genre's declaration; text a preset filled keeps the field.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))

const { listeners, requests, socket } = vi.hoisted(() => {
	const listeners = new Map<string, Array<(msg: any) => void>>()
	/** Every request the form sent, in order. */
	const requests: Array<{ key: string; params: any }> = []
	return {
		listeners,
		requests,
		socket: { emit: () => {}, on: () => {}, off: () => {} }
	}
})

vi.mock("$lib/client/sockets/loadSockets.client", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/typedSocket", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/interest.svelte", () => {
	const declareInterest = (key: string, handler: (msg: any) => void) => {
		listeners.set(key, [...(listeners.get(key) ?? []), handler])
		return () =>
			listeners.set(
				key,
				(listeners.get(key) ?? []).filter((h) => h !== handler)
			)
	}
	return {
		declareInterest,
		useInterest: declareInterest,
		requestWithInterest: (
			key: string,
			params: unknown,
			handler: (msg: any) => void
		) => {
			requests.push({ key, params })
			return declareInterest(key, handler)
		}
	}
})
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: {
		success: () => {},
		error: () => {},
		info: () => {},
		warning: () => {}
	}
}))

import StartSessionForm from "./StartSessionForm.svelte"

const GENRE = "test:genre/scn@1"

let app: ReturnType<typeof mount> | null = null
let host: HTMLElement
afterEach(() => {
	if (app) unmount(app)
	app = null
	listeners.clear()
	requests.length = 0
	document.body.innerHTML = ""
})

async function settle() {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}

function feed(key: string, msg: unknown) {
	for (const h of listeners.get(key) ?? []) h(msg)
}

async function render(opts: { scenario: boolean; presetScenario?: string }) {
	host = document.createElement("div")
	document.body.append(host)
	app = mount(StartSessionForm, {
		target: host,
		context: new Map([["userSettingsCtx", { settings: { showAdvancedControls: true } }]]),
		props: { onCreated: () => {}, onCancel: () => {}, sessions: [] as any }
	})
	await settle()
	feed("sessions:genres", {
		genres: [
			{
				genreId: GENRE,
				name: "Scn",
				description: "",
				shape: {
					characters: { min: 0, max: 3 },
					personas: { min: 0, max: 1 },
					lorebook: "optional",
					scenario: opts.scenario
				}
			}
		]
	})
	feed("sessionPresets:list", {
		presets: [
			{
				id: 1,
				genreId: GENRE,
				name: "Plain",
				enabled: true,
				isDefault: true,
				...(opts.presetScenario ? { defaults: { scenario: opts.presetScenario } } : {})
			}
		]
	})
	feed("characters:list", { characterList: [] })
	feed("lorebooks:list", { lorebookList: [] })
	await settle()
}

const addButton = () =>
	[...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Add a scenario")) ?? null
const field = () => host.querySelector<HTMLTextAreaElement>("#start-session-scenario")

describe("Start a session › Scenario", () => {
	test("a genre that declares none has no field and no Add a scenario", async () => {
		await render({ scenario: false })
		expect(field()).toBeNull()
		expect(addButton()).toBeNull()
	})

	test("a genre that declares one offers Add a scenario", async () => {
		await render({ scenario: true })
		expect(addButton()).not.toBeNull()
		expect(field()).toBeNull()
	})

	test("text a preset filled keeps the field, whatever the genre declares", async () => {
		await render({ scenario: false, presetScenario: "A storm at sea." })
		expect(field()?.value).toBe("A storm at sea.")
		expect(addButton()).toBeNull()
	})

	test("clearing preset-filled text keeps the focused field in a genre with none", async () => {
		await render({ scenario: false, presetScenario: "A storm at sea." })
		const box = field()!
		box.value = ""
		box.dispatchEvent(new Event("input", { bubbles: true }))
		await settle()
		expect(field()).toBe(box)
		expect(addButton()).toBeNull()
	})

	test("a fresh form with no declared scenario and no preset text shows neither", async () => {
		await render({ scenario: false, presetScenario: "" })
		expect(field()).toBeNull()
		expect(addButton()).toBeNull()
	})
})
