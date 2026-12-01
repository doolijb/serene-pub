/**
 * 🚧 **A line the table hears** from a person's own edit (2026-10-18, the
 * 100-turn walk #35: _Give to…_ moved a potion from one sheet to another
 * and nobody was told). The widget names it with its write
 * (`set-attribute-value`'s `say`); here, once the write has landed, it is
 * written on the session's **table channel** — the voiceless folio the genre's
 * shape declares for its rolls and reckonings (`table: true`, read with
 * `tableChannelOf`) —
 * anchored to the newest line of a story lane everyone at the table reads, so
 * the Story draws it inline under that line and a delete of that line takes it too. A session whose genre
 * keeps no table channel writes nothing: the change lines under the story
 * already say what moved.
 */
import { and, desc, eq, inArray } from "drizzle-orm"
import { tableChannelOf } from "@serene-pub/sdk"
import { liveMessageWhere } from "$lib/server/messages/store"
import * as schema from "$lib/server/db/schema"

type Db = any

/** Write `text` as a table line on the channel the session genre's shape declares as its table (`tableChannelOf`), when it declares one; the row written, else null. */
export async function sayOnTable(
	db: Db,
	io: unknown,
	sessionId: number,
	text: string
): Promise<{ id: number } | null> {
	const line = text.replace(/\s+/g, " ").trim().slice(0, 200)
	if (!line) return null
	const [session] = await db
		.select({ genreId: schema.sessions.genreId })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	if (!session?.genreId) return null
	const { getSessionGenre } = await import("$lib/server/pipelines/entities/sessionGenres")
	const shape = (await getSessionGenre(db, session.genreId))?.shape as { channels?: unknown } | undefined
	const { sharedStoryChannelsOf } = await import("$lib/server/channels/storyChannels")
	const table = tableChannelOf(shape)
	if (!table) return null
	// The newest line of a story lane every reader of the table may read: the moment the line belongs to.
	const [anchor] = await db
		.select({ id: schema.sessionMessages.id })
		.from(schema.sessionMessages)
		.where(
			and(
				eq(schema.sessionMessages.sessionId, sessionId),
				inArray(schema.sessionMessages.channel, sharedStoryChannelsOf(shape)),
				// 🚧 The live history (RF fix 5): the line's insert replaces the
				// forward stack, so a rewound row is no anchor.
				liveMessageWhere()
			)
		)
		.orderBy(desc(schema.sessionMessages.id))
		.limit(1)
	const { insertLegacy, attachParts } = await import("$lib/server/messages/store")
	const row = await insertLegacy(db, {
		sessionId,
		role: "assistant",
		channel: table,
		content: line,
		metadata: (anchor ? { anchorMessageId: anchor.id } : { tableLine: true }) as any
	})
	if (io) {
		const { broadcastToSessionUsers } = await import("$lib/server/sockets/utils/broadcastHelpers")
		const [sessionMessage] = await attachParts(db, [row])
		await broadcastToSessionUsers(io as any, sessionId, "sessionMessage", { sessionMessage })
	}
	return { id: row.id }
}
