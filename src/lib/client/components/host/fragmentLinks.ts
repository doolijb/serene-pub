import { landOn } from "$lib/client/utils/landOn"

/** The Messages widget's link back to the start of a message. */
const JUMP_LINK = "[data-widget-part~='messages.message-jump'] > a[href^='#']"

/** A message's content cell: what is measured for the jump link. */
const CONTENT = "[data-widget-part~='messages.message-content']"

/** The attribute the host sets on a content cell taller than {@link LONG_SHARE} of the screen. */
export const LONG_ATTR = "data-sp-long"

/** How much of the screen's height a message must pass to be "long". */
export const LONG_SHARE = 0.6

/**
 * Marks each message in a box whose content is taller than most of the
 * screen with {@link LONG_ATTR}, and keeps the mark true as messages arrive,
 * grow while streaming, are edited, and as the window resizes. A widget
 * cannot measure itself, so the host does it; the stylesheet gives a marked
 * message's **Back to the start** link a row of its own, and every other
 * message no row at all. Returns the teardown.
 */
export function watchLongMessages(box: HTMLElement): () => void {
	if (typeof ResizeObserver === "undefined") return () => {}
	const limit = () => window.innerHeight * LONG_SHARE
	const mark = (el: Element, height: number) => {
		const long = height > limit()
		if (el.hasAttribute(LONG_ATTR) !== long) el.toggleAttribute(LONG_ATTR, long)
	}
	const sizes = new ResizeObserver((entries) => {
		for (const entry of entries) {
			const box = entry.borderBoxSize?.[0]
			mark(entry.target, box ? box.blockSize : entry.target.getBoundingClientRect().height)
		}
	})
	const watched = new Set<Element>()
	const watch = (root: ParentNode) => {
		const found = root instanceof Element && root.matches(CONTENT) ? [root] : []
		for (const el of [...found, ...root.querySelectorAll(CONTENT)]) {
			if (watched.has(el)) continue
			watched.add(el)
			sizes.observe(el)
		}
	}
	const added = new MutationObserver((records) => {
		for (const record of records) {
			for (const node of record.removedNodes) {
				if (!(node instanceof Element)) continue
				for (const el of watched) {
					if (node === el || node.contains(el)) {
						sizes.unobserve(el)
						watched.delete(el)
					}
				}
			}
			for (const node of record.addedNodes) if (node instanceof Element) watch(node)
		}
	})
	const onResize = () => {
		for (const el of watched) mark(el, el.getBoundingClientRect().height)
	}
	watch(box)
	added.observe(box, { childList: true, subtree: true })
	window.addEventListener("resize", onResize)
	return () => {
		window.removeEventListener("resize", onResize)
		added.disconnect()
		sizes.disconnect()
		watched.clear()
	}
}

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
