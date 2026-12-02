/**
 * 🚧 **The rules reading layer** — the one place the rules engine reads a
 * ruleset's sections.
 *
 * Rules:
 *
 *  · A ruleset is read through `rulesetSections(decl)` (once per declaration
 *    object) and nothing else: never off the lists a registered declaration
 *    carries beside its sections (`stats`, `repertoires`, `selectors`,
 *    `compendium`, `conventions`, `difficultyBands`, `settings`, `presets`).
 *  · What a declaration **states** in the shape before sections — its own
 *    enumerable `stats`, `selectors`, `conventions` and `difficultyBands`,
 *    never a list the registry derived and hung beside its sections — is
 *    read as stated (`stated`): read into sections it would lose or gain
 *    entries that shape does not play (a check method of a package's kind;
 *    each way to decide as a check by its own name; a stat selector as a
 *    stat). Stated conventions are laid over what the sections read back as,
 *    key by key, as the SDK's normalisation does. Nothing else in this layer
 *    reads a stated key.
 *  · Every answer keeps the engine's shape — a stat entry, a selector map, a
 *    repertoire, normalised conventions, a setting declaration — so a caller
 *    changes where it asks, never what it is told.
 *  · The conversions (sections → stats, selectors, repertoire, conventions,
 *    settings) are written here and read the sections alone. Where the SDK
 *    owns a pure rule over those answers (selector names and families, the
 *    setting values, the preset, the conventions a session plays, the
 *    normalisation, the check method), the SDK's rule runs on this layer's
 *    answers — one owner per rule.
 *  · Pure: the same declaration answers the same, and the answer is read
 *    once per declaration object.
 */

import {
	CORE_FUNCTION_IDS,
	RULESET_ID_PATTERN,
	checkMethodKindOfFunction,
	declaresSections,
	entryTypeFields,
	functionRefKey,
	normaliseConventions,
	rulesetAttributeOwners,
	rulesetAttributeSlots,
	rulesetCheckMethod,
	rulesetConventionsFor,
	rulesetPresetOf,
	rulesetSections,
	rulesetSelectorFamily,
	rulesetSelectors,
	rulesetSettingValues,
	slotSlug,
	type CheckMethodDecl,
	type CompendiumDecl,
	type DegreeCrosswalk,
	type DifficultyBand,
	type NormalisedConventions,
	type RepertoireDecl,
	type RulesetConventions,
	type RulesetEntryTypeDecl,
	type RulesetOptions,
	type RulesetPresetDecl,
	type RulesetProps,
	type RulesetSections,
	type RulesetSelectorDecl,
	type RulesetSettingDecl,
	type RulesetTime
} from "@serene-pub/sdk"

/** A stat entry as the engine reads it: a slot, with its range, default and owners. */
type RulesetStatEntry = NonNullable<RulesetProps["stats"]>[number]

/** The ruleset's sections, read once per declaration object. */
const SECTIONS = new WeakMap<object, RulesetSections>()
export function sectionsOf(ruleset: object): RulesetSections {
	let s = SECTIONS.get(ruleset)
	if (!s) SECTIONS.set(ruleset, (s = rulesetSections(ruleset)))
	return s
}

/**
 * A key the declaration states itself in the shape before sections: an own
 * enumerable key. A list the registry derives from the sections is hung
 * unenumerated, so it is never taken for a stated one.
 */
function stated<T>(ruleset: object, key: "stats" | "selectors" | "conventions" | "difficultyBands"): T | undefined {
	return Object.prototype.propertyIsEnumerable.call(ruleset, key) ? ((ruleset as Record<string, unknown>)[key] as T | undefined) : undefined
}

/** Reads `compute` once per declaration object. */
function once<T>(cache: WeakMap<object, T>, ruleset: object, compute: () => T): T {
	if (cache.has(ruleset)) return cache.get(ruleset)!
	const v = compute()
	cache.set(ruleset, v)
	return v
}

// ── Attributes ──────────────────────────────────────────────────────────────

const STATS = new WeakMap<object, readonly RulesetStatEntry[]>()

/** The attributes as slot entries, each under the slot it is filed under; none when the ruleset says no attributes. */
export function statsOf(ruleset: object): readonly RulesetStatEntry[] {
	return once(STATS, ruleset, () => {
		// Rule: stats the declaration states are read as stated; a declaration not in sections has those alone.
		const own = stated<readonly RulesetStatEntry[]>(ruleset, "stats")
		if (own !== undefined || !declaresSections(ruleset)) return own ?? []
		const attributes = sectionsOf(ruleset).attributes
		if (attributes === undefined) return []
		const id = (ruleset as { id?: unknown }).id
		const slots = typeof id === "string" && RULESET_ID_PATTERN.test(id) ? rulesetAttributeSlots({ id, attributes }) : new Map<string, string>()
		return attributes
			.filter((a) => slots.has(a?.id))
			.map((a) => ({
				id: slots.get(a.id)!,
				...(a.borrowed === true ? { borrowed: true as const } : {}),
				...(a.required !== undefined ? { required: a.required } : {}),
				...(a.start !== undefined ? { default: a.start } : {}),
				...(a.config !== undefined ? { config: a.config } : {}),
				...(a.carriedBy !== undefined || a.owner !== undefined ? { appliesTo: [...rulesetAttributeOwners(a)] } : {})
			})) as RulesetStatEntry[]
	})
}

// ── Selectors ───────────────────────────────────────────────────────────────

const SELECTOR_RECORD = new WeakMap<object, Readonly<Record<string, RulesetSelectorDecl>> | null>()

/** The selectors the sections declare beyond the attributes' slot names: checks, worked-out values, tallies, ways to decide, and attributes named otherwise than their slot. */
function selectorRecordOf(ruleset: object): Readonly<Record<string, RulesetSelectorDecl>> | undefined {
	return (
		once(SELECTOR_RECORD, ruleset, () => {
			// Rule: selectors the declaration states are read as stated; a declaration not in sections has those alone.
			const own = stated<Readonly<Record<string, RulesetSelectorDecl>>>(ruleset, "selectors")
			if (own !== undefined || !declaresSections(ruleset)) return own ?? null
			const s = sectionsOf(ruleset)
			const attributes = s.attributes ?? []
			if (s.functions === undefined && !attributes.some((a) => typeof a?.slot === "string" && slotSlug(a.slot) !== a.id)) return null
			const sel: Record<string, RulesetSelectorDecl> = {}
			for (const a of attributes) if (typeof a?.slot === "string" && slotSlug(a.slot) !== a.id) sel[a.id] = { kind: "stat", slot: a.slot } as RulesetSelectorDecl
			for (const f of s.functions ?? []) {
				const key = functionRefKey(f)
				const o = (f?.options ?? {}) as Record<string, unknown>
				const base = o.base !== undefined ? { base: o.base } : {}
				const within = o.within !== undefined ? { within: o.within } : {}
				if (f.ref === CORE_FUNCTION_IDS.check) sel[key] = { kind: "check", ...base, ...(o.way !== undefined ? { method: o.way } : {}), ...within } as RulesetSelectorDecl
				else if (f.ref === CORE_FUNCTION_IDS.workedOut)
					sel[key] = {
						kind: "derived",
						from: Array.isArray(o.from) ? [...o.from] : [],
						...(o.onSheet !== undefined ? { onSheet: o.onSheet } : {}),
						...(o.label !== undefined ? { label: o.label } : {})
					} as RulesetSelectorDecl
				else if (f.ref === CORE_FUNCTION_IDS.tally) sel[key] = { kind: "tally" } as RulesetSelectorDecl
				// A way to decide is a check by its own name: its base and `within` ride on it.
				else if (checkMethodKindOfFunction(f.ref)) sel[key] ??= { kind: "check", method: key, ...base, ...within } as RulesetSelectorDecl
			}
			return Object.freeze(sel)
		}) ?? undefined
	)
}

const SELECTORS = new WeakMap<object, ReadonlyMap<string, RulesetSelectorDecl>>()

/** Every selector a mechanic may name: each attribute by its slot name, then the declared ones, in order. */
export function selectorsOf(ruleset: object): ReadonlyMap<string, RulesetSelectorDecl> {
	return once(SELECTORS, ruleset, () => rulesetSelectors({ stats: statsOf(ruleset), selectors: selectorRecordOf(ruleset) } as Pick<RulesetProps, "stats" | "selectors">))
}

/** Every name a modifier may target to reach `selector`: itself, its dotted parents and the check it counts within. */
export function selectorFamilyOf(ruleset: object, selector: string): readonly string[] {
	return rulesetSelectorFamily({ stats: statsOf(ruleset), selectors: selectorRecordOf(ruleset) } as Pick<RulesetProps, "stats" | "selectors">, selector)
}

// ── Entry types and the library ─────────────────────────────────────────────

/** An entry type as the repertoire the piece rules read: tags, render depth, `gmOnly` / `earshot` from its visibility, and `entryable` unless it says never. */
export function repertoireOf(e: RulesetEntryTypeDecl): RepertoireDecl {
	return {
		id: e.id,
		label: e.name,
		...(e.description !== undefined ? { description: e.description } : {}),
		prose: e.prose,
		piece: e.piece ?? { type: "object", fields: entryTypeFields(e) },
		...(e.relational ? { relational: true } : {}),
		...(e.holders ? { appliesTo: e.holders } : {}),
		...(e.tags !== undefined ? { tags: e.tags } : {}),
		...(e.visibility === "gm" ? { gmOnly: true } : e.visibility === "holder" ? { earshot: "holder" } : {}),
		...(e.mechanics ? { mechanics: e.mechanics } : {}),
		...(e.renderDepth !== undefined ? { renderDepth: e.renderDepth } : {}),
		...(e.renames ? { renames: e.renames } : {}),
		...(e.retired ? { retired: e.retired } : {}),
		...(e.defaultBeginning !== undefined ? { defaultBeginning: e.defaultBeginning } : {}),
		...(e.defaultDecayRate !== undefined ? { defaultDecayRate: e.defaultDecayRate } : {}),
		...(e.entryable !== false ? { entryable: true } : {})
	} as RepertoireDecl
}

const REPERTOIRES = new WeakMap<object, readonly RepertoireDecl[]>()

/** Every entry type as a repertoire; none when the ruleset says no entry types. */
export function repertoiresOf(ruleset: object): readonly RepertoireDecl[] {
	return once(REPERTOIRES, ruleset, () => (sectionsOf(ruleset).entryTypes ?? []).map(repertoireOf))
}

/** The library section. */
export function libraryOf(ruleset: object): CompendiumDecl | undefined {
	return sectionsOf(ruleset).library as CompendiumDecl | undefined
}

// ── Settings and presets ────────────────────────────────────────────────────

const SETTINGS = new WeakMap<object, Readonly<Record<string, RulesetSettingDecl>>>()

/** The settings the options offer: every `enum` option with its members as choices and what each lays. Other option types are values a function reads, never choices. */
function settingsOfOptions(options: RulesetOptions | undefined): Record<string, RulesetSettingDecl> {
	const out: Record<string, RulesetSettingDecl> = {}
	for (const [name, f] of Object.entries(options?.fields ?? {})) {
		if (f?.type !== "enum") continue
		const keys = f.members?.length ? f.members.map((m) => m.key) : [...((f.of as readonly string[] | undefined) ?? [])]
		out[name] = {
			label: f.label ?? name,
			...(f.description !== undefined ? { description: f.description } : {}),
			choices: keys.map((k) => {
				const m = f.members?.find((x) => x.key === k)
				const lays = options?.lays?.[name]?.[k]
				return { id: k, label: m?.label ?? k, ...(m?.description !== undefined ? { description: m.description } : {}), ...(lays?.conventions ? { conventions: lays.conventions } : {}) }
			}),
			default: typeof f.default === "string" ? f.default : (keys[0] ?? "")
		}
	}
	return out
}

/** The ruleset's settings by name; none when its options offer no choice. */
export function settingDeclsOf(ruleset: object): Readonly<Record<string, RulesetSettingDecl>> {
	return once(SETTINGS, ruleset, () => settingsOfOptions(sectionsOf(ruleset).options))
}

/** The ruleset's presets. */
export function presetDeclsOf(ruleset: object): readonly RulesetPresetDecl[] {
	return sectionsOf(ruleset).options?.presets ?? []
}

/** The settings and presets as the SDK's setting rules take them. */
const settingsViewOf = (ruleset: object) => ({ settings: settingDeclsOf(ruleset), presets: presetDeclsOf(ruleset) })

/** A session's full setting values: each default, then the preset's, then the session's own. */
export function settingValuesOf(ruleset: object, chosen: { preset?: string; values?: Readonly<Record<string, string>> } = {}): Record<string, string> {
	return rulesetSettingValues(settingsViewOf(ruleset), chosen)
}

/** The preset whose values these are exactly, if any. */
export function presetOfValues(ruleset: object, values: Readonly<Record<string, string>>): string | undefined {
	return rulesetPresetOf(settingsViewOf(ruleset), values)
}

// ── Conventions ─────────────────────────────────────────────────────────────

const READ_BACK = new WeakMap<object, Partial<RulesetConventions> | null>()

/** What the sections read back as conventions: the deciding references to core's check-method functions as methods (the first the default), outcomes with a full ladder as degrees, time with its turns and rests, bonuses and the casting pool. */
function readBackConventionsOf(ruleset: object): Partial<RulesetConventions> | undefined {
	return (
		once(READ_BACK, ruleset, () => {
			const s = sectionsOf(ruleset)
			const out: Partial<RulesetConventions> & Record<string, unknown> = {}
			const methods: Record<string, CheckMethodDecl> = {}
			let natural: Pick<DegreeCrosswalk, "natural" | "naturalShift"> | undefined
			for (const ref of s.functions ?? []) {
				const kind = checkMethodKindOfFunction(ref?.ref)
				if (ref?.ref === CORE_FUNCTION_IDS.typedBonuses) out.bonuses = { ...(ref.options as object) } as RulesetConventions["bonuses"]
				if (ref?.ref === CORE_FUNCTION_IDS.castingPool) out.casting = { ...(ref.options as object) } as RulesetConventions["casting"]
				if (!kind) continue
				// A check's base and `within` ride on its way's reference; no check method says them.
				const { natural: nat, naturalShift, base: _b, within: _w, ...options } = (ref.options ?? {}) as Record<string, unknown>
				if (!natural && (nat !== undefined || naturalShift !== undefined))
					natural = {
						...(nat !== undefined ? { natural: nat as DegreeCrosswalk["natural"] } : {}),
						...(naturalShift !== undefined ? { naturalShift: naturalShift as DegreeCrosswalk["naturalShift"] } : {})
					}
				methods[functionRefKey(ref)] = { ...options, kind } as CheckMethodDecl
			}
			const keys = Object.keys(methods)
			if (keys.length) {
				out.methods = methods
				out.defaultMethod = keys[0]
			}
			const outcomes = s.outcomes ?? []
			if (outcomes.length && outcomes.every((o) => o?.five !== undefined))
				out.degrees = {
					bands: outcomes.map((o) => ({ id: o.id, label: o.label, five: o.five!, ...(o.from !== undefined ? { from: o.from } : {}) })),
					...(natural ?? {})
				}
			if (s.time) {
				const { turns, rests, ...time } = s.time
				out.time = time as RulesetTime
				if (turns !== undefined) out.actions = turns as RulesetConventions["actions"]
				if (rests !== undefined) out.rest = rests as RulesetConventions["rest"]
			}
			return Object.keys(out).length ? out : null
		}) ?? undefined
	)
}

const RAW_CONVENTIONS = new WeakMap<object, Partial<RulesetConventions> | null>()

/** The ruleset's conventions before any setting: a declaration in sections reads them back from its sections, then the conventions it states are laid over them key by key. */
function rawConventionsOf(ruleset: object): Partial<RulesetConventions> | undefined {
	return (
		once(RAW_CONVENTIONS, ruleset, () => {
			const back = declaresSections(ruleset) ? readBackConventionsOf(ruleset) : undefined
			const own = stated<RulesetConventions>(ruleset, "conventions")
			return back || own ? { ...back, ...own } : null
		}) ?? undefined
	)
}

const OWN_CONVENTIONS = new WeakMap<object, NormalisedConventions>()

/** The ruleset's own conventions, normalised: every check method by name (a stated `dice` with its stated difficulty bands as one), the default method, the degrees in force. */
export function ownConventionsOf(ruleset: object): NormalisedConventions {
	return once(
		OWN_CONVENTIONS,
		ruleset,
		() =>
			normaliseConventions({
				conventions: rawConventionsOf(ruleset) as RulesetConventions | undefined,
				difficultyBands: stated<readonly DifficultyBand[]>(ruleset, "difficultyBands")
			}).conventions
	)
}

/** The conventions a session plays: the ruleset's own, each chosen setting's `conventions` laid over key by key. */
export function sessionConventionsOf(ruleset: object, values: Readonly<Record<string, string>> = {}): RulesetConventions {
	return rulesetConventionsFor({ conventions: rawConventionsOf(ruleset) as RulesetConventions, ...settingsViewOf(ruleset) }, values)
}

/** A session's conventions, normalised; a stated `dice` is read with the difficulty bands the ruleset states. */
export function normalisedConventionsOf(conventions: RulesetConventions, ruleset?: object): NormalisedConventions {
	const bands = ruleset ? stated<readonly DifficultyBand[]>(ruleset, "difficultyBands") : undefined
	return normaliseConventions({ conventions, difficultyBands: bands }).conventions
}

/** The check method a check is decided by: its selector's `method`, else the default under these conventions, else none. */
export function checkMethodFor(ruleset: object, conventions: NormalisedConventions, selector?: string): { key: string | null; method: CheckMethodDecl } {
	return rulesetCheckMethod({ stats: statsOf(ruleset), selectors: selectorRecordOf(ruleset), conventions } as Parameters<typeof rulesetCheckMethod>[0], selector)
}
