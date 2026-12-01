/**
 * The words on the run card above the composer. The card names the run (its
 * shown name, else its label spaced out) with only the first letter upper-cased,
 * and leaves the status to the row while a row on its channel is generating.
 */

/** The run's name for a person: the shown name, else the label, spaced out; first letter only. */
export function runCardName(
	name: string | undefined | null,
	label: string | undefined | null
): string {
	const raw = (name?.trim() ? name : (label ?? "Working")).replace(/[-_]/g, " ")
	return raw.charAt(0).toUpperCase() + raw.slice(1)
}

/** The right-hand text: none while a row on the channel says it itself; else the status, else the stage. */
export function runCardStatus(args: {
	status: string
	stage?: string | null
	rowStops: boolean
}): string {
	if (args.rowStops) return ""
	return args.status || args.stage || ""
}
