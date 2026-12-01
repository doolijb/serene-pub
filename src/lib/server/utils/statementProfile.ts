/**
 * Test-only helper — not used by the running app.
 *
 * Counts the SQL statements a block of work sends to the test database, in
 * named phases, and records the calling stack of each so a count can be
 * grouped by the file that asked for it. The statement baselines
 * (`unknownEntries.reply`, `sessions.lairUnknownEntries`, `statementFloor.*`)
 * pin a `<=` ceiling on each phase's count.
 *
 * Rule for every ceiling: a ceiling is the measured value, never a rounded-up
 * guess; a change that raises one says why in its report.
 */

type Client = { query: (...args: unknown[]) => unknown }

/** The statements counted in one phase, with where each came from. */
export interface StatementPhase {
	readonly name: string
	readonly count: number
	/** Call-site file (path from `src/`) and line of the first app frame, per statement. */
	readonly sites: readonly string[]
}

export interface StatementProfile {
	/** Start counting into a new phase; the previous phase ends. */
	phase(name: string): void
	/** Stop counting and restore the client; returns every phase in order. */
	stop(): StatementPhase[]
}

/** Frames that are plumbing, never the caller worth naming. */
const PLUMBING = [
	"utils/statementProfile.ts",
	"utils/testDb.ts",
	"db/transactionGuard.ts",
	"node_modules/"
]

/** The first app frame of a stack, as `path/from/src/file.ts:line`. */
function siteOf(stack: string): string {
	for (const line of stack.split("\n").slice(1)) {
		const m = /\(?((?:file:\/\/)?[^()\s]+?\/src\/[^():\s]+):(\d+):\d+\)?\s*$/.exec(line)
		if (!m) continue
		if (PLUMBING.some((p) => m[1]!.includes(p))) continue
		return `${m[1]!.slice(m[1]!.indexOf("/src/") + 5)}:${m[2]}`
	}
	return "(no app frame)"
}

/** Count `db`'s statements from now until `stop()`, starting in phase `first`. */
export function startStatementProfile(db: unknown, first = "during"): StatementProfile {
	const client = (db as { $client: Client }).$client
	const original = client.query
	const bound = original.bind(client)
	const limit = Error.stackTraceLimit
	Error.stackTraceLimit = 60
	const phases: { name: string; sites: string[] }[] = [{ name: first, sites: [] }]
	client.query = (...args: unknown[]) => {
		phases[phases.length - 1]!.sites.push(siteOf(new Error().stack ?? ""))
		return bound(...args)
	}
	return {
		phase(name) {
			phases.push({ name, sites: [] })
		},
		stop() {
			client.query = original
			Error.stackTraceLimit = limit
			return phases.map((p) => ({ name: p.name, count: p.sites.length, sites: p.sites }))
		}
	}
}

/** One call-site file with its statement count, most statements first. */
export function groupBySite(phase: StatementPhase, top = 5): { site: string; count: number }[] {
	const byFile = new Map<string, number>()
	for (const s of phase.sites) {
		const file = s.replace(/:\d+$/, "")
		byFile.set(file, (byFile.get(file) ?? 0) + 1)
	}
	return [...byFile]
		.map(([site, count]) => ({ site, count }))
		.sort((a, b) => b.count - a.count)
		.slice(0, top)
}

/** `phase: count (top sites)` for a log line. */
export function describePhases(phases: readonly StatementPhase[]): string {
	return phases
		.map(
			(p) =>
				`${p.name}=${p.count} [${groupBySite(p)
					.map((g) => `${g.site} ${g.count}`)
					.join("; ")}]`
		)
		.join(" | ")
}
