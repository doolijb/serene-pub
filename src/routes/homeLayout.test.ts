/**
 * Home's page layout and title, read from the source: an 8px phone gutter and a
 * 16px gutter from `md` that does not depend on a docked sidebar, grids that read the `home` container
 * rather than the viewport, and the page-first title.
 */
import { describe, expect, test } from "vitest"
import fs from "fs"
import path from "path"

const source = fs.readFileSync(
	path.resolve(process.cwd(), "src/routes/+page.svelte"),
	"utf8"
)

describe("Home page", () => {
	test("the dashboard wrapper adds the 16px gutter from md only; the phone keeps the outer 8px", () => {
		const wrapper = source.match(/<div class="(@container\/home[^"]*)"/)
		expect(wrapper).not.toBeNull()
		const classes = wrapper![1]!.split(/\s+/)
		expect(classes).toContain("md:px-4")
		expect(classes).not.toContain("px-2")
		expect(classes).not.toContain("px-4")
	})

	test("the dashboard grids use container variants only", () => {
		const grids = [
			...source.matchAll(/class="(grid grid-cols-[12] [^"]*)"/g)
		]
		expect(grids.length).toBe(4)
		for (const [, cls] of grids) {
			const variants = cls!.split(/\s+/).filter((c) => c.includes(":"))
			expect(variants.length).toBeGreaterThan(0)
			for (const v of variants)
				expect(v).toMatch(/^@min-\[\d+px\]\/home:/)
		}
	})

	test("the title names the page first", () => {
		const title = source.match(/<title>([\s\S]*?)<\/title>/)
		expect(title?.[1]?.replace(/\s+/g, " ").trim()).toBe(
			'{dataReady && !setupComplete ? "Get started" : "Home"} — Serene Pub'
		)
		expect(source).not.toContain("Serene Pub - ")
	})
})
