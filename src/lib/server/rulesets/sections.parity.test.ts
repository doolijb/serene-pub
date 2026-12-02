/**
 * The rules reading layer answers from the sections alone (`sections.ts`);
 * here it answers exactly what the reading of the shape before the sections
 * answers, for every kind of ruleset the engine meets: a registered one, a
 * template, a stored document (read as the pub's store reads one), and a
 * declaration in the shape before the sections read directly.
 *
 * Compared, order-sensitive: the selectors and their families, the stats,
 * the repertoires, the library, the ruleset's own conventions, the
 * conventions a session plays (no values, every preset, every single
 * choice) with their normalised form, the settings and presets, the setting
 * values and the preset they select, the check method of every selector,
 * and the turn economy line and degrees.
 */

import { describe, expect, test } from "vitest"
import "@serene-pub/core-catalog"
import { RULESET_TEMPLATES, VIS_ITINERIS_RULESET_ID, WHEREWITHAL_RULESET_ID } from "@serene-pub/core-catalog"
import {
	_rulesetDeclOf,
	declaresSections,
	getRuleset,
	normaliseRuleset,
	presetsOf,
	rulesetCheckMethod,
	rulesetConventionsFor,
	rulesetDocumentOf,
	rulesetInSections,
	rulesetPresetOf,
	rulesetSelectorFamily,
	rulesetSelectors,
	rulesetSettingValues,
	settingsOf,
	type RulesetConventions,
	type RulesetDecl,
	type RulesetDocument,
	type RulesetProps
} from "@serene-pub/sdk"
import { turnEconomyLine } from "./engine"
import { visItinerisBeforeSections, visItinerisDocumentBeforeSections } from "./beforeSections.testkit"
import {
	checkMethodFor,
	libraryOf,
	normalisedConventionsOf,
	ownConventionsOf,
	presetDeclsOf,
	presetOfValues,
	repertoiresOf,
	selectorFamilyOf,
	selectorsOf,
	sessionConventionsOf,
	settingDeclsOf,
	settingValuesOf,
	statsOf
} from "./sections"

const FREEFORM = "core:ruleset/freeform@1"

/** A stored document read the way the pub's store reads one, then declared. */
function declaredFromDocument(doc: RulesetDocument): RulesetDecl {
	const props = { ...rulesetInSections(doc), id: doc.id, version: doc.version } as unknown as RulesetProps
	return _rulesetDeclOf(doc.id as RulesetDecl["id"], props)
}

interface Case {
	name: string
	/** What the layer is asked about. */
	ruleset: object
	/** The shape before the sections, hung on or read off the same declaration. */
	view: RulesetDecl
}

const registered = (id: string): Case => {
	const decl = getRuleset(id as RulesetDecl["id"])!
	return { name: `registered ${id}`, ruleset: decl, view: decl }
}

const templates = RULESET_TEMPLATES.map((t): Case => {
	const decl = _rulesetDeclOf(t.id, { ...t.ruleset } as unknown as RulesetProps)
	return { name: `template ${t.id}`, ruleset: decl, view: decl }
})

const freeformDocument = (): Case => {
	const decl = declaredFromDocument(rulesetDocumentOf(getRuleset(FREEFORM as RulesetDecl["id"])!))
	return { name: "stored document: freeform", ruleset: decl, view: decl }
}

const visItinerisDocument = (): Case => {
	const decl = declaredFromDocument(visItinerisDocumentBeforeSections())
	return { name: "stored document: old-shape vis itineris", ruleset: decl, view: decl }
}

const oldShapeDirect = (): Case => {
	const decl = { ...visItinerisBeforeSections(), id: VIS_ITINERIS_RULESET_ID } as unknown as RulesetDecl
	return { name: "old-shape declaration read directly", ruleset: decl, view: decl }
}

/** A declaration before the sections with a check method of a package's kind beside a core one. */
const packageKindDirect = (): Case => {
	const decl = {
		id: "test:ruleset/omens@1",
		name: { en: "Omens" },
		conventions: { methods: { omen: { kind: "acme:tarot" }, d20: { kind: "die-target", sides: 20 } }, defaultMethod: "d20", time: { unit: "round" } },
		selectors: { "read-omen": { kind: "check", method: "omen" } }
	} as unknown as RulesetDecl
	return { name: "old-shape declaration with a package's check method", ruleset: decl, view: decl }
}

/** A declaration before the sections throwing one die against top-level difficulty bands. */
const diceWithBandsDirect = (): Case => {
	const decl = {
		id: "test:ruleset/bands@1",
		name: { en: "Bands" },
		conventions: { dice: { sides: 20 }, time: { unit: "round" } },
		difficultyBands: [
			{ id: "easy", label: { en: "Easy" }, target: 10 },
			{ id: "hard", label: { en: "Hard" }, target: 15, default: true }
		]
	} as unknown as RulesetDecl
	return { name: "old-shape declaration with dice and difficulty bands", ruleset: decl, view: decl }
}

const CASES: Case[] = [
	registered(FREEFORM),
	registered(VIS_ITINERIS_RULESET_ID),
	registered(WHEREWITHAL_RULESET_ID),
	...templates,
	freeformDocument(),
	visItinerisDocument(),
	oldShapeDirect(),
	packageKindDirect(),
	diceWithBandsDirect()
]

/** Equal, and equal in order; for a declaration before the sections, equal and in the same order wherever the engine iterates. */
function sameIn(inSections: boolean, actual: unknown, expected: unknown) {
	expect(actual).toEqual(expected)
	if (inSections) expect(JSON.stringify(actual)).toBe(JSON.stringify(expected))
	else expect(iterated(actual)).toEqual(iterated(expected))
}

/** An object is read by field name: order is observable only where the engine iterates (entry, id and key lists), so only those orders are compared. */
function iterated(v: unknown): unknown {
	if (Array.isArray(v)) return v.map((x) => (Array.isArray(x) && typeof x[0] === "string" ? x[0] : x && typeof x === "object" && !Array.isArray(x) ? orderOf(x as Record<string, unknown>) : x))
	if (v instanceof Map) return [...v.keys()]
	if (v && typeof v === "object") return orderOf(v as Record<string, unknown>)
	return v
}
function orderOf(o: Record<string, unknown>): unknown {
	const out: Record<string, unknown> = {}
	const piece = o.piece as { fields?: object } | undefined
	if (piece?.fields) out.fields = Object.keys(piece.fields)
	if (Array.isArray(o.choices)) out.choices = (o.choices as { id: string }[]).map((c) => c.id)
	if (Array.isArray(o.bands)) out.bands = (o.bands as { id: string }[]).map((b) => b.id)
	if (o.methods && typeof o.methods === "object") out.methods = Object.keys(o.methods)
	if (o.degrees && typeof o.degrees === "object") out.degreeBands = ((o.degrees as { bands?: { id: string }[] }).bands ?? []).map((b) => b.id)
	if (o.id !== undefined) out.id = o.id
	const settingChoices = Object.entries(o).filter(([, x]) => Array.isArray((x as { choices?: unknown })?.choices))
	if (settingChoices.length) out.settingChoices = settingChoices.map(([k, x]) => [k, (x as { choices: { id: string }[] }).choices.map((c) => c.id)])
	return out
}

/** A session's conventions normalised by the SDK, with the difficulty bands the declaration states — the reading the layer must equal. */
const sessionNormalised = (conventions: RulesetConventions, view: RulesetDecl) =>
	normaliseRuleset({ conventions, difficultyBands: view.difficultyBands }).conventions

/** No values, every preset's values, every single (setting, choice). */
function valueSets(view: RulesetDecl): Record<string, string>[] {
	const out: Record<string, string>[] = [{}]
	for (const p of presetsOf(view)) out.push({ ...p.values })
	for (const [k, s] of Object.entries(settingsOf(view))) for (const c of s.choices) out.push({ [k]: c.id })
	return out
}

test("the templates are the seven core ships", () => {
	expect(RULESET_TEMPLATES.length).toBe(7)
})

describe.each(CASES)("$name", ({ ruleset, view }) => {
	const same = (actual: unknown, expected: unknown) => sameIn(declaresSections(ruleset), actual, expected)
	test("selectors and families", () => {
		const old = rulesetSelectors(view)
		same([...selectorsOf(ruleset)], [...old])
		for (const name of old.keys()) same(selectorFamilyOf(ruleset, name), rulesetSelectorFamily(view, name))
	})

	test("stats, repertoires, library", () => {
		// An unstated list reads as none.
		same(statsOf(ruleset), view.stats ?? [])
		same(repertoiresOf(ruleset), view.repertoires ?? [])
		same(libraryOf(ruleset), view.compendium)
	})

	test("own conventions", () => {
		same(ownConventionsOf(ruleset), normaliseRuleset(view).conventions)
	})

	test("session conventions and their normalised form", () => {
		for (const values of valueSets(view)) {
			const now = sessionConventionsOf(ruleset, values)
			const old = rulesetConventionsFor(view, values)
			same(now, old)
			same(normalisedConventionsOf(now, ruleset), sessionNormalised(old, view))
		}
		same(sessionConventionsOf(ruleset), rulesetConventionsFor(view))
	})

	test("settings and presets", () => {
		same(settingDeclsOf(ruleset), settingsOf(view))
		same(presetDeclsOf(ruleset), presetsOf(view))
		for (const values of valueSets(view)) {
			same(settingValuesOf(ruleset, { values }), rulesetSettingValues(view, { values }))
			same(presetOfValues(ruleset, values), rulesetPresetOf(view, values))
		}
		for (const p of presetsOf(view)) same(settingValuesOf(ruleset, { preset: p.id }), rulesetSettingValues(view, { preset: p.id }))
	})

	test("check method of every selector", () => {
		const conventions = ownConventionsOf(ruleset)
		const old = normaliseRuleset(view).conventions
		for (const name of [undefined, ...rulesetSelectors(view).keys()])
			same(checkMethodFor(ruleset, conventions, name), rulesetCheckMethod({ stats: view.stats, selectors: view.selectors, conventions: old }, name))
	})

	test("turn economy line and degrees", () => {
		for (const values of valueSets(view)) {
			const now = sessionConventionsOf(ruleset, values)
			const old = rulesetConventionsFor(view, values)
			expect(turnEconomyLine(now)).toBe(turnEconomyLine(old))
			same(normalisedConventionsOf(now, ruleset).degrees, sessionNormalised(old, view).degrees)
		}
	})
})
