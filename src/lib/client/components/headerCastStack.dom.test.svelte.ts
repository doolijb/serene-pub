/**
 * The header's cast stack: each face stays readable, so the earlier face
 * stands on top of the one after it (as AvatarStack does).
 */
import { afterEach, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"
import Header from "./Header.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
	vi.unstubAllGlobals()
})

test("an earlier face has a higher z-index than the one after it", () => {
	vi.stubGlobal("localStorage", {
		getItem: () => null,
		setItem: () => {},
		removeItem: () => {}
	})
	const ctx = $state<Partial<OpenSessionCtx>>({
		sessionId: 1,
		sessionName: "The Lantern Inn",
		genreName: "Chat",
		cast: [
			{
				key: "character:1",
				name: "Robin",
				avatarSrc: null,
				isPersona: false,
				isNext: false
			},
			{
				key: "character:2",
				name: "Nell",
				avatarSrc: null,
				isPersona: false,
				isNext: true
			}
		],
		headerNotice: null
	})
	app = mount(Header, {
		target: document.body,
		props: {},
		context: new Map<string, unknown>([["openSessionCtx", ctx]])
	})
	flushSync()
	const faces = [...document.querySelectorAll<HTMLElement>("li.sp-head-face")]
	expect(faces).toHaveLength(2)
	const [a, b] = faces.map((f) => Number(f.style.zIndex))
	expect(a).toBeGreaterThan(b)
})
