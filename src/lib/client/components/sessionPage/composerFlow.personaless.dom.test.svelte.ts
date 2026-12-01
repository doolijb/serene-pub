/**
 * The composer sends a persona only of the sender's own: a persona-less
 * owner never sends under a guest's persona seat (owner rulings S1/S2,
 * 2026-11-17).
 */
import { describe, expect, test, vi } from "vitest"
import { mount, unmount } from "svelte"
import FlowHost from "./composerFlow.host.test.svelte"

vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: () => () => {},
	onConnect: () => () => {}
}))
vi.mock("$lib/client/utils/notify", () => ({
	notify: { error: () => {}, info: () => {}, success: () => {} }
}))

import { createComposerFlow } from "./composerFlow.svelte"

function ownerSend(sessionPersonas: unknown[]) {
	const emitted: Array<[string, any]> = []
	let flow!: ReturnType<typeof createComposerFlow>
	// The flow registers lifecycle hooks, which need a component to live in.
	const build = () => {
		flow = createComposerFlow({
			socket: { emit: (e: string, p: unknown) => emitted.push([e, p]) } as any,
			inbox: { on: () => {} } as any,
			sessionId: () => 7,
			loadedSessionId: () => 7,
			loadedGenreId: () => null,
			data: {
				session: { id: 7, sessionPersonas },
				currentSeat: null,
				currentUserPersona: undefined,
				ownCardlessSeat: null,
				isGuest: false,
				personaRequiredOnSend: false,
				composerChannel: null
			} as any,
			turns: { markFireInFlight: () => {}, showAddPersonaModal: false } as any,
			systemSettingsCtx: {} as any,
			draft: () => "A line.",
			setNewMessage: () => {},
			restoreDraft: () => {},
			userId: () => 1,
			isAdmin: () => false
		} as any)
	}
	const app = mount(FlowHost, { target: document.body, props: { build } })
	flow.handleSend()
	unmount(app)
	return emitted.filter(([e]) => e === "sessionMessages:sendPersonaMessage").map(([, p]) => p)
}

describe("the composer's send, by person", () => {
	test("a persona-less owner never sends under a guest's persona seat", () => {
		const sent = ownerSend([{ personaId: 42, userId: 2 }])
		expect(sent).toHaveLength(1)
		expect(sent[0].personaId).toBeNull()
	})
})
