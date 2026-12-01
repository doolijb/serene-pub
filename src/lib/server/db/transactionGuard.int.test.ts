/**
 * The transaction guard: an outer-handle query inside its own transaction is a
 * thrown error, not a process-wide hang.
 *
 * The first case is the hazard itself, on a bare client, raced against a
 * timer: it is what every other case is measured against, and the reason
 * the guard throws rather than warns under test.
 */
import { describe, expect, test, vi } from "vitest"
import { PGlite } from "@electric-sql/pglite"
import { DrizzleQueryError, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/pglite"
import { driverErrorOf } from "$lib/server/db/errors"
import {
	databaseQuiet,
	guardTransactions,
	TransactionDeadlockError
} from "$lib/server/db/transactionGuard"

vi.setConfig({ testTimeout: 30_000 })

/** The road, or the timer: a deadlocked promise never settles on its own. */
function within<T>(ms: number, road: Promise<T>): Promise<T | "hung"> {
	let timer: ReturnType<typeof setTimeout> | undefined
	const hung = new Promise<"hung">((resolve) => {
		timer = setTimeout(() => resolve("hung"), ms)
	})
	return Promise.race([road, hung]).finally(() => clearTimeout(timer))
}

async function freshDb() {
	const client = new PGlite()
	const db = drizzle(client)
	await db.execute(sql`create table things (id serial primary key, name text)`)
	return { client, db }
}

describe("without the guard", () => {
	test("a select on the outer handle inside a transaction never returns", async () => {
		const { db } = await freshDb()
		// Not awaited past the race: the transaction below holds PGlite's
		// mutex for the rest of this client's life. The client is dropped
		// with the test.
		const road = db.transaction(async () => {
			await db.select().from(sql`things`)
		})
		road.catch(() => {})
		expect(await within(1_000, road)).toBe("hung")
	})
})

describe("with the guard, in throw mode", () => {
	test("a select on the outer handle inside a transaction is refused, naming the query and the transaction", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "throw")
		const road = db.transaction(async (tx) => {
			await tx.execute(sql`insert into things (name) values ('inside')`)
			await db.select().from(sql`things`)
		})
		// The guard throws from inside `client.query`, so drizzle (0.44+)
		// wraps the refusal like any failed query: the guard's own error, and
		// its message, are the wrapper's `.cause`.
		const err = await within(5_000, road).catch((e) => e)
		expect(err).toBeInstanceOf(DrizzleQueryError)
		const refusal = driverErrorOf(err)
		expect(refusal).toBeInstanceOf(TransactionDeadlockError)
		expect((refusal as Error).message).toMatch(/OUTER database handle/)
		expect((refusal as Error).message).toMatch(
			/The transaction was opened at:/
		)
		// The transaction rolled back and the mutex is free: the handle works.
		const rows = await db.execute(sql`select count(*)::int as n from things`)
		expect((rows.rows[0] as { n: number }).n).toBe(0)
	})

	test("a second outer transaction inside a transaction is refused the same way", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "throw")
		const road = db.transaction(async () => {
			await db.transaction(async (tx) => {
				await tx.execute(sql`select 1`)
			})
		})
		await expect(within(5_000, road)).rejects.toBeInstanceOf(
			TransactionDeadlockError
		)
	})

	test("a transaction that uses its own handle throughout — nested savepoints included — commits", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "throw")
		await db.transaction(async (tx) => {
			await tx.execute(sql`insert into things (name) values ('one')`)
			await tx.transaction(async (inner) => {
				await inner.execute(sql`insert into things (name) values ('two')`)
			})
			await tx.select().from(sql`things`)
		})
		const rows = await db.execute(sql`select count(*)::int as n from things`)
		expect((rows.rows[0] as { n: number }).n).toBe(2)
	})

	test("a query after the transaction settled is outside it", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "throw")
		const after = async () => {
			await db.transaction(async (tx) => {
				await tx.execute(sql`insert into things (name) values ('first')`)
			})
			// The same async context as the transaction call, after it: the
			// marker is scoped to the callback and this is not inside it.
			return await db.execute(sql`select count(*)::int as n from things`)
		}
		const rows = await after()
		expect((rows.rows[0] as { n: number }).n).toBe(1)
	})

	test("wrapping twice wraps once", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "throw")
		const once = client.query
		guardTransactions(client, "throw")
		expect(client.query).toBe(once)
		await db.execute(sql`select 1`)
	})
})

describe("with the guard, in warn mode", () => {
	test("a hit is logged at error level and the query is not refused", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "warn")
		const logged = vi.spyOn(console, "error").mockImplementation(() => {})
		try {
			// Spawned from inside the transaction, not awaited by it: in
			// warn mode the sentence is logged and the query queues behind
			// the commit exactly as an unguarded one would. (An IIFE, because
			// a drizzle query is a lazy thenable that reaches the client only
			// when awaited — and this one has to reach it while the
			// transaction is still open.)
			let spawned: Promise<unknown> | undefined
			await db.transaction(async (tx) => {
				await tx.execute(sql`insert into things (name) values ('x')`)
				spawned = (async () =>
					await db.execute(sql`select count(*)::int as n from things`))()
			})
			const rows = (await within(5_000, spawned!)) as {
				rows: Array<{ n: number }>
			}
			expect(rows).not.toBe("hung")
			expect(rows.rows[0]!.n).toBe(1)
			expect(logged).toHaveBeenCalledTimes(1)
			expect(String(logged.mock.calls[0]![0])).toMatch(
				/OUTER database handle/
			)
		} finally {
			logged.mockRestore()
		}
	})
})

// 2026-10-30: closing PGlite under a query in flight throws, and under an open
// transaction aborts it; the shutdown waits for quiet before it closes.
describe("databaseQuiet", () => {
	// Work that spans event-loop turns is a transaction awaiting between its
	// statements (a query alone runs PGlite's WASM synchronously on this thread).
	const holdTransaction = (db: Awaited<ReturnType<typeof freshDb>>["db"], ms: number, done: () => void) =>
		db.transaction(async (t) => {
			await t.execute(sql`insert into things (name) values ('a')`)
			await new Promise((r) => setTimeout(r, ms))
			done()
		})

	test("waits out an open transaction, and says when it timed out instead", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "throw")
		expect(await databaseQuiet(client, 50)).toBe(true)

		let committed = false
		const tx = holdTransaction(db, 200, () => (committed = true))
		expect(await databaseQuiet(client, 5_000)).toBe(true)
		expect(committed).toBe(true)
		await tx

		let late = false
		const slow = holdTransaction(db, 500, () => (late = true))
		expect(await databaseQuiet(client, 50)).toBe(false)
		expect(late).toBe(false)
		await slow
		expect(await databaseQuiet(client, 50)).toBe(true)
		await client.close()
	})
})

// A statement that fails inside a transaction aborts it; a body that catches the
// failure and carries on loses its writes at commit. The guard reports it.
describe("swallowed statement failures", () => {
	const failing = sql`insert into things (id, name) values (1, 'dup')`

	test("a body that catches a failed statement and returns is refused, naming statement and cause", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "throw")
		await db.execute(failing)
		const road = db.transaction(async (tx) => {
			try {
				await tx.execute(failing)
			} catch {
				// swallowed on purpose
			}
		})
		await expect(road).rejects.toThrow(
			/continued after a failed statement.*insert into "?things|continued after a failed statement.*insert into things/s
		)
		await expect(road).rejects.toThrow(/duplicate key|unique/i)
	})

	test("a failure that propagates is the original error", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "throw")
		await db.execute(failing)
		const err = await db
			.transaction(async (tx) => {
				await tx.execute(failing)
			})
			.catch((e) => e)
		expect(String(err?.message)).not.toMatch(/continued after a failed statement/)
		expect(err).toBeInstanceOf(DrizzleQueryError)
	})

	test("a nested transaction that fails and is caught commits the outer write", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "throw")
		await db.execute(failing)
		await db.transaction(async (tx) => {
			try {
				await tx.transaction(async (inner) => {
					await inner.execute(failing)
				})
			} catch {
				// the savepoint rolled back; the outer transaction is intact
			}
			await tx.execute(sql`insert into things (id, name) values (2, 'outer')`)
		})
		const rows = await db.execute(
			sql`select count(*)::int as n from things where name = 'outer'`
		)
		expect((rows.rows[0] as { n: number }).n).toBe(1)
	})

	test("a clean body commits and the wrap adds no statement", async () => {
		const { client, db } = await freshDb()
		// Counted at the engine's own door: what reaches the transaction handle.
		const seen: string[] = []
		const originalTransaction = client.transaction.bind(client)
		client.transaction = ((cb: (tx: any) => Promise<any>) =>
			originalTransaction((tx: any) => {
				const query = tx.query.bind(tx)
				tx.query = (...args: any[]) => {
					seen.push(String(args[0]))
					return query(...args)
				}
				return cb(tx)
			})) as typeof client.transaction
		guardTransactions(client, "throw")
		await db.transaction(async (tx) => {
			await tx.execute(sql`insert into things (name) values ('a')`)
			await tx.execute(sql`insert into things (name) values ('b')`)
		})
		expect(seen.length).toBe(2)
		const rows = await db.execute(sql`select count(*)::int as n from things`)
		expect((rows.rows[0] as { n: number }).n).toBe(2)
	})

	// The 18 engine itself refuses to commit a transaction Postgres has already
	// rolled back, so the guard's warning is followed by the engine's rejection.
	test("in production mode it logs one warning, and the engine rejects the commit", async () => {
		const { client, db } = await freshDb()
		guardTransactions(client, "warn")
		await db.execute(failing)
		const warned = vi.spyOn(console, "error").mockImplementation(() => {})
		try {
			await expect(
				db.transaction(async (tx) => {
					try {
						await tx.execute(failing)
					} catch {
						// swallowed on purpose
					}
				})
			).rejects.toThrow(/rolled back instead of committed/)
			expect(warned).toHaveBeenCalledTimes(1)
			expect(String(warned.mock.calls[0]![0])).toMatch(
				/continued after a failed statement/
			)
		} finally {
			warned.mockRestore()
		}
	})
})
