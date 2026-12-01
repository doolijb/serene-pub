/**
 * 🚧 **Copy what one session names into its notes** (`copyNamedRows`), ahead of a provided lorebook dropping rows its
 * source does not ship.
 *
 * Rulings. AP6 (2026-11-18): "Remove both: the lorebook becomes exactly what the source ships". AP8 (2026-11-18):
 * "Before deleting, copy each row a session points at into that session's notes".
 *
 * Owns: the list of references that name a lorebook's entries and cast members (`namesOf`, `sessionsNaming`), and the
 * copy of the rows one session names into that session's notes (`copyNamedRows`). Does not own: the delete itself (the
 * update's, `plugins/providedBooks.ts`), the merge of a whole book into notes (`foldInParent`), or the copy's tables
 * (`tableRegistry`).
 *
 * What counts as naming a row of P: a row outside P that points at it; a session's own stored seat ref
 * `seated-member:<id>` (widget values, annex imprints, change payloads); and, for a session that reads P on a fork, a
 * row inside P on that session's line (an amendment, a character version, a cast amendment or a template stat value on
 * the row), which goes by cascade with the row. Main is P's own, never one session's line, so a main-line row never
 * counts. The line rows are listed with `namesOf`'s `opts.lines`; `sessionsNaming` and `copyNamedRows` always include them.
 *
 * The rule: the copy is the merge's own steps run on a subset copy. `copyLorebookTables` with `only` copies the named
 * rows into the notes N (on N's main; fresh member tags); the per-step functions of `foldInParent` then run on a
 * `FoldContext` whose `subset` is true, so every reference the session and its notes hold to a copied row names the
 * copy, and a row the id maps lack stays as it is. The session's `lorebook_id` and line never change: it keeps reading
 * P (what P keeps) and N. The whole-book steps (book facts, the line, captures, the world layer, read-only notes) never
 * run. A session that names nothing is untouched: no notes are made for it.
 *
 * Every statement runs on the caller's `t`; the caller owns the transaction.
 */
import { and, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm"
import { isSlotLoreRef } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import { rawRows } from "$lib/server/db/rawRows"
import {
	carryAncestorOverlays,
	carryOverlays,
	dropNotesMembers,
	findFoldedMembers,
	foldMembers,
	moveSessionRows,
	notesMemberNumbers,
	refileMemberRows,
	releaseCards,
	repointHeldAmendments,
	repointMembers,
	repointRedlines,
	retagNotesMembers,
	rewriteOwnRows,
	snapshotOwn,
	type FoldContext
} from "$lib/server/lorebooks/foldInParent"
import type { IdMaps } from "$lib/server/lorebooks/tableRegistry"
import type { SeatChange } from "$lib/server/sessions/seats"
import { onLineAtSql, sessionCutSql } from "$lib/server/state/lineSql"
import { moveSessionLoreRefs } from "$lib/server/state/sessionLoreRefs"
import { MAIN_LINE } from "$lib/shared/lorebooks/lineReading"

/** Rows of one lorebook, by table. */
export interface NamedRows {
	entries: ReadonlySet<number>
	bindings: ReadonlySet<number>
}

/** One reference outside the lorebook that names one of its rows. */
export interface NameHit {
	/** Which reference, e.g. "entry_amendments.entry_id (held)", "session_characters.cast_member_id". */
	reference: string
	/** The session whose row or notes hold it; null when no session does. */
	sessionId: number | null
	kind: "entry" | "member"
	/** The row of the lorebook it names. */
	id: number
}

export interface CopyNamedResult {
	/** The session's notes; null when the session named nothing and nothing was written. */
	notesId: number | null
	/** The source ids copied. */
	copied: { entries: number[]; bindings: number[] }
	maps: IdMaps
	/** Seats whose member moved, for the caller to announce after commit. */
	seatChanges: SeatChange[]
}

// ── The list of references ──────────────────────────────────────────────────

interface Scope {
	lorebookId: number
	ids: Record<NameHit["kind"], ReadonlySet<number>>
	sessionId?: number
}

interface RefSpec {
	reference: string
	kind: NameHit["kind"]
	run: (t: Db, s: Scope) => Promise<Array<{ sessionId: number | null; id: number }>>
}

/** A subquery of the ids as integers, sent as one parameter. */
const idList = (ids: ReadonlySet<number>): SQL =>
	sql`(select (jsonb_array_elements_text(${JSON.stringify([...ids])}::jsonb))::int)`

/** The same ids as text, for the columns that hold an id as text. */
const textList = (ids: ReadonlySet<number>): SQL =>
	sql`(select jsonb_array_elements_text(${JSON.stringify([...ids])}::jsonb))`

/** The session filter of a query, on the expression that holds the session. */
const forSession = (s: Scope, session: SQL): SQL =>
	s.sessionId == null ? sql`true` : sql`${session} = ${s.sessionId}`

/** A spec from one query; `build` receives the ids to match, as `idList` and as `textList`. */
function query(
	reference: string,
	kind: NameHit["kind"],
	build: (ids: SQL, text: SQL, s: Scope) => SQL
): RefSpec {
	return {
		reference,
		kind,
		run: async (t, s) => {
			if (s.ids[kind].size === 0) return []
			const found = await t.execute(
				build(idList(s.ids[kind]), textList(s.ids[kind]), s)
			)
			return rawRows<{ session_id: number | null; id: number | string }>(found).map(
				(r) => ({
					sessionId: r.session_id == null ? null : Number(r.session_id),
					id: Number(r.id)
				})
			)
		}
	}
}

/** A column of a table whose rows belong to a lorebook other than P; the session is the book's (notes only). */
const inBook = (
	reference: string,
	kind: NameHit["kind"],
	table: string,
	column: string,
	extra: SQL = sql`true`
): RefSpec =>
	query(
		reference,
		kind,
		(ids, _text, s) => sql`
			select distinct nb.session_id as session_id, x.${sql.raw(column)} as id
			from ${sql.raw(table)} x join lorebooks nb on nb.id = x.lorebook_id
			where x.${sql.raw(column)} in ${ids} and nb.id <> ${s.lorebookId} and ${extra}
				and ${forSession(s, sql`nb.session_id`)}`
	)

/** A column of a table whose rows belong to a session (`session_id` set). */
const inSession = (
	reference: string,
	kind: NameHit["kind"],
	table: string,
	column: string,
	extra: SQL = sql`true`
): RefSpec =>
	query(
		reference,
		kind,
		(ids, _text, s) => sql`
			select distinct x.session_id as session_id, x.${sql.raw(column)} as id
			from ${sql.raw(table)} x
			where x.session_id is not null and x.${sql.raw(column)} in ${ids} and ${extra}
				and ${forSession(s, sql`x.session_id`)}`
	)

const ATTRIBUTE_TABLES = [
	"attribute_values",
	"attribute_configs",
	"owner_sheets",
	"zone_contents",
	"attribute_carries"
] as const

/** Owner kinds that name a place (an entry) and a cast member. */
const PLACE_OWNERS = sql`x.owner_kind in ('location', 'session_location')`
const MEMBER_OWNERS = sql`x.owner_kind in ('cast_member', 'seated_member')`

/** Template stat values and configs (no session) owned by a member or an entry of a lorebook other than P, or by that lorebook. */
const templateHistory = (table: "attribute_values" | "attribute_configs"): RefSpec =>
	query(
		`${table}.history_entry_id (template)`,
		"entry",
		(ids, _text, s) => sql`
			select distinct nb.session_id as session_id, x.history_entry_id as id
			from ${sql.raw(table)} x
			join lorebook_bindings o on x.owner_kind = 'cast_member' and o.id = x.owner_id
			join lorebooks nb on nb.id = o.lorebook_id
			where x.session_id is null and x.history_entry_id in ${ids} and nb.id <> ${s.lorebookId}
				and ${forSession(s, sql`nb.session_id`)}
			union
			select distinct nb.session_id as session_id, x.history_entry_id as id
			from ${sql.raw(table)} x
			join lorebook_entries o on x.owner_kind in ('location', 'session_location') and o.id = x.owner_id
			join lorebooks nb on nb.id = o.lorebook_id
			where x.session_id is null and x.history_entry_id in ${ids} and nb.id <> ${s.lorebookId}
				and ${forSession(s, sql`nb.session_id`)}
			union
			select distinct nb.session_id as session_id, x.history_entry_id as id
			from ${sql.raw(table)} x
			join lorebooks nb on x.owner_kind = 'lorebook' and nb.id = x.owner_id
			where x.session_id is null and x.history_entry_id in ${ids} and nb.id <> ${s.lorebookId}
				and ${forSession(s, sql`nb.session_id`)}`
	)

/** The entries a stored value names as `{ entryId }` (a pack item, a place), in the session's values. */
const SESSION_VALUE_KINDS = ["session", "session_cast", "seated_member", "player_seat"]

/** A cast member held as the seat ref `seated-member:<id>` inside a session's stored text; one hit per ref found in `text`. */
const seatRefIn = (
	reference: string,
	table: string,
	text: SQL,
	extra: SQL = sql`true`
): RefSpec =>
	query(
		reference,
		"member",
		(ids, _text, s) => sql`
			select distinct x.session_id as session_id, (m[1])::int as id
			from ${sql.raw(table)} x,
				lateral regexp_matches(${text}, 'seated-member:([0-9]{1,9})', 'g') as m
			where x.session_id is not null and ${extra} and (m[1])::int in ${ids}
				and ${forSession(s, sql`x.session_id`)}`
	)

/** Every reference outside the lorebook, one list for `namesOf`, `sessionsNaming` and the caller's "nothing left" check. */
const REFS: readonly RefSpec[] = [
	// `session_tags` holds a session id and a person's tag id: it names no member and no entry.
	// To an entry: held amendments, redlines, links, anchors, scenes, history entries.
	inBook("entry_amendments.entry_id (held)", "entry", "entry_amendments", "entry_id", sql`x.base is not null`),
	inSession("lore_redlines.entry_id", "entry", "lore_redlines", "entry_id"),
	inBook("narrative_relationships.from_entry_id", "entry", "narrative_relationships", "from_entry_id"),
	inBook("narrative_relationships.to_entry_id", "entry", "narrative_relationships", "to_entry_id"),
	inBook("narrative_relationships.history_entry_id", "entry", "narrative_relationships", "history_entry_id"),
	inBook("lorebook_entries.anchor_entry_id", "entry", "lorebook_entries", "anchor_entry_id"),
	inBook("scenes.history_entry_id", "entry", "scenes", "history_entry_id"),
	inBook("lorebook_bindings.history_entry_id", "entry", "lorebook_bindings", "history_entry_id"),
	inBook("entry_amendments.history_entry_id", "entry", "entry_amendments", "history_entry_id"),
	inBook("character_versions.history_entry_id", "entry", "character_versions", "history_entry_id"),
	templateHistory("attribute_values"),
	templateHistory("attribute_configs"),
	inSession("attribute_values.history_entry_id", "entry", "attribute_values", "history_entry_id"),
	inSession("attribute_configs.history_entry_id", "entry", "attribute_configs", "history_entry_id"),
	inSession("state_proposals.history_entry_id", "entry", "state_proposals", "history_entry_id"),
	...ATTRIBUTE_TABLES.map((table) =>
		inSession(`${table}.owner_id (place)`, "entry", table, "owner_id", PLACE_OWNERS)
	),
	{
		reference: "attribute_values.value (entryId)",
		kind: "entry",
		run: async (t, s) => {
			if (s.ids.entry.size === 0) return []
			const v = schema.attributeValues
			const rows = await t
				.select({ sessionId: v.sessionId, value: v.value })
				.from(v)
				.where(
					and(
						isNotNull(v.sessionId),
						inArray(v.ownerKind, SESSION_VALUE_KINDS),
						sql`${v.value}::text LIKE '%"entryId"%'`,
						s.sessionId == null ? undefined : eq(v.sessionId, s.sessionId)
					)
				)
			const out = new Map<string, { sessionId: number; id: number }>()
			for (const row of rows) {
				const value = row.value as { v?: unknown } | null
				const held = Array.isArray(value?.v) ? value.v : [value?.v]
				for (const item of held)
					if (isSlotLoreRef(item) && s.ids.entry.has(item.entryId))
						out.set(`${row.sessionId}:${item.entryId}`, {
							sessionId: row.sessionId!,
							id: item.entryId
						})
			}
			return [...out.values()]
		}
	},
	inSession("lore_imprints.subject_id (entry)", "entry", "lore_imprints", "subject_id", sql`x.subject_kind = 'entry'`),
	inSession("lore_sources.subject_id (entry)", "entry", "lore_sources", "subject_id", sql`x.subject_kind = 'entry'`),
	query(
		"ranking_subject_stats.subject_id (lore-entry)",
		"entry",
		(_ids, text, s) => sql`
			select distinct x.session_id as session_id, x.subject_id as id
			from ranking_subject_stats x
			where x.session_id is not null and x.subject_kind = 'lore-entry' and x.subject_id in ${text}
				and ${forSession(s, sql`x.session_id`)}`
	),
	query(
		"ranking_decisions.subject_id (lore-entry)",
		"entry",
		(_ids, text, s) => sql`
			select distinct r.session_id as session_id, x.subject_id as id
			from ranking_decisions x join rankings r on r.id = x.ranking_id
			where r.session_id is not null and x.subject_kind = 'lore-entry' and x.subject_id in ${text}
				and ${forSession(s, sql`r.session_id`)}`
	),
	query(
		"state_proposals.payload.owner (location)",
		"entry",
		(_ids, text, s) => sql`
			select distinct x.session_id as session_id, x.payload -> 'owner' ->> 'id' as id
			from state_proposals x
			where x.session_id is not null and x.payload -> 'owner' ->> 'kind' in ('location', 'session_location')
				and x.payload -> 'owner' ->> 'id' in ${text} and ${forSession(s, sql`x.session_id`)}`
	),
	ruleFed("lorebooks.extra_json.ruleFed (entryFields, placeValues)", "entry", ["entryFields", "placeValues"]),

	// To a cast member: scene casts, seats, speaker stamps, overlays, links, suggestions, owners.
	query(
		"scene_characters.binding_id",
		"member",
		(ids, _text, s) => sql`
			select distinct nb.session_id as session_id, x.binding_id as id
			from scene_characters x
			join scenes sc on sc.id = x.scene_id
			join lorebooks nb on nb.id = sc.lorebook_id
			where x.binding_id in ${ids} and nb.id <> ${s.lorebookId} and ${forSession(s, sql`nb.session_id`)}`
	),
	inSession("session_characters.cast_member_id", "member", "session_characters", "cast_member_id"),
	inSession("session_personas.cast_member_id", "member", "session_personas", "cast_member_id"),
	inSession("messages.cast_member_id", "member", "messages", "cast_member_id"),
	inSession("session_messages.cast_member_id", "member", "session_messages", "cast_member_id"),
	inBook("lorebook_bindings.overlay_of", "member", "lorebook_bindings", "overlay_of"),
	inBook("lorebook_bindings.parent_node_id", "member", "lorebook_bindings", "parent_node_id"),
	inBook("lorebook_entries.anchor_binding_id", "member", "lorebook_entries", "anchor_binding_id"),
	inBook("narrative_relationships.from_node_id", "member", "narrative_relationships", "from_node_id"),
	inBook("narrative_relationships.to_node_id", "member", "narrative_relationships", "to_node_id"),
	inBook("binding_suggestions.resolved_binding_id", "member", "binding_suggestions", "resolved_binding_id"),
	...ATTRIBUTE_TABLES.map((table) =>
		inSession(`${table}.owner_id (cast_member)`, "member", table, "owner_id", MEMBER_OWNERS)
	),
	query(
		"state_proposals.payload.owner (cast_member)",
		"member",
		(_ids, text, s) => sql`
			select distinct x.session_id as session_id, x.payload -> 'owner' ->> 'id' as id
			from state_proposals x
			where x.session_id is not null and x.payload -> 'owner' ->> 'kind' in ('cast_member', 'seated_member')
				and x.payload -> 'owner' ->> 'id' in ${text} and ${forSession(s, sql`x.session_id`)}`
	),
	ruleFed("lorebooks.extra_json.ruleFed (castStates)", "member", ["castStates"]),
	// A seat ref `seated-member:<id>` in a session's stored values: chosen images (`<ref>=<image>`) and picked members,
	// the audiences and progress fates of annex imprints (a `seat-bench` key holds a seat id, not a member), a change's payload.
	seatRefIn(
		"widget_settings.values (chosenImages, pickMembers)",
		"widget_settings",
		sql`coalesce(("values"::jsonb -> 'chosenImages')::text, '') || ' ' || coalesce(("values"::jsonb -> 'pickMembers')::text, '')`
	),
	seatRefIn(
		"session_imprints (annex audiences, fates)",
		"session_imprints",
		sql`coalesce(x.audience_before::text, '') || ' ' || coalesce(x.audience_after::text, '') || ' ' || coalesce((x.before -> 'v' -> 'fates')::text, '') || ' ' || coalesce((x.after -> 'v' -> 'fates')::text, '')`,
		sql`x.subject_kind = 'annex'`
	),
	seatRefIn("session_changes.payload (seated-member)", "session_changes", sql`x.payload::text`),
	query(
		"session_changes.payload.entryId",
		"entry",
		(_ids, text, s) => sql`
			select distinct x.session_id as session_id, x.payload ->> 'entryId' as id
			from session_changes x
			where x.session_id is not null and x.payload ->> 'entryId' in ${text}
				and ${forSession(s, sql`x.session_id`)}`
	)
]

/** A lorebook other than P keeps rule-fed overlays keyed by id: entry fields and place values by entry, cast states by member. */
function ruleFed(
	reference: string,
	kind: NameHit["kind"],
	fields: readonly string[]
): RefSpec {
	return {
		reference,
		kind,
		run: async (t, s) => {
			if (s.ids[kind].size === 0) return []
			const L = schema.lorebooks
			const rows = await t
				.select({ sessionId: L.sessionId, extraJson: L.extraJson, id: L.id })
				.from(L)
				.where(sql`${L.id} <> ${s.lorebookId} and ${L.extraJson}::text LIKE '%ruleFed%'`)
			const out = new Map<string, { sessionId: number | null; id: number }>()
			for (const row of rows) {
				if (s.sessionId != null && row.sessionId !== s.sessionId) continue
				const fed = (row.extraJson as Record<string, unknown> | null)?.ruleFed as
					| Record<string, unknown>
					| undefined
				for (const field of fields) {
					const keyed = fed?.[field]
					if (!keyed || typeof keyed !== "object" || Array.isArray(keyed)) continue
					for (const key of Object.keys(keyed)) {
						const id = Number(key)
						if (Number.isInteger(id) && s.ids[kind].has(id))
							out.set(`${row.sessionId}:${id}`, { sessionId: row.sessionId, id })
					}
				}
			}
			return [...out.values()]
		}
	}
}

/**
 * The rows inside P that sessions reading P on a fork hold on their own line. Main is P's own (the file's rows and play's
 * main-line rows), never one session's line, so only the rows on a branch step of the line count. Each hit is a row that
 * goes by cascade with the removed row it names.
 */
async function lineHitsOf(
	t: Db,
	lorebookId: number,
	ids: Scope["ids"],
	sessionId: number | undefined
): Promise<NameHit[]> {
	const { sessionReadingOf, lineOfReading, rowsOnReading } = await import(
		"$lib/server/state/reading"
	)
	const S = schema.sessions
	const forks = await t
		.select({ id: S.id })
		.from(S)
		.where(
			and(
				eq(S.lorebookId, lorebookId),
				isNotNull(S.lorebookBranchId),
				sessionId == null ? undefined : eq(S.id, sessionId)
			)
		)
		.orderBy(S.id)
	const entries = [...ids.entry]
	const members = [...ids.member]
	const hits = new Map<string, NameHit>()
	const add = (
		reference: string,
		kind: NameHit["kind"],
		session: number,
		id: number
	) => {
		hits.set(`${reference}:${session}:${id}`, {
			reference: `${reference} (on the session's line)`,
			kind,
			sessionId: session,
			id
		})
	}
	for (const { id: session } of forks) {
		const reading = await sessionReadingOf(t, session)
		if (!reading || reading.lorebookId !== lorebookId) continue
		const line = lineOfReading(reading)
		const branchIds = line.steps
			.map((s) => s.branchId)
			.filter((b): b is number => b !== null)
		if (branchIds.length === 0) continue

		if (entries.length) {
			const A = schema.entryAmendments
			const found = await t
				.select({ id: A.entryId })
				.from(A)
				.where(
					and(
						eq(A.lorebookId, lorebookId),
						isNull(A.base),
						inArray(A.entryId, entries),
						inArray(A.branchId, branchIds),
						onLineAtSql(A.branchId, { year: A.year, month: A.month, day: A.day }, line)
					)
				)
			for (const r of found) add("entry_amendments.entry_id", "entry", session, r.id)
		}
		if (members.length) {
			const V = schema.characterVersions
			const versions = await t
				.select({ id: V.castMemberId })
				.from(V)
				.where(
					and(
						eq(V.lorebookId, lorebookId),
						inArray(V.castMemberId, members),
						inArray(V.branchId, branchIds),
						onLineAtSql(V.branchId, { year: V.year, month: V.month, day: V.day }, line),
						sessionCutSql(V, line)
					)
				)
			for (const r of versions)
				add("character_versions.cast_member_id", "member", session, r.id!)
			const C = schema.castAmendments
			const frozen = await t
				.select({ id: C.lorebookBindingId })
				.from(C)
				.where(
					and(
						eq(C.lorebookId, lorebookId),
						inArray(C.lorebookBindingId, members),
						inArray(C.branchId, branchIds),
						onLineAtSql(C.branchId, { year: C.year, month: C.month, day: C.day }, line)
					)
				)
			for (const r of frozen)
				add("cast_amendments.lorebook_binding_id", "member", session, r.id)
		}
		if (entries.length || members.length)
			for (const [name, table] of [
				["attribute_values", schema.attributeValues],
				["attribute_configs", schema.attributeConfigs]
			] as const) {
				const owned = await t
					.select()
					.from(table)
					.where(
						and(
							isNull(table.sessionId),
							inArray(table.branchId, branchIds),
							or(
								members.length
									? and(
											eq(table.ownerKind, "cast_member"),
											inArray(table.ownerId, members)
										)
									: undefined,
								entries.length
									? and(
											eq(table.ownerKind, "location"),
											inArray(table.ownerId, entries)
										)
									: undefined
							)
						)
					)
				// At the line's head, as the subset copy reads them (`tableRegistry`): the session's clock never narrows it.
				for (const r of await rowsOnReading(t, owned, { ...reading, moment: null }))
					add(
						`${name}.owner_id`,
						r.ownerKind === "location" ? "entry" : "member",
						session,
						r.ownerId
					)
			}
	}
	return [...hits.values()]
}

/**
 * Every reference to one of `rows` that is not a row of `lorebookId` on main: a row outside the lorebook, or a session's
 * own row (a stored seat ref, an imprint, a change). With `sessionId`, only that session's own rows and its notes' rows.
 * With `opts.lines` it also lists the rows inside the lorebook that sessions reading it on a fork hold on their line
 * (their amendments, versions, cast amendments and template stat values on the removed rows), for `sessionId` alone when
 * given.
 */
export async function namesOf(
	t: Db,
	lorebookId: number,
	rows: NamedRows,
	sessionId?: number,
	opts: { lines?: boolean } = {}
): Promise<NameHit[]> {
	const scope: Scope = {
		lorebookId,
		ids: { entry: rows.entries, member: rows.bindings },
		sessionId
	}
	const hits: NameHit[] = []
	for (const spec of REFS)
		for (const found of await spec.run(t, scope))
			hits.push({ reference: spec.reference, kind: spec.kind, ...found })
	if (opts.lines) hits.push(...(await lineHitsOf(t, lorebookId, scope.ids, sessionId)))
	return hits
}

/** The sessions that name one of `rows`, by id, ascending (`namesOf`'s sessions, line rows included). */
export async function sessionsNaming(
	t: Db,
	lorebookId: number,
	rows: NamedRows
): Promise<number[]> {
	const sessions = new Set<number>()
	for (const hit of await namesOf(t, lorebookId, rows, undefined, { lines: true }))
		if (hit.sessionId != null) sessions.add(hit.sessionId)
	return [...sessions].sort((a, b) => a - b)
}

// ── The subset ──────────────────────────────────────────────────────────────

/**
 * The named rows, closed: a row of `rows` that a row about to be copied names by `history_entry_id`, `anchor_entry_id`
 * or `anchor_binding_id` joins them (an entry's anchors, its amendments' history entries, a member's history entry and
 * its versions', the template stat values and configs of the named owners), until nothing new is added.
 */
async function closeSubset(
	t: Db,
	lorebookId: number,
	rows: NamedRows,
	start: { entries: Set<number>; bindings: Set<number> }
): Promise<{ entries: Set<number>; bindings: Set<number> }> {
	const entries = new Set(start.entries)
	const bindings = new Set(start.bindings)
	const idsOf = async (found: Promise<unknown>) =>
		rawRows<{ id: number | null }>(await found)
			.map((r) => r.id)
			.filter((id): id is number => id != null)
			.map(Number)
	for (;;) {
		const E = idList(entries)
		const B = idList(bindings)
		const entryRefs = [
			...(await idsOf(
				t.execute(sql`select anchor_entry_id as id from lorebook_entries where lorebook_id = ${lorebookId} and id in ${E}`)
			)),
			...(await idsOf(
				t.execute(sql`select history_entry_id as id from entry_amendments where lorebook_id = ${lorebookId} and entry_id in ${E}`)
			)),
			...(await idsOf(
				t.execute(sql`select history_entry_id as id from lorebook_bindings where lorebook_id = ${lorebookId} and id in ${B}`)
			)),
			...(await idsOf(
				t.execute(sql`select history_entry_id as id from character_versions where cast_member_id in ${B}`)
			))
		]
		for (const table of ["attribute_values", "attribute_configs"] as const)
			entryRefs.push(
				...(await idsOf(
					t.execute(sql`
						select history_entry_id as id from ${sql.raw(table)}
						where session_id is null and (
							(owner_kind = 'cast_member' and owner_id in ${B})
							or (owner_kind in ('location', 'session_location') and owner_id in ${E}))`)
				))
			)
		const bindingRefs = await idsOf(
			t.execute(sql`select anchor_binding_id as id from lorebook_entries where lorebook_id = ${lorebookId} and id in ${E}`)
		)
		let grew = false
		for (const id of entryRefs)
			if (rows.entries.has(id) && !entries.has(id)) {
				entries.add(id)
				grew = true
			}
		for (const id of bindingRefs)
			if (rows.bindings.has(id) && !bindings.has(id)) {
				bindings.add(id)
				grew = true
			}
		if (!grew) return { entries, bindings }
	}
}

const emptyMaps = (): IdMaps => {
	const entries = new Map<number, number>()
	return {
		branches: new Map(),
		bindings: new Map(),
		entries,
		historyEntries: entries,
		scenes: new Map(),
		amendments: new Map(),
		spriteSets: new Map(),
		tags: new Map()
	}
}

/**
 * The notes' scene casts: a `scene_characters` row of a scene of N whose member the copy holds names the copy; where the
 * copy is already cast in that scene in that role, the row is deleted (as `foldMembers` does for a folded member).
 */
async function repointSceneCasts(c: FoldContext): Promise<void> {
	const { t, maps } = c
	if (!maps.bindings.size) return
	const SC = schema.sceneCharacters
	const rows = await t
		.select({
			id: SC.id,
			sceneId: SC.sceneId,
			bindingId: SC.bindingId,
			role: SC.role
		})
		.from(SC)
		.innerJoin(schema.scenes, eq(schema.scenes.id, SC.sceneId))
		.where(
			and(
				eq(schema.scenes.lorebookId, c.ownId),
				inArray(SC.bindingId, [...maps.bindings.keys()])
			)
		)
		.orderBy(SC.id)
	for (const row of rows) {
		const to = maps.bindings.get(row.bindingId)
		if (to == null || to === row.bindingId) continue
		const [held] = await t
			.select({ id: SC.id })
			.from(SC)
			.where(
				and(eq(SC.sceneId, row.sceneId), eq(SC.bindingId, to), eq(SC.role, row.role))
			)
			.limit(1)
		if (held) await t.delete(SC).where(eq(SC.id, row.id))
		else await t.update(SC).set({ bindingId: to }).where(eq(SC.id, row.id))
	}
}

/**
 * The notes' own dated rows: an amendment (not held), a character version, and a template stat value or config (no
 * session) of N's book, N's members or N's entries whose `history_entry_id` is a copied entry name its copy. A row the
 * copy inserted already names a copy, which is never a key of the map, so it is left as it is. The versions module
 * holds the one INSERT of versions; this writes only the one column of rows that exist.
 */
async function repointNotesDating(c: FoldContext): Promise<void> {
	const { t, maps, ownId } = c
	if (!maps.entries.size) return
	const A = schema.entryAmendments
	const V = schema.characterVersions
	const members = sql`(select id from lorebook_bindings where lorebook_id = ${ownId})`
	const entries = sql`(select id from lorebook_entries where lorebook_id = ${ownId})`
	for (const [from, to] of maps.entries) {
		if (from === to) continue
		await t
			.update(A)
			.set({ historyEntryId: to })
			.where(
				and(
					eq(A.lorebookId, ownId),
					isNull(A.base),
					eq(A.historyEntryId, from)
				)
			)
		await t
			.update(V)
			.set({ historyEntryId: to })
			.where(and(eq(V.lorebookId, ownId), eq(V.historyEntryId, from)))
		for (const table of [schema.attributeValues, schema.attributeConfigs])
			await t
				.update(table)
				.set({ historyEntryId: to })
				.where(
					and(
						isNull(table.sessionId),
						eq(table.historyEntryId, from),
						sql`((${table.ownerKind} = 'lorebook' and ${table.ownerId} = ${ownId})
							or (${table.ownerKind} = 'cast_member' and ${table.ownerId} in ${members})
							or (${table.ownerKind} = 'location' and ${table.ownerId} in ${entries}))`
					)
				)
	}
}

const SEAT_MEMBER_REF = /^seated-member:(\d+)$/

/**
 * PURE: a `session_changes` payload with every string that is exactly `seated-member:<from>` (a value or an object key, at
 * any depth) naming `<to>` by `members`, and a top-level numeric `entryId` naming its copy by `entries`. Anything else is
 * kept as it is.
 */
function rekeyChangePayload(
	payload: unknown,
	members: ReadonlyMap<number, number>,
	entries: ReadonlyMap<number, number>
): unknown {
	const ref = (text: string): string => {
		const from = SEAT_MEMBER_REF.exec(text)
		const to = from ? members.get(Number(from[1])) : undefined
		return to === undefined ? text : `seated-member:${to}`
	}
	const walk = (value: unknown): unknown => {
		if (typeof value === "string") return ref(value)
		if (Array.isArray(value)) return value.map(walk)
		if (value && typeof value === "object")
			return Object.fromEntries(
				Object.entries(value as Record<string, unknown>).map(([k, v]) => [ref(k), walk(v)])
			)
		return value
	}
	const next = walk(payload)
	if (next && typeof next === "object" && !Array.isArray(next)) {
		const held = (next as Record<string, unknown>).entryId
		const to = typeof held === "number" ? entries.get(held) : undefined
		if (to !== undefined) (next as Record<string, unknown>).entryId = to
	}
	return next
}

/**
 * The session's change records: a `seated-member:<id>` ref in a payload of a copied member, and the `entryId` of a copied
 * entry (the entry a scene summary was saved as), name the copy. Only a row that changes is written.
 */
async function repointSessionChanges(c: FoldContext): Promise<void> {
	const { t, maps, sessionId } = c
	if (!maps.bindings.size && !maps.entries.size) return
	const SCH = schema.sessionChanges
	const rows = await t
		.select({ id: SCH.id, payload: SCH.payload })
		.from(SCH)
		.where(
			and(
				eq(SCH.sessionId, sessionId),
				sql`(${SCH.payload}::text LIKE '%seated-member:%' or ${SCH.payload} ->> 'entryId' is not null)`
			)
		)
		.orderBy(SCH.id)
	for (const row of rows) {
		const next = rekeyChangePayload(row.payload, maps.bindings, maps.entries)
		if (JSON.stringify(next) === JSON.stringify(row.payload)) continue
		await t.update(SCH).set({ payload: next as never }).where(eq(SCH.id, row.id))
	}
}

/** Copy the rows of `rows` this session names into its notes and point everything it and its notes hold at the copies. Runs on the caller's transaction only. */
export async function copyNamedRows(
	t: Db,
	input: { sessionId: number; lorebookId: number; rows: NamedRows }
): Promise<CopyNamedResult> {
	const { sessionId, lorebookId: parentId, rows } = input

	const named = await namesOf(t, parentId, rows, sessionId, { lines: true })
	const subset = await closeSubset(t, parentId, rows, {
		entries: new Set(named.filter((h) => h.kind === "entry").map((h) => h.id)),
		bindings: new Set(named.filter((h) => h.kind === "member").map((h) => h.id))
	})
	if (subset.entries.size === 0 && subset.bindings.size === 0)
		return {
			notesId: null,
			copied: { entries: [], bindings: [] },
			maps: emptyMaps(),
			seatChanges: []
		}

	const { ownBookOf, ownBookFor } = await import("$lib/server/lorebooks/ownBook")
	const notes = (await ownBookOf(t, sessionId)) ?? (await ownBookFor(t, sessionId))
	const ownId = notes.id
	for (const id of [parentId, ownId].sort((a, b) => a - b))
		await t.execute(
			sql`select pg_advisory_xact_lock(hashtext('lorebook-fold'), ${id})`
		)

	// The line the session reads P on, with its session cuts, when it reads P; any other session's notes copy from P's main.
	const [session] = await t
		.select({ lorebookId: schema.sessions.lorebookId })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	const { sessionReadingOf, lineOfReading } = await import("$lib/server/state/reading")
	const reading =
		session?.lorebookId === parentId ? await sessionReadingOf(t, sessionId) : null
	const line = reading ? lineOfReading(reading) : MAIN_LINE

	const { folded, released } = await findFoldedMembers(t, parentId, ownId, subset.bindings)
	const notesNumbers = await notesMemberNumbers(t, folded)
	const preCopy = await snapshotOwn(t, ownId)
	await releaseCards(t, released)
	const { copyLorebookTables } = await import("$lib/server/lorebooks/tableRegistry")
	const maps = await copyLorebookTables(t, parentId, ownId, {
		keepTurnTies: true,
		only: { entries: subset.entries, bindings: subset.bindings, line }
	})
	const copied = {
		entries: [...maps.entries.keys()].sort((a, b) => a - b),
		bindings: [...maps.bindings.keys()].sort((a, b) => a - b)
	}
	const memberCopies = copied.bindings.map((id) => maps.bindings.get(id)!)

	const c: FoldContext = {
		t,
		sessionId,
		parentId,
		ownId,
		maps,
		subset: true,
		preCopy,
		captured: new Set(),
		folded,
		notesNumbers,
		memberRows: { values: [], configs: [], zones: [] },
		lineId: null
	}
	await foldMembers(c)
	await rewriteOwnRows(c)
	await moveSessionRows(c)
	const seatChanges = await repointMembers(c)
	await refileMemberRows(c)
	await carryAncestorOverlays(c)
	await carryOverlays(c)
	await retagNotesMembers(c)
	await dropNotesMembers(c)
	await repointHeldAmendments(c)
	await repointRedlines(c)
	await moveSessionLoreRefs(t, sessionId, maps.entries)
	await repointSceneCasts(c)
	await repointNotesDating(c)
	await repointSessionChanges(c)

	// A copy from a provided lorebook is card-less.
	if (memberCopies.length) {
		const { makeCopyCardless } = await import("$lib/server/lorebooks/starterKits")
		await makeCopyCardless(t, ownId, memberCopies)
	}
	return { notesId: ownId, copied, maps, seatChanges }
}
