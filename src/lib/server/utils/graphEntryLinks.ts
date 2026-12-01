/**
 * The edges that are not the cast graph.
 *
 * `collectGraphLayers` walks outward from the speaker's node and answers "what
 * are this character's ties" — a question an entry endpoint cannot be part of,
 * because a place has no perspective, no visibility to be filtered through and
 * no cast seat. An edge may join two entries, or a character and an entry, and
 * those edges are read here instead: a flat list of the ones with an entry on
 * at least one end, with both ends already named.
 *
 * Two readers. `core:query/relationship-search@1`'s link hop turns an edge
 * touching an entry the lore mechanisms chose this turn into a candidate for
 * the other end — one hop and no more; the hop expands chosen entries, never
 * the entries it just produced. And `core:query/lorebook-entries@1`'s
 * `withLinks` (places plan B2) lists each row's links said from that row
 * (`loreLinkRowsOf`), so a room's ways out in a prompt and the hop read one
 * list by one rule.
 *
 * ## Which edges (finding #151)
 *
 * An edge is a fact of ONE story, so it is read the way the session reads its
 * book (`sessionReadingOf`): on the session's line — shared, or the chain's
 * own, a dated edge (its `history_entry_id`) cut at the session's moment and
 * at its step's fork (`rowsOnReading`, the same rule durable stats take) — and
 * only while it stands (`status` active; a resolved, broken or evolved edge is
 * the story's past). A `secret` edge is one side's private stance and the hop
 * has no side to speak from, so it never carries one. Both ends must be of
 * this book and, when an end is an entry, a live one on the line: a hop to an
 * archived room, or to a sibling fork's, is a hop to nowhere this session is.
 * A cast end is the member as the same reading has them (`membersAsRead`): named
 * as the story calls them by then, and a member hidden by then drops the edge,
 * as a hidden target drops out of the cast's own ties (`graphContextFormatter`).
 *
 * Whether the FAR end may be shown to the speaker (character lore that is not
 * theirs) is the caller's to ask of its own `lorebook_entries` read — the one
 * privacy gate — never re-derived here.
 */

import { and, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm"
import type { LoreLinkRow } from "@serene-pub/contracts"
import * as schema from "$lib/server/db/schema"
import { overlayChainOf, rowsOnReading, sessionReadingOf } from "$lib/server/state/reading"
import {
	MAIN_HEAD,
	entryAt,
	entryOnLineSql,
	entryOverlaysFor
} from "$lib/server/state/entriesOnReading"
import { seesPlace } from "$lib/shared/lorebooks/placeSight"
import { membersAsRead } from "$lib/server/cast/memberAsRead"

/** One end of an edge, named. */
export interface GraphEntryLinkEnd {
	kind: "cast" | "entry"
	id: number
	name: string
}

/** One edge with an entry on at least one end. */
export interface GraphEntryLink {
	/** `narrative_relationships.id` — what a candidate is addressed by. */
	id: number
	/** Read from the `from` end ("leads north to"). */
	relationshipType: string
	/** Read from the `to` end ("leads south to"); null is one way (plan B1). */
	reverseRelationshipType: string | null
	/** The relationship's own name (column `title`); empty is unnamed. */
	name: string
	description: string
	visibility: string
	status: string
	/** When the row last changed, as epoch milliseconds. */
	updatedAt: number
	from: GraphEntryLinkEnd
	to: GraphEntryLinkEnd
}

/**
 * Every entry-touching edge of one session's lorebook.
 *
 * `null` when the session has no lorebook, which is the same answer
 * `graph_relationships` gives and means "there is no graph here" rather than
 * "there is one and it is empty".
 *
 * `opts.edgeReadingOf`: asked once, after the session's own reading is read and
 * given it, for the reading of the attached book to read at in place of the
 * session's own — a speaker with a Memory is told only of the links formed by
 * then (`speakerMemoryReadingOf`). Absent, or answering nothing, the session's
 * reading.
 */
export async function readGraphEntryLinks(
	db: Db,
	sessionId: number,
	opts: {
		edgeReadingOf?: (
			sessionReading: Awaited<ReturnType<typeof sessionReadingOf>>
		) => Promise<Parameters<typeof rowsOnReading>[2] | undefined>
	} = {}
): Promise<GraphEntryLink[] | null> {
	const [session] = await db
		.select({ lorebookId: schema.sessions.lorebookId })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	// 🚧 The union (PLAN-rulesets §26): the attached book on the session's
	// reading, then the session's own notes — at main's head beside an
	// attached book, on the session's reading when it reads them alone — the
	// ways between the notes' places read as the book's do. Null only with
	// neither.
	const { ownBookOf } = await import("$lib/server/lorebooks/ownBook")
	const ownBook = await ownBookOf(db, sessionId)
	if (!session?.lorebookId && !ownBook) return null
	const out: GraphEntryLink[] = []
	let memoryAt: Parameters<typeof rowsOnReading>[2] | undefined
	if (session?.lorebookId) {
		const lorebookId = session.lorebookId
		const own = await sessionReadingOf(db, sessionId)
		memoryAt = await opts.edgeReadingOf?.(own)
		const reading = memoryAt ??
			own ?? {
				lorebookId,
				...MAIN_HEAD
			}
		out.push(...(await bookEntryLinks(db, lorebookId, reading, sessionId)))
	}
	if (ownBook && ownBook.id !== session?.lorebookId) {
		const ownAt = session?.lorebookId
			? { lorebookId: ownBook.id, ...MAIN_HEAD }
			: ((await sessionReadingOf(db, sessionId)) ?? { lorebookId: ownBook.id, ...MAIN_HEAD })
		// Beside an attached lorebook, an end in the lorebook is read on the
		// session's own reading: its line, its moment, its held names.
		const sessionReading = session?.lorebookId
			? (memoryAt ??
				(await sessionReadingOf(db, sessionId)) ?? {
					lorebookId: session.lorebookId,
					...MAIN_HEAD
				})
			: null
		out.push(
			...(await bookEntryLinks(
				db,
				ownBook.id,
				ownAt,
				sessionId,
				session?.lorebookId && sessionReading
					? { lorebookId: session.lorebookId, reading: sessionReading }
					: undefined
			))
		)
	}
	return out
}

/** `readGraphEntryLinks` for one book on one reading. */
async function bookEntryLinks(
	db: Db,
	lorebookId: number,
	reading: Parameters<typeof rowsOnReading>[2],
	sessionId: number,
	/** The own-book pass beside an attached lorebook: that lorebook, and the session's reading of it. */
	attached?: { lorebookId: number; reading: Parameters<typeof rowsOnReading>[2] }
): Promise<GraphEntryLink[]> {
	const r = schema.narrativeRelationships
	const standing = await db
		.select()
		.from(r)
		.where(
			and(
				eq(r.lorebookId, lorebookId),
				or(isNotNull(r.fromEntryId), isNotNull(r.toEntryId)),
				eq(r.status, "active"),
				ne(r.visibility, "secret"),
				isNull(r.knowledgeKind)
			)
		)
	// The line, with the moment and the fork cuts: the same rule durable
	// rows take, by the edge's history entry. A session row (`sessionId`)
	// does not exist on edges, so every one is judged.
	const onLine = await rowsOnReading(db, standing, reading)
	if (onLine.length === 0) return []
	// 🚧 A session's notes overlay a book (PLAN-rulesets §26): a way kept in
	// the notes may end at a place in the book it overlays, so an end in
	// either book is this session's. Any other book is not.
	const [self] = await db
		.select({ overlayOf: schema.lorebooks.overlayOf })
		.from(schema.lorebooks)
		.where(eq(schema.lorebooks.id, lorebookId))
		.limit(1)
	// A branch's member ends are its ancestors' own-book members: the overlay
	// chain's books are this session's too.
	const bookIds = [
		...new Set([
			lorebookId,
			...(self?.overlayOf != null ? [self.overlayOf] : []),
			...(await overlayChainOf(db, sessionId))
		])
	]

	// Both ends, named, in two queries rather than one per end: a book with a
	// hundred roads would otherwise be two hundred reads for a list this long.
	const entryIds = [
		...new Set(
			onLine.flatMap((r) =>
				[r.fromEntryId, r.toEntryId].filter(
					(id): id is number => id != null
				)
			)
		)
	]
	const nodeIds = [
		...new Set(
			onLine.flatMap((r) =>
				[r.fromNodeId, r.toNodeId].filter(
					(id): id is number => id != null
				)
			)
		)
	]
	const [entries, nodes, overlays] = await Promise.all([
		entryIds.length
			? db
					.select({
						id: schema.lorebookEntries.id,
						lorebookId: schema.lorebookEntries.lorebookId,
						title: schema.lorebookEntries.title,
						enabled: schema.lorebookEntries.enabled,
						archived: schema.lorebookEntries.archived
					})
					.from(schema.lorebookEntries)
					.where(
						and(
							inArray(schema.lorebookEntries.id, entryIds),
							// This book or the one its notes overlay, on the
							// line: an end anywhere else is not a place this
							// session's story has.
							inArray(schema.lorebookEntries.lorebookId, bookIds),
							// An end in the attached lorebook is on the line when
							// the session's reading has it so.
							attached
								? or(
										and(
											eq(schema.lorebookEntries.lorebookId, attached.lorebookId),
											entryOnLineSql(attached.reading)
										),
										and(
											ne(schema.lorebookEntries.lorebookId, attached.lorebookId),
											entryOnLineSql(reading)
										)
									)
								: entryOnLineSql(reading)
						)
					)
			: [],
		nodeIds.length
			? db
					.select({ id: schema.lorebookBindings.id })
					.from(schema.lorebookBindings)
					.where(
						and(
							inArray(schema.lorebookBindings.id, nodeIds),
							inArray(schema.lorebookBindings.lorebookId, bookIds)
						)
					)
			: [],
		entryOverlaysFor(db, lorebookId, reading, entryIds)
	])
	// The lorebook's ends are named as the session reads them: the lorebook's
	// amendments on its line, its held amendments included.
	const attachedIds = attached
		? entries.filter((e) => e.lorebookId === attached.lorebookId).map((e) => e.id)
		: []
	const attachedOverlays = attached
		? await entryOverlaysFor(db, attached.lorebookId, attached.reading, attachedIds)
		: new Map()
	// The cast ends as the reading has them: the one character version in force.
	const members = await membersAsRead(
		db,
		nodes.map((n) => n.id),
		{ reading }
	)
	// Each end as the reading sees it: its amended title, and Off/archived
	// as amended by then. An entry end the session does not see — by the
	// one rule its places are seen by (plan A27, `seesPlace`) — drops the edge.
	const entryNames = new Map<number, string>()
	for (const e of entries) {
		const row = { id: e.id, name: e.title ?? "", enabled: e.enabled, archived: e.archived }
		const seen =
			attached && e.lorebookId === attached.lorebookId
				? entryAt(row, attachedOverlays, attached.reading)
				: entryAt(row, overlays, reading)
		if (!seesPlace(seen, "session")) continue
		entryNames.set(e.id, typeof seen.name === "string" ? seen.name : "")
	}
	const nodeNames = new Map<number, string>()
	for (const n of nodes) {
		const seen = members.get(n.id)
		if (!seen || seen.nodeVisibility === "hidden") continue
		nodeNames.set(n.id, seen.shownName)
	}
	const live = (nodeId: number | null, entryId: number | null) =>
		entryId != null ? entryNames.has(entryId) : nodeId != null && nodeNames.has(nodeId)

	const end = (
		nodeId: number | null,
		entryId: number | null
	): GraphEntryLinkEnd =>
		entryId != null
			? {
					kind: "entry",
					id: entryId,
					name: entryNames.get(entryId) ?? ""
				}
			: {
					kind: "cast",
					id: nodeId!,
					name: nodeNames.get(nodeId!) ?? ""
				}

	return onLine
		.filter((r) => live(r.fromNodeId, r.fromEntryId) && live(r.toNodeId, r.toEntryId))
		.map((r) => ({
		id: r.id,
		relationshipType: r.relationshipType,
		reverseRelationshipType: r.reverseRelationshipType,
		name: r.title,
		description: r.description,
		visibility: r.visibility,
		status: r.status,
		updatedAt: r.updatedAt.getTime(),
		from: end(r.fromNodeId, r.fromEntryId),
		to: end(r.toNodeId, r.toEntryId)
	}))
}

/**
 * One entry's lore links, said FROM that entry — what
 * `core:query/lorebook-entries@1` puts on a row as `links` when asked
 * `withLinks` (places plan B2, §6.3), and what `{{locationEntry}}`'s "From
 * here:" block is written from.
 *
 * Only entry↔entry links (a tie to a cast member is not a way out of a room),
 * and only the ones that have a sentence from here: a row drawn from this
 * entry reads by its relationship type; one drawn TO it reads by its reverse
 * type, and without one (one way, inbound) it is left out — it is no way out
 * of here. `links` is `readGraphEntryLinks`' list, so the standing, line,
 * moment and live-ends rules are already applied. `farVisible` is the
 * caller's privacy gate for the far end (the listing's own), absent = all.
 *
 * Ordered by relationship id, so a prompt built from it is stable.
 */
export function loreLinkRowsOf(
	entryId: number,
	links: readonly GraphEntryLink[],
	farVisible: (entryId: number) => boolean = () => true
): LoreLinkRow[] {
	const out: LoreLinkRow[] = []
	for (const link of [...links].sort((a, b) => a.id - b.id)) {
		if (link.from.kind !== "entry" || link.to.kind !== "entry") continue
		const outbound = link.from.id === entryId
		const inbound = link.to.id === entryId
		if (!outbound && !(inbound && link.reverseRelationshipType)) continue
		const far = outbound ? link.to : link.from
		if (!farVisible(far.id)) continue
		const linkType = outbound
			? link.relationshipType
			: link.reverseRelationshipType!
		const back = outbound
			? link.reverseRelationshipType
			: link.relationshipType
		out.push({
			id: link.id,
			to: { entryId: far.id, name: far.name },
			linkType,
			...(back ? { reverseLinkType: back } : {}),
			...(link.name ? { name: link.name } : {}),
			...(link.description ? { description: link.description } : {})
		})
	}
	return out
}
