/**
 * The administrators' notification for a suspect table (kind
 * `core:notification/engine-check-found@1`): the table check after a database
 * engine move found a table whose index lists rows that its file does not hold.
 *
 * One writer, two steps. The start that moved the database *holds* the suspect
 * table names (`holdSuspectTables`, called by the engine note's writer); the
 * start-up runner *raises* them once the administrators' accounts exist
 * (`raiseHeldTableCheckNotice`) — on a 0.5.3 folder they are restored from the
 * attic after the note is written. Raising empties the hold, so a start raises
 * it once. The hold is memory only: a process that dies between the two loses
 * the notification, and the History note remains.
 *
 * A leaf: it imports nothing that imports `db/index.ts` at module top level.
 */
import { eq } from "drizzle-orm"
import * as schema from "./schema"
import { ENGINE_CHECK_FOUND, regardingFor } from "$lib/shared/notifications/kinds"

let held: string[] = []

/** Names as stored, joined the way the History note joins them. */
export function joinTableNames(tables: readonly string[]): string {
	return tables.length <= 1
		? (tables[0] ?? "")
		: `${tables.slice(0, -1).join(", ")} and ${tables[tables.length - 1]}`
}

export function holdSuspectTables(tables: readonly string[]): void {
	held = [...tables]
}

/** Best effort: a failure logs a warning and the start continues. No query when nothing is held. */
export async function raiseHeldTableCheckNotice(db: Db): Promise<void> {
	if (held.length === 0) return
	const tables = held
	held = []
	try {
		const admins = await db
			.select({ id: schema.users.id })
			.from(schema.users)
			.where(eq(schema.users.isAdmin, true))
		const { raiseNotification } = await import("$lib/server/notifications/store")
		await raiseNotification(
			{
				userIds: admins.map((a) => a.id),
				kind: ENGINE_CHECK_FOUND.id,
				regarding: regardingFor.engineCheckFound(),
				href: "/admin/history?type=data-upgrade&id=engine-conversion",
				vars: { tables: joinTableNames(tables) }
			},
			db
		)
	} catch (error) {
		console.warn(
			"[db] The table check found a suspect table but the administrators' notification could not be raised:",
			error
		)
	}
}
