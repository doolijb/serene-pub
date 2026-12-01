/**
 * A missing session asks for nothing whose refusal would toast: the session
 * page's scene, cue, state and tray reads wait until the session has loaded
 * (`loadedSessionId`), so a session that is not there never sends them.
 * Pinned from the page's source (the page is not mountable in a test).
 */
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"

const source = readFileSync(resolve(process.cwd(), "src/routes/sessions/[id]/+page.svelte"), "utf8")
const script = source.slice(source.indexOf("<script"), source.indexOf("</script>"))

function effects(code: string): string[] {
	const out: string[] = []
	let at = code.indexOf("$effect(() => {")
	while (at !== -1) {
		let depth = 0
		let i = code.indexOf("{", at)
		const start = i
		for (; i < code.length; i++) {
			if (code[i] === "{") depth++
			else if (code[i] === "}" && --depth === 0) break
		}
		out.push(code.slice(start, i + 1))
		at = code.indexOf("$effect(() => {", i)
	}
	return out
}

describe("a missing session asks for nothing that would toast", () => {
	const all = effects(script)
	test("the effect that asks sessions:get does not read the scenes", () => {
		const opener = all.filter((e) => e.includes('"sessions:get"'))
		expect(opener).toHaveLength(1)
		expect(opener[0]).not.toContain("refreshScenes")
	})
	test("the scenes are read from an effect that returns early on a null loadedSessionId", () => {
		const reader = all.filter((e) => e.includes("refreshScenes"))
		expect(reader).toHaveLength(1)
		expect(reader[0]).toMatch(/const id = loadedSessionId\s+if \(id == null\) return/)
	})
	test("the session state opens for the loaded session", () => {
		expect(script).toContain("openSessionState(loadedSessionId)")
	})
	test("the cues flow is handed the loaded session", () => {
		expect(script).toMatch(/createSceneCuesFlow\(\{[^}]*sessionId: \(\) => loadedSessionId \?\? NaN/)
	})
	test("the not-found block links to the Sessions view", () => {
		const block = source.slice(source.indexOf("{#if notFound}"), source.indexOf("{:else}", source.indexOf("{#if notFound}")))
		expect(block).toContain('href="/sessions"')
	})
})
