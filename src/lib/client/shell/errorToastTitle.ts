/**
 * The title of an `*:error` toast. A refusal's own sentence is the toast's
 * description, under one plain title; an event gets a title of its own only
 * from `ERROR_TITLES`; a title is never built from an event name.
 */

/**
 * 🚧 A refusal whose event name reads as code titled in words instead
 * (PLAN-dc-after-walk3 R1-2, the walk's NEW-4: "State Decide failed"
 * over "only Maren Holt's player … can change their sheet").
 */
export const ERROR_TITLES: Record<string, string> = {
	"state:decide:error": "That change was not made",
	"state:givePiece:error": "Nothing was given",
	// 🚧 Back · Forward (RF fix 5): the server's sentence under it.
	"sessions:update:error": "Session not saved",
	"sessions:rewindTurn:error": "Could not go back",
	"sessions:forwardTurn:error": "Could not go forward",
	// 🚧 audio.cpp, run by Serene Pub (lane D): the service's own spelling.
	"audiocpp:start:error": "audio.cpp did not start",
	"audiocpp:restart:error": "audio.cpp did not restart"
}

export const GENERIC_ERROR_TITLE = "That didn't work"

export function errorToastTitle(event: string): string {
	return ERROR_TITLES[event] ?? GENERIC_ERROR_TITLE
}
