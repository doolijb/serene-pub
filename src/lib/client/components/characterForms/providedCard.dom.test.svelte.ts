/**
 * A provided card: the real `CharacterViewPanel` shows the server's sentence
 * once with **Copy to my characters**, and offers no Edit; an ordinary card
 * keeps its Edit and no sentence.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false }))

const { listeners, listen, emitted } = vi.hoisted(() => {
	const listeners = new Map<string, (msg: any) => void>()
	const emitted: Array<[string, any]> = []
	return {
		listeners,
		emitted,
		listen: (key: string, handler: (msg: any) => void) => {
			listeners.set(key, handler)
			return () => {
				if (listeners.get(key) === handler) listeners.delete(key)
			}
		}
	}
})
const socket = {
	emit: (e: string, p: any) => {
		emitted.push([e, p])
	},
	on: () => {},
	off: () => {}
}
vi.mock("$lib/client/sockets/typedSocket", async (importOriginal) => ({
	...(await importOriginal<object>()),
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: listen,
	useInterest: listen,
	requestWithInterest: (k: string, _p: unknown, h: any) => listen(k, h)
}))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: { error() {}, info() {}, success() {}, warning() {} }
}))

import CharacterViewPanel from "./CharacterViewPanel.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
	listeners.clear()
	emitted.length = 0
})
const settle = async () => {
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}

const characterRow = {
	id: 7,
	name: "Bianca",
	nickname: null,
	description: "A harbour pilot.",
	personality: "",
	scenario: "",
	firstMessage: "",
	alternateGreetings: [],
	exampleDialogues: [],
	tags: [],
	isOwner: true,
	sharedWith: [],
	extensions: {}
}
const REASON = "This character comes with Mundi: make your own copy to change it."

async function render(readOnly?: { reason: string }) {
	app = mount(CharacterViewPanel, {
		target: document.body,
		props: { characterId: 7, onEdit: () => {}, onSession: () => {} },
		context: new Map<string, unknown>([
			["systemSettingsCtx", { settings: {} }]
		])
	})
	flushSync()
	listeners.get("characters:get#7")!({ character: characterRow, readOnly })
	await settle()
}
const buttonTexts = () =>
	[...document.querySelectorAll("button")].map((b) => b.textContent?.trim())

describe("a provided card in CharacterViewPanel", () => {
	test("shows the sentence once with the copy action and no edit controls", async () => {
		await render({ reason: REASON })
		expect(document.body.textContent!.split(REASON).length - 1).toBe(1)
		const texts = buttonTexts()
		expect(texts).toContain("Copy to my characters")
		expect(texts).not.toContain("Edit")
		expect(document.body.textContent).not.toContain("Add images")
	})

	test("an ordinary card keeps Edit and shows no sentence", async () => {
		await render()
		expect(buttonTexts()).toContain("Edit")
		expect(document.querySelector("[data-read-only-card]")).toBeNull()
	})
})
