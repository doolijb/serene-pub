import fs from "node:fs"
import path from "node:path"
import { describe, expect, test } from "vitest"
import { GUIDE_ORDER } from "./build-docs.js"

const NOTES_DIR = path.resolve(__dirname, "../docs/release-notes")
const prNumber = (slug: string) => Number(slug.match(/pr-(\d+)$/)?.[1])

describe("GUIDE_ORDER release notes", () => {
	const notes = GUIDE_ORDER[GUIDE_ORDER.length - 1]

	test("the last group is Release notes", () => {
		expect(notes.group).toBe("Release notes")
	})

	test("it holds every release-notes page, newest first", () => {
		const onDisk = fs
			.readdirSync(NOTES_DIR)
			.filter((f) => f.endsWith(".md"))
			.map((f) => `release-notes/${f.replace(/\.md$/, "")}`)
		expect([...notes.pages].sort()).toEqual([...onDisk].sort())
		const newestFirst = [...onDisk].sort(
			(a, b) => prNumber(b) - prNumber(a)
		)
		expect(notes.pages).toEqual(newestFirst)
	})

	test("no other group lists a release-notes page", () => {
		for (const g of GUIDE_ORDER.slice(0, -1))
			expect(
				g.pages.filter((p) => p.startsWith("release-notes/"))
			).toEqual([])
	})
})
