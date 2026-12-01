/**
 * The open book's data — ONE copy, read by every lens (plan B4; contract E-9,
 * DESIGN-lorebooks-ui-modularity §4).
 *
 * `LorebooksWorkspace` already asks for the whole book when it opens (every
 * entry type, the scenes, the cast, the suggestions and possible duplicates)
 * and hears every reply and cascade about it. A lens reads THIS: it never
 * asks again on mount, keeps no copy of its own that the shell would also
 * have to patch, and never resolves a row privately (a lens drawing raw
 * names beside one drawing resolved ones is the amended-name class).
 *
 * Provided by context, like the relationship store (`relationships.svelte.ts`)
 * it sits beside. Every field is a getter over the shell's state, so a read
 * inside an effect or a `$derived` follows it. The three `refresh` verbs are
 * the cascades the server does not send by itself (a scene list after a
 * build applied, the cast after a member is deleted) — asked through the
 * shell, never by a lens on its own socket.
 *
 * ⚠ Deviation from E-9, recorded in the plan: `cast` is the binding list as
 * the server lists it (every line), with `resolveCast` beside it, rather than
 * pre-resolved rows — the Cast board diffs its edits against the stored rows
 * and resolves on its own line. `allScenes` and the `loaded` probe are added;
 * `links`, `counts` and `decisions` stay props for now (the shell already
 * passes them, and nothing re-fetches them).
 */

import { getContext, setContext } from "svelte"
import type { BindingWithRelations } from "$lib/client/components/lorebookForms/entryManager"
import type { PoolSource } from "./sections/types"
import type { BookLibrary } from "./libraryRows"

/**
 * 🚧 **book access** (NOMENCLATURE §25, lane A3's wire word): how the reader
 * holds the open book — `owner` writes; `shared` (a share) and `admin` read
 * only, so every lens renders and every write verb is hidden or disabled
 * (PLAN-private-messages §6.7). Presentation only: the server refuses a
 * non-owner's write regardless (`assertOwnedBook`).
 */
export type BookAccess = "owner" | "shared" | "admin"

export interface BookData {
	/** The book open, or null on the list of books. */
	readonly lorebookId: number | null
	/** Whose book this is to the reader. */
	readonly bookAccess: BookAccess
	/** `bookAccess !== "owner"`: hide or disable every write verb. */
	readonly readOnly: boolean
	/**
	 * 🚧 The open book's **Timeline** switch (notes over a lorebook answer with
	 * their lorebook's, as the list carries it); true when not known. Every
	 * time control reads this, never the row.
	 */
	readonly timelineEnabled: boolean
	/** The session whose own notes the open book is, or null when it is not a session's notes. */
	readonly sessionId: number | null
	/**
	 * The sessions that read the open book, newest first (the list row's
	 * `readBy`): a session's own notes are read by that session, open or not.
	 */
	readonly readBy: readonly { id: number; name: string | null }[]
	/** The open book's name, or null when it is not known. */
	readonly bookName: string | null
	/** Whose book it is, by name — null when it is the reader's own or not known. */
	readonly ownerName: string | null
	/**
	 * What the open book comes with, in the line its header says: the primer row's sentence or the
	 * provided book's "Comes with …" for a live provided lorebook; null for any other book.
	 */
	readonly providedLine: string | null
	/**
	 * The book's entries by entry type, on the line being read and as of the
	 * moment — the shell's one resolver's rows (amended names, dated
	 * archiving). Archived rows are kept: a lens decides whether it draws them.
	 */
	readonly rows: Readonly<Record<string, PoolSource[]>>
	/** The same entries as stored, on every line — for editors' diffs and dating. */
	readonly rawRows: Readonly<Record<string, PoolSource[]>>
	/** The book's cast (the binding list), as the server lists it. */
	readonly cast: readonly BindingWithRelations[]
	/** Cast rows as they read at the moment, on the line (the shell's resolver). */
	resolveCast<T extends { id: number }>(rows: readonly T[]): T[]
	/** The book's scenes on the line being read. */
	readonly scenes: readonly PoolSource[]
	/** Every scene of the book, every line — what a session's own count reads. */
	readonly allScenes: readonly PoolSource[]
	/** The cast's pending suggestions (Loose ends and the Suggestions panel). */
	readonly suggestions: readonly Sockets.BindingSuggestions.Suggestion[]
	/** Pairs of members that may be one person. */
	readonly duplicates: readonly Sockets.NarrativeGraph.DuplicateCandidates.Candidate[]
	/**
	 * 🚧 The book's rules lists (`entries:types`), in its rules' order — every
	 * one, drawn or not: Everything holds the rows of each.
	 */
	readonly rulesLists: readonly Sockets.Entries.Types.Response["types"][number][]
	/**
	 * The lists the book DRAWS (ruled 2026-10-21): the ones with something
	 * in them, which are the ones the rail lists and New offers.
	 */
	readonly drawnRulesLists: readonly Sockets.Entries.Types.Response["types"][number][]
	/**
	 * 🚧 The book's rules library (`lorebooks:library`, §C ruling 10): the
	 * pieces the library chip shows under the book, read only. Null until it
	 * arrives, and for rules with no library.
	 */
	readonly library: BookLibrary | null
	/**
	 * Whether a list has arrived for the book: an entry type, `"scenes"` or
	 * `"cast"`. Before it has, an empty list means "not yet", not "none".
	 */
	loaded(what: string): boolean
	/** Ask for the scenes again (the server does not re-send them after every write). */
	refreshScenes(): void
	/** Ask for the cast again (a graph delete or merge does not re-send it). */
	refreshCast(): void
	/** Ask for one entry type's rows again. */
	refreshRows(typeId: string): void
}

const KEY = Symbol("lorebookBookData")

export function setBookData(data: BookData): void {
	setContext(KEY, data)
}

/**
 * The workspace's book data. Call during init, from under `LorebooksWorkspace`
 * (or a test fixture that provides one).
 */
export function getBookData(): BookData {
	const data = getContext<BookData | undefined>(KEY)
	if (!data)
		throw new Error(
			"No book data: this lens is mounted outside LorebooksWorkspace."
		)
	return data
}

/**
 * Whether the open book is read-only to this reader — false outside the
 * workspace (a fixture or a component mounted alone), so a component that
 * can be either reads this rather than `getBookData()`. Call during init;
 * the answer is a getter, so read it inside a `$derived`.
 */
export function bookReadOnly(): { readonly value: boolean } {
	const data = getContext<BookData | undefined>(KEY)
	return {
		get value() {
			return !!data?.readOnly
		}
	}
}

/**
 * The sessions that read the open book (`readBy`) — empty outside the
 * workspace. Call during init; the answer is a getter.
 */
export function bookReaders(): {
	readonly value: readonly { id: number; name: string | null }[]
} {
	const data = getContext<BookData | undefined>(KEY)
	return {
		get value() {
			return data?.readBy ?? []
		}
	}
}

/**
 * Whether the open book keeps a timeline — true outside the workspace (a
 * component mounted alone, or in a session page). Call during init; the
 * answer is a getter, so read it inside a `$derived`.
 */
export function bookTimeline(): { readonly value: boolean } {
	const data = getContext<BookData | undefined>(KEY)
	return {
		get value() {
			return data?.timelineEnabled ?? true
		}
	}
}

/**
 * The context map that provides `data`, for `mount(Lens, { context })` — a
 * test mounting one lens without the workspace.
 */
export function bookDataContext(data: BookData): Map<symbol, BookData> {
	return new Map([[KEY, data]])
}

/**
 * A fixed BookData, for a fixture or a test that mounts one lens: the values
 * are read through getters, so a caller holding them in `$state` gets a live
 * one. Every list absent is "not loaded".
 */
export function staticBookData(
	values: () => Partial<{
		lorebookId: number | null
		rows: Record<string, PoolSource[]>
		rawRows: Record<string, PoolSource[]>
		cast: BindingWithRelations[]
		scenes: PoolSource[]
		allScenes: PoolSource[]
		suggestions: Sockets.BindingSuggestions.Suggestion[]
		duplicates: Sockets.NarrativeGraph.DuplicateCandidates.Candidate[]
		rulesLists: Sockets.Entries.Types.Response["types"][number][]
		drawnRulesLists: Sockets.Entries.Types.Response["types"][number][]
		library: BookLibrary | null
		bookAccess: BookAccess
		timelineEnabled: boolean
		sessionId: number | null
		readBy: { id: number; name: string | null }[]
		bookName: string | null
		ownerName: string | null
		providedLine: string | null
	}>,
	verbs: Partial<Pick<BookData, "refreshScenes" | "refreshCast" | "refreshRows">> = {}
): BookData {
	return {
		get lorebookId() {
			return values().lorebookId ?? null
		},
		get bookAccess() {
			return values().bookAccess ?? "owner"
		},
		get readOnly() {
			return (values().bookAccess ?? "owner") !== "owner"
		},
		get timelineEnabled() {
			return values().timelineEnabled ?? true
		},
		get sessionId() {
			return values().sessionId ?? null
		},
		get readBy() {
			return values().readBy ?? []
		},
		get bookName() {
			return values().bookName ?? null
		},
		get ownerName() {
			return values().ownerName ?? null
		},
		get providedLine() {
			return values().providedLine ?? null
		},
		get rows() {
			return values().rows ?? values().rawRows ?? {}
		},
		get rawRows() {
			return values().rawRows ?? {}
		},
		get cast() {
			return values().cast ?? []
		},
		resolveCast: (rows) => [...rows],
		get scenes() {
			return values().scenes ?? values().allScenes ?? []
		},
		get allScenes() {
			return values().allScenes ?? values().scenes ?? []
		},
		get suggestions() {
			return values().suggestions ?? []
		},
		get duplicates() {
			return values().duplicates ?? []
		},
		get rulesLists() {
			return values().rulesLists ?? []
		},
		get drawnRulesLists() {
			return values().drawnRulesLists ?? values().rulesLists ?? []
		},
		get library() {
			return values().library ?? null
		},
		loaded(what) {
			const v = values()
			if (what === "cast") return v.cast !== undefined
			if (what === "scenes")
				return v.allScenes !== undefined || v.scenes !== undefined
			return (v.rawRows ?? {})[what] !== undefined
		},
		refreshScenes: verbs.refreshScenes ?? (() => {}),
		refreshCast: verbs.refreshCast ?? (() => {}),
		refreshRows: verbs.refreshRows ?? (() => {})
	}
}
