/** The Documentation address's title names the page being read, page first. */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"

vi.mock("$lib/shared/utils/docsIndex", () => ({
	getDocMeta: (slug: string) =>
		slug === "sessions" ? { title: "Sessions" } : undefined
}))

const { helpRouter } = await import("$lib/client/shell/helpRouter.svelte")
const Slug = (await import("./[...slug]/+page.svelte")).default
const Index = (await import("./+page.svelte")).default

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
})

describe("Documentation page titles", () => {
	test("a page names its doc title and follows the router", () => {
		helpRouter.adopt("/docs/sessions")
		app = mount(Slug, { target: document.body })
		flushSync()
		expect(document.title).toBe("Sessions — Documentation — Serene Pub")
		helpRouter.adopt("/docs/unknown")
		flushSync()
		expect(document.title).toBe("Documentation — Serene Pub")
	})

	test("the index is just Documentation", () => {
		helpRouter.adopt("/docs")
		app = mount(Index, { target: document.body })
		flushSync()
		expect(document.title).toBe("Documentation — Serene Pub")
	})
})
