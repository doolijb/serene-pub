/**
 * The one PGlite deadlock, made loud.
 *
 * PGlite is a single connection behind a transaction mutex: `db.transaction`
 * holds it until the callback settles, and every query issued on the OUTER
 * handle — `db.select()`, `db.query.x.findFirst()`, `db.execute()`, a second
 * `db.transaction()` — waits for it. A transaction callback that awaits one
 * of those therefore waits on itself, forever, silently: no error, no
 * timeout, and the mutex it holds stops every other query in the process
 * behind it. Drizzle's `tx` handle is the only one a transaction may use,
 * and that includes every helper it calls.
 *
 * This wraps the PGlite client once so the mistake is a thrown error at the
 * call site instead of a process-wide hang: the transaction callback runs
 * under an `AsyncLocalStorage` marker, and an outer-handle query issued from
 * inside that async context while the transaction is still open is refused
 * with a sentence naming both the query and where the transaction was
 * opened. The marker is scoped to the callback, so a query issued after the
 * transaction settled — the code after `await db.transaction(...)` — is not
 * inside it and runs as it always did.
 *
 * ⚠ **Do not spawn deferred outer-handle work from inside a transaction.**
 * The async context travels through `setTimeout`, `void promise` and
 * `queueMicrotask`, so a fire-and-forget query scheduled from a transaction
 * callback and running while the transaction is still open is refused too —
 * correctly, in that it would have queued behind the commit rather than
 * deadlocked, but it is refused. Schedule such work after the transaction
 * returns. No transaction body in the codebase does this today (audited
 * 2026-09-17), and a body that needs to is a body that should hand the
 * work to its caller.
 *
 * `mode` decides what a hit does: `throw` refuses the query (dev and test —
 * the run fails at once, with the stacks); `warn` logs the same sentence at
 * error level and lets the query proceed (production — the hang still names
 * its cause in the log, and nothing that would have worked is refused).
 *
 * A second rule rides the same wrap: **a transaction body never continues
 * after a failed statement.** A statement that fails inside a transaction
 * aborts it, so a body that catches the failure and carries on loses every
 * write it made, at commit, without a word. A rejected statement on `tx`
 * flags the transaction; a successful `rollback to savepoint` for a
 * savepoint opened before the failure clears it (a nested transaction that
 * fails and is caught by the outer body is the legitimate way to try a
 * write). A body that resolves while flagged is reported by `mode`, as
 * above. A body that rejects is not: the failure propagated.
 */

import { AsyncLocalStorage } from "node:async_hooks"

/** The client surface this wraps: PGlite's public query doors and its transaction. */
export interface GuardableClient {
	query(...args: any[]): Promise<any>
	exec(...args: any[]): Promise<any>
	transaction(callback: (tx: any) => Promise<any>): Promise<any>
}

export type TransactionGuardMode = "throw" | "warn"

interface OpenTransaction {
	open: boolean
	/** Where `db.transaction` was called, for the sentence. */
	openedAt: string
	/** Work deferred with {@link afterTransaction}, run once the transaction settles. */
	after?: Array<() => void>
}

const context = new AsyncLocalStorage<OpenTransaction>()

/** Clients already wrapped — wrapping twice would check twice for nothing. */
const guarded = new WeakSet<object>()

export class TransactionDeadlockError extends Error {
	constructor(message: string) {
		super(message)
		this.name = "TransactionDeadlockError"
	}
}

/** A stack with this module's own frames cut off the top. */
function stackOf(skip = 2): string {
	const stack = new Error().stack ?? ""
	return stack.split("\n").slice(1 + skip).join("\n")
}

function sentence(what: string, opened: OpenTransaction): string {
	return (
		`${what} on the OUTER database handle while a transaction is open on it — ` +
		`on PGlite that waits on the transaction's own mutex forever. Use the ` +
		`transaction's \`tx\` handle for every query inside it (and pass \`tx\` to ` +
		`every helper it calls), or run this after the transaction returns.\n` +
		`The query was issued at:\n${stackOf()}\n` +
		`The transaction was opened at:\n${opened.openedAt}`
	)
}

/**
 * Run `fn` once the transaction this code runs inside has settled (committed
 * or rolled back), or now when it runs inside none. For work that must use the
 * OUTER handle and cannot be handed `tx` — a fire-and-forget write a callback
 * deep in another subsystem makes (the plugin hook log): inside the
 * transaction it would wait on the transaction's own mutex.
 */
export function afterTransaction(fn: () => void): void {
	const opened = context.getStore()
	if (opened?.open) (opened.after ??= []).push(fn)
	else fn()
}

/**
 * Is this code running inside an open transaction? For a caller that would
 * otherwise have to query the OUTER handle and cannot be handed `tx` (the
 * plugin sandbox loading a person's annex for a hook): it declines instead of
 * waiting on the transaction's own mutex.
 */
export function insideTransaction(): boolean {
	return context.getStore()?.open === true
}

/**
 * Wrap `client` so an outer-handle query inside its own transaction is a
 * loud failure. Idempotent per client; safe to call on every construction.
 */
export function guardTransactions(
	client: GuardableClient,
	mode: TransactionGuardMode
): void {
	if (guarded.has(client)) return
	guarded.add(client)

	const refuse = (what: string): void => {
		const opened = context.getStore()
		if (!opened?.open) return
		const message = sentence(what, opened)
		if (mode === "throw") throw new TransactionDeadlockError(message)
		console.error(`[db] ${message}`)
	}

	const originalTransaction = client.transaction.bind(client)
	const originalQuery = client.query.bind(client)
	const originalExec = client.exec.bind(client)
	const work = workOf(client)

	client.transaction = async (callback) => {
		// A transaction opened on the outer handle inside another one is the
		// same wait on the same mutex. (A nested `tx.transaction` is a
		// savepoint on the transaction's own handle and never reaches here.)
		refuse("a transaction was opened")
		const marker: OpenTransaction = { open: true, openedAt: stackOf(2) }
		work.begin()
		try {
			return await originalTransaction((tx) =>
				context.run(marker, async () => {
					const watch = watchStatements(tx)
					try {
						const result = await callback(tx)
						if (watch.failed) reportSwallowed(watch.failed, mode)
						return result
					} finally {
						// Settled — the commit or rollback that follows is PGlite's
						// own, and anything scheduled to run after it is not a
						// wait on this transaction.
						marker.open = false
					}
				})
			)
		} finally {
			work.end()
			// Committed or rolled back: what waited for that runs now, on the outer handle.
			for (const fn of marker.after?.splice(0) ?? [])
				try {
					fn()
				} catch (e) {
					console.error("[db] work deferred past a transaction failed:", e)
				}
		}
	}
	client.query = async (...args) => {
		refuse("a query was issued")
		work.begin()
		try {
			return await originalQuery(...args)
		} finally {
			work.end()
		}
	}
	client.exec = async (...args) => {
		refuse("a statement was executed")
		work.begin()
		try {
			return await originalExec(...args)
		} finally {
			work.end()
		}
	}
}

/** The first statement that failed inside a transaction and was not rolled back to a savepoint. */
interface FailedStatement {
	statement: string
	reason: string
	/** Position in the transaction's statement order; savepoints opened earlier can undo it. */
	at: number
}

const SAVEPOINT = /^\s*savepoint\s+("?[\w$]+"?)/i
const RELEASE = /^\s*release\s+(?:savepoint\s+)?("?[\w$]+"?)/i
const ROLLBACK_TO = /^\s*rollback\s+(?:work\s+|transaction\s+)?to\s+(?:savepoint\s+)?("?[\w$]+"?)/i

/**
 * After a statement fails inside a transaction, Postgres refuses every later
 * statement until a rollback to a savepoint opened before the failure; a body
 * that catches the failure and carries on loses its writes at commit. Every
 * statement Drizzle issues in a transaction passes through the transaction
 * handle's `query` or `exec`, so those two are the narrowest point: a
 * rejection is recorded, a successful rollback to an earlier savepoint (a
 * caught nested transaction) clears it. PGlite's own `tx.sql` tagged template
 * and `tx.rollback()` do not pass through them and are not watched: server
 * code reaches the transaction through Drizzle only.
 */
function watchStatements(tx: any): { failed?: FailedStatement } {
	const state: { failed?: FailedStatement } = {}
	const savepoints = new Map<string, number>()
	let order = 0
	const track = (original: (...args: any[]) => Promise<any>) =>
		async (...args: any[]) => {
			const statement = typeof args[0] === "string" ? args[0] : ""
			const at = ++order
			try {
				const result = await original(...args)
				const opened = SAVEPOINT.exec(statement)?.[1]
				if (opened) savepoints.set(opened, at)
				const released = RELEASE.exec(statement)?.[1]
				if (released) savepoints.delete(released)
				const back = ROLLBACK_TO.exec(statement)?.[1]
				if (back && state.failed && (savepoints.get(back) ?? Infinity) < state.failed.at)
					state.failed = undefined
				return result
			} catch (e) {
				state.failed ??= {
					statement,
					reason: e instanceof Error ? e.message : String(e),
					at
				}
				throw e
			}
		}
	if (typeof tx?.query === "function") tx.query = track(tx.query.bind(tx))
	if (typeof tx?.exec === "function") tx.exec = track(tx.exec.bind(tx))
	return state
}

function reportSwallowed(failed: FailedStatement, mode: TransactionGuardMode): void {
	const message =
		`The transaction body continued after a failed statement: ` +
		`"${failed.statement.slice(0, 120)}" failed with "${failed.reason}". ` +
		`The transaction is aborted, so everything it wrote is lost at commit. ` +
		`Let the failure propagate, or wrap the statement in a nested ` +
		`\`tx.transaction\` (a savepoint) before catching it.`
	if (mode === "throw") throw new Error(`[db] ${message}`)
	console.error(`[db] ${message}`)
}

/** What is in flight on a guarded client: queries, statements and whole transactions. */
interface Work {
	inFlight: number
	idle: Set<() => void>
	begin(): void
	end(): void
}

const workByClient = new WeakMap<object, Work>()

function workOf(client: object): Work {
	let w = workByClient.get(client)
	if (!w) {
		const work: Work = {
			inFlight: 0,
			idle: new Set(),
			begin: () => {
				work.inFlight++
			},
			end: () => {
				work.inFlight--
				if (work.inFlight === 0) for (const resolve of [...work.idle]) resolve()
			}
		}
		workByClient.set(client, (w = work))
	}
	return w
}

/**
 * Resolve `true` once nothing is in flight on `client` — no query, no
 * statement, no open transaction — or `false` when `timeoutMs` passes first.
 * What closing the database waits on (2026-10-30): PGlite's `close()` throws
 * ("memory access out of bounds") under a query in flight and aborts an open
 * transaction, so a shutdown that closed mid-request either lost its clean
 * marker or marked clean over cut-off work. Only a guarded client is counted;
 * any other answers `true` at once.
 */
export function databaseQuiet(client: object, timeoutMs: number): Promise<boolean> {
	const work = workByClient.get(client)
	if (!work || work.inFlight === 0) return Promise.resolve(true)
	return new Promise<boolean>((resolve) => {
		const done = (quiet: boolean) => {
			clearTimeout(timer)
			work.idle.delete(onIdle)
			resolve(quiet)
		}
		const onIdle = () => done(true)
		const timer = setTimeout(() => done(false), timeoutMs)
		work.idle.add(onIdle)
	})
}
