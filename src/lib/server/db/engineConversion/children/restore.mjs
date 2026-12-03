// Restore stage (new engine). Initialises the fresh target through
// job.openOptions, runs the statements the parent split, loads every COPY page
// (one transaction per table), sets the sequences, runs the post-data
// statements, takes the facts and closes cleanly. Returns a RestoreReport.
// `report` receives how far the load is: bytes of row data, then post-data
// statements.
import { readFileSync, openSync, readSync, closeSync } from "node:fs"
import { join } from "node:path"

const clip = (s, n) => String(s).replace(/\s+/g, " ").slice(0, n)

export default async function run(job, common, report_ = () => {}) {
	const { qi, verificationFacts, failPoint } = common
	const manifest = JSON.parse(
		readFileSync(join(job.exportDir, "manifest.json"), "utf8")
	)
	const statements = JSON.parse(readFileSync(job.statementsFile, "utf8"))
	let pg = null
	const mod = await import(job.entry)
	const PGlite = mod.PGlite ?? mod.default?.PGlite
	pg = new PGlite(job.target, job.openOptions)
	await pg.waitReady

	const settings = {}
	for (const name of ["max_wal_size", "fsync", "wal_sync_method"]) {
		settings[name] = (await pg.query(`show ${name}`)).rows[0][name]
	}
	process.stderr.write(`[restore] ${JSON.stringify(settings)}\n`)

	const report = {
		statements: {
			pre: { total: 0, failed: 0 },
			post: { total: 0, failed: 0 }
		},
		errors: [],
		pagesLoaded: 0,
		pageMismatches: 0,
		database: "",
		serverVersionNum: 0,
		encoding: "",
		facts: null,
		closedCleanly: false
	}

	async function runStatements(phase, list) {
		report.statements[phase].total = list.length
		for (let i = 0; i < list.length; i++) {
			if (phase === "post")
				report_({ phase: "statements", done: i, total: list.length })
			try {
				await pg.exec(list[i])
			} catch (e) {
				report.statements[phase].failed++
				report.errors.push({
					phase,
					what: clip(list[i], 120),
					message: clip(e.message, 200)
				})
			}
		}
	}

	await runStatements("pre", statements.pre)

	const totalBytes = manifest.tables.reduce(
		(a, tb) => a + tb.pages.reduce((b, p) => b + p.length, 0),
		0
	)
	let loadedBytes = 0
	report_({ phase: "data", done: 0, total: totalBytes })
	let firstTable = true
	for (const tb of manifest.tables) {
		const f = `${qi(tb.schema)}.${qi(tb.name)}`
		const cols = tb.columns.map(qi).join(", ")
		const fd = openSync(join(job.exportDir, "data", tb.file), "r")
		let loaded = 0
		let mismatches = 0
		try {
			await pg.transaction(async (tx) => {
				for (const p of tb.pages) {
					const buf = Buffer.alloc(p.length)
					readSync(fd, buf, 0, p.length, p.offset)
					const r = await tx.query(
						`COPY ${f} (${cols}) FROM '/dev/blob'`,
						[],
						{ blob: new Blob([buf]) }
					)
					if (r.affectedRows !== p.rows) {
						mismatches++
						throw new Error(
							`a page loaded ${r.affectedRows} rows, expected ${p.rows}`
						)
					}
					loaded++
					loadedBytes += p.length
					report_({ phase: "data", done: loadedBytes, total: totalBytes })
				}
			})
			report.pagesLoaded += loaded
		} catch (e) {
			report.pageMismatches += mismatches
			report.errors.push({
				phase: "data",
				what: `${tb.schema}.${tb.name}`,
				message: clip(e.message, 200)
			})
		} finally {
			closeSync(fd)
		}
		if (firstTable) {
			firstTable = false
			await failPoint(job, "restore:data")
		}
	}

	for (const [name, s] of Object.entries(manifest.facts.sequences)) {
		try {
			await pg.query(`select pg_catalog.setval($1, $2::bigint, $3)`, [
				name.split(".").map(qi).join("."),
				s.lastValue,
				s.isCalled
			])
		} catch (e) {
			report.errors.push({
				phase: "sequences",
				what: name,
				message: clip(e.message, 200)
			})
		}
	}

	await runStatements("post", statements.post)

	try {
		// pg_dump's session settings (empty search_path, header encoding) end here.
		await pg.exec("RESET ALL")
		await pg.exec("ANALYZE")
	} catch (e) {
		report.errors.push({
			phase: "finish",
			what: "reset and analyze",
			message: clip(e.message, 200)
		})
	}

	const info = (
		await pg.query(
			`select current_database() as db, current_setting('server_version_num')::int as v,
			        (select pg_encoding_to_char(encoding) from pg_database where datname = current_database()) as enc`
		)
	).rows[0]
	report.database = info.db
	report.serverVersionNum = info.v
	report.encoding = info.enc
	report.facts = await verificationFacts(pg)

	await pg.close()
	pg = null
	report.closedCleanly = true
	return report
}
