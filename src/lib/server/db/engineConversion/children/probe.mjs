// Probe stage (new engine). Reopens the closed target through job.openOptions
// and reads every value of each probe table, TOAST included. Returns a ProbeReport.
export default async function run(job, common) {
	const { qi, failPoint } = common
	let pg = null
	const report = { opened: false, tables: {} }
	try {
		const mod = await import(job.entry)
		const PGlite = mod.PGlite ?? mod.default?.PGlite
		pg = new PGlite(job.target, job.openOptions)
		await pg.waitReady
		report.opened = true
		await failPoint(job, "probe:open")
		for (const name of job.tables) {
			const present =
				(
					await pg.query(`select to_regclass($1)::text as r`, [
						`public.${name}`
					])
				).rows[0].r !== null
			if (!present) {
				report.tables[name] = { present: false, rows: null }
				continue
			}
			const r = await pg.query(
				`select count(*)::bigint as n, coalesce(sum(octet_length(t::text)), 0)::bigint as b from public.${qi(name)} t`
			)
			report.tables[name] = { present: true, rows: Number(r.rows[0].n) }
		}
	} catch (e) {
		report.opened = false
		report.error = String(e?.message ?? e).slice(0, 200)
	}
	try {
		await pg?.close()
	} catch {
		// A failed close after a read is reported by the read's own result.
	}
	pg = null
	return report
}
