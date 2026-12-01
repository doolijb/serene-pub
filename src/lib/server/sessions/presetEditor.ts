/**
 * 🚧 **The admin preset editor's reads** (PLAN-layering §4, P4, R2, R4,
 * A5, A10; lane 7, 2026-10-21). A preset is one set of changes on its
 * genre's defaults (R2); this module answers what the editor shows and what
 * its pickers offer — every list derived, nothing typed:
 *
 *  · `presetEditorView` — **the genre's defaults** (its registrations and
 *    settings, read-only), **the preset's changes** as stored, the
 *    registrations a session on the preset would run, the genre's settings
 *    with the preset's value, lock and ask-at-start each, and the catalogue
 *    the "Add" picker builds a trigger from: the session's events (what
 *    each carries), the genre's actions, core's cadences with their options.
 *  · `registrationCandidates` — **the pipeline picker filtered by fit**
 *    (R4): every published pipeline, each with whether it fits the trigger
 *    and, when not, why in words (the SDK's `fitOf`); those that declare
 *    they suit the trigger first.
 *  · `conditionPropsOf` — **the condition picker** (A5): the derived
 *    properties of `sessionOf(genre)`, each with its type and members — no
 *    free-text paths anywhere.
 *  · `normalizePresetSettings` — a preset's settings as the editor sends
 *    them, checked against the genre's fields (a value, a lock, ask at
 *    start).
 *
 * Administrators only: the sockets that call these refuse anyone else.
 */
import { eq, inArray } from "drizzle-orm"
import {
	allCadences,
	coreCadences,
	conditionPropsOf as sdkConditionPropsOf,
	effectiveRegistrations,
	eventById,
	fitOf,
	getGenre,
	i18nText,
	sessionEvents,
	sessionOf,
	settingValueOf,
	suitsOf,
	type EffectiveRegistration,
	type FieldDecl,
	type RegistrationDecl,
	type RoutineGroupDecl,
	type SpecDocument,
	type Trigger
} from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import { nameInWords } from "$lib/shared/pipelines/nameInWords"
import { autoAdvanceInNewShape, autoAdvanceOf } from "$lib/server/sessions/turnControlsMapping"

type View = Sockets.SessionAdmin.PresetEditor.Response
type RegView = Sockets.SessionAdmin.PresetEditor.Registration
type GroupView = Sockets.SessionAdmin.PresetEditor.RoutineGroup
type SettingView = Sockets.SessionAdmin.PresetEditor.Setting
type Candidate = Sockets.SessionAdmin.RegistrationCandidates.Candidate

const text = (v: unknown, fallback = ""): string => i18nText(v as never) ?? (typeof v === "string" ? v : fallback)

/**
 * A stored layer's Auto-advance, presented in the new shape (the switch, and
 * the extent where the genre declares one), keeping `lock` and `askAtStart`:
 * the editor never shows an old string on the boolean control. A layer not in
 * the old shape is returned as it is.
 */
function autoAdvancePresented(
	layer: Readonly<Record<string, unknown>>,
	opts: { runsDeclared: boolean; pinnedRuns?: unknown }
): Record<string, unknown> {
	const mapped = autoAdvanceInNewShape(layer, opts)
	if (mapped) return mapped
	const read = settingValueOf(layer.autoAdvance as never)
	if (read.value !== "off" && read.value !== "next" && read.value !== "round") return { ...layer }
	// The old extent cannot be said where the genre pins another: the switch alone is.
	const on = autoAdvanceOf(read.value, undefined).on
	return {
		...layer,
		autoAdvance: read.lock || read.askAtStart
			? { value: on, ...(read.lock ? { lock: true } : {}), ...(read.askAtStart ? { askAtStart: true } : {}) }
			: on
	}
}

/** Whether a stored layer holds Auto-advance in the old shape (`off` · `next` · `round`). */
const autoAdvanceIsOld = (layer: Readonly<Record<string, unknown>>): boolean => {
	const v = settingValueOf(layer.autoAdvance as never).value
	return v === "off" || v === "next" || v === "round"
}

/** One registration as the editor lists it — the trigger as stored, the pipeline by name. */
function regView(r: EffectiveRegistration | RegistrationDecl, names: Map<string, string>, origin?: string): RegView {
	const e = r as EffectiveRegistration
	return {
		key: r.key,
		trigger: r.trigger as unknown as Record<string, unknown>,
		pipeline: r.pipeline,
		pipelineName: names.get(r.pipeline) ?? r.pipeline,
		...(r.mode ? { mode: r.mode } : {}),
		...(r.allowStacking !== undefined ? { allowStacking: r.allowStacking } : {}),
		...(r.caps ? { caps: { ...r.caps } } : {}),
		...(r.when ? { when: r.when as unknown as Record<string, unknown> } : {}),
		...(r.values ? { values: r.values as unknown as Record<string, unknown> } : {}),
		...(r.order !== undefined ? { order: r.order } : {}),
		...(r.label ? { label: text(r.label) } : {}),
		...(r.group ? { group: r.group } : {}),
		origin: (origin ?? e.origin ?? "genre") as RegView["origin"]
	}
}

/** One routine group as the editor lists it — the cadence as stored, the label in words. */
function groupView(
	g: RoutineGroupDecl & { readonly origin?: string; readonly changedBy?: readonly string[] },
	origin?: string
): GroupView {
	return {
		key: g.key,
		...(g.label ? { label: text(g.label) } : {}),
		cadence: g.cadence as unknown as Record<string, unknown>,
		...(g.allowStacking !== undefined ? { allowStacking: g.allowStacking } : {}),
		...(g.caps ? { caps: { ...g.caps } } : {}),
		...(g.run ? { run: g.run } : {}),
		origin: origin ?? g.origin ?? "genre",
		...(g.changedBy?.length ? { changedBy: [...g.changedBy] } : {})
	}
}

/** Each pipeline's name, by slug. */
async function pipelineNames(db: Db, slugs: Iterable<string>): Promise<Map<string, string>> {
	const want = [...new Set(slugs)].filter(Boolean)
	const out = new Map<string, string>()
	if (!want.length) return out
	for (const r of await db
		.select({ slug: schema.pipelineSpecs.slug, name: schema.pipelineSpecs.name })
		.from(schema.pipelineSpecs)
		.where(inArray(schema.pipelineSpecs.slug, want)))
		out.set(r.slug, nameInWords(r.name, r.slug))
	return out
}

/** A FieldDecl's control, as the editor draws a setting. */
function controlOf(decl: FieldDecl): Pick<SettingView, "control" | "members" | "min" | "max"> {
	const d = decl as FieldDecl & {
		of?: readonly string[]
		members?: ReadonlyArray<{ key: string; label?: unknown }>
		list?: boolean
	}
	const members = d.members?.length
		? d.members.map((m) => ({ key: m.key, label: text(m.label, m.key) }))
		: d.of?.map((k) => ({ key: k, label: k }))
	const bounds = { ...(typeof d.min === "number" ? { min: d.min } : {}), ...(typeof d.max === "number" ? { max: d.max } : {}) }
	if (d.list || d.type === "string[]") return { control: "list", ...(members ? { members } : {}) }
	switch (d.type) {
		case "boolean":
		case "string":
		case "text":
			return { control: d.type }
		case "integer":
		case "number":
			return { control: d.type, ...bounds }
		case "enum":
			return { control: "enum", ...(members ? { members } : {}) }
		default:
			return { control: "json" }
	}
}

type Catalogue = Sockets.SessionAdmin.PresetEditor.Catalogue

/**
 * A cadence option's control. A JSON option (an event's `where`, a value's
 * `when`, a Schedule's `at`, the jump ceiling) is no field a person types:
 * `json`, which the editor leaves alone. (An event to listen to is a choice
 * among the session's events — `cadenceCatalogue` makes it one.)
 */
export function cadenceOptionControl(decl: FieldDecl): Pick<SettingView, "control" | "members" | "min" | "max"> {
	const d = decl as FieldDecl & { format?: string }
	if (d.format === "json" || d.type === "object") return { control: "json" }
	return controlOf(decl)
}

/** The cadences an administrator may register a routine on, with their options. */
function cadenceCatalogue(events: Catalogue["events"]): Catalogue["cadences"] {
	return allCadences().map((c) => ({
		id: c.id,
		name: text(c.i18n?.name, c.id),
		...(text(c.i18n?.description) ? { description: text(c.i18n?.description) } : {}),
		...(c.clock ? { clock: c.clock } : {}),
		options: Object.fromEntries(
			Object.entries(c.options ?? {}).map(([k, decl]) => [
				k,
				{
					label: text((decl as { label?: unknown }).label, k),
					...(k === "event" && c.id === coreCadences.onEvent.id
						? { control: "enum" as const, members: events.map((e) => ({ key: e.id, label: e.name })) }
						: cadenceOptionControl(decl as FieldDecl)),
					...((decl as { default?: unknown }).default !== undefined ? { default: (decl as { default?: unknown }).default } : {})
				}
			])
		)
	}))
}

/** The events a registration may listen to: core's session events, and any the layers already name. */
function eventCatalogue(also: readonly string[]): Catalogue["events"] {
	const ids = [...new Set([...Object.values(sessionEvents), ...also])]
	return ids
		.map((id) => {
			const e = eventById(id)
			return {
				id,
				name: text(e?.name, id.replace(/^[^:]+:event\//, "").replace(/@\d+$/, "").replace(/-/g, " ")),
				carries: [...((e?.carries as readonly string[] | undefined) ?? ["session"])]
			}
		})
		.sort((a, b) => a.name.localeCompare(b.name))
}

/** **The preset editor's view** of one preset — see the module note. Null when there is no such preset. */
export async function presetEditorView(db: Db, presetId: number): Promise<View | null> {
	const [preset] = await db.select().from(schema.sessionPresets).where(eq(schema.sessionPresets.id, presetId)).limit(1)
	if (!preset) return null
	const genreId = preset.genreId
	const { ensureCoreGenres } = await import("$lib/server/pipelines/registrations/genreDefaults")
	await ensureCoreGenres()
	const { genreRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const { presetChangesOfPreset } = await import("$lib/server/pipelines/registrations/presetRows")
	const defaults = (await genreRegistrations(db, genreId)) as EffectiveRegistration[]
	const changes = await presetChangesOfPreset(db, presetId)
	const effective = effectiveRegistrations(defaults as RegistrationDecl[], changes)
	// The routine groups a session on this preset would run: the genre's, this preset's, an administrator's changes at it.
	const { groupRowsAt, genreRoutineGroupsOf } = await import("$lib/server/pipelines/registrations/groupRows")
	const { mergeGroupLayers } = await import("$lib/server/pipelines/registrations/resolve")
	const defaultGroups = await genreRoutineGroupsOf(db, genreId)
	const groups = mergeGroupLayers({
		genre: await groupRowsAt(db, { kind: "genre", genreId }),
		preset: await groupRowsAt(db, { kind: "preset", presetId }),
		session: []
	})
	const names = await pipelineNames(db, [
		...defaults.map((r) => r.pipeline),
		...(changes.register ?? []).map((r) => r.pipeline)
	])

	// The genre's settings: declaration < the genre's defaults < this preset.
	const { getSessionGenre } = await import("$lib/server/pipelines/entities/sessionGenres")
	const { genreLayerValues, rulesFieldsOf, layerValue } = await import("$lib/server/sessions/exposure")
	const genre = await getSessionGenre(db, genreId).catch(() => null)
	const declared = ((genre?.shape as { fields?: Record<string, FieldDecl> } | undefined)?.fields ?? {}) as Record<string, FieldDecl>
	const fields: Record<string, FieldDecl> = { ...declared, ...rulesFieldsOf(genreId) }
	const storedGenreLayer = await genreLayerValues(genreId, genre?.settings)
	const storedPresetLayer = (preset.settings && typeof preset.settings === "object" && !Array.isArray(preset.settings)
		? preset.settings
		: {}) as Record<string, unknown>
	// Auto-advance is presented through the same mapping as the session's form.
	const autoAdvanceOpts = {
		runsDeclared: "autoAdvanceRuns" in declared,
		pinnedRuns: layerValue(storedGenreLayer.autoAdvanceRuns)
	}
	const genreLayer = autoAdvancePresented(storedGenreLayer, autoAdvanceOpts)
	const presetLayer = autoAdvancePresented(storedPresetLayer, autoAdvanceOpts)
	const settings: SettingView[] = Object.entries(fields).map(([key, decl]) => {
		const g = key in genreLayer ? settingValueOf(genreLayer[key] as never) : null
		const p = key in presetLayer ? settingValueOf(presetLayer[key] as never) : null
		const d = decl as FieldDecl & { label?: unknown; description?: unknown; default?: unknown; advanced?: boolean; showIf?: { field: string; equals: unknown } }
		return {
			key,
			label: text(d.label, key),
			...(text(d.description) ? { description: text(d.description) } : {}),
			...controlOf(decl),
			declared: d.default,
			...(g ? { genre: { value: g.value, ...(g.lock ? { lock: true as const } : {}), ...(g.askAtStart ? { askAtStart: true as const } : {}) } } : {}),
			...(p ? { preset: { value: p.value, ...(p.lock ? { lock: true as const } : {}), ...(p.askAtStart ? { askAtStart: true as const } : {}) } } : {}),
			reach: (decl.reach ?? "owner") as "owner" | "admin",
			...(decl.fixedAtStart ? { fixedAtStart: true as const } : {}),
			...(key === "ruleset" || key === "rigour" ? { rules: true as const } : {}),
			...(d.advanced ? { advanced: true as const } : {}),
			...(d.showIf ? { showIf: d.showIf } : {})
		}
	})

	const { listGenreActions } = await import("$lib/server/pipelines/entities/sessionGenres")
	const actions = await listGenreActions(db, genreId).catch(() => [])
	const named = [...defaults, ...(changes.register ?? [])]
		.map((r) => (r.trigger.family === "event" ? r.trigger.event : null))
		.filter((e): e is string => !!e)
	const events = eventCatalogue(named)
	// 🚧 R56: what each registration's pipeline needs that nothing here
	// serves, and the preset's recommendations — an administrator sees both.
	const { unservedPipelines, presetRecommendations, disabledWhenUnserved } = await import(
		"$lib/server/pipelines/registrations/unserved"
	)
	const unserved = await unservedPipelines(db, [...defaults, ...effective].map((r) => r.pipeline))
	const marked = (view: RegView, r: { trigger: EffectiveRegistration["trigger"]; pipeline: string }): RegView => {
		const missing = unserved.get(r.pipeline)
		return missing && disabledWhenUnserved(r) ? { ...view, unavailable: missing.sentence } : view
	}
	const recommendations = (await presetRecommendations(db, [presetId])).get(presetId)
	return {
		presetId,
		genreId,
		genreName: genre?.name ?? genreId,
		defaults: defaults.map((r) => marked(regView(r, names, "genre"), r)),
		changes: changes as unknown as Sockets.SessionAdmin.PresetRegistrations,
		effective: effective.map((r) => marked(regView(r, names), r)),
		groups: groups.map((g) => groupView(g)),
		defaultGroups: defaultGroups.map((g) => groupView(g, "genre")),
		...(recommendations ? { recommendations } : {}),
		settings,
		catalogue: {
			events,
			actions: actions.map((a) => ({
				identity: `${a.specSlug}#${a.key}`,
				name: a.name,
				specSlug: a.specSlug,
				...(a.description ? { description: a.description } : {})
			})),
			cadences: cadenceCatalogue(events)
		}
	}
}

/**
 * **The pipeline picker, filtered by fit** (R4, A11): every published
 * pipeline, each with whether it fits `trigger` and why not in words —
 * those that state they suit the trigger first, then those that fit, then
 * the rest. The registration door judges the save again in full.
 */
export async function registrationCandidates(db: Db, trigger: Trigger): Promise<Candidate[]> {
	const rows = await db
		.select({
			slug: schema.pipelineSpecs.slug,
			name: schema.pipelineSpecs.name,
			activeVersionId: schema.pipelineSpecs.activeVersionId,
			status: schema.pipelineSpecVersions.status
		})
		.from(schema.pipelineSpecs)
		.innerJoin(schema.pipelineSpecVersions, eq(schema.pipelineSpecVersions.id, schema.pipelineSpecs.activeVersionId))
	const published = rows.filter((r) => r.status === "published")
	const { publishedDocuments } = await import("$lib/server/pipelines/registrations/door")
	const docs = await publishedDocuments(db, published.map((r) => r.slug))
	const triggerId =
		trigger.family === "event" ? trigger.event : trigger.family === "action" ? trigger.action : trigger.family === "routine" ? trigger.cadence.id : ""
	const out: Candidate[] = []
	for (const r of published) {
		const doc = docs.get(r.slug) as SpecDocument | null | undefined
		if (!doc) continue
		let fit: { ok: boolean; sentence?: string }
		try {
			const f = fitOf(doc, trigger)
			fit = f.ok ? { ok: true } : { ok: false, sentence: f.sentence }
		} catch (err) {
			fit = { ok: false, sentence: `${r.name} could not be read: ${(err as Error).message}` }
		}
		const suits = trigger.family === "event" && suitsOf(doc as never).includes(triggerId)
		out.push({
			slug: r.slug,
			name: r.name,
			fits: fit.ok,
			...(fit.ok ? {} : { reason: fit.sentence ?? "It does not fit." }),
			...(suits ? { suits: true as const } : {})
		})
	}
	const rank = (c: Candidate) => (c.suits && c.fits ? 0 : c.fits ? 1 : 2)
	return out.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
}

/**
 * **The condition picker** (A5): every property `sessionOf(genre)` derives
 * — the genre's slots and sheets, its fields, the common vocabulary, the
 * host's facts — as a name, its stored path, its type and an enum's
 * members. Empty for a genre this pub cannot read.
 */
export async function conditionPropsFor(genreId: string): Promise<Sockets.Sessions.ConditionProps.Prop[]> {
	const { ensureCoreGenres } = await import("$lib/server/pipelines/registrations/genreDefaults")
	await ensureCoreGenres()
	const genre = getGenre(genreId)
	if (!genre) return []
	const { rulesets } = await import("@serene-pub/core-catalog")
	const view = sessionOf(genre, { vocabularies: [rulesets.common] } as never)
	return sdkConditionPropsOf(view).map(({ name, prop }) => ({
		name,
		path: prop.path,
		type: prop.type,
		...(prop.members?.length ? { members: [...prop.members] } : {})
	}))
}

/**
 * A preset's settings as the editor sends them — `{ key: value }` or
 * `{ key: { value, lock?, askAtStart? } }` — checked against the genre's
 * fields (and the rules it plays). Refused in a sentence naming the key.
 *
 * A save replaces the whole map, so a preset whose stored Auto-advance is in
 * the old shape keeps its stored `autoAdvance` and `autoAdvanceRuns` entries
 * exactly (absence too) while the submitted pair is what the editor presented
 * for them; an administrator who changed either writes what was submitted.
 * `stored` is the preset's settings as stored.
 */
export async function normalizePresetSettings(
	db: Db,
	genreId: string,
	raw: unknown,
	stored?: unknown
): Promise<{ ok: true; settings: Record<string, unknown> | null } | { ok: false; error: string }> {
	if (raw === null) return { ok: true, settings: null }
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "A preset's settings are a set of named values." }
	const { getSessionGenre } = await import("$lib/server/pipelines/entities/sessionGenres")
	const { rulesFieldsOf } = await import("$lib/server/sessions/exposure")
	const genre = await getSessionGenre(db, genreId).catch(() => null)
	const declared = ((genre?.shape as { fields?: Record<string, FieldDecl> } | undefined)?.fields ?? {}) as Record<string, FieldDecl>
	const fields = { ...declared, ...rulesFieldsOf(genreId) }
	const out: Record<string, unknown> = {}
	for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
		if (!(key in fields)) return { ok: false, error: `'${key}' is not one of this genre's settings.` }
		const read = settingValueOf(v as never)
		try {
			if (JSON.stringify(read.value ?? null).length > 20000) throw new Error()
		} catch {
			return { ok: false, error: `${key}'s value cannot be stored.` }
		}
		if (read.askAtStart && (fields[key]!.reach ?? "owner") !== "owner")
			return { ok: false, error: `'${key}' never reaches a session's owner, so the start form cannot ask it.` }
		out[key] =
			read.lock || read.askAtStart
				? { value: read.value, ...(read.lock ? { lock: true } : {}), ...(read.askAtStart ? { askAtStart: true } : {}) }
				: read.value
	}
	const was = stored && typeof stored === "object" && !Array.isArray(stored) ? (stored as Record<string, unknown>) : null
	if (was && autoAdvanceIsOld(was)) {
		const { genreLayerValues, layerValue } = await import("$lib/server/sessions/exposure")
		const presented = autoAdvancePresented(was, {
			runsDeclared: "autoAdvanceRuns" in declared,
			pinnedRuns: layerValue((await genreLayerValues(genreId, genre?.settings))["autoAdvanceRuns"])
		})
		// The pair as a person sees it: value, lock and ask-at-start, absence kept distinct.
		const pair = (map: Record<string, unknown>) =>
			JSON.stringify(
				(["autoAdvance", "autoAdvanceRuns"] as const).map((k) => (k in map ? settingValueOf(map[k] as never) : null))
			)
		if (pair(out) === pair(presented)) {
			for (const k of ["autoAdvance", "autoAdvanceRuns"] as const) {
				if (k in was) out[k] = was[k]
				else delete out[k]
			}
		}
	}
	return { ok: true, settings: Object.keys(out).length ? out : null }
}

/**
 * **Where a pipeline runs** (R2, R38): the genres whose defaults register it
 * (registering rows at genre scope — an administrator's `admin:` value edits
 * are not registrations), and every preset that adds it, or drops or changes
 * one of those registrations — each with its trigger as stored.
 */
export async function registeredInOf(db: Db, slug: string): Promise<Sockets.Pipelines.RegisteredIn.Place[]> {
	const { triggerOfRow, GENRE_CHANGE_PREFIX } = await import("$lib/server/pipelines/registrations/rows")
	const rows = await db
		.select()
		.from(schema.registrations)
		.where(inArray(schema.registrations.scopeKind, ["genre", "preset"]))
	const genreRows = rows.filter(
		(r) => r.scopeKind === "genre" && r.specSlug === slug && !!r.triggerFamily && !r.key.startsWith(GENRE_CHANGE_PREFIX)
	)
	const genreKeys = new Set(genreRows.map((r) => r.key))
	const presetRows = rows.filter((r) => r.scopeKind === "preset" && (r.specSlug === slug || genreKeys.has(r.key)))
	const presetIds = [...new Set(presetRows.map((r) => r.presetId).filter((v): v is number => v != null))]
	const presets = presetIds.length
		? await db
				.select({ id: schema.sessionPresets.id, name: schema.sessionPresets.name, genreId: schema.sessionPresets.genreId })
				.from(schema.sessionPresets)
				.where(inArray(schema.sessionPresets.id, presetIds))
		: []
	const { getSessionGenre } = await import("$lib/server/pipelines/entities/sessionGenres")
	const genreNames = new Map<string, string>()
	const nameOf = async (genreId: string) => {
		if (!genreNames.has(genreId))
			genreNames.set(genreId, (await getSessionGenre(db, genreId).catch(() => null))?.name ?? genreId)
		return genreNames.get(genreId)!
	}
	const out: Sockets.Pipelines.RegisteredIn.Place[] = []
	for (const r of genreRows)
		out.push({
			scope: "genre",
			genreId: r.scopeRef,
			genreName: await nameOf(r.scopeRef),
			key: r.key,
			trigger: (triggerOfRow(r) ?? {}) as unknown as Record<string, unknown>
		})
	for (const r of presetRows) {
		const p = presets.find((x) => x.id === r.presetId)
		if (!p) continue
		out.push({
			scope: "preset",
			genreId: p.genreId,
			genreName: await nameOf(p.genreId),
			presetId: p.id,
			presetName: p.name,
			key: r.key,
			trigger: (triggerOfRow(r) ?? {}) as unknown as Record<string, unknown>,
			...(r.dropped ? { dropped: true as const } : {})
		})
	}
	return out
}

// ── 🚧 a preset's variable layouts (PLAN variable-layouts 2026-11-10, W6) ──

/** A refusal in words, for a person. */
export class PresetVariableLayoutRefusal extends Error {}

/** A preset written in code — shipped, or a package's — is read-only; copy it to change. */
const isDeclaredPreset = (p: { seedKey: string | null; ownerPluginId: number | null; isImmutable: boolean }): boolean =>
	!!p.seedKey || p.ownerPluginId != null || p.isImmutable

/**
 * **A preset's variable layouts, as the form shows them**: one row per
 * variable it states a layout for, each with the layout it names (when that
 * still resolves), and what the pub would use instead — so the difference is
 * plain. `dangling` lists the entries that name no layout now (a removed
 * package's): the run skips each and the pub's layout renders.
 */
export async function presetVariableLayoutsView(
	db: Db,
	presetId: number
): Promise<Sockets.Pipelines.PresetVariableLayouts.Response | null> {
	const [preset] = await db.select().from(schema.sessionPresets).where(eq(schema.sessionPresets.id, presetId)).limit(1)
	if (!preset) return null
	const { presetVariableLayoutsOf, layoutByReference, pubLayoutOf } = await import(
		"$lib/server/pipelines/entities/variableTemplates"
	)
	const { defaultVariableTemplateFor } = await import("$lib/server/pipelines/boot/seedVariableTemplates")
	const { getVariable } = await import("@serene-pub/sdk")
	const stored = await presetVariableLayoutsOf(db, presetId)
	const nameOf = async (id: number | null) => {
		if (id == null) return null
		const [row] = await db
			.select({ name: schema.pipelineVariableTemplates.name })
			.from(schema.pipelineVariableTemplates)
			.where(eq(schema.pipelineVariableTemplates.id, id))
			.limit(1)
		return row ? { templateId: id, name: row.name } : null
	}
	const rows: Sockets.Pipelines.PresetVariableLayouts.Row[] = []
	const dangling: Array<{ variableId: string; reference: string }> = []
	for (const [variableId, reference] of Object.entries(stored)) {
		const templateId = await layoutByReference(db, variableId, reference)
		const layout = await nameOf(templateId)
		if (!layout) dangling.push({ variableId, reference })
		const pubId = await pubLayoutOf(db, variableId)
		const pub = pubId != null ? await nameOf(pubId) : await nameOf(await defaultVariableTemplateFor(db, variableId))
		rows.push({
			variableId,
			variableLabel: text(getVariable(variableId)?.i18n?.name, variableId),
			reference,
			templateId: layout?.templateId ?? null,
			layoutName: layout?.name ?? null,
			pubLayout: pub ? { ...pub, chosen: pubId != null } : null
		})
	}
	// The variables this preset's pipelines render: its effective registrations (its rows over its genre's).
	const { ensureCoreGenres } = await import("$lib/server/pipelines/registrations/genreDefaults")
	await ensureCoreGenres()
	const { genreRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const { presetChangesOfPreset } = await import("$lib/server/pipelines/registrations/presetRows")
	const { variablesRenderedByPipelines } = await import("$lib/server/pipelines/config/variableLayoutsView")
	const effective = effectiveRegistrations(
		(await genreRegistrations(db, preset.genreId)) as RegistrationDecl[],
		await presetChangesOfPreset(db, presetId)
	)
	const candidates = await variablesRenderedByPipelines(db, effective.map((r) => r.pipeline))
	return { presetId, editable: !isDeclaredPreset(preset as never), rows, dangling, candidates }
}

/**
 * **Set or clear one of a preset's variable layouts.** `reference: null`
 * clears. Refused, in words, on a preset written in code, for a variable this
 * pub does not know, and for a reference no layout of that variable goes by
 * (a layout with none must be given one first).
 */
export async function setPresetVariableLayout(
	db: Db,
	input: { presetId: number; variableId: string; reference: string | null }
): Promise<void> {
	const [preset] = await db
		.select()
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.id, input.presetId))
		.limit(1)
	if (!preset) throw new PresetVariableLayoutRefusal("There is no such preset.")
	if (isDeclaredPreset(preset as never))
		throw new PresetVariableLayoutRefusal(
			`'${preset.name}' ships ready-made, so its variable layouts stay as they are. Copy it, and change the copy.`
		)
	const { presetVariableLayoutsOf, layoutByReference, parseLayoutReference } = await import(
		"$lib/server/pipelines/entities/variableTemplates"
	)
	const stored = await presetVariableLayoutsOf(db, input.presetId)
	const next = { ...stored }
	if (input.reference === null) {
		if (!(input.variableId in stored))
			throw new PresetVariableLayoutRefusal("This preset has no variable layout of its own for that variable.")
		delete next[input.variableId]
	} else {
		const { getVariable } = await import("@serene-pub/sdk")
		if (!getVariable(input.variableId))
			throw new PresetVariableLayoutRefusal(`'${input.variableId}' is not a variable this pub knows.`)
		if (!parseLayoutReference(input.reference))
			throw new PresetVariableLayoutRefusal(
				`'${input.reference}' is not a variable layout reference. It reads <owner>/<name>@<number>, for example 'core/json@1'.`
			)
		if ((await layoutByReference(db, input.variableId, input.reference)) == null)
			throw new PresetVariableLayoutRefusal(
				`No variable layout of ${input.variableId} goes by '${input.reference}'. A layout with no reference has to be given one first.`
			)
		next[input.variableId] = input.reference
	}
	await db
		.update(schema.sessionPresets)
		.set({ variableLayouts: next })
		.where(eq(schema.sessionPresets.id, input.presetId))
}
