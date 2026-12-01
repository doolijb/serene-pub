/**
 * 🚧 `inspect-run` (anyone may ask): open the run that wrote one line — or
 * 🚧 one run by its id (`runId`), as *While you were away* opens a routine's
 * run (lane 7). A request is not a grant: runs are for admins, and nothing is
 * looked up for anyone else.
 *
 * A failed line's stored failure is shown with its run, or alone when no run
 * is recorded as writing it. A line with neither a run nor a stored failure is
 * refused.
 */
import { lineFailure, storedFailureOf } from "$lib/client/components/pipelines/inspector/lineFailure.svelte"

/** What this answer needs of the page. */
export interface InspectRunDeps {
	isAdmin: boolean
	runOfMessage(messageId: number): Promise<string | null>
	openRun(runId: string): void
}

/** Answer one `inspect-run`. */
export async function answerInspectRun(params: unknown, deps: InspectRunDeps): Promise<void> {
	const p = params as Record<string, unknown>
	if (!deps.isAdmin) throw new Error("runs are for admins")
	if (typeof p.runId === "string" && p.runId) {
		lineFailure.clear()
		deps.openRun(p.runId)
		return
	}
	const messageId = Number(p.messageId)
	const failure = storedFailureOf(messageId)
	const runId = await deps.runOfMessage(messageId)
	if (runId) {
		if (failure) lineFailure.show({ runId, connection: failure })
		else lineFailure.clear()
		deps.openRun(runId)
		return
	}
	if (failure) {
		lineFailure.show({ runId: null, connection: failure })
		return
	}
	throw new Error("no run is recorded as writing that message")
}
