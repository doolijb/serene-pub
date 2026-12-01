/**
 * 🚧 `rewind-turn` · `forward-turn` (core only; RF fix 5, owner ruling
 * 2026-10-23): **Back** and **Forward** on the session's history — the
 * page's `sessions:rewindTurn` / `sessions:forwardTurn`. They take one
 * optional param (the composer's channel, which only Back sends, and only
 * when it is not `main`) and refuse nothing here: the server's door says why a press was
 * refused (the toast's sentence), and the strip's state comes back on the
 * session (`session.rewind`, the dossier's `rewind`).
 */

import { formatChannel, parseChannel } from "@serene-pub/sdk"
import type { TypedSocket } from "$lib/client/sockets/typedSocket"
import { awaitReply } from "$lib/client/utils/awaitReply"

/** What these answers need of the page. */
export interface RewindTurnDeps {
	/** Back: the newest turn out of the history. */
	rewindTurn(): void
	/** Forward: the newest rewound turn back into it. */
	forwardTurn(): void
}

/** Answer one `rewind-turn`. */
export function answerRewindTurn(_params: unknown, deps: RewindTurnDeps): void {
	deps.rewindTurn()
}

/** Answer one `forward-turn`. */
export function answerForwardTurn(_params: unknown, deps: RewindTurnDeps): void {
	deps.forwardTurn()
}

/** 🚧 The page's ONE Back and ONE Forward emit (audit R4): the header's presses and a widget's `rewind-turn` / `forward-turn` both call these. A press before the route has a session id sends nothing; one press at a time, cleared on the reply or its `:error`. */
export function rewindPresses(
	socket: Pick<TypedSocket, "emit">,
	sessionId: () => number | null | undefined,
	channel?: () => string | null | undefined
): RewindTurnDeps {
	let pending = false
	const press = (event: "sessions:rewindTurn" | "sessions:forwardTurn") => {
		const id = sessionId()
		if (id == null || pending) return
		pending = true
		// Back names the composer's channel (CP4) unless it is `main`; Forward never does.
		const on = event === "sessions:rewindTurn" ? formatChannel(parseChannel(channel?.())) : "main"
		awaitReply({
			socket,
			event,
			params: on === "main" ? { sessionId: id } : { sessionId: id, channel: on },
			errorEvent: `${event}:error`,
			match: (d) => d.sessionId === id,
			matchError: (d) => (d as { sessionId?: unknown } | null)?.sessionId === id
		})
			.catch(() => {}) // the refusal's toast is Layout's ("sessions:rewindTurn:error" → "Could not go back")
			.finally(() => {
				pending = false
			})
	}
	return {
		rewindTurn: () => press("sessions:rewindTurn"),
		forwardTurn: () => press("sessions:forwardTurn")
	}
}
