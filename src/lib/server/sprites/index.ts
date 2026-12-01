/**
 * Sprites — the server half (DESIGN-sprites §3, ~/.claude/plans).
 *
 * A card's or a cast member's art: named **sprite sets**, each holding
 * labelled **sprites**, each pointing at one `files` row. Everything that
 * reads or writes those two tables goes through here, so the three rules
 * below live in one place:
 *
 *  1. **Exactly one default set per owner** (a card or a cast member),
 *     created the first time the owner gains a sprite
 *     (`ensureDefaultSpriteSet`). A cast member's `spriteSet` resolves to it
 *     whenever the name it asks for is missing.
 *  2. **A sprite image is an ordinary file** — a card's sprite is a character
 *     file (`files.character_id` is its provenance); a member's sprite is its
 *     book's file (`files.lorebook_id`) — so it inherits that parent's
 *     visibility (`canViewMedia`) — and the sprite row is its ROLE. The
 *     gallery reads roles to leave sprites out (`spriteFileIds`).
 *  3. **Deleting a sprite deletes its file only when nothing else wears it.**
 *     `createMedia` dedupes on (user, hash), so one file can be a sprite, the
 *     avatar and a gallery image at once; removing one role must not break the
 *     others.
 *
 * `copySpriteSets` is the one copy of sets between owners: card → member (a
 * member that loses its card keeps the card's art as its own, owner 2026-11-05
 * copy rule; `copySpriteSetsToMember`) and member or card → card (Copy to my
 * characters, `characters/cardFromMember.ts`).
 *
 * Every function takes the database handle it should use, so a caller inside
 * `db.transaction(async (tx) => …)` passes `tx` (the outer handle deadlocks
 * PGlite — see `db/transactionGuard.ts`).
 */

import { and, asc, desc, eq, inArray, isNotNull, max, ne, sql } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { cardsNow } from "$lib/server/cast/seatedCast"
import { createMedia, deleteFile } from "$lib/server/media"
import { isServerFailure } from "$lib/server/imports/importFailure"
import {
	DEFAULT_SPRITE_SET_NAME,
	normalizeSpriteName,
	type SpriteOrigin,
	type SpriteSetView
} from "$lib/shared/sprites"

export type { SpriteSetView, SpriteView } from "$lib/shared/sprites"

export type SpriteSetRow = typeof schema.spriteSets.$inferSelect
export type SpriteRow = typeof schema.sprites.$inferSelect

/**
 * 🚧 Whose sprite sets: a card's, or a cast member's own — exactly one,
 * `sprite_sets_one_owner_check`. Every function below that takes an owner also
 * takes a bare number, which is a card id, so card-only callers are unchanged.
 */
export type SpriteOwner = { characterId: number } | { castMemberId: number }

function asOwner(owner: number | SpriteOwner): SpriteOwner {
	return typeof owner === "number" ? { characterId: owner } : owner
}

/** The `sprite_sets` owner column condition for an owner. */
function ownerWhere(owner: number | SpriteOwner) {
	const o = asOwner(owner)
	return "characterId" in o
		? eq(schema.spriteSets.characterId, o.characterId)
		: eq(schema.spriteSets.castMemberId, o.castMemberId)
}

/** Ceilings on what one import may add. A card is untrusted input. */
export const SPRITE_IMPORT_LIMITS = {
	/** Sprites per import, across every set. */
	count: 512,
	/** Bytes per sprite image. */
	bytes: 16 * 1024 * 1024,
	/** Bytes per import, summed. */
	totalBytes: 256 * 1024 * 1024
}

/** Every set of an owner with its sprites, default first, then by position. */
export async function listSpriteSets(
	db: Db,
	owner: number | SpriteOwner
): Promise<SpriteSetView[]> {
	const sets = await db.query.spriteSets.findMany({
		where: ownerWhere(owner),
		orderBy: [asc(schema.spriteSets.position), asc(schema.spriteSets.id)],
		with: {
			sprites: {
				orderBy: [asc(schema.sprites.label), asc(schema.sprites.position)],
				with: {
					file: {
						columns: { id: true, uuid: true, rev: true, frame: true }
					}
				}
			}
		}
	})
	return sets
		.map((s) => ({
			id: s.id,
			name: s.name,
			isDefault: s.isDefault,
			position: s.position,
			sprites: s.sprites.map((p) => ({
				id: p.id,
				label: p.label,
				position: p.position,
				source: p.source as SpriteOrigin,
				media: p.file
					? {
							id: p.file.id,
							uuid: p.file.uuid,
							rev: p.file.rev,
							frame: p.file.frame ?? null
						}
					: null
			}))
		}))
		.sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
}

/**
 * The owner's default set, created on first need.
 *
 * Race-safe on the partial unique index: a concurrent creator loses the
 * insert, and the re-read finds the winner.
 *
 * `opts.flagDefault: false` leaves every default flag as it is: a set of
 * the default name is used or created unflagged (a locked cast member's
 * default set is not changed by a run).
 */
export async function ensureDefaultSpriteSet(
	db: Db,
	owner: number | SpriteOwner,
	opts: { flagDefault?: boolean } = {}
): Promise<SpriteSetRow> {
	const flagDefault = opts.flagDefault !== false
	const found = await db.query.spriteSets.findFirst({
		where: and(ownerWhere(owner), eq(schema.spriteSets.isDefault, true))
	})
	if (found) return found
	// A set with the default NAME but no flag (a set renamed back, say) is
	// promoted rather than duplicated — the name is unique per owner.
	const named = await db.query.spriteSets.findFirst({
		where: and(
			ownerWhere(owner),
			eq(schema.spriteSets.name, DEFAULT_SPRITE_SET_NAME.toLowerCase())
		)
	})
	if (named && !flagDefault) return named
	if (named) {
		const [row] = await db
			.update(schema.spriteSets)
			.set({ isDefault: true })
			.where(eq(schema.spriteSets.id, named.id))
			.returning()
		return row
	}
	const inserted = await db
		.insert(schema.spriteSets)
		.values({
			...asOwner(owner),
			name: DEFAULT_SPRITE_SET_NAME.toLowerCase(),
			isDefault: flagDefault,
			position: 0
		})
		.onConflictDoNothing()
		.returning()
	if (inserted[0]) return inserted[0]
	const winner = await db.query.spriteSets.findFirst({
		where: and(ownerWhere(owner), eq(schema.spriteSets.isDefault, true))
	})
	if (!winner) throw new Error("Could not create the default sprite set.")
	return winner
}

/** A set of this owner by name, or null. Names are normalised first. */
export async function findSpriteSetByName(
	db: Db,
	owner: number | SpriteOwner,
	name: string
): Promise<SpriteSetRow | null> {
	const key = normalizeSpriteName(name)
	if (!key) return null
	return (
		(await db.query.spriteSets.findFirst({
			where: and(ownerWhere(owner), eq(schema.spriteSets.name, key))
		})) ?? null
	)
}

/** Load a set and check it belongs to the owner. Throws otherwise. */
export async function requireSpriteSet(
	db: Db,
	owner: number | SpriteOwner,
	setId: number
): Promise<SpriteSetRow> {
	const set = await db.query.spriteSets.findFirst({
		where: and(eq(schema.spriteSets.id, setId), ownerWhere(owner))
	})
	if (!set) throw new Error("Sprite set not found.")
	return set
}

/** Create a named set. The first set an owner gets becomes the default. */
export async function createSpriteSet(
	db: Db,
	owner: number | SpriteOwner,
	name: string
): Promise<SpriteSetRow> {
	const key = normalizeSpriteName(name)
	if (!key) throw new Error("A sprite set needs a name.")
	if (await findSpriteSetByName(db, owner, key)) {
		throw new Error(`There is already a sprite set named "${key}".`)
	}
	const hasDefault = await db.query.spriteSets.findFirst({
		where: and(ownerWhere(owner), eq(schema.spriteSets.isDefault, true)),
		columns: { id: true }
	})
	const [{ top }] = await db
		.select({ top: max(schema.spriteSets.position) })
		.from(schema.spriteSets)
		.where(ownerWhere(owner))
	const [row] = await db
		.insert(schema.spriteSets)
		.values({
			...asOwner(owner),
			name: key,
			isDefault: !hasDefault,
			position: (top ?? -1) + 1
		})
		.returning()
	return row
}

/**
 * Rename a set.
 *
 * ⚠ A cast amendment names a set by NAME (DESIGN-sprites §2.2), so a rename
 * strands any amendment that named the old one; those fall back to the default
 * set and say so on the receipt. The editor warns before renaming for that
 * reason — this function does not rewrite amendments, because it cannot know
 * which books use this card.
 */
export async function renameSpriteSet(
	db: Db,
	owner: number | SpriteOwner,
	setId: number,
	name: string
): Promise<SpriteSetRow> {
	const set = await requireSpriteSet(db, owner, setId)
	const key = normalizeSpriteName(name)
	if (!key) throw new Error("A sprite set needs a name.")
	if (key === set.name) return set
	const clash = await findSpriteSetByName(db, owner, key)
	if (clash) throw new Error(`There is already a sprite set named "${key}".`)
	const [row] = await db
		.update(schema.spriteSets)
		.set({ name: key })
		.where(eq(schema.spriteSets.id, setId))
		.returning()
	return row
}

/** Make a set the default. The previous default stays, as an ordinary set. */
export async function setDefaultSpriteSet(
	db: Db,
	owner: number | SpriteOwner,
	setId: number
): Promise<void> {
	await requireSpriteSet(db, owner, setId)
	await db.transaction(async (tx) => {
		await tx
			.update(schema.spriteSets)
			.set({ isDefault: false })
			.where(and(ownerWhere(owner), eq(schema.spriteSets.isDefault, true)))
		await tx
			.update(schema.spriteSets)
			.set({ isDefault: true })
			.where(eq(schema.spriteSets.id, setId))
	})
}

/**
 * Delete a set and its sprites.
 *
 * The default set can be deleted only when it is the owner's last set —
 * otherwise a cast member's fallback would silently change to "no sprites".
 * Make another set the default first.
 */
export async function deleteSpriteSet(
	db: Db,
	owner: number | SpriteOwner,
	setId: number
): Promise<void> {
	const set = await requireSpriteSet(db, owner, setId)
	if (set.isDefault) {
		const others = await db.query.spriteSets.findFirst({
			where: and(ownerWhere(owner), ne(schema.spriteSets.id, setId)),
			columns: { id: true }
		})
		if (others) {
			throw new Error(
				"Make another sprite set the default before deleting this one."
			)
		}
	}
	const fileIds = (
		await db
			.select({ fileId: schema.sprites.fileId })
			.from(schema.sprites)
			.where(
				and(
					eq(schema.sprites.spriteSetId, setId),
					isNotNull(schema.sprites.fileId)
				)
			)
	).map((r) => r.fileId as number)
	await db.delete(schema.spriteSets).where(eq(schema.spriteSets.id, setId))
	for (const fileId of new Set(fileIds)) await releaseSpriteFile(db, fileId)
}

/** The next free position under (set, label). */
async function nextPosition(
	db: Db,
	setId: number,
	label: string
): Promise<number> {
	const [{ top }] = await db
		.select({ top: max(schema.sprites.position) })
		.from(schema.sprites)
		.where(
			and(eq(schema.sprites.spriteSetId, setId), eq(schema.sprites.label, label))
		)
	return (top ?? -1) + 1
}

export type AddSpriteInput = SpriteOwner & {
	userId: number
	/** The target set; omitted = the default set. */
	setId?: number
	label: string
	bytes: Buffer | Uint8Array
	filename?: string | null
	source: SpriteOrigin
}

/**
 * Store an image and add it as a sprite.
 *
 * An **empty sprite** already waiting under that label is filled rather than
 * a variant added beside it — "add the standard set" makes slots, and the
 * first upload into a slot is meant to land in it.
 *
 * `createMedia` sniffs the bytes, so a card's lying `ext` never matters, and
 * refuses a non-image. A card's image is that character's file; a member's is
 * its **book's** file (`lorebook_bindings.lorebook_id`), never a card's.
 */
export async function addSprite(
	db: Db,
	input: AddSpriteInput
): Promise<SpriteRow> {
	const label = normalizeSpriteName(input.label)
	if (!label) throw new Error("A sprite needs a label.")
	const owner: SpriteOwner =
		"characterId" in input
			? { characterId: input.characterId }
			: { castMemberId: input.castMemberId }
	const set = input.setId
		? await requireSpriteSet(db, owner, input.setId)
		: await ensureDefaultSpriteSet(db, owner)
	const provenance =
		"characterId" in owner
			? { characterId: owner.characterId }
			: { lorebookId: await memberBookId(db, owner.castMemberId) }

	const { file } = await createMedia(db, {
		userId: input.userId,
		...provenance,
		bytes: input.bytes,
		filename: input.filename ?? null
	})

	return placeSpriteFile(db, set.id, label, file.id, input.source)
}

/** The book a cast member lives in. Throws when the member is gone. */
async function memberBookId(db: Db, castMemberId: number): Promise<number> {
	const row = await db.query.lorebookBindings.findFirst({
		where: eq(schema.lorebookBindings.id, castMemberId),
		columns: { lorebookId: true }
	})
	if (!row) throw new Error("Cast member not found.")
	return row.lorebookId
}

/**
 * Put a stored file under a sprite label in a set — the one placement rule
 * every way in shares (an upload, a generated picture):
 *
 *  1. the same file already under this label: nothing to add;
 *  2. an **empty sprite** waiting under the label: filled;
 *  3. otherwise a **variant** beside what is there — never a replacement.
 *
 * `label` must already be normalised (`normalizeSpriteName`).
 */
export async function placeSpriteFile(
	db: Db,
	setId: number,
	label: string,
	fileId: number,
	source: SpriteOrigin
): Promise<SpriteRow> {
	const same = await db.query.sprites.findFirst({
		where: and(
			eq(schema.sprites.spriteSetId, setId),
			eq(schema.sprites.label, label),
			eq(schema.sprites.fileId, fileId)
		)
	})
	if (same) return same

	const empty = await db.query.sprites.findFirst({
		where: and(
			eq(schema.sprites.spriteSetId, setId),
			eq(schema.sprites.label, label),
			sql`${schema.sprites.fileId} IS NULL`
		),
		orderBy: [asc(schema.sprites.position)]
	})
	if (empty) {
		const [row] = await db
			.update(schema.sprites)
			.set({ fileId, source })
			.where(eq(schema.sprites.id, empty.id))
			.returning()
		return row
	}

	const [row] = await db
		.insert(schema.sprites)
		.values({
			spriteSetId: setId,
			label,
			position: await nextPosition(db, setId, label),
			fileId,
			source
		})
		.returning()
	return row
}

/**
 * Add empty sprites for labels the set does not have yet — "Add the standard
 * set". Labels already present (with or without an image) are left alone.
 */
export async function addEmptySprites(
	db: Db,
	owner: number | SpriteOwner,
	setId: number | undefined,
	labels: readonly string[]
): Promise<number> {
	const set = setId
		? await requireSpriteSet(db, owner, setId)
		: await ensureDefaultSpriteSet(db, owner)
	const present = new Set(
		(
			await db
				.select({ label: schema.sprites.label })
				.from(schema.sprites)
				.where(eq(schema.sprites.spriteSetId, set.id))
		).map((r) => r.label)
	)
	const wanted = [...new Set(labels.map(normalizeSpriteName))].filter(
		(l) => l && !present.has(l)
	)
	if (wanted.length === 0) return 0
	await db.insert(schema.sprites).values(
		wanted.map((label) => ({
			spriteSetId: set.id,
			label,
			position: 0,
			fileId: null,
			source: "upload"
		}))
	)
	return wanted.length
}

/** Load a sprite and check its set belongs to the owner. Throws otherwise. */
async function requireSprite(
	db: Db,
	owner: number | SpriteOwner,
	spriteId: number
): Promise<SpriteRow> {
	const [row] = await db
		.select({ sprite: schema.sprites })
		.from(schema.sprites)
		.innerJoin(
			schema.spriteSets,
			eq(schema.spriteSets.id, schema.sprites.spriteSetId)
		)
		.where(and(eq(schema.sprites.id, spriteId), ownerWhere(owner)))
	if (!row) throw new Error("Sprite not found.")
	return row.sprite
}

/** Move a sprite to another label (appended after that label's variants). */
export async function relabelSprite(
	db: Db,
	owner: number | SpriteOwner,
	spriteId: number,
	label: string
): Promise<SpriteRow> {
	const sprite = await requireSprite(db, owner, spriteId)
	const key = normalizeSpriteName(label)
	if (!key) throw new Error("A sprite needs a label.")
	if (key === sprite.label) return sprite
	const [row] = await db
		.update(schema.sprites)
		.set({
			label: key,
			position: await nextPosition(db, sprite.spriteSetId, key)
		})
		.where(eq(schema.sprites.id, spriteId))
		.returning()
	return row
}

/** Move a sprite to another set of the same owner, keeping its label. */
export async function moveSprite(
	db: Db,
	owner: number | SpriteOwner,
	spriteId: number,
	toSetId: number
): Promise<SpriteRow> {
	const sprite = await requireSprite(db, owner, spriteId)
	await requireSpriteSet(db, owner, toSetId)
	if (sprite.spriteSetId === toSetId) return sprite
	const [row] = await db
		.update(schema.sprites)
		.set({
			spriteSetId: toSetId,
			position: await nextPosition(db, toSetId, sprite.label)
		})
		.where(eq(schema.sprites.id, spriteId))
		.returning()
	return row
}

/**
 * Put one label's variants in the order given. Ids not under that (set,
 * label) are ignored.
 *
 * Two passes because `(set, label, position)` is unique and a reorder is a
 * permutation: every row first moves to a position no row holds, then to its
 * place.
 */
export async function reorderSpriteVariants(
	db: Db,
	owner: number | SpriteOwner,
	setId: number,
	label: string,
	orderedIds: number[]
): Promise<void> {
	await requireSpriteSet(db, owner, setId)
	const key = normalizeSpriteName(label)
	const rows = await db
		.select({ id: schema.sprites.id })
		.from(schema.sprites)
		.where(
			and(eq(schema.sprites.spriteSetId, setId), eq(schema.sprites.label, key))
		)
	const allowed = new Set(rows.map((r) => r.id))
	const ids = orderedIds.filter((id) => allowed.has(id))
	for (const id of rows.map((r) => r.id)) if (!ids.includes(id)) ids.push(id)
	await db.transaction(async (tx) => {
		for (const [i, id] of ids.entries()) {
			await tx
				.update(schema.sprites)
				.set({ position: 1_000_000 + i })
				.where(eq(schema.sprites.id, id))
		}
		for (const [i, id] of ids.entries()) {
			await tx
				.update(schema.sprites)
				.set({ position: i })
				.where(eq(schema.sprites.id, id))
		}
	})
}

/** Delete one sprite, and its file when nothing else wears it. */
export async function deleteSprite(
	db: Db,
	owner: number | SpriteOwner,
	spriteId: number
): Promise<void> {
	const sprite = await requireSprite(db, owner, spriteId)
	await db.delete(schema.sprites).where(eq(schema.sprites.id, spriteId))
	if (sprite.fileId) await releaseSpriteFile(db, sprite.fileId)
}

/**
 * Delete a file a sprite stopped pointing at — but only when it has no other
 * role and no other parent: no other sprite, no character's avatar, no member's
 * gallery, and no session or message (a file there is part of a conversation).
 *
 * Deliberately conservative. A kept file is recoverable by the cleanup tool;
 * a deleted avatar is a broken face everywhere it was shown.
 */
async function releaseSpriteFile(db: Db, fileId: number): Promise<void> {
	const stillSprite = await db.query.sprites.findFirst({
		where: eq(schema.sprites.fileId, fileId),
		columns: { id: true }
	})
	if (stillSprite) return
	// Any character version (card or cast, retired ones included) holding the file as its face keeps it.
	const avatar = await db.query.characterVersions.findFirst({
		where: eq(schema.characterVersions.faceMediaId, fileId),
		columns: { id: true }
	})
	if (avatar) return
	// A cast member's gallery linking the file keeps it too.
	const gallery = await db.query.castMemberFiles.findFirst({
		where: eq(schema.castMemberFiles.fileId, fileId),
		columns: { id: true }
	})
	if (gallery) return
	const file = await db.query.files.findFirst({
		where: eq(schema.files.id, fileId),
		columns: { sessionId: true, messageId: true }
	})
	if (!file || file.sessionId || file.messageId) return
	await deleteFile(db, fileId)
}

/**
 * The files of an owner that are sprites and NOT its avatar — what the
 * gallery leaves out. A member has no avatar exception: its face lives on its
 * versions, not here. For a card the avatar stays in the gallery even when the same bytes
 * are also a sprite (a RisuAI card's `neutral` is often the icon).
 */
export async function spriteFileIds(
	db: Db,
	owner: number | SpriteOwner
): Promise<Set<number>> {
	const o = asOwner(owner)
	const character =
		"characterId" in o
			? (await cardsNow(db, [o.characterId])).get(o.characterId)
			: undefined
	const rows = await db
		.select({ fileId: schema.sprites.fileId })
		.from(schema.sprites)
		.innerJoin(
			schema.spriteSets,
			eq(schema.spriteSets.id, schema.sprites.spriteSetId)
		)
		.where(and(ownerWhere(o), isNotNull(schema.sprites.fileId)))
	const ids = new Set(rows.map((r) => r.fileId as number))
	if (character?.avatarMediaId) ids.delete(character.avatarMediaId)
	return ids
}

/** One image to import as a sprite. */
export interface SpriteImportItem {
	/** Target set name; omitted = the default set. Created when missing. */
	set?: string
	label: string
	bytes: Buffer | Uint8Array
	filename?: string | null
}

export interface SpriteImportResult {
	added: number
	/** Items refused, with the reason, for the import's warning list. */
	skipped: { label: string; reason: string }[]
}

/**
 * Import sprites for an owner — a card, a member, a SillyTavern folder.
 *
 * Enforces `SPRITE_IMPORT_LIMITS` before storing anything past a ceiling, and
 * never throws for one bad image: an image `createMedia` refuses (not an
 * image, a corrupt file) is skipped and reported, and the rest still land.
 */
export async function importSprites(
	db: Db,
	userId: number,
	owner: number | SpriteOwner,
	items: readonly SpriteImportItem[],
	source: SpriteOrigin
): Promise<SpriteImportResult> {
	const result: SpriteImportResult = { added: 0, skipped: [] }
	let total = 0
	const setIds = new Map<string, number>()
	for (const [index, item] of items.entries()) {
		const label = normalizeSpriteName(item.label) || `sprite ${index + 1}`
		if (result.added >= SPRITE_IMPORT_LIMITS.count) {
			result.skipped.push({ label, reason: "too many sprites in one import" })
			continue
		}
		if (item.bytes.length > SPRITE_IMPORT_LIMITS.bytes) {
			result.skipped.push({ label, reason: "image too large" })
			continue
		}
		if (total + item.bytes.length > SPRITE_IMPORT_LIMITS.totalBytes) {
			result.skipped.push({ label, reason: "import too large" })
			continue
		}
		try {
			const setKey = normalizeSpriteName(item.set ?? "")
			let setId: number | undefined
			if (setKey) {
				setId = setIds.get(setKey)
				if (setId === undefined) {
					// The default set first, so a card whose sets are all named
					// still gets a default that is not one of them by accident.
					await ensureDefaultSpriteSet(db, owner)
					const set =
						(await findSpriteSetByName(db, owner, setKey)) ??
						(await createSpriteSet(db, owner, setKey))
					setId = set.id
					setIds.set(setKey, setId)
				}
			}
			await addSprite(db, {
				userId,
				...asOwner(owner),
				setId,
				label,
				bytes: item.bytes,
				filename: item.filename ?? null,
				source
			})
			total += item.bytes.length
			result.added++
		} catch (e) {
			result.skipped.push({ label, reason: spriteSkipReason(e, owner, label) })
		}
	}
	return result
}

/**
 * Why one sprite was left behind, as the import's warning says it: the
 * refusal's own words (not an image, a corrupt file), or — for the server's
 * own failure (`isServerFailure`: a query, the disk, a bug) — a plain phrase,
 * with the whole error in the server log. A card's label reaches the query,
 * so a card can make the database fail on purpose; its text never reaches
 * the person.
 */
function spriteSkipReason(
	e: unknown,
	owner: number | SpriteOwner,
	label: string
): string {
	if (isServerFailure(e) || !(e instanceof Error) || !e.message) {
		const o = asOwner(owner)
		const who =
			"characterId" in o
				? `Character ${o.characterId}`
				: `Cast member ${o.castMemberId}`
		console.error(`[sprites] ${who}'s sprite "${label}" was not saved:`, e)
		return "the server could not save it; the server log has the details"
	}
	return e.message
}

/**
 * Every character's sprite labels with an image, by set name — the shape a
 * picker and a renderer read. One query for many characters.
 */
export async function spriteLabelsFor(
	db: Db,
	characterIds: readonly number[]
): Promise<
	Map<number, { defaultSet: string | null; sets: Map<string, string[]> }>
> {
	const out = new Map<
		number,
		{ defaultSet: string | null; sets: Map<string, string[]> }
	>()
	if (characterIds.length === 0) return out
	const rows = await db
		.select({
			characterId: schema.spriteSets.characterId,
			set: schema.spriteSets.name,
			isDefault: schema.spriteSets.isDefault,
			label: schema.sprites.label
		})
		.from(schema.sprites)
		.innerJoin(
			schema.spriteSets,
			eq(schema.spriteSets.id, schema.sprites.spriteSetId)
		)
		.where(
			and(
				inArray(schema.spriteSets.characterId, [...characterIds]),
				isNotNull(schema.sprites.fileId)
			)
		)
	for (const r of rows) {
		// s27-S1 (2026-11-05): a sprite set may belong to a cast member instead of a card; this reader is per card.
		if (r.characterId === null) continue
		let entry = out.get(r.characterId)
		if (!entry) {
			entry = { defaultSet: null, sets: new Map() }
			out.set(r.characterId, entry)
		}
		if (r.isDefault) entry.defaultSet = r.set
		const labels = entry.sets.get(r.set) ?? []
		if (!labels.includes(r.label)) labels.push(r.label)
		entry.sets.set(r.set, labels)
	}
	return out
}

/**
 * Every cast member's OWN sprite labels with an image, by set name — the same
 * shape and query as `spriteLabelsFor`, keyed by `sprite_sets.cast_member_id`.
 * ⚠ Not `spriteLabelsFor` (a card's sets): a member's sets are never a card's.
 */
export async function spriteLabelsForMembers(
	db: Db,
	memberIds: readonly number[]
): Promise<
	Map<number, { defaultSet: string | null; sets: Map<string, string[]> }>
> {
	const out = new Map<
		number,
		{ defaultSet: string | null; sets: Map<string, string[]> }
	>()
	if (memberIds.length === 0) return out
	const rows = await db
		.select({
			castMemberId: schema.spriteSets.castMemberId,
			set: schema.spriteSets.name,
			isDefault: schema.spriteSets.isDefault,
			label: schema.sprites.label
		})
		.from(schema.sprites)
		.innerJoin(
			schema.spriteSets,
			eq(schema.spriteSets.id, schema.sprites.spriteSetId)
		)
		.where(
			and(
				inArray(schema.spriteSets.castMemberId, [...memberIds]),
				isNotNull(schema.sprites.fileId)
			)
		)
	for (const r of rows) {
		if (r.castMemberId === null) continue
		let entry = out.get(r.castMemberId)
		if (!entry) {
			entry = { defaultSet: null, sets: new Map() }
			out.set(r.castMemberId, entry)
		}
		if (r.isDefault) entry.defaultSet = r.set
		const labels = entry.sets.get(r.set) ?? []
		if (!labels.includes(r.label)) labels.push(r.label)
		entry.sets.set(r.set, labels)
	}
	return out
}

/**
 * 🚧 One owner's sprite sets copied onto another owner — card → member (owner
 * 2026-11-05: a feature that cannot survive without the card is copied to the
 * member) and member or card → card (Copy to my characters). Answers how many
 * sets and sprites it handled.
 *
 * `fileFor` answers the file the target wears for a source file: the caller
 * passes the media module's re-owning helper (the same owner shares the file
 * row, another owner gets its own) — this module never decides that.
 *
 * A target that already owns a set **with an image** gets nothing: those sets
 * are already its art and the source's were never shown (`choices.ts`), which
 * also makes a second call a no-op. Otherwise each source set (default first,
 * then position) lands in the member's set of the same name, or a new one; the
 * member's default becomes the one carrying the card's default's name. An
 * empty sprite stays empty under its label. The source's rows are never changed.
 * Everything runs on `tx`.
 */
export async function copySpriteSets(
	tx: Db,
	from: SpriteOwner,
	to: SpriteOwner,
	fileFor: (fileId: number) => Promise<number>
): Promise<{ sets: number; sprites: number }> {
	const [ownImage] = await tx
		.select({ id: schema.sprites.id })
		.from(schema.sprites)
		.innerJoin(
			schema.spriteSets,
			eq(schema.spriteSets.id, schema.sprites.spriteSetId)
		)
		.where(and(ownerWhere(to), isNotNull(schema.sprites.fileId)))
		.limit(1)
	if (ownImage) return { sets: 0, sprites: 0 }

	const sourceSets = await tx.query.spriteSets.findMany({
		where: ownerWhere(from),
		orderBy: [
			desc(schema.spriteSets.isDefault),
			asc(schema.spriteSets.position),
			asc(schema.spriteSets.id)
		],
		with: { sprites: { orderBy: [asc(schema.sprites.id)] } }
	})
	const result = { sets: 0, sprites: 0 }
	for (const sourceSet of sourceSets) {
		const targetSet =
			(await findSpriteSetByName(tx, to, sourceSet.name)) ??
			(
				await tx
					.insert(schema.spriteSets)
					.values({
						...to,
						name: sourceSet.name,
						isDefault: false,
						position: sourceSet.position
					})
					.returning()
			)[0]
		if (sourceSet.isDefault) {
			await tx
				.update(schema.spriteSets)
				.set({ isDefault: false })
				.where(
					and(ownerWhere(to), eq(schema.spriteSets.isDefault, true))
				)
			await tx
				.update(schema.spriteSets)
				.set({ isDefault: true })
				.where(eq(schema.spriteSets.id, targetSet.id))
		}
		// Labels in the source's order (first appearance), variants by position.
		const labels: string[] = []
		for (const sprite of sourceSet.sprites) {
			if (!labels.includes(sprite.label)) labels.push(sprite.label)
		}
		for (const label of labels) {
			const variants = sourceSet.sprites
				.filter((p) => p.label === label)
				.sort((a, b) => a.position - b.position || a.id - b.id)
			for (const sprite of variants) {
				if (sprite.fileId !== null) {
					await placeSpriteFile(
						tx,
						targetSet.id,
						label,
						await fileFor(sprite.fileId),
						sprite.source as SpriteOrigin
					)
				} else {
					const present = await tx.query.sprites.findFirst({
						where: and(
							eq(schema.sprites.spriteSetId, targetSet.id),
							eq(schema.sprites.label, label)
						),
						columns: { id: true }
					})
					if (!present) {
						await tx.insert(schema.sprites).values({
							spriteSetId: targetSet.id,
							label,
							position: 0,
							fileId: null,
							source: sprite.source
						})
					}
				}
				result.sprites++
			}
		}
		result.sets++
	}
	return result
}

/** 🚧 A card's sprite sets become a cast member's own: `copySpriteSets` from the card to the member. */
export async function copySpriteSetsToMember(
	tx: Db,
	cardId: number,
	castMemberId: number,
	fileFor: (fileId: number) => Promise<number>
): Promise<{ sets: number; sprites: number }> {
	return copySpriteSets(
		tx,
		{ characterId: cardId },
		{ castMemberId },
		fileFor
	)
}
