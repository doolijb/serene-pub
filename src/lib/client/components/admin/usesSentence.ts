/** What an event's pipeline is when the preset stores no binding: whose it is, when it is another genre's. */
export function usesSentence(e: { name: string; sourceGenre?: string }): string {
	return e.sourceGenre ? `Uses ${e.sourceGenre}'s ${e.name}.` : `Uses ${e.name}.`
}
