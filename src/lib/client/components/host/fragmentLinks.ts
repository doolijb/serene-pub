import { landOn } from "$lib/client/utils/landOn"

/** The Messages widget's link back to the start of a message. */
const JUMP_LINK = "[data-widget-part~='messages.message-jump'] > a[href^='#']"

/**
 * A plain click on the Messages widget's **Back to the start of this
 * message** link moves to that message in the same box, without touching the
 * page's URL or history: the message's top is brought into view, and it takes
 * the keyboard when it can (`tabindex`). No other link is handled: every
 * other widget's `#id` links are left to the browser. Returns whether the
 * click was handled.
 */
export function followFragmentLink(e: MouseEvent, box: HTMLElement): boolean {
	if (e.defaultPrevented || e.button !== 0) return false
	if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
	const link = (e.target as Element | null)?.closest?.(JUMP_LINK)
	if (!link || !box.contains(link)) return false
	const id = link.getAttribute("href")!.slice(1)
	if (!id) return false
	const target = box.querySelector<HTMLElement>(`#${CSS.escape(id)}`)
	if (!target) return false
	e.preventDefault()
	landOn(target, {
		block: "start",
		ring: false,
		focus: target.hasAttribute("tabindex") ? target : null
	})
	return true
}
