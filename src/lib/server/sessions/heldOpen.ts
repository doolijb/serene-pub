/**
 * Who is playing a session, as a leaf the routines modules may import (they
 * take `db` as a parameter and never import it).
 *
 * A session is **held open** while someone who may open it (its owner, its
 * guests) is playing it: a connected socket of theirs holds the interest key
 * `sessions:attendance#<id>` (`attendance.ts`), its page last reported the tab
 * on screen, and its page reported the person doing something within
 * `PLAYING_WINDOW_MS` (`shared/sessions/playing.ts`, RGN10, RGN11). A holder
 * that never reported does not count, and a signed-in stranger whose socket
 * holds the key does not either.
 *
 * The reports live on the socket, in memory (`PLAYING_PROP`): a disconnect
 * forgets them, and nothing is stored. A report is taken only from a socket
 * that holds the session's key and whose user may open the session; anything
 * else is ignored without a reply, and a socket's reports are spaced
 * `PLAYING_REPORT_GAP_MS` apart.
 */
import { INTEREST_SCOPE_SEPARATOR, scopeOfPayload } from "$lib/shared/sockets/interest"
import {
	PLAYING_EVENT,
	PLAYING_REPORT_GAP_MS,
	PLAYING_WINDOW_MS
} from "$lib/shared/sessions/playing"
import { scopesWantedAnywhere, type InterestIo, type InterestSocket } from "$lib/server/sockets/interest"

export { PLAYING_WINDOW_MS }

export const ATTENDANCE_EVENT = "sessions:attendance"

/** The socket property the reports live on. */
export const PLAYING_PROP = "sessionPlaying"

interface PlayingEntry {
	visible: boolean
	actedAt: number | null
	/** The page was asked to report and has not: it holds no report. */
	asked?: true
}
interface PlayingState {
	reports: Map<number, PlayingEntry>
	/** When this socket's last report was accepted (ms). */
	lastAt: number | null
}

const stateOf = (socket: object, create: boolean): PlayingState | undefined => {
	const bag = socket as Record<string, unknown>
	let state = bag[PLAYING_PROP] as PlayingState | undefined
	if (!state && create) bag[PLAYING_PROP] = state = { reports: new Map(), lastAt: null }
	return state
}

const keyOf = (sessionId: number): string => `${ATTENDANCE_EVENT}${INTEREST_SCOPE_SEPARATOR}${sessionId}`

/** Who has this session open now: every user with a connected socket holding its key. */
export function usersHere(io: InterestIo, sessionId: number): Set<number> {
	const here = new Set<number>()
	for (const [userId, scopes] of scopesWantedAnywhere(io, ATTENDANCE_EVENT))
		if (scopes.has(String(sessionId))) here.add(userId)
	return here
}

const IO_KEY = Symbol.for("serene-pub.heldOpenIo")

/** Whether this user may open this session: its owner or one of its guests. */
export type MayOpen = (sessionId: number, userId: number) => Promise<boolean>

interface Binding {
	io: InterestIo
	mayOpen: MayOpen
	/** Asks the pages holding the session to report whether their person is playing. */
	ask?: (sessionId: number) => void
	/** One verdict per session and user, kept for `VERDICT_MS`; `read` is the read in flight. */
	verdicts: Map<string, { at: number; may: boolean; read?: Promise<void> }>
}

const VERDICT_MS = 60_000

const bound = (): Binding | undefined => (globalThis as Record<symbol, unknown>)[IO_KEY] as Binding | undefined

/** Bound from `installAttendance`, where `io` and the database exist; `null` unbinds (tests). */
export function installHeldOpen(
	binding: { io: InterestIo; mayOpen: MayOpen; ask?: (sessionId: number) => void } | null
): void {
	;(globalThis as Record<symbol, unknown>)[IO_KEY] = binding ? { ...binding, verdicts: new Map() } : undefined
}

/**
 * This user's verdict for the session: the cached answer, and the read still
 * due when it is missing or older than `VERDICT_MS` (a stale "may" still
 * counts while the read runs).
 */
function judge(b: Binding, sessionId: number, userId: number): { may: boolean; read?: Promise<void> } {
	const key = `${sessionId}#${userId}`
	const v = b.verdicts.get(key)
	if (v && Date.now() - v.at < VERDICT_MS) return { may: v.may }
	const entry = v ?? { at: 0, may: false }
	if (!entry.read) {
		entry.read = b
			.mayOpen(sessionId, userId)
			.catch(() => false)
			.then((ok) => {
				b.verdicts.set(key, { at: Date.now(), may: ok })
			})
	}
	b.verdicts.set(key, entry)
	return { may: !!v?.may, read: entry.read }
}

/** The connected sockets holding the session's attendance key, with a user. */
function* holdersOf(b: Binding, sessionId: number): Generator<InterestSocket & { user: { id: number } }> {
	const all = b.io?.sockets?.sockets
	if (!all || typeof all.values !== "function") return
	const key = keyOf(sessionId)
	for (const socket of all.values()) {
		const userId = socket?.user?.id
		if (typeof userId === "number" && socket.interest?.has(key)) yield socket as never
	}
}

const isPlaying = (socket: object, sessionId: number): boolean => {
	const r = stateOf(socket, false)?.reports.get(sessionId)
	return !!r && r.visible === true && r.actedAt != null && Date.now() - r.actedAt <= PLAYING_WINDOW_MS
}

/**
 * Whether someone who may open the session is playing it, and the reads still
 * due. Only a user with a playing socket is asked about: no connected player,
 * no statement. A fresh verdict is read from the cache, none re-read.
 */
function playersOf(b: Binding, sessionId: number): { may: boolean; reads: Promise<void>[] } {
	let may = false
	const reads: Promise<void>[] = []
	const judged = new Set<number>()
	for (const socket of holdersOf(b, sessionId)) {
		if (!isPlaying(socket, sessionId) || judged.has(socket.user.id)) continue
		judged.add(socket.user.id)
		const v = judge(b, sessionId, socket.user.id)
		if (v.may) may = true
		if (v.read) reads.push(v.read)
	}
	return { may, reads }
}

/**
 * True while a person of the session is playing it: a connected holder of its
 * key who is its owner or a guest, last reported on screen and acted within
 * the window. A player not yet judged does not count until its read lands
 * (`settleHeldOpen` waits for it); false when nothing is bound.
 */
export function sessionHeldOpen(sessionId: number): boolean {
	const b = bound()
	return b ? playersOf(b, sessionId).may : false
}

/**
 * Wait for the access reads `sessionHeldOpen` has started for this session.
 * When it is still not held open, ask its pages to report — once per holder, and
 * one ask per call — for a person of the session whose page holds the key and
 * has sent no report (a page opened before the session had a real-time routine).
 */
export async function settleHeldOpen(sessionId: number): Promise<void> {
	const b = bound()
	if (!b) return
	await Promise.all(playersOf(b, sessionId).reads)
	if (!b.ask || playersOf(b, sessionId).may) return
	const unreported = [...holdersOf(b, sessionId)].filter((s) => !stateOf(s, false)?.reports.has(sessionId))
	if (!unreported.length) return
	await Promise.all(
		unreported.map((s) => judge(b, sessionId, s.user.id).read).filter((r): r is Promise<void> => !!r)
	)
	let ask = false
	for (const s of unreported) {
		if (!judge(b, sessionId, s.user.id).may) continue
		stateOf(s, true)!.reports.set(sessionId, { visible: false, actedAt: null, asked: true })
		ask = true
	}
	if (!ask) return
	try {
		b.ask(sessionId)
	} catch {
		// A page that is not asked is a pause one push late.
	}
}

/** A socket stopped holding the session's key: its report goes with it. */
export function forgetPlaying(socket: object, sessionId: number): void {
	stateOf(socket, false)?.reports.delete(sessionId)
}

/** The verdict `acceptPlayingReport` uses by default: the bound cache, one read when missing. */
async function boundVerdict(sessionId: number, userId: number): Promise<boolean> {
	const b = bound()
	if (!b) return false
	const v = judge(b, sessionId, userId)
	if (v.read && !v.may) await v.read
	return judge(b, sessionId, userId).may
}

/**
 * Take a page's `sessions:playing` report. Only a well-formed one from a socket
 * that holds the session's key, spaced `PLAYING_REPORT_GAP_MS` from its last, and
 * whose user may open the session is kept; every other is ignored. Never throws,
 * emits or replies.
 */
export async function acceptPlayingReport(
	socket: InterestSocket,
	raw: unknown,
	may: MayOpen = boundVerdict
): Promise<void> {
	try {
		if (typeof raw !== "object" || raw === null) return
		const { visible, acted, sessionId: id } = raw as { visible?: unknown; acted?: unknown; sessionId?: unknown }
		if (typeof id !== "number" || typeof visible !== "boolean" || typeof acted !== "boolean") return
		const scope = scopeOfPayload(PLAYING_EVENT, raw)
		const sessionId = scope === null ? NaN : Number(scope)
		if (!Number.isInteger(sessionId) || sessionId <= 0) return
		const userId = socket.user?.id
		if (typeof userId !== "number" || !socket.interest?.has(keyOf(sessionId))) return
		const state = stateOf(socket, true)!
		if (state.lastAt != null && Date.now() - state.lastAt < PLAYING_REPORT_GAP_MS) return
		// Spaced from the moment it is taken up, so a burst sent at once is one report.
		state.lastAt = Date.now()
		if (!(await may(sessionId, userId))) return
		// The key may have gone while the verdict was read.
		if (!socket.interest?.has(keyOf(sessionId))) return
		const now = Date.now()
		state.reports.set(sessionId, {
			visible,
			actedAt: acted ? now : (state.reports.get(sessionId)?.actedAt ?? null)
		})
	} catch {
		// A report that cannot be taken is ignored.
	}
}
