/**
 * A test-only pipeline whose `strategy` node offers swaps (`expose.swaps`), for
 * the tests of the generic swap machinery: no core node offers swaps, so they
 * publish this one. Its inlet suits Message completed, the event a test registers it on.
 */
import * as C from "@serene-pub/contracts"
import { compile, sessionEvents, slot, spec, type SpecDocument } from "@serene-pub/sdk"

/** The fixture pipeline's slug. */
export const SWAP_TARGET_SPEC = "acme.fixture:spec/swappable-strategy"

/** The node that offers swaps. */
export const SWAP_TARGET_NODE = "strategy"

/** The pin first, then these, in this order — what the node offers. */
export const SWAP_TARGET_OFFERED = [
	"core:task/turn-round-robin@1",
	"core:task/turn-user-split@1",
	"core:task/turn-random@1",
	"core:task/turn-scripted@1",
	"core:task/turn-manual@1",
	"core:task/turn-narrator@1"
] as const

/** The pipeline, built fresh, under `id` (a second copy stands for another package's). */
export function swapTargetSpec(id: string = SWAP_TARGET_SPEC): SpecDocument {
	return compile(
		spec(id, { version: "1.0.0", taxonomy: { role: "maintenance" } })
			.inlet("event", C.sessionEvent.v1(), { suits: [sessionEvents.messageCompleted] })
			.query("history", ($) => C.sessionHistory.v1({ scope: $.event.sessionScope, params: slot.params() }))
			.task("pool", ($) => C.turnPool.v1({ cast: $.event.cast, messages: $.history.main, params: slot.params() }), {
				expose: { session: true }
			})
			.task(
				SWAP_TARGET_NODE,
				($) => C.turnRoundRobin.v1({ candidates: $.pool.main, messages: $.history.main }),
				{ expose: { swaps: [C.turnUserSplit, C.turnRandom, C.turnScripted, C.turnManual, C.turnNarrator] } }
			)
			.outlet("write", ($) =>
				C.setTurnOrder.v1({
					order: $.strategy.order,
					candidates: $.pool.main,
					basedOnAt: $.event.at,
					event: $.event.event,
					cause: $.event.cause
				})
			)
			.build()
	)
}

/** The model-calling twin's slug: its `advise` node is a model call that is in session settings but offers no swaps. */
export const SWAP_TARGET_MODEL_SPEC = "acme.fixture:spec/swappable-advise"

/** The node of the model-calling twin. */
export const SWAP_TARGET_MODEL_NODE = "advise"

/** The model-calling twin, built fresh: the pin is the turn-advise oracle. */
export function swapTargetModelSpec(): SpecDocument {
	return compile(
		spec(SWAP_TARGET_MODEL_SPEC, { version: "1.0.0", taxonomy: { role: "maintenance" } })
			.inlet("event", C.sessionEvent.v1(), { suits: [sessionEvents.messageCompleted] })
			.query("history", ($) => C.sessionHistory.v1({ scope: $.event.sessionScope, params: slot.params() }))
			.task("pool", ($) => C.turnPool.v1({ cast: $.event.cast, messages: $.history.main, params: slot.params() }))
			.oracle(
				SWAP_TARGET_MODEL_NODE,
				($) =>
					C.turnAdvise.v1({
						candidates: $.pool.main,
						messages: $.history.main,
						connection: slot.connection(),
						sampling: slot.sampling(),
						prompts: slot.prompts()
					}),
				{ expose: { session: true } }
			)
			.outlet("write", ($) =>
				C.setTurnOrder.v1({
					order: $.advise.order,
					candidates: $.pool.main,
					basedOnAt: $.event.at,
					event: $.event.event,
					cause: $.event.cause
				})
			)
			.build()
	)
}
