/**
 * The Models card's line about when the connections behind the loadouts
 * were last checked. Opening Overview asks for a re-check after its first
 * answer, so a check time different from the first one this page saw is the
 * check that opening caused.
 */
export function checkedLine(
	checkedAt: string | null | undefined,
	firstCheckedAt: string | null | undefined,
	ago: (iso: string) => string
): string | null {
	if (!checkedAt) return null
	return firstCheckedAt !== undefined && checkedAt !== firstCheckedAt
		? `Checked when you opened this page, ${ago(checkedAt)}`
		: `Connections last checked ${ago(checkedAt)}`
}
