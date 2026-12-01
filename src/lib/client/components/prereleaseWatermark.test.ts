/**
 * The build stamp is always on screen: it moves only when the phone tab bar
 * exists, into the bar's own bottom padding strip (never hidden), and never
 * takes a click.
 */
import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const SRC = readFileSync(
	fileURLToPath(new URL("./PrereleaseWatermark.svelte", import.meta.url)),
	"utf8"
)
const STYLE = SRC.slice(SRC.indexOf("<style>")).replace(/\/\*[\s\S]*?\*\//g, "")

describe("PrereleaseWatermark", () => {
	it("below lg it sits in the tab bar's bottom strip, only when the bar exists", () => {
		const m = STYLE.match(
			/@media \(width < 64rem\)\s*\{\s*([^{]+)\{\s*bottom:\s*0;\s*line-height:\s*0\.75rem;\s*\}/
		)
		expect(m).not.toBeNull()
		expect(m![1]).toContain("body:has([data-phone-tabbar])")
		expect(m![1]).toContain(".prerelease-watermark")
	})

	it("the stamp's line fits the 12px strip", () => {
		const base = STYLE.match(/\.prerelease-watermark\s*\{([^}]*)\}/)
		expect(base![1]).toMatch(/font-size:\s*0\.65rem;/)
	})

	it("the shell's bottom bar carries the marker", () => {
		const layout = readFileSync(
			fileURLToPath(new URL("./Layout.svelte", import.meta.url)),
			"utf8"
		)
		expect(layout).toMatch(/<nav\s+data-phone-tabbar\b/)
	})

	it("it never takes a pointer event", () => {
		const base = STYLE.match(/\.prerelease-watermark\s*\{([^}]*)\}/)
		expect(base![1]).toMatch(/pointer-events:\s*none;/)
	})
})
