/** The Admin address's title names the section on screen, page first. */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"

vi.mock("$app/navigation", () => ({
	goto: vi.fn(),
	pushState: vi.fn(),
	replaceState: vi.fn()
}))
vi.mock("$app/state", () => ({
	page: { state: {}, url: new URL("http://x/admin"), data: {} }
}))

const { page } = await import("$app/state")
const { adminRouter } = await import("$lib/client/admin/adminRouter.svelte")
const Rest = (await import("./[...rest]/+page.svelte")).default
const Index = (await import("./+page.svelte")).default

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
})

describe("Admin page titles", () => {
	test("a section address names its nav label and follows the router", () => {
		adminRouter.adopt("/admin/prompts")
		app = mount(Rest, { target: document.body })
		flushSync()
		expect(document.title).toBe("Prompts — Admin — Serene Pub")
		adminRouter.adopt("/admin/pipelines/events/3")
		flushSync()
		expect(document.title).toBe("Events — Admin — Serene Pub")
		adminRouter.adopt("/admin/nowhere")
		flushSync()
		expect(document.title).toBe("Admin — Serene Pub")
	})

	test("a server render names the section from the address while the router holds its default", () => {
		const served = page.url
		adminRouter.adopt("/admin")
		;(page as { url: URL }).url = new URL("http://x/admin/prompts")
		try {
			app = mount(Rest, { target: document.body })
			flushSync()
			expect(document.title).toBe("Prompts — Admin — Serene Pub")
		} finally {
			;(page as { url: URL }).url = served
		}
	})

	test("the index address is the Overview", () => {
		adminRouter.adopt("/admin")
		app = mount(Index, { target: document.body })
		flushSync()
		expect(document.title).toBe("Overview — Admin — Serene Pub")
	})
})
