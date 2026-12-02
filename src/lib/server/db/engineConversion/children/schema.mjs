// Schema stage (old engine + old tools). Two modes, both on the working copy:
//   "schema":  an in-memory clone, then pg_dump pre-data and post-data. This is the memory peak.
//   "archive": the engine's own gzip dump of the data directory, written to job.partialPath and fsynced.
import {
	mkdirSync,
	writeFileSync,
	openSync,
	writeSync,
	fsyncSync,
	closeSync
} from "node:fs"
import { join } from "node:path"

export default async function run(job, common) {
	const { failPoint, openEngine16, checkTableFiles, userTables, importPgDump } =
		common
	let pg = null
	pg = await openEngine16(job.entry, job.dataDir)

	if (job.mode === "archive") {
		const gz = await pg.dumpDataDir("gzip")
		const buf = Buffer.from(await gz.arrayBuffer())
		const fd = openSync(job.partialPath, "w")
		try {
			writeSync(fd, buf)
			await failPoint(job, "archive:write")
			fsyncSync(fd)
		} finally {
			closeSync(fd)
		}
		await pg.close()
		pg = null
		return { bytes: buf.length }
	}

	mkdirSync(job.outDir, { recursive: true })
	const tar = await pg.dumpDataDir("none")
	await pg.close()
	pg = null
	// The clone opens with the inspection extension when the parent found its
	// bundle; if that open fails the dump goes on without it and the table check
	// is recorded as not run.
	let checkReason = "the inspection extension is not available"
	if (typeof job.pageinspectBundle === "string") {
		try {
			pg = await openEngine16(job.entry, {
				loadDataDir: tar,
				extensions: {
					pageinspect: {
						name: "pageinspect",
						setup: async () => ({
							bundlePath: new URL(job.pageinspectBundle)
						})
					}
				}
			})
			checkReason = null
		} catch (e) {
			pg = null
			checkReason = `the inspection extension did not load: ${String(e?.message ?? e).slice(0, 120)}`
		}
	}
	if (!pg) pg = await openEngine16(job.entry, { loadDataDir: tar })
	const pgDump = await importPgDump(job.toolsEntry)
	for (const section of ["pre-data", "post-data"]) {
		const file = await pgDump({ pg, args: [`--section=${section}`] })
		const name = section === "pre-data" ? "pre.sql" : "post.sql"
		writeFileSync(
			join(job.outDir, name),
			Buffer.from(await file.arrayBuffer())
		)
		if (section === "pre-data") await failPoint(job, "schema:dump")
	}
	// The check runs after both sections and only reads the clone, which is
	// discarded; it never touches the working copy and never fails the stage.
	let tableCheck = {
		checked: false,
		reason: checkReason,
		suspectTables: [],
		uncheckedTables: 0,
		checkedTables: 0,
		entries: 0,
		ms: 0
	}
	try {
		if (checkReason === null) {
			// pg_dump leaves its read-only transaction open and an empty search path on the clone.
			await pg.exec("rollback")
			await pg.exec("reset search_path")
			await pg.exec("create extension if not exists pageinspect")
			tableCheck = await checkTableFiles(pg, {
				budgetMs: job.tableCheckBudgetMs
			})
		} else {
			tableCheck.uncheckedTables = (await userTables(pg)).length
		}
	} catch (e) {
		tableCheck.checked = false
		tableCheck.reason = `the table check failed: ${String(e?.message ?? e).slice(0, 120)}`
		try {
			tableCheck.uncheckedTables = (await userTables(pg)).length
		} catch {
			tableCheck.uncheckedTables = 0
		}
	}
	try {
		await pg.close()
	} catch {
		// The clone is discarded; a failed close does not fail the stage.
	}
	pg = null
	return { tableCheck }
}
