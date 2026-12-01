import { useTypedSocket } from "$lib/client/sockets/loadSockets.client"
import type { InterestContext } from "$lib/client/sockets/interest.svelte"

export interface OwnerSlugView {
	/** The pub's stored owner slug; null while none is set. */
	readonly ownerSlug: string | null
	/** While none is set: the one owner slug the pub's own items already use. */
	readonly suggested: string | null
	/** False until the server has answered once. */
	readonly loaded: boolean
	/** Ask the server again (after a refusal that says the stored slug moved). */
	reload(): void
}

/**
 * The pub's owner slug, read once on mount and kept current by the server's
 * later pushes of the same event. Every form that names a new item under an
 * owner slug reads it here and asks for one only while none is stored.
 * Call during component initialisation, with the interest context the form
 * already uses.
 */
export function useOwnerSlug(
	interest: Pick<InterestContext, "requestWithInterest">
): OwnerSlugView {
	const socket = useTypedSocket()
	let ownerSlug = $state<string | null>(null)
	let suggested = $state<string | null>(null)
	let loaded = $state(false)

	$effect(() =>
		interest.requestWithInterest("systemSettings:getOwnerSlug", {}, (res) => {
			ownerSlug = res.ownerSlug ?? null
			suggested = res.suggested ?? null
			loaded = true
		})
	)

	return {
		get ownerSlug() {
			return ownerSlug
		},
		get suggested() {
			return suggested
		},
		get loaded() {
			return loaded
		},
		reload() {
			socket?.emit("systemSettings:getOwnerSlug", {})
		}
	}
}
