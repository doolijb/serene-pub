export interface VerificationFacts {
	/** "schema.table" to row count and order-independent row hash md5(string_agg(md5(t::text), '' order by 1)) */
	tables: Record<string, { rows: number; rowHash: string }>
	/** "schema.sequence" to last_value as a decimal string, and is_called */
	sequences: Record<string, { lastValue: string; isCalled: boolean }>
	/** null when drizzle.__drizzle_migrations does not exist */
	ledger: { rows: number; hash: string } | null
	/** each list: key to normalised text; constraints exclude contype 'n' */
	catalog: Record<
		| "indexes"
		| "columns"
		| "constraints"
		| "enums"
		| "views"
		| "triggers"
		| "extensions"
		| "functions"
		| "sequenceOwners",
		Record<string, string>
	>
}

export interface ExportManifest {
	format: 1
	/** current_database() of the old engine */
	database: string
	/** current_setting('server_version') */
	serverVersion: string
	pageBytes: number
	/** true when the database has no drizzle.__drizzle_migrations */
	ledgerMissing: boolean
	tables: Array<{
		schema: string
		name: string
		columns: string[]
		file: string
		rows: number
		bytes: number
		pages: Array<{ offset: number; length: number; rows: number }>
	}>
	/** sum of all page lengths */
	textBytes: number
	facts: VerificationFacts
}

export interface RestoreReport {
	statements: {
		pre: { total: number; failed: number }
		post: { total: number; failed: number }
	}
	errors: Array<{
		phase: "pre" | "data" | "sequences" | "post" | "finish"
		what: string
		message: string
	}>
	pagesLoaded: number
	pageMismatches: number
	/** current_database() */
	database: string
	/** current_setting('server_version_num')::int */
	serverVersionNum: number
	/** pg_encoding_to_char(encoding) of the current database */
	encoding: string
	facts: VerificationFacts
	closedCleanly: boolean
}

export interface ProbeReport {
	opened: boolean
	tables: Record<string, { present: boolean; rows: number | null }>
	error?: string
}

/** Names the check and the table or key; never a row value. */
export interface VerificationProblem {
	check: string
	detail: string
}

const CATALOG_LISTS = [
	"indexes",
	"columns",
	"constraints",
	"enums",
	"views",
	"triggers",
	"extensions",
	"functions",
	"sequenceOwners"
] as const

/**
 * Compare what was exported with what the new engine restored and the probe
 * read back. Every check is required; the report names what differs and never
 * carries row content.
 */
export function compareVerification(
	exported: ExportManifest,
	restored: RestoreReport,
	probe: ProbeReport | null
): { ok: boolean; problems: VerificationProblem[] } {
	const problems: VerificationProblem[] = []
	const add = (check: string, detail: string) =>
		problems.push({ check, detail })

	if (restored.errors.length > 0) {
		add(
			"restore errors",
			`${restored.errors.length} statements or steps failed`
		)
	}
	if (restored.pageMismatches > 0) {
		add(
			"page row counts",
			`${restored.pageMismatches} pages loaded a different row count`
		)
	}
	for (const t of exported.tables) {
		const sum = t.pages.reduce((a, p) => a + p.rows, 0)
		if (sum !== t.rows) {
			add(
				"page rows sum",
				`${t.schema}.${t.name}: pages hold ${sum} rows, table has ${t.rows}`
			)
		}
	}

	const a = exported.facts
	const b = restored.facts

	for (const name of Object.keys(a.tables)) {
		const r = b.tables[name]
		if (!r) {
			add("tables", `${name} is missing after restore`)
			continue
		}
		if (r.rows !== a.tables[name].rows) {
			add(
				"table rows",
				`${name}: ${a.tables[name].rows} exported, ${r.rows} restored`
			)
		}
		if (r.rowHash !== a.tables[name].rowHash) {
			add("table row hash", `${name}: row content differs`)
		}
	}
	for (const name of Object.keys(b.tables)) {
		if (!a.tables[name])
			add("tables", `${name} exists after restore but was not exported`)
	}

	for (const name of Object.keys(a.sequences)) {
		const r = b.sequences[name]
		if (!r) {
			add("sequences", `${name} is missing after restore`)
			continue
		}
		if (r.lastValue !== a.sequences[name].lastValue) {
			add("sequence value", `${name}: last value differs`)
		}
		if (r.isCalled !== a.sequences[name].isCalled) {
			add("sequence is_called", `${name}: is_called differs`)
		}
	}
	for (const name of Object.keys(b.sequences)) {
		if (!a.sequences[name])
			add(
				"sequences",
				`${name} exists after restore but was not exported`
			)
	}

	if (a.ledger === null && b.ledger === null) {
		// Neither side has a ledger; nothing to compare.
	} else if (a.ledger === null || b.ledger === null) {
		add(
			"ledger",
			a.ledger === null
				? "the ledger exists only after restore"
				: "the ledger is missing after restore"
		)
	} else {
		if (a.ledger.rows !== b.ledger.rows) {
			add(
				"ledger rows",
				`${a.ledger.rows} exported, ${b.ledger.rows} restored`
			)
		}
		if (a.ledger.hash !== b.ledger.hash)
			add("ledger hash", "ledger content differs")
	}

	for (const list of CATALOG_LISTS) {
		const x = a.catalog[list] ?? {}
		const y = b.catalog[list] ?? {}
		for (const key of Object.keys(x)) {
			if (!(key in y))
				add(`catalog ${list}`, `${key} is missing after restore`)
			else if (x[key] !== y[key]) add(`catalog ${list}`, `${key} differs`)
		}
		for (const key of Object.keys(y)) {
			if (!(key in x))
				add(
					`catalog ${list}`,
					`${key} exists after restore but was not exported`
				)
		}
	}

	if (restored.database !== "postgres")
		add("database", "the restored database is not named postgres")
	if (Math.floor(restored.serverVersionNum / 10000) !== 18) {
		add(
			"server version",
			`major version is ${Math.floor(restored.serverVersionNum / 10000)}, not 18`
		)
	}
	if (restored.encoding !== "UTF8")
		add("encoding", "the restored database is not UTF8")
	if (!restored.closedCleanly)
		add("clean close", "the restored database did not close cleanly")

	if (probe === null) {
		add("probe", "the probe did not run")
	} else if (!probe.opened) {
		add("probe", "the probe could not reopen the converted database")
	} else {
		for (const [name, p] of Object.entries(probe.tables)) {
			if (!p.present) continue
			const known = b.tables[`public.${name}`]
			if (!known || p.rows !== known.rows) {
				add(
					"probe rows",
					`public.${name}: the probe read a different row count than the restore`
				)
			}
		}
	}

	return { ok: problems.length === 0, problems }
}
