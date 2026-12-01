/**
 * The "What sessions may change" card in Settings › User, rendered: one card,
 * one heading and one explanation over the two write-mode rows.
 */
import { describe, expect, test, vi } from "vitest"
import { render } from "svelte/server"

vi.mock("$app/environment", () => ({ dev: false, building: false }))
vi.mock("$app/navigation", () => ({ goto: () => {} }))
vi.mock("$lib/client/sockets/socketInstance", () => ({
	getSocket: () => ({ emit: () => {}, on: () => {}, off: () => {} })
}))
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	useInterest: () => {},
	declareInterest: () => () => {},
	requestWithInterest: () => {},
	getInterestContext: () => undefined
}))

import UserSettingsTab from "./UserSettingsTab.svelte"
import { LIBRARY_WRITE_MODE_HELP } from "$lib/shared/library/libraryWriteMode"

function renderTab(opts: {
	accounts: boolean
	isAdmin: boolean
	android?: boolean
}) {
	return render(UserSettingsTab, {
		props: {},
		context: new Map<string, unknown>([
			[
				"systemSettingsCtx",
				{
					settings: {
						isAccountsEnabled: opts.accounts,
						isAndroidWrapper: opts.android ?? false,
						defaultLanguage: "en"
					}
				}
			],
			[
				"userCtx",
				{
					user: {
						id: 1,
						username: "admin",
						displayName: null,
						isAdmin: opts.isAdmin
					}
				}
			],
			["userSettingsCtx", { settings: { effectiveLanguage: "en" } }],
			["panelsCtx", {}]
		])
	}).body
}

const NEW_HELP =
	"How your sessions may change the lorebooks you own and add to your library; a lorebook can allow less, and a session adds to your library only when its genre or preset does."
const OLD_LORE_HELP =
	"How your sessions may change the lorebooks you own; a lorebook can allow less, never more."

function count(html: string, s: string) {
	return html.split(s).length - 1
}

describe("the What sessions may change card", () => {
	const html = renderTab({ accounts: false, isAdmin: true })

	test("one heading and one explanation", () => {
		expect(count(html, ">What sessions may change<")).toBe(1)
		expect(count(html, NEW_HELP)).toBe(1)
		expect(html).not.toContain(OLD_LORE_HELP)
		expect(html).not.toContain(LIBRARY_WRITE_MODE_HELP)
	})

	test("both settings keep their headings", () => {
		expect(html).toMatch(/<h4[^>]*>\s*Lorebook writes from sessions\s*<\/h4>/)
		expect(html).toMatch(/<h4[^>]*>\s*Library write mode\s*<\/h4>/)
	})

	test("both radio groups are there", () => {
		expect(html).toContain('name="user-lore-write-mode"')
		expect(html).toContain('name="user-library-write-mode"')
	})
})
