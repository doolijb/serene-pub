import { describe, expect, it, vi } from "vitest"
import { playlistDetail, playlistForwards, syncPlaylist } from "./audioPlaylist"
import { summarize } from "./receiverPolicy"
import { stampedReadAloud } from "../sessionPage/sessionPageProjections"
import { readSpeechSessionSettings } from "$lib/shared/sessions/speechSettings"

const tick = () => new Promise((r) => setTimeout(r, 0))
const TYPES = ["play", "pause", "ended", "timeupdate", "loadedmetadata", "error"]

/** A fake media element: happy-dom neither loads nor plays, so state is set by hand. */
function fake(list: string[] | null, opts: { refusePlay?: boolean } = {}) {
	const a = document.createElement("audio")
	const state = { paused: true, ended: false }
	Object.defineProperty(a, "paused", { get: () => state.paused, configurable: true })
	Object.defineProperty(a, "ended", { get: () => state.ended, configurable: true })
	Object.defineProperty(a, "currentTime", { get: () => 0, configurable: true })
	Object.defineProperty(a, "duration", { get: () => 0, configurable: true })
	const play = vi.fn(() => {
		state.ended = false
		if (opts.refusePlay) return Promise.reject(new Error("NotAllowedError"))
		state.paused = false
		a.dispatchEvent(new Event("play"))
		return Promise.resolve()
	})
	a.play = play as unknown as typeof a.play
	a.pause = vi.fn(() => {
		state.paused = true
	}) as unknown as typeof a.pause
	const heard: string[] = []
	if (list) a.setAttribute("playlist", list.join(" "))
	if (list) syncPlaylist(a)
	// What ComponentMount's send does for each event.
	for (const t of TYPES) a.addEventListener(t, () => playlistForwards(a, t) && heard.push(t))
	/** The file ends (the browser's `pause` then `ended`). */
	const end = () => {
		state.paused = true
		state.ended = true
		a.dispatchEvent(new Event("pause"))
		a.dispatchEvent(new Event("ended"))
	}
	const start = () => {
		void a.play()
	}
	return { a, state, play, heard, end, start }
}
const src = (a: HTMLAudioElement) => a.getAttribute("src")
const L = ["/m/1", "/m/2", "/m/3"]

describe("audio playlist driver", () => {
	it("the first file lands as src; the same list changes nothing, a new list starts over", async () => {
		const { a, end, start } = fake(L)
		expect(src(a)).toBe("/m/1")
		start()
		end()
		await tick()
		expect(src(a)).toBe("/m/2")
		syncPlaylist(a)
		expect(src(a)).toBe("/m/2")
		a.setAttribute("playlist", "/m/8 /m/9")
		syncPlaylist(a)
		expect(src(a)).toBe("/m/8")
		expect(playlistDetail(a)?.playlistLength).toBe(2)
	})

	it("plays the files in order, each move calling play()", async () => {
		const { a, play, end, start } = fake(L)
		const seen = [src(a)]
		start()
		end()
		await tick()
		seen.push(src(a))
		end()
		await tick()
		seen.push(src(a))
		expect(seen).toEqual(["/m/1", "/m/2", "/m/3"])
		expect(play.mock.calls.length).toBe(3)
	})

	it("forwards nothing of a middle file's end, and the last file's ended once", async () => {
		const { a, heard, end, start } = fake(L)
		start()
		end()
		await tick()
		// The `play` of each move is heard; the end of a middle file is not.
		expect(heard).toEqual(["play", "play"])
		end()
		await tick()
		expect(heard).toEqual(["play", "play", "play"])
		end()
		await tick()
		expect(heard).toEqual(["play", "play", "play", "pause", "ended"])
	})

	it("after the last file the first is back and nothing plays", async () => {
		const { a, play, end, start } = fake(L)
		start()
		end()
		await tick()
		end()
		await tick()
		end()
		await tick()
		expect(src(a)).toBe("/m/1")
		expect(playlistDetail(a)?.playlistIndex).toBe(0)
		expect(play.mock.calls.length).toBe(3)
	})

	it("summarize carries playlistIndex and playlistLength", async () => {
		const { a, end, start } = fake(L)
		start()
		end()
		await tick()
		const d = summarize(new Event("timeupdate", {}) as Event, "timeupdate", undefined)
		expect(d.detail).toBeUndefined()
		const ev = new Event("play")
		Object.defineProperty(ev, "target", { value: a })
		const detail = summarize(ev, "play", undefined).detail as Record<string, unknown>
		expect([detail.playlistIndex, detail.playlistLength, detail.paused]).toEqual([1, 3, false])
	})

	it("pause and resume mid-file stay on the same file, and the person's pause is forwarded", async () => {
		const { a, state, heard, end, start } = fake(L)
		start()
		end()
		await tick()
		heard.length = 0
		state.paused = true
		a.dispatchEvent(new Event("pause"))
		expect(heard).toEqual(["pause"])
		start()
		expect(src(a)).toBe("/m/2")
		expect(heard).toEqual(["pause", "play"])
		expect(playlistDetail(a)?.playlistIndex).toBe(1)
	})

	it("a failing middle file is skipped, and its error detail names it", async () => {
		const { a, play, end, start } = fake(L)
		start()
		end()
		await tick()
		expect(src(a)).toBe("/m/2")
		const ev = new Event("error")
		Object.defineProperty(ev, "target", { value: a })
		const detail = summarize(ev, "error", undefined).detail as Record<string, unknown>
		expect([detail.playlistIndex, detail.playlistLength]).toEqual([1, 3])
		a.dispatchEvent(ev)
		await tick()
		expect(src(a)).toBe("/m/3")
		expect(play.mock.calls.length).toBe(3)
	})

	it("a failing last file during play forwards one ended, then the first is back", async () => {
		const { a, state, heard, end, start } = fake(["/m/1", "/m/2"])
		start()
		end()
		await tick()
		heard.length = 0
		state.paused = false
		state.ended = false
		a.dispatchEvent(new Event("error"))
		await tick()
		await tick()
		expect(heard.filter((t) => t === "ended").length).toBe(1)
		expect(src(a)).toBe("/m/1")
	})

	it("a refused play on a move forwards a pause", async () => {
		const { a, heard, state, end } = fake(L, { refusePlay: true })
		state.paused = false
		end()
		await tick()
		await tick()
		expect(src(a)).toBe("/m/2")
		// The middle file's own end said nothing; the refusal's pause is the one the worker hears.
		expect(heard).toEqual(["pause"])
	})

	it("an element without playlist behaves as before: src untouched, every event forwarded", async () => {
		const { a, heard, end, start } = fake(null)
		a.setAttribute("src", "/m/solo")
		syncPlaylist(a)
		start()
		end()
		await tick()
		expect(src(a)).toBe("/m/solo")
		expect(heard).toEqual(["play", "pause", "ended"])
		expect(playlistDetail(a)).toBeNull()
		const ev = new Event("play")
		Object.defineProperty(ev, "target", { value: a })
		expect(Object.keys(summarize(ev, "play", undefined).detail as object)).toEqual(["currentTime", "duration", "paused"])
	})
})

describe("readAloud on the session page", () => {
	it("the server's stamp wins; with none the stored field decides", () => {
		expect(stampedReadAloud({ speech: { readAloud: "play" } })).toBe("play")
		expect(stampedReadAloud({ speech: { readAloud: "make" } })).toBe("make")
		expect(stampedReadAloud({ speech: { readAloud: "off" } })).toBe("off")
		expect(stampedReadAloud({ speech: { readAloud: "loud" } })).toBeNull()
		expect(stampedReadAloud({})).toBeNull()
		const fields = { speechReadAloud: "make" }
		const read = (s: unknown) => stampedReadAloud(s) ?? readSpeechSessionSettings((s as { genreFields?: unknown }).genreFields).readAloud
		expect(read({ speech: { readAloud: "off" }, genreFields: fields })).toBe("off")
		expect(read({ genreFields: fields })).toBe("make")
		expect(read({ genreFields: {} })).toBe("off")
	})
})
