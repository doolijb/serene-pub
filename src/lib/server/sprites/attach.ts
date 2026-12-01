/**
 * 🚧 `core:outlet/attach-sprite@1`'s write (DESIGN-image-generation §6.3,
 * §4.11; I5): file each keyed picture a run drew as a sprite of the card.
 *
 * The host's commit calls this; nothing else should. The rules are the
 * contract's: a keyed picture lands under the sprite label its key was drawn
 * for (an empty sprite first, else a variant — never a replacement); an
 * unkeyed picture is ignored; a key that brought no picture is `missing`.
 *
 * Refused unless the person the run acts as owns the card or is an admin
 * (for a cast member: may edit its lorebook, `canEditCastMember`). A picture
 * must be the run person's own file or already the card's (the member's) — a
 * media reference is an address anyone could type, and a sprite would
 * re-publish whatever it names under the card's visibility. A member's
 * pictures are its book owner's files, the book as provenance.
 */

import { forPeople } from "$lib/server/pipelines/runtime/host.types"
import { and, eq, isNull } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { fileForOwner, getMediaByUuid } from "$lib/server/media"
import { castMemberLockedAgainstRuns } from "$lib/shared/lorebooks/runLocks"
import { canEditCastMember } from "$lib/server/cast/memberAccess"
import {
	ensureDefaultSpriteSet,
	findSpriteSetByName,
	placeSpriteFile
} from "$lib/server/sprites"
import { normalizeSpriteName } from "$lib/shared/sprites"

export class AttachSpriteRefusal extends Error {
	/** `forPeople` marks a message the people in the session can act on; unmarked messages are detail. */
	constructor(message: string, opts?: { forPeople?: boolean }) {
		super(message)
		if (opts?.forPeople) forPeople(this, message)
	}
}

export interface AttachSpritesInput {
	/** The card to fill — name this or `castMemberId`, never both. */
	characterId?: number
	/** 🚧 The cast member to fill — name this or `characterId`, never both. */
	castMemberId?: number
	/** The set to fill, by name; blank or gone = the default set. */
	setName?: string | null
	/** The pictures — `MediaRef`s, each with the series `key` it was drawn for. */
	media: unknown
	/** The series asked for: `{ key, vars: { label } }` per item. */
	series?: unknown
	/** Who the run acts as. */
	userId: number
}

export interface AttachSpritesResult {
	setId: number
	setName: string
	attached: Array<{ label: string; spriteId: number; fileId: number }>
	/** Labels the series asked for that came back with no picture. */
	missing: string[]
	/** What the run left as it was, in words (a locked member's default set). */
	notes: string[]
}

/** May this person fill this card's sprites: its owner, or an admin. */
export async function mayFillSprites(
	db: Db,
	userId: number,
	characterId: number
): Promise<boolean> {
	const character = await db.query.characters.findFirst({
		where: eq(schema.characters.id, characterId),
		columns: { id: true, userId: true }
	})
	if (!character) return false
	if (character.userId === userId) return true
	const user = await db.query.users.findFirst({
		where: eq(schema.users.id, userId),
		columns: { isAdmin: true }
	})
	return !!user?.isAdmin
}

/** The key → sprite label map a series carries; a key with no label is its own label. */
export function labelsByKey(series: unknown): Map<string, string> {
	const out = new Map<string, string>()
	if (!Array.isArray(series)) return out
	for (const item of series) {
		if (!item || typeof item !== "object") continue
		const key = (item as { key?: unknown }).key
		if (key === undefined || key === null) continue
		const vars = (item as { vars?: Record<string, unknown> }).vars
		const label = normalizeSpriteName(vars?.label) || normalizeSpriteName(String(key))
		if (label) out.set(String(key), label)
	}
	return out
}

export async function attachGeneratedSprites(
	db: Db,
	input: AttachSpritesInput
): Promise<AttachSpritesResult> {
	if ((input.characterId == null) === (input.castMemberId == null))
		throw new AttachSpriteRefusal(
			"name a character or a cast member, not both."
		)
	const member =
		input.castMemberId != null
			? await canEditCastMember(db, input.castMemberId, input.userId)
			: null
	if (input.castMemberId != null) {
		if (!member)
			throw new AttachSpriteRefusal(
				"only someone who can edit this cast member's lorebook can add sprites to it.",
				{ forPeople: true }
			)
	} else if (!(await mayFillSprites(db, input.userId, input.characterId!)))
		throw new AttachSpriteRefusal(
			"only the card's owner or an admin can add sprites to it.",
			{ forPeople: true }
		)
	const owner = member
		? { castMemberId: member.id }
		: { characterId: input.characterId! }

	// A lock passes added art, but a run never changes which set is the
	// default on a locked member.
	let locked = false
	let memberName: string | null = null
	if (member) {
		const [row] = await db
			.select({
				name: schema.lorebookBindings.name,
				castMemberLock: schema.lorebookBindings.castMemberLock
			})
			.from(schema.lorebookBindings)
			.where(eq(schema.lorebookBindings.id, member.id))
			.limit(1)
		locked = !!row && castMemberLockedAgainstRuns(row)
		memberName = row?.name ?? null
	}
	const set =
		(input.setName
			? await findSpriteSetByName(db, owner, input.setName)
			: null) ??
		(await ensureDefaultSpriteSet(db, owner, { flagDefault: !locked }))
	const notes =
		locked && !set.isDefault
			? [
					`'${memberName ?? `cast member ${member!.id}`}' is locked, so this run added its sprites without making a default set.`
				]
			: []

	const byKey = labelsByKey(input.series)
	const items = Array.isArray(input.media)
		? input.media
		: input.media
			? [input.media]
			: []

	const attached: AttachSpritesResult["attached"] = []
	const got = new Set<string>()
	for (const item of items) {
		if (!item || typeof item !== "object") continue
		const ref = item as { uuid?: unknown; key?: unknown; kind?: unknown }
		// Surplus the host kept with no key context: not a sprite.
		if (ref.key === undefined || ref.key === null || ref.key === "") continue
		if (ref.kind !== undefined && ref.kind !== "image") continue
		const key = String(ref.key)
		const label = byKey.get(key) ?? normalizeSpriteName(key)
		if (!label || typeof ref.uuid !== "string") continue
		const file = await getMediaByUuid(db, ref.uuid)
		if (!file) continue
		let fileId = file.id
		if (member) {
			const isMembers =
				file.userId === member.bookOwnerId &&
				file.lorebookId === member.lorebookId
			if (file.userId !== input.userId && !isMembers)
				throw new AttachSpriteRefusal(
					"a picture handed to it is neither yours nor this cast member's.",
					{ forPeople: true }
				)
			if (file.userId !== member.bookOwnerId)
				// The run person is not the book's owner (a session's notes
				// editor): the member's picture is the owner's own copy.
				fileId = await fileForOwner(db, file.id, {
					userId: member.bookOwnerId,
					lorebookId: member.lorebookId
				})
			else if (file.characterId == null && file.lorebookId == null)
				// The owner's own file nobody else claims: the book is its provenance.
				await db
					.update(schema.files)
					.set({ lorebookId: member.lorebookId })
					.where(
						and(
							eq(schema.files.id, file.id),
							isNull(schema.files.characterId),
							isNull(schema.files.lorebookId)
						)
					)
		} else {
			if (file.userId !== input.userId && file.characterId !== input.characterId)
				throw new AttachSpriteRefusal(
					"a picture handed to it is neither yours nor this card's.",
					{ forPeople: true }
				)
			// Provenance: the picture becomes the card's file (its visibility,
			// its gallery rule). Only a file nobody else claims is stamped.
			if (file.characterId == null)
				await db
					.update(schema.files)
					.set({ characterId: input.characterId })
					.where(
						and(eq(schema.files.id, file.id), isNull(schema.files.characterId))
					)
		}
		const row = await placeSpriteFile(db, set.id, label, fileId, "generated")
		attached.push({ label, spriteId: row.id, fileId })
		got.add(key)
	}

	const missing = [...byKey.entries()]
		.filter(([key]) => !got.has(key))
		.map(([, label]) => label)

	return { setId: set.id, setName: set.name, attached, missing, notes }
}
