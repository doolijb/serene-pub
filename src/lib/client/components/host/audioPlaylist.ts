/**
 * The page's driver for an `audio` element that carries `playlist` (host
 * elements 1.10): space-separated app media URLs the PAGE plays in order on
 * ONE element. While `playlist` is present the page owns `src`.
 *
 * The worker hears one line playing start to end: what a move between files
 * raises (`pause`, `ended`, `timeupdate`, `loadedmetadata`) is not forwarded
 * ({@link playlistForwards}), so `ended` arrives once, after the last file.
 * Moves are scheduled with a timer, never a microtask: a microtask would run
 * between the listeners of one native event, and the worker's listener must
 * see the element as it was.
 */

interface PlaylistState {
	list: string[]
	index: number
	/** The page started the next file and the element has not yet said `play`. */
	advancing: boolean
}

const states = new WeakMap<HTMLAudioElement, PlaylistState>()
const wired = new WeakSet<HTMLAudioElement>()

/** Play, answering a refusal with a `pause` event so the component's state stays honest. */
function playMove(el: HTMLAudioElement, st: PlaylistState): void {
	const refused = () => {
		st.advancing = false
		el.dispatchEvent(new Event("pause"))
	}
	try {
		const p = el.play() as Promise<void> | undefined
		if (p && typeof p.catch === "function") p.catch(refused)
	} catch {
		refused()
	}
}

/** The first file back, nothing playing: a later play starts the line over. */
function rewind(el: HTMLAudioElement, st: PlaylistState): void {
	st.index = 0
	st.advancing = false
	el.src = st.list[0]
}

function onEnded(el: HTMLAudioElement): void {
	const st = states.get(el)
	if (!st) return
	const at = st.index
	setTimeout(() => {
		if (states.get(el) !== st || st.index !== at) return
		if (at < st.list.length - 1) {
			st.advancing = true
			st.index = at + 1
			el.src = st.list[at + 1]
			playMove(el, st)
		} else rewind(el, st)
	}, 0)
}

function onError(el: HTMLAudioElement): void {
	const st = states.get(el)
	if (!st) return
	const at = st.index
	const playing = st.advancing || !el.paused
	setTimeout(() => {
		if (states.get(el) !== st || st.index !== at) return
		if (at < st.list.length - 1) {
			st.advancing = playing
			st.index = at + 1
			el.src = st.list[at + 1]
			if (playing) playMove(el, st)
		} else if (playing) {
			// The line ends here: a listener waiting for `ended` is told once;
			// the driver's own `ended` handler then puts the first file back.
			st.advancing = false
			el.dispatchEvent(new Event("ended"))
		} else rewind(el, st)
	}, 0)
}

/** An `audio` landed with `playlist`, or its `playlist` changed. */
export function syncPlaylist(el: Element): void {
	if (!(el instanceof HTMLAudioElement)) return
	const list = (el.getAttribute("playlist") ?? "").split(/\s+/).filter(Boolean)
	if (list.length === 0) {
		states.delete(el)
		return
	}
	const held = states.get(el)
	if (held && held.list.length === list.length && held.list.every((u, i) => u === list[i])) return
	states.set(el, { list, index: 0, advancing: false })
	el.src = list[0]
	if (!wired.has(el)) {
		wired.add(el)
		el.addEventListener("ended", () => onEnded(el))
		el.addEventListener("error", () => onError(el))
		// The next file started: what it raises from here is the line's again.
		el.addEventListener("play", () => {
			const st = states.get(el)
			if (st) st.advancing = false
		})
	}
}

/** Whether the worker hears this event of the element (always, off a playlist). */
export function playlistForwards(el: HTMLAudioElement, type: string): boolean {
	const st = states.get(el)
	if (!st) return true
	if ((type === "pause" || type === "ended") && el.ended && st.index < st.list.length - 1) return false
	if (st.advancing) return type === "play" || type === "error"
	return true
}

/** The two fields a playlist element's events add; null off a playlist. */
export function playlistDetail(el: HTMLAudioElement): { playlistIndex: number; playlistLength: number } | null {
	const st = states.get(el)
	return st ? { playlistIndex: st.index, playlistLength: st.list.length } : null
}
