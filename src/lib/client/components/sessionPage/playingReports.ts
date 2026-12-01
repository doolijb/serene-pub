/**
 * 🚧 The session page's report on whether its person is playing (RGN10,
 * RGN11): tab on screen or not, and whether they did something. The report
 * carries `sessionId`, `visible` and `acted` and nothing else — the handlers
 * read nothing from the event. The server decides (`PlayingReport`).
 */
import type { PlayingReport } from "$lib/shared/sessions/playing"

/** An acting report goes out at most this often, so a person who keeps typing costs one report a minute. */
export const ACTED_EVERY_MS = 60_000

/** No two reports go out closer than this, which keeps every one above the server's gap despite network jitter. */
export const REPORT_SPACING_MS = 12_000

/** A session's page reports only when the server's attendance push for it says it has real-time routines. */
export function reportsPlaying(
	attendance: { sessionId: number; realTimeRoutines?: true } | null | undefined,
	sessionId: number
): boolean {
	return attendance?.sessionId === sessionId && attendance.realTimeRoutines === true
}

type ReportDoc = Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">

export interface PlayingReports {
	/** Send the current state again (the server forgets reports on a reconnect or a restart). */
	resend(): void
	/** Remove every listener and the pending timer. */
	stop(): void
}

export function startPlayingReports(opts: {
	sessionId: number
	emit: (report: PlayingReport) => void
	doc?: ReportDoc
	now?: () => number
	setTimer?: (fn: () => void, ms: number) => unknown
	clearTimer?: (handle: any) => void
}): PlayingReports {
	const { sessionId, emit } = opts
	const doc: ReportDoc = opts.doc ?? document
	const now = opts.now ?? (() => Date.now())
	const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
	const clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h))

	let lastEmitAt = Number.NEGATIVE_INFINITY
	let lastActedEmitAt = Number.NEGATIVE_INFINITY
	let lastActedAt = Number.NEGATIVE_INFINITY
	let pending: { visible: boolean; acted: boolean } | null = null
	let timer: unknown = null
	let stopped = false

	const visibleNow = () => doc.visibilityState === "visible"

	function out(visible: boolean, acted: boolean) {
		const t = now()
		lastEmitAt = t
		if (acted) lastActedEmitAt = t
		emit({ sessionId, visible, acted })
	}

	function send(visible: boolean, acted: boolean) {
		if (stopped) return
		if (pending) {
			pending = { visible, acted: pending.acted || acted }
			return
		}
		const wait = lastEmitAt + REPORT_SPACING_MS - now()
		if (wait <= 0) {
			out(visible, acted)
			return
		}
		pending = { visible, acted }
		timer = setTimer(() => {
			timer = null
			const held = pending
			pending = null
			if (held && !stopped) out(held.visible, held.acted)
		}, wait)
	}

	const onAct = () => {
		const t = now()
		lastActedAt = t
		if (t - lastActedEmitAt >= ACTED_EVERY_MS) send(visibleNow(), true)
	}

	const onVisibility = () => {
		const visible = visibleNow()
		if (visible) lastActedAt = now()
		send(visible, visible)
	}

	const acting = ["pointerdown", "keydown", "wheel", "touchstart"] as const
	const passive = { passive: true } as const
	const scrolling = { passive: true, capture: true } as const
	for (const type of acting) doc.addEventListener(type, onAct, passive)
	doc.addEventListener("scroll", onAct, scrolling)
	doc.addEventListener("visibilitychange", onVisibility, passive)

	const startVisible = visibleNow()
	if (startVisible) lastActedAt = now()
	send(startVisible, startVisible)

	return {
		resend() {
			send(visibleNow(), now() - lastActedAt < ACTED_EVERY_MS)
		},
		stop() {
			stopped = true
			for (const type of acting) doc.removeEventListener(type, onAct, false)
			doc.removeEventListener("scroll", onAct, true)
			doc.removeEventListener("visibilitychange", onVisibility, false)
			if (timer !== null) clearTimer(timer)
			timer = null
			pending = null
		}
	}
}
