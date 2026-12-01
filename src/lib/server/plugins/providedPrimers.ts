/**
 * 🚧 (M2e, ★M2e-1) **Provided primers**: every primer that holds something
 * (`shippedKits()`) is imported at boot as an immutable `starter_kit` lorebook
 * row, so the Starter lorebook list reads rows the way it reads a plugin's
 * provided books. One mechanism, three sources (core, a plugin, an admin).
 *
 * The row is an ordinary lorebook of book kind `starter_kit`, owned by the
 * first live admin, written by `writePrimerInto` (so a start from the row
 * equals a start from the catalogue), and marked
 * `extra_json.provided = { plugin, slug, version, sha256, uuid, entries }` with
 * `plugin` = the primer id's owner (`core` for core's) and `slug` = the primer
 * id (`providedMarks.ts`). The mark's `disabled` has one writer,
 * `setProvidedBookDisabled`; this file only carries it through an upgrade.
 *
 * ## Key and verbs (idempotent)
 *  · no row carries the mark → import it, as the first live admin;
 *  · same content hash and a mark that records the cast → nothing (the version
 *    is moved up when the app's is newer);
 *  · a changed content hash, or a mark with no cast recorded (once) → the row
 *    follows the release whole. Entries, places and leads: every one the file
 *    ships is rewritten from it (an edited one too), one a person deleted is
 *    re-created, and any row of the starter row the release does not ship
 *    (gone from it, or added by hand) is deleted. Cast, by key in `mark.cast`
 *    (a mark with none finds its card-less members by name once): a member
 *    whose name or description differs is rewritten, a new one is created, one
 *    the release does not ship is deleted. Ways out, ties, lead links and sheet
 *    values are cleared and written again from the release. The row's name,
 *    description, Rules, calendar and clock are the release's (none shipped
 *    clears the calendar and the clock). Upgrades land while the row is disabled.
 *  · a row the release does not ship at all stays (an administrator can turn it off).
 *  · an entry or member the release drops that another lorebook or a session
 *    still names is kept, and the report's problems name it.
 *  · only a row with its own genuine mark is touched: a person's own starter
 *    lorebook, a copy and a session's notes never change.
 *
 * A plugin's primer would ride this same path: `shippedKits()` lists every
 * registered primer, and the owner is the id's owner. Plugins declare none
 * today.
 */
import { and, asc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { hashCanonicalJson } from "$lib/server/utils/contentHash"
import {
	nextPosition,
	sweepLoreEntryRankings,
	withEverythingFiledUnder
} from "$lib/server/utils/lorebookEntries"
import { foldRelationshipsUndatedBy } from "$lib/server/utils/relationshipGuards"
import {
	deleteOwnerStats,
	deletePlaceStats
} from "$lib/server/state/lorebookState"
import { clockColumns } from "$lib/server/state/storyTime"
import { isBaseVersion, writeCastVersion } from "$lib/server/characters/versions"
import { i18nText, type PrimerDecl } from "@serene-pub/sdk"
import {
	insertPrimerMember,
	primerItemRow,
	primerItems,
	primerOwnerOf,
	primerRowOf,
	shippedKits,
	STARTER_KIT_KIND,
	writePrimerInto,
	writePrimerLinks
} from "$lib/server/lorebooks/starterKits"
import {
	compareVersions,
	markedBook,
	type ProvidedBookMark,
	type ProvidedCastMark,
	type ProvidedEntryMark
} from "./providedMarks"
import { CONTENT_COLUMNS, rowHashOf, saveMark, serial } from "./providedBooks"

export interface ProvidedPrimerReport {
	imported: string[]
	upgraded: string[]
	problems: string[]
}

/** The app's own version; `__APP_VERSION__` is a Vite define that does not exist under vitest. */
function appVersionOf(): string {
	// @ts-ignore
	return typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0"
}

/** The hash of what a primer ships: its name, description, Rules and content. */
const primerShaOf = (p: PrimerDecl): string =>
	hashCanonicalJson({
		name: p.name,
		description: p.description,
		ruleset: p.ruleset,
		content: p.content
	})

/** The first live admin: the person the rows are imported as (and whom a disk install enables a plugin as). */
export async function firstLiveAdmin(db: Db): Promise<number | null> {
	const [u] = await db
		.select({ id: schema.users.id })
		.from(schema.users)
		.where(
			and(
				eq(schema.users.isAdmin, true),
				eq(schema.users.isDeleted, false)
			)
		)
		.orderBy(asc(schema.users.id))
		.limit(1)
	return u?.id ?? null
}

/**
 * Import or upgrade every primer as its row. Best-effort: a problem is in the
 * report (and logged), never thrown. Serialised (`serial("core", …)`) with
 * itself. `opts.version` is the app version the marks are stamped with (the
 * running build's by default).
 */
export function syncProvidedPrimers(
	db: Db,
	opts: { version?: string } = {}
): Promise<ProvidedPrimerReport> {
	return serial("core", async () => {
		const report: ProvidedPrimerReport = {
			imported: [],
			upgraded: [],
			problems: []
		}
		const version = opts.version ?? appVersionOf()
		try {
			const admin = await firstLiveAdmin(db)
			for (const primer of shippedKits()) {
				try {
					const found = await primerRowOf(db, primer.id)
					if (!found) {
						if (admin == null) {
							report.problems.push(
								`${primer.id}: no administrator to import as`
							)
							continue
						}
						await importPrimer(db, primer, admin, version)
						report.imported.push(primer.id)
					} else if (
						await upgradePrimer(
							db,
							primer,
							found.row,
							found.mark,
							version,
							report.problems
						)
					)
						report.upgraded.push(primer.id)
				} catch (e) {
					const msg = `${primer.id}: ${e instanceof Error ? e.message : String(e)}`
					report.problems.push(msg)
					console.warn(`[plugins] provided primer ${msg}`)
				}
			}
		} catch (e) {
			report.problems.push(String(e))
			console.warn("[plugins] provided primers failed:", e)
		}
		return report
	})
}

/** Import one primer as a row and its mark, in one transaction; then queue it for search. */
async function importPrimer(
	db: Db,
	primer: PrimerDecl,
	adminId: number,
	version: string
): Promise<void> {
	const owner = primerOwnerOf(primer.id)
	const book = await db.transaction(async (tx) => {
		const [book] = await tx
			.insert(schema.lorebooks)
			.values({
				name: i18nText(primer.name) ?? primer.id,
				description: i18nText(primer.description) ?? "",
				userId: adminId,
				kind: STARTER_KIT_KIND,
				sessionId: null,
				primaryRuleset: primer.ruleset
			})
			.returning()
		const written = await writePrimerInto(tx as unknown as Db, {
			lorebookId: book.id,
			userId: adminId,
			primer
		})
		const ids = Object.values(written.entryIds)
		const rows = ids.length
			? await tx
					.select()
					.from(schema.lorebookEntries)
					.where(inArray(schema.lorebookEntries.id, ids))
			: []
		const byId = new Map(rows.map((r) => [r.id, r]))
		const entries: Record<string, ProvidedEntryMark> = {}
		for (const item of primerItems(primer.content)) {
			const landed = byId.get(written.entryIds[item.key])
			if (landed)
				entries[item.key] = {
					id: landed.id,
					hash: rowHashOf(landed),
					up: hashCanonicalJson(item)
				}
		}
		const cast: Record<string, ProvidedCastMark> = {}
		for (const m of primer.content.cast)
			cast[m.key] = castMarkOf(m, written.memberIds[m.key])
		await tx
			.update(schema.lorebooks)
			.set({
				extraJson: {
					...((book.extraJson ?? {}) as object),
					provided: {
						plugin: owner,
						slug: primer.id,
						version,
						sha256: primerShaOf(primer),
						uuid: book.uuid,
						entries,
						cast
					} satisfies ProvidedBookMark
				}
			})
			.where(eq(schema.lorebooks.id, book.id))
		return book
	})
	try {
		const { queueImportedBook } = await import(
			"$lib/server/sockets/lorebooks"
		)
		queueImportedBook(book.id, book.name)
	} catch (e) {
		console.error("A provided primer was not queued for search:", e)
	}
}

/** What a primer cast member's mark records: the member it landed as, no card. */
const castMarkOf = (
	m: PrimerDecl["content"]["cast"][number],
	memberId: number
): ProvidedCastMark => ({
	binding: memberId,
	character: null,
	hash: hashCanonicalJson({ name: m.name, description: m.description }),
	up: hashCanonicalJson(m)
})

/**
 * How many rows of another lorebook or a session still name these entries
 * and members through the references listed below (amendments, ties, anchors,
 * scene histories, redlines; scene casts, seats, messages). The starter row's
 * own rows are not counted. Set-null references from other tables are not
 * checked: they cannot exist, because no session can read a core starter row
 * (attaching needs book kind `book`; `kitReadRefusal` refuses the rest).
 */
async function namedElsewhere(
	tx: Db,
	bookId: number,
	entryIds: readonly number[],
	memberIds: readonly number[]
): Promise<number> {
	const lengths: PromiseLike<unknown[]>[] = []
	if (entryIds.length) {
		const e = [...entryIds]
		lengths.push(
			tx
				.select({ id: schema.entryAmendments.id })
				.from(schema.entryAmendments)
				.where(
					and(
						inArray(schema.entryAmendments.entryId, e),
						ne(schema.entryAmendments.lorebookId, bookId)
					)
				),
			tx
				.select({ id: schema.narrativeRelationships.id })
				.from(schema.narrativeRelationships)
				.where(
					and(
						ne(schema.narrativeRelationships.lorebookId, bookId),
						or(
							inArray(schema.narrativeRelationships.fromEntryId, e),
							inArray(schema.narrativeRelationships.toEntryId, e),
							inArray(schema.narrativeRelationships.historyEntryId, e)
						)
					)
				),
			tx
				.select({ id: schema.lorebookEntries.id })
				.from(schema.lorebookEntries)
				.where(
					and(
						inArray(schema.lorebookEntries.anchorEntryId, e),
						ne(schema.lorebookEntries.lorebookId, bookId)
					)
				),
			tx
				.select({ id: schema.scenes.id })
				.from(schema.scenes)
				.where(
					and(
						inArray(schema.scenes.historyEntryId, e),
						or(
							isNull(schema.scenes.lorebookId),
							ne(schema.scenes.lorebookId, bookId)
						)
					)
				),
			tx
				.select({ id: schema.loreRedlines.id })
				.from(schema.loreRedlines)
				.where(
					and(
						inArray(schema.loreRedlines.entryId, e),
						isNotNull(schema.loreRedlines.sessionId)
					)
				)
		)
	}
	if (memberIds.length) {
		const m = [...memberIds]
		lengths.push(
			tx
				.select({ id: schema.sceneCharacters.id })
				.from(schema.sceneCharacters)
				.where(inArray(schema.sceneCharacters.bindingId, m)),
			tx
				.select({ id: schema.sessionCharacters.id })
				.from(schema.sessionCharacters)
				.where(inArray(schema.sessionCharacters.castMemberId, m)),
			tx
				.select({ id: schema.sessionPersonas.id })
				.from(schema.sessionPersonas)
				.where(inArray(schema.sessionPersonas.castMemberId, m)),
			tx
				.select({ id: schema.messages.id })
				.from(schema.messages)
				.where(inArray(schema.messages.castMemberId, m)),
			tx
				.select({ id: schema.sessionMessages.id })
				.from(schema.sessionMessages)
				.where(inArray(schema.sessionMessages.castMemberId, m)),
			tx
				.select({ id: schema.lorebookBindings.id })
				.from(schema.lorebookBindings)
				.where(
					and(
						inArray(schema.lorebookBindings.overlayOf, m),
						ne(schema.lorebookBindings.lorebookId, bookId)
					)
				),
			tx
				.select({ id: schema.lorebookEntries.id })
				.from(schema.lorebookEntries)
				.where(
					and(
						inArray(schema.lorebookEntries.anchorBindingId, m),
						ne(schema.lorebookEntries.lorebookId, bookId)
					)
				),
			tx
				.select({ id: schema.narrativeRelationships.id })
				.from(schema.narrativeRelationships)
				.where(
					and(
						ne(schema.narrativeRelationships.lorebookId, bookId),
						or(
							inArray(schema.narrativeRelationships.fromNodeId, m),
							inArray(schema.narrativeRelationships.toNodeId, m)
						)
					)
				)
		)
	}
	// One query at a time: a transaction handle is one connection.
	let n = 0
	for (const q of lengths) n += (await q).length
	return n
}

/**
 * A primer on a row already here: the row follows the release whole (the
 * header's rule). True when anything was written. Rows another lorebook or a
 * session still names are kept and named in `problems`.
 */
async function upgradePrimer(
	db: Db,
	primer: PrimerDecl,
	book: typeof schema.lorebooks.$inferSelect,
	mark: ProvidedBookMark,
	version: string,
	problems: string[]
): Promise<boolean> {
	if (compareVersions(version, mark.version) < 0) return false // a newer build wrote it
	const sha256 = primerShaOf(primer)
	if (mark.sha256 === sha256 && mark.cast) {
		// A new build, the same primer: just move the version.
		if (mark.version === version) return false
		await saveMark(db, book, { ...mark, version })
		return false
	}
	const items = primerItems(primer.content)
	let written = 0
	await db.transaction(async (tx) => {
		const [fresh] = await tx
			.select({
				extraJson: schema.lorebooks.extraJson,
				uuid: schema.lorebooks.uuid
			})
			.from(schema.lorebooks)
			.where(eq(schema.lorebooks.id, book.id))
		// The mark as it stands now: `disabled` has one writer and may have moved.
		const current =
			(fresh && markedBook(fresh.extraJson, fresh.uuid)) ?? mark
		const live = new Map(
			(
				await tx
					.select()
					.from(schema.lorebookEntries)
					.where(eq(schema.lorebookEntries.lorebookId, book.id))
			).map((r) => [r.id, r])
		)
		await tx.execute(sql`select pg_advisory_xact_lock(${book.id})`)
		const next: Record<string, ProvidedEntryMark> = {}
		for (const item of items) {
			const up = hashCanonicalJson(item)
			const known = current.entries[item.key]
			const row = known ? live.get(known.id) : undefined
			if (!known || !row) {
				// New upstream, or deleted by the person: written from the file, at the end of its type.
				const [created] = await tx
					.insert(schema.lorebookEntries)
					.values(
						primerItemRow(
							item,
							book.id,
							await nextPosition(
								tx as unknown as Db,
								book.id,
								item.typeId.replace(/@\d+$/, "")
							)
						)
					)
					.returning()
				next[item.key] = {
					id: created.id,
					hash: rowHashOf(created),
					up
				}
				written++
				continue
			}
			// Exactly what the same file item wrote: nothing to rewrite.
			if (rowHashOf(row) === known.hash && known.up === up) {
				next[item.key] = known
				continue
			}
			const values = primerItemRow(item, book.id, row.position) as Record<
				string,
				unknown
			>
			const set: Record<string, unknown> = {}
			for (const c of CONTENT_COLUMNS)
				if (values[c] !== undefined) set[c] = values[c]
			const [updated] = await tx
				.update(schema.lorebookEntries)
				.set(set as never)
				.where(eq(schema.lorebookEntries.id, known.id))
				.returning()
			next[item.key] = { id: known.id, hash: rowHashOf(updated), up }
			written++
		}
		// The cast, by key; a mark with none finds its card-less members by name, once.
		const members = await tx
			.select()
			.from(schema.lorebookBindings)
			.where(eq(schema.lorebookBindings.lorebookId, book.id))
			.orderBy(asc(schema.lorebookBindings.id))
		const memberRows = new Map(members.map((r) => [r.id, r]))
		const bases = new Map<number, typeof schema.characterVersions.$inferSelect>()
		if (members.length)
			for (const v of await tx
				.select()
				.from(schema.characterVersions)
				.where(
					inArray(
						schema.characterVersions.castMemberId,
						members.map((r) => r.id)
					)
				))
				if (
					v.castMemberId != null &&
					v.retiredOrder == null &&
					isBaseVersion(v)
				)
					bases.set(v.castMemberId, v)
		const claimed = new Set<number>()
		const memberOf = new Map<string, number>()
		const nextCast: Record<string, ProvidedCastMark> = {}
		for (const m of primer.content.cast) {
			const known = current.cast?.[m.key]
			let row = known ? memberRows.get(known.binding) : undefined
			if (row && claimed.has(row.id)) row = undefined
			if (!row && !current.cast)
				row = members.find(
					(r) =>
						!claimed.has(r.id) &&
						r.characterId == null &&
						r.name === m.name
				)
			if (!row) {
				const id = await insertPrimerMember(tx as unknown as Db, book.id, m)
				memberOf.set(m.key, id)
				nextCast[m.key] = castMarkOf(m, id)
				written++
				continue
			}
			claimed.add(row.id)
			const base = bases.get(row.id)
			const name = base?.name ?? row.name
			const description = base?.description ?? row.description ?? ""
			const changes: { name?: string; description?: string } = {}
			if (name !== m.name) changes.name = m.name
			if (description !== m.description) changes.description = m.description
			if (Object.keys(changes).length) {
				// The member's own words, on its base version: the member edit's writer.
				await writeCastVersion(tx as unknown as Db, {
					member: row.id,
					changes,
					writtenBy: "plugin:core",
					at: { branchId: null, date: null, personalPosition: null }
				})
				written++
			}
			memberOf.set(m.key, row.id)
			nextCast[m.key] = castMarkOf(m, row.id)
		}

		// A row the release does not ship goes through the delete steps the
		// entry door and the cast delete run.
		const keptEntries = new Set(Object.values(next).map((e) => e.id))
		const doomedEntries = [...live.keys()].filter((id) => !keptEntries.has(id))
		const doomedMembers = members
			.map((r) => r.id)
			.filter((id) => !claimed.has(id))
		let kept = 0
		// An entry the release keeps never goes by the anchor cascade.
		if (doomedEntries.length && keptEntries.size)
			await tx
				.update(schema.lorebookEntries)
				.set({ anchorEntryId: null })
				.where(
					and(
						eq(schema.lorebookEntries.lorebookId, book.id),
						inArray(schema.lorebookEntries.id, [...keptEntries]),
						inArray(schema.lorebookEntries.anchorEntryId, doomedEntries)
					)
				)
		if (doomedMembers.length)
			await tx
				.update(schema.lorebookEntries)
				.set({ anchorBindingId: null })
				.where(
					and(
						eq(schema.lorebookEntries.lorebookId, book.id),
						inArray(schema.lorebookEntries.anchorBindingId, doomedMembers)
					)
				)
		const entryRoots: number[] = []
		let entryGone: number[] = []
		for (const id of doomedEntries) {
			const filed = await withEverythingFiledUnder(tx as unknown as Db, [id])
			const named = await namedElsewhere(
				tx as unknown as Db,
				book.id,
				filed,
				[]
			)
			if (named) kept += named
			else {
				entryRoots.push(id)
				entryGone = [...new Set([...entryGone, ...filed])]
			}
		}
		if (entryRoots.length) {
			await deletePlaceStats(tx as unknown as Db, entryGone)
			await sweepLoreEntryRankings(tx as unknown as Db, entryGone)
			await foldRelationshipsUndatedBy(
				tx as unknown as Db,
				inArray(schema.lorebookEntries.id, entryRoots)
			)
			await tx
				.delete(schema.lorebookEntries)
				.where(inArray(schema.lorebookEntries.id, entryRoots))
			written += entryRoots.length
		}
		const memberGone: number[] = []
		for (const id of doomedMembers) {
			const named = await namedElsewhere(tx as unknown as Db, book.id, [], [id])
			if (named) kept += named
			else memberGone.push(id)
		}
		if (memberGone.length) {
			await deleteOwnerStats(tx as unknown as Db, ["cast_member"], memberGone)
			await tx
				.delete(schema.lorebookBindings)
				.where(inArray(schema.lorebookBindings.id, memberGone))
			written += memberGone.length
		}
		if (kept)
			problems.push(
				`${primer.id}: kept ${kept} rows another lorebook or a session still names`
			)

		// Ways out, ties, lead links and sheet values: cleared, then written from the release.
		await tx
			.delete(schema.narrativeRelationships)
			.where(eq(schema.narrativeRelationships.lorebookId, book.id))
		const memberIds = (
			await tx
				.select({ id: schema.lorebookBindings.id })
				.from(schema.lorebookBindings)
				.where(eq(schema.lorebookBindings.lorebookId, book.id))
		).map((r) => r.id)
		const entryIds = (
			await tx
				.select({ id: schema.lorebookEntries.id })
				.from(schema.lorebookEntries)
				.where(eq(schema.lorebookEntries.lorebookId, book.id))
		).map((r) => r.id)
		const templateLayer = and(
			isNull(schema.attributeValues.sessionId),
			isNull(schema.attributeValues.branchId),
			isNull(schema.attributeValues.historyEntryId),
			isNull(schema.attributeValues.sceneId),
			isNull(schema.attributeValues.validFromMessageId)
		)
		for (const [ownerKind, ids] of [
			["cast_member", memberIds],
			["location", entryIds]
		] as const)
			if (ids.length)
				await tx
					.delete(schema.attributeValues)
					.where(
						and(
							eq(schema.attributeValues.ownerKind, ownerKind),
							inArray(schema.attributeValues.ownerId, ids),
							templateLayer
						)
					)
		await writePrimerLinks(tx as unknown as Db, {
			lorebookId: book.id,
			primer,
			entryOf: new Map(Object.entries(next).map(([key, e]) => [key, e.id])),
			memberOf
		})

		// The row's own columns are the release's.
		const c = primer.content
		await tx
			.update(schema.lorebooks)
			.set({
				name: i18nText(primer.name) ?? primer.id,
				description: i18nText(primer.description) ?? "",
				primaryRuleset: primer.ruleset,
				rulesetVersion: null,
				storyCalendar: c.calendar ?? null,
				...clockColumns((c.clock as never) ?? null),
				extraJson: {
					...((fresh?.extraJson ?? {}) as object),
					provided: {
						...current,
						version,
						sha256,
						entries: next,
						cast: nextCast
					}
				}
			})
			.where(eq(schema.lorebooks.id, book.id))
	})
	if (written) {
		try {
			const { queueImportedBook } = await import(
				"$lib/server/sockets/lorebooks"
			)
			queueImportedBook(book.id, book.name)
		} catch (e) {
			console.error("A provided primer was not queued for search:", e)
		}
	}
	return true
}
