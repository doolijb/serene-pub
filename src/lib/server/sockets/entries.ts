/**
 * The `entries:*` namespace — one door for every lorebook entry type.
 *
 * `worldLoreEntries:*`, `characterLoreEntries:*` and `historyEntries:*` were
 * three copies of one file. They differed in six places and agreed everywhere
 * else, and every one of the six is now a question put to the type's own
 * declaration rather than a branch on which namespace was called:
 *
 *   · **which column is the title** — the `title` field role, absent on history
 *   · **which column is the anchor, and under whose policy** — the `anchor`
 *     field role, absent on both world lore and history
 *   · **which fields the row carries, and what they default to** — the declared
 *     `fields` schema
 *   · **what a list is ordered by** — a type declaring an `order` field role has
 *     authored sequence, so its list comes back in `position` order
 *   · **where a new row lands** — appended for an ordered type, first free slot
 *     otherwise
 *   · **whether "the next one" means anything** — `entries:iterateNext` refuses
 *     for a type with no `order` field role
 *
 * ⚠ `typeId` is not decoration on these payloads: **every read and every write
 * is scoped by it**, so a world lore id presented to a history update finds no
 * row rather than being edited through the wrong shape. That is the guard the
 * three separate namespaces got from having three separate tables, kept.
 *
 * Two deliberate unifications, where the three files had drifted apart:
 *
 *  1. **`syncLorebookBindings` runs for every type.** World and character lore
 *     called it on create/update/delete; history never did, so a `{{char:N}}`
 *     token typed into a history entry minted no binding until the next edit of
 *     some *other* entry in the same book. The scan reads content and has never
 *     cared which shape it came out of.
 *  2. **The create/update/delete acks are emitted for every type.** Only
 *     history emitted its own, so the two lore managers had listeners wired to
 *     an event the server never sent.
 */

import {
	sessionTimelineOf,
	timelineOfBook,
	TIMELINE_OFF_SENTENCES
} from "$lib/server/lorebooks/timeline"
import { db } from "$lib/server/db"
import * as schema from "$lib/server/db/schema"
import { primerRowEditProblem, providedBooksReadableBy } from "$lib/server/plugins/providedMarks"
import {
	and,
	asc,
	desc,
	eq,
	gte,
	inArray,
	isNull,
	lte,
	or,
	sql
} from "drizzle-orm"
import type { Handler } from "$lib/shared/events"
import { askerOf, refusable } from "./refusable"
import { registerRedlineHandlers } from "./redlines"
import {
	relistBindings,
	syncLorebookBindings,
	verifyBindingTargetAccess
} from "./lorebooks"
import {
	findOrInsertBinding,
	syncLorebookBindingsForCharacter
} from "$lib/server/utils/characterBindingSync"
import { autoEnqueueLorebook } from "$lib/server/embedding/vectorizationQueue"
import { enqueueLorebookAnnotation } from "$lib/server/annotations/queue"
import {
	declaredFields,
	entryDeclaration,
	entryDeclarations,
	isDeclaredEntryType
} from "$lib/server/entries/declarations"
import { earmarkedBy } from "$lib/server/pipelines/runtime/runRegistry"
import { routineRunOf } from "$lib/server/pipelines/routines/runs"
import { stableStringify } from "$lib/shared/utils/connectionDefaults"
// Imported, never copied: session access is owner-OR-guest and every handler
// that decided that for itself got it wrong in one direction or the other.
import { checkSessionAccess } from "$lib/server/utils/sessionAccess"
import {
	historyDateOfSessionWrite,
	sessionLoreWrite
} from "$lib/server/messages/writes"
// Shared with a dated re-parent (`amendments:*`), which must refuse the same
// parents this does.
import { assertAnchorEntry, assertAnchorInBook } from "$lib/server/utils/anchorEntry"
import { foldRelationshipsUndatedBy } from "$lib/server/utils/relationshipGuards"
import { assertRedateKeepsLines } from "$lib/server/utils/forkHistory"
import { compareDates, dayOnly, formatDate, nextStoryDate, type StoryDate } from "$lib/shared/lorebooks/storyDate"
import { ENTRY_DATE_PARTS, decayRateProblem, type EntryTimeWire } from "$lib/shared/lorebooks/amendments"
import { MAIN_LINE, historyOwnerStep, type Line } from "$lib/shared/lorebooks/lineReading"
import { LOCATION_TYPE_ID, isDerivedEntryTypeId } from "$lib/shared/entries/types"
import {
	bookRulesLists,
	bookRulesListsRead,
	libraryRowOf,
	rulesListRefusal
} from "$lib/server/lorebooks/rulesLists"
import {
	assertDateLands,
	bookCalendarOf,
	clockProblem,
	lockBookCalendar,
	ownerTimeZoneOf,
	sessionStoryNowOf,
	storyNowOf,
	storyToday
} from "$lib/server/state/storyTime"
import {
	assertHistoryDateFree,
	historyEntryOfDate
} from "$lib/server/scenes/historyEntryOfDate"
import {
	BranchRefusal,
	historyEntryDate,
	lineOfBook,
	sessionReadingOf
} from "$lib/server/state/reading"
import { ensureSessionLine } from "$lib/server/lorebooks/sessionLine"
import { activityStore } from "$lib/server/utils/activityStore"
import {
	MAIN_HEAD,
	amendedFieldNames,
	amendmentDeciding,
	entryAt,
	entryOverlaysFor,
	type EntryReading
} from "$lib/server/state/entriesOnReading"
import { splitKeys, type KeyList } from "$lib/server/pipelines/ranking/signals"
import {
	historyDateColumns,
	onLineAtSql,
	onLineSql
} from "$lib/server/state/lineSql"
import {
	beginningProblem,
	takesBeginning,
	DEFAULT_VECTOR_NAME,
	HISTORY_TYPE_ID,
	assertDeclaredFields,
	amendmentPatternLayers,
	assertNoRunawayPatterns,
	touchesPatterns,
	entryInsert,
	inBookOfType,
	mergeFields,
	nextPosition,
	parkingFloor,
	splitUpdate,
	toEntryRow,
	withEverythingFiledUnder,
	sweepLoreEntryRankings,
	type EntryProvenance,
	type EntryTypeId,
	type EntryVector,
	type LorebookEntry
} from "$lib/server/utils/lorebookEntries"
import { deletePlaceStats } from "$lib/server/state/lorebookState"
import { relayToBookReaders } from "$lib/server/sockets/utils/bookReaders"
import {
	LOREBOOK_NOT_FOUND,
	assertOwnedBook,
	assertReadableBook,
	findOwnedBook
} from "$lib/server/utils/ownedBook"

/**
 * A payload's `typeId`, refused if it is not one this build declares.
 *
 * The column is a foreign key into the type registry, so an unknown id would
 * fail at the database anyway — but it would fail as a constraint violation
 * several frames later, and a read would simply return nothing at all. Refusing
 * here is the difference between "History entry not found" and an error naming
 * what was actually wrong.
 */
function assertTypeId(typeId: unknown): EntryTypeId {
	// Declared, not merely well-formed: a derived entry type exists only
	// while its ruleset is registered.
	if (!isDeclaredEntryType(typeId))
		throw new Error(
			`Unknown entry type '${String(typeId)}'. The declared types are ` +
				`${entryDeclarations().map((d) => d.typeId).join(", ")}.`
		)
	return typeId
}

/** `WHERE id = … AND type_id = …` — the scoping every single-row op needs. */
const entryOfType = (id: number, typeId: string) =>
	and(
		eq(schema.lorebookEntries.id, id),
		eq(schema.lorebookEntries.typeId, typeId)
	)

/**
 * ⚠ Two list orders, preserved rather than unified.
 *
 * History has always come back in `position` order — its list is an authored
 * sequence and the manager renders it as one — while the two lore lists came
 * back in `id` order and are re-sorted client-side by whichever key the toolbar
 * picked. The `order` field role is what says which a type is, so this is the
 * declaration answering rather than the namespace; unifying them would be a
 * visible reordering of a list nobody asked to reorder.
 */
const listOrder = (typeId: string) =>
	entryDeclaration(typeId)?.roles.order
		? asc(schema.lorebookEntries.position)
		: asc(schema.lorebookEntries.id)

// 🚧 Provisional copy: the owner has not seen this sentence.
const NO_STORY_DATE_SENTENCE =
	"This story has no date yet. Give this history entry a year, or set the story clock in the lorebook's Book settings first."

/**
 * A person's history entry with no year, on a line with no present: today's
 * date (year, month, day), when today lands on the book's calendar. Null when
 * the line has a present or today does not land — the caller refuses then.
 */
async function todayHistoryDate(
	d: Db,
	userId: number,
	lorebookId: number,
	branchId: number | null
): Promise<{ year: number; month: number; day: number } | null> {
	if (!(await timelineOfBook(d, lorebookId))) return null
	if (await storyNowOf(d, lorebookId, branchId)) return null
	const { year, month, day } = storyToday(await ownerTimeZoneOf(d, userId))
	const date = { year, month: month as number, day: day as number }
	if (clockProblem(date, await bookCalendarOf(d, lorebookId))) return null
	return date
}

/**
 * The default-space vector's model and timestamp per entry — the
 * `loadDefaultVectors` filters, without the `vector` column. `embedding` is
 * always `null` (★P6, 2026-11-13).
 */
async function loadDefaultVectorMarks(
	dbOrTx: any,
	entryIds: number[]
): Promise<Map<number, EntryVector>> {
	const out = new Map<number, EntryVector>()
	if (!entryIds.length) return out
	const rows = await dbOrTx
		.select({
			entryId: schema.lorebookEntryVectors.entryId,
			model: schema.lorebookEntryVectors.model,
			vectorizedAt: schema.lorebookEntryVectors.vectorizedAt
		})
		.from(schema.lorebookEntryVectors)
		.where(
			and(
				inArray(schema.lorebookEntryVectors.entryId, entryIds),
				eq(schema.lorebookEntryVectors.vectorName, DEFAULT_VECTOR_NAME),
				eq(schema.lorebookEntryVectors.chunkIndex, 0)
			)
		)
	for (const r of rows as any[])
		out.set(r.entryId, {
			embedding: null,
			embeddingModel: r.model ?? null,
			vectorizedAt: r.vectorizedAt ?? null
		})
	return out
}

/**
 * Every row of one type in one lorebook, in the wire shape.
 *
 * The vector itself stays off the wire (★P6, 2026-11-13): no client reads it,
 * and it was the whole embedding on every row. The manager still reads
 * `embeddingModel` and `vectorizedAt` off the row to show whether an entry is
 * vectorized, so those stay; `embedding` is `null` on every row.
 *
 * 🚧 Each row carries what a replaced reply wrote on it that stayed (RF fix
 * 4, `keptImprints`): the list's mark and the inspector's note read it.
 */
export async function listEntryRows(
	lorebookId: number,
	typeId: EntryTypeId
): Promise<Array<LorebookEntry & EntryTimeWire & { unfiledSceneCount?: number }>> {
	const rows = await db
		.select()
		.from(schema.lorebookEntries)
		.where(inBookOfType(lorebookId, typeId))
		.orderBy(listOrder(typeId))
	const vectors = await loadDefaultVectorMarks(
		db,
		rows.map((r) => r.id)
	)
	const { keptImprintsByEntry } = await import("$lib/server/lorebooks/imprints")
	const kept = await keptImprintsByEntry(
		db,
		lorebookId,
		rows.map((r) => r.id)
	)
	const unfiled = typeId === HISTORY_TYPE_ID ? await unfiledSceneCounts(lorebookId, rows) : new Map()
	return rows.map((r) => {
		let entry: LorebookEntry & EntryTimeWire & { unfiledSceneCount?: number } = toEntryRow(r, vectors.get(r.id))
		const notes = kept.get(r.id)
		if (notes) entry = { ...entry, keptImprints: notes } as typeof entry
		const count = unfiled.get(r.id)
		return count ? { ...entry, unfiledSceneCount: count } : entry
	})
}

/**
 * How many not-yet-compiled scenes each history entry of a book would take in
 * on a compile: the unfiled scenes whose day's entry is that entry
 * (`unfiledScenesByEntry`, the one reading of the date rule) **that the entry's
 * own line reads** (main's shared scenes and that line's chain). The compile
 * from that line takes exactly these, so a fork's scene never enables Compile
 * on a main entry that will not take it. Once per distinct line among `rows`;
 * an entry on a line that isn't the book's gets no count. Absent at 0.
 */
async function unfiledSceneCounts(
	lorebookId: number,
	rows: ReadonlyArray<{ id: number; branchId: number | null }>
): Promise<Map<number, number>> {
	const { unfiledScenesByEntry } = await import("$lib/server/scenes/unfiledScenesByEntry")
	const entriesByLine = new Map<number | null, number[]>()
	for (const row of rows) {
		const key = row.branchId ?? null
		entriesByLine.set(key, [...(entriesByLine.get(key) ?? []), row.id])
	}
	const counts = new Map<number, number>()
	for (const [branchId, ids] of entriesByLine) {
		let byEntry
		try {
			const line = await lineOfBook(db, lorebookId, branchId)
			byEntry = await unfiledScenesByEntry(db, { lorebookId, line })
		} catch (e) {
			if (e instanceof BranchRefusal) continue
			throw e
		}
		for (const id of ids) {
			const n = byEntry.get(id)?.length
			if (n) counts.set(id, n)
		}
	}
	return counts
}

/**
 * Drop the entry's **content** vector.
 *
 * The legacy update nulled `embedding`/`embeddingModel`/`vectorizedAt` on the
 * row so the vectorizer would pick it up again and RAG would stop matching
 * against a vector of text that no longer exists. Deleting the row is the same
 * statement in the shape the vectors live in now.
 *
 * ⚠ **Scoped to `core:vec/default@1`, and that is the point of a named space.**
 * It used to delete every name an entry had, on the reasoning that the content
 * they were all computed over had changed — true while `default` was the only
 * space, and false the moment a second one exists whose input is *not* the
 * content. `core:vec/entity@1` embeds the entry's **names**, and the whole
 * argument for a separate space is that the two invalidate independently:
 * rewriting a body must not re-embed the names, and renaming must re-embed them
 * without touching the content vector. Its own freshness triple is what decides
 * that, so a blanket delete here would throw away work this statement cannot
 * know had gone stale — and would make every body edit pay for a re-embedding
 * of every name.
 *
 * Behaviour is unchanged for every install that has one: `default` is the only
 * space the vectorizer writes, so this deletes exactly what it deleted before.
 */
async function clearEntryVectors(entryId: number) {
	await db
		.delete(schema.lorebookEntryVectors)
		.where(
			and(
				eq(schema.lorebookEntryVectors.entryId, entryId),
				eq(schema.lorebookEntryVectors.vectorName, DEFAULT_VECTOR_NAME)
			)
		)
}

/**
 * Whether an update CHANGED what the default space embeds.
 *
 * The vectorizer embeds `[title, content]` (history: `[content]`) —
 * `entryEmbedText` in `vectorizationQueue.ts`. Nothing in `fields` is embedded.
 *
 * ⚠ Compared, not merely named. The editor's save re-sends the whole form, so
 * "the payload names `content`" is true of a save that only moved a key — and
 * dropping the vector for that took the entry out of vector retrieval and paid
 * for a second, identical embedding.
 */
export function changesEmbeddedText(
	before: { title?: string | null; content?: string | null },
	after: { title?: string | null; content?: string | null }
): boolean {
	return (
		(before.title ?? "") !== (after.title ?? "") ||
		(before.content ?? "") !== (after.content ?? "")
	)
}

/**
 * 🚧 The keys of a wire-shaped payload that a pipeline run can replace on a
 * stored entry: its name (when the type has a title), its content and its
 * declared typed fields. A mark, a key list, an anchor or a position is never
 * among them. The one list `entries:update`, `amendments:*` and the earmark
 * refusals share.
 */
export function earmarkedKeys(typeId: string, data: Record<string, unknown>): string[] {
	const has = (k: string) => Object.prototype.hasOwnProperty.call(data, k)
	const keys: string[] = []
	if (entryDeclaration(typeId)?.roles.title && has("name")) keys.push("name")
	if (has("content")) keys.push("content")
	for (const field of declaredFields(typeId)) if (has(field)) keys.push(field)
	return keys
}

/**
 * The earmarked keys of a save that differ from the stored row: `name` and
 * `content` as the save leaves them, a typed field by a key-order-independent
 * compare against the stored value (the declared default standing in for an
 * absent key).
 */
function changedEarmarkedKeys(
	stored: Parameters<typeof toEntryRow>[0],
	data: Record<string, unknown>
): string[] {
	const was = toEntryRow(stored) as unknown as Record<string, unknown>
	return earmarkedKeys(stored.typeId, data).filter((key) => {
		if (key === "name" || key === "content") return (was[key] ?? "") !== ((data[key] as string | null) ?? "")
		return stableStringify(was[key] ?? null) !== stableStringify(data[key] ?? null)
	})
}

/**
 * 🚧 The sentence that says a live pipeline run may replace this entry, or
 * null when none earmarks it. Names the routine (or pipeline) and, when the
 * asker may open that session, the session; never a connection, a model or a
 * run id. One function for every refusal and for `entries:earmark`, so they
 * always read alike.
 */
export async function earmarkNotice(entryId: number, askerId: number): Promise<string | null> {
	const [holder] = earmarkedBy("entry", entryId)
	if (!holder) return null
	let routine = routineRunOf(holder.runId)?.shownAs?.name?.trim() || ""
	if (!routine && holder.specId) {
		const [spec] = await db
			.select({ name: schema.pipelineSpecs.name })
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, holder.specId))
			.limit(1)
		routine = spec?.name?.trim() || ""
	}
	if (!routine) routine = holder.kind === "routine" ? "A routine" : "A pipeline"
	let session = ""
	if (holder.sessionId !== undefined && (await checkSessionAccess(holder.sessionId, askerId)).hasAccess) {
		const row = await db.query.sessions.findFirst({
			where: eq(schema.sessions.id, holder.sessionId),
			columns: { name: true }
		})
		session = row?.name?.trim() || ""
	}
	const who = session ? `${routine} in ${session}` : routine
	const { pendingReviewsFor } = await import("$lib/server/pipelines/runtime/reviewGate")
	const waiting = pendingReviewsFor(holder.userId).some((v) => v.specId === holder.specId)
	if (!waiting)
		return `${who} may update this entry when it finishes. Your changes are kept here: save again then.`
	return holder.userId === askerId
		? `${who} is waiting for your review and may update this entry. Your changes are kept here: decide there, then save.`
		: `${who} is waiting for review and may update this entry. Your changes are kept here: save again once it is decided.`
}

/** The entry's earmark sentence, thrown as a refusal when the save changes what a run can replace. */
async function refuseIfEarmarked(
	stored: Parameters<typeof toEntryRow>[0],
	data: Record<string, unknown>,
	askerId: number
): Promise<void> {
	if (!earmarkedBy("entry", stored.id).length) return
	if (!changedEarmarkedKeys(stored, data).length) return
	const notice = await earmarkNotice(stored.id, askerId)
	if (notice) throw new Error(notice)
}

/** The entry plus its lorebook's name and owner, for the ownership checks. */
async function findOwnedEntry(id: number, typeId: string) {
	const [row] = await db
		.select({
			entry: schema.lorebookEntries,
			lorebookName: schema.lorebooks.name,
			lorebookUserId: schema.lorebooks.userId
		})
		.from(schema.lorebookEntries)
		.innerJoin(
			schema.lorebooks,
			eq(schema.lorebooks.id, schema.lorebookEntries.lorebookId)
		)
		.where(entryOfType(id, typeId))
	return row
}

/**
 * The branch an entry is being written on must be a line of ITS book.
 *
 * ⚠ Without this a crafted id files a new entry onto another book's line,
 * where deleting that line would cascade it away. `null` is main and needs no
 * check: main is the absence of a branch, not a row anyone can name.
 */
async function assertEntryBranch(
	branchId: number | null | undefined,
	lorebookId: number
) {
	if (branchId == null) return
	const branch = await db.query.lorebookBranches.findFirst({
		where: (b, { and: a, eq: e }) =>
			a(e(b.id, branchId), e(b.lorebookId, lorebookId)),
		columns: { id: true }
	})
	if (!branch) throw new Error("That branch is not a line of this lorebook.")
}

/**
 * Apply the column half and the merged `fields` half of an update.
 *
 * ⚠ **A payload that names nothing is a real case, not a client bug** — the
 * scoping suites send `{ id, typeId, lorebookId }`, and `lorebookId` is stripped
 * by the relocation guard. The legacy statement always had the three embedding
 * columns to null, so it never met an empty `SET`; this one would, and drizzle
 * refuses one. Re-reading is the honest answer: an update that names no field
 * changes no field.
 */
async function applyEntryUpdate(
	id: number,
	typeId: string,
	columns: Record<string, any>,
	fields: Record<string, unknown>,
	edit: { cause: "save" | "restore"; userId: number },
	dbOrTx: Db = db
) {
	const set = {
		...columns,
		...(Object.keys(fields).length ? { fields: mergeFields(fields) } : {})
	}
	if (!Object.keys(set).length)
		return dbOrTx
			.select()
			.from(schema.lorebookEntries)
			.where(entryOfType(id, typeId))
	const [before] = await dbOrTx
		.select()
		.from(schema.lorebookEntries)
		.where(entryOfType(id, typeId))
	const updated = await dbOrTx
		.update(schema.lorebookEntries)
		.set(set)
		.where(entryOfType(id, typeId))
		.returning()
	// The edit history keeps what the save changed, on the write's own handle.
	if (before && updated[0]) {
		const { recordEntryRedline } = await import("$lib/server/lorebooks/redlines")
		await recordEntryRedline(dbOrTx, {
			before,
			after: updated[0],
			named: [...Object.keys(columns), ...Object.keys(fields).map((k) => "fields." + k)],
			cause: edit.cause,
			by: { userId: edit.userId }
		})
	}
	// A person's edit settles the field's standing imprints at once (pr-6 A3).
	const { markImprintsKept, entryFieldAddress } = await import("$lib/server/lorebooks/imprints")
	await markImprintsKept(dbOrTx, {
		subjectKind: "entry",
		subjectId: id,
		fields: [...Object.keys(columns), ...Object.keys(fields).map(entryFieldAddress)]
	})
	return updated
}

/**
 * Everything a write does after the row lands: bindings, the vectorizer, and
 * the two lists a client is holding.
 *
 * One function because all three namespaces did all of it, in the same order,
 * with one of them quietly skipping the first step.
 */
async function afterWrite(
	socket: any,
	emitToUser: ((event: string, data: any) => void) | undefined,
	lorebookId: number,
	typeId: EntryTypeId,
	lorebookName: string,
	opts: {
		enqueue?: boolean
		/**
		 * The one row this write created or updated. Given, the bindings scan
		 * reads that row alone, and the owner is not re-sent the type's list:
		 * the targeted event already carried the row. A history type keeps
		 * the relist — its rows' unfiled-scene counts depend on the other
		 * rows' dates, which no single-row event can carry.
		 */
		saved?: { content: string | null }
	} = {}
) {
	await syncLorebookBindings({ lorebookId, entry: opts.saved })
	if (opts.enqueue !== false)
		autoEnqueueLorebook(lorebookId, lorebookName, "").catch(console.error)

	/**
	 * Entity annotations, persisted on write (design §13.4).
	 *
	 * After `syncLorebookBindings`, and the order is load-bearing: the
	 * vocabulary this extracts against is built from the bindings, so running it
	 * first would annotate against the names as they were before this write
	 * minted or renamed one.
	 *
	 * **Queued, exactly as the vectorizer above and for the same reason:** a
	 * write should not wait on derived data, and nothing is lost if the pass
	 * does not land — every row carries the triple `(extractorVersion,
	 * sourceHash, gazetteerHash)` and the entity mechanism promotes whatever does not
	 * match to the front of that same queue before it reads. This is the fast
	 * path, not the correctness one.
	 *
	 * It goes on the annotation lane rather than running as a detached
	 * `annotateLorebook` promise so that both halves of *"new and stale content
	 * gets queued automatically"* meet in one place: a write enqueues, a query
	 * promotes, and one loop decides the order.
	 */
	enqueueLorebookAnnotation(lorebookId, lorebookName)

	if (!emitToUser) return
	// The cast, because `syncLorebookBindings` above can have minted a row
	// for a `{{char:N}}` token this write introduced.
	//
	// One event, and it is the namespaced one. An un-namespaced
	// `emitToUser("lorebookBindingList", …)` beside this call is a second
	// copy of the same payload under a name nothing on the client listens
	// for — every client hit of that word is a field name inside
	// `lorebooks:bindingList`. One stood here; it is gone.
	await relistBindings(socket, lorebookId, emitToUser)

	// Lazy for the same reason: exactly one `entries:list` per write, and
	// none at all when no workspace is showing this type.
	if (opts.saved && typeId !== HISTORY_TYPE_ID) {
		// The owner holds the row from the targeted event; the book's readers
		// do not receive that event, so their list is still sent.
		await relayToBookReaders(socket, lorebookId, "entries:list", (readerId) =>
			buildEntriesList(readerId, lorebookId, typeId)
		)
		return
	}
	await relistEntries(socket, lorebookId, typeId, emitToUser)
}

/**
 * A saved row as the list would carry it — vector triple and kept imprints
 * included — so the targeted event can stand in for a re-sent list. A history
 * row's unfiled-scene count is the one list field it leaves out; that type
 * keeps its relist (`afterWrite`).
 */
async function toListRow(
	row: typeof schema.lorebookEntries.$inferSelect
): Promise<LorebookEntry> {
	const vectors = await loadDefaultVectorMarks(db, [row.id])
	const { keptImprintsByEntry } = await import("$lib/server/lorebooks/imprints")
	const kept = (await keptImprintsByEntry(db, row.lorebookId, [row.id])).get(row.id)
	const entry = toEntryRow(row, vectors.get(row.id))
	return kept ? ({ ...entry, keptImprints: kept } as LorebookEntry) : entry
}

/**
 * One type's entries, for one book.
 *
 * Split out of the handler below so the four cascades that re-send this list
 * (`afterWrite`'s three verbs, plus the reorder and the iterate) can hand it
 * to `emitToUser` as a thunk: ONE source of truth for the payload, and the
 * row read behind it is paid only when a workspace is actually showing this
 * type (socket-interest plan, ruling 4).
 *
 * Ownership is re-checked here rather than trusted from the caller, in the
 * same statement that finds the book — this file's rule for every read.
 */
async function buildEntriesList(
	userId: number,
	lorebookId: number,
	typeId: EntryTypeId
): Promise<Sockets.Entries.List.Response> {
	// A read: owner, share recipient or admin (lane A3).
	const book = await assertReadableBook(db, userId, lorebookId)

	return {
		lorebookId,
		typeId,
		entryList: await listEntryRows(lorebookId, typeId)
	}
}

/**
 * The list, re-sent to the caller after a write that changed it.
 *
 * The lazy counterpart of the handler below, and the ONE spelling of this
 * event name for every cascade — exported for the cast merge and delete,
 * which rewrite entries' cast tags (`narrativeGraph.ts`).
 *
 * ⚠ A build that THROWS is logged by `emitToUser` and emits nothing — right
 * for a push the caller's own reply does not depend on, and reachable here
 * only if the book vanished between the write and this refresh.
 */
export async function relistEntries(
	socket: any,
	lorebookId: number,
	typeId: EntryTypeId,
	emitToUser: (event: string, data: any) => void
) {
	const own = await emitToUser("entries:list", () =>
		buildEntriesList(socket.user!.id, lorebookId, typeId)
	)
	// The people the book is shared with, each list built as them (lane A3).
	await relayToBookReaders(socket, lorebookId, "entries:list", (readerId) =>
		buildEntriesList(readerId, lorebookId, typeId)
	)
	return own
}

export const entryListHandler: Handler<
	Sockets.Entries.List.Params,
	Sockets.Entries.List.Response
> = refusable(
	"entries:list",
	async (socket, params: Sockets.Entries.List.Params, emitToUser) => {
		const res = await buildEntriesList(
			socket.user!.id,
			params.lorebookId,
			assertTypeId(params.typeId)
		)
		emitToUser("entries:list", res)
		return res
	},
	"The entries could not be listed."
)

/**
 * 🚧 `entries:types` — the book's rules lists (PLAN-lorebook-kinds §C): each
 * entryable list of the rules the book is told by, with its piece shape and
 * how many library pieces stand behind it. The workspace draws a list only
 * where it has something in it (owner, 2026-10-21).
 */
export const entryTypesHandler: Handler<
	Sockets.Entries.Types.Params,
	Sockets.Entries.Types.Response
> = refusable(
	"entries:types",
	async (socket, params: Sockets.Entries.Types.Params, emitToUser) => {
		await assertReadableBook(db, socket.user!.id, params.lorebookId, {
			isAdmin: !!socket.user?.isAdmin
		})
		const res: Sockets.Entries.Types.Response = {
			lorebookId: params.lorebookId,
			...(await bookRulesListsRead(db, params.lorebookId))
		}
		emitToUser("entries:types", res)
		return res
	},
	"The book's lists could not be read."
)

/**
 * 🚧 `entries:copyFromLibrary` — **Edit a copy** (§C, ruling 10): the server
 * copies one piece of the book's rules library into the book, as an entry of
 * its list stamped with where it came from (`derived_from`), on the line
 * asked. Never trusts a client's piece. Already copied on that line: the copy
 * there is the answer.
 */
export const copyFromLibraryHandler: Handler<
	Sockets.Entries.CopyFromLibrary.Params,
	Sockets.Entries.CopyFromLibrary.Response
> = refusable(
	"entries:copyFromLibrary",
	async (socket, params: Sockets.Entries.CopyFromLibrary.Params, emitToUser) => {
		const userId = socket.user!.id
		const book = await assertOwnedBook(db, userId, params.lorebookId)
		const primerProblem = await primerRowEditProblem(db, book.id)
		if (primerProblem) throw new Error(primerProblem)
		const typeId = assertTypeId(params.typeId)
		const found = await libraryRowOf(db, book.id, typeId, String(params.pieceId ?? ""))
		if (!found)
			throw new Error(
				"That isn't in this book's rules library. Choose something the library lists."
			)
		const branchId = params.branchId ?? null
		const [held] = await db
			.select()
			.from(schema.lorebookEntries)
			.where(
				and(
					eq(schema.lorebookEntries.lorebookId, book.id),
					eq(schema.lorebookEntries.typeId, typeId),
					// What the line reads: main's copy is a branch's too (the
					// workspace hides a piece the line already holds the same way).
					branchId === null
						? isNull(schema.lorebookEntries.branchId)
						: or(
								isNull(schema.lorebookEntries.branchId),
								eq(schema.lorebookEntries.branchId, branchId)
							),
					sql`${schema.lorebookEntries.derivedFrom} ->> 'piece' = ${found.row.id}`
				)
			)
			.limit(1)
		if (held) {
			const res = { entry: toEntryRow(held), copied: false }
			if (emitToUser) emitToUser("entries:copyFromLibrary", res)
			return res
		}
		// The SDK's mapping (`primerDerivedEntries`): the piece is the entry's
		// fields, its name the title, its description the content.
		const piece = found.row.piece as Record<string, unknown>
		const created = await createEntry(
			socket,
			{
				entry: {
					...piece,
					lorebookId: book.id,
					typeId,
					branchId,
					name: typeof piece.name === "string" ? piece.name : found.row.id,
					content: typeof piece.description === "string" ? piece.description : ""
				} as any
			},
			emitToUser,
			{
				derivedFrom: {
					compendium: found.compendium,
					piece: found.row.id,
					version: found.row.version
				}
			}
		)
		const res = { entry: created.entry, copied: true }
		if (emitToUser) emitToUser("entries:copyFromLibrary", res)
		return res
	},
	"That could not be copied into the book."
)

/**
 * Whether an `entries:create` is a summarize review being saved — the one
 * client-sent create that is machine-written (`provenance: "summarizer"`).
 *
 * Decided from the server's own record, never from the payload: the save
 * names its review (`activityId`), and only a `session_summarize` activity of
 * this writer, for this book, still in review counts. Anything else — no id,
 * a stranger's, a finished or a different book's — is a person's row.
 */
function summarizerSave(
	params: Sockets.Entries.Create.Params,
	userId: number,
	lorebookId: number
): {
	provenance?: EntryProvenance
	/** 🚧 pr-6 (B §B-7): the review's messages and run, when its save commits. */
	sources?: { ids: number[]; runId: string | null }
} {
	if (typeof params.activityId !== "string") return {}
	const activity = activityStore.getById(params.activityId)
	if (
		!(
			activity?.kind === "session_summarize" &&
			activity.userId === userId &&
			activity.lorebookId === lorebookId &&
			activity.status === "review"
		)
	)
		return {}
	const ids = activity.pendingResult?.sourceIds ?? []
	return {
		provenance: "summarizer",
		...(ids.length && params.sessionId != null
			? { sources: { ids, runId: activity.pendingResult?.runId ?? null } }
			: {})
	}
}

export const createEntryHandler: Handler<
	Sockets.Entries.Create.Params,
	Sockets.Entries.Create.Response
> = refusable(
	"entries:create",
	(socket, params: Sockets.Entries.Create.Params, emitToUser) =>
		createEntry(socket, params, emitToUser),
	"That entry could not be saved."
)

/**
 * A Beginning that takes hold, judged under the book's lock: the date lands in
 * the book's calendar, and no dated change of this entry (any line, written in
 * the book itself) falls before it. A history entry's one-per-date rule is not
 * asked: two entries may begin on one day.
 */
async function assertBeginningHolds(
	tx: Db,
	lorebookId: number,
	entryId: number | null,
	beginning: StoryDate
): Promise<void> {
	await assertDateLands(tx, lorebookId, beginning)
	if (entryId == null) return
	const a = schema.entryAmendments
	const dated = await tx
		.select({ year: a.year, month: a.month, day: a.day })
		.from(a)
		.where(and(eq(a.entryId, entryId), isNull(a.base), sql`${a.year} is not null`))
	let earliest: StoryDate | null = null
	for (const row of dated) {
		const at: StoryDate = { year: row.year!, month: row.month, day: row.day }
		if (compareDates(dayOnly(at), dayOnly(beginning)) >= 0) continue
		if (!earliest || compareDates(dayOnly(at), dayOnly(earliest)) < 0) earliest = at
	}
	if (!earliest) return
	const calendar = await bookCalendarOf(tx, lorebookId)
	throw new Error(
		`This entry has a change dated ${formatDate(earliest, calendar)}, so it can't begin later, at ` +
			`${formatDate(beginning, calendar)}. Move or delete that change first.`
	)
}

/**
 * The Timeline-off refusal for setting a Beginning. Clearing one (Perpetual)
 * never reaches it.
 */
async function assertTimelineForBeginning(lorebookId: number): Promise<void> {
	if (!(await timelineOfBook(db as unknown as Db, lorebookId)))
		throw new Error(TIMELINE_OFF_SENTENCES.dated)
}

/**
 * The one way an entry is created — `entries:create`, and a copy out of the
 * book's rules library (`entries:copyFromLibrary`), which alone may stamp
 * where the copy came from (`derivedFrom`: the server's answer, never a
 * payload's).
 */
async function createEntry(
	socket: any,
	params: Sockets.Entries.Create.Params,
	emitToUser: ((event: string, data: any) => void) | undefined,
	opts: {
		derivedFrom?: { compendium: string; piece: string; version: string }
	} = {}
): Promise<Sockets.Entries.Create.Response> {
	const userId = socket.user!.id
	const typeId = assertTypeId(params.entry?.typeId)

	// A raw client payload may never set these. A forged
	// vectorizedAt/embedding would make `vectorizationQueue.ts`'s staleness
	// check treat the entry as already current, permanently skipping real
	// embedding; a forged `position` collides with the unique constraint the
	// allocator below exists to respect.
	const {
		id: _id,
		createdAt: _createdAt,
		updatedAt: _updatedAt,
		vectorizedAt: _vectorizedAt,
		embedding: _embedding,
		embeddingModel: _embeddingModel,
		position: _position,
		derivedFrom: _derivedFrom,
		...safeInsert
	} = params.entry as Record<string, any>
	const data: Record<string, any> = { ...safeInsert, typeId }
	if (typeof data.name === "string") data.name = data.name.trim()
	data.content =
		typeof data.content === "string" ? data.content.trim() : ""

	const book = await assertOwnedBook(db, userId, data.lorebookId)
	{
		const primerProblem = await primerRowEditProblem(db, book.id)
		if (primerProblem) throw new Error(primerProblem)
	}
	// A rules list's entry belongs in a book told by those rules (§C).
	{
		const refusal = await rulesListRefusal(db, data.lorebookId, typeId)
		if (refusal) throw new Error(refusal)
	}

	// A session write (plan A12): the row lands where the session reads —
	// its line, decided here and never by the request — and a dated row
	// that brings no date is dated at the session's story now.
	// Dated at the session's story now: dated again inside the transaction
	// when the session's first write forks its line there.
	let datedAtStoryNow = false
	if (params.sessionId != null) {
		const write = await sessionLoreWrite(db, {
			sessionId: params.sessionId,
			userId,
			lorebookId: data.lorebookId
		})
		data.branchId = write.branchId
		// 🚧 A history day is not kept for a book with no timeline.
		if (
			entryDeclaration(typeId)?.roles.order &&
			!(await sessionTimelineOf(db, params.sessionId))
		)
			throw new Error(TIMELINE_OFF_SENTENCES.history)
		datedAtStoryNow = !!entryDeclaration(typeId)?.roles.order && data.year == null
		if (datedAtStoryNow) {
			const date = historyDateOfSessionWrite(
				write,
				await bookCalendarOf(db, data.lorebookId)
			)
			const dated =
				date ??
				(await todayHistoryDate(db, userId, data.lorebookId, write.branchId))
			if (!dated) throw new Error(NO_STORY_DATE_SENTENCE)
			Object.assign(data, dated)
		}
	} else if (entryDeclaration(typeId)?.roles.order && data.year == null) {
		const dated = await todayHistoryDate(
			db,
			userId,
			data.lorebookId,
			data.branchId ?? null
		)
		// 🚧 Provisional copy: the owner has not seen this sentence.
		if (!dated) throw new Error("A history entry needs a year.")
		Object.assign(data, dated)
	}

	// Character lore that names its character (a summarize's save): the
	// cast member it is private to is found, or added, inside the entry's
	// own write below, so a refused write adds no one.
	const castCharacterId = params.lorebookBindingCharacterId ?? null
	if (castCharacterId != null) {
		if (!entryDeclaration(typeId)?.roles.anchor)
			throw new Error(
				"Only character lore is kept for one cast member."
			)
		if (
			!(await verifyBindingTargetAccess(
				{ characterId: castCharacterId },
				userId
			))
		)
			throw new Error(
				"You can't add that character to this book's cast."
			)
		delete data.lorebookBindingId
	}

	if (data.decayRate !== undefined) {
		const problem = decayRateProblem(data.decayRate)
		if (problem) throw new Error(problem)
	}
	const beginsWith =
		takesBeginning(typeId) &&
		ENTRY_DATE_PARTS.some((k) => data[k] !== undefined && data[k] !== null)
	if (beginsWith) {
		if (data.year != null) await assertTimelineForBeginning(data.lorebookId)
		const problem = beginningProblem(data)
		if (problem) throw new Error(problem)
	}

	await assertAnchorInBook(data.lorebookBindingId, data.lorebookId)
	await assertEntryBranch((data as any).branchId, data.lorebookId)
	await assertAnchorEntry(
		data.anchorEntryId,
		data.lorebookId,
		undefined,
		(data as any).branchId ?? null,
		typeId
	)
	// Declared fields are typed; a wrong-typed value is refused here,
	// never stored in jsonb where no column type could refuse it.
	assertDeclaredFields(typeId, data, { whole: true })
	// A regex key that could take unbounded time to match is refused
	// before it can run on anyone's turn (plan S3).
	assertNoRunawayPatterns(data as any, null)
	// Advisory lock scoped to lorebookId — without it, two concurrent
	// creates read the same free position and the second one raises a
	// unique violation, since `position` is unique per (lorebook, type).
	// Same fix, same reason, as resolveOrCreateBinding's already-fixed race
	// — and the same lock, so the cast member a character-lore entry adds
	// is found or inserted under it and commits with the entry.
	const { provenance, sources } = summarizerSave(params, userId, data.lorebookId)
	// A reviewed summary's Save commits (B §B-7): the five checks first, so
	// their sentences reach the person as the save's refusal.
	if (sources) {
		const { checkLoreSources } = await import(
			"$lib/server/pipelines/runtime/loreSources"
		)
		await checkLoreSources(
			db,
			{ sessionId: params.sessionId!, minAge: 0 },
			"save",
			sources.ids.map((id) => ({ id }))
		)
	}
	const { newEntry, member, settled } = await db.transaction(async (tx) => {
		await lockBookCalendar(tx, data.lorebookId)
		// The session's first write forks its own line here, inside the write's
		// transaction and after every check before it, so a refused write forks nothing.
		if (params.sessionId != null) {
			const rode = data.branchId ?? null
			await ensureSessionLine(tx, params.sessionId, userId)
			data.branchId = (await sessionReadingOf(tx, params.sessionId))?.branchId ?? null
			// Forked just now: what was checked on the line it rode is checked
			// on its own line (the fork is the book's, so the branch check holds),
			// and a row dated at story now takes the new line's story now.
			if (data.branchId !== rode) {
				await assertAnchorEntry(
					data.anchorEntryId,
					data.lorebookId,
					undefined,
					data.branchId,
					typeId,
					tx
				)
				if (datedAtStoryNow) {
					const date = historyDateOfSessionWrite(
						{ storyNow: await sessionStoryNowOf(tx, params.sessionId) },
						await bookCalendarOf(tx, data.lorebookId)
					)
					const dated =
						date ??
						(await todayHistoryDate(tx, userId, data.lorebookId, data.branchId))
					if (!dated) throw new Error(NO_STORY_DATE_SENTENCE)
					Object.assign(data, dated)
				}
			}
		}
		// A dated entry's date must land in the book's calendar, once it
		// declares one (DESIGN-story-time §0: validated at entry, so the
		// preflight list can never refill) — under the lock, so a calendar
		// is never declared between this check and the row (A18(d)).
		let dayEntry: typeof schema.lorebookEntries.$inferSelect | null = null
		if (beginsWith)
			await assertBeginningHolds(tx, data.lorebookId, null, {
				year: Number(data.year),
				month: data.month ?? null,
				day: data.day ?? null
			})
		if (entryDeclaration(typeId)?.roles.order && data.year != null) {
			const date: StoryDate = {
				year: Number(data.year),
				month: data.month ?? null,
				day: data.day ?? null
			}
			await assertDateLands(tx, data.lorebookId, date)
			// ★H1/★H2 (owner, 2026-11-10): a blank session write is the "entry
			// of this day" path — it finds the day's entry (or makes an empty
			// one on the owning line) and answers it. It carries no cast member
			// and no sources, so nothing else needs writing to the row; a write
			// that does carry either takes the plain path below.
			if (
				params.sessionId != null &&
				data.content === "" &&
				castCharacterId == null &&
				!sources
			) {
				const found = await historyEntryOfDate(
					tx,
					{
						lorebookId: data.lorebookId,
						branchId: data.branchId ?? null,
						date
					},
					{ create: true }
				)
				;[dayEntry] = await tx
					.select()
					.from(schema.lorebookEntries)
					.where(eq(schema.lorebookEntries.id, found.historyEntryId))
			} else {
				// A person's create, or a session write that carries content,
				// onto a taken date is refused. 🚧 A session's text is not
				// appended to the day's entry: nothing here records it as an
				// imprinted change a retake could take back (open ★).
				await assertHistoryDateFree(tx, {
					lorebookId: data.lorebookId,
					branchId: data.branchId ?? null,
					date
				})
			}
		}
		if (dayEntry)
			return {
				newEntry: dayEntry,
				member: null,
				settled: undefined
			}
		const member =
			castCharacterId != null
				? await findOrInsertBinding(
						tx,
						data.lorebookId,
						castCharacterId
					)
				: null
		// Only a card deleted since the access check above answers null.
		if (castCharacterId != null && !member)
			throw new Error("You can't add that character to this book's cast.")
		const [newEntry] = await tx
			.insert(schema.lorebookEntries)
			.values({
				...entryInsert({
					...(data as any),
					...(member ? { lorebookBindingId: member.row.id } : {}),
					position: await allocatePosition(
						tx,
						data.lorebookId,
						typeId
					)
				}, { provenance }),
				...(opts.derivedFrom ? { derivedFrom: opts.derivedFrom } : {})
			})
			.returning()
		let settled:
			| Awaited<ReturnType<typeof import("$lib/server/sessions/settle").settleThrough>>
			| undefined
		if (sources) {
			const { recordLoreSources } = await import(
				"$lib/server/pipelines/runtime/loreSources"
			)
			const { settleThrough } = await import("$lib/server/sessions/settle")
			await recordLoreSources(tx, {
				sessionId: params.sessionId!,
				runId: sources.runId,
				lorebookId: data.lorebookId,
				subjectKind: "entry",
				subjectId: newEntry.id,
				ids: sources.ids
			})
			// A lore write has no channel of its own: each lane settles through its own newest source line.
			settled = await settleThrough(tx, params.sessionId!, { sources: sources.ids }, { userId })
		}
		return { newEntry, member, settled }
	})
	if (settled) {
		const { announceHistorySettled } = await import("$lib/server/sessions/settle")
		await announceHistorySettled(db, {
			sessionId: params.sessionId!,
			userId,
			...settled,
			io: socket?.io
		})
	}
	// A member added here is named from the card, and the cast list
	// re-sent, as `lorebooks:createBinding` does for one added there.
	if (member?.created) {
		await syncLorebookBindingsForCharacter(castCharacterId!, db, {
			lorebookId: newEntry.lorebookId
		})
		if (emitToUser)
			await relistBindings(socket, newEntry.lorebookId, emitToUser)
	}

	const entry = toEntryRow(newEntry)
	if (emitToUser)
		emitToUser("entries:create", { entry: await toListRow(newEntry) })
	await afterWrite(
		socket,
		emitToUser,
		newEntry.lorebookId,
		typeId,
		book.name,
		{ saved: newEntry }
	)

	return { entry }
}

/**
 * Where a new row of this type lands.
 *
 * ⚠ Two allocators, preserved rather than unified. A type with an `order` field
 * role
 * has an authored sequence, so a new row is **appended** past the last one; one
 * without takes the **first free slot**, which is what reuses the hole a delete
 * left. Unifying them would drop a new dated entry into the middle of the list
 * after any deletion.
 */
async function allocatePosition(
	tx: Db,
	lorebookId: number,
	typeId: EntryTypeId
): Promise<number> {
	if (!entryDeclaration(typeId)?.roles.order)
		return nextPosition(tx, lorebookId, typeId)
	const [last] = await tx
		.select({ position: schema.lorebookEntries.position })
		.from(schema.lorebookEntries)
		.where(inBookOfType(lorebookId, typeId))
		.orderBy(desc(schema.lorebookEntries.position))
		.limit(1)
	return (last?.position ?? -1) + 1
}

/**
 * One person's save of an entry's form: `entries:update`'s whole body, and
 * what Restore of an edit-history row calls (cause `restore`), so a restore
 * keeps every check a save keeps.
 */
export async function saveEntry(
	socket: any,
	params: Sockets.Entries.Update.Params,
	emitToUser: ((event: string, data: any) => void) | undefined,
	cause: "save" | "restore"
): Promise<Sockets.Entries.Update.Response> {
		const userId = socket.user!.id
		const typeId = assertTypeId(params.entry?.typeId)

		const existing = await findOwnedEntry(params.entry.id, typeId)
		if (!existing || existing.lorebookUserId !== userId)
			throw new Error("Entry not found or access denied.")
		const primerProblem = await primerRowEditProblem(db, existing.entry.lorebookId)
		if (primerProblem) throw new Error(primerProblem)

		// `lorebookId` is deliberately excluded — ownership is verified against
		// the entry's *current* lorebook above, so a client-supplied replacement
		// would let a user relocate their own entry into a lorebook they do not
		// own with no re-validation. `position` is excluded too: the real
		// reorder UI goes through the separately IDOR-checked updatePositions
		// batch handler, and this singular update must not let a raw client set
		// an arbitrary or colliding value.
		const {
			id: _id,
			typeId: _typeId,
			lorebookId: _lorebookId,
			createdAt: _createdAt,
			updatedAt: _updatedAt,
			vectorizedAt: _vectorizedAt,
			embedding: _embedding,
			embeddingModel: _embeddingModel,
			position: _position,
			...updateData
		} = params.entry as Record<string, any>

		// Trimmed — unless trimming is the only change, and then the stored
		// text stays exactly as it is. An import keeps a card's text verbatim,
		// edge whitespace included, and the editor trims what it sends back: a
		// save that only added a key would otherwise rewrite the title and the
		// content, change the embedded text, and pay for an embedding.
		for (const [key, stored] of [
			["name", existing.entry.title],
			["content", existing.entry.content]
		] as const) {
			if (typeof updateData[key] !== "string") continue
			const trimmed = updateData[key].trim()
			if (trimmed === (stored ?? "").trim()) delete updateData[key]
			else updateData[key] = trimmed
		}

		// Client-supplied, and this path can also *change* which binding an
		// entry is anchored to — so the same cross-lorebook check as on create.
		if (
			Object.prototype.hasOwnProperty.call(
				updateData,
				"lorebookBindingId"
			)
		)
			await assertAnchorInBook(
				updateData.lorebookBindingId,
				existing.entry.lorebookId
			)

		assertDeclaredFields(typeId, updateData)
		// Judged against the stored row and its amendments: only a pattern
		// this save brings into some reading of the entry is refused (plan
		// S3; see `assertNoRunawayPatterns`).
		if (touchesPatterns(updateData))
			assertNoRunawayPatterns(updateData, existing.entry, {
				overlays: [
					...(await amendmentPatternLayers(db, existing.entry.id)).values()
				]
			})
		const reparents = Object.prototype.hasOwnProperty.call(
			updateData,
			"anchorEntryId"
		)

		// A moved date must land in the book's calendar (see create). The
		// parts not being changed are the stored ones.
		let movedDate: StoryDate | null = null
		if (
			entryDeclaration(typeId)?.roles.order &&
			ENTRY_DATE_PARTS.some((k) =>
				Object.prototype.hasOwnProperty.call(updateData, k)
			)
		) {
			const was = toEntryRow(existing.entry) as Record<string, any>
			const pick = (k: string) =>
				Object.prototype.hasOwnProperty.call(updateData, k)
					? updateData[k]
					: was[k]
			if (pick("year") != null)
				movedDate = {
					year: Number(pick("year")),
					month: pick("month") ?? null,
					day: pick("day") ?? null
				}
		}

		if (Object.prototype.hasOwnProperty.call(updateData, "decayRate")) {
			const problem = decayRateProblem(updateData.decayRate)
			if (problem) throw new Error(problem)
		}

		// A Beginning that moves to a date different from the stored one. The
		// parts not sent are the stored ones; clearing all three is always allowed.
		let beginningMove: StoryDate | null = null
		let beginningWas: StoryDate | null = null
		if (
			takesBeginning(typeId) &&
			ENTRY_DATE_PARTS.some((k) => Object.prototype.hasOwnProperty.call(updateData, k))
		) {
			const was = toEntryRow(existing.entry) as Record<string, any>
			const merged = Object.fromEntries(
				ENTRY_DATE_PARTS.map((k) => [
					k,
					Object.prototype.hasOwnProperty.call(updateData, k) ? updateData[k] : was[k]
				])
			)
			const problem = beginningProblem(merged)
			if (problem) throw new Error(problem)
			if (merged.year != null) {
				const next: StoryDate = { year: merged.year, month: merged.month ?? null, day: merged.day ?? null }
				beginningWas = was.year != null ? { year: was.year, month: was.month, day: was.day } : null
				if (!beginningWas || compareDates(dayOnly(beginningWas), dayOnly(next)) !== 0) {
					await assertTimelineForBeginning(existing.entry.lorebookId)
					beginningMove = next
				}
			}
		}

		// ⚠ `fields` is merged, never replaced: `graphed` and `isCompleted` are
		// machine-written by the graph builder and the summarizer concurrently
		// with a user editing `content`, and a whole-object jsonb write from
		// either side clobbers the other.
		// A run that was shown this entry may replace its text: a save that
		// changes the name, the content or a typed field waits (see
		// `earmarkNotice`). Asked last, so no other check's await sits between
		// this answer and the write.
		await refuseIfEarmarked(existing.entry, updateData, userId)

		const { columns, fields } = splitUpdate(typeId, updateData)
		// The re-parent. Same book, real row, not itself, no walk back to
		// itself, and never under another line's own entry — checked here
		// rather than trusted, because the tree the workspace draws is this
		// column and nothing else. Serialised with the book's other writes
		// (the create's advisory lock): two concurrent re-parents each
		// passing the walk alone could otherwise close a cycle together. A
		// moved date is checked under the same lock, so a calendar is never
		// declared between its check and the row (A18(d)), nor re-dated past
		// where a line whose rows use it reads it (`assertRedateKeepsLines`).
		const locked = reparents || movedDate !== null || beginningMove !== null
		const [updatedRow] = locked
			? await db.transaction(async (tx) => {
					await lockBookCalendar(tx, existing.entry.lorebookId)
					if (beginningMove) {
						await assertBeginningHolds(
							tx,
							existing.entry.lorebookId,
							params.entry.id,
							beginningMove
						)
						// A first Beginning too: a line forked earlier may link to
						// the entry it read while it was perpetual.
						await assertRedateKeepsLines(tx, params.entry.id, beginningMove)
					}
					if (movedDate) {
						await assertDateLands(tx, existing.entry.lorebookId, movedDate)
						// A re-date onto a taken day is refused; a save that resends the
						// stored date is never (a doubled date must stay editable).
						const stored = historyEntryDate(existing.entry.fields)
						if (
							!stored ||
							compareDates(dayOnly(stored), dayOnly(movedDate)) !== 0
						)
							await assertHistoryDateFree(tx, {
								lorebookId: existing.entry.lorebookId,
								branchId: existing.entry.branchId ?? null,
								date: movedDate,
								exceptId: params.entry.id
							})
						await assertRedateKeepsLines(tx, params.entry.id, movedDate)
					}
					if (reparents)
						await assertAnchorEntry(
							updateData.anchorEntryId,
							existing.entry.lorebookId,
							params.entry.id,
							existing.entry.branchId ?? null,
							existing.entry.typeId,
							tx
						)
					return applyEntryUpdate(
						params.entry.id,
						typeId,
						columns,
						fields,
						{ cause, userId },
						tx
					)
				})
			: await db.transaction((tx) =>
					applyEntryUpdate(params.entry.id, typeId, columns, fields, { cause, userId }, tx)
				)
		// The content vector goes stale only when what it embeds changed —
		// the title and the content (the type's `embedText` role). An
		// archive toggle, a re-parent, a date or a mark embeds nothing new,
		// and dropping the vector for one would take the entry out of vector
		// retrieval until the queue caught up. The queue judges the same
		// thing by hash (`entryNeedsEmbedding`); this only stops retrieval
		// matching the replaced text in the meantime.
		if (updatedRow && changesEmbeddedText(existing.entry, updatedRow))
			await clearEntryVectors(params.entry.id)

		const entry = toEntryRow(updatedRow)
		if (emitToUser)
			emitToUser("entries:update", {
				entry: await toListRow(updatedRow),
				...askerOf(params)
			})
		await afterWrite(
			socket,
			emitToUser,
			existing.entry.lorebookId,
			typeId,
			existing.lorebookName ?? "",
			{ saved: updatedRow }
		)

		return { entry, ...askerOf(params) }
}

export const updateEntryHandler: Handler<
	Sockets.Entries.Update.Params,
	Sockets.Entries.Update.Response
> = refusable(
	"entries:update",
	(socket, params: Sockets.Entries.Update.Params, emitToUser) =>
		saveEntry(socket, params, emitToUser, "save"),
	"That entry could not be saved.",
	undefined,
	askerOf
)

/**
 * An entry's two marks — **Off** (`enabled`) and **Pin** (`constant`) — and
 * nothing else (L1, R58). For the book's owner or an admin. Never touches
 * the vectors: a mark changes whether retrieval may use the entry, not what
 * it says, so it forces no re-embed (neither does `entries:update`, unless
 * the title or the content changed). Writes the base row only (undated, on
 * main); a dated or per-branch mark is an entry amendment (see
 * `offWindowAmendments`).
 *
 * Answers with the marks as the asking session reads the entry (plan A14):
 * a dated amendment that sets a mark decides it from its date on, so a
 * base write it overrides changes nothing there — and the reply says which
 * amendment wins (`heldBy`), as the entry editor's base save does. Because
 * the answer depends on who asked, every answer — the reply and the
 * refusal — carries the ask's `request` token back: the reply reaches every
 * tab of the person, and only the token tells an ask its own answer.
 */
export const entrySetMarksHandler: Handler<
	Sockets.Entries.SetMarks.Params,
	Sockets.Entries.SetMarks.Response
> = refusable(
	"entries:setMarks",
	async (socket, params: Sockets.Entries.SetMarks.Params, emitToUser) => {
		const userId = socket.user!.id
		// The ask's token rides on every answer, so the ask it settles is its own.
		const token = typeof params.request === "string" ? { request: params.request } : {}
		const refuse = (error: string) => {
			const res = { entryId: params.entryId, ...token, error }
			if (emitToUser) emitToUser("entries:setMarks:error", res)
			return res
		}
		const [found] = await db
			.select({
				entry: schema.lorebookEntries,
				lorebookUserId: schema.lorebooks.userId,
				lorebookSessionId: schema.lorebooks.sessionId
			})
			.from(schema.lorebookEntries)
			.innerJoin(
				schema.lorebooks,
				eq(schema.lorebooks.id, schema.lorebookEntries.lorebookId)
			)
			.where(eq(schema.lorebookEntries.id, params.entryId))
			.limit(1)
		if (!found) return refuse("Entry not found or access denied.")
		// A session's notes are its owner's alone (G2, G6): no administrator exception.
		if (found.lorebookSessionId != null) {
			const { ownBookAccessFor } = await import("$lib/server/lorebooks/ownBook")
			if (!(await ownBookAccessFor(db, found.entry.lorebookId, userId)))
				return refuse("Entry not found or access denied.")
		} else if (found.lorebookUserId !== userId && !socket.user?.isAdmin)
			return refuse("Entry not found or access denied.")
		{
			const primerProblem = await primerRowEditProblem(db, found.entry.lorebookId)
			if (primerProblem) return refuse(primerProblem)
		}
		const patch: { enabled?: boolean; constant?: boolean; entryLock?: boolean } = {}
		if (typeof params.off === "boolean") patch.enabled = !params.off
		if (typeof params.pinned === "boolean") patch.constant = params.pinned
		if (typeof params.locked === "boolean") patch.entryLock = params.locked
		if (!Object.keys(patch).length) return refuse("Say which mark: off, pinned, locked, or more than one.")
		// Where the reply reads the entry: the asking session's line at its
		// clock, else main at its head (every main amendment has happened).
		let reading: EntryReading = MAIN_HEAD
		if (params.sessionId != null) {
			const access = await checkSessionAccess(params.sessionId, userId)
			if (!access.hasAccess) return refuse("Session not found.")
			const read = await sessionReadingOf(db, params.sessionId)
			if (read?.lorebookId === found.entry.lorebookId) reading = read
		}
		const [updated] = await db
			.update(schema.lorebookEntries)
			.set(patch)
			.where(eq(schema.lorebookEntries.id, params.entryId))
			.returning()
		const entry = toEntryRow(updated)
		// The row everybody already listens for, so an open list updates.
		if (emitToUser) emitToUser("entries:update", { entry })
		const overlays = await entryOverlaysFor(db, updated.lorebookId, reading, [updated.id])
		const seen = entryAt(
			{ id: updated.id, enabled: updated.enabled, constant: updated.constant },
			overlays,
			reading
		)
		let heldBy: Sockets.Entries.SetMarks.Response["heldBy"]
		for (const field of ["enabled", "constant"] as const) {
			if (heldBy || patch[field] === undefined || seen[field] === patch[field]) continue
			const wins = amendmentDeciding(overlays, updated.id, field, reading)
			// A held amendment is this session's own change, undated; no date names it.
			if (!wins || wins.held || wins.year == null) continue
			const date = { year: wins.year, month: wins.month ?? null, day: wins.day ?? null }
			heldBy = {
				field,
				date,
				label: formatDate(date, await bookCalendarOf(db, updated.lorebookId)),
				amendmentId: wins.id
			}
		}
		const res: Sockets.Entries.SetMarks.Response = {
			entryId: params.entryId,
			// Whose book: a page tells its widgets of a mark only in its own
			// session's book (`hearLoreMarked`).
			lorebookId: updated.lorebookId,
			off: seen.enabled === false,
			pinned: seen.constant === true,
			locked: updated.entryLock,
			...(heldBy ? { heldBy } : {}),
			...token
		}
		if (emitToUser) emitToUser("entries:setMarks", res)
		return res
	},
	"The entry's marks could not be saved.",
	undefined,
	// The refusal names the entry and the ask's token, as the ones it words
	// itself above do.
	(params) => {
		const p = params as { entryId?: unknown; request?: unknown } | null
		return { entryId: p?.entryId, ...(typeof p?.request === "string" ? { request: p.request } : {}) }
	}
)

/**
 * The entry-management widget's one read (L1, R58): the session's book's
 * entries with what this session's rankings made of each, off the rollup
 * (`ranking_subject_stats`) — searched by title and keys, sorted, filtered,
 * paged, in one query. Archived entries are out, as they are out of
 * retrieval. For the book's owner and admins; anyone else is told whose it
 * is (`ownerOnly`) and shown nothing.
 */
export const entrySessionEntriesHandler: Handler<
	Sockets.Entries.SessionEntries.Params,
	Sockets.Entries.SessionEntries.Response
> = refusable(
	"entries:sessionEntries",
	async (socket, params: Sockets.Entries.SessionEntries.Params, emitToUser) => {
		const userId = socket.user!.id
		const answer = (part: Sockets.Entries.SessionEntries.Response) => {
			const res = params.request ? { ...part, request: params.request } : part
			if (emitToUser) emitToUser("entries:sessionEntries", res)
			return res
		}
		const base = { sessionId: params.sessionId, rows: [], total: 0 }
		const access = await checkSessionAccess(params.sessionId, userId)
		if (!access.hasAccess)
			return answer({ ...base, error: "Session not found." })
		const [session] = await db
			.select({ lorebookId: schema.sessions.lorebookId })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, params.sessionId))
			.limit(1)
		// 🚧 pr-6 (B §B-3): a session that reads no book reads its own.
		const { ownBookOf } = await import("$lib/server/lorebooks/ownBook")
		const sessionBookId = session
			? (session.lorebookId ?? (await ownBookOf(db, params.sessionId))?.id ?? null)
			: null
		if (sessionBookId == null) return answer({ ...base, lorebookId: null })
		const [book] = await db
			.select({ userId: schema.lorebooks.userId, name: schema.lorebooks.name })
			.from(schema.lorebooks)
			.where(eq(schema.lorebooks.id, sessionBookId))
			.limit(1)
		if (!book) return answer({ ...base, lorebookId: null })
		// The own book is the session owner's alone (G2): a guest is told so.
		if (session?.lorebookId == null) {
			const { ownBookAccessFor } = await import("$lib/server/lorebooks/ownBook")
			if (!(await ownBookAccessFor(db, sessionBookId, userId)))
				return answer({ ...base, lorebookId: sessionBookId, ownerOnly: true })
		}
		if (
			session?.lorebookId != null &&
			book.userId !== userId &&
			!socket.user?.isAdmin &&
			!(await providedBooksReadableBy(db, userId, [sessionBookId])).has(sessionBookId)
		)
			return answer({ ...base, lorebookId: sessionBookId, ownerOnly: true })

		const limit = Math.min(Math.max(params.limit ?? 50, 1), 200)
		let offset = Math.max(params.offset ?? 0, 0)
		const words = (params.query ?? "").trim()
		// A search is a substring, never a pattern: `%` and `_` are literal.
		const q = words.replace(/[\\%_]/g, (c) => `\\${c}`)
		const e = schema.lorebookEntries
		const st = schema.rankingSubjectStats
		const stats = and(
			eq(st.sessionId, params.sessionId),
			eq(st.subjectKind, "lore-entry"),
			sql`${st.subjectId} = ${e.id}::text`
		)
		// The session's reading (ruling 15): its line — with the ancestor
		// chain and every fork cut — and its story clock. A fork's own rows
		// are not another fork's, and a history entry dated past the clock
		// has not happened yet in this session. The same rule retrieval
		// applies (`onLineAtSql`), so what is listed is what can fire.
		const reading = await sessionReadingOf(db, params.sessionId)
		const at = reading ?? MAIN_HEAD
		/**
		 * Each entry as the session reads it (plan A14): its name, keys and
		 * marks with the line's amendments applied by the session's clock —
		 * what the widget shows, and so what it searches, filters and sorts
		 * by. A narrowing an amendment can move (archived: in or out; the
		 * search: the name and the keys; Pinned: the pin; Off: on and off;
		 * the name sort) is asked of the resolved entry once one of the
		 * line's amendments sets its field, and the paging then counts what
		 * survived; otherwise it stays in SQL, and so does the paging.
		 */
		// 🚧 One entry's reading (Teach it's buttons): only these entries, and
		// only their amendments.
		const entryIds = Array.isArray(params.entryIds)
			? params.entryIds.filter((id): id is number => Number.isInteger(id))
			: []
		const overlays = await entryOverlaysFor(
			db,
			sessionBookId,
			at,
			entryIds.length ? entryIds : undefined
		)
		const amended = amendedFieldNames(overlays)
		const byName = !["lastRead", "timesRead", "rank"].includes(params.sort ?? "")
		const moved = {
			archived: amended.has("archived"),
			search: !!words && (amended.has("name") || amended.has("keys")),
			pinned: params.filter === "pinned" && amended.has("constant"),
			off: params.filter === "off" && amended.has("enabled"),
			byName: byName && amended.has("name")
		}
		const resolvedPaging =
			moved.archived || moved.search || moved.pinned || moved.off || moved.byName
		const wheres = [
			eq(e.lorebookId, sessionBookId),
			moved.archived ? undefined : eq(e.archived, false),
			onLineAtSql(
				e.branchId,
				historyDateColumns(e.fields),
				reading?.line ?? MAIN_LINE,
				reading?.moment ?? null
			)
		]
		if (q && !moved.search)
			wheres.push(
				sql`(coalesce(${e.title}, '') ILIKE ${"%" + q + "%"} OR array_to_string(${e.keys}, ' ') ILIKE ${"%" + q + "%"})`
			)
		if (params.filter === "fired") wheres.push(eq(st.lastIncluded, true))
		if (params.filter === "pinned" && !moved.pinned) wheres.push(eq(e.constant, true))
		if (params.filter === "off" && !moved.off) wheres.push(eq(e.enabled, false))
		// 🚧 A state widget's item picker asks for item entries first (phase 3c).
		const typeIds = Array.isArray(params.typeIds)
			? params.typeIds.filter((t): t is string => typeof t === "string" && t.length > 0)
			: []
		if (typeIds.length) wheres.push(inArray(e.typeId, typeIds))
		if (entryIds.length) wheres.push(inArray(e.id, entryIds))
		const order =
			params.sort === "lastRead"
				? [sql`${st.lastJudgedAt} DESC NULLS LAST`, asc(e.id)]
				: params.sort === "timesRead"
					? [sql`coalesce(${st.timesIncluded}, 0) DESC`, asc(e.id)]
					: params.sort === "rank"
						? [sql`${st.lastRank} ASC NULLS LAST`, asc(e.id)]
						: [sql`lower(coalesce(${e.title}, '')) ASC`, asc(e.id)]
		const columns = {
			id: e.id,
			typeId: e.typeId,
			title: e.title,
			keys: e.keys,
			enabled: e.enabled,
			constant: e.constant,
			archived: e.archived,
			timesJudged: st.timesJudged,
			timesIncluded: st.timesIncluded,
			lastJudgedAt: st.lastJudgedAt,
			lastIncluded: st.lastIncluded,
			lastReason: st.lastReason,
			lastRank: st.lastRank
		}
		/** One listed row as the session reads it. */
		const asRead = <
			R extends {
				id: number
				title: string | null
				keys: string[] | null
				enabled: boolean
				constant: boolean
				archived: boolean
			}
		>(
			r: R
		) => {
			const seen = entryAt(
				{
					id: r.id,
					name: r.title,
					keys: r.keys,
					enabled: r.enabled,
					constant: r.constant,
					archived: r.archived
				},
				overlays,
				at
			)
			return {
				...r,
				title: typeof seen.name === "string" ? seen.name : r.title,
				// An amendment saved from the editor writes the comma string.
				keys: splitKeys(seen.keys as KeyList),
				enabled: seen.enabled as boolean,
				constant: seen.constant as boolean,
				archived: seen.archived === true
			}
		}
		/** A page in SQL, and the count beside it. */
		const inSql = async () => {
			const page = (from: number) =>
				db
					.select({ ...columns, total: sql<number>`count(*) OVER ()`.mapWith(Number) })
					.from(e)
					.leftJoin(st, stats)
					.where(and(...wheres))
					.orderBy(...order)
					.limit(limit)
					.offset(from)
			let found = await page(offset)
			// A page past the end (the last row on the last page just left the
			// filter) is the last real page, never "no entries".
			if (!found.length && offset > 0) {
				const [{ n }] = await db
					.select({ n: sql<number>`count(*)::int` })
					.from(e)
					.leftJoin(st, stats)
					.where(and(...wheres))
				offset = n ? Math.floor((n - 1) / limit) * limit : 0
				if (n) found = await page(offset)
			}
			return { rows: found.map(asRead), total: found[0]?.total ?? 0 }
		}
		/** Every candidate resolved, the moved narrowings asked of it, then paged. */
		const resolved = async () => {
			const needle = words.toLowerCase()
			const has = (text: string | null | undefined) =>
				(text ?? "").toLowerCase().includes(needle)
			let kept = (
				await db
					.select(columns)
					.from(e)
					.leftJoin(st, stats)
					.where(and(...wheres))
					.orderBy(...order)
			)
				.map(asRead)
				.filter(
					(r) =>
						// Archived is out, as it is out of retrieval.
						(!moved.archived || !r.archived) &&
						(!moved.search || has(r.title) || has(r.keys.join(" "))) &&
						(!moved.pinned || r.constant === true) &&
						(!moved.off || r.enabled === false)
				)
			// The SQL name order, over the names the rows have now.
			if (moved.byName) {
				const nameOf = (r: { title: string | null }) => (r.title ?? "").toLowerCase()
				kept = kept.sort((a, b) =>
					nameOf(a) < nameOf(b) ? -1 : nameOf(a) > nameOf(b) ? 1 : a.id - b.id
				)
			}
			if (offset > 0 && offset >= kept.length)
				offset = kept.length ? Math.floor((kept.length - 1) / limit) * limit : 0
			return { rows: kept.slice(offset, offset + limit), total: kept.length }
		}
		const { rows, total } = resolvedPaging ? await resolved() : await inSql()
		return answer({
			sessionId: params.sessionId,
			lorebookId: sessionBookId,
			bookName: book.name,
			offset,
			total,
			rows: rows.map((r) => ({
				id: r.id,
				typeId: r.typeId,
				title: r.title ?? "",
				keys: r.keys ?? [],
				off: r.enabled === false,
				pinned: r.constant === true,
				timesJudged: r.timesJudged ?? 0,
				timesIncluded: r.timesIncluded ?? 0,
				lastJudgedAt: r.lastJudgedAt ? new Date(r.lastJudgedAt).toISOString() : null,
				lastIncluded: r.lastIncluded ?? null,
				lastReason: r.lastReason ?? null,
				lastRank: r.lastRank ?? null
			}))
		})
	},
	"The session's lore could not be read.",
	undefined,
	// The refusal names the session and the ask's token, as the reply does,
	// so the one ask waiting on it settles with the sentence (the page's
	// pending asks, `sessionPage/requests/sessionEntries.ts`).
	(params) => {
		const p = params as { sessionId?: unknown; request?: unknown } | null
		return { sessionId: p?.sessionId, request: p?.request }
	}
)

export const deleteEntryHandler: Handler<
	Sockets.Entries.Delete.Params,
	Sockets.Entries.Delete.Response
> = refusable(
	"entries:delete",
	async (socket, params: Sockets.Entries.Delete.Params, emitToUser) => {
		const userId = socket.user!.id
		const typeId = assertTypeId(params.typeId)

		const existing = await findOwnedEntry(params.id, typeId)
		if (!existing || existing.lorebookUserId !== userId)
			throw new Error("Entry not found or access denied.")
		const primerProblem = await primerRowEditProblem(db, existing.entry.lorebookId)
		if (primerProblem) throw new Error(primerProblem)

		// A place's stats go with it, and with every entry the delete cascades
		// to (plan B0): collected before the delete, when there is still a
		// tree to walk, and deleted in the same transaction as the row.
		// The links a history entry dated are un-dated by the delete (`set
		// null`); any that would then stand twice fold first, in the same
		// transaction, or the delete would fail on the entry-pair index.
		// The ranking evidence about every row it takes goes the same way
		// (`sweepLoreEntryRankings`): its subject id has no foreign key.
		await db.transaction(async (tx) => {
			const gone = await withEverythingFiledUnder(tx, [params.id])
			await deletePlaceStats(tx, gone)
			await sweepLoreEntryRankings(tx, gone)
			await foldRelationshipsUndatedBy(tx, entryOfType(params.id, typeId)!)
			await tx
				.delete(schema.lorebookEntries)
				.where(entryOfType(params.id, typeId))
		})

		// `lorebookId`/`entryId` are present so the interest scope can be
		// derived: `{ success }` on its own named neither the row nor its
		// book, so this reply could only ever reach a bare key — and a
		// workspace could not tell whose delete it was.
		const res: Sockets.Entries.Delete.Response = {
			success: "Entry deleted successfully.",
			lorebookId: existing.entry.lorebookId,
			entryId: params.id,
			typeId,
			...askerOf(params)
		}
		if (emitToUser) emitToUser("entries:delete", res)
		await afterWrite(
			socket,
			emitToUser,
			existing.entry.lorebookId,
			typeId,
			existing.lorebookName ?? "",
			// Nothing new to embed — the row is gone.
			{ enqueue: false }
		)

		return res
	},
	"The entry could not be deleted.",
	undefined,
	askerOf
)

export const updateEntryPositionsHandler: Handler<
	Sockets.Entries.UpdatePositions.Params,
	Sockets.Entries.UpdatePositions.Response
> = refusable(
	"entries:updatePositions",
	async (socket, params: Sockets.Entries.UpdatePositions.Params, emitToUser) => {
		const userId = socket.user!.id
		const typeId = assertTypeId(params.typeId)

		await assertOwnedBook(db, userId, params.lorebookId)
		const primerProblem = await primerRowEditProblem(db, params.lorebookId)
		if (primerProblem) throw new Error(primerProblem)

		// Every id in the request must belong to THIS lorebook and THIS type —
		// without it, owning any lorebook was enough to reposition (and thus
		// write to) another user's entries by id.
		const ids = params.positions.map((p) => p.id)
		const rows = await db
			.select({
				id: schema.lorebookEntries.id,
				lorebookId: schema.lorebookEntries.lorebookId
			})
			.from(schema.lorebookEntries)
			.where(
				and(
					inArray(schema.lorebookEntries.id, ids),
					eq(schema.lorebookEntries.typeId, typeId)
				)
			)
		if (
			rows.length !== ids.length ||
			rows.some((r) => r.lorebookId !== params.lorebookId)
		)
			throw new Error("Access denied to some entries.")

		await reorderEntries(params.positions)

		const res: Sockets.Entries.UpdatePositions.Response = {
			success: "Entry positions updated successfully.",
			lorebookId: params.lorebookId,
			typeId
		}
		if (emitToUser) {
			emitToUser("entries:updatePositions", res)
			await relistEntries(socket, params.lorebookId, typeId, emitToUser)
		}

		return res
	},
	"The new order could not be saved.",
	undefined,
	// The door that asked counts its reorders in flight: the refusal names
	// the book and type so it can stop waiting (`entryChannel`).
	(params: any) => ({ lorebookId: params?.lorebookId, typeId: params?.typeId })
)

/**
 * Renumber a set of entries, in one transaction, in two passes.
 *
 * ⚠ **The transaction is the point, not a tidiness.** `position` is unique per
 * `(lorebook_id, type_id)`, and a reorder is a permutation: it has to land as
 * one unit or the list is left half-renumbered. The updates are also not issued
 * concurrently — `Promise.all` over one connection is not parallelism here.
 *
 * ⚠ **And the transaction is not enough on its own.** The constraint is a
 * plain, non-deferrable `UNIQUE`, so it is enforced as each index tuple lands
 * rather than at COMMIT, and a straight 1..n rewrite duplicates a position
 * partway through a finished state that has none — A→3 collides with C before
 * C→1 vacates it. So the rows are **parked** in a free range below everything
 * first and then **placed** at their finals:
 *
 *  · the parked values are distinct and all ≤ `parkingFloor`, which sits under
 *    every live position *and* every requested final, so no park collides;
 *  · by the time a final is written, every affected row is out of the positive
 *    range, so a final can only collide with an *unaffected* row or with another
 *    final — which is exactly the state being invalid, and rightly refused.
 *
 * The constraint therefore still holds at every instant, and a genuine
 * permutation no longer needs it relaxed to get through.
 */
export async function reorderEntries(
	updates: ReadonlyArray<{ id: number; position: number }>
) {
	if (!updates.length) return
	await db.transaction(async (tx) => {
		// Derived from the rows rather than taken from the caller: the parking
		// range is only free if it is measured against the group the rows
		// actually live in, and a caller that was wrong about that would park
		// on top of somebody.
		const groups = await tx
			.selectDistinct({
				lorebookId: schema.lorebookEntries.lorebookId,
				typeId: schema.lorebookEntries.typeId
			})
			.from(schema.lorebookEntries)
			.where(
				inArray(
					schema.lorebookEntries.id,
					updates.map((u) => u.id)
				)
			)
		if (!groups.length) return
		// The book's lock (`lockBookCalendar`), the one `entries:create` and
		// `entries:iterateNext` take before they allocate a position: read
		// apart from it, a create's free slot and this renumber's parking
		// range are measured against a group the other is rewriting, and the
		// unique constraint refuses whichever lands second. Ascending, so two
		// renumbers spanning the same books cannot deadlock on the order.
		for (const lorebookId of [...new Set(groups.map((g) => g.lorebookId))].sort(
			(a, b) => a - b
		))
			await lockBookCalendar(tx, lorebookId)

		const floor = await parkingFloor(
			tx,
			or(...groups.map((g) => inBookOfType(g.lorebookId, g.typeId)))!,
			updates.map((u) => u.position)
		)

		// Two statements, not 2N: park every row, then write every final. One
		// `UPDATE … FROM (VALUES …)` each, so the constraint argument above
		// holds as before. A repeated id keeps its last position, as the
		// one-row-at-a-time loop did.
		const finals = [...new Map(updates.map((u) => [u.id, u.position])).entries()]
		const setPositions = (rows: Array<[number, number]>) =>
			tx.execute(sql`
				UPDATE lorebook_entries AS e SET position = v.position
				FROM (VALUES ${sql.join(
					rows.map(([id, position]) => sql`(${id}::int, ${position}::int)`),
					sql`, `
				)}) AS v(id, position)
				WHERE e.id = v.id`)
		await setPositions(finals.map(([id], i) => [id, floor - i]))
		await setPositions(finals)
	})
}

/**
 * The next sibling of an ordered entry.
 *
 * A type that declares no `order` field role has no notion of a "next" one, and
 * this
 * refuses rather than inventing one. For a type that does, the step is
 * `nextStoryDate`'s: rolled over by the book's declared calendar, and not at
 * all in a free-form book. History is the only ordered type there is, and a
 * second one would want a **named policy**, the way the anchor field role does,
 * rather than a branch here.
 *
 * One history entry per date per line: when the line already reads an entry on
 * the next day, that entry is the answer and nothing is made. Otherwise the new
 * empty entry is filed on the line that owns that day (a fork owns only days
 * after its fork date; an earlier day is its ancestor's).
 */
export const iterateNextEntryHandler: Handler<
	Sockets.Entries.IterateNext.Params,
	Sockets.Entries.IterateNext.Response
> = refusable(
	"entries:iterateNext",
	async (socket, params: Sockets.Entries.IterateNext.Params, emitToUser) => {
		const userId = socket.user!.id
		const typeId = assertTypeId(params.typeId)

		if (!entryDeclaration(typeId)?.roles.order)
			throw new Error(
				`'${typeId}' declares no order, so it has no next entry.`
			)

		const existing = await findOwnedEntry(params.id, typeId)
		if (!existing || existing.lorebookUserId !== userId)
			throw new Error("Entry not found or access denied.")
		const primerProblem = await primerRowEditProblem(db, existing.entry.lorebookId)
		if (primerProblem) throw new Error(primerProblem)

		// The line the new entry lands on: the one being read, as the create
		// path takes it — checked against the book. Absent, it is the source
		// entry's own line, so "next" from a fork's own entry stays on the
		// fork rather than landing on main.
		const branchId =
			params.branchId !== undefined
				? (params.branchId ?? null)
				: (existing.entry.branchId ?? null)
		await assertEntryBranch(branchId, existing.entry.lorebookId)

		const from = toEntryRow(existing.entry) as LorebookEntry<
			typeof HISTORY_TYPE_ID
		>
		const position = existing.entry.position + 1

		// Shift every entry already at or past the target position forward by
		// one — otherwise the new entry and whatever was already there share a
		// position, with ambiguous ordering until someone fixes it by hand.
		//
		// ⚠ **`SET position = position + 1` cannot do that in one statement.**
		// `lorebook_entries_position_uq` is a plain, non-deferrable `UNIQUE`, so
		// it is enforced as each index tuple lands: over a contiguous run the
		// shift is unique at the end of the statement and duplicated during it,
		// and the constraint rejects the finished state on the way to producing
		// it. So the run is parked below every live position first and then
		// placed at its finals — two `C - position` reflections, each injective
		// and each landing in a range nothing else occupies.
		const [newRow] = await db.transaction(async (tx) => {
			// The next date is stepped through the calendar, checked and
			// written under the book's lock, as every dated write is
			// (`lockBookCalendar`, A18(d)): read apart from the row, a
			// calendar declared in between would not place it. Rolled over by
			// the book's calendar when it declares one; free-form (the
			// default) never rolls over.
			await lockBookCalendar(tx, existing.entry.lorebookId)
			const next = nextStoryDate(
				from,
				await bookCalendarOf(tx, existing.entry.lorebookId)
			)
			await assertDateLands(tx, existing.entry.lorebookId, next)
			// The entry of that day, when the line already reads one, is the
			// answer: no shifting, no insert (★H1, owner, 2026-11-10).
			const found = await historyEntryOfDate(
				tx,
				{
					lorebookId: existing.entry.lorebookId,
					branchId,
					date: next
				},
				{ create: false }
			)
			if (found) {
				const [row] = await tx
					.select()
					.from(schema.lorebookEntries)
					.where(eq(schema.lorebookEntries.id, found.historyEntryId))
				return [row]
			}
			// None: the empty entry is made on the line that owns the day
			// (rule C, ★H2) — an ancestor's, when the day is at or before the
			// fork.
			const ownerBranchId = historyOwnerStep(
				await lineOfBook(tx, existing.entry.lorebookId, branchId),
				next
			).branchId
			const { year, month, day } = next
			const inBook = inBookOfType(existing.entry.lorebookId, typeId)
			// Every final is ≥ `position`, and `position` is one past a row that
			// is itself in this group, so the finals are all above the floor and
			// only the live rows bound it.
			const floor = await parkingFloor(tx, inBook)

			// Park: a row at `x ≥ position` goes to `floor - (x - position)`, so
			// the run lands at `floor` and below — free by construction, and in
			// reverse order, which is what keeps it injective.
			await tx
				.update(schema.lorebookEntries)
				.set({
					position: sql`${floor + position} - ${schema.lorebookEntries.position}`
				})
				.where(
					and(inBook, gte(schema.lorebookEntries.position, position))
				)

			// Place: the same reflection back, one slot further along. `≤ floor`
			// selects exactly the rows just parked — the floor is one under the
			// group's minimum, so nothing live can be there. Their targets start
			// at `position + 1`, leaving the slot the new row wants empty.
			await tx
				.update(schema.lorebookEntries)
				.set({
					position: sql`${floor + position + 1} - ${schema.lorebookEntries.position}`
				})
				.where(and(inBook, lte(schema.lorebookEntries.position, floor)))

			return tx
				.insert(schema.lorebookEntries)
				.values(
					entryInsert({
						typeId,
						lorebookId: existing.entry.lorebookId,
						// Blank: the point is a fresh entry on the next date.
						keys: [],
						content: "",
						useRegex: from.useRegex,
						caseSensitive: from.caseSensitive,
						// Carried with its two neighbours: the new row is a
						// sibling of this one, and inheriting two of the three
						// match settings would be the odd one out rather than a
						// decision.
						recursionDepth: from.recursionDepth,
						extraJson: from.extraJson || {},
						year,
						month,
						day,
						position,
						branchId: ownerBranchId
					} as any)
				)
				.returning()
		})

		const entry = toEntryRow(newRow)
		// The asker's id rides the broadcast: every tab of the user hears it,
		// and only the button that asked opens the new entry (plan B8).
		if (emitToUser) {
			emitToUser("entries:iterateNext", { entry, ...askerOf(params) })
			await relistEntries(
				socket,
				existing.entry.lorebookId,
				typeId,
				emitToUser
			)
		}

		return { entry, ...askerOf(params) }
	},
	"The next entry could not be made.",
	undefined,
	askerOf
)

/**
 * The two doors whose rows are not entries, under the names the wire uses.
 *
 * `Sockets.Entries.Counts` declares this vocabulary: a count is keyed by the
 * **pool kind**, which is a declared type id for an entry and one of these for
 * the two sections drawing rows out of another table.
 */
const SCENE_KIND = "scene"
const CAST_KIND = "cast"

/**
 * The third such door: places.
 *
 * ⚠ **A place is a `core:entry/location` entry** — one definition, shared by
 * this count and the Places board (decided 2026-09-28). Never count "an
 * entry on a travel edge or an entry-to-entry edge" here: the board does not
 * use that definition, and the rail and the board would disagree about the
 * same book.
 */
const PLACE_KIND = "places"

export const entryCountsHandler: Handler<
	Sockets.Entries.Counts.Params,
	Sockets.Entries.Counts.Response
> = refusable(
	"entries:counts",
	async (socket, params: Sockets.Entries.Counts.Params, emitToUser) => {
		const userId = socket.user!.id
		// A read: owner, share recipient or admin (lane A3).
		const book = await assertReadableBook(db, userId, params.lorebookId, {
			isAdmin: !!socket.user?.isAdmin
		})

		// The line being read, with its ancestor chain and fork cuts (ruling
		// 5). A branch of another book is refused, never counted as main.
		let line: Line
		try {
			line = await lineOfBook(db, params.lorebookId, params.branchId ?? null)
		} catch (e) {
			if (e instanceof BranchRefusal)
				throw new Error("That branch is not a line of this lorebook.")
			throw e
		}

		// Every declared kind starts at zero, so a door the book has nothing
		// behind reads "0" rather than going blank — an absent figure is how a
		// reader learns a count has not arrived, and it must not also be how
		// they learn there is nothing there.
		// Core's kinds and the book's own rules lists only: another rules'
		// lists are none of this book's (§C).
		const counts: Record<string, number> = {}
		const ownLists = new Set(
			(await bookRulesLists(db, params.lorebookId)).map((l) => l.typeId)
		)
		for (const { typeId } of entryDeclarations())
			if (!isDerivedEntryTypeId(typeId) || ownLists.has(typeId))
				counts[typeId] = 0
		counts[SCENE_KIND] = 0
		counts[CAST_KIND] = 0

		// ⚠ The pool's own rule: archived rows are out (the default list
		// hides them), rows on a line outside the chain are out, and a shared
		// history entry dated after a fork is cut from the branch — the same
		// `rowReadsOnLine` the workspace filters its rows by.
		const byType = await db
			.select({
				typeId: schema.lorebookEntries.typeId,
				total: sql<number>`count(*)::int`
			})
			.from(schema.lorebookEntries)
			.where(
				and(
					eq(schema.lorebookEntries.lorebookId, params.lorebookId),
					eq(schema.lorebookEntries.archived, false),
					onLineAtSql(
						schema.lorebookEntries.branchId,
						historyDateColumns(schema.lorebookEntries.fields),
						line
					)
				)
			)
			.groupBy(schema.lorebookEntries.typeId)
		for (const row of byType) counts[row.typeId] = Number(row.total)

		const [scenes] = await db
			.select({ total: sql<number>`count(*)::int` })
			.from(schema.scenes)
			.where(
				and(
					eq(schema.scenes.lorebookId, params.lorebookId),
					onLineSql(schema.scenes.branchId, line)
				)
			)
		counts[SCENE_KIND] = Number(scenes?.total ?? 0)

		const [cast] = await db
			.select({ total: sql<number>`count(*)::int` })
			.from(schema.lorebookBindings)
			.where(eq(schema.lorebookBindings.lorebookId, params.lorebookId))
		counts[CAST_KIND] = Number(cast?.total ?? 0)

		counts[PLACE_KIND] = counts[LOCATION_TYPE_ID] ?? 0

		const res = {
			lorebookId: params.lorebookId,
			branchId: params.branchId ?? null,
			counts
		}
		emitToUser("entries:counts", res)
		return res
	},
	"The entry counts could not be read."
)


export const entryRecentDecisionsHandler: Handler<
	Sockets.Entries.RecentDecisions.Params,
	Sockets.Entries.RecentDecisions.Response
> = refusable(
	"entries:recentDecisions",
	async (socket, params: Sockets.Entries.RecentDecisions.Params, emitToUser) => {
		const userId = socket.user!.id

		/**
		 * ⚠ **Two checks, and neither stands in for the other** — the same
		 * rule `pipelines:previewRetrieval` is scoped by. The book is the
		 * asker's by this file's ownership rule; the session is theirs by the
		 * shared owner-OR-guest one.
		 */
		// The book's owner — decisions on guests' turns in their sessions
		// included — and admins (R58). A guest gets nothing.
		const book =
			(await findOwnedBook(db, userId, params.lorebookId)) ??
			(socket.user?.isAdmin
				? await db.query.lorebooks.findFirst({
						where: (l, { eq }) => eq(l.id, params.lorebookId),
						columns: { id: true, name: true, userId: true }
					})
				: undefined)
		if (!book) throw new Error(LOREBOOK_NOT_FOUND)

		// An admin reads without being in the session (R58); the session must
		// still read THIS book, which the check below enforces for everyone.
		if (!socket.user?.isAdmin) {
			const access = await checkSessionAccess(params.sessionId, userId)
			if (!access.hasAccess)
				throw new Error("Session not found or access denied.")
		}

		const answer = (
			part: Omit<
				Sockets.Entries.RecentDecisions.Response,
				"lorebookId" | "sessionId"
			>
		) => {
			const res: Sockets.Entries.RecentDecisions.Response = {
				lorebookId: params.lorebookId,
				sessionId: params.sessionId,
				...part
			}
			emitToUser("entries:recentDecisions", res)
			return res
		}

		const [session] = await db
			.select({ lorebookId: schema.sessions.lorebookId })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, params.sessionId))
			.limit(1)
		// A session reading another book decided nothing about this
		// book's rows. That is an empty answer rather than a refusal: the
		// question was asked and it has a true answer.
		if (!session || session.lorebookId !== params.lorebookId)
			return answer({ decisions: {} })

		/**
		 * The newest run in this session that ranked anything, read from the
		 * ranking store (R58, R64) — never a receipt. A run that ranked once
		 * per voice holds several rankings; all of them are that turn's.
		 */
		// …and judged LORE: a plugin ranker's turn, or a run with no lore in
		// reach, has nothing to say about this book's entries.
		const [latest] = await db
			.select({ runId: schema.rankings.runId })
			.from(schema.rankings)
			.where(
				and(
					eq(schema.rankings.sessionId, params.sessionId),
					sql`exists (select 1 from ${schema.rankingDecisions} where ${schema.rankingDecisions.rankingId} = ${schema.rankings.id} and ${schema.rankingDecisions.subjectKind} = 'lore-entry')`
				)
			)
			.orderBy(desc(schema.rankings.id))
			.limit(1)
		if (!latest) return answer({ decisions: {} })
		const turn = await db
			.select({
				id: schema.rankings.id,
				detail: schema.rankings.detail,
				budgetTotal: schema.rankings.budgetTotal
			})
			.from(schema.rankings)
			.where(eq(schema.rankings.runId, latest.runId))
		const [run] = await db
			.select({ runId: schema.pipelineRuns.runId })
			.from(schema.pipelineRuns)
			.where(eq(schema.pipelineRuns.id, latest.runId))
			.limit(1)
		const rows = await db
			.select({
				rankingId: schema.rankingDecisions.rankingId,
				subjectId: schema.rankingDecisions.subjectId,
				included: schema.rankingDecisions.included,
				rank: schema.rankingDecisions.rank,
				tokens: schema.rankingDecisions.tokens,
				reason: schema.rankingDecisions.reason,
				why: schema.rankingDecisions.why,
				detail: schema.rankingDecisions.detail
			})
			.from(schema.rankingDecisions)
			.innerJoin(
				schema.lorebookEntries,
				sql`${schema.lorebookEntries.id}::text = ${schema.rankingDecisions.subjectId}`
			)
			.where(
				and(
					inArray(
						schema.rankingDecisions.rankingId,
						turn.map((t) => t.id)
					),
					eq(schema.rankingDecisions.subjectKind, "lore-entry"),
					// Entry ids are a separate space from message ids; the book
					// is what says these subjects are THIS book's entries.
					eq(schema.lorebookEntries.lorebookId, params.lorebookId)
				)
			)
		const decisions: Record<number, "fired" | "considered"> = {}
		// The Read-in line's figures for the owner (R58), off the same rows:
		// rank among the entries that ranking read in, what it cost, the key
		// that matched, and the budget the ranking was given.
		// "of" is rank's own denominator: every lore entry the ranking READ IN,
		// whichever book it came from — the rank was counted among all of them.
		const readIn = new Map<number, number>(
			(
				await db
					.select({
						rankingId: schema.rankingDecisions.rankingId,
						n: sql<number>`count(*)::int`
					})
					.from(schema.rankingDecisions)
					.where(
						and(
							inArray(
								schema.rankingDecisions.rankingId,
								turn.map((t) => t.id)
							),
							eq(schema.rankingDecisions.subjectKind, "lore-entry"),
							eq(schema.rankingDecisions.included, true)
						)
					)
					.groupBy(schema.rankingDecisions.rankingId)
			).map((r) => [r.rankingId, r.n])
		)
		const budgetOf = new Map(
			turn.map((t) => [t.id, (t as { budgetTotal?: number | null }).budgetTotal ?? null])
		)
		const facts: NonNullable<Sockets.Entries.RecentDecisions.Response["facts"]> = {}
		for (const r of rows) {
			const id = Number(r.subjectId)
			const fired = decisions[id] === "fired"
			if (r.included) decisions[id] = "fired"
			else if (!fired) decisions[id] = "considered"
			// An inclusion's figures win over another ranking's rejection.
			if (fired && !r.included) continue
			// Only an exact hit is named: a fuzzy one never "matched" its key.
			const matched = (
				r.detail as { matched?: Array<{ key: string; fuzzy?: boolean }> } | null
			)?.matched?.filter((m) => !m.fuzzy)
			// Each assignment replaces the whole fact, so an inclusion met after
			// a rejection leaves no stale reason behind.
			facts[id] = {
				...(r.rank != null ? { rank: r.rank } : {}),
				...(r.rank != null ? { of: readIn.get(r.rankingId) ?? 0 } : {}),
				...(r.tokens != null ? { tokens: r.tokens } : {}),
				...(Array.isArray(matched) && matched[0]?.key ? { matched: matched[0].key } : {}),
				...(budgetOf.get(r.rankingId) != null ? { budget: budgetOf.get(r.rankingId)! } : {}),
				...(!r.included && r.reason ? { reason: r.reason } : {}),
				...(!r.included && r.why ? { why: r.why } : {})
			}
		}
		const relationships = turn
			.map((t) => (t.detail as { relationships?: Sockets.Entries.RecentDecisions.Response["relationships"] } | null)?.relationships)
			.find((r) => !!r)
		return answer({
			...(run ? { runId: run.runId } : {}),
			decisions,
			facts,
			...(relationships ? { relationships } : {})
		})
	},
	"What the recent turns read could not be listed."
)

/**
 * 🚧 `lorebooks:settleImprint` — the two buttons of an entry's note *Written
 * by a reply that was since replaced* (RF fix 4, 2026-10-23): **Revert**
 * puts the field back to what it held before that reply wrote it (an entry
 * the reply added is removed), **Keep** leaves it and the note goes. Whoever
 * may edit the book only — its owner, or a session's member on its notes —
 * the rule every entry write keeps (`assertOwnedBook`). The book's list is
 * sent again, so the note leaves the row.
 */
export const settleImprintHandler: Handler<
	Sockets.Lorebooks.SettleImprint.Params,
	Sockets.Lorebooks.SettleImprint.Response
> = refusable(
	"lorebooks:settleImprint",
	async (socket, params: Sockets.Lorebooks.SettleImprint.Params, emitToUser) => {
		const { keptImprintBook, settleKeptImprint, KEPT_IMPRINT_REFUSALS } = await import(
			"$lib/server/lorebooks/imprints"
		)
		const choice = params.choice === "revert" ? "revert" : params.choice === "keep" ? "keep" : null
		if (!choice) throw new Error("Say which: revert or keep.")
		const lorebookId = await keptImprintBook(db, params.imprintId)
		if (lorebookId == null) throw new Error(KEPT_IMPRINT_REFUSALS.missing)
		if (!(await findOwnedBook(db, socket.user!.id, lorebookId)))
			throw new Error(KEPT_IMPRINT_REFUSALS.notYours)
		const primerProblem = await primerRowEditProblem(db, lorebookId)
		if (primerProblem) throw new Error(primerProblem)
		if (choice === "revert") {
			// A revert puts a name, content or typed field back: refused while a
			// run earmarks the entry. A revert that removes a row, or puts back
			// anything else, is not.
			const [imprint] = await db
				.select({
					subjectKind: schema.loreImprints.subjectKind,
					subjectId: schema.loreImprints.subjectId,
					field: schema.loreImprints.field
				})
				.from(schema.loreImprints)
				.where(eq(schema.loreImprints.id, params.imprintId))
				.limit(1)
			if (
				imprint?.subjectKind === "entry" &&
				imprint.field != null &&
				(imprint.field === "title" ||
					imprint.field === "content" ||
					imprint.field.startsWith("fields."))
			) {
				const notice = await earmarkNotice(imprint.subjectId, socket.user!.id)
				if (notice) throw new Error(notice)
			}
		}
		const settled = await db.transaction(async (tx) => {
			await tx.execute(sql`select pg_advisory_xact_lock(${lorebookId})`)
			return settleKeptImprint(tx as unknown as Db, params.imprintId, choice, { userId: socket.user!.id })
		})
		const res: Sockets.Lorebooks.SettleImprint.Response = {
			imprintId: params.imprintId,
			lorebookId,
			choice
		}
		emitToUser("lorebooks:settleImprint", res)
		if (settled.typeId && isDeclaredEntryType(settled.typeId))
			await relistEntries(socket, lorebookId, settled.typeId, emitToUser)
		return res
	},
	"The change could not be settled.",
	undefined,
	// The refusal names the note it answers.
	(params) => ({ imprintId: (params as { imprintId?: unknown } | null)?.imprintId })
)

/**
 * 🚧 `entries:earmark` — does a live pipeline run earmark this entry? Answers
 * the asker with the sentence (`earmarkNotice`) or `null`, so a form can say
 * so on open. For the entry's book owner, as `entries:update` is.
 */
export const entryEarmarkHandler: Handler<
	Sockets.Entries.Earmark.Params,
	Sockets.Entries.Earmark.Response
> = refusable(
	"entries:earmark",
	async (socket, params: Sockets.Entries.Earmark.Params, emitToUser) => {
		const userId = socket.user!.id
		const [row] = await db
			.select({ lorebookId: schema.lorebookEntries.lorebookId })
			.from(schema.lorebookEntries)
			.where(eq(schema.lorebookEntries.id, params.entryId))
		// Whoever the form treats as the book's owner may ask: a session's own
		// book answers its session's people too (`findOwnedBook`).
		if (!row || !(await findOwnedBook(db, userId, row.lorebookId)))
			throw new Error("Entry not found or access denied.")
		const res: Sockets.Entries.Earmark.Response = {
			entryId: params.entryId,
			lorebookId: row.lorebookId,
			notice: await earmarkNotice(params.entryId, userId)
		}
		emitToUser("entries:earmark", res)
		return res
	},
	"The entry could not be checked.",
	undefined,
	(params) => ({ entryId: (params as { entryId?: unknown } | null)?.entryId })
)

export function registerEntryHandlers(
	socket: any,
	emitToUser: (event: string, data: any) => void,
	register: (
		socket: any,
		handler: Handler<any, any>,
		emitToUser: (event: string, data: any) => void
	) => void
) {
	register(socket, entryListHandler, emitToUser)
	register(socket, createEntryHandler, emitToUser)
	register(socket, entryTypesHandler, emitToUser)
	register(socket, copyFromLibraryHandler, emitToUser)
	register(socket, updateEntryHandler, emitToUser)
	register(socket, entrySetMarksHandler, emitToUser)
	register(socket, entrySessionEntriesHandler, emitToUser)
	register(socket, deleteEntryHandler, emitToUser)
	register(socket, updateEntryPositionsHandler, emitToUser)
	register(socket, iterateNextEntryHandler, emitToUser)
	register(socket, entryCountsHandler, emitToUser)
	register(socket, entryRecentDecisionsHandler, emitToUser)
	register(socket, settleImprintHandler, emitToUser)
	register(socket, entryEarmarkHandler, emitToUser)
	registerRedlineHandlers(socket, emitToUser, register)
}
