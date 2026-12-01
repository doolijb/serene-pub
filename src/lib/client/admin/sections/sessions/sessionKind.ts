/**
 * The Kind facet of Admin › Sessions. A session is a group when it was made as
 * one; otherwise it is one character only when exactly one character is in it,
 * and "none" (No character) when none is. A session not made as a group that
 * holds several characters has no kind here, so no count claims it.
 */
export type SessionKind = "group" | "single" | "none"

export function sessionKindOf(row: {
	isGroup: boolean
	characterCount: number
}): SessionKind | null {
	if (row.isGroup) return "group"
	if (row.characterCount === 0) return "none"
	return row.characterCount === 1 ? "single" : null
}
