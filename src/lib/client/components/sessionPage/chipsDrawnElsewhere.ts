/**
 * Whether a chip in the Actions row would repeat a control drawn elsewhere on
 * screen. The chip is hidden only while that other control is drawn.
 */

type Entry = { ref: string | null; channel?: unknown }

const channelOf = (e: Entry): string =>
	typeof e.channel === "string" && e.channel ? e.channel : "main"

/**
 * A Turn line is placed for this channel with its next-up half drawn, and the
 * newest line is not a failed reply (the line then offers *Try again* in
 * place of who is next). Anything not established reads as false.
 */
export function turnLineNextUpDrawn(args: {
	show: boolean
	/** The channels a placed Turn line draws its next-up half for. */
	drawnChannels: readonly string[]
	channel?: string
	newestReplyFailed?: boolean
}): boolean {
	if (!args.show || args.newestReplyFailed) return false
	return args.drawnChannels.includes(args.channel ?? "main")
}

/**
 * The turn line draws its own pick: *Someone else* beside a head on this
 * channel, or *Pick* when nobody is lined up. An empty order reads *Pick*
 * only with people to choose from and the round not waiting on anyone
 * (`waitingFor` empty); with that reading missing (`null` / absent), or
 * naming someone, the line reads *Waiting for ‹name›* or nothing and the chip
 * stays.
 */
export function turnLinePicks(args: {
	show: boolean
	drawnChannels: readonly string[]
	order: readonly Entry[]
	channel?: string
	canChoose: boolean
	newestReplyFailed?: boolean
	/** How many people the order's candidates name. */
	candidateCount?: number
	/** Whom the round waits on, as the turn line reads it; `null` when the reading is not available. */
	waitingFor?: readonly string[] | null
}): boolean {
	if (!turnLineNextUpDrawn(args)) return false
	if (!args.order.length)
		return !!args.waitingFor && args.waitingFor.length === 0 && (args.candidateCount ?? 0) > 0
	return args.canChoose && args.order.some((e) => channelOf(e) === (args.channel ?? "main"))
}

/** The newest reply draws its own Regenerate, so the chip's would be a second one. */
export function rowRegenerates(args: {
	chipDisabled: boolean
	canRegenerateLastMessage: boolean
	messagePrimary: readonly { specSlug?: string; key?: string }[]
}): boolean {
	return (
		!args.chipDisabled &&
		args.canRegenerateLastMessage &&
		args.messagePrimary.some((a) => a.specSlug === "core" && a.key === "retry")
	)
}
