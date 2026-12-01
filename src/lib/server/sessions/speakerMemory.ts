/**
 * 🚧 **The speaker's Memory** — what a cast member's *Memory* (a cast
 * version's *Remembers as of* and *Nothing before*, `shared/lorebooks/
 * castMemory.ts`) changes in what that character reads when it is the speaker
 * of a turn. The param `speakerMemory` of the lore read runs it. (Name
 * provisional.)
 *
 * The rule, for the speaker of the turn (a card, or a card-less seat):
 * 1. **Whose Memory.** The members whose version in force draws the speaker's
 *    card (or the seat's own member) and carries a Memory are the candidates;
 *    none: the speaker reads as the session does, at no cost. The speaker's
 *    member, resolved as the speaker-in-cast read resolves it, picks among them.
 * 2. **Remembers as of** swaps only the line and the moment of the session's
 *    reading, for the speaker's lore reads (`speakerMemoryReadingOf`). The
 *    cast, names and tags stay at the session's reading.
 * 3. **Nothing before** drops dated events earlier than the bar, by
 *    `compareDates`: History days (so attended-day summaries too) and, where
 *    the speaker is known, earlier scenes. It never drops undated lore,
 *    Perpetual entries, knowledge ties, presences or the transcript window.
 * 4. **What the speaker lived through in this session is theirs**
 *    ({@link SPEAKER_KEEPS_WHAT_THIS_SESSION_LIVED}): the History days behind
 *    this session's scenes are read for the speaker as the session reads them,
 *    whatever *Remembers as of* cuts. *Nothing before* still applies to them.
 * 5. With the Timeline off, dates play no part: the Memory is ignored (stored
 *    values kept). A Memory adds no text to any prompt.
 *
 * What it owns: the judgement over rows already read. What it does not: the
 * stored values (`character_versions`), the reading's construction
 * (`state/reading.ts`), the in-cast and knowledge judgements.
 */
import {
	compareDates,
	dayOnly,
	formatDate,
	type StoryDate
} from "$lib/shared/lorebooks/storyDate"
import type { CastMemory } from "$lib/shared/lorebooks/castMemory"
import { parseSeatRef } from "$lib/server/sessions/seats"

/**
 * 🚧 ★ The one place the other answer to "does a character remember what it
 * lived through in this session" is a one-line change: `true`, the History
 * days behind this session's scenes stay the speaker's whatever
 * *Remembers as of* cuts.
 */
export const SPEAKER_KEEPS_WHAT_THIS_SESSION_LIVED = true

/** Whether a Memory is applied to this read: the param is not `false`, a speaker is named, the Timeline is on. */
export function speakerMemoryApplies(input: {
	param: unknown
	ref: string | null
	timelineOff: boolean
}): boolean {
	return input.param !== false && input.ref !== null && !input.timelineOff
}

/** A member as the Memory judgement reads it. */
export interface MemoryMember {
	castMemberId: number
	activeCardId: number | null
	memory: CastMemory | null
}

/**
 * The members that could be the speaker and carry a Memory: the member a
 * `seated-member:` ref names, or the members drawn with the card a
 * `character:` ref names. Judged on what is already read.
 */
export function memoryCandidates(
	members: Iterable<MemoryMember>,
	ref: string
): MemoryMember[] {
	const parsed = parseSeatRef(ref)
	if (!parsed) return []
	return [...members].filter(
		(m) =>
			m.memory !== null &&
			(parsed.form === "seated-member"
				? m.castMemberId === parsed.id
				: parsed.form === "character" && m.activeCardId === parsed.id)
	)
}

/** The speaker's Memory: the candidate that is the resolved speaker member; null when none is. */
export function memoryOfSpeaker(
	candidates: readonly MemoryMember[],
	speakerMemberId: number | null
): CastMemory | null {
	if (speakerMemberId === null) return null
	return (
		candidates.find((c) => c.castMemberId === speakerMemberId)?.memory ??
		null
	)
}

/** A row of the lore read as the filters see it. */
export interface MemoryRow {
	id: number
	source: string
	year?: number | null
	month?: number | null
	day?: number | null
}

/** The row's date, or null when it has none (undated). */
function dateOfRow(row: MemoryRow): StoryDate | null {
	return typeof row.year === "number"
		? { year: row.year, month: row.month ?? null, day: row.day ?? null }
		: null
}

/** Whether a dated event is earlier than the bar (`compareDates`); undated is never. */
export function beforeBar(date: StoryDate | null, bar: StoryDate): boolean {
	return date !== null && compareDates(dayOnly(date), bar) < 0
}

/**
 * The speaker's rows: the rows of the speaker's own read, plus (the flag) the
 * History days behind this session's scenes from the session-reading read,
 * then History days earlier than the bar left out. Rows keep their type order
 * and, inside a type, their id order. Returns the rows and how many History
 * days the bar left out.
 */
export function speakerMemoryRows<T extends MemoryRow>(input: {
	/** The speaker's own read: rows with the place of their type. */
	own: readonly { e: T; t: number }[]
	/** The session-reading read of the same book. */
	session: readonly { e: T; t: number }[]
	/** History entry ids this session's scenes are compiled into. */
	behindIds: ReadonlySet<number>
	nothingBefore: StoryDate | null
	keepLived?: boolean
}): { rows: { e: T; t: number }[]; barLeftOut: number } {
	const keepLived = input.keepLived ?? SPEAKER_KEEPS_WHAT_THIS_SESSION_LIVED
	let rows = [...input.own]
	if (keepLived && input.behindIds.size) {
		const have = new Set(rows.map((r) => r.e.id))
		const extra = input.session.filter(
			(r) =>
				r.e.source === "history" &&
				input.behindIds.has(r.e.id) &&
				!have.has(r.e.id)
		)
		if (extra.length)
			rows = [...rows, ...extra].sort(
				(a, b) => a.t - b.t || a.e.id - b.e.id
			)
	}
	let barLeftOut = 0
	const bar = input.nothingBefore
	if (bar) {
		rows = rows.filter((r) => {
			if (r.e.source !== "history") return true
			if (!beforeBar(dateOfRow(r.e), bar)) return true
			barLeftOut++
			return false
		})
	}
	return { rows, barLeftOut }
}

/** Earlier scenes opened before the bar left out; a scene with no recorded clock is kept. */
export function scenesFromBar<T extends { openedStoryClock: StoryDate | null }>(
	scenes: readonly T[],
	bar: StoryDate
): { kept: T[]; leftOut: number } {
	const kept = scenes.filter((s) => !beforeBar(s.openedStoryClock, bar))
	return { kept, leftOut: scenes.length - kept.length }
}

const plural = (n: number, one: string, many: string): string =>
	n === 1 ? `1 ${one}` : `${n} ${many}`

/** 🚧 ★ The receipt for a read at the Memory's line and moment. */
export function rememberedAsReceipt(
	name: string,
	line: string,
	date: StoryDate
): string {
	return `Read as ${name} remembers: ${line}, ${formatDate(date)}`
}

/** 🚧 ★ The receipt for events the bar left out. */
export function barReceipt(name: string, n: number, bar: StoryDate): string {
	return `${plural(n, "event", "events")} before ${formatDate(bar)} left out: ${name} remembers nothing before it`
}

/** 🚧 ★ The receipt for earlier-scene summaries the bar left out. */
export function scenesBarReceipt(
	name: string,
	n: number,
	bar: StoryDate
): string {
	return `${plural(n, "scene summary", "scene summaries")} before ${formatDate(bar)} left out: ${name} remembers nothing before it`
}

/** What a lore read did for the speaker's Memory, noted on the rows it returns. */
export interface SpeakerMemoryNote {
	name: string
	/** The line's name and the moment, when *Remembers as of* is set. */
	asOf: { line: string; date: StoryDate } | null
	/** The bar and how many History days it left out, when *Nothing before* is set. */
	bar: { date: StoryDate; leftOut: number } | null
}

const NOTES = new WeakMap<object, SpeakerMemoryNote>()

/** Records the note on the rows the read returns (never on a shared array). */
export function noteSpeakerMemory(rows: object, note: SpeakerMemoryNote): void {
	NOTES.set(rows, note)
}

/** The receipt lines of the read that returned `rows`; none when no Memory applied (the bar's line only when it left something out). */
export function speakerMemoryReceiptsOf(rows: unknown): string[] {
	const note =
		typeof rows === "object" && rows !== null ? NOTES.get(rows) : undefined
	if (!note) return []
	return [
		...(note.asOf
			? [rememberedAsReceipt(note.name, note.asOf.line, note.asOf.date)]
			: []),
		...(note.bar && note.bar.leftOut > 0
			? [barReceipt(note.name, note.bar.leftOut, note.bar.date)]
			: [])
	]
}
