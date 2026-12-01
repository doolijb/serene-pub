/**
 * **In-app genres** (PLAN-pipeline-canvas-and-genre-authoring §6.1): a genre
 * an administrator makes on this pub by copying a listed one, owned by
 * neither core nor a plugin. Its `origin` is `pub`.
 *
 * A genre has no table — it is its create spec's active version row — so a
 * copy is a set of copied documents: the create document always, and with
 * `scope: 'all'` every active published spec whose inlet lock names the
 * source genre. Each copy is re-addressed (`id`, the lock, `taxonomy.genre`,
 * every contributed action's `genre`, author presets' `owner`) so the copy's
 * bindings validate against the new genre and its slash names land under the
 * new owner's namespace instead of colliding with the source's. Then one
 * default preset, the source's default layout under origin `pub`, and the
 * registry entry.
 *
 * The registry: stats, sheets and omitWidgets live only in the SDK's
 * in-process registry (`getGenre`). An in-app genre takes its source's
 * declaration with its own id and display text, held in a map of its own —
 * never in `pluginGenres.ts`'s `held`, which `syncPluginGenres` withdraws for
 * every id that is not an installed plugin — and re-registered at boot by
 * `registerPubGenres`, which reads the source off the create version's
 * `derived_from_spec_version_id`.
 *
 * Kept out of the socket handler file so `sockets/sessionAdmin.ts` stays a
 * handler file.
 */

import { isDefaultSave } from "$lib/server/pipelines/entities/presetBindings"
import {
	SAVE_MESSAGE_SPEC_ID,
	_registerPackageGenre,
	_withdrawGenre,
	declareHostState,
	eventById,
	getGenre,
	hostStateFor,
	registrationKeyOf,
	sessionEvents,
	type EffectiveRegistration,
	type GenreDecl,
	type RegistrationDecl,
	type SettingsSchema,
	type SpecDocument,
	type Trigger
} from "@serene-pub/sdk"
import { and, asc, eq, inArray, isNotNull, isNull, like } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import * as schema from "$lib/server/db/schema"
import {
	assertInstallSlashNamesFree,
	loadDocument,
	saveDocument
} from "$lib/server/pipelines/boot/store"
import { reconcileConfigs } from "$lib/server/pipelines/config/named"
import { listSessionGenres } from "$lib/server/pipelines/entities/sessionGenres"
import { parseActionIdentity } from "$lib/shared/actions/identity"
import { ownerSlugForNewItem, writeOwnerSlug } from "$lib/server/admin/ownerSlug"
import { ownerSlugProblem } from "$lib/shared/ownerSlug"

/** The genre's own name: lowercase words joined by single hyphens. */
export const GENRE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Who brought a genre. */
export type GenreOrigin = "core" | "plugin" | "pub"

/** A refusal meant for the admin, as a sentence. */
export class PubGenreRefusal extends Error {}

const refuse = (sentence: string): never => {
	throw new PubGenreRefusal(sentence)
}

/** `acme.lab:genre/quest` → `acme.lab`. */
const ownerOf = (id: string): string => id.slice(0, Math.max(0, id.indexOf(":")))

/** `core:genre/story` → `adventure`. */
const genreNameOf = (genreId: string): string =>
	genreId.slice(genreId.indexOf("genre/") + "genre/".length)

/** `core:spec/story-respond` → `adventure-respond`. */
const specTailOf = (slug: string): string => {
	const i = slug.indexOf("spec/")
	return i >= 0 ? slug.slice(i + "spec/".length) : slug.slice(slug.indexOf(":") + 1)
}

/**
 * The slug of the copy that genre `name` under `owner` makes of the spec
 * `sourceSlug` of genre `sourceGenre`: the source's tail, minus the source
 * genre's name when it leads, under the new genre's name. The one rule both
 * the copy and the boot pass that finds a genre's copies use: a copy is
 * identified by this slug and its `derived_from` link, never by a prefix.
 */
export function copySlugOf(
	owner: string,
	name: string,
	sourceGenre: string,
	sourceSlug: string
): string {
	const sourceGenreName = genreNameOf(sourceGenre)
	const tail = specTailOf(sourceSlug)
	const what = tail.startsWith(`${sourceGenreName}-`) ? tail.slice(sourceGenreName.length + 1) : tail
	return `${owner}:spec/${name}-${what}`
}

/* ── the registry ───────────────────────────────────────────────────── */

/**
 * In-app genre id → source genre id. On `globalThis` for the reason
 * `pluginGenres.ts` gives: a Vite SSR reload re-evaluates this module while
 * the SDK's registry keeps its entries.
 */
const KEY = Symbol.for("serene-pub.pubGenres")
const pubHeld = ((globalThis as Record<symbol, unknown>)[KEY] ??= new Map<
	string,
	string | null
>()) as Map<string, string | null>

/** The in-app genres registered in this process, with their sources (tests, diagnostics). */
export function pubGenreSources(): ReadonlyMap<string, string | null> {
	return pubHeld
}

/**
 * The pub genres a projection knew from the specs' locks before the registry
 * above was filled (the projections that run ahead of `registerPubGenres`).
 */
const KNOWN_KEY = Symbol.for("serene-pub.pubGenres.known")
const pubKnown = ((globalThis as Record<symbol, unknown>)[KNOWN_KEY] ??= new Set<string>()) as Set<string>

/**
 * Is this genre made on this pub? The one place that says so for the
 * registration projection: a pub genre's registrations are its `pub` rows
 * (written when it is made) and the projection writes none for it. In
 * process, no statement: `createPubGenre` and `registerPubGenres` hold every
 * pub genre in the registry above, and `knowPubGenres` holds the ones a
 * projection read off the specs' locks before the registry was filled.
 */
export function isPubGenre(genreId: string): boolean {
	return pubHeld.has(genreId) || pubKnown.has(genreId)
}

/** A create spec's row, as far as telling a pub genre's apart needs. */
interface CreateSpecFacts {
	inputGenre: string | null
	inputEvent: string | null
	sourcePluginId: number | null
}

/**
 * Is this the create spec of a genre made on this pub: a create spec no
 * package brought, whose genre is neither core's, nor a plugin's (owner an
 * installed plugin's id), nor a transitional input type? The one rule
 * `registerPubGenres` and `knowPubGenres` share.
 */
function isPubCreateSpec(r: CreateSpecFacts, installed: ReadonlySet<string>): boolean {
	return (
		r.inputEvent === sessionEvents.sessionCreated &&
		!!r.inputGenre &&
		r.sourcePluginId == null &&
		ownerOf(r.inputGenre) !== "core" &&
		!installed.has(ownerOf(r.inputGenre)) &&
		!r.inputGenre.includes("@")
	)
}

/**
 * Hold the pub genres the given active create specs name (their locks), so
 * `isPubGenre` answers before `registerPubGenres` has run. No statement: the
 * caller passes rows and plugin ids it has read for its own use.
 */
export function knowPubGenres(
	specs: Iterable<CreateSpecFacts>,
	installedPluginIds: Iterable<string>
): void {
	const installed = new Set(installedPluginIds)
	pubKnown.clear()
	for (const r of specs) if (isPubCreateSpec(r, installed)) pubKnown.add(r.inputGenre!)
}

/**
 * Register one in-app genre: its source's declaration (`getGenre(from)`)
 * under the new id and display text, so stats, sheets and omitWidgets follow
 * the copy. A source the registry does not hold (a transitional genre) gives
 * a declaration of the stated parts alone. Replaces a previous registration.
 */
export function registerPubGenre(
	newId: string,
	from: string | null,
	props: {
		name: string
		description?: string
		family?: string
		shape?: unknown
		events?: Record<string, { required?: boolean; open?: boolean }>
	}
): GenreDecl {
	const source = from ? getGenre(from) : undefined
	const decl = {
		...(source ?? {}),
		id: newId,
		name: props.name,
		description: props.description ?? "",
		family: props.family ?? source?.family ?? "",
		...(props.shape !== undefined ? { shape: props.shape } : {}),
		events: props.events ?? source?.events ?? {}
	} as unknown as GenreDecl
	const registered = _registerPackageGenre(ownerOf(newId), decl)
	// 🚧 RF fix 8: a copy keeps what the host keeps for its source's tools —
	// the Lair's whisper and direction, the crawl's standing orders — so its
	// pipelines write what they wrote. Never attributes; the place follows
	// the copy's scenes on its own.
	if (from) {
		const kept = hostStateFor(from).filter((d) => d.genres.length)
		if (kept.length) declareHostState(kept.map((d) => ({ slot: d.slot, role: d.role, genres: [newId], ...(d.owners ? { owners: d.owners } : {}) })))
	}
	pubHeld.set(newId, from)
	return registered
}

/** Take one in-app genre back out of the registry. */
export function withdrawPubGenre(id: string): void {
	pubKnown.delete(id)
	if (!pubHeld.has(id)) return
	_withdrawGenre(id)
	pubHeld.delete(id)
}

/* ── reads ──────────────────────────────────────────────────────────── */

interface SpecVersionRow {
	specId: number
	slug: string
	name: string | null
	sourcePluginId: number | null
	activeVersionId: number | null
	versionId: number
	status: string
	inputGenre: string | null
	inputEvent: string | null
	genre: Record<string, any> | null
	derivedFromSpecVersionId: number | null
}

async function activeSpecRows(db: Db): Promise<SpecVersionRow[]> {
	const rows = await db
		.select({
			specId: schema.pipelineSpecs.id,
			slug: schema.pipelineSpecs.slug,
			name: schema.pipelineSpecs.name,
			sourcePluginId: schema.pipelineSpecs.sourcePluginId,
			activeVersionId: schema.pipelineSpecs.activeVersionId,
			versionId: schema.pipelineSpecVersions.id,
			status: schema.pipelineSpecVersions.status,
			inputGenre: schema.pipelineSpecVersions.inputGenre,
			inputEvent: schema.pipelineSpecVersions.inputEvent,
			genre: schema.pipelineSpecVersions.genre,
			derivedFromSpecVersionId: schema.pipelineSpecVersions.derivedFromSpecVersionId
		})
		.from(schema.pipelineSpecs)
		.innerJoin(
			schema.pipelineSpecVersions,
			eq(schema.pipelineSpecVersions.id, schema.pipelineSpecs.activeVersionId)
		)
		.orderBy(asc(schema.pipelineSpecs.id))
	const mounted = await registeredMounts(db)
	return (rows as SpecVersionRow[])
		.filter((r) => r.activeVersionId === r.versionId)
		.map((r) => {
			// 🚧 A pipeline mounted by registrations has no lock (D3): its genre
			// and event are the genre's defaults' that register it (D7).
			if (r.inputGenre) return r
			const m = mounted.get(r.slug)
			return m ? { ...r, inputGenre: m.genreId, inputEvent: r.inputEvent ?? m.event } : r
		})
}

/**
 * 🚧 Which genre's defaults register each pipeline, and on which event — a
 * `session-created` registration first, so a create pipeline reads as one.
 * The first genre wins for a pipeline several register (core's save, which
 * the copies leave to core).
 */
async function registeredMounts(db: Db): Promise<Map<string, { genreId: string; event: string | null }>> {
	const rows = await db
		.select({
			genreId: schema.registrations.scopeRef,
			specSlug: schema.registrations.specSlug,
			family: schema.registrations.triggerFamily,
			ref: schema.registrations.triggerRef
		})
		.from(schema.registrations)
		.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.dropped, false)))
		.orderBy(asc(schema.registrations.id))
	const out = new Map<string, { genreId: string; event: string | null }>()
	for (const r of rows) {
		if (!r.specSlug) continue
		const event = r.family === "event" ? r.ref : null
		const had = out.get(r.specSlug)
		if (!had) out.set(r.specSlug, { genreId: r.genreId, event })
		else if (had.genreId === r.genreId && event === sessionEvents.sessionCreated) had.event = event
	}
	return out
}

const isCreateRow = (r: SpecVersionRow) =>
	r.inputEvent === sessionEvents.sessionCreated && !!r.inputGenre

/** Every `plugins.plugin_id` on this pub, core's row included. */
async function pluginIds(db: Db): Promise<Set<string>> {
	const rows = await db.select({ pluginId: schema.plugins.pluginId }).from(schema.plugins)
	return new Set((rows as Array<{ pluginId: string }>).map((r) => r.pluginId))
}

/**
 * The registrations a copy of `from` takes: the source's registrations at
 * its genre scope except a plugin's turn order options (rows of origin
 * `package:<id>`), which belong to the plugin and not to the genre.
 */
async function copiedRegistrationsOf(db: Db, from: string): Promise<EffectiveRegistration[]> {
	const { genreRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const { rowsAt } = await import("$lib/server/pipelines/registrations/write")
	const regs = await genreRegistrations(db, from)
	const plugins = new Set(
		(await rowsAt(db, { kind: "genre", genreId: from }))
			.filter((r) => r.origin.startsWith("package:"))
			.map((r) => r.key)
	)
	return regs.filter((r) => !plugins.has(r.key))
}

/** A trigger on the copy: an action's identity follows its spec to the spec's copy. */
function triggerOnCopy(trigger: Trigger, slugMap: ReadonlyMap<string, string>): Trigger {
	if (trigger.family !== "action") return trigger
	const hash = trigger.action.lastIndexOf("#")
	const to = slugMap.get(trigger.action.slice(0, hash))
	return to ? { family: "action", action: `${to}${trigger.action.slice(hash)}` } : trigger
}

/**
 * One source registration as the copy's declaration: on the copy of its
 * pipeline where one was made (`slugMap`: source slug → copy slug), else on
 * the source's pipeline. Default mark, order, `when`, label and values go
 * with it.
 */
function registrationOnCopy(
	r: EffectiveRegistration,
	slugMap: ReadonlyMap<string, string>
): RegistrationDecl {
	const pipeline = slugMap.get(r.pipeline) ?? r.pipeline
	const trigger = triggerOnCopy(r.trigger, slugMap)
	const { origin: _o, changedBy: _c, ...decl } = r
	return { ...decl, key: registrationKeyOf(trigger, pipeline), trigger, pipeline } as RegistrationDecl
}

/**
 * Whose a genre is: `core` for core's namespace; `plugin` when its create
 * spec came from a package or its owner segment is an installed plugin;
 * otherwise `pub` — made on this pub.
 */
export async function genreOrigin(db: Db, genreId: string): Promise<GenreOrigin> {
	const owner = ownerOf(genreId)
	if (owner === "core") return "core"
	const create = (await activeSpecRows(db)).find(
		(r) => isCreateRow(r) && r.inputGenre === genreId
	)
	if (!create || create.sourcePluginId != null) return "plugin"
	if ((await pluginIds(db)).has(owner)) return "plugin"
	return "pub"
}

/* ── create ─────────────────────────────────────────────────────────── */

export interface CreatePubGenreParams {
	/** Absent once the pub has an owner slug; it names the genre's id until then. */
	ownerSlug?: string
	name: string
	label: string
	description?: string
	family?: string
	from: string
	scope: "all" | "create"
}

/** A display string out of a stored I18n value. */
const text = (v: unknown): string =>
	typeof v === "string"
		? v
		: v && typeof v === "object" && typeof (v as { en?: unknown }).en === "string"
			? (v as { en: string }).en
			: ""

/** Re-address one copied document under the new genre (§6.1, "per document"). */
function rewriteDocument(
	source: SpecDocument,
	newSlug: string,
	newGenreId: string,
	owner: string,
	sourceOwner: string
): SpecDocument {
	const doc = structuredClone(source) as SpecDocument & Record<string, any>
	doc.id = newSlug
	// ⏳ A lock-era document keeps a lock and names its genre in places; a
	// document mounted by registrations names none (D3) — its genre is the
	// registrations the copy writes, never a field added here.
	if (doc.input) doc.input = { ...doc.input, genre: newGenreId }
	if (doc.taxonomy && typeof doc.taxonomy === "object" && "genre" in (doc.taxonomy as object))
		doc.taxonomy = { ...(doc.taxonomy as object), genre: newGenreId }
	const contributes = doc.contributes as { actions?: unknown } | undefined
	if (contributes && Array.isArray(contributes.actions))
		contributes.actions = contributes.actions.map((a: Record<string, unknown>) => {
			const next: Record<string, unknown> = { ...a, ...(a.genre !== undefined ? { genre: newGenreId } : {}) }
			// A stated slash name lives under its spec's namespace; the
			// derived one (`<owner>.<key>`) follows the new id by itself.
			if (typeof a.slash === "string") {
				if (sourceOwner !== "core" && a.slash.startsWith(`${sourceOwner}.`))
					next.slash = `${owner}.${a.slash.slice(sourceOwner.length + 1)}`
				else delete next.slash
			}
			return next
		})
	if (Array.isArray(doc.presets))
		doc.presets = doc.presets.map((p) =>
			p.owner !== undefined ? { ...p, owner } : p
		)
	return doc
}

/**
 * `sessionGenres:create`'s work: copy `from` into `<owner>:genre/<name>`.
 * Throws a `PubGenreRefusal` sentence for anything the admin can fix; on a
 * failure after the first document landed, what this call wrote is removed.
 */
export async function createPubGenre(
	db: Db,
	params: CreatePubGenreParams
): Promise<{ genreId: string }> {
	const name = String(params.name ?? "").trim()
	const label = String(params.label ?? "").trim()
	const scope = params.scope === "create" ? "create" : "all"

	const resolved = await ownerSlugForNewItem(db, params.ownerSlug, "a genre")
	if (!resolved) return refuse(ownerSlugProblem("")!)
	const owner = resolved.ownerSlug
	if (!GENRE_NAME.test(name))
		refuse("The genre name takes lowercase letters and digits, joined by single hyphens.")
	if (!label) refuse("A genre needs a label people will see.")

	const genreId = `${owner}:genre/${name}`
	const listed = await listSessionGenres(db)
	if (listed.some((g) => g.genreId === genreId))
		refuse(`There is already a genre called '${genreId}'.`)
	const source = listed.find((g) => g.genreId === params.from)
	if (!source) refuse(`There is no genre called '${params.from}' to start from.`)

	const rows = await activeSpecRows(db)
	// 🚧 The source genre's pipelines are the ones its defaults register
	// (PLAN-layering D7) — ⏳ or, for a lock-era package genre, its locks'.
	const { genreRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const sourceRegs = await genreRegistrations(db, params.from)
	const registered = new Set(sourceRegs.map((r) => r.pipeline))
	const createSlug = sourceRegs.find(
		(r) => r.trigger.family === "event" && r.trigger.event === sessionEvents.sessionCreated
	)?.pipeline
	const ofSource = (r: SpecVersionRow) => r.inputGenre === params.from || registered.has(r.slug)
	const create =
		rows.find((r) => isCreateRow(r) && r.inputGenre === params.from && r.status === "published") ??
		rows.find((r) => r.slug === createSlug && r.status === "published")
	if (!create)
		refuse(`'${params.from}' has no published create pipeline to copy.`)
	// A plugin's add-on spec locked to the source genre (a reply variant, an
	// action pack) is the plugin's, not the genre's: only the specs that came
	// with the genre's own create spec are copied. Core's shared pipelines
	// (the default save) serve every genre and are registered, never copied.
	const copied = [
		create!,
		...(scope === "all"
			? rows.filter(
					(r) =>
						r !== create &&
						r.status === "published" &&
						ofSource(r) &&
						r.sourcePluginId === create!.sourcePluginId &&
						r.slug !== SAVE_MESSAGE_SPEC_ID
				)
			: [])
	]

	const sourceOwner = ownerOf(params.from)
	const slugMap = new Map<string, string>()
	for (const r of copied) {
		const newSlug = copySlugOf(owner, name, params.from, r.slug)
		if ([...slugMap.values()].includes(newSlug))
			refuse(`Two of '${params.from}''s pipelines would both be copied to '${newSlug}'.`)
		slugMap.set(r.slug, newSlug)
	}
	const taken = await db
		.select({ slug: schema.pipelineSpecs.slug })
		.from(schema.pipelineSpecs)
		.where(inArray(schema.pipelineSpecs.slug, [...slugMap.values()]))
	if (taken.length)
		refuse(`There is already a pipeline called '${(taken[0] as { slug: string }).slug}'.`)

	const sourceDisplay = source!.name
	const displayName = (specName: string | null, slug: string) => {
		const n = specName ?? slug
		return sourceDisplay && n.includes(sourceDisplay)
			? n.split(sourceDisplay).join(label)
			: `${label} · ${n}`
	}

	const batch = new Set(slugMap.values())
	const written: string[] = []
	const rollback = async () => {
		if (written.length)
			await db.delete(schema.pipelineSpecs).where(inArray(schema.pipelineSpecs.slug, written))
		await db.delete(schema.sessionPresets).where(eq(schema.sessionPresets.genreId, genreId))
		await db
			.delete(schema.registrations)
			.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.scopeRef, genreId)))
		await (await import("$lib/server/pipelines/registrations/groupRows")).clearGroupScope(db, {
			kind: "genre",
			genreId
		})
		await db
			.delete(schema.sessionLayoutPresets)
			.where(
				and(
					eq(schema.sessionLayoutPresets.genreId, genreId),
					eq(schema.sessionLayoutPresets.origin, "pub")
				)
			)
		withdrawPubGenre(genreId)
	}

	if (resolved.firstStore) await writeOwnerSlug(db, owner, "first")

	try {
		// The create document first: envoy checks judge the others against
		// the published create spec of their genre.
		const saved: Array<{ slug: string; specId: number; specVersionId: number }> = []
		for (const r of copied) {
			const newSlug = slugMap.get(r.slug)!
			const doc = rewriteDocument(
				await loadDocument(db, r.versionId),
				newSlug,
				genreId,
				owner,
				sourceOwner
			) as SpecDocument & Record<string, any>
			if (r === create) {
				const block = (doc.genre ?? {}) as Record<string, unknown>
				doc.genre = {
					...block,
					name: label,
					description: params.description?.trim() ?? text(block.description),
					family: params.family?.trim() || (typeof block.family === "string" ? block.family : "")
				}
			}
			const s = await saveDocument(db, doc, {
				publish: true,
				name: displayName(r.name, r.slug),
				batch
			})
			written.push(newSlug)
			await db
				.update(schema.pipelineSpecVersions)
				.set({ derivedFromSpecVersionId: r.versionId })
				.where(eq(schema.pipelineSpecVersions.id, s.specVersionId))
			saved.push({ slug: newSlug, specId: s.specId, specVersionId: s.specVersionId })
		}
		await assertInstallSlashNamesFree(db)
		for (const s of saved) await reconcileConfigs(db, s.specId, s.specVersionId, s.slug)

		await insertDefaultPreset(db, params.from, genreId, label, slugMap, new Set(
			rows.filter((r) => ofSource(r)).map((r) => r.slug)
		))
		// The new genre's registrations are its own rows, origin `pub`: every
		// registration the source has at genre scope (a plugin's turn order
		// options excepted), each on the copy of its pipeline where one was
		// made and on the source's pipeline where not. The projection writes
		// none for a pub genre (`isPubGenre`).
		{
			const { rowOfDecl } = await import("$lib/server/pipelines/registrations/rows")
			const { replaceRows } = await import("$lib/server/pipelines/registrations/write")
			const remapped = (await copiedRegistrationsOf(db, params.from)).map((r) =>
				registrationOnCopy(r, slugMap)
			)
			const scopeOf = { kind: "genre" as const, genreId }
			await replaceRows(
				db,
				scopeOf,
				remapped.map((d) => rowOfDecl(d, scopeOf, "pub")),
				["pub"]
			)
			// The source's effective routine groups are the copy's own rows too:
			// nothing reads a pub genre's groups from its declaration.
			const { genreRoutineGroupsOf, replaceGroupRows, rowOfGroupDecl } = await import(
				"$lib/server/pipelines/registrations/groupRows"
			)
			await replaceGroupRows(
				db,
				scopeOf,
				(await genreRoutineGroupsOf(db, params.from)).map((g) => rowOfGroupDecl(g, scopeOf, "pub")),
				["pub"]
			)
		}
		await copyDefaultLayout(db, params.from, genreId)

		const [createRow] = await db
			.select({ genre: schema.pipelineSpecVersions.genre })
			.from(schema.pipelineSpecVersions)
			.where(eq(schema.pipelineSpecVersions.id, saved[0].specVersionId))
			.limit(1)
		const block = ((createRow as any)?.genre ?? {}) as Record<string, any>
		registerPubGenre(genreId, params.from, {
			name: label,
			description: text(block.description),
			family: typeof block.family === "string" ? block.family : undefined,
			...(block.shape ? { shape: block.shape } : {}),
			...(block.events ? { events: block.events } : {})
		})
		// Born settled: its full set of registrations was written above, so
		// the boot pass that settles older genres never visits it.
		const { writeBootMarker } = await import("$lib/server/startup/bootMarkers")
		await writeBootMarker(db, pubGenreMarkerKey(genreId))
	} catch (e) {
		await rollback().catch((err) =>
			console.warn("[pubGenres] rollback after a failed create was incomplete:", err)
		)
		if (e instanceof PubGenreRefusal) throw e
		throw new PubGenreRefusal(
			`'${genreId}' was not created: ${e instanceof Error ? e.message : String(e)}`
		)
	}
	return { genreId }
}

/**
 * The new genre's one preset: the source's default preset (else its first
 * enabled one) with its bindings and included actions re-addressed to the
 * copies. An event whose spec was not copied is dropped; configuration ids
 * belong to the source's specs, so they are not carried.
 */
async function insertDefaultPreset(
	db: Db,
	from: string,
	genreId: string,
	label: string,
	slugMap: ReadonlyMap<string, string>,
	sourceSlugs: ReadonlySet<string>
): Promise<void> {
	const presets = (await db
		.select()
		.from(schema.sessionPresets)
		.where(eq(schema.sessionPresets.genreId, from))
		.orderBy(asc(schema.sessionPresets.id))) as Array<typeof schema.sessionPresets.$inferSelect>
	const live = presets.filter((p) => !p.withdrawnAt)
	const base = live.find((p) => p.isDefault) ?? live.find((p) => p.enabled) ?? null

	const bindings: Record<string, { spec: string }> = {}
	for (const [event, b] of Object.entries(
		(base?.bindings ?? {}) as Record<string, { spec: string }>
	)) {
		const spec = slugMap.get(b?.spec)
		if (spec) bindings[event] = { spec }
		// 🚧 Core's default save serves every genre, so it is kept as is.
		else if (b?.spec && isDefaultSave(event, b.spec)) bindings[event] = { spec: b.spec }
	}
	// 🚧 Every preset shows what saves a person's message (owner ruling 2026-10-15).
	if (!bindings[sessionEvents.messageOffered])
		bindings[sessionEvents.messageOffered] = { spec: SAVE_MESSAGE_SPEC_ID }
	if (!bindings[sessionEvents.sessionCreated]) {
		const createSlug = [...slugMap.values()][0]
		bindings[sessionEvents.sessionCreated] = { spec: createSlug }
	}

	const stated = base?.includedActions
	const includedActions = Array.isArray(stated)
		? (stated as unknown[]).map(String).flatMap((identity) => {
				const parsed = parseActionIdentity(identity)
				if (!parsed) return [identity]
				const to = slugMap.get(parsed.specSlug)
				if (to) return [`${to}#${parsed.key}`]
				// A source-genre spec that was not copied offers nothing here.
				return sourceSlugs.has(parsed.specSlug) ? [] : [identity]
			})
		: null

	await db.insert(schema.sessionPresets).values({
		name: label,
		description: base?.description ?? null,
		genreId,
		bindings,
		primarySlug: base?.primarySlug ? (slugMap.get(base.primarySlug) ?? null) : null,
		configSelections: {},
		includedActions,
		defaults: (base?.defaults ?? null) as Record<string, unknown> | null,
		enabled: true,
		isDefault: true,
		isImmutable: false
	})
}

/** The source genre's default layout, copied under the new genre as a `pub` row. */
async function copyDefaultLayout(db: Db, from: string, genreId: string): Promise<void> {
	const { genreDefaultLayoutRow, DEFAULT_LAYOUT_SLUG } = await import(
		"$lib/server/db/layoutPresets"
	)
	const row = await genreDefaultLayoutRow(from, db)
	if (!row) return
	await db.insert(schema.sessionLayoutPresets).values({
		// NO id — the sequence assigns one (seed rule).
		seedKey: `layout:${genreId}:pub/${DEFAULT_LAYOUT_SLUG}`,
		genreId,
		origin: "pub",
		pluginId: null,
		withdrawnAt: null,
		authorUserId: null,
		slug: DEFAULT_LAYOUT_SLUG,
		name: row.name,
		description: row.description,
		visibility: "shared",
		layout: row.layout
	})
}

/* ── update ─────────────────────────────────────────────────────────── */

export interface UpdatePubGenrePatch {
	name?: string
	description?: string
	family?: string
	fields?: SettingsSchema
}

/**
 * Rewrite an in-app genre's declaration — name, description, family, session
 * fields — as a new published version of its create document (a new row by
 * hash), then reconcile its configurations and re-register it. A shipped
 * genre (core's or a plugin's) is refused: its declaration is its owner's.
 */
export async function updatePubGenre(
	db: Db,
	genreId: string,
	patch: UpdatePubGenrePatch
): Promise<void> {
	const origin = await genreOrigin(db, genreId)
	if (origin !== "pub")
		refuse(
			origin === "core"
				? `'${genreId}' ships with Serene Pub — copy it to a genre of your own to change its name or fields.`
				: `'${genreId}' comes from a plugin — copy it to a genre of your own to change its name or fields.`
		)
	if (patch.name !== undefined && !patch.name.trim()) refuse("A genre needs a label people will see.")
	if (
		patch.fields !== undefined &&
		(patch.fields === null || typeof patch.fields !== "object" || Array.isArray(patch.fields))
	)
		refuse("Session fields must be a settings schema — an object of field declarations.")
	if (patch.fields) {
		const fault = sessionFieldFault(patch.fields)
		if (fault) refuse(fault)
	}

	const create = (await activeSpecRows(db)).find(
		(r) => isCreateRow(r) && r.inputGenre === genreId
	)!
	const doc = (await loadDocument(db, create.versionId)) as SpecDocument & Record<string, any>
	const block = { ...((doc.genre ?? {}) as Record<string, any>) }
	if (patch.name !== undefined) block.name = patch.name.trim()
	if (patch.description !== undefined) block.description = patch.description.trim()
	if (patch.family !== undefined) block.family = patch.family.trim()
	if (patch.fields !== undefined)
		block.shape = { ...((block.shape ?? {}) as Record<string, unknown>), fields: patch.fields }
	doc.genre = block

	let saved: Awaited<ReturnType<typeof saveDocument>>
	try {
		saved = await saveDocument(db, doc, { publish: true })
	} catch (e) {
		refuse(`The genre was not saved: ${e instanceof Error ? e.message : String(e)}`)
	}
	// The source travels with every version, so the boot re-registration can
	// read it off whichever one is active.
	if (saved!.specVersionId !== create.versionId && create.derivedFromSpecVersionId != null)
		await db
			.update(schema.pipelineSpecVersions)
			.set({ derivedFromSpecVersionId: create.derivedFromSpecVersionId })
			.where(eq(schema.pipelineSpecVersions.id, saved!.specVersionId))
	await reconcileConfigs(db, saved!.specId, saved!.specVersionId, create.slug)

	const source = await sourceGenreOf(db, create.derivedFromSpecVersionId)
	registerPubGenre(genreId, source, {
		name: text(block.name),
		description: text(block.description),
		family: typeof block.family === "string" ? block.family : undefined,
		...(block.shape ? { shape: block.shape } : {}),
		...(block.events ? { events: block.events } : {})
	})
	// 🚧 A11: the genre's registrations go back through the door — its
	// declaration (fields, envoys) is what they were judged against.
	const { refitAfterChange } = await import("$lib/server/pipelines/registrations/fit")
	await refitAfterChange(db, [genreId, create.slug])
}

/**
 * The field types a session form offers (the session-fields editor's list).
 * The SDK's publish check (`settingsSchemaFindings` through `validate()`)
 * judges display text only and its type check (`checkSchema`) is not public,
 * so the type and an enum's options are checked here, in a sentence.
 */
const SESSION_FIELD_TYPES = new Set([
	"string",
	"text",
	"number",
	"integer",
	"boolean",
	"enum",
	"string[]"
])

function sessionFieldFault(fields: SettingsSchema): string | null {
	for (const [key, raw] of Object.entries(fields as Record<string, unknown>)) {
		if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(key))
			return `'${key}' is not a field key — use letters, digits, '_' and '-', starting with a letter.`
		if (!raw || typeof raw !== "object" || Array.isArray(raw))
			return `Session field '${key}' is not a field declaration.`
		const f = raw as { type?: unknown; of?: unknown; members?: unknown }
		if (typeof f.type !== "string" || !SESSION_FIELD_TYPES.has(f.type))
			return `Session field '${key}' has type '${String(f.type)}' — a session field is one of ${[...SESSION_FIELD_TYPES].join(", ")}.`
		// Core declares a choice's options as `members[{key, label}]` (each with
		// display text); `of` is the bare list. Either is options.
		const members = Array.isArray(f.members)
			? f.members.filter((m) => m && typeof m === "object" && typeof (m as { key?: unknown }).key === "string")
			: []
		if (f.type === "enum" && !(Array.isArray(f.of) && f.of.length) && !members.length)
			return `Session field '${key}' is a choice with no options — give it at least one.`
	}
	return null
}

/** The genre a copied create version came from, off its `derived_from` row. */
async function sourceGenreOf(db: Db, derivedFrom: number | null): Promise<string | null> {
	if (derivedFrom == null) return null
	const [row] = await db
		.select({ inputGenre: schema.pipelineSpecVersions.inputGenre, slug: schema.pipelineSpecs.slug })
		.from(schema.pipelineSpecVersions)
		.innerJoin(schema.pipelineSpecs, eq(schema.pipelineSpecs.id, schema.pipelineSpecVersions.specId))
		.where(eq(schema.pipelineSpecVersions.id, derivedFrom))
		.limit(1)
	if (row?.inputGenre) return row.inputGenre
	// 🚧 A source mounted by registrations: the genre whose defaults register it (D7).
	return row?.slug ? ((await registeredMounts(db)).get(row.slug)?.genreId ?? null) : null
}

/* ── boot ───────────────────────────────────────────────────────────── */

/**
 * Re-register every in-app genre in this process: each active create version
 * whose owner is neither `core` nor an installed plugin (and that no package
 * brought). Sources first — a copy of a copy needs its source registered to
 * inherit from. Returns a sentence per genre that could not be registered.
 */
export async function registerPubGenres(db: Db): Promise<string[]> {
	const installed = await pluginIds(db)
	const creates = (await activeSpecRows(db)).filter((r) => isPubCreateSpec(r, installed))
	const byGenre = new Map(creates.map((r) => [r.inputGenre!, r]))
	const sources = new Map<string, string | null>()
	for (const r of creates)
		sources.set(r.inputGenre!, await sourceGenreOf(db, r.derivedFromSpecVersionId))

	const refused: string[] = []
	const done = new Set<string>()
	const order: string[] = []
	const visit = (id: string, path: Set<string>) => {
		if (done.has(id) || path.has(id)) return
		path.add(id)
		const from = sources.get(id) ?? null
		if (from && byGenre.has(from)) visit(from, path)
		order.push(id)
		const block = (byGenre.get(id)!.genre ?? {}) as Record<string, any>
		try {
			registerPubGenre(id, from, {
				name: text(block.name) || id,
				description: text(block.description),
				family: typeof block.family === "string" ? block.family : undefined,
				...(block.shape ? { shape: block.shape } : {}),
				...(block.events ? { events: block.events } : {})
			})
		} catch (e) {
			refused.push(`'${id}': ${e instanceof Error ? e.message : String(e)}`)
		}
		done.add(id)
	}
	for (const id of byGenre.keys()) visit(id, new Set())
	if (byGenre.size > 0) await settlePubGenreRegistrations(db, order, sources)
	return refused
}

/** The prefix of the boot marker that says one pub genre's registrations are settled. */
export const PUB_GENRE_REGISTRATIONS_MARKER = "pub-genre-registrations"

/** The boot marker of one pub genre: present once its registrations are settled. */
export function pubGenreMarkerKey(genreId: string): string {
	return `${PUB_GENRE_REGISTRATIONS_MARKER}:${genreId}`
}

/**
 * Once per genre (a boot marker per genre id), a pub genre's registrations
 * become its `pub` rows alone: what its source has at genre scope and no
 * `pub` row holds, on a pipeline the copy did not copy, is written as a
 * `pub` row, except an event a preset of the genre already binds its own
 * pipeline on (a second pipeline there would run twice); every row of origin
 * `genre` at its scope is deleted, and what pointed at one (a session's turn
 * order option, a session's change or drop of it) is moved to the key that
 * answers for it, or put back on the default. A `pub` row is never updated
 * or deleted, and nothing is written on a pipeline the copy did copy.
 * Sources first. Each genre settles in its own transaction and is marked
 * after it: a genre whose source is unknown, or that fails, is left as it is
 * and visited again at the next boot, and never stops the others; a genre
 * made by `createPubGenre` is marked when it is made and never visited.
 */
async function settlePubGenreRegistrations(
	db: Db,
	order: readonly string[],
	sources: ReadonlyMap<string, string | null>
): Promise<void> {
	const { readBootMarkers, writeBootMarker } = await import("$lib/server/startup/bootMarkers")
	const settled = await readBootMarkers(db)
	let visited = false
	for (const id of order) {
		if (settled[pubGenreMarkerKey(id)] !== undefined) continue
		const from = sources.get(id) ?? null
		if (!from) {
			console.log(`[genres] '${id}': source unknown, registrations left as they are`)
			continue
		}
		visited = true
		try {
			const r = await db.transaction(async (tx) => settleOne(tx as unknown as Db, id, from))
			if (
				r.removed ||
				r.written ||
				r.skipped ||
				r.sessionsMoved ||
				r.sessionsCleared ||
				r.inert ||
				r.adminRows ||
				r.presetRows
			)
				console.log(
					`[genres] '${id}': ${r.removed} duplicate registrations removed, ${r.written} written from '${from}', ` +
						`${r.skipped} not written because a preset binds its own, ` +
						`${r.sessionsMoved} sessions moved, ${r.sessionsCleared} sessions put back on the default, ` +
						`${r.inert} session rows left inert, ${r.adminRows} genre changes and ${r.presetRows} preset rows left as they are`
				)
			await writeBootMarker(db, pubGenreMarkerKey(id))
		} catch (e) {
			console.warn(
				`[genres] '${id}': registrations not settled, tried again at the next start: ${e instanceof Error ? e.message : String(e)}`
			)
		}
	}
	if (visited) {
		const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		invalidateRegistrations()
	}
}

/**
 * The events on which a live preset of the genre registers a pipeline of its
 * own (a registering row, not a drop or a change). Only an event is counted:
 * an action or a routine a preset registers has its own key, and a preset's
 * registration of the source's own key is the one row by key — neither runs
 * a second time beside the source's.
 */
async function presetClaimedEvents(tx: Db, genreId: string): Promise<Set<string>> {
	const rows = await tx
		.select({ event: schema.registrations.triggerRef })
		.from(schema.registrations)
		.innerJoin(schema.sessionPresets, eq(schema.sessionPresets.id, schema.registrations.presetId))
		.where(
			and(
				eq(schema.registrations.scopeKind, "preset"),
				eq(schema.sessionPresets.genreId, genreId),
				isNull(schema.sessionPresets.withdrawnAt),
				eq(schema.registrations.triggerFamily, "event"),
				eq(schema.registrations.dropped, false),
				isNotNull(schema.registrations.specSlug),
				isNotNull(schema.registrations.triggerRef)
			)
		)
	return new Set((rows as Array<{ event: string | null }>).map((r) => r.event!))
}

async function settleOne(tx: Db, id: string, from: string) {
	const { rowsAt } = await import("$lib/server/pipelines/registrations/write")
	const { rowOfDecl, triggerOfRow, genreChangeKey } = await import(
		"$lib/server/pipelines/registrations/rows"
	)
	const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const scope = { kind: "genre" as const, genreId: id }
	const out = {
		removed: 0,
		written: 0,
		skipped: 0,
		sessionsMoved: 0,
		sessionsCleared: 0,
		inert: 0,
		adminRows: 0,
		presetRows: 0
	}

	const rows = await rowsAt(tx, scope)
	const stale = rows.filter((r) => r.origin === "genre")

	// The source pipelines this genre copied, by their copies' slugs: a copy's
	// `derived_from` is on its first version, so every version is read.
	const copyOf = schema.pipelineSpecs
	const copyVersion = schema.pipelineSpecVersions
	const sourceVersion = alias(schema.pipelineSpecVersions, "source_version")
	const sourceSpec = alias(schema.pipelineSpecs, "source_spec")
	const origins = await tx
		.select({ source: sourceSpec.slug, copy: copyOf.slug })
		.from(copyOf)
		.innerJoin(copyVersion, eq(copyVersion.specId, copyOf.id))
		.innerJoin(sourceVersion, eq(sourceVersion.id, copyVersion.derivedFromSpecVersionId))
		.innerJoin(sourceSpec, eq(sourceSpec.id, sourceVersion.specId))
		.where(like(copyOf.slug, `${ownerOf(id)}:spec/${genreNameOf(id)}-%`))
	// A spec is this genre's copy of a source spec only when its slug is the
	// one the copy rule gives for that source spec (the prefix narrows the
	// read; it identifies nothing) and its `derived_from` is a version of it.
	const slugMap = new Map<string, string>()
	for (const o of origins as Array<{ source: string; copy: string }>)
		if (o.copy === copySlugOf(ownerOf(id), genreNameOf(id), from, o.source)) slugMap.set(o.source, o.copy)

	const pubKeys = new Set(rows.filter((r) => r.origin === "pub").map((r) => r.key))
	// An event a preset of this genre binds its own pipeline on: the source's
	// registration there would be a second pipeline on it.
	const claimed = await presetClaimedEvents(tx, id)
	const defaultOn = new Set(
		rows.filter((r) => r.origin === "pub" && r.isDefault && r.triggerRef).map((r) => r.triggerRef!)
	)
	const toWrite: RegistrationDecl[] = []
	for (const reg of await copiedRegistrationsOf(tx, from)) {
		if (slugMap.has(reg.pipeline)) continue
		let d = registrationOnCopy(reg, slugMap)
		if (pubKeys.has(d.key)) continue
		if (d.trigger.family === "event") {
			const event = d.trigger.event
			if (eventById(event)?.runsOne === true) {
				// An offer, not a second run: written whatever a preset binds. One
				// option holds the genre's default mark.
				if (d.default === true) {
					if (defaultOn.has(event)) {
						const { default: _unmarked, ...rest } = d
						d = rest as RegistrationDecl
					} else defaultOn.add(event)
				}
			} else if (claimed.has(event)) {
				out.skipped++
				continue
			}
		}
		toWrite.push(d)
		pubKeys.add(d.key)
	}

	// What each removed key becomes: itself where a `pub` row holds it,
	// else the key of the same registration on the copy, else nothing.
	const mapped = new Map<string, string | null>()
	for (const r of stale) {
		if (pubKeys.has(r.key)) {
			mapped.set(r.key, r.key)
			continue
		}
		const trigger = triggerOfRow(r)
		let to: string | null = null
		if (trigger && r.specSlug) {
			const key = registrationKeyOf(
				triggerOnCopy(trigger, slugMap),
				slugMap.get(r.specSlug) ?? r.specSlug
			)
			if (pubKeys.has(key)) to = key
		}
		mapped.set(r.key, to)
	}

	// A scope holds one row per key: the stale rows go before a `pub` row
	// takes one of their keys.
	if (stale.length) {
		await tx.delete(schema.registrations).where(
			inArray(
				schema.registrations.id,
				stale.map((r) => r.id)
			)
		)
		out.removed = stale.length
	}
	if (toWrite.length) {
		await tx.insert(schema.registrations).values(toWrite.map((d) => rowOfDecl(d, scope, "pub")))
		out.written = toWrite.length
	}
	if (!stale.length && !toWrite.length) return out
	invalidateRegistrations()

	const moved = new Map([...mapped].filter(([k, v]) => v !== k))
	if (moved.size) {
		const { setTurnOrderOption } = await import("$lib/server/sessions/settings")
		const sessions = (await tx
			.select({ id: schema.sessions.id, option: schema.sessions.turnOrderOption })
			.from(schema.sessions)
			.where(eq(schema.sessions.genreId, id))) as Array<{ id: number; option: string | null }>
		for (const s of sessions) {
			if (!s.option || !moved.has(s.option)) continue
			const to = moved.get(s.option) ?? null
			if (to === null) {
				await setTurnOrderOption(tx, s.id, null)
				out.sessionsCleared++
				continue
			}
			const res = await setTurnOrderOption(tx, s.id, to)
			if (res.error) {
				await setTurnOrderOption(tx, s.id, null)
				out.sessionsCleared++
			} else out.sessionsMoved++
		}

		if (sessions.length) {
			const own = (await tx
				.select()
				.from(schema.registrations)
				.where(
					and(
						eq(schema.registrations.scopeKind, "session"),
						inArray(
							schema.registrations.sessionId,
							sessions.map((s) => s.id)
						)
					)
				)) as Array<typeof schema.registrations.$inferSelect>
			const held = new Set(own.map((r) => `${r.sessionId}\u0000${r.key}`))
			for (const r of own) {
				if (!moved.has(r.key)) continue
				const to = moved.get(r.key)
				if (r.triggerFamily === null && to && !held.has(`${r.sessionId}\u0000${to}`)) {
					await tx
						.update(schema.registrations)
						.set({ key: to })
						.where(eq(schema.registrations.id, r.id))
					held.add(`${r.sessionId}\u0000${to}`)
					held.delete(`${r.sessionId}\u0000${r.key}`)
				} else out.inert++
			}
		}

		// Counted, never touched: an administrator's change at the genre and
		// a preset's rows keyed on a removed key.
		out.adminRows = rows.filter((r) => [...moved.keys()].some((k) => r.key === genreChangeKey(k))).length
		const presets = await tx
			.select({ id: schema.sessionPresets.id })
			.from(schema.sessionPresets)
			.where(eq(schema.sessionPresets.genreId, id))
		if (presets.length) {
			const held = await tx
				.select({ id: schema.registrations.id })
				.from(schema.registrations)
				.where(
					and(
						eq(schema.registrations.scopeKind, "preset"),
						inArray(
							schema.registrations.presetId,
							presets.map((p) => p.id)
						),
						inArray(schema.registrations.key, [...moved.keys()])
					)
				)
			out.presetRows = held.length
		}
	}
	return out
}
