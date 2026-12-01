import { listSessionGenres, type SessionGenre } from "$lib/server/pipelines/entities/sessionGenres"
import { sessionReadingAndChainOf } from "$lib/server/state/reading"
import { castWriteEpoch, castWritesInFlight } from "./sessionCastWrites"

/** The session's reading and overlay chain, as `sessionReadingAndChainOf` gives them. */
export type SessionReadingAndChain = Awaited<ReturnType<typeof sessionReadingAndChainOf>>

/**
 * The reads one run makes more than once and no write of the run can change
 * between two of them, held in one host's closure (never at module scope: two
 * runs share nothing).
 *
 * Every entry is neither read nor written while a `host.call` / `host.commit`
 * is in flight on this host or a `castWrite` is in flight: each read then goes
 * to the database. A failed read is not remembered. A hit is a
 * `structuredClone`, so a caller never receives the object another caller (or
 * the memo) holds, nor the lazily cached maps a reading carries.
 *
 * - The genre catalogue is read once per host (the whole run); the lookup
 *   answers as `getSessionGenre` does.
 * - The session's reading follows the `session_cast` memo's rule: cleared when
 *   the host's in-flight count rises from 0 and when it returns to 0, and an
 *   entry stored before a `castWrite` began or ended is dropped. Its key is
 *   session + line + moment; the session's own reading is the line and moment
 *   the session stands at, so the key is `${sessionId}|own|own`, and a
 *   speaker's swapped reading can never be served for it.
 */
export interface RunReads {
	/** `getSessionGenre(db, genreId)`'s answer, from the catalogue. */
	genre(genreId: string): Promise<SessionGenre | null>
	/** `sessionReadingAndChainOf(db, sessionId)`: the session's own reading. */
	sessionReadingAndChain(sessionId: number): Promise<SessionReadingAndChain>
	/** The host's in-flight count rises (a `host.call` / `host.commit` begins). */
	enterHostWrite(): void
	/** Whether the run's memos are bypassed now: a host write or a `castWrite` in flight. */
	bypassed(): boolean
	/** The host's in-flight count falls (a `host.call` / `host.commit` ends). */
	leaveHostWrite(): void
}

export function createRunReads(db: Db): RunReads {
	let hostInFlight = 0
	let genreCatalogue: Promise<SessionGenre[]> | null = null
	const readings = new Map<string, Promise<SessionReadingAndChain>>()
	let readingEpoch = 0

	const bypassed = () => hostInFlight > 0 || castWritesInFlight() > 0

	const genres = (): Promise<SessionGenre[]> => {
		if (bypassed()) return listSessionGenres(db)
		if (!genreCatalogue) {
			const pending = listSessionGenres(db)
			genreCatalogue = pending
			pending.catch(() => {
				if (genreCatalogue === pending) genreCatalogue = null
			})
		}
		return genreCatalogue
	}

	return {
		async genre(genreId) {
			const found = (await genres()).find((g) => g.genreId === genreId) ?? null
			return found ? structuredClone(found) : null
		},
		async sessionReadingAndChain(sessionId) {
			if (bypassed()) return sessionReadingAndChainOf(db, sessionId)
			if (readingEpoch !== castWriteEpoch()) {
				readings.clear()
				readingEpoch = castWriteEpoch()
			}
			const key = `${sessionId}|own|own`
			let pending = readings.get(key)
			if (!pending) {
				pending = sessionReadingAndChainOf(db, sessionId)
				readings.set(key, pending)
				const stored = pending
				stored.catch(() => {
					if (readings.get(key) === stored) readings.delete(key)
				})
			}
			return structuredClone(await pending)
		},
		bypassed,
		enterHostWrite() {
			if (hostInFlight++ === 0) readings.clear()
		},
		leaveHostWrite() {
			if (--hostInFlight === 0) readings.clear()
		}
	}
}
