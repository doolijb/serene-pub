/**
 * The `sessions:playing` event (`shared/sessions/playing.ts`): a page reports
 * whether its person is playing the session. Fire and forget: the handler
 * replies to no one, and a report it may not keep is ignored without a word,
 * so nothing it answers reveals that a session exists.
 */
import type { Handler } from "$lib/shared/events"
import { PLAYING_EVENT } from "$lib/shared/sessions/playing"
import { takePlayingReport } from "$lib/server/sessions/attendance"

export const sessionsPlaying: Handler<unknown, void> = {
	event: PLAYING_EVENT,
	handler: async (socket, params) => {
		await takePlayingReport(socket, params)
	}
}

export function registerSessionsPlayingHandlers(
	socket: any,
	emitToUser: (event: string, data: any) => void,
	register: (
		socket: any,
		handler: Handler<any, any>,
		emitToUser: (event: string, data: any) => void
	) => void
) {
	register(socket, sessionsPlaying, emitToUser)
}
