/**
 * ⏳ The `seat-names` boot pass: a live card-less player seat that holds a cast
 * member and has no seat name is given the member's shown name, so the person
 * who holds it can write as it (`isCardlessPlayerSeat` reads the name). The
 * seat movers write the name on every new move; this fills the seats a move
 * left nameless before they did. One transaction; a second boot finds no such
 * seat and writes nothing.
 */
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { membersAsRead } from "$lib/server/cast/memberAsRead"

export async function seatNames(db: Db): Promise<{ named: number }> {
	const sp = schema.sessionPersonas
	return db.transaction(async (tx) => {
		const rows = await tx
			.select({ id: sp.id, sessionId: sp.sessionId, castMemberId: sp.castMemberId })
			.from(sp)
			.where(
				and(
					isNull(sp.personaId),
					isNotNull(sp.castMemberId),
					isNull(sp.removedAt),
					sql`coalesce(btrim(${sp.seatName}), '') = ''`
				)
			)
		let named = 0
		for (const row of rows) {
			const shown = (
				(await membersAsRead(tx, [row.castMemberId!], { sessionId: row.sessionId })).get(
					row.castMemberId!
				)?.shownName ?? ""
			).trim()
			if (!shown) continue
			await tx.update(sp).set({ seatName: shown }).where(eq(sp.id, row.id))
			named++
		}
		return { named }
	})
}
