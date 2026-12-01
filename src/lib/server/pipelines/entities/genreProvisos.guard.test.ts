/**
 * Guard: core never names a genre's field by a spelling of its own. The rules core enforces
 * from a genre's fields (Keep every turn, sheet latitude, item-move latitude, the tool kinds)
 * are read through `shape.provisos` (`provisoFieldOf`); a literal core field key in host or
 * client code outside tests would reach a genre only by an accident of spelling.
 *
 * Exempt, by exact path: the two stored-data mappers that write the literal keys and must keep
 * doing so (`sessions/honorModeRetired.ts`, `db/defaults.ts`).
 *
 * The second `describe` guards `showDice`, the Lair's Show outcomes field: a history read takes
 * its numbers rule from the `outcomeNumbers` port, which a genre's spec wires from the genre's
 * own field, so core never reads that field by its spelling. The one exemption is the fallback
 * module `messages/diceWords.ts`, which keeps the ⏳ spelling for a read that wires nothing,
 * until 0.7.
 */
import { describe, expect, test } from "vitest"
import fs from "fs"
import path from "path"

const KEYS = ["keepEveryTurn", "ownerSheetLatitude", "playerSheetLatitude", "ownerItemMoves", "playerItemMoves"]

const EXEMPT = new Set(["src/lib/server/sessions/honorModeRetired.ts", "src/lib/server/db/defaults.ts"])

const COMMENT_START = ["*", "//", "/*", "<!--"]

/** What a line of code says that reads a core field key by its spelling; empty when clean. */
export function provisoLiteralHits(line: string): string[] {
	const hits: string[] = []
	const code = line.replaceAll("TURN_DELETE_REFUSALS.keepEveryTurn", "")
	for (const k of KEYS) {
		if (new RegExp(`["']${k}["']`).test(code)) hits.push(`quoted ${k}`)
		if (new RegExp(`\\.${k}\\b`).test(code)) hits.push(`.${k}`)
		if (new RegExp(`\\b${k}\\s+in\\b`).test(code)) hits.push(`${k} in`)
	}
	if (/\b(fields|pins|next|cur|genreFields)\s*(\?\.|\.)\s*tools\b/.test(code)) hits.push("tools read off a fields object")
	if (/\b(fields|pins|next|cur|genreFields)\s*\[\s*["']tools["']\s*\]/.test(code)) hits.push('fields["tools"]')
	if (/["']tasks["']\s*,\s*["']tools["']/.test(code)) hits.push('"tasks", "tools"')
	return hits
}

const isComment = (line: string) => {
	const t = line.trim()
	return COMMENT_START.some((c) => t.startsWith(c))
}

function* walk(dir: string): Generator<string> {
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, e.name)
		if (e.isDirectory()) {
			if (e.name === "node_modules" || p.endsWith(path.join("src", "lib", "generated"))) continue
			yield* walk(p)
		} else if (/\.(ts|svelte)$/.test(e.name)) yield p
	}
}

describe("no literal core field key in host or client code", () => {
	test("the finished tree reads every rule through provisos", () => {
		const root = process.cwd()
		const found: string[] = []
		for (const top of ["src/lib/server", "src/lib/client", "src/lib/shared"]) {
			for (const file of walk(path.join(root, top))) {
				const rel = path.relative(root, file).split(path.sep).join("/")
				if (EXEMPT.has(rel) || rel.includes(".test.") || rel.includes("test.svelte") || rel.includes("/fixtures/"))
					continue
				fs.readFileSync(file, "utf8")
					.split("\n")
					.forEach((line, i) => {
						if (isComment(line)) return
						const hits = provisoLiteralHits(line)
						if (hits.length) found.push(`${rel}:${i + 1}  ${hits.join(", ")}  ${line.trim()}`)
					})
			}
		}
		expect(found, "read the field the genre names in provisos (provisoFieldOf), never a spelling of core's own").toEqual([])
	})
})

const OUTCOME_KEYS = ["showDice"]

const OUTCOME_EXEMPT = new Set(["src/lib/server/messages/diceWords.ts"])

/** What a line of code says that reads the Show outcomes field by its spelling; empty when clean. */
export function outcomeLiteralHits(line: string): string[] {
	const hits: string[] = []
	for (const k of OUTCOME_KEYS) {
		if (new RegExp(`["']${k}["']`).test(line)) hits.push(`quoted ${k}`)
		if (new RegExp(`\\.${k}\\b`).test(line)) hits.push(`.${k}`)
		if (new RegExp(`\\b${k}\\s+in\\b`).test(line)) hits.push(`${k} in`)
	}
	return hits
}

describe("no literal Show outcomes key in host or client code", () => {
	test("a history read takes its numbers rule from the outcomeNumbers port", () => {
		const root = process.cwd()
		const found: string[] = []
		for (const top of ["src/lib/server", "src/lib/client", "src/lib/shared"]) {
			for (const file of walk(path.join(root, top))) {
				const rel = path.relative(root, file).split(path.sep).join("/")
				if (OUTCOME_EXEMPT.has(rel) || rel.includes(".test.") || rel.includes("test.svelte") || rel.includes("/fixtures/"))
					continue
				fs.readFileSync(file, "utf8")
					.split("\n")
					.forEach((line, i) => {
						if (isComment(line)) return
						const hits = outcomeLiteralHits(line)
						if (hits.length) found.push(`${rel}:${i + 1}  ${hits.join(", ")}  ${line.trim()}`)
					})
			}
		}
		expect(found, "wire outcomeNumbers from the genre's own field; the ⏳ spelling lives in messages/diceWords.ts alone").toEqual([])
	})
})

describe("outcomeLiteralHits", () => {
	test.each(["fields.showDice", "(await genreFieldsOf(id)).showDice", 'fields["showDice"]', 'const k = "showDice"', '"showDice" in declared'])(
		"catches %s",
		(line) => {
			expect(outcomeLiteralHits(line).length).toBeGreaterThan(0)
		}
	)

	test.each(["showDice:", "SHOW_DICE_FIELD", "input.outcomeNumbers !== false", "showDiceRows", '{ ports: ["outcomeNumbers"] }'])(
		"lets %s pass",
		(line) => {
			expect(outcomeLiteralHits(line)).toEqual([])
		}
	)
})

describe("provisoLiteralHits", () => {
	test.each([
		"fields.keepEveryTurn",
		"(await genreFieldsFor(db, id)).keepEveryTurn",
		'fields["playerSheetLatitude"]',
		'owner: "ownerSheetLatitude"',
		'"playerItemMoves" in declared',
		"fields.tools",
		"pins.tools",
		"delete next.tools",
		'for (const k of ["tasks", "tools"])',
		'cur["tools"]'
	])("catches %s", (line) => {
		expect(provisoLiteralHits(line).length).toBeGreaterThan(0)
	})

	test.each([
		"TURN_DELETE_REFUSALS.keepEveryTurn",
		"keepEveryTurn:",
		'provisoFieldOf(genre, "turnKeeping")',
		"input?.tools",
		"this.tools.length",
		"needs.tools",
		'grades["tools"] ?? 0',
		'{ ports: ["tools"] }'
	])("lets %s pass", (line) => {
		expect(provisoLiteralHits(line)).toEqual([])
	})
})
