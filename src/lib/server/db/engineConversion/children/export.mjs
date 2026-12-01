// Export stage (old engine). Opens only the working copy `job.dataDir`.
// Writes outDir/data/<n>.copy (one file per table, byte-bounded COPY pages
// appended) and, last, outDir/manifest.json. Never prints row content.
import {
	mkdirSync,
	writeFileSync,
	openSync,
	writeSync,
	closeSync
} from "node:fs"
import { join } from "node:path"

export default async function run(job, common) {
	const {
		qi,
		userTables,
		columnsOf,
		verificationFacts,
		failPoint,
		openEngine16
	} = common
	let pg = null
	mkdirSync(join(job.outDir, "data"), { recursive: true })
	pg = await openEngine16(job.entry, job.dataDir)

	const info = (
		await pg.query(
			`select current_database() as db, current_setting('server_version') as sv`
		)
	).rows[0]
	const tables = []
	let fileNo = 0
	let textBytes = 0
	let firstPage = true
	for (const tb of await userTables(pg)) {
		const f = `${qi(tb.schema)}.${qi(tb.name)}`
		const cols = (await columnsOf(pg, tb.schema, tb.name)).filter(
			(c) => !c.generated
		)
		const colList = cols.map((c) => qi(c.name)).join(", ")
		// Row text size per row in heap order, grouped into pages of at most pageBytes.
		const rows = (
			await pg.query(
				`select (ctid::text::point)[0]::bigint as b, (ctid::text::point)[1]::int as o, octet_length(t::text)::bigint as bytes
				 from ${f} t order by ctid`
			)
		).rows
		const pages = []
		let cur = null
		for (const r of rows) {
			const bytes = Number(r.bytes)
			if (cur && cur.bytes + bytes > job.pageBytes) {
				pages.push(cur)
				cur = null
			}
			if (!cur)
				cur = { from: `(${r.b},${r.o})`, to: null, bytes: 0, n: 0 }
			cur.to = `(${r.b},${r.o})`
			cur.bytes += bytes
			cur.n++
		}
		if (cur) pages.push(cur)

		const file = `${fileNo++}.copy`
		const fd = openSync(join(job.outDir, "data", file), "w")
		const out = {
			schema: tb.schema,
			name: tb.name,
			columns: cols.map((c) => c.name),
			file,
			rows: 0,
			bytes: 0,
			pages: []
		}
		try {
			let offset = 0
			for (const p of pages) {
				const r = await pg.query(
					`COPY (SELECT ${colList} FROM ${f} WHERE ctid >= '${p.from}'::tid AND ctid <= '${p.to}'::tid) TO '/dev/blob'`
				)
				const buf = Buffer.from(await r.blob.arrayBuffer())
				writeSync(fd, buf)
				if (r.affectedRows !== p.n)
					throw new Error(
						`page row mismatch in ${f}: ${r.affectedRows} != ${p.n}`
					)
				out.pages.push({
					offset,
					length: buf.length,
					rows: r.affectedRows
				})
				offset += buf.length
				out.rows += r.affectedRows
				if (firstPage) {
					firstPage = false
					await failPoint(job, "export:page")
				}
			}
			out.bytes = offset
			textBytes += offset
		} finally {
			closeSync(fd)
		}
		tables.push(out)
	}

	const facts = await verificationFacts(pg)
	await pg.close()
	pg = null

	const manifest = {
		format: 1,
		database: info.db,
		serverVersion: info.sv,
		pageBytes: job.pageBytes,
		ledgerMissing: facts.ledger === null,
		tables,
		textBytes,
		facts
	}
	writeFileSync(join(job.outDir, "manifest.json"), JSON.stringify(manifest))
	return {
		textBytes,
		tables: tables.length,
		rows: tables.reduce((a, t) => a + t.rows, 0),
		pages: tables.reduce((a, t) => a + t.pages.length, 0)
	}
}
