/**
 * The session page's composer sends a seat reference only when the seat's
 * reference is a `player-seat:` one; a carded seat whose host reference is a
 * card's (`character:<id>`, the member-form switch off) is sent by
 * `personaId`.
 */
import { describe, expect, test, vi } from "vitest"

vi.mock("svelte", async (orig) => ({
	...(await orig<typeof import("svelte")>()),
	onMount: () => {},
	onDestroy: () => {}
}))
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: () => () => {},
	onConnect: () => () => {}
}))
vi.mock("$lib/client/utils/notify", () => ({
	notify: { error: () => {}, info: () => {}, success: () => {} }
}))

import { createComposerFlow } from "./composerFlow.svelte"

function send(currentSeat: Record<string, unknown>, personaId: number | null) {
	const emitted: Array<[string, any]> = []
	let flow!: ReturnType<typeof createComposerFlow>
	const cleanup = $effect.root(() => {
		flow = createComposerFlow({
			socket: { emit: (e: string, p: unknown) => emitted.push([e, p]) } as any,
			inbox: { on: () => {} } as any,
			sessionId: () => 7,
			loadedSessionId: () => 7,
			loadedGenreId: () => null,
			data: {
				session: { id: 7, sessionPersonas: [] },
				currentSeat,
				currentUserPersona: personaId ? { personaId } : null,
				ownCardlessSeat: null,
				isGuest: true,
				personaRequiredOnSend: false,
				composerChannel: null
			} as any,
			turns: { markFireInFlight: () => {}, showAddPersonaModal: false } as any,
			systemSettingsCtx: {} as any,
			draft: () => "A line.",
			setNewMessage: () => {},
			restoreDraft: () => {},
			userId: () => 2,
			isAdmin: () => false
		} as any)
	})
	flow.handleSend()
	cleanup()
	return emitted.filter(([e]) => e === "sessionMessages:sendPersonaMessage").map(([, p]) => p)
}

describe("the composer's send, by seat", () => {
	test("a carded seat with a card reference is sent by its card, with no seat reference", () => {
		const sent = send({ id: 3, personaId: 5, ref: "character:5" }, 5)
		expect(sent).toHaveLength(1)
		expect(sent[0].personaId).toBe(5)
		expect(sent[0]).not.toHaveProperty("seatRef")
	})

	test("a card-less seat is sent by its seat reference", () => {
		const sent = send({ id: 9, personaId: null, ref: "player-seat:9" }, null)
		expect(sent).toHaveLength(1)
		expect(sent[0].seatRef).toBe("player-seat:9")
	})
})
