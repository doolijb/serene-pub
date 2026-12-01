import { CAST_KIND, type PoolItem } from "./poolFilter"
import type { RetoldFlags } from "$lib/shared/lorebooks/retold"
import type { CastMemory } from "$lib/shared/lorebooks/castMemory"
import {
	hasOwnNames,
	memberShownName
} from "$lib/shared/lorebooks/memberIdentity"

/**
 * The cast, as arithmetic.
 *
 * A cast member is someone who exists in the lorebook's world, carded or not —
 * a character, a persona, or a background figure with nothing but a name. The
 * *binding* is the link to a card, which is one fact about a member rather than
 * the member itself, so the row this module builds is named for the person and
 * carries the tag alongside.
 *
 * Character lore is not a section of its own: a member's page lists the lore
 * anchored to them. Which entries those are is the grouping below, kept pure so
 * "whose lore is this?" is answerable without a browser.
 */

/**
 * Which of the three a member is. The kind is read, never stored — and
 * "persona" is not a different binding: it is a character binding whose card
 * the reader has flagged as one of their own personas.
 */
export type CastKind = "character" | "persona" | "background"

/** A cast row as the wire sends it, with whatever card it names resolved. */
export interface CastRow {
	id: number
	/** A background member's own name. Empty on a row that never had one. */
	name?: string | null
	/** The member's own name in this book; null = the card's. */
	ownName?: string | null
	/** The member's own nickname in this book; null = the card's. */
	ownNickname?: string | null
	/** The `{{char:N}}` tag content refers to this member by. */
	binding?: string | null
	aliases?: string[] | null
	/** Identities folded in by a merge; the reader sees one alias list. */
	absorbedAliases?: string[] | null
	summary?: string | null
	nodeState?: string | null
	nodeVisibility?: string | null
	/**
	 * Which of the card's sprite sets they are drawn with. Null = its default.
	 *
	 * ⚠ A NAME, not an id: sets belong to the card, and which card represents
	 * this member is itself amendable, so an id would dangle the moment a
	 * card-swap amendment lands. A name the new card has no set by falls back
	 * to that card's default and is kept as written.
	 */
	spriteSet?: string | null
	/** Sessions and their routines leave this member as it is. */
	castMemberLock?: boolean | null
	/**
	 * The member's own words for the card's fields (retold fields, PLAN
	 * cast-retold-fields). Kept whether or not `retold` says they are read:
	 * switching a field back to the card hides the text, never discards it.
	 */
	description?: string | null
	personality?: string | null
	scenario?: string | null
	firstMessage?: string | null
	alternateGreetings?: string[] | null
	exampleDialogues?: string | null
	/** The member's face (`files.id`), drawn while `retold.face`. */
	faceMediaId?: number | null
	/** Which card fields the member tells in their own words. */
	retold?: RetoldFlags | null
	characterId?: number | null
	/** The cast version these columns are (the one in force at the book's present on main). */
	castVersionId?: number | null
	/** The member's base version (undated, main, no life point): what *From the beginning* saves. */
	baseVersionId?: number | null
	/** The member's base version's Memory: what *From the beginning*'s Memory fold shows. Null when the member has none. */
	baseMemory?: CastMemory | null
	/** That version's own greetings marked for group sessions only. */
	groupOnlyGreetings?: string[] | null
	/** The member's base version, in column names: what they read before their first change. */
	baseColumns?: Sockets.Lorebooks.CastVersionColumns | null
	/** The card version the shown version reads from; null = card-less. */
	cardVersion?: Sockets.Characters.CardVersionSummary | null
	/** That card's current version; null = card-less. */
	cardCurrentVersion?: Sockets.Characters.CardVersionSummary | null
	/** The shown version reads an older version of its card than the current one. */
	behindCard?: boolean
	character?: {
		id?: number | null
		/** Whose card it is (the wire sends the full row). */
		userId?: number | null
		nickname?: string | null
		name?: string | null
		isPersona?: boolean | null
		avatarMediaId?: number | null
		description?: string | null
		personality?: string | null
		scenario?: string | null
		firstMessage?: string | null
		alternateGreetings?: string[] | null
		/** The card's greetings marked for group sessions only. */
		groupOnlyGreetings?: string[] | null
		/** An array on the card (one dialogue each); old cards hold a string. */
		exampleDialogues?: string[] | string | null
	} | null
}

/** One row of the Cast list. */
export interface CastMember {
	id: number
	name: string
	tag: string
	aliases: string[]
	kind: CastKind
	state: string
	visibility: string
	summary: string
	/** Whether a character card is attached. */
	linked: boolean
}

/**
 * A member's face as the Cast board draws it: name, kind and the linked
 * card's avatar URL (absent for a background member or a card with none).
 */
export interface CastFace {
	id: number
	name: string
	kind: CastKind
	src?: string
}

/** An entry that may be anchored to a member. */
export interface AnchoredLore {
	id: number
	lorebookBindingId?: number | null
}

function cardName(row: CastRow): string {
	if (row.characterId) return memberShownName(row, row.character).trim()
	return ""
}

/**
 * One row, as the list reads it.
 *
 * The name falls back to the tag rather than to an empty string: `name` is
 * NOT NULL DEFAULT '' on the table, so a row can carry nothing at all, and a
 * heading nobody can see is a row nobody can click.
 */
export function toCastMember(row: CastRow): CastMember {
	const kind: CastKind = !row.characterId
		? "background"
		: row.character?.isPersona
			? "persona"
			: "character"
	const name =
		cardName(row) || (row.name ?? "").trim() || (row.binding ?? "").trim()
	return {
		id: row.id,
		name: name || "Unnamed",
		tag: row.binding ?? "",
		aliases: [
			...new Set([...(row.aliases ?? []), ...(row.absorbedAliases ?? [])])
		].filter((a) => a.trim().length > 0),
		kind,
		state: row.nodeState || "active",
		visibility: row.nodeVisibility || "normal",
		summary: row.summary ?? "",
		linked: kind !== "background"
	}
}

/** A cast row of Everything, carrying what its row draws. */
export type CastPoolItem = PoolItem & {
	castKind: CastKind
	summary: string
	castMemberLock: boolean
	avatar?: string
}

/**
 * A member as a row of Everything (note 12, 2026-10-02): All lists every
 * kind the book holds, and the people are part of the book.
 *
 * The row only lists and finds them — choosing it opens the Cast board, which
 * is where a member is edited. It is never pinned, off or filed under
 * anything, and it has no keywords to need: a member is reached by name and
 * alias, which search reads from `content`.
 *
 * `cardName` is the card the member reads as at the moment, when an
 * amendment swapped it — the joined `character` is the stored one.
 */
export function castPoolItem(
	row: CastRow & {
		branchId?: number | null
		createdAt?: unknown
		updatedAt?: unknown
	},
	cardName?: string,
	avatar?: string
): CastPoolItem {
	const member = toCastMember(row)
	const timeOf = (value: unknown) => {
		if (!value) return 0
		const ms = new Date(value as string).getTime()
		return Number.isFinite(ms) ? ms : 0
	}
	return {
		key: `cast#${row.id}`,
		id: row.id,
		kind: CAST_KIND,
		// A member's own names win over the card they are drawn with.
		name:
			(row.characterId != null && !hasOwnNames(row) && cardName) ||
			member.name,
		content: [member.summary, ...member.aliases].filter(Boolean).join("\n"),
		keys: [],
		pinned: false,
		off: false,
		archived: false,
		machineWritten: false,
		parentKey: null,
		branchId: row.branchId ?? null,
		order: row.id,
		position: row.id,
		priority: 0,
		createdAt: timeOf(row.createdAt),
		updatedAt: timeOf(row.updatedAt),
		castKind: member.kind,
		summary: member.summary,
		castMemberLock: row.castMemberLock === true,
		avatar
	}
}

export function castMembers(rows: readonly CastRow[]): CastMember[] {
	return rows.map(toCastMember)
}

/**
 * The list, narrowed.
 *
 * Name and aliases, because those are the two ways a reader knows who they are
 * looking for; an empty query returns the cast rather than nobody.
 */
export function filterCast(
	members: readonly CastMember[],
	query: string
): CastMember[] {
	const needle = query.trim().toLowerCase()
	if (!needle) return [...members]
	return members.filter(
		(m) =>
			m.name.toLowerCase().includes(needle) ||
			m.aliases.some((a) => a.toLowerCase().includes(needle))
	)
}

/** Anchored lore, filed under the member it is private to. */
export function loreByMember<T extends AnchoredLore>(
	entries: readonly T[]
): Map<number, T[]> {
	const map = new Map<number, T[]>()
	for (const entry of entries) {
		const id = entry.lorebookBindingId
		if (id == null) continue
		const list = map.get(id) ?? []
		list.push(entry)
		map.set(id, list)
	}
	return map
}

/**
 * Lore anchored to nobody.
 *
 * The narrator reads it and no character does, so it is surfaced rather than
 * dropped: the Cast page is where an author gives it an anchor, or leaves it
 * as the narrator's.
 */
export function unanchoredLore<T extends AnchoredLore>(
	entries: readonly T[]
): T[] {
	return entries.filter((e) => e.lorebookBindingId == null)
}

export interface CastPool<T extends AnchoredLore> {
	/** The members the search left, in the order the wire sent them. */
	members: CastMember[]
	/** Every member's lore, searched or not — the search narrows the list. */
	lore: Map<number, T[]>
	unanchored: T[]
}

/** The Cast section's two columns, in one shape. */
export function castPool<T extends AnchoredLore>(
	rows: readonly CastRow[],
	entries: readonly T[],
	query = ""
): CastPool<T> {
	return {
		members: filterCast(castMembers(rows), query),
		lore: loreByMember(entries),
		unanchored: unanchoredLore(entries)
	}
}
