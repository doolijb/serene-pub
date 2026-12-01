/**
 * `sessions:attendance` — who of a session's people has it open now (W10,
 * the Who's here widget's section, `attendance.v1`).
 *
 * ## What "has it open" means
 *
 * The session page's inbox holds `sessions:attendance#<id>` for as long as
 * it shows that session (`sessionPageInbox.svelte.ts`), on every socket it
 * runs on. So a person is **here** while any connected socket of theirs
 * holds that key, and **away** otherwise — a closed tab, a navigation to
 * another page or session, a dropped connection. Here needs no second signal
 * and no heartbeat: the interest set is already kept per socket, cleared on
 * disconnect (`sockets/interest.ts`), and synced again on every reconnect.
 * A tab in the background is still here; it still has the session open.
 *
 * ## Playing
 *
 * Here is not **playing**. A session with a routine on the real clock tells its
 * pages so in the attendance frame (`realTimeRoutines`); such a page reports
 * `sessions:playing` — its tab on screen or not, and whether the person did
 * something. The server keeps the latest report on the socket, in memory
 * (`heldOpen.ts`, which owns the rule): with **Keep running while nobody is
 * playing** off, those routines run only while a person of the session is
 * playing it. A report is taken only from a socket holding the session's key
 * whose user may open the session; the rest is ignored without a word.
 *
 * ## When it is pushed
 *
 * The interest module tells this one whenever a socket's set changes
 * (`observeInterestChanges`); a change that adds or drops an attendance key
 * schedules a push for that session — a trailing debounce per session, like
 * `sessions/rowPush.ts`, so a page that syncs twice on open, or a server
 * restart reconnecting every tab at once, yields one push per session. It
 * goes to the session's users through `broadcastToSessionUsers`: GATED and
 * LAZY, so with nobody holding the key (the last person left) nothing is
 * read and nothing is sent. The joiner's own sync is what sends them the
 * first frame.
 *
 * **Last seen** is the time a person's attendance key last came or went, in
 * memory: a restart forgets it, and a person not seen since reads `null`.
 * While they are here it is the frame's own time.
 *
 * ⚠ Not a cast **presence** (a cast member's dated span in the world): these
 * are accounts — the session's owner and its guests.
 */
import { eq } from "drizzle-orm"
import { db } from "$lib/server/db"
import * as schema from "$lib/server/db/schema"
import { checkSessionAccess } from "$lib/server/utils/sessionAccess"
import { broadcastToSessionUsers } from "$lib/server/sockets/utils/broadcastHelpers"
import {
	ATTENDANCE_EVENT,
	acceptPlayingReport,
	forgetPlaying,
	installHeldOpen,
	usersHere
} from "$lib/server/sessions/heldOpen"
import { PLAYING_EVENT } from "$lib/shared/sessions/playing"
import { scopeOfPayload } from "$lib/shared/sockets/interest"
import {
	observeInterestChanges,
	type InterestIo,
	type InterestSocket
} from "$lib/server/sockets/interest"
import {
	INTEREST_SCOPE_SEPARATOR,
	type InterestKey
} from "$lib/shared/sockets/interest"
import type { AuthenticatedSocket } from "$lib/server/sockets/auth"

export { ATTENDANCE_EVENT, usersHere }

/** How long a burst of joins and leaves runs before the session's attendance is read. */
export const ATTENDANCE_PUSH_DELAY_MS = 250

type AttendanceIo = AuthenticatedSocket["io"]

const KEY_PREFIX = `${ATTENDANCE_EVENT}${INTEREST_SCOPE_SEPARATOR}`

/** The sessions a socket's interest keys hold open: each `sessions:attendance#<id>`. */
export function sessionsHeldOpen(keys: Iterable<InterestKey>): Set<number> {
	const out = new Set<number>()
	for (const key of keys) {
		if (!key.startsWith(KEY_PREFIX)) continue
		const id = Number(key.slice(KEY_PREFIX.length))
		if (Number.isInteger(id) && id > 0) out.add(id)
	}
	return out
}

/** When each person last came or went, per session (ms). Memory only — a restart forgets. */
const lastSeen = new Map<number, Map<number, number>>()

function stamp(sessionId: number, userId: number, at: number): void {
	let people = lastSeen.get(sessionId)
	if (!people) lastSeen.set(sessionId, (people = new Map()))
	people.set(userId, at)
}

const realTime = new Map<number, { genreId: string; presetId: number | null; value: boolean }>()
let realTimeGeneration = 0
let listening = false

/**
 * Whether the session has a routine the system tick wakes — `wakesOnSystemTick`
 * in `routines/tick.ts`, the test `systemTick` runs. The answer is kept per session with the
 * genre and preset it was read for, and forgotten whenever registrations change,
 * so a warm answer costs no statement.
 */
export async function hasRealTimeRoutines(
	handle: Db,
	sessionId: number,
	genreId: string,
	presetId: number | null
): Promise<boolean> {
	const { effectiveRegistrations, onRegistrationsChanged } = await import(
		"$lib/server/pipelines/registrations/resolve"
	)
	if (!listening) {
		listening = true
		onRegistrationsChanged(() => {
			realTimeGeneration++
			realTime.clear()
		})
	}
	const kept = realTime.get(sessionId)
	if (kept && kept.genreId === genreId && kept.presetId === presetId) return kept.value
	const generation = realTimeGeneration
	const { wakesOnSystemTick } = await import("$lib/server/pipelines/routines/tick")
	const { declaredGroupsOf, routineUnitsOf, wakeableUnits } = await import(
		"$lib/server/pipelines/routines/evaluate"
	)
	const resolved = await effectiveRegistrations(handle, sessionId)
	let value = false
	if (resolved) {
		const groups = await declaredGroupsOf(handle, resolved)
		value = wakesOnSystemTick(wakeableUnits(routineUnitsOf(resolved.effective, groups?.groups)))
	}
	if (generation === realTimeGeneration) realTime.set(sessionId, { genreId, presetId, value })
	return value
}

/**
 * The session's attendance as pushed: the owner, then the guests, each with
 * their name, whether they have it open now and when they last did. `null`
 * when there is no such session any more — `broadcastToSessionUsers`' signal
 * to send nothing.
 */
export async function sessionAttendanceFrame(
	handle: Db,
	io: InterestIo,
	sessionId: number,
	now: number = Date.now()
): Promise<Sockets.Sessions.Attendance.Response | null> {
	const [owner] = await handle
		.select({
			userId: schema.users.id,
			username: schema.users.username,
			displayName: schema.users.displayName,
			genreId: schema.sessions.genreId,
			presetId: schema.sessions.presetId
		})
		.from(schema.sessions)
		.innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
		.where(eq(schema.sessions.id, sessionId))
	if (!owner) return null
	const guests = await handle
		.select({
			userId: schema.users.id,
			username: schema.users.username,
			displayName: schema.users.displayName
		})
		.from(schema.sessionGuests)
		.innerJoin(
			schema.users,
			eq(schema.users.id, schema.sessionGuests.userId)
		)
		.where(eq(schema.sessionGuests.sessionId, sessionId))

	const here = usersHere(io, sessionId)
	const seen = lastSeen.get(sessionId)
	const person = (
		row: { userId: number; username: string; displayName: string | null },
		role: "owner" | "guest"
	): Sockets.Sessions.Attendance.Person => {
		const isHere = here.has(row.userId)
		return {
			userId: row.userId,
			name: row.displayName?.trim() || row.username,
			role,
			here: isHere,
			lastSeenAt: isHere ? now : (seen?.get(row.userId) ?? null)
		}
	}
	return {
		sessionId,
		people: [
			person(owner, "owner"),
			...guests
				.filter((g) => g.userId !== owner.userId)
				.map((g) => person(g, "guest"))
		],
		...((await hasRealTimeRoutines(handle, sessionId, owner.genreId, owner.presetId))
			? { realTimeRoutines: true as const }
			: {})
	}
}

/** One pending push per session. Empty between bursts. */
const pending = new Map<number, ReturnType<typeof setTimeout>>()

/**
 * Tell this session's users who has it open, once the burst settles.
 * Returns at once and never throws: it is called from inside the interest
 * sync, which must stay synchronous and quiet (`sockets/interest.ts`).
 */
export function broadcastSessionAttendance(
	io: AttendanceIo | undefined,
	sessionId: number
): void {
	if (!io || !Number.isInteger(sessionId)) return
	try {
		const existing = pending.get(sessionId)
		if (existing) clearTimeout(existing)
		const timer = setTimeout(() => {
			pending.delete(sessionId)
			try {
				void broadcastToSessionUsers(
					io,
					sessionId,
					ATTENDANCE_EVENT,
					// LAZY: the roster reads are the cost, and nobody holding the
					// key — the last person left — means nobody to tell.
					() => sessionAttendanceFrame(db, io, sessionId)
				).catch(() => {})
			} catch {
				// A stale `io`: a list one push behind is the whole of the damage.
			}
		}, ATTENDANCE_PUSH_DELAY_MS)
		;(timer as { unref?: () => void }).unref?.()
		pending.set(sessionId, timer)
	} catch {
		// As above.
	}
}

/**
 * The interest observer: a socket that took or dropped a session's
 * attendance key is a person arriving or leaving — stamp when, and push.
 */
export function noteAttendanceChange(
	socket: InterestSocket & { io?: AttendanceIo },
	before: ReadonlySet<InterestKey>,
	after: ReadonlySet<InterestKey>
): void {
	const was = sessionsHeldOpen(before)
	const is = sessionsHeldOpen(after)
	const moved = [...was, ...is].filter((id) => was.has(id) !== is.has(id))
	if (!moved.length) return
	const userId = socket.user?.id
	const at = Date.now()
	for (const sessionId of was) if (!is.has(sessionId)) forgetPlaying(socket, sessionId)
	for (const sessionId of new Set(moved)) {
		if (typeof userId === "number") stamp(sessionId, userId, at)
		broadcastSessionAttendance(socket.io, sessionId)
	}
}

/** Bound from `connectSockets`: start hearing who opens and leaves a session. */
export function installAttendance(io?: InterestIo): void {
	if (io) {
		installHeldOpen({
			io,
			mayOpen: async (sessionId, userId) => (await checkSessionAccess(sessionId, userId, db as unknown as Db)).hasAccess,
			ask: (id) => broadcastSessionAttendance(io as unknown as AttendanceIo, id)
		})
	}
	observeInterestChanges("attendance", noteAttendanceChange)
}

/**
 * A page's `sessions:playing` report (`sockets/sessionsPlaying.ts` hands it
 * here). A session known to have no real-time routine takes none; every other
 * goes to `acceptPlayingReport`, which ignores what it may not keep.
 */
export async function takePlayingReport(socket: Parameters<typeof acceptPlayingReport>[0], raw: unknown): Promise<void> {
	const scope = scopeOfPayload(PLAYING_EVENT, raw)
	if (scope !== null && realTime.get(Number(scope))?.value === false) return
	await acceptPlayingReport(socket, raw)
}

/** Drop every pending push and every last-seen time. Shutdown, and the reset a test needs. */
export function __resetAttendanceForTests(): void {
	for (const timer of pending.values()) clearTimeout(timer)
	pending.clear()
	lastSeen.clear()
	realTime.clear()
}

process.once("exit", () => {
	for (const timer of pending.values()) clearTimeout(timer)
	pending.clear()
})
