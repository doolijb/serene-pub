import type { StoryClock } from "$lib/shared/lorebooks/storyDate"

/**
 * The one sentence that says where a session stands in its story.
 *
 * A session that follows its line's present says the line's present; a
 * session with a clock, or a date the person moved or typed, says that
 * date. Never both. Until the line's presents have arrived the follow
 * sentence says nothing about dates: an empty answer is not "nothing dated".
 */
export function standsSentence(o: {
	/** The line's presents have arrived. */
	loaded: boolean
	/** The present of the line being read; null when it has none. */
	followed: StoryClock | null
	/** A stored clock, or a date moved or typed: the session does not follow. */
	moving: boolean
	/** The date the person is on; null when empty. */
	draft: StoryClock | null
	/** The date field is saying its own sentence about the draft. */
	problem: string | null
	spell: (d: StoryClock) => string
}): { followed: string; clock: string } {
	if (o.moving) {
		return {
			followed: "",
			clock:
				!o.problem && o.draft
					? `Stands at ${o.spell(o.draft)}. Moving it never moves the lorebook's present.`
					: ""
		}
	}
	if (o.followed) {
		return {
			followed: `Stands at ${o.spell(o.followed)}, the line's present. It moves as the lorebook does.`,
			clock: ""
		}
	}
	return {
		followed: o.loaded
			? "Nothing on this line is dated yet, and no clock is set on it."
			: "",
		clock: ""
	}
}
