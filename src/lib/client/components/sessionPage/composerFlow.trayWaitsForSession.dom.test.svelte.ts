/**
 * The composer tray is read once the session has loaded: a flow whose session
 * is not loaded asks for no attachments and no readers (a missing session asks
 * for nothing whose refusal would toast).
 */
import { describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"
import FlowHost from "./composerFlow.host.test.svelte"

vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: () => () => {},
	onConnect: () => () => {}
}))
vi.mock("$lib/client/utils/notify", () => ({
	notify: { error: () => {}, info: () => {}, success: () => {} }
}))

import { createComposerFlow } from "./composerFlow.svelte"

function trayAsks(loadedSessionId: number | null) {
	const emitted: Array<[string, any]> = []
	const build = () => {
		createComposerFlow({
			socket: { emit: (e: string, p: unknown) => emitted.push([e, p]) } as any,
			inbox: { on: () => {} } as any,
			sessionId: () => 7,
			loadedSessionId: () => loadedSessionId,
			loadedGenreId: () => null,
			data: {
				session: null,
				currentSeat: null,
				currentUserPersona: undefined,
				ownCardlessSeat: null,
				isGuest: false,
				personaRequiredOnSend: false,
				composerChannel: null
			} as any,
			turns: { markFireInFlight: () => {}, showAddPersonaModal: false } as any,
			systemSettingsCtx: {} as any,
			draft: () => "",
			setNewMessage: () => {},
			restoreDraft: () => {},
			userId: () => 1,
			isAdmin: () => false
		} as any)
	}
	const app = mount(FlowHost, { target: document.body, props: { build } })
	flushSync()
	unmount(app)
	return emitted.filter(([e]) => e === "attachments:list" || e === "attachments:readers")
}

describe("the composer tray waits for the session", () => {
	test("a session not loaded asks for no attachments and no readers", () => {
		expect(trayAsks(null)).toEqual([])
	})
	test("a loaded session asks for both, for that session", () => {
		const asks = trayAsks(7)
		expect(asks.map(([e]) => e).sort()).toEqual(["attachments:list", "attachments:readers"])
		for (const [, p] of asks) expect(p.sessionId).toBe(7)
	})
})
