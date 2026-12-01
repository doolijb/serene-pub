/**
 * 🚧 **Story channels** (cpl-C; G3A, CP1) — which of a session's lanes are
 * story lanes: the lanes that keep their own turns and rounds in the turn
 * tally (`pipelines/routines/turnTally.ts`).
 *
 * A genre declares its channels (`ChannelDecl`); a channel with `lore:
 * 'story'` is a story channel, and `main` always is one. A story channel's
 * lane 1 (the bare slug) is its story lane; lane 2 and up have no rounds.
 *
 * This module owns the reading of that declaration and nothing else: the
 * tally owns the bookkeeping, `moments.ts` the moments, the turn order the
 * seats. Every read is of the SDK registry, so none sends a statement —
 * except `storyLanesOfSession`, which reads the session's genre id.
 */
import { channelDecls, channelLoreRole, formatChannel, getGenre, parseChannel } from "@serene-pub/sdk"
import { isOwnerOnlyChannel, isPersonalChannel, participantAudienceSlugsOf } from "$lib/server/channels/lanes"
import { STANDARD_GENRE_ID } from "$lib/shared/sessions/standardGenre"

/** The session's main story lane — where `session.round` is read and core's cadences count. */
export const MAIN_STORY_LANE = "main"

/** The slug of each story channel a shape declares, once each, `main` first. Pure. */
export function storyChannelsOf(shape: unknown): string[] {
	const out: string[] = [MAIN_STORY_LANE]
	for (const d of channelDecls(shape)) {
		const slug = parseChannel(d.slug).slug
		if (channelLoreRole(shape, slug) === "story" && !out.includes(slug)) out.push(slug)
	}
	return out
}

/**
 * The story channels everyone at the table reads: `storyChannelsOf` less
 * those only the owner or named participants read and those that keep a
 * lane per person. What the session's shared state may name. Pure.
 */
export function sharedStoryChannelsOf(shape: unknown): string[] {
	return storyChannelsOf(shape).filter(
		(slug) =>
			slug === MAIN_STORY_LANE ||
			(!isOwnerOnlyChannel(shape, slug) &&
				!participantAudienceSlugsOf(shape).includes(slug) &&
				!isPersonalChannel(shape, slug))
	)
}

/** A line's lane as the tally keys it: its canonical channel, `main:1` being `main`. */
export const laneOf = (channel: string | null | undefined): string => {
	const c = formatChannel(parseChannel(channel))
	return c === "main:1" ? MAIN_STORY_LANE : c
}

/** Is `lane` one of the story lanes in `lanes` (`main` always is)? */
export function isStoryLane(lanes: readonly string[], lane: string): boolean {
	return lane === MAIN_STORY_LANE || lanes.includes(lane)
}

/** The story channels of a genre by id (Story when none); a registry read, no statement. */
export function storyLanesOfGenre(genreId: string | null | undefined): string[] {
	return storyChannelsOf(getGenre(genreId ?? STANDARD_GENRE_ID)?.shape)
}

/** The story channels of the genre a session runs (one read of its genre id). */
export async function storyLanesOfSession(db: Db, sessionId: number): Promise<string[]> {
	const { sessionGenreOf } = await import("$lib/server/sessions/annexFields")
	return storyLanesOfGenre(await sessionGenreOf(db, sessionId))
}
