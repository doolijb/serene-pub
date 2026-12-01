/**
 * The detail's Lorebook card names the book the session reads: the payload's
 * `lorebookName` (the book's name, or the session-notes label for an unnamed book).
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"
import { SESSION_NOTES_LABEL } from "$lib/shared/lorebooks/sessionNotes"

vi.mock("$app/environment", () => ({ dev: true, building: false }))

const { listeners, socket } = vi.hoisted(() => {
	const listeners = new Map<string, (msg: any) => void>()
	return {
		listeners,
		socket: { emit: () => {}, on: () => {}, off: () => {} }
	}
})

vi.mock("$lib/client/sockets/typedSocket", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: (key: string, handler: (msg: any) => void) => {
		listeners.set(key, handler)
		return () => listeners.delete(key)
	},
	requestWithInterest: (_event: string, _params: unknown, _handler: (msg: any) => void) => () => {}
}))

import SessionViewPanel from "./SessionViewPanel.svelte"

const SESSION = {
	id: 12,
	name: "The lighthouse",
	lorebookId: 5,
	sessionCharacters: [{ character: { id: 1, name: "Wren" } }],
	sessionPersonas: [],
	tags: []
}

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	listeners.clear()
	document.body.innerHTML = ""
})

async function cardText(session: object): Promise<string> {
	app = mount(SessionViewPanel, {
		target: document.body,
		props: {
			sessionId: SESSION.id,
			canEdit: true,
			isOwner: true,
			onOpen: () => {},
			onEdit: () => {},
			onViewLorebook: () => {}
		}
	})
	flushSync()
	await tick()
	for (const handler of listeners.values()) handler({ session })
	flushSync()
	await tick()
	const label = [...document.querySelectorAll("section p")].find((p) => p.textContent?.trim() === "Lorebook")
	return label?.parentElement?.textContent ?? ""
}

describe("the session detail's Lorebook card", () => {
	test("shows the name of a named book", async () => {
		expect(await cardText({ ...SESSION, lorebookName: "Riverlands" })).toContain("Riverlands")
	})

	test("shows the session-notes label for a session reading its own notes", async () => {
		expect(await cardText({ ...SESSION, lorebookName: SESSION_NOTES_LABEL })).toContain(SESSION_NOTES_LABEL)
	})
})
