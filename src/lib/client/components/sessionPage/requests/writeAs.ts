/**
 * 🚧 `write-as` (core only): write as another of the viewer's seats, by the
 * seat's participant reference (`seatRef`). The page's own choice judges it
 * (`writeAs`): a seat not among the viewer's own in play is refused.
 */

/** What this answer needs of the page. */
export interface WriteAsDeps {
	writeAs(seatRef: string): void
}

/** Answer one `write-as`. */
export function answerWriteAs(params: unknown, deps: WriteAsDeps): void {
	const seatRef = (params as Record<string, unknown> | null | undefined)?.seatRef
	if (typeof seatRef !== "string" || !seatRef.trim()) throw new Error("write-as needs a seatRef.")
	deps.writeAs(seatRef.trim())
}
