/**
 * Log trim: the app asks the database to trim its write-ahead log when the log
 * passes the limit the engine is configured with.
 *
 * Why it exists: nothing in the engine checkpoints on its own during a run, so
 * the log grows with every write until the next clean close (measured in
 * `plans/INVENTORY-wal-soak-2026-11-25.md`). A `CHECKPOINT` returns it to the
 * limit in 20 to 90 ms.
 *
 * Owns: the once-a-minute check and the `CHECKPOINT` it may issue. Does not
 * own: the limit (the engine's `max_wal_size`, read from the engine), the
 * handle (the caller passes it), backups, or the engine's own checkpoints.
 *
 * The rule, once a minute: trim when the log is over the limit AND something
 * was written since the last trim (the log's insert position moved). A log
 * that settles AT the limit after a trim, or sits over it after a reopen, is
 * not trimmed again until a write moves the position.
 *
 * Queueing: the handle is one connection behind PGlite's transaction lock.
 * A tick's queries wait for a running transaction to commit and every other
 * query waits while `CHECKPOINT` runs. The worst-case wait for a tick is the
 * longest running transaction plus the checkpoint. The tick is never started
 * from inside a transaction callback, and it uses only the handle it is given,
 * which carries the transaction guard.
 *
 * No setting: the owner ruled this behaviour off the settings list (PG14).
 * Its cause is shown by one log line per trim.
 *
 * This module imports nothing from `./index`: the registration in
 * `services/register.ts` hands it the live handle.
 */

const INTERVAL_MS = 60_000

const UNITS: Record<string, number> = {
	b: 1,
	kb: 1024,
	mb: 1024 ** 2,
	gb: 1024 ** 3,
	tb: 1024 ** 4
}

/** The slice of the engine client this module uses. */
export interface TrimClient {
	query<T = Record<string, unknown>>(sql: string): Promise<{ rows: T[] }>
	readonly closed?: boolean
	readonly ready?: boolean
}

export type TrimDecision = "trim" | "under-limit" | "idle" | "unknown-limit"

/** `SHOW max_wal_size` text ("64MB", "1GB", "512kB") as bytes; null when it does not parse. */
export function parseWalLimit(text: unknown): number | null {
	if (typeof text !== "string") return null
	const match = /^\s*(\d+)\s*(b|kb|mb|gb|tb)\s*$/i.exec(text)
	if (!match) return null
	const bytes = Number(match[1]) * UNITS[match[2].toLowerCase()]
	return bytes > 0 ? bytes : null
}

/** The pure decision: trim only when over the limit and the insert position moved. */
export function decideTrim(facts: {
	sizeBytes: number
	limitBytes: number | null
	lsn: string
	lastLsn: string | undefined
}): TrimDecision {
	if (facts.limitBytes === null) return "unknown-limit"
	if (facts.sizeBytes <= facts.limitBytes) return "under-limit"
	if (facts.lastLsn !== undefined && facts.lsn === facts.lastLsn) return "idle"
	return "trim"
}

const MEASURE_SQL =
	"SELECT coalesce((SELECT sum(size) FROM pg_ls_waldir()), 0)::text AS size, " +
	"pg_current_wal_insert_lsn()::text AS lsn"

export interface LogTrimmer {
	start(): void
	/** Stops the timer and resolves once a tick in flight has settled. */
	stop(): Promise<void>
	/** One check; never rejects. Skipped when one is already in flight. */
	tick(): Promise<TrimDecision | "skipped">
	readonly running: boolean
}

export function createLogTrimmer(
	getClient: () => TrimClient | undefined,
	options: {
		intervalMs?: number
		log?: (line: string) => void
		warn?: (line: string) => void
	} = {}
): LogTrimmer {
	const log = options.log ?? ((line) => console.log(line))
	const warn = options.warn ?? ((line) => console.warn(line))
	const intervalMs = options.intervalMs ?? INTERVAL_MS

	let timer: ReturnType<typeof setInterval> | null = null
	let inFlight: Promise<unknown> | null = null
	let lastLsn: string | undefined
	// The limit is read once per open: keyed by the handle, so a reopen reads again.
	let limitOf: { client: TrimClient; bytes: number | null } | null = null
	const said = new Set<string>()

	const failed = (kind: string, error: unknown) => {
		if (said.has(kind)) return
		said.add(kind)
		warn(
			`[db] log trim: ${kind} failed (${String((error as Error)?.message ?? error)}); ` +
				`will keep checking, and say nothing more until it works.`
		)
	}
	const worked = (kind: string) => said.delete(kind)

	const usable = (client: TrimClient | undefined): client is TrimClient =>
		!!client && client.closed !== true && client.ready !== false

	async function readLimit(client: TrimClient): Promise<number | null> {
		if (limitOf?.client === client) return limitOf.bytes
		const result = await client.query<{ max_wal_size: string }>(
			"SHOW max_wal_size"
		)
		const bytes = parseWalLimit(result.rows[0]?.max_wal_size)
		limitOf = { client, bytes }
		return bytes
	}

	async function measure(client: TrimClient) {
		const { rows } = await client.query<{ size: string; lsn: string }>(
			MEASURE_SQL
		)
		return { sizeBytes: Number(rows[0].size), lsn: rows[0].lsn }
	}

	async function run(): Promise<TrimDecision | "skipped"> {
		const client = getClient()
		if (!usable(client)) return "skipped"
		let decision: TrimDecision
		let before: { sizeBytes: number; lsn: string }
		try {
			const limitBytes = await readLimit(client)
			before = await measure(client)
			decision = decideTrim({ ...before, limitBytes, lastLsn })
			worked("read")
			if (decision === "unknown-limit") {
				failed("reading the limit", "max_wal_size did not parse")
				return decision
			}
			worked("reading the limit")
			if (decision !== "trim") return decision
		} catch (error) {
			failed("read", error)
			return "skipped"
		}
		const began = Date.now()
		try {
			await client.query("CHECKPOINT")
			const after = await measure(client)
			lastLsn = after.lsn
			worked("checkpoint")
			const mb = (bytes: number) => Math.round(bytes / 1024 ** 2)
			log(
				`[db] trimmed the write-ahead log: ${mb(before.sizeBytes)} MB → ` +
					`${mb(after.sizeBytes)} MB in ${Date.now() - began} ms`
			)
		} catch (error) {
			failed("checkpoint", error)
		}
		return decision
	}

	function tick() {
		if (inFlight) return Promise.resolve("skipped" as const)
		const running = run().finally(() => {
			inFlight = null
		})
		inFlight = running
		return running
	}

	// Remembers where the log stands, so a log already over the limit with
	// nothing written since start is not trimmed.
	async function baseline() {
		const client = getClient()
		if (!usable(client) || lastLsn !== undefined) return
		try {
			lastLsn = (await measure(client)).lsn
		} catch (error) {
			failed("read", error)
		}
	}

	return {
		start() {
			if (timer) return
			timer = setInterval(() => void tick(), intervalMs)
			timer.unref?.()
			if (!inFlight) {
				const first = baseline().finally(() => {
					if (inFlight === first) inFlight = null
				})
				inFlight = first
			}
		},
		async stop() {
			if (timer) {
				clearInterval(timer)
				timer = null
			}
			await inFlight?.catch(() => {})
		},
		tick,
		get running() {
			return timer !== null
		}
	}
}

let service: LogTrimmer | null = null

/** Starts the one-minute check; a second call while running does nothing. */
export function startLogTrim(getClient: () => TrimClient | undefined): void {
	if (service?.running) return
	service = createLogTrimmer(getClient)
	service.start()
}

export async function stopLogTrim(): Promise<void> {
	const stopping = service
	service = null
	await stopping?.stop()
}
