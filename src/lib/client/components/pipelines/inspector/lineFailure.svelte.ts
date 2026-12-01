/**
 * What a failed line stored, for the run inspector.
 *
 * A failed reply's raw failure (the connection's name, model and the detail it
 * sent back) is not drawn on the message: the message carries the plain
 * sentence for everyone. An administrator opens Inspect run for the raw text,
 * and the inspector shows it beside the line's run or, with no run recorded,
 * alone. Administrators only: the rows a member receives carry no connection,
 * so there is nothing to show them.
 */
import type { ConnectionIdentity } from "$lib/shared/connections/identity"
import { sessionStore } from "$lib/client/sessions/store/sessionStore.svelte"

/** The row's `error.connection` when it has a name or a detail, else null. */
export function failureOfRow(
	row: { error?: { connection?: ConnectionIdentity | null } | null } | null | undefined
): ConnectionIdentity | null {
	const c = row?.error?.connection
	if (!c) return null
	return c.name || c.detail ? c : null
}

/** The stored failure of one message in the open session's rows, or null. */
export function storedFailureOf(messageId: number): ConnectionIdentity | null {
	const id = sessionStore.openSessionId
	if (id == null) return null
	return failureOfRow(sessionStore.messagesOf(id).find((m) => m.id === messageId))
}

export interface LineFailure {
	runId: string | null
	connection: ConnectionIdentity
}

let current = $state<LineFailure | null>(null)

export const lineFailure = {
	get current(): LineFailure | null {
		return current
	},
	show(f: LineFailure): void {
		current = f
	},
	clear(): void {
		current = null
	}
}
