/** Who brought a turn order option, read from stored rows alone. */
import { describe, expect, it } from "vitest"
import { turnOrderOptionBringerOf, type SessionRegistrations } from "$lib/server/pipelines/registrations/resolve"

const row = (key: string, origin: string, over: Record<string, unknown> = {}) =>
	({
		key,
		origin,
		dropped: false,
		triggerFamily: "event",
		triggerRef: "turn-order-asked",
		specSlug: "x:spec/turn-order",
		...over
	}) as never

const rows = (genre: unknown[], preset: unknown[] = [], session: unknown[] = []) =>
	({ genre, preset, session }) as SessionRegistrations["rows"]

describe("turnOrderOptionBringerOf", () => {
	it("a genre's own default is the genre's", () => {
		expect(turnOrderOptionBringerOf(rows([row("a", "core")]), "a")).toEqual({ by: "genre" })
	})
	it("a genre row of a package is that plugin's", () => {
		expect(turnOrderOptionBringerOf(rows([row("a", "package:demo.x")]), "a")).toEqual({ by: "plugin", pluginId: "demo.x" })
	})
	it("a genre row of origin pub is the genre's: a genre made on this pub is a genre", () => {
		expect(turnOrderOptionBringerOf(rows([row("a", "pub")]), "a")).toEqual({ by: "genre" })
	})
	it("a preset row of an administrator's origins is this pub's", () => {
		expect(turnOrderOptionBringerOf(rows([], [row("a", "admin")]), "a")).toEqual({ by: "pub" })
		expect(turnOrderOptionBringerOf(rows([], [row("a", "upgrade")]), "a")).toEqual({ by: "pub" })
	})
	it("a preset row of any other origin is the genre's", () => {
		expect(turnOrderOptionBringerOf(rows([], [row("a", "preset")]), "a")).toEqual({ by: "genre" })
	})
	it("a key in both the genre's rows and the preset's is the genre's word", () => {
		expect(turnOrderOptionBringerOf(rows([row("a", "package:demo.x")], [row("a", "admin")]), "a")).toEqual({
			by: "plugin",
			pluginId: "demo.x"
		})
		expect(turnOrderOptionBringerOf(rows([row("a", "core")], [row("a", "admin")]), "a")).toEqual({ by: "genre" })
	})
	it("a change or a drop is no registration; a session's rows or none leave the genre", () => {
		expect(turnOrderOptionBringerOf(rows([], [row("a", "admin", { specSlug: null })]), "a")).toEqual({ by: "genre" })
		expect(turnOrderOptionBringerOf(rows([], [], [row("a", "session")]), "a")).toEqual({ by: "genre" })
		expect(turnOrderOptionBringerOf(rows([]), "a")).toEqual({ by: "genre" })
	})
})
