/**
 * 🚧 **Playing** (RGN10, RGN11) — a person is playing a session while its tab
 * is on screen and they did something in it within `PLAYING_WINDOW_MS`. With
 * the session's **Keep running while nobody is playing** off, its real-time
 * routines run only while someone who may open it is playing.
 *
 * The page reports it as `sessions:playing` (`PlayingReport`): on screen or
 * not, and whether the person did something. Nothing else rides on it — no
 * text, no position, no key. Only a page whose session has real-time routines
 * reports (the attendance push says so, `realTimeRoutines`); the server keeps
 * the reports in memory, on the socket (`server/sessions/heldOpen.ts`).
 *
 * ⚠ Not **here** (attendance: a tab holds the session open, on screen or not),
 * not the notifications' **viewing** (`notifications:viewing`), not a task
 * **activity** (`activity:*`).
 */

/** How long after a person last did something in a session on screen they still count as playing it (RGN11). */
export const PLAYING_WINDOW_MS = 10 * 60 * 1000

/** Client → server: this tab's report on whether its person is playing the session. */
export const PLAYING_EVENT = "sessions:playing"

/** The server ignores a socket's report that comes sooner than this after its last one. */
export const PLAYING_REPORT_GAP_MS = 10_000

/** What a page reports: the session, whether its tab is on screen, whether the person did something since its last report. */
export interface PlayingReport {
	sessionId: number
	visible: boolean
	acted: boolean
}
