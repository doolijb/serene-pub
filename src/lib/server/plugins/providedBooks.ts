/**
 * 🚧 (M2c) **Provided books**: the lorebooks a plugin ships
 * (`provides.lorebooks`), imported by core's own importer.
 *
 * Nothing here runs in the sandbox, and nothing is a new kind of book. A
 * provided book is an ordinary lorebook owned by the admin who enabled the
 * plugin, read from a file the package carries under its `assets.dir`, written
 * by the same function `lorebooks:import` runs (`importLorebookDocument`).
 * What makes it *provided* is a mark in two JSON columns that exist already
 * (`providedMarks.ts`); no table or column was added.
 *
 * ## When
 * `syncProvidedBooks` runs whenever the live manager is synced for a plugin
 * (`sockets/plugins.ts syncManager`: enable, approve, allow) and at boot for
 * every enabled plugin. It only acts for an ENABLED plugin whose
 * `applet:lorebooks:write` is in force (declared, reviewed, not denied), and
 * only for a package that declares the book. Idempotent.
 *
 * ## Key and verbs
 * The key is (plugin, slug, version, the file's sha256); the slug is the file's
 * basename without `.lorebook.json` / `.json`.
 *  · no book carries the mark → import it, as the admin who enabled the plugin;
 *  · same version and same file → nothing; same version and a changed file →
 *    the same diff a newer version takes (a reinstall that changes the shipped
 *    book without a version bump still brings it in, and says so);
 *  · a newer version → the book takes the source's update, whatever the book's
 *    write mode: a lorebook a plugin provides always takes its source's updates.
 *    Every row the file ships is rewritten from the file, and a row a person
 *    deleted is re-created (an entry at the end of its type); no recorded hash
 *    decides whether a person's edit is kept. A row that is exactly what the
 *    same file item wrote is not touched. The book is exactly what the file
 *    ships: the entries and cast members the file does not ship, and ones a
 *    person added, are removed (`removeWhatTheFileDropped`), after each session
 *    that names one, outside the book or on its line, has it copied into its
 *    own notes. An entry play wrote on the main line stays; so does a row that
 *    a captured scene, a presence or tie on a line, a child entry of play, or a
 *    row on a line dated by a removed entry hangs on, and any row a session
 *    still names; each kept row is a line in the report's problems and in the
 *    server log;
 *    - the rule carries the book's **cast members** (a binding and its card),
 *      by the file's stable key for each. The card's mark carries that key: a
 *      member that comes back takes up its old card again (the one its record
 *      names, else the live card of this plugin and slug with its key that no
 *      member holds) and the file overwrites it. A card of this plugin's that
 *      no lorebook binds is swept: kept without its mark when a seat uses it,
 *      else soft-deleted. A card of a person's own (not this plugin's mark) is
 *      never rewritten;
 *    - its **stat values** (template layer, undated, on the book, on the cast
 *      members and on the places the file ships) are the file's: an unchanged
 *      one is skipped, a changed one rewritten, a missing one added, and a
 *      value the file does not carry (or one a person added there) is deleted.
 *      Session-layer and sourced values are never touched. A book imported
 *      before cast and stats were carried has no baselines: what matches the
 *      file is recorded, what differs is rewritten, what is missing is added;
 *    - the book's **rules** (its two ruleset columns) follow the file when the
 *      file names them; a file naming none changes none;
 *    - the book's **name, description, story time and timeline switch** follow
 *      the file as the importer reads them: a file with no story time is
 *      free-form with no clock, a calendar a dated row does not fit leaves the
 *      book free-form (said in the report), the switch is off only when the
 *      file says `false` (and then carries to the notes that overlay the book,
 *      and the timeline pass's mark goes). A session's own clock is never
 *      written.
 *  A copy a person makes of a provided book carries no mark and is never touched.
 *
 * ## Disabled, never deleted (M2e)
 * A provided book can't be deleted (`lorebooks:delete` refuses it); an
 * administrator disables it. The mark is `extra_json.provided.disabled` on the
 * book itself (`isDisabledProvidedBook` / `shownLorebook` decide "hidden").
 * Upgrades still land while disabled. A slug disabled before it had a row
 * waits in `plugins.provided.disabled[slug]` and lands disabled at its fresh
 * import (the same function drops the entry).
 */
import { createHash } from "node:crypto"
import { readFile, realpath, stat } from "node:fs/promises"
import { join, resolve, sep } from "node:path"
import { profileOf } from "$lib/shared/characters/profile"
import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import {
	ensureCardVersion,
	insertCastMember,
	memberProfileOf,
	reparentFromBookPresent,
	resolveFollows,
	writeCastVersion,
	type CastVersionChanges
} from "$lib/server/characters/versions"
import { memberColumnsOfVersion } from "$lib/server/lorebooks/retold"
import { actingPersonFor } from "$lib/server/auth/actingPerson"
import { disabledProvidedBooks, providedOutcomes, withoutProvidedMark } from "./providedMarks"
import { datesThatDoNotLand, readStoryCalendar, type StoryClock } from "$lib/shared/lorebooks/storyDate"
import { clockColumns, clockProblem, datedRowsOf } from "$lib/server/state/storyTime"
import { withoutTimelinePassMark } from "$lib/server/lorebooks/timeline"
import { ensurePackageEntryTypes } from "./packageEntryTypes"
import { isDeclaredEntryType } from "$lib/server/entries/declarations"
import { isDerivedEntryTypeId } from "$lib/shared/entries/types"
import { getAppDataDir } from "$lib/server/utils/appDataDir"
import { hashCanonicalJson } from "$lib/server/utils/contentHash"
import { entryInsert } from "$lib/server/utils/lorebookEntries"
import {
	entryTypeIdOf,
	importedKeyColumns,
	importedStatRows,
	mapImportedEntry,
	normalizeNativeWorldInfoEntry,
	type ImportedStatRow
} from "$lib/server/utils/lorebookImportMapper"
import { getAttributeSlot, resolveSlotConfig } from "@serene-pub/sdk"
import { ownNameValue } from "$lib/shared/lorebooks/memberIdentity"
import { purgeLorebook } from "$lib/server/lorebooks/tableRegistry"
import { makeMemberCardless } from "$lib/server/cast/cardless"
import { fillSeatsBeforeCardDelete, type SeatChange } from "$lib/server/sessions/seats"
import type { SessionIo } from "$lib/server/pipelines/runtime/liveRow"
import { pluginPackageDirOf } from "./packageDir"
import { safeAssetsDir } from "./packageHost"
import {
	appletGrant,
	declaredPermissions,
	effectivePermissions
} from "./permissions"
import {
	compareVersions,
	markedBook,
	markedCharacter,
	providedSlugOf,
	type ProvidedBookMark,
	type ProvidedCastMark,
	type ProvidedEntryMark,
	type ProvidedStatMark
} from "./providedMarks"

/** The most a provided file is read at (the importer's own ceiling). */
const MAX_BYTES = 32 * 1024 * 1024

type PluginRow = typeof schema.plugins.$inferSelect

// ── declaration ─────────────────────────────────────────────────────────

/** The package-relative paths a manifest declares under `provides.lorebooks` that sit under its assets folder. */
export function providedPathsOf(manifest: unknown): string[] {
	const dir = safeAssetsDir(manifest)
	const raw = (manifest as { provides?: { lorebooks?: unknown } } | null)?.provides?.lorebooks
	if (!dir || !Array.isArray(raw)) return []
	return [
		...new Set(
			raw.filter(
				(p): p is string =>
					typeof p === "string" &&
					p.startsWith(`${dir.replace(/\/+$/, "")}/`) &&
					!p.includes("\\") &&
					!p.split("/").some((x) => !x || x === "." || x === "..")
			)
		)
	]
}

/** Whether `applet:lorebooks:write` is in force for this row (declared, reviewed, not denied). */
export function lorebookWriteInForce(row: Pick<PluginRow, "manifest" | "adminDenied">): boolean {
	const eff = effectivePermissions(
		declaredPermissions(row.manifest as any),
		row.adminDenied as string[] | null
	)
	return appletGrant(eff).lorebooks === "write"
}

/** A provided file's text from the installed package folder, jailed under the assets folder. */
async function readProvidedFile(
	row: PluginRow,
	rel: string
): Promise<string | null> {
	const dir = safeAssetsDir(row.manifest)
	if (!dir) return null
	try {
		const root = join(getAppDataDir(), pluginPackageDirOf(row.pluginId, row.version))
		const folder = join(root, dir)
		const full = resolve(root, rel)
		if (!full.startsWith(folder + sep)) return null
		const realFolder = await realpath(folder)
		const real = await realpath(full)
		if (!real.startsWith(realFolder + sep)) return null
		const info = await stat(real)
		if (!info.isFile() || info.size > MAX_BYTES) return null
		return await readFile(real, "utf8")
	} catch {
		return null
	}
}

// ── entries: identity and hashes ────────────────────────────────────────

/** The row columns a person's edit can change and an upgrade can rewrite. */
export const CONTENT_COLUMNS = [
	"title",
	"fields",
	"keys",
	"secondaryKeys",
	"selectiveLogic",
	"matchMode",
	"useRegex",
	"caseSensitive",
	"recursionDepth",
	"content",
	"constant",
	"enabled",
	"archived"
] as const

type EntryRow = typeof schema.lorebookEntries.$inferSelect

/** The hash of what a row holds of its content: changes when a person edits it. */
export function rowHashOf(row: Record<string, unknown>): string {
	const picked: Record<string, unknown> = {}
	for (const c of CONTENT_COLUMNS) picked[c] = row[c] ?? null
	return hashCanonicalJson(picked)
}

interface FileEntry {
	key: string
	typeId: string
	entry: any
	/** The ordinal among the file's entries of this type, as the importer's `position`. */
	ordinal: number
	up: string
}

/**
 * The file's entries with a stable key each: its `id` when the author's export
 * states one, else its title, else its first key, else its place — suffixed
 * when two share one. The ordinal is what the importer counted as `position`.
 */
function fileEntriesOf(entries: unknown[]): FileEntry[] {
	const counts = new Map<string, number>()
	const taken = new Map<string, number>()
	const out: FileEntry[] = []
	entries.forEach((entry: any, i) => {
		if (!entry || typeof entry !== "object") return
		const typeId = entryTypeIdOf(entry)
		const ordinal = counts.get(typeId) ?? 0
		counts.set(typeId, ordinal + 1)
		const meta = entry.extensions?.serenepub ?? {}
		const title = [entry.name, entry.comment].find(
			(v): v is string => typeof v === "string" && v.trim().length > 0
		)
		const first = Array.isArray(entry.keys) ? entry.keys[0] : Array.isArray(entry.key) ? entry.key[0] : undefined
		const identity =
			typeof meta.uuid === "string"
				? `u:${meta.uuid}`
				: Number.isInteger(entry.id)
					? `i:${entry.id}`
					: title
						? `t:${title.trim()}`
						: typeof first === "string"
							? `k:${first}`
							: `n:${i}`
		const base = `${typeId}|${identity}`
		const seen = taken.get(base) ?? 0
		taken.set(base, seen + 1)
		out.push({
			key: seen ? `${base}#${seen}` : base,
			typeId,
			entry,
			ordinal,
			up: hashCanonicalJson(entry)
		})
	})
	return out
}

/** The values a file entry becomes as a row (the importer's mapping), without the book-level columns. */
function valuesOf(fe: FileEntry, lorebookId: number, position: number) {
	const normalized = normalizeNativeWorldInfoEntry(fe.entry)
	const mapped = mapImportedEntry(normalized, fe.typeId as any, position)
	return {
		...entryInsert({
			...(mapped as any),
			typeId: fe.typeId,
			lorebookId,
			lorebookBindingId: null
		}),
		...importedKeyColumns(normalized),
		...(mapped.provenance ? { provenance: mapped.provenance } : {})
	}
}

// ── cast members and stat values: identity and hashes ───────────────────

type BindingRow = typeof schema.lorebookBindings.$inferSelect
type StatRow = typeof schema.attributeValues.$inferSelect

/** One cast member of the file: a binding of `extensions.serenepub.bindings` and the card it names. */
interface FileCastMember {
	/** Stable key: `u:<card uuid>`, else `n:<card name>`, else `t:<binding text>`; `#1`, `#2` … when two share one. */
	key: string
	/** The key without its `#n` suffix. */
	base: string
	/** The card's own uuid and name (null for a binding with no card). */
	uuid: string | null
	name: string | null
	/** The file's binding `localId`s that land on this one row: its own, then any later binding of the same card (the importer folds those into it). */
	localIds: number[]
	bindingText: string
	/** The embedded card's `data` (its `character_book` too), or null. */
	cardData: any | null
	spriteSet: string | null
	ownName: string | null
	ownNickname: string | null
	/** The file's sha256 of this member: the card without its book, and the binding's three columns. */
	up: string
}

/**
 * The sha256 of a cast member as it is held: the card without its book (as
 * `matchEmbeddedCharacter` compares it) and the binding's three columns.
 * One function for the file's side and the row's, so equal means equal.
 */
function castHashOf(
	card: unknown,
	spriteSet: string | null,
	ownName: string | null,
	ownNickname: string | null
): string {
	return hashCanonicalJson({ card, spriteSet, ownName, ownNickname })
}

/**
 * The file's cast members, each with a stable key and its sha256. The three
 * binding columns are read exactly as the importer reads them
 * (`restoreBoundEntities`). A persona-bound binding is out of scope: it is
 * not a member here, only counted (`personas`), and `ownOrder` keeps its place
 * (null) so the importer's own order can be walked.
 */
async function fileCastOf(serenepub: unknown): Promise<{
	members: FileCastMember[]
	ownOrder: Array<FileCastMember | null>
	personas: number
}> {
	const sp = (serenepub ?? {}) as Record<string, any>
	const { extractCharacterUuid } = await import("$lib/server/sockets/characters")
	const { LOREBOOK_IMPORT_LIMITS } = await import("$lib/server/sockets/lorebooks")
	const max = LOREBOOK_IMPORT_LIMITS.maxNameChars
	const cards = new Map<unknown, any>()
	for (const e of Array.isArray(sp.characters) ? sp.characters : [])
		if (e?.card?.data) cards.set(e.localId, e.card.data)
	const ownText = (v: unknown) => {
		const t = ownNameValue(v)
		return t != null && t.length <= max ? t : null
	}
	const members: FileCastMember[] = []
	const ownOrder: Array<FileCastMember | null> = []
	const byCard = new Map<unknown, FileCastMember>()
	const personaSeen = new Set<unknown>()
	const taken = new Map<string, number>()
	let personas = 0
	for (const b of Array.isArray(sp.bindings) ? sp.bindings : []) {
		if (!b || typeof b !== "object") continue
		const cardData = b.characterLocalId != null ? (cards.get(b.characterLocalId) ?? null) : null
		if (!cardData && b.personaLocalId != null) {
			if (!personaSeen.has(b.personaLocalId)) {
				personaSeen.add(b.personaLocalId)
				personas++
				ownOrder.push(null)
			}
			continue
		}
		const folded = cardData ? byCard.get(b.characterLocalId) : undefined
		if (folded) {
			if (typeof b.localId === "number") folded.localIds.push(b.localId)
			continue
		}
		const spriteSet =
			typeof b.spriteSet === "string" && b.spriteSet.trim() && b.spriteSet.length <= max
				? b.spriteSet
				: null
		const ownName = cardData ? ownText(b.ownName) || null : null
		const ownNickname = cardData ? ownText(b.ownNickname) : null
		const uuid = cardData ? (extractCharacterUuid(cardData) ?? null) : null
		const name = cardData ? String(cardData.name || "Unnamed Character").trim() : null
		const bindingText = typeof b.bindingText === "string" ? b.bindingText : ""
		const base = uuid ? `u:${uuid}` : name !== null ? `n:${name}` : `t:${bindingText.trim()}`
		const seen = taken.get(base) ?? 0
		taken.set(base, seen + 1)
		const { character_book: _book, ...cardWithoutBook } = cardData ?? {}
		const member: FileCastMember = {
			key: seen ? `${base}#${seen}` : base,
			base,
			uuid,
			name,
			localIds: typeof b.localId === "number" ? [b.localId] : [],
			bindingText,
			cardData,
			spriteSet,
			ownName,
			ownNickname,
			up: castHashOf(cardData ? cardWithoutBook : null, spriteSet, ownName, ownNickname)
		}
		members.push(member)
		ownOrder.push(member)
		if (cardData) byCard.set(b.characterLocalId, member)
	}
	return { members, ownOrder, personas }
}

/** A binding of the book and the card it carries (null for none). */
interface LiveMember {
	binding: BindingRow
	character: { id: number; uuid: string; name: string; extensions: unknown } | null
}

/** The book's bindings with their cards, in the order they landed (by id). */
async function liveCastOf(db: Db, lorebookId: number): Promise<LiveMember[]> {
	const rows = await db
		.select({
			binding: schema.lorebookBindings,
			characterId: schema.characters.id,
			uuid: schema.characters.uuid,
			name: schema.characters.name,
			extensions: schema.characters.extensions
		})
		.from(schema.lorebookBindings)
		.leftJoin(schema.characters, eq(schema.characters.id, schema.lorebookBindings.characterId))
		.where(eq(schema.lorebookBindings.lorebookId, lorebookId))
		.orderBy(asc(schema.lorebookBindings.id))
	return rows.map((r) => ({
		binding: r.binding,
		character:
			r.characterId == null
				? null
				: { id: r.characterId, uuid: r.uuid!, name: r.name!, extensions: r.extensions }
	}))
}

/**
 * What a cast member holds now of the three things the file's hash names beside
 * the card, read from the member's **base** version (the binding's columns are
 * frozen), mapped back to the file's meaning: the sprite set as held, the own
 * name when the base does not follow the card's name (else null), the own
 * nickname likewise (`""` is an own empty nickname). A member with no base yet
 * (a lift straggler) is read from its binding columns.
 */
async function ownOfMember(
	db: Db,
	binding: BindingRow
): Promise<{
	carded: boolean
	spriteSet: string | null
	ownName: string | null
	ownNickname: string | null
}> {
	const V = schema.characterVersions
	const [base] = await db
		.select()
		.from(V)
		.where(
			and(
				eq(V.castMemberId, binding.id),
				isNull(V.cardId),
				isNull(V.branchId),
				isNull(V.year),
				isNull(V.personalPosition),
				isNull(V.sourceSessionId)
			)
		)
		.orderBy(asc(V.id))
		.limit(1)
	if (!base)
		return {
			carded: binding.characterId != null,
			spriteSet: binding.spriteSet,
			ownName: binding.ownName,
			ownNickname: binding.ownNickname
		}
	const carded = base.parentVersionId != null
	const held = memberColumnsOfVersion(base, { carded })
	return {
		carded,
		spriteSet: held.spriteSet,
		ownName: held.ownName,
		ownNickname: held.ownNickname
	}
}

/** The sha256 of what a binding and its card hold now (the same function as the file's side). */
async function castHashNow(db: Db, binding: BindingRow): Promise<string> {
	const { buildExistingCharacterComparisonData } = await import("$lib/server/sockets/characters")
	const cmp =
		binding.characterId != null
			? await buildExistingCharacterComparisonData(binding.characterId, db)
			: null
	// The file's `character_version` is a card file's own text. A card version's label is its
	// name (and is "1.0" when the file said nothing), so it is not read here: the hash keeps
	// the value the card was written with, the one every recorded hash was made from.
	let card: unknown = null
	if (cmp && binding.characterId != null) {
		const [written] = await db
			.select({ characterVersion: schema.characters.characterVersion })
			.from(schema.characters)
			.where(eq(schema.characters.id, binding.characterId))
		card = { ...cmp.comparisonData, character_version: written?.characterVersion || "" }
	}
	const own = await ownOfMember(db, binding)
	return castHashOf(card, own.spriteSet, own.ownName, own.ownNickname)
}

/**
 * The book's existing binding for a file member, found by its key (a book
 * imported before cast was carried has no record of which): a card with the
 * file's uuid, or a card of this plugin's for this book with the file's name;
 * a member with no card by its binding text. Never one already taken.
 */
function findLiveMember(
	member: FileCastMember,
	live: readonly LiveMember[],
	taken: ReadonlySet<number>,
	pluginId: string,
	slug: string
): LiveMember | null {
	for (const m of live) {
		if (taken.has(m.binding.id)) continue
		const c = m.character
		if (!member.cardData) {
			if (!c && m.binding.binding === member.bindingText.trim()) return m
			continue
		}
		if (!c) continue
		if (member.uuid && c.uuid === member.uuid) return m
		const ours = markedCharacter(c.extensions, c.uuid)
		if (ours?.plugin === pluginId && ours.slug === slug && c.name.trim() === member.name) return m
	}
	return null
}

/** The entry types one reference on its own may name in a slot (the importer's `singleRefEntryTypesOf`, copied). */
function singleRefEntryTypesOf(slotId: string): readonly string[] | null | undefined {
	const decl = getAttributeSlot(slotId)
	if (!decl) return undefined
	return decl.type !== "list" ? (resolveSlotConfig(decl).entryTypes ?? null) : null
}

/** One stat value of the file, as a row of this book, with its key and sha256. */
interface FileStat {
	/** `<owner kind>|<owner key>|<slot id>`: owner key `book`, the cast member's key, or the place's entry key. */
	key: string
	row: ImportedStatRow
	up: string
}

/** The sha256 of a stat value as it is held: its value and note. */
const statHashOf = (row: { value?: unknown; note?: string | null }): string =>
	hashCanonicalJson({ value: row.value, note: row.note ?? null })

/**
 * The file's undated stat values as rows of this book, the importer's own
 * mapping (`importedStatRows`) over the owners that exist now. A dated value
 * (a history entry or a scene named) is left out: empty maps would land it
 * undated. Stat configs are not read.
 */
function fileStatsOf(
	serenepub: unknown,
	maps: {
		lorebookId: number
		bindingLocalIdToRealId: Map<number, number>
		entryLocalIdToRealId: Map<number, number>
		entryTypeIdByRealId: Map<number, string>
		castKeyByBindingId: ReadonlyMap<number, string>
		entryKeyById: ReadonlyMap<number, string>
	}
): FileStat[] {
	const sp = serenepub as Record<string, any> | null | undefined
	const stats = sp?.stats
	if (!stats || typeof stats !== "object" || !Array.isArray(stats.values)) return []
	const undated = {
		...sp,
		stats: {
			values: stats.values.filter(
				(v: any) =>
					!v ||
					typeof v !== "object" ||
					(typeof v.historyEntryLocalId !== "number" && typeof v.sceneLocalId !== "number")
			)
		}
	}
	const { values } = importedStatRows(undated, {
		lorebookId: maps.lorebookId,
		bindingLocalIdToRealId: maps.bindingLocalIdToRealId,
		entryLocalIdToRealId: maps.entryLocalIdToRealId,
		historyEntryLocalIdToRealId: new Map(),
		sceneLocalIdToRealId: new Map(),
		entryTypeIdByRealId: maps.entryTypeIdByRealId,
		singleRefEntryTypes: singleRefEntryTypesOf
	})
	const out = new Map<string, FileStat>()
	for (const row of values) {
		const owner =
			row.ownerKind === "lorebook"
				? "book"
				: row.ownerKind === "cast_member"
					? maps.castKeyByBindingId.get(row.ownerId)
					: maps.entryKeyById.get(row.ownerId)
		if (owner === undefined) continue
		const key = `${row.ownerKind}|${owner}|${row.slotId}`
		if (!out.has(key)) out.set(key, { key, row, up: statHashOf(row) })
	}
	return [...out.values()]
}

/** The template-layer (main, undated) rows now held for the owners the given stat values name, by owner and slot. */
async function liveStatsOf(
	db: Db,
	stats: readonly FileStat[]
): Promise<Map<string, StatRow>> {
	const byKind = new Map<string, Set<number>>()
	for (const s of stats) {
		const ids = byKind.get(s.row.ownerKind) ?? new Set<number>()
		ids.add(s.row.ownerId)
		byKind.set(s.row.ownerKind, ids)
	}
	const out = new Map<string, StatRow>()
	if (!byKind.size) return out
	const rows = await db
		.select()
		.from(schema.attributeValues)
		.where(
			and(
				isNull(schema.attributeValues.sessionId),
				isNull(schema.attributeValues.branchId),
				isNull(schema.attributeValues.historyEntryId),
				isNull(schema.attributeValues.sceneId),
				isNull(schema.attributeValues.validFromMessageId),
				or(
					...[...byKind].map(([kind, ids]) =>
						and(
							eq(schema.attributeValues.ownerKind, kind),
							inArray(schema.attributeValues.ownerId, [...ids])
						)
					)
				)
			)
		)
		.orderBy(asc(schema.attributeValues.id))
	for (const r of rows) {
		const key = `${r.ownerKind}|${r.ownerId}|${r.slotId}`
		if (!out.has(key)) out.set(key, r)
	}
	return out
}

/** What the file's entries point at, in this book now: the importer's `entryLocalId` space, the types, and each row's key. */
async function entryRefsOf(
	db: Db,
	lorebookId: number,
	fileEntries: readonly FileEntry[],
	marks: Record<string, ProvidedEntryMark>
) {
	const rows = await db
		.select({ id: schema.lorebookEntries.id, typeId: schema.lorebookEntries.typeId })
		.from(schema.lorebookEntries)
		.where(eq(schema.lorebookEntries.lorebookId, lorebookId))
	const entryTypeIdByRealId = new Map(rows.map((r) => [r.id, r.typeId as string]))
	const entryLocalIdToRealId = new Map<number, number>()
	const entryKeyById = new Map<number, string>()
	for (const fe of fileEntries) {
		const id = marks[fe.key]?.id
		if (id === undefined || !entryTypeIdByRealId.has(id)) continue
		entryKeyById.set(id, fe.key)
		const local = fe.entry?.extensions?.serenepub?.entryLocalId
		if (typeof local === "number") entryLocalIdToRealId.set(local, id)
	}
	return { entryTypeIdByRealId, entryLocalIdToRealId, entryKeyById }
}

/**
 * A fresh import's baselines for cast and stats: what the file's members and
 * values became, so the next upgrade knows what a person changed. A member is
 * paired with the binding the importer made for it by walking the importer's
 * own order (bindings land in the file's order, a card bound twice folds into
 * its first); if the counts disagree it is found by key instead.
 */
async function landedBaselines(
	db: Db,
	row: PluginRow,
	slug: string,
	book: typeof schema.lorebooks.$inferSelect,
	serenepub: unknown,
	fileEntries: readonly FileEntry[],
	entries: Record<string, ProvidedEntryMark>
): Promise<{ cast: Record<string, ProvidedCastMark>; stats: Record<string, ProvidedStatMark> }> {
	const cast: Record<string, ProvidedCastMark> = {}
	const stats: Record<string, ProvidedStatMark> = {}
	const file = await fileCastOf(serenepub)
	const live = await liveCastOf(db, book.id)
	const rowOf = new Map<string, LiveMember>()
	if (live.length === file.ownOrder.length)
		file.ownOrder.forEach((m, i) => m && rowOf.set(m.key, live[i]))
	else {
		const taken = new Set<number>()
		for (const m of file.members) {
			const found = findLiveMember(m, live, taken, row.pluginId, slug)
			if (found) {
				taken.add(found.binding.id)
				rowOf.set(m.key, found)
			}
		}
	}
	const bindingLocalIdToRealId = new Map<number, number>()
	const castKeyByBindingId = new Map<number, string>()
	for (const m of file.members) {
		const at = rowOf.get(m.key)
		if (!at) continue
		cast[m.key] = {
			binding: at.binding.id,
			character: at.binding.characterId,
			hash: await castHashNow(db, at.binding),
			up: m.up
		}
		castKeyByBindingId.set(at.binding.id, m.key)
		for (const l of m.localIds) bindingLocalIdToRealId.set(l, at.binding.id)
	}
	const refs = await entryRefsOf(db, book.id, fileEntries, entries)
	const fileStats = fileStatsOf(serenepub, {
		lorebookId: book.id,
		bindingLocalIdToRealId,
		entryLocalIdToRealId: refs.entryLocalIdToRealId,
		entryTypeIdByRealId: refs.entryTypeIdByRealId,
		castKeyByBindingId,
		entryKeyById: refs.entryKeyById
	})
	const liveStats = await liveStatsOf(db, fileStats)
	for (const s of fileStats) {
		const at = liveStats.get(`${s.row.ownerKind}|${s.row.ownerId}|${s.row.slotId}`)
		if (at) stats[s.key] = { id: at.id, hash: statHashOf(at), up: s.up }
	}
	return { cast, stats }
}

// ── serialisation ───────────────────────────────────────────────────────

const running = new Map<string, Promise<unknown>>()

/** One sync at a time per plugin: enable and boot can overlap, and an import is not re-entrant. */
export function serial<T>(pluginId: string, work: () => Promise<T>): Promise<T> {
	const prior = running.get(pluginId) ?? Promise.resolve()
	const next = prior.catch(() => {}).then(work)
	running.set(pluginId, next)
	const clear = () => {
		if (running.get(pluginId) === next) running.delete(pluginId)
	}
	next.then(clear, clear)
	return next
}

// ── the sync ────────────────────────────────────────────────────────────

export interface ProvidedSyncReport {
	imported: string[]
	upgraded: string[]
	/** Slugs re-imported because the shipped file changed at the same version. */
	reimported: string[]
	/** Cast members an upgrade left alone because the card is a person's own, not this plugin's. */
	keptEdited: number
	/** The entries and cast members an update removed because the file does not ship them, and what it kept or left. */
	removed: { entries: number; members: number; kept: number; playWritten: number }
	/** The removed rows a session named, copied into those sessions' notes first: distinct rows, and sessions. */
	copied: { rows: number; sessions: number }
	/** What an import or upgrade said in words (rules the pub lacks, a version it does not keep); each is also logged. */
	warnings: string[]
	problems: string[]
}

const emptyReport = (): ProvidedSyncReport => ({
	imported: [],
	upgraded: [],
	reimported: [],
	keptEdited: 0,
	removed: { entries: 0, members: 0, kept: 0, playWritten: 0 },
	copied: { rows: 0, sessions: 0 },
	warnings: [],
	problems: []
})

/** The book currently carrying this plugin's mark for `slug`, whoever owns it now. */
async function findProvidedBook(db: Db, pluginId: string, slug: string) {
	const rows = await db
		.select()
		.from(schema.lorebooks)
		.where(
			and(
				sql`${schema.lorebooks.extraJson}->'provided'->>'plugin' = ${pluginId}`,
				sql`${schema.lorebooks.extraJson}->'provided'->>'slug' = ${slug}`
			)
		)
	for (const book of rows) {
		const mark = markedBook(book.extraJson, book.uuid)
		if (mark) return { book, mark }
	}
	return null
}

/**
 * Import or upgrade every book this plugin provides. Best-effort: a problem
 * is in the report (and logged), never thrown. Acts only for an enabled plugin
 * whose lorebook write grant is in force, as the admin who enabled it.
 */
export function syncProvidedBooks(db: Db, pluginId: string): Promise<ProvidedSyncReport> {
	return serial(pluginId, async () => {
		const report = emptyReport()
		try {
			const [row] = await db
				.select()
				.from(schema.plugins)
				.where(eq(schema.plugins.pluginId, pluginId))
			if (!row || !row.enabled || row.pluginId === "core") return report
			const paths = providedPathsOf(row.manifest)
			if (!paths.length || !lorebookWriteInForce(row)) return report
			const person = await actingPersonFor(db, { via: "install", pluginId })
			if (!person) {
				report.problems.push("no administrator to import as")
				return report
			}
			// 🚧 (M2c fix) The package's own entry types first — registered in this
			// process and with their registry rows — so a book naming one imports
			// it typed instead of failing its insert or reading it as world lore.
			try {
				report.problems.push(...(await ensurePackageEntryTypes(db, pluginId)))
			} catch (e) {
				report.problems.push(`its entry types: ${e instanceof Error ? e.message : String(e)}`)
			}
			for (const path of paths) {
				const slug = providedSlugOf(path)
				try {
					const done = await syncOne(db, row, person.userId, path, report)
					await recordOutcome(db, pluginId, slug, {
						failed: null,
						...(done.refused ? { refused: done.refused } : {}),
						...(done.removed !== undefined ? { removed: done.removed } : {})
					})
					await announceSeatMoves(db, done.seatMoves)
				} catch (e) {
					// The cause too: a driver's "Failed query" names the statement, not the constraint.
					const cause = (e as { cause?: unknown })?.cause
					const causeText =
						cause instanceof Error ? cause.message : cause ? String(cause) : ""
					const reason =
						(e instanceof Error ? e.message : String(e)) +
						(causeText ? ` (cause: ${causeText.slice(0, 400)})` : "")
					const msg = `${path}: ${reason}`
					report.problems.push(msg)
					console.warn(`[plugins] '${pluginId}' provided book ${msg}`)
					await recordOutcome(db, pluginId, slug, { failed: reason }).catch(() => {})
				}
			}
		} catch (e) {
			report.problems.push(String(e))
			console.warn(`[plugins] '${pluginId}' provided books failed:`, e)
		}
		return report
	})
}

/**
 * Import or upgrade one book; answers the entries it refused (absent when it did nothing), what the update removed
 * (`removed`: the record to store, null when a changed file removed nothing, absent when nothing changed), and the
 * seat moves to announce once committed.
 */
async function syncOne(
	db: Db,
	row: PluginRow,
	adminId: number,
	path: string,
	report: ProvidedSyncReport
): Promise<{ refused?: string[]; removed?: ProvidedRemoval | null; seatMoves: SeatMoves[] }> {
	const slug = providedSlugOf(path)
	const found = await findProvidedBook(db, row.pluginId, slug)
	if (found && compareVersions(row.version, found.mark.version) < 0) return { seatMoves: [] }
	const sameVersion = !!found && found.mark.version === row.version
	const raw = await readProvidedFile(row, path)
	if (raw === null) {
		if (sameVersion) return { seatMoves: [] }
		throw new Error("the package has no such file")
	}
	const sha256 = createHash("sha256").update(raw).digest("hex")
	// Same version: only a changed file (its sha256 differs from the mark's) goes on.
	if (found && sameVersion && found.mark.sha256 === sha256) return { seatMoves: [] }
	// 🚧 (M2c fix) An entry of a ruleset type nothing here declares is refused
	// out loud — never imported as world lore in its place.
	const { text, refused } = withoutUndeclaredTypes(raw)
	if (!found) {
		const waiting = disabledProvidedBooks((row as { provided?: unknown }).provided).has(slug)
		sayWarnings(report, row.pluginId, slug, await importFresh(db, row, adminId, slug, text, sha256, waiting))
		if (waiting) await clearDisabledLedger(db, row.pluginId, slug)
		report.imported.push(slug)
		return { refused, removed: null, seatMoves: [] }
	}
	const applied = report.upgraded.length
	const upgraded = await upgrade(db, row, found.book, found.mark, text, sha256, report)
	if (sameVersion && report.upgraded.length > applied) {
		report.reimported.push(slug)
		console.info(
			`[plugins] '${row.pluginId}' provided book ${found.book.name}: its content changed (same version) — re-imported.`
		)
	}
	return { refused, removed: upgraded.removed, seatMoves: upgraded.seatMoves }
}

/** The seats an update moved onto copies in one session's notes, with the person to announce them to. */
interface SeatMoves {
	sessionId: number
	userId: number
	changes: SeatChange[]
}

/** Announce an update's seat moves once its transaction has committed; with no socket server up (boot), nothing is sent. */
async function announceSeatMoves(db: Db, moves: readonly SeatMoves[]): Promise<void> {
	const io = (globalThis as { __SERENE_PUB_SOCKET_STATE__?: { io?: unknown } }).__SERENE_PUB_SOCKET_STATE__?.io
	if (!io || !moves.length) return
	const { announceSeatChanges } = await import("$lib/server/sessions/seats")
	for (const m of moves)
		await announceSeatChanges(db, io as SessionIo, { sessionId: m.sessionId, userId: m.userId }, m.changes)
}

/** What an update removed from one book, as stored per slug on the plugin row (`plugins.provided.removed`). */
export interface ProvidedRemoval {
	at: string
	entries: number
	members: number
	copiedRows: number
	copiedSessions: number
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * The sentences the plugin page shows for an update's removals: the rows the file does not ship, then, when
 * sessions named some, how many were copied into whose notes. The one wording the page and the tests share.
 */
export function removedSentence(r: Pick<ProvidedRemoval, "entries" | "members" | "copiedRows" | "copiedSessions">): string {
	const parts = [
		r.entries > 0 ? plural(r.entries, "entry", "entries") : "",
		r.members > 0 ? plural(r.members, "cast member", "cast members") : ""
	].filter(Boolean)
	const total = r.entries + r.members
	const first = `This update removed ${parts.join(" and ")} the plugin no longer ships.`
	if (r.copiedRows <= 0) return first
	const sessions = plural(r.copiedSessions, "session", "sessions")
	if (r.copiedRows === 1)
		return `${first} ${total === 1 ? "It" : "1 of them"} was in use, so it was copied into the notes of ${sessions}.`
	return `${first} ${r.copiedRows} of them were in use, so they were copied into the notes of ${sessions}.`
}

/** What an import or upgrade said in words: into the report, and one log line each. */
function sayWarnings(report: ProvidedSyncReport, pluginId: string, slug: string, warnings: string[]): void {
	for (const w of warnings) {
		report.warnings.push(w)
		console.info(`[plugins] '${pluginId}' provided book ${slug}: ${w}`)
	}
}

/**
 * 🚧 (M2c fix) A provided file with every entry whose type marker is a ruleset
 * type id (`<owner>:entry/<ruleset>.<repertoire>`) that no registered ruleset
 * declares taken out, and one sentence per entry taken. A file is the plugin's
 * own; an unknown type in it is a mistake to show, not lore to reinterpret.
 * Anything this cannot read passes through for the importer to refuse.
 */
function withoutUndeclaredTypes(text: string): { text: string; refused: string[] } {
	let data: any
	try {
		data = JSON.parse(text.replace(/^\uFEFF/, ""))
	} catch {
		return { text, refused: [] }
	}
	const refused: string[] = []
	const keep = (entry: any, at: string): boolean => {
		const marker = entry?.extensions?.serenepub?.entryType
		if (typeof marker !== "string") return true
		const bare = marker.replace(/@\d+$/, "")
		if (!isDerivedEntryTypeId(bare) || isDeclaredEntryType(bare)) return true
		const title = [entry?.name, entry?.comment].find((v) => typeof v === "string" && v.trim()) ?? at
		refused.push(`'${String(title).trim()}': its type ${bare} is declared by no ruleset on this pub`)
		return false
	}
	const book = data && typeof data === "object" ? (data.data && typeof data.data === "object" && "entries" in data.data ? data.data : data) : null
	if (!book || !book.entries || typeof book.entries !== "object") return { text, refused }
	if (Array.isArray(book.entries)) book.entries = book.entries.filter((e: any, i: number) => keep(e, `entry ${i + 1}`))
	else
		for (const [k, e] of Object.entries(book.entries as Record<string, unknown>))
			if (!keep(e, `entry ${k}`)) delete (book.entries as Record<string, unknown>)[k]
	return refused.length ? { text: JSON.stringify(data), refused } : { text, refused }
}

/**
 * 🚧 (M2c fix) Write one book's last outcome onto its plugin's row (`plugins.provided.failed` / `.refused` /
 * `.removed`). `removed`: a record sets the slug's key, null deletes it, absent leaves it.
 */
async function recordOutcome(
	db: Db,
	pluginId: string,
	slug: string,
	outcome: { failed: string | null; refused?: string[]; removed?: ProvidedRemoval | null }
): Promise<void> {
	const [row] = await db
		.select({ provided: schema.plugins.provided })
		.from(schema.plugins)
		.where(eq(schema.plugins.pluginId, pluginId))
		.limit(1)
	if (!row) return
	const state = { ...((row.provided ?? {}) as Record<string, any>) }
	const failed = { ...(state.failed ?? {}) }
	if (outcome.failed) failed[slug] = { at: new Date().toISOString(), reason: outcome.failed }
	else delete failed[slug]
	const refused = { ...(state.refused ?? {}) }
	if (outcome.refused) {
		if (outcome.refused.length) refused[slug] = outcome.refused
		else delete refused[slug]
	}
	const next: Record<string, any> = { ...state, failed, refused }
	if (outcome.removed !== undefined) {
		const removed = { ...(state.removed ?? {}) }
		if (outcome.removed) removed[slug] = outcome.removed
		else delete removed[slug]
		if (Object.keys(removed).length) next.removed = removed
		else delete next.removed
	}
	if (JSON.stringify(next) === JSON.stringify(row.provided ?? {})) return
	await db.update(schema.plugins).set({ provided: next as never }).where(eq(schema.plugins.pluginId, pluginId))
}

/** Import a new provided book and write its marks. */
async function importFresh(
	db: Db,
	row: PluginRow,
	adminId: number,
	slug: string,
	text: string,
	sha256: string,
	disabled = false
): Promise<string[]> {
	const { importLorebookDocument } = await import("$lib/server/sockets/lorebooks")
	// The cards the book brings are the ones that did not exist before it.
	const before = new Set(
		(
			await db
				.select({ id: schema.characters.id })
				.from(schema.characters)
				.where(eq(schema.characters.userId, adminId))
		).map((r) => r.id)
	)
	const { book, card, warnings } = await importLorebookDocument(adminId, text)
	// The rules the book landed on, the baseline for the next upgrade (re-read when the import's row lacks them).
	const landedRules =
		typeof book.primaryRuleset === "string"
			? book
			: (
					await db
						.select({
							primaryRuleset: schema.lorebooks.primaryRuleset,
							rulesetVersion: schema.lorebooks.rulesetVersion
						})
						.from(schema.lorebooks)
						.where(eq(schema.lorebooks.id, book.id))
				)[0]
	const fileEntries = fileEntriesOf(card.entries)
	const rows = await db
		.select()
		.from(schema.lorebookEntries)
		.where(eq(schema.lorebookEntries.lorebookId, book.id))
		.orderBy(asc(schema.lorebookEntries.typeId), asc(schema.lorebookEntries.position))
	const byPlace = new Map(rows.map((r) => [`${r.typeId}#${r.position}`, r]))
	const entries: Record<string, ProvidedEntryMark> = {}
	for (const fe of fileEntries) {
		const landed = byPlace.get(`${fe.typeId}#${fe.ordinal}`)
		if (landed) entries[fe.key] = { id: landed.id, hash: rowHashOf(landed), up: fe.up }
	}
	// The cast and stat values the file brought, as baselines for the next upgrade. The import is
	// already committed: a failure here leaves them out (the book then reads as one imported before
	// they were carried) rather than failing a book that is in.
	let baselines: Awaited<ReturnType<typeof landedBaselines>> | undefined
	try {
		baselines = await landedBaselines(
			db,
			row,
			slug,
			book,
			card.extensions?.serenepub,
			fileEntries,
			entries
		)
	} catch (e) {
		console.warn(`[plugins] '${row.pluginId}' provided book ${slug}: its cast and stat baselines were not recorded:`, e)
	}
	await db
		.update(schema.lorebooks)
		.set({
			extraJson: {
				...(book.extraJson as object),
				provided: {
					plugin: row.pluginId,
					slug,
					version: row.version,
					sha256,
					uuid: book.uuid,
					entries,
					...(baselines ?? {}),
					...(landedRules
						? {
								rules: {
									primaryRuleset: landedRules.primaryRuleset ?? null,
									rulesetVersion: landedRules.rulesetVersion ?? null
								}
							}
						: {}),
					...(disabled ? { disabled: true as const } : {})
				} satisfies ProvidedBookMark
			}
		})
		.where(eq(schema.lorebooks.id, book.id))
	const keyByCharacter = new Map<number, string>()
	for (const [key, m] of Object.entries(baselines?.cast ?? {}))
		if (m.character != null) keyByCharacter.set(m.character, key)
	await markBroughtCharacters(db, row, slug, book.id, before, keyByCharacter)
	return warnings
}

/** Stamp the cards a fresh import created (not ones the person already had), each with its member's file key when the baselines name one. */
async function markBroughtCharacters(
	db: Db,
	row: PluginRow,
	slug: string,
	lorebookId: number,
	before: Set<number>,
	keyByCharacter: ReadonlyMap<number, string>
): Promise<void> {
	const bound = await db
		.select({ id: schema.lorebookBindings.characterId })
		.from(schema.lorebookBindings)
		.where(eq(schema.lorebookBindings.lorebookId, lorebookId))
	const ids = [
		...new Set(bound.map((b) => b.id).filter((id): id is number => id != null && !before.has(id)))
	]
	if (!ids.length) return
	const cards = await db
		.select({
			id: schema.characters.id,
			uuid: schema.characters.uuid,
			extensions: schema.characters.extensions
		})
		.from(schema.characters)
		.where(inArray(schema.characters.id, ids))
	for (const c of cards) await stampProvidedCharacter(db, row, slug, c, keyByCharacter.get(c.id))
}

/** Write the plugin's provided mark onto one card (the card's `extensions.serenepub.provided`), with its member's file key when there is one. */
async function stampProvidedCharacter(
	db: Db,
	row: PluginRow,
	slug: string,
	c: { id: number; uuid: string; extensions: unknown },
	key?: string
): Promise<void> {
	const ext = ((c.extensions ?? {}) as Record<string, any>) ?? {}
	await db
		.update(schema.characters)
		.set({
			extensions: {
				...ext,
				serenepub: {
					...(ext.serenepub ?? {}),
					provided: {
						plugin: row.pluginId,
						slug,
						version: row.version,
						uuid: c.uuid,
						...(key !== undefined ? { key } : {})
					}
				}
			}
		})
		.where(eq(schema.characters.id, c.id))
}

/**
 * The cast members and stat values of an upgrade, under the same rule as the
 * entries (every file row is rewritten, a deleted one re-created), inside the
 * upgrade's transaction: `tx` alone.
 * A member of the file with no live row is created, with a card or without. A
 * live member the file's member matches is recorded at once, so the removal
 * that follows never takes it. Answers the next baselines (the file's members
 * and values only), the writes made, and the cards whose bindings' names must
 * be synced once the transaction has committed.
 */
async function upgradeCastAndStats(
	tx: Db,
	row: PluginRow,
	book: typeof schema.lorebooks.$inferSelect,
	mark: ProvidedBookMark,
	serenepub: unknown,
	fileEntries: readonly FileEntry[],
	entries: Record<string, ProvidedEntryMark>,
	report: ProvidedSyncReport
): Promise<{
	cast: Record<string, ProvidedCastMark>
	stats: Record<string, ProvidedStatMark>
	written: number
	syncCharacterIds: Set<number>
}> {
	const slug = mark.slug
	const { createCharacterFromParsedData, overwriteCharacterFromParsedData } = await import(
		"$lib/server/sockets/characters"
	)
	const { deriveNextBindingToken } = await import("$lib/server/utils/lorebookBindingToken")
	const cast: Record<string, ProvidedCastMark> = { ...(mark.cast ?? {}) }
	const stats: Record<string, ProvidedStatMark> = { ...(mark.stats ?? {}) }
	const syncCharacterIds = new Set<number>()
	let written = 0

	// ── cast members ──
	const file = await fileCastOf(serenepub)
	const live = await liveCastOf(tx, book.id)
	const liveById = new Map(live.map((m) => [m.binding.id, m]))
	// A recorded member keeps its row: matching by key never claims it for another.
	const taken = new Set<number>()
	for (const m of file.members) {
		const known = mark.cast?.[m.key]
		if (known && liveById.has(known.binding)) taken.add(known.binding)
	}
	const bindingLocalIdToRealId = new Map<number, number>()
	const castKeyByBindingId = new Map<number, string>()
	const land = (m: FileCastMember, bindingId: number) => {
		castKeyByBindingId.set(bindingId, m.key)
		for (const l of m.localIds) bindingLocalIdToRealId.set(l, bindingId)
	}
	// A member the file ships that has no live row: its card (when the file shows one) and its binding come from the file.
	// Never a dowry: a card embedded in a book carries none, and the overwrite's
	// `replace` would delete the card's own stats, which the cast hash does not see.
	const withoutDowry = (cardData: any) => {
		const sp = cardData.extensions?.serenepub
		if (!sp || typeof sp !== "object" || !("dowry" in sp)) return cardData
		const { dowry: _dowry, ...rest } = sp
		return { ...cardData, extensions: { ...cardData.extensions, serenepub: rest } }
	}
	// The card a member that comes back takes up again: the one its old row named, else a live card of this
	// plugin's and slug's whose mark carries the member's key and that no member of any book holds.
	// Never a card another member of this book holds (one member per card per book).
	const reusableCard = async (m: FileCastMember, known?: ProvidedCastMark): Promise<number | null> => {
		const ours = (c: { extensions: unknown; uuid: string }) => {
			const mark = markedCharacter(c.extensions, c.uuid)
			return mark?.plugin === row.pluginId && mark.slug === slug ? mark : null
		}
		const heldHere = async (id: number) =>
			(
				await tx
					.select({ id: schema.lorebookBindings.id })
					.from(schema.lorebookBindings)
					.where(
						and(
							eq(schema.lorebookBindings.lorebookId, book.id),
							eq(schema.lorebookBindings.characterId, id)
						)
					)
					.limit(1)
			).length > 0
		if (known?.character != null) {
			const [c] = await tx
				.select({ id: schema.characters.id, uuid: schema.characters.uuid, extensions: schema.characters.extensions })
				.from(schema.characters)
				.where(and(eq(schema.characters.id, known.character), eq(schema.characters.isDeleted, false)))
			if (c && ours(c) && !(await heldHere(c.id))) return c.id
		}
		const keyed = await tx
			.select({ id: schema.characters.id, uuid: schema.characters.uuid, extensions: schema.characters.extensions })
			.from(schema.characters)
			.where(
				and(
					eq(schema.characters.isDeleted, false),
					sql`${schema.characters.extensions}->'serenepub'->'provided'->>'plugin' = ${row.pluginId}`,
					sql`${schema.characters.extensions}->'serenepub'->'provided'->>'slug' = ${slug}`,
					sql`${schema.characters.extensions}->'serenepub'->'provided'->>'key' = ${m.key}`
				)
			)
			.orderBy(asc(schema.characters.id))
		for (const c of keyed) {
			if (ours(c)?.key !== m.key) continue
			const [held] = await tx
				.select({ id: schema.lorebookBindings.id })
				.from(schema.lorebookBindings)
				.where(eq(schema.lorebookBindings.characterId, c.id))
				.limit(1)
			if (!held) return c.id
		}
		return null
	}
	const createMember = async (m: FileCastMember, known?: ProvidedCastMark) => {
		let characterId: number | null = null
		if (m.cardData) {
			const reuse = await reusableCard(m, known)
			if (reuse != null) {
				const updated = await overwriteCharacterFromParsedData(
					reuse,
					withoutDowry(m.cardData),
					undefined,
					book.userId,
					tx
				)
				await stampProvidedCharacter(tx, row, slug, updated, m.key)
				characterId = reuse
			} else {
				const created = await createCharacterFromParsedData(m.cardData, undefined, book.userId, tx)
				await stampProvidedCharacter(tx, row, slug, created, m.key)
				characterId = created.id
			}
		}
		const { member: b } = await insertCastMember(tx, {
			lorebookId: book.id,
			characterId,
			binding: await deriveNextBindingToken(book.id, tx),
			spriteSet: m.spriteSet,
			ownName: m.ownName,
			ownNickname: m.ownNickname
		})
		land(m, b.id)
		cast[m.key] = { binding: b.id, character: characterId, hash: await castHashNow(tx, b), up: m.up }
		if (characterId != null) syncCharacterIds.add(characterId)
		written++
	}
	for (const m of file.members) {
		let known = mark.cast?.[m.key]
		let at = known ? liveById.get(known.binding) : undefined
		if (known && !at) {
			// The person removed it: it comes back from the file.
			await createMember(m, known)
			continue
		}
		if (!known) {
			const found = findLiveMember(m, live, taken, row.pluginId, slug)
			if (found) {
				// No record of it (the book was imported before cast was carried, or the person made it):
				// what already is the file's is recorded; what differs is rewritten from the file.
				taken.add(found.binding.id)
				// Recorded at once: a member the file ships is never one the update removes, whatever follows.
				cast[m.key] = { binding: found.binding.id, character: found.binding.characterId, hash: "", up: "" }
				const now = await castHashNow(tx, found.binding)
				if (now === m.up) {
					land(m, found.binding.id)
					cast[m.key] = { binding: found.binding.id, character: found.binding.characterId, hash: now, up: m.up }
					continue
				}
				known = { binding: found.binding.id, character: found.binding.characterId, hash: "", up: "" }
				at = found
			}
		}
		if (known && at) {
			land(m, at.binding.id)
			// Exactly what the same file item wrote: nothing to rewrite.
			if (known.up === m.up && (await castHashNow(tx, at.binding)) === known.hash) continue
			let characterId = at.binding.characterId
			if (m.cardData) {
				if (at.character) {
					const ours = markedCharacter(at.character.extensions, at.character.uuid)
					if (ours?.plugin !== row.pluginId || ours.slug !== slug) {
						report.keptEdited++ // a card of the person's own is never rewritten
						continue
					}
					// Keeps the avatar (none is passed); the overwrite replaces `extensions`, so the mark is written again.
					const updated = await overwriteCharacterFromParsedData(
						at.character.id,
						withoutDowry(m.cardData),
						undefined,
						book.userId,
						tx
					)
					await stampProvidedCharacter(tx, row, slug, updated, m.key)
				} else {
					const created = await createCharacterFromParsedData(m.cardData, undefined, book.userId, tx)
					await stampProvidedCharacter(tx, row, slug, created, m.key)
					characterId = created.id
				}
			} else if (at.character) continue // a card the file does not show is left alone
			// The overwrite added a new card version; the member stays pinned to the one it had (the person gets the Update offer).
			// Sprite set and own names are the base's now, not the binding's frozen columns.
			const held = await ownOfMember(tx, at.binding)
			const changes: CastVersionChanges = {}
			if (m.spriteSet !== held.spriteSet) changes.spriteSet = m.spriteSet
			if (m.ownName !== held.ownName) {
				if (m.ownName != null) changes.name = m.ownName
				else if (held.carded) changes.name = { follow: true }
			}
			if (m.ownNickname !== held.ownNickname) {
				if (m.ownNickname != null) changes.nickname = m.ownNickname || null
				else if (held.carded) changes.nickname = { follow: true }
			}
			if (Object.keys(changes).length)
				await writeCastVersion(tx, {
					member: at.binding.id,
					changes,
					writtenBy: `plugin:${row.pluginId}`,
					at: { branchId: null, date: null, personalPosition: null }
				})
			const [b] = await tx
				.update(schema.lorebookBindings)
				.set({ characterId })
				.where(eq(schema.lorebookBindings.id, at.binding.id))
				.returning()
			// A card-less member that is given a card reads it from the book's present on: its versions
			// follow every field the file does not set on the member (the file carries no retold text).
			if (characterId != null && at.binding.characterId == null) {
				const cardV = await ensureCardVersion(tx, characterId)
				await reparentFromBookPresent(tx, at.binding.id, {
					cardId: characterId,
					writtenBy: `plugin:${row.pluginId}`,
					follows: memberProfileOf(
						{
							name: "",
							aliases: [],
							summary: null,
							description: null,
							personality: null,
							scenario: null,
							firstMessage: null,
							alternateGreetings: [],
							exampleDialogues: null,
							faceMediaId: null,
							retold: {},
							ownName: m.ownName,
							ownNickname: m.ownNickname,
							timbre: null,
							spriteSet: m.spriteSet
						},
						cardV ? profileOf(cardV) : null
					).follows
				})
			}
			cast[m.key] = { binding: b.id, character: b.characterId, hash: await castHashNow(tx, b), up: m.up }
			if (b.characterId != null) syncCharacterIds.add(b.characterId)
			written++
			continue
		}
		await createMember(m)
	}
	// The next record holds the file's members only.
	const fileCastKeys = new Set(file.members.map((m) => m.key))
	for (const k of Object.keys(cast)) if (!fileCastKeys.has(k)) delete cast[k]

	// ── stat values ──
	const refs = await entryRefsOf(tx, book.id, fileEntries, entries)
	const fileStats = fileStatsOf(serenepub, {
		lorebookId: book.id,
		bindingLocalIdToRealId,
		entryLocalIdToRealId: refs.entryLocalIdToRealId,
		entryTypeIdByRealId: refs.entryTypeIdByRealId,
		castKeyByBindingId,
		entryKeyById: refs.entryKeyById
	})
	const liveStats = await liveStatsOf(tx, fileStats)
	for (const s of fileStats) {
		const at = liveStats.get(`${s.row.ownerKind}|${s.row.ownerId}|${s.row.slotId}`)
		const known = mark.stats?.[s.key]
		if (at) {
			const now = statHashOf(at)
			// Exactly what the same file item wrote (or, with no record, what the file says): nothing to rewrite.
			if (known ? known.up === s.up && now === known.hash : now === s.up) {
				if (!known) stats[s.key] = { id: at.id, hash: now, up: s.up }
				continue
			}
			const [updated] = await tx
				.update(schema.attributeValues)
				.set({ value: s.row.value!, note: s.row.note, updatedBy: s.row.updatedBy })
				.where(eq(schema.attributeValues.id, at.id))
				.returning()
			stats[s.key] = { id: updated.id, hash: statHashOf(updated), up: s.up }
			written++
			continue
		}
		const [created] = await tx
			.insert(schema.attributeValues)
			.values({
				ownerKind: s.row.ownerKind,
				ownerId: s.row.ownerId,
				slotId: s.row.slotId,
				value: s.row.value!,
				historyEntryId: null,
				sceneId: null,
				updatedBy: s.row.updatedBy,
				note: s.row.note
			})
			.returning()
		stats[s.key] = { id: created.id, hash: statHashOf(created), up: s.up }
		written++
	}
	// The template layer of the book, of the members the file ships and of the places it ships is the file's:
	// a value the file dropped, and one a person added there, goes. No foreign key points at a value.
	// The next mark holds the file's values only.
	const fileStatKeys = new Set(fileStats.map((s) => s.key))
	for (const k of Object.keys(stats)) if (!fileStatKeys.has(k)) delete stats[k]
	const keepIds = Object.values(stats).map((s) => s.id)
	const memberIds = [...castKeyByBindingId.keys()]
	const placeIds = [...refs.entryKeyById.keys()]
	const owners = [
		and(eq(schema.attributeValues.ownerKind, "lorebook"), eq(schema.attributeValues.ownerId, book.id)),
		memberIds.length
			? and(
					eq(schema.attributeValues.ownerKind, "cast_member"),
					inArray(schema.attributeValues.ownerId, memberIds)
				)
			: undefined,
		placeIds.length
			? and(
					eq(schema.attributeValues.ownerKind, "location"),
					inArray(schema.attributeValues.ownerId, placeIds)
				)
			: undefined
	]
	const dropped = await tx
		.delete(schema.attributeValues)
		.where(
			and(
				isNull(schema.attributeValues.sessionId),
				isNull(schema.attributeValues.branchId),
				isNull(schema.attributeValues.historyEntryId),
				isNull(schema.attributeValues.sceneId),
				isNull(schema.attributeValues.validFromMessageId),
				isNull(schema.attributeValues.sourceSessionId),
				isNull(schema.attributeValues.sourceMessageId),
				or(...owners),
				keepIds.length ? sql`${schema.attributeValues.id} NOT IN (${sql.join(keepIds.map((i) => sql`${i}`), sql`, `)})` : undefined
			)
		)
		.returning({ id: schema.attributeValues.id })
	written += dropped.length
	return { cast, stats, written, syncCharacterIds }
}

/** What `removeWhatTheFileDropped` did: the counts and problem lines for the report, the record to store, the seats to announce. */
interface Dropped {
	counts: { entries: number; members: number; kept: number; playWritten: number; copiedRows: number; copiedSessions: number }
	problems: string[]
	removal: ProvidedRemoval | null
	seatMoves: SeatMoves[]
}

const PLAY_USES_IT = "a session's play uses it"

/**
 * The entries and cast members of the book that the file does not ship, removed inside the upgrade's transaction
 * (`tx` alone), the book being exactly what the file ships. `shipped` is the next record's ids.
 *
 * What is removed: the book's main-line entries and its cast members outside `shipped`, and everything filed under
 * a removed entry. A shipped entry filed under one is re-anchored to nothing first.
 * What is left, and counted in `playWritten`: an entry play wrote on the main line (it has a source message). A cast
 * member play discovered carries no mark that tells it from one a person added, so every member outside `shipped` is
 * removed.
 * Only the book's own rows are removed: an entry in a session's notes filed under a removed entry is re-pointed by
 * the copy.
 * What is copied: every row a session names, outside the book or on the session's line (an amendment, character
 * version, cast amendment, stat value or config on a removed row). Each session that names one gets those rows
 * copied into its notes, in a savepoint of its own, so one session's failure keeps that session's rows and lets
 * the update finish for the rest.
 * What is kept, one problem line each, in the report and the server log: a captured scene, or a scene on a line,
 * dated by a removed entry, and a cast line of one naming a removed member; a presence on a line; a tie on a line
 * (the copy carries no links); a child entry of the book, on a line or with a source message, filed under a removed
 * entry; a row on a line whose own subject stays, dated by a removed history entry (the copy cannot date a row
 * that stays); a row a session still names outside the book after its copy; the rows a session names when its copy
 * failed. Whatever a kept entry is filed under is kept with it.
 */
async function removeWhatTheFileDropped(
	tx: Db,
	book: typeof schema.lorebooks.$inferSelect,
	shipped: { entries: ReadonlySet<number>; members: ReadonlySet<number> }
): Promise<Dropped> {
	const slug = markedBook(book.extraJson, book.uuid)?.slug ?? book.name
	const { namesOf, sessionsNaming, copyNamedRows } = await import("$lib/server/lorebooks/copyNamedRows")
	const { deleteOwnerStats, deletePlaceStats } = await import("$lib/server/state/lorebookState")
	const { withEverythingFiledUnder, sweepLoreEntryRankings } = await import("$lib/server/utils/lorebookEntries")
	const { foldRelationshipsUndatedBy } = await import("$lib/server/utils/relationshipGuards")
	const E = schema.lorebookEntries
	const B = schema.lorebookBindings
	const P = book.id

	// ── the doomed set ──
	const baseEntries = new Set<number>()
	const playWritten = new Set<number>()
	for (const r of await tx
		.select({ id: E.id, sourceMessageId: E.sourceMessageId })
		.from(E)
		.where(and(eq(E.lorebookId, P), isNull(E.branchId))))
		if (!shipped.entries.has(r.id)) (r.sourceMessageId != null ? playWritten : baseEntries).add(r.id)
	const doomed = {
		entries: new Set<number>(),
		members: new Set(
			(await tx.select({ id: B.id }).from(B).where(eq(B.lorebookId, P)))
				.map((r) => r.id)
				.filter((id) => !shipped.members.has(id))
		)
	}
	let closed = new Set(await withEverythingFiledUnder(tx, [...baseEntries]))
	const shippedBelow = [...closed].filter((id) => shipped.entries.has(id))
	if (shippedBelow.length) {
		const anchors = await tx
			.select({ id: E.id, anchor: E.anchorEntryId })
			.from(E)
			.where(inArray(E.id, shippedBelow))
		const loose = anchors
			.filter((r) => r.anchor != null && closed.has(r.anchor) && !shipped.entries.has(r.anchor))
			.map((r) => r.id)
		if (loose.length) await tx.update(E).set({ anchorEntryId: null }).where(inArray(E.id, loose))
		closed = new Set(await withEverythingFiledUnder(tx, [...baseEntries]))
	}
	// Filing crosses lorebooks: an entry in a session's notes filed under a removed entry is named through its
	// anchor and re-pointed by the copy, so only the book's own rows are doomed.
	const inBook = closed.size
		? new Set(
				(await tx.select({ id: E.id }).from(E).where(and(inArray(E.id, [...closed]), eq(E.lorebookId, P)))).map(
					(r) => r.id
				)
			)
		: new Set<number>()
	for (const id of closed) if (inBook.has(id) && !shipped.entries.has(id)) doomed.entries.add(id)

	const empty: Dropped = {
		counts: { entries: 0, members: 0, kept: 0, playWritten: playWritten.size, copiedRows: 0, copiedSessions: 0 },
		problems: [],
		removal: null,
		seatMoves: []
	}
	if (!doomed.entries.size && !doomed.members.size) return empty

	// ── what is kept ──
	const kept = new Map<string, { kind: "entry" | "cast member"; id: number; why: string }>()
	const keepMembers = (ids: Iterable<number>, why: string) => {
		for (const id of ids) if (doomed.members.delete(id)) kept.set(`m${id}`, { kind: "cast member", id, why })
	}
	const keepEntries = async (ids: Iterable<number>, why: string) => {
		let frontier = [...new Set(ids)].filter((id) => doomed.entries.delete(id))
		for (const id of frontier) kept.set(`e${id}`, { kind: "entry", id, why })
		while (frontier.length) {
			const above = await tx.select({ anchor: E.anchorEntryId }).from(E).where(inArray(E.id, frontier))
			frontier = [...new Set(above.map((r) => r.anchor).filter((a): a is number => a != null))].filter((id) =>
				doomed.entries.delete(id)
			)
			for (const id of frontier) kept.set(`e${id}`, { kind: "entry", id, why })
		}
	}
	const keepHits = async (hits: readonly { kind: "entry" | "member"; id: number }[], why: string) => {
		keepMembers(hits.filter((h) => h.kind === "member").map((h) => h.id), why)
		await keepEntries(hits.filter((h) => h.kind === "entry").map((h) => h.id), why)
	}
	const inE = (col: any) => (doomed.entries.size ? inArray(col, [...doomed.entries]) : sql`false`)
	const inM = (col: any) => (doomed.members.size ? inArray(col, [...doomed.members]) : sql`false`)
	const inPlay = (sessionCol: any, branchCol: any) => or(isNotNull(sessionCol), isNotNull(branchCol))!

	const keepEntryIds = new Set<number>()
	const keepMemberIds = new Set<number>()
	// A captured scene, or a scene on a line, dated by a removed entry.
	for (const r of await tx
		.select({ id: schema.scenes.historyEntryId })
		.from(schema.scenes)
		.where(and(eq(schema.scenes.lorebookId, P), inE(schema.scenes.historyEntryId), inPlay(schema.scenes.sessionId, schema.scenes.branchId))))
		if (r.id != null) keepEntryIds.add(r.id)
	// A cast line of a captured scene, or of a scene on a line, naming a removed member.
	for (const r of await tx
		.select({ id: schema.sceneCharacters.bindingId })
		.from(schema.sceneCharacters)
		.innerJoin(schema.scenes, eq(schema.scenes.id, schema.sceneCharacters.sceneId))
		.where(
			and(
				eq(schema.scenes.lorebookId, P),
				inM(schema.sceneCharacters.bindingId),
				inPlay(schema.scenes.sessionId, schema.scenes.branchId)
			)
		))
		keepMemberIds.add(r.id)
	// A presence on a line. Main is not checked: `cast_presences` carries no source session or message column, and its
	// one writer, `amendmentsPlaceHandler`, is a person's placement that `primerRowEditProblem` refuses on a live
	// provided lorebook, so no presence on the book's main is captured from play; one there is the file's or a
	// person's and goes with its member.
	for (const r of await tx
		.select({ id: schema.castPresences.lorebookBindingId })
		.from(schema.castPresences)
		.where(
			and(
				eq(schema.castPresences.lorebookId, P),
				inM(schema.castPresences.lorebookBindingId),
				isNotNull(schema.castPresences.branchId)
			)
		))
		keepMemberIds.add(r.id)
	// A tie on a line: the copy carries no links, so both ends stay until the owner rules (★).
	const R = schema.narrativeRelationships
	for (const r of await tx
		.select({ a: R.fromNodeId, b: R.toNodeId, c: R.fromEntryId, d: R.toEntryId, h: R.historyEntryId })
		.from(R)
		.where(
			and(
				eq(R.lorebookId, P),
				isNotNull(R.branchId),
				or(inM(R.fromNodeId), inM(R.toNodeId), inE(R.fromEntryId), inE(R.toEntryId), inE(R.historyEntryId))
			)
		)) {
		for (const m of [r.a, r.b]) if (m != null) keepMemberIds.add(m)
		for (const e of [r.c, r.d, r.h]) if (e != null) keepEntryIds.add(e)
	}
	// A play-written child entry of the book, on a line or with a source message, filed under a removed entry.
	for (const r of await tx
		.select({ id: E.id })
		.from(E)
		.where(and(eq(E.lorebookId, P), inE(E.anchorEntryId), inPlay(E.branchId, E.sourceMessageId))))
		keepEntryIds.add(r.id)
	keepMembers(keepMemberIds, PLAY_USES_IT)
	await keepEntries(keepEntryIds, PLAY_USES_IT)

	// A row on a line whose own subject stays, dated by a removed history entry: the copy cannot date a row that
	// stays in the book, and the delete would set its date to null; kept until the owner rules (★). Last, so
	// "removed" is what is still doomed.
	const stays = (col: any, doomedIds: Set<number>) => (doomedIds.size ? sql`not (${inArray(col, [...doomedIds])})` : sql`true`)
	const datedBy = new Set<number>()
	const A = schema.entryAmendments
	for (const r of await tx
		.select({ h: A.historyEntryId })
		.from(A)
		.where(and(eq(A.lorebookId, P), isNotNull(A.branchId), stays(A.entryId, doomed.entries), inE(A.historyEntryId))))
		if (r.h != null) datedBy.add(r.h)
	const V = schema.characterVersions
	for (const r of await tx
		.select({ h: V.historyEntryId })
		.from(V)
		.where(and(eq(V.lorebookId, P), isNotNull(V.branchId), stays(V.castMemberId, doomed.members), inE(V.historyEntryId))))
		if (r.h != null) datedBy.add(r.h)
	const CA = schema.castAmendments
	for (const r of await tx
		.select({ h: CA.historyEntryId })
		.from(CA)
		.where(
			and(eq(CA.lorebookId, P), isNotNull(CA.branchId), stays(CA.lorebookBindingId, doomed.members), inE(CA.historyEntryId))
		))
		if (r.h != null) datedBy.add(r.h)
	for (const T of [schema.attributeValues, schema.attributeConfigs])
		for (const r of await tx
			.select({ kind: T.ownerKind, owner: T.ownerId, h: T.historyEntryId })
			.from(T)
			.where(and(isNull(T.sessionId), isNotNull(T.branchId), inE(T.historyEntryId)))) {
			if (r.h == null) continue
			const subjectStays =
				r.kind === "lorebook"
					? r.owner === P
					: r.kind === "cast_member"
						? !doomed.members.has(r.owner) &&
							(await tx.select({ id: B.id }).from(B).where(and(eq(B.id, r.owner), eq(B.lorebookId, P)))).length > 0
						: r.kind === "location" || r.kind === "session_location"
							? !doomed.entries.has(r.owner) &&
								(await tx.select({ id: E.id }).from(E).where(and(eq(E.id, r.owner), eq(E.lorebookId, P)))).length > 0
							: false
			if (subjectStays) datedBy.add(r.h)
		}
	await keepEntries(datedBy, PLAY_USES_IT)

	// ── the copies ──
	const live = () => ({ entries: doomed.entries, bindings: doomed.members })
	const copiedRows = new Set<string>()
	const seatMoves: SeatMoves[] = []
	let copiedSessions = 0
	for (const sessionId of await sessionsNaming(tx, P, live())) {
		try {
			const result = await (tx as any).transaction((sp: Db) =>
				copyNamedRows(sp, { sessionId, lorebookId: P, rows: live() })
			)
			if (result.notesId == null) continue
			copiedSessions++
			for (const id of result.copied.entries) copiedRows.add(`e${id}`)
			for (const id of result.copied.bindings) copiedRows.add(`m${id}`)
			if (result.seatChanges.length) {
				const [s] = await tx
					.select({ userId: schema.sessions.userId })
					.from(schema.sessions)
					.where(eq(schema.sessions.id, sessionId))
				if (s) seatMoves.push({ sessionId, userId: s.userId, changes: result.seatChanges })
			}
		} catch (e) {
			console.warn(
				`[plugins] '${markedBook(book.extraJson, book.uuid)?.plugin ?? ""}' provided book ${slug}: the copy into session ${sessionId}'s notes failed:`,
				e
			)
			await keepHits(await namesOf(tx, P, live(), sessionId, { lines: true }), "the copy into a session's notes failed")
		}
	}
	// Nothing a session still names goes.
	await keepHits(await namesOf(tx, P, live()), "a session still names it")

	// ── the delete ──
	const memberIds = [...doomed.members]
	if (memberIds.length) {
		await deleteOwnerStats(tx, ["cast_member"], memberIds)
		await tx.delete(B).where(inArray(B.id, memberIds))
	}
	const gone = await withEverythingFiledUnder(tx, [...doomed.entries])
	if (gone.length) {
		await deletePlaceStats(tx, gone)
		await sweepLoreEntryRankings(tx, gone)
		await foldRelationshipsUndatedBy(tx, inArray(E.id, gone))
		await tx.delete(E).where(inArray(E.id, gone))
	}

	// ── the words ──
	const problems: string[] = []
	const keptEntries = [...kept.values()].filter((k) => k.kind === "entry")
	const keptMembers = [...kept.values()].filter((k) => k.kind === "cast member")
	const names = new Map<string, string>()
	if (keptEntries.length)
		for (const r of await tx.select({ id: E.id, name: E.title }).from(E).where(inArray(E.id, keptEntries.map((k) => k.id))))
			names.set(`e${r.id}`, r.name ?? "")
	if (keptMembers.length)
		for (const r of await tx.select({ id: B.id, name: B.name, tag: B.binding }).from(B).where(inArray(B.id, keptMembers.map((k) => k.id))))
			names.set(`m${r.id}`, r.name || r.tag)
	for (const [key, k] of kept)
		problems.push(`${slug}: kept ${k.kind} '${names.get(key) ?? ""}' (#${k.id}): ${k.why}`)

	const counts = {
		entries: gone.length,
		members: memberIds.length,
		kept: kept.size,
		playWritten: [...playWritten].filter((id) => !kept.has(`e${id}`)).length,
		copiedRows: copiedRows.size,
		copiedSessions
	}
	return {
		counts,
		problems,
		removal:
			counts.entries + counts.members > 0
				? {
						at: new Date().toISOString(),
						entries: counts.entries,
						members: counts.members,
						copiedRows: counts.copiedRows,
						copiedSessions
					}
				: null,
		seatMoves
	}
}

/**
 * The book's rules in an upgrade, inside its transaction (`tx` alone). The file names rules → they are
 * `importedBookRules`' columns, and the book takes them, whatever the row holds now. A file naming none
 * changes none. Answers the columns to write (absent: none), the baseline to record, and the words to say.
 */
async function upgradeRules(
	tx: Db,
	book: typeof schema.lorebooks.$inferSelect,
	mark: ProvidedBookMark,
	serenepub: unknown
): Promise<{
	columns?: { primaryRuleset: string; rulesetVersion: string | null }
	rules: ProvidedBookMark["rules"]
	warnings: string[]
}> {
	const { importedBookRules } = await import("$lib/server/sockets/lorebooks")
	const named = await importedBookRules(tx, serenepub, book.name)
	if (!("primaryRuleset" in named.columns) && !("rulesetVersion" in named.columns))
		return { rules: mark.rules, warnings: [] }
	const now = { primaryRuleset: book.primaryRuleset ?? null, rulesetVersion: book.rulesetVersion ?? null }
	const target = {
		primaryRuleset: named.columns.primaryRuleset ?? book.primaryRuleset,
		rulesetVersion: named.columns.rulesetVersion ?? null
	}
	if (target.primaryRuleset === now.primaryRuleset && target.rulesetVersion === now.rulesetVersion)
		return { rules: now, warnings: named.warnings }
	return { columns: target, rules: target, warnings: named.warnings }
}

/**
 * The live cards carrying this plugin's genuine mark for `slug` that no lorebook binds, inside the
 * upgrade's transaction (`tx` alone). A card a seat uses (a session's character or persona, removed or
 * not) is kept and loses its mark, on the card and on its current version; every other one is
 * soft-deleted the way `deleteProvidedBooks` does it. Answers how many cards were swept.
 */
async function sweepUnboundProvidedCards(tx: Db, row: PluginRow, slug: string): Promise<number> {
	const cards = await tx
		.select({
			id: schema.characters.id,
			uuid: schema.characters.uuid,
			extensions: schema.characters.extensions
		})
		.from(schema.characters)
		.where(
			and(
				eq(schema.characters.isDeleted, false),
				sql`${schema.characters.extensions}->'serenepub'->'provided'->>'plugin' = ${row.pluginId}`,
				sql`${schema.characters.extensions}->'serenepub'->'provided'->>'slug' = ${slug}`
			)
		)
	const ours = cards.filter((c) => {
		const m = markedCharacter(c.extensions, c.uuid)
		return m?.plugin === row.pluginId && m.slug === slug
	})
	if (!ours.length) return 0
	const ids = ours.map((c) => c.id)
	const bound = new Set(
		(
			await tx
				.select({ id: schema.lorebookBindings.characterId })
				.from(schema.lorebookBindings)
				.where(inArray(schema.lorebookBindings.characterId, ids))
		).map((b) => b.id)
	)
	const orphans = ours.filter((c) => !bound.has(c.id))
	if (!orphans.length) return 0
	const orphanIds = orphans.map((c) => c.id)
	const seated = new Set<number>()
	for (const r of await tx
		.select({ id: schema.sessionCharacters.characterId })
		.from(schema.sessionCharacters)
		.where(inArray(schema.sessionCharacters.characterId, orphanIds)))
		if (r.id != null) seated.add(r.id)
	for (const r of await tx
		.select({ id: schema.sessionPersonas.personaId })
		.from(schema.sessionPersonas)
		.where(inArray(schema.sessionPersonas.personaId, orphanIds)))
		if (r.id != null) seated.add(r.id)
	for (const c of orphans) {
		if (seated.has(c.id)) {
			await tx
				.update(schema.characters)
				.set({ extensions: withoutProvidedMark(c.extensions as Record<string, unknown>) as never })
				.where(eq(schema.characters.id, c.id))
			const V = schema.characterVersions
			const [current] = await tx
				.select({ id: V.id, extensions: V.extensions })
				.from(V)
				.where(eq(V.cardId, c.id))
				.orderBy(sql`${V.number} DESC`)
				.limit(1)
			if (current && (current.extensions as any)?.serenepub?.provided !== undefined)
				await tx
					.update(V)
					.set({ extensions: withoutProvidedMark(current.extensions as Record<string, unknown>) as never })
					.where(eq(V.id, current.id))
			continue
		}
		await fillSeatsBeforeCardDelete(tx, c.id)
		await resolveFollows(tx, { cardId: c.id })
		await tx.update(schema.characters).set({ isDeleted: true }).where(eq(schema.characters.id, c.id))
	}
	return orphans.length
}

/**
 * The story time a provided file carries, as lorebook columns: its calendar and main's clock (a calendar
 * that cannot be read, or a clock that does not fit it, reads as free-form / no clock), and a file carrying
 * none → free-form with no clock. The same reading as `sockets/lorebooks.ts` `overwrittenStoryTime`
 * (private there; `readStoryCalendar`, `clockColumns` and `clockProblem` are the shared pieces).
 */
function fileStoryTime(serenepub: any) {
	const st = serenepub?.storyTime
	if (!st || typeof st !== "object") return { storyCalendar: null, ...clockColumns(null) }
	const calendar = readStoryCalendar(st.calendar ?? null)
	const c = st.clock
	const clock = c && Number.isInteger(c.year) && !clockProblem(c, calendar) ? (c as StoryClock) : null
	return { storyCalendar: calendar, ...clockColumns(clock) }
}

/**
 * The file's calendar, kept only over dates it can place: the book's dated rows are projected through it,
 * as `sockets/lorebooks.ts` `landImportedCalendar` does (private there). When one does not land, the book
 * is free-form with the file's clock if free-form places it, and the sentence says which dates.
 * Answers the columns it holds and the words to say.
 */
async function landFileCalendar(
	tx: Db,
	bookId: number,
	serenepub: any
): Promise<{ columns: Record<string, unknown> | null; said: string[] }> {
	const st = serenepub?.storyTime
	if (!st || typeof st !== "object" || st.calendar == null) return { columns: null, said: [] }
	const calendar = readStoryCalendar(st.calendar)
	if (!calendar)
		return { columns: null, said: ["The file's calendar could not be read, so the book is free-form."] }
	const stranded = datesThatDoNotLand(await datedRowsOf(tx, bookId), calendar)
	if (!stranded.length) return { columns: null, said: [] }
	const c = st.clock
	const clock = c && Number.isInteger(c.year) && !clockProblem(c, null) ? (c as StoryClock) : null
	const n = stranded.length
	return {
		columns: { storyCalendar: null, ...clockColumns(clock) },
		said: [
			`The file's calendar was left out: ${n} ${n === 1 ? "date" : "dates"} in the book ` +
				`${n === 1 ? "doesn't" : "don't"} fit it (` +
				stranded
					.slice(0, 5)
					.map((s) => `${s.label}: ${s.problem}`)
					.join("; ") +
				(n > 5 ? "; …" : "") +
				"). The book is free-form; declare the calendar in its settings once those dates are changed."
		]
	}
}

/**
 * A newer version of a book already here: its source's update, whatever the book's write mode. One transaction:
 * the file's rows are written, then what the file does not ship is removed (`removeWhatTheFileDropped`), then the
 * rules, the book's columns, its calendar and the mark. After commit, the seats moved onto copies are announced
 * and the outcome is recorded by the caller. Answers the record of what was removed (null: a changed file removed
 * nothing; absent: the file did not change).
 */
async function upgrade(
	db: Db,
	row: PluginRow,
	book: typeof schema.lorebooks.$inferSelect,
	mark: ProvidedBookMark,
	text: string,
	sha256: string,
	report: ProvidedSyncReport
): Promise<{ removed: ProvidedRemoval | null | undefined; seatMoves: SeatMoves[] }> {
	if (mark.sha256 === sha256) {
		// A new version of the package, the same book: just move the version.
		await saveMark(db, book, { ...mark, version: row.version })
		return { removed: undefined, seatMoves: [] }
	}
	const { readLorebookImport } = await import("$lib/server/sockets/lorebooks")
	const { card } = readLorebookImport(text)
	const fileEntries = fileEntriesOf(card.entries)
	const live = new Map(
		(
			await db
				.select()
				.from(schema.lorebookEntries)
				.where(eq(schema.lorebookEntries.lorebookId, book.id))
		).map((r) => [r.id, r as EntryRow])
	)
	const next: Record<string, ProvidedEntryMark> = { ...mark.entries }
	const nextPosition = new Map<string, number>()
	for (const r of live.values())
		nextPosition.set(r.typeId, Math.max(nextPosition.get(r.typeId) ?? -1, r.position))
	const seen = new Set<string>()
	let written = 0
	let syncCharacterIds = new Set<number>()
	let dropped: Dropped | undefined
	const said: string[] = []
	await db.transaction(async (tx) => {
		for (const fe of fileEntries) {
			seen.add(fe.key)
			const known = mark.entries[fe.key]
			const current = known ? live.get(known.id) : undefined
			if (!known || !current) {
				// New upstream, or deleted by the person: written from the file, at the end of its type.
				const position = (nextPosition.get(fe.typeId) ?? -1) + 1
				nextPosition.set(fe.typeId, position)
				const [created] = await tx
					.insert(schema.lorebookEntries)
					.values({ ...valuesOf(fe, book.id, position) } as any)
					.returning()
				next[fe.key] = { id: created.id, hash: rowHashOf(created), up: fe.up }
				written++
				continue
			}
			// Exactly what the same file item wrote: nothing to rewrite.
			if (rowHashOf(current) === known.hash && known.up === fe.up) continue
			const values = valuesOf(fe, book.id, current.position) as Record<string, unknown>
			const set: Record<string, unknown> = {}
			for (const c of CONTENT_COLUMNS) set[c] = values[c]
			const [updated] = await tx
				.update(schema.lorebookEntries)
				.set(set as any)
				.where(eq(schema.lorebookEntries.id, known.id))
				.returning()
			next[fe.key] = { id: known.id, hash: rowHashOf(updated), up: fe.up }
			written++
		}
		// The next record holds the file's entries only.
		for (const k of Object.keys(next)) if (!seen.has(k)) delete next[k]
		// The cast members and stat values, after the entries they may name.
		const more = await upgradeCastAndStats(
			tx as unknown as Db,
			row,
			book,
			mark,
			card.extensions?.serenepub,
			fileEntries,
			next,
			report
		)
		written += more.written
		syncCharacterIds = more.syncCharacterIds
		// What the file does not ship goes, after the copies sessions need.
		dropped = await removeWhatTheFileDropped(tx as unknown as Db, book, {
			entries: new Set(Object.values(next).map((e) => e.id)),
			members: new Set(Object.values(more.cast).map((c) => c.binding))
		})
		if (dropped.removal) written++
		// The book's rules, under the same rule: they follow the file.
		const rules = await upgradeRules(tx as unknown as Db, book, mark, card.extensions?.serenepub)
		if (rules.columns) written++
		said.push(...rules.warnings)
		// Cards of this plugin's that no lorebook binds (a removed member's old card, a dropped member's).
		const swept = await sweepUnboundProvidedCards(tx as unknown as Db, row, mark.slug)
		if (swept)
			console.info(
				`[plugins] '${row.pluginId}' provided book ${mark.slug}: ${swept} unbound character ${swept === 1 ? "card" : "cards"} swept.`
			)
		// The book's own columns follow the file: name, description, story time, timeline switch.
		const sp = card.extensions?.serenepub
		const timelineEnabled = sp?.timelineEnabled !== false
		const timelineChanged = timelineEnabled !== book.timelineEnabled
		let [after] = await tx
			.update(schema.lorebooks)
			.set({
				...(rules.columns ?? {}),
				name: card.name || "Imported Lorebook",
				description: card.description ?? "",
				...fileStoryTime(sp),
				timelineEnabled,
				extraJson: {
					...(timelineChanged
						? withoutTimelinePassMark(book.extraJson as Record<string, any>)
						: (book.extraJson as object)),
					provided: {
						...mark,
						version: row.version,
						sha256,
						entries: next,
						cast: more.cast,
						stats: more.stats,
						rules: rules.rules
					}
				}
			})
			.where(eq(schema.lorebooks.id, book.id))
			.returning()
		// Written last, as the importer does: the dated rows the book holds are projected through the file's calendar.
		const landed = await landFileCalendar(tx as unknown as Db, book.id, sp)
		if (landed.columns)
			[after] = await tx
				.update(schema.lorebooks)
				.set(landed.columns as never)
				.where(eq(schema.lorebooks.id, book.id))
				.returning()
		said.push(...landed.said)
		if (timelineChanged)
			await tx
				.update(schema.lorebooks)
				.set({ timelineEnabled })
				.where(eq(schema.lorebooks.overlayOf, book.id))
		const columns = ["name", "description", "timelineEnabled", "storyClockYear", "storyClockMonth", "storyClockDay", "storyClockHour", "storyClockMinute"] as const
		if (
			columns.some((c) => after[c] !== book[c]) ||
			JSON.stringify(after.storyCalendar ?? null) !== JSON.stringify(book.storyCalendar ?? null)
		)
			written++
	})
	if (syncCharacterIds.size) {
		// Committed: the bindings take their names from their cards, as the importer does after its own commit.
		const { syncLorebookBindingsForCharacter } = await import("$lib/server/utils/characterBindingSync")
		for (const id of syncCharacterIds)
			await syncLorebookBindingsForCharacter(id, db).catch((e) =>
				console.warn(`[plugins] '${row.pluginId}' provided book ${mark.slug}: the cast's names were not synced:`, e)
			)
	}
	sayWarnings(report, row.pluginId, mark.slug, said)
	if (written) {
		const { queueImportedBook } = await import("$lib/server/sockets/lorebooks")
		queueImportedBook(book.id, book.name)
	}
	report.upgraded.push(mark.slug)
	const d = dropped!
	report.removed.entries += d.counts.entries
	report.removed.members += d.counts.members
	report.removed.kept += d.counts.kept
	report.removed.playWritten += d.counts.playWritten
	report.copied.rows += d.counts.copiedRows
	report.copied.sessions += d.counts.copiedSessions
	for (const line of d.problems) {
		report.problems.push(line)
		console.warn(`[plugins] '${row.pluginId}' provided book ${line}`)
	}
	return { removed: d.removal, seatMoves: d.seatMoves }
}

export async function saveMark(
	db: Db,
	book: typeof schema.lorebooks.$inferSelect,
	mark: ProvidedBookMark
): Promise<void> {
	await db
		.update(schema.lorebooks)
		.set({ extraJson: { ...(book.extraJson as object), provided: mark } })
		.where(eq(schema.lorebooks.id, book.id))
}

// ── uninstall ───────────────────────────────────────────────────────────

/**
 * Delete the books and cards carrying this plugin's mark (`providedBooks:
 * 'delete'` on uninstall). Books by the one deletion rule (`purgeLorebook`),
 * cards the way `characters:delete` does (soft). Anything without a genuine
 * mark (a copy, a card a person made) is never touched. A book a session
 * plays on is kept, as an ordinary book (its disabled mark cleared), and
 * named in `kept`.
 */
export async function deleteProvidedBooks(
	db: Db,
	pluginId: string
): Promise<{ books: number; characters: number; kept: string[] }> {
	const books = await db
		.select()
		.from(schema.lorebooks)
		.where(sql`${schema.lorebooks.extraJson}->'provided'->>'plugin' = ${pluginId}`)
	let deleted = 0
	const kept: string[] = []
	const { bookDeleteRefusal } = await import("$lib/server/sessions/bookLock")
	for (const book of books) {
		const mark = markedBook(book.extraJson, book.uuid)
		if (!mark) continue
		const stayed = await db.transaction(async (tx) => {
			if (await bookDeleteRefusal(tx as unknown as Db, book.id, null)) {
				const { disabled: _drop, ...rest } = mark
				await saveMark(tx as unknown as Db, book, rest)
				return true
			}
			await purgeLorebook(tx as unknown as Db, book.id)
			await tx.delete(schema.lorebooks).where(eq(schema.lorebooks.id, book.id))
			return false
		})
		if (stayed) kept.push(book.name)
		else deleted++
	}
	const cards = await db
		.select({
			id: schema.characters.id,
			uuid: schema.characters.uuid,
			extensions: schema.characters.extensions
		})
		.from(schema.characters)
		.where(sql`${schema.characters.extensions}->'serenepub'->'provided'->>'plugin' = ${pluginId}`)
	const ids = cards.filter((c) => markedCharacter(c.extensions, c.uuid)).map((c) => c.id)
	// Seats are filled first (★RF-1, 2026-11-09: a seat with no member gets the
	// card's member or a new one made from the card, while the card is live),
	// then followers are resolved, in the same transaction as the soft delete
	// (★27-6), then every member linked to a provided card (the plugin's own
	// books were purged above, so these sit in other books) becomes card-less
	// (★3, 2026-11-08): its words, sprites, gallery and stats are copied onto
	// it, so no member reads a deleted card. No push: no socket here.
	if (ids.length)
		await db.transaction(async (tx) => {
			for (const id of ids)
				await fillSeatsBeforeCardDelete(tx as unknown as Db, id)
			for (const id of ids)
				await resolveFollows(tx as unknown as Db, { cardId: id })
			const members = await tx
				.select({ id: schema.lorebookBindings.id })
				.from(schema.lorebookBindings)
				.where(inArray(schema.lorebookBindings.characterId, ids))
			for (const m of members)
				await makeMemberCardless(tx as unknown as Db, m.id, {
					cause: "provided-uninstall"
				})
			await tx
				.update(schema.characters)
				.set({ isDeleted: true })
				.where(inArray(schema.characters.id, ids))
		})
	return { books: deleted, characters: ids.length, kept }
}

// ── the plugin page ─────────────────────────────────────────────────────

/** What the plugin page lists for a row: each declared book and where it stands. */
export async function providedBooksOf(
	db: Db,
	row: Pick<PluginRow, "pluginId" | "manifest" | "adminDenied" | "enabled" | "version"> & { provided?: unknown }
): Promise<Sockets.Plugins.ProvidedBook[]> {
	const paths = providedPathsOf(row.manifest)
	if (!paths.length) return []
	const inForce = row.enabled && lorebookWriteInForce(row as PluginRow)
	const { failed, refused } = providedOutcomes(row.provided)
	const out: Sockets.Plugins.ProvidedBook[] = []
	for (const path of paths) {
		const slug = providedSlugOf(path)
		const found = await findProvidedBook(db, row.pluginId, slug)
		if (!found) {
			const reason = failed.get(slug)
			out.push({
				slug,
				name: slug,
				version: row.version,
				lorebookId: null,
				disabled: disabledProvidedBooks(row.provided).has(slug),
				state: reason ? "failed" : inForce ? "pending" : "waiting",
				why: reason
					? `The import failed: ${reason}`
					: !row.enabled
						? "Switch the plugin on to import it."
						: inForce
							? "Not imported yet: it comes in the next time the plugin is synced."
							: "Waiting for approval: the plugin needs permission to add lorebooks."
			})
			continue
		}
		out.push({
			slug,
			name: found.book.name,
			version: found.mark.version,
			lorebookId: found.book.id,
			disabled: found.mark.disabled === true,
			state: failed.has(slug) ? "failed" : "imported",
			...(() => {
				const r = (row.provided as { removed?: Record<string, ProvidedRemoval> } | null | undefined)?.removed?.[slug]
				return r && r.entries + r.members > 0 ? { removed: removedSentence(r) } : {}
			})(),
			...(() => {
				const why = [
					failed.has(slug) ? `The last update failed: ${failed.get(slug)}` : "",
					refused.get(slug)?.length
						? `${refused.get(slug)!.length === 1 ? "One entry was" : `${refused.get(slug)!.length} entries were`} not imported: ${refused.get(slug)!.join("; ")}.`
						: ""
				].filter(Boolean)
				return why.length ? { why: why.join(" ") } : {}
			})()
		})
	}
	return out
}

// ── disabled, never deleted (M2e) ───────────────────────────────────────

/** Drop one slug from the plugin row's disabled-before-imported ledger. */
async function clearDisabledLedger(db: Db, pluginId: string, slug: string): Promise<void> {
	await db.execute(sql`
		update ${schema.plugins}
		set ${sql.identifier("provided")} = ${schema.plugins.provided} #- ARRAY['disabled', ${slug}]::text[]
		where ${schema.plugins.pluginId} = ${pluginId} and ${schema.plugins.provided} -> 'disabled' ? ${slug}
	`)
}

/**
 * 🚧 (M2e) The one writer of the disabled mark. Finds the book by its mark
 * (`pluginId` may be "core"), sets or clears `disabled` on it; with no row yet
 * it writes or clears the plugin row's ledger entry. Returns the book id, or
 * null when no book row exists; throws when neither a book nor a ledger holder
 * exists (an unknown plugin or slug).
 */
export async function setProvidedBookDisabled(
	db: Db,
	pluginId: string,
	slug: string,
	disabled: boolean,
	byUserId: number | null
): Promise<{ lorebookId: number | null; owner: number | null }> {
	// One writer at a time with the sync: an upgrade reads the mark and saves it later, and must not wipe this switch.
	return serial(pluginId, async () => {
		const found = await findProvidedBook(db, pluginId, slug)
		if (found) {
			const { disabled: _drop, ...rest } = found.mark
			await saveMark(db, found.book, disabled ? { ...rest, disabled: true } : rest)
			return { lorebookId: found.book.id, owner: found.book.userId }
		}
		const [row] = await db
			.select({ provided: schema.plugins.provided })
			.from(schema.plugins)
			.where(eq(schema.plugins.pluginId, pluginId))
			.limit(1)
		if (!row) throw new Error("No such provided book.")
		if (disabled) {
			const entry = JSON.stringify({ at: new Date().toISOString(), by: byUserId, version: "" })
			await db.execute(sql`
				update ${schema.plugins}
				set ${sql.identifier("provided")} = jsonb_set(
					coalesce(${schema.plugins.provided}, '{}'::jsonb) || jsonb_build_object('disabled', coalesce(${schema.plugins.provided} -> 'disabled', '{}'::jsonb)),
					ARRAY['disabled', ${slug}]::text[],
					${entry}::jsonb,
					true
				)
				where ${schema.plugins.pluginId} = ${pluginId}
			`)
		} else await clearDisabledLedger(db, pluginId, slug)
		return { lorebookId: null, owner: null }
	})
}

/** Uninstall with `providedBooks: 'keep'`: the kept books come back into view as ordinary books. */
export async function clearDisabledOnKeptBooks(db: Db, pluginId: string): Promise<number> {
	const books = await db
		.select()
		.from(schema.lorebooks)
		.where(sql`${schema.lorebooks.extraJson}->'provided'->>'plugin' = ${pluginId}`)
	let n = 0
	for (const book of books) {
		const mark = markedBook(book.extraJson, book.uuid)
		if (!mark?.disabled) continue
		const { disabled: _drop, ...rest } = mark
		await saveMark(db, book, rest)
		n++
	}
	return n
}

/**
 * 🚧 (M2e) Boot pass, before the provided-book sync: M2c's tombstones
 * (`plugins.provided.dismissed[slug]`) become the disabled ledger
 * (`disabled[slug]`, same `at`/`by`/`version`); the next sync re-imports each
 * book as disabled. Idempotent: a row with no `dismissed` is not written.
 */
export async function turnTombstonesIntoDisabled(db: Db): Promise<number> {
	const res: any = await db.execute(sql`
		update ${schema.plugins}
		set ${sql.identifier("provided")} =
			(${schema.plugins.provided} - 'dismissed')
			|| jsonb_build_object('disabled', coalesce(${schema.plugins.provided} -> 'disabled', '{}'::jsonb) || (${schema.plugins.provided} -> 'dismissed'))
		where jsonb_typeof(${schema.plugins.provided} -> 'dismissed') = 'object'
	`)
	return Number(res?.affectedRows ?? res?.rowCount ?? 0)
}
