/**
 * The Messages widget's jump link moves within its own box: to the message's
 * top, with the keyboard, and with no change to the page's URL. Any other
 * `#id` link in a widget is left to the browser.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { followFragmentLink, LONG_ATTR, watchLongMessages } from "./fragmentLinks"
import { LANDED_EVENT } from "$lib/client/utils/landOn"

function box(html: string): HTMLElement {
	const el = document.createElement("div")
	el.innerHTML = html
	document.body.append(el)
	return el
}

function click(target: Element, init: MouseEventInit = {}): MouseEvent {
	const e = new MouseEvent("click", {
		bubbles: true,
		cancelable: true,
		button: 0,
		...init
	})
	Object.defineProperty(e, "target", { value: target })
	return e
}

afterEach(() => {
	document.body.innerHTML = ""
	vi.restoreAllMocks()
})

describe("followFragmentLink", () => {
	test("scrolls the target's top into view, focuses it and keeps the URL", () => {
		const b = box(
			`<div id="message-7" tabindex="-1">text</div><span data-widget-part="messages.message-jump"><a href="#message-7">up</a></span>`
		)
		const row = b.querySelector<HTMLElement>("#message-7")!
		const scroll = vi.fn()
		row.scrollIntoView = scroll
		const landed = vi.fn()
		b.addEventListener(LANDED_EVENT, landed)
		const before = location.href

		const e = click(b.querySelector("a")!)
		expect(followFragmentLink(e, b)).toBe(true)

		expect(e.defaultPrevented).toBe(true)
		expect(scroll).toHaveBeenCalledWith({
			block: "start",
			behavior: "auto"
		})
		expect(landed).toHaveBeenCalledOnce()
		expect(document.activeElement).toBe(row)
		expect(row.classList.contains("sp-landed")).toBe(false)
		expect(location.href).toBe(before)
	})

	test("finds the target from a click on the link's icon", () => {
		const b = box(
			`<p id="top"></p><span data-widget-part="messages.message-jump"><a href="#top"><span class="icon"></span></a></span>`
		)
		b.querySelector<HTMLElement>("#top")!.scrollIntoView = vi.fn()
		expect(followFragmentLink(click(b.querySelector(".icon")!), b)).toBe(
			true
		)
	})

	test("leaves a target outside the box to the browser", () => {
		box(`<div id="elsewhere"></div>`)
		const b = box(`<span data-widget-part="messages.message-jump"><a href="#elsewhere">go</a></span>`)
		const e = click(b.querySelector("a")!)
		expect(followFragmentLink(e, b)).toBe(false)
		expect(e.defaultPrevented).toBe(false)
	})

	test("leaves modified clicks and non-fragment links to the browser", () => {
		const b = box(
			`<p id="t"></p><span data-widget-part="messages.message-jump"><a id="frag" href="#t">a</a></span><a id="ext" href="https://example.com">b</a>`
		)
		expect(
			followFragmentLink(
				click(b.querySelector("#frag")!, { ctrlKey: true }),
				b
			)
		).toBe(false)
		expect(followFragmentLink(click(b.querySelector("#ext")!), b)).toBe(
			false
		)
	})

	test("leaves every other fragment link in a widget to the browser", () => {
		const b = box(`<p id="t"></p><a href="#t">a</a>`)
		const e = click(b.querySelector("a")!)
		expect(followFragmentLink(e, b)).toBe(false)
		expect(e.defaultPrevented).toBe(false)
	})
})

/** A ResizeObserver the test drives: `resize(el, h)` reports a new height. */
class FakeResizeObserver {
	static all: FakeResizeObserver[] = []
	watched = new Set<Element>()
	constructor(private cb: ResizeObserverCallback) {
		FakeResizeObserver.all.push(this)
	}
	observe(el: Element) {
		this.watched.add(el)
	}
	unobserve(el: Element) {
		this.watched.delete(el)
	}
	disconnect() {
		this.watched.clear()
	}
	static resize(el: Element, blockSize: number) {
		for (const o of FakeResizeObserver.all) {
			if (!o.watched.has(el)) continue
			o.cb(
				[{ target: el, borderBoxSize: [{ blockSize, inlineSize: 100 }] } as unknown as ResizeObserverEntry],
				o as unknown as ResizeObserver
			)
		}
	}
}

describe("watchLongMessages", () => {
	const content = `<div data-widget-part="messages.message-content"><p>text</p><span data-widget-part="messages.message-jump"><a href="#m">up</a></span></div>`

	afterEach(() => {
		FakeResizeObserver.all = []
		vi.unstubAllGlobals()
	})

	test("marks only content taller than 60% of the screen, and follows it as it changes", () => {
		vi.stubGlobal("ResizeObserver", FakeResizeObserver)
		vi.stubGlobal("innerHeight", 1000)
		const b = box(content)
		const stop = watchLongMessages(b)
		const el = b.querySelector("[data-widget-part~='messages.message-content']")!

		FakeResizeObserver.resize(el, 400)
		expect(el.hasAttribute(LONG_ATTR)).toBe(false)
		FakeResizeObserver.resize(el, 800)
		expect(el.hasAttribute(LONG_ATTR)).toBe(true)
		FakeResizeObserver.resize(el, 500)
		expect(el.hasAttribute(LONG_ATTR)).toBe(false)
		stop()
	})

	test("watches messages that arrive after it starts", async () => {
		vi.stubGlobal("ResizeObserver", FakeResizeObserver)
		vi.stubGlobal("innerHeight", 1000)
		const b = box("")
		const stop = watchLongMessages(b)
		b.insertAdjacentHTML("beforeend", content)
		await new Promise((r) => setTimeout(r, 0))
		const el = b.querySelector("[data-widget-part~='messages.message-content']")!
		FakeResizeObserver.resize(el, 900)
		expect(el.hasAttribute(LONG_ATTR)).toBe(true)
		stop()
	})

	test("stops watching once torn down", () => {
		vi.stubGlobal("ResizeObserver", FakeResizeObserver)
		vi.stubGlobal("innerHeight", 1000)
		const b = box(content)
		watchLongMessages(b)()
		const el = b.querySelector("[data-widget-part~='messages.message-content']")!
		FakeResizeObserver.resize(el, 900)
		expect(el.hasAttribute(LONG_ATTR)).toBe(false)
	})
})
