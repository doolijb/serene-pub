/** 🚧 The page's playing reports: when they go out, how often, and what they carry. */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { PlayingReport } from "$lib/shared/sessions/playing"
import {
	ACTED_EVERY_MS,
	REPORT_SPACING_MS,
	reportsPlaying,
	startPlayingReports
} from "./playingReports"

let reports: { at: number; report: PlayingReport }[]
let started: ReturnType<typeof startPlayingReports> | null

function setVisibility(state: "visible" | "hidden") {
	Object.defineProperty(document, "visibilityState", { value: state, configurable: true })
	document.dispatchEvent(new Event("visibilitychange"))
}

function start() {
	started = startPlayingReports({
		sessionId: 7,
		emit: (report) => reports.push({ at: Date.now(), report })
	})
	return started
}

const key = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }))

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(1_000_000)
	Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true })
	reports = []
	started = null
})

afterEach(() => {
	started?.stop()
	vi.useRealTimers()
})

describe("playing reports", () => {
	test("start sends one report; hiding the tab sends not-visible, not-acted once spacing allows", () => {
		start()
		expect(reports.map((r) => r.report)).toEqual([{ sessionId: 7, visible: true, acted: true }])
		setVisibility("hidden")
		expect(reports).toHaveLength(1)
		vi.advanceTimersByTime(REPORT_SPACING_MS)
		expect(reports).toHaveLength(2)
		expect(reports[1].report).toEqual({ sessionId: 7, visible: false, acted: false })
	})

	test("acting coalesces to one report a minute", () => {
		start()
		for (let i = 0; i < 50; i++) {
			vi.advanceTimersByTime(59_000 / 50)
			key()
		}
		vi.advanceTimersByTime(10)
		expect(reports).toHaveLength(1)
		vi.advanceTimersByTime(2_000 - 10)
		key()
		expect(reports).toHaveLength(2)
		expect(reports[1].report.acted).toBe(true)

		reports = []
		for (let i = 0; i < 300; i++) {
			vi.advanceTimersByTime(1_000)
			key()
		}
		expect(reports.filter((r) => r.report.acted).length).toBeLessThanOrEqual(5)
		expect(reports.length).toBeGreaterThan(0)
		expect(ACTED_EVERY_MS).toBe(60_000)
	})

	test("two reports within the spacing: the second goes out at the spacing with the latest state", () => {
		const handle = start()
		setVisibility("hidden")
		vi.advanceTimersByTime(3_000)
		setVisibility("visible")
		vi.advanceTimersByTime(3_000)
		handle.resend()
		expect(reports).toHaveLength(1)
		vi.advanceTimersByTime(REPORT_SPACING_MS)
		expect(reports).toHaveLength(2)
		expect(reports[1].at - reports[0].at).toBe(REPORT_SPACING_MS)
		expect(reports[1].report).toEqual({ sessionId: 7, visible: true, acted: true })
		vi.advanceTimersByTime(10 * REPORT_SPACING_MS)
		for (let i = 1; i < reports.length; i++) {
			expect(reports[i].at - reports[i - 1].at).toBeGreaterThanOrEqual(REPORT_SPACING_MS)
		}
	})

	test("stop removes every listener and the pending timer", () => {
		const handle = start()
		setVisibility("hidden")
		handle.stop()
		vi.advanceTimersByTime(10 * REPORT_SPACING_MS)
		expect(reports).toHaveLength(1)
		vi.advanceTimersByTime(ACTED_EVERY_MS * 2)
		for (const type of ["pointerdown", "keydown", "wheel", "touchstart", "scroll"]) {
			document.dispatchEvent(new Event(type))
		}
		setVisibility("visible")
		handle.resend()
		vi.advanceTimersByTime(10 * REPORT_SPACING_MS)
		expect(reports).toHaveLength(1)
		expect(vi.getTimerCount()).toBe(0)
	})

	test("a report carries only the session, visible and acted", () => {
		const handle = start()
		vi.advanceTimersByTime(ACTED_EVERY_MS)
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "secret" }))
		handle.resend()
		vi.advanceTimersByTime(REPORT_SPACING_MS)
		expect(reports.length).toBeGreaterThan(1)
		for (const { report } of reports) {
			expect(Object.keys(report).sort()).toEqual(["acted", "sessionId", "visible"])
		}
	})

	test("reportsPlaying is true only for this session's push with real-time routines", () => {
		expect(reportsPlaying(null, 7)).toBe(false)
		expect(reportsPlaying({ sessionId: 7 }, 7)).toBe(false)
		expect(reportsPlaying({ sessionId: 8, realTimeRoutines: true }, 7)).toBe(false)
		expect(reportsPlaying({ sessionId: 7, realTimeRoutines: true }, 7)).toBe(true)
	})
})
