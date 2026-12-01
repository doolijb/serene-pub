/**
 * 🚧 **Genre provisos, read by the host** (owner ruling G3D, 2026-11-18: a rule like honour
 * mode is a genre setting its pipelines can reference).
 *
 * Purpose: answer "which field of this session's genre carries this rule, and what is its
 * value in force" for the rules core enforces (keeping every turn, sheet latitude, item-move
 * latitude, the tool kinds), so no host site looks for a field by a spelling of its own.
 *
 * Owns: the host's one read of a proviso's field and value (`provisoValueOf` pure,
 * `sessionProvisoValue` for a session).
 *
 * Does NOT own: the proviso names, their validation or the field lookup (the SDK's
 * `provisoFieldOf`); what a rule does (the gates that ask); the cascade (`sessionGenres.ts`);
 * the stored `genre_fields` values (unchanged).
 */
import { provisoFieldOf, type GenreProviso, type ProvisoSide } from "@serene-pub/sdk"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import {
	cascadeSessionFields,
	getSessionGenre,
	STANDARD_GENRE_ID,
	type SessionGenre
} from "$lib/server/pipelines/entities/sessionGenres"

export type ProvisoValue = { field: string; value: unknown }

/** The field the genre names for a proviso, with its value in `fields`; `null` when it names none. Pure. */
export function provisoValueOf(
	genre: SessionGenre | null,
	fields: Record<string, unknown>,
	proviso: GenreProviso,
	side?: ProvisoSide
): ProvisoValue | null {
	const field = provisoFieldOf(genre, proviso, side)
	return field === null ? null : { field, value: fields[field] }
}

/**
 * A session's proviso field and the value in force (stored, preset, pinned, default).
 * One session read, one genre read. Best-effort: a failed read is `null`.
 */
export async function sessionProvisoValue(
	db: Db,
	sessionId: number,
	proviso: GenreProviso,
	side?: ProvisoSide
): Promise<ProvisoValue | null> {
	try {
		const [session] = await db
			.select({
				genreId: schema.sessions.genreId,
				presetId: schema.sessions.presetId,
				genreFields: schema.sessions.genreFields
			})
			.from(schema.sessions)
			.where(eq(schema.sessions.id, sessionId))
			.limit(1)
		if (!session) return null
		const genre = await getSessionGenre(db, session.genreId ?? STANDARD_GENRE_ID)
		const fields = await cascadeSessionFields(db, session, genre)
		return provisoValueOf(genre, fields, proviso, side)
	} catch {
		return null
	}
}
