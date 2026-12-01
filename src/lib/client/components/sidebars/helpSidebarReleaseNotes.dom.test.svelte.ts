/**
 * Help index: the release notes sit in one folded group; every other group
 * is drawn open.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/state", () => ({
	page: { url: new URL("http://x/"), state: {} }
}))
vi.mock("$app/navigation", () => ({
	pushState: () => {},
	replaceState: () => {},
	goto: () => {}
}))

const { manifest } = vi.hoisted(() => {
	const page = (slug: string, title: string) => ({
		slug,
		title,
		description: "",
		source: "app",
		order: 0,
		headings: [],
		bytes: 1
	})
	const manifest = {
		version: "t",
		generatedAt: "",
		linkBase: "/docs",
		sources: { app: { group: "App" } },
		nav: [
			{
				group: "Reference and help",
				source: "app",
				pages: ["troubleshooting"]
			},
			{
				group: "Release notes",
				source: "app",
				pages: ["release-notes/0.6.0-pr-7", "release-notes/0.6.0-pr-6"]
			}
		],
		pages: {
			troubleshooting: page("troubleshooting", "Troubleshooting"),
			"release-notes/0.6.0-pr-7": page(
				"release-notes/0.6.0-pr-7",
				"Notes pr-7"
			),
			"release-notes/0.6.0-pr-6": page(
				"release-notes/0.6.0-pr-6",
				"Notes pr-6"
			)
		}
	}
	return { manifest }
})

vi.mock("$lib/shared/utils/docsIndex", () => ({
	docsManifest: manifest,
	getDocMeta: (s: string) => (manifest.pages as any)[s],
	loadDocHtml: async () => "<p>body</p>"
}))

import HelpSidebar from "./HelpSidebar.svelte"

let app: ReturnType<typeof mount> | null = null
let host: HTMLElement
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

async function render() {
	host = document.createElement("div")
	document.body.append(host)
	app = mount(HelpSidebar, { target: host, props: {} as any })
	flushSync()
	await tick()
	flushSync()
}

const notesButton = () =>
	[
		...host.querySelectorAll<HTMLButtonElement>("h3 button[aria-expanded]")
	].find((b) => b.textContent?.includes("Release notes"))!

describe("Help index › release notes", () => {
	test("folded by default; opens on click, newest first; other groups need no click", async () => {
		await render()
		expect(host.textContent).toContain("Troubleshooting")
		expect(notesButton().getAttribute("aria-expanded")).toBe("false")
		expect(notesButton().textContent).toContain("2")
		expect(host.textContent).not.toContain("Notes pr-7")
		// What aria-controls names is always in the page; folded, it is hidden and empty.
		const folded = host.querySelector<HTMLElement>(
			`#${notesButton().getAttribute("aria-controls")}`
		)!
		expect(folded.hidden).toBe(true)
		expect(folded.children.length).toBe(0)

		notesButton().click()
		flushSync()
		expect(notesButton().getAttribute("aria-expanded")).toBe("true")
		const list = host.querySelector(
			`#${notesButton().getAttribute("aria-controls")}`
		)!
		expect(list.getAttribute("role")).toBe("list")
		expect((list as HTMLElement).hidden).toBe(false)
		const text = list.textContent!
		expect(text).toContain("Notes pr-7")
		expect(text.indexOf("Notes pr-7")).toBeLessThan(
			text.indexOf("Notes pr-6")
		)
	})
})
