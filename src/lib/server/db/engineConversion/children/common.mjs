// Helpers shared by the engine conversion stages. The parent passes this
// file's source to every stage Worker as text, so it imports nothing but
// `node:` builtins.
// Every function takes an open PGlite instance and returns facts only: never
// a row's content.

import fs from "node:fs"
import { syncBuiltinESMExports } from "node:module"
import { fileURLToPath } from "node:url"
import { isMainThread } from "node:worker_threads"

export const qi = (s) => '"' + s.replace(/"/g, '""') + '"'

/**
 * A test seam. When `job.failAt` names this point the stage's Worker ends
 * itself (`process.exit(1)` ends only the Worker thread), so the parent sees a
 * Worker that ended without a result.
 */
export async function failPoint(job, name) {
	if (job.failAt !== name) return
	if (isMainThread)
		throw new Error("failPoint runs only inside a stage Worker")
	process.exit(1)
	await new Promise(() => {})
}

/**
 * Opens an instance of the 16 engine, whose entry URL the parent resolved.
 * The 18 engine is opened only in restore.mjs and probe.mjs, with
 * `job.openOptions` (built by `engine18OpenOptions` in the parent).
 */
export async function openEngine16(entry, ...args) {
	const mod = await import(entry)
	const PGlite = mod.PGlite ?? mod.default?.PGlite
	const pg = new PGlite(...args)
	await pg.waitReady
	return pg
}

/**
 * The old tools' `pgDump`, made to find its own wasm file wherever the app is
 * installed.
 *
 * The tools read `pg_dump.wasm` from their own `file://` URL with the first
 * seven characters cut off. That is a file path only where the install path
 * needs no URL escaping and has no drive letter: a space in the path (every
 * macOS install sits in `Serene Pub.app`) leaves `%20` in it, and Windows
 * leaves `/C:/…`. While a dump runs, a read of a missing `pg_dump.wasm` is
 * answered from the path that URL really names. Only that file, only inside
 * the call, and only when the path as given is not there.
 */
export async function importPgDump(toolsEntry) {
	const { pgDump } = await import(toolsEntry)
	return async (options) => {
		const original = fs.promises.readFile
		fs.promises.readFile = function (file, ...rest) {
			if (
				typeof file === "string" &&
				file.endsWith("pg_dump.wasm") &&
				!fs.existsSync(file)
			) {
				try {
					return original.call(
						this,
						fileURLToPath("file://" + file),
						...rest
					)
				} catch {
					// Not a URL's remainder after all: read it as given.
				}
			}
			return original.call(this, file, ...rest)
		}
		syncBuiltinESMExports()
		try {
			return await pgDump(options)
		} finally {
			fs.promises.readFile = original
			syncBuiltinESMExports()
		}
	}
}

const USER_NS = `n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_toast%' and n.nspname not like 'pg_temp%'`

export async function userTables(pg) {
	const r = await pg.query(`
		select n.nspname as schema, c.relname as name
		from pg_class c join pg_namespace n on n.oid = c.relnamespace
		where c.relkind in ('r','p') and ${USER_NS}
		order by 1,2`)
	return r.rows
}

export async function columnsOf(pg, schema, table) {
	const r = await pg.query(
		`select a.attname as name, a.attgenerated as generated
		 from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
		 where n.nspname=$1 and c.relname=$2 and a.attnum>0 and not a.attisdropped order by a.attnum`,
		[schema, table]
	)
	return r.rows
}

/** "schema.sequence" -> last_value as a decimal string and is_called. */
export async function sequences(pg) {
	const seqs = (
		await pg.query(`
		select n.nspname as schema, c.relname as name from pg_class c join pg_namespace n on n.oid=c.relnamespace
		where c.relkind='S' order by 1,2`)
	).rows
	const out = {}
	for (const s of seqs) {
		const r = await pg.query(
			`select last_value::text as lv, is_called from ${qi(s.schema)}.${qi(s.name)}`
		)
		out[`${s.schema}.${s.name}`] = {
			lastValue: r.rows[0].lv,
			isCalled: r.rows[0].is_called
		}
	}
	return out
}

/** Catalog lists as key -> normalised text. Not-null constraints (contype 'n') are left out: only the newer engine lists them. */
export async function catalog(pg) {
	const q = async (sql) => {
		const out = {}
		for (const row of (await pg.query(sql)).rows) out[row.k] = row.v
		return out
	}
	return {
		indexes: await q(
			`select schemaname||'.'||indexname as k, indexdef as v from pg_indexes where schemaname not in ('pg_catalog','information_schema') order by 1`
		),
		constraints:
			await q(`select n.nspname||'.'||cl.relname||'.'||c.conname as k, c.contype::text||' '||pg_get_constraintdef(c.oid) as v
			from pg_constraint c join pg_class cl on cl.oid=c.conrelid join pg_namespace n on n.oid=cl.relnamespace where ${USER_NS} and c.contype <> 'n' order by 1`),
		columns: await q(`select n.nspname||'.'||c.relname||'.'||a.attname as k,
			format_type(a.atttypid,a.atttypmod)||' null='||(not a.attnotnull)||' default='||coalesce(pg_get_expr(d.adbin,d.adrelid),'')||' gen='||a.attgenerated::text||' ident='||a.attidentity::text as v
			from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
			left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
			where c.relkind in ('r','p') and a.attnum>0 and not a.attisdropped and ${USER_NS} order by 1`),
		enums: await q(`select n.nspname||'.'||t.typname as k, string_agg(e.enumlabel, ',' order by e.enumsortorder) as v
			from pg_type t join pg_enum e on e.enumtypid=t.oid join pg_namespace n on n.oid=t.typnamespace group by 1 order by 1`),
		extensions: await q(
			`select extname as k, extversion as v from pg_extension order by 1`
		),
		views: await q(
			`select schemaname||'.'||viewname as k, md5(definition) as v from pg_views where schemaname not in ('pg_catalog','information_schema') order by 1`
		),
		triggers:
			await q(`select n.nspname||'.'||c.relname||'.'||t.tgname as k, pg_get_triggerdef(t.oid) as v
			from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal order by 1`),
		functions:
			await q(`select n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as k, md5(p.prosrc) as v
			from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${USER_NS} order by 1`),
		sequenceOwners:
			await q(`select n.nspname||'.'||s.relname as k, coalesce(t.relname||'.'||a.attname,'') as v
			from pg_class s join pg_namespace n on n.oid=s.relnamespace
			left join pg_depend d on d.objid=s.oid and d.classid='pg_class'::regclass and d.deptype in ('a','i')
			left join pg_class t on t.oid=d.refobjid left join pg_attribute a on a.attrelid=d.refobjid and a.attnum=d.refobjsubid
			where s.relkind='S' order by 1`)
	}
}

/** null when the database has no drizzle.__drizzle_migrations. */
export async function ledgerFacts(pg) {
	const present = await pg.query(
		`select to_regclass('drizzle.__drizzle_migrations') is not null as present`
	)
	if (!present.rows[0].present) return null
	const r = await pg.query(
		`select count(*)::int as n, coalesce(md5(string_agg(id::text||':'||hash||':'||created_at::text, ',' order by id)), '') as h from drizzle.__drizzle_migrations`
	)
	return { rows: r.rows[0].n, hash: r.rows[0].h }
}

/** Row count and an order-independent hash of every row's text form, per table. */
export async function rowHashes(pg) {
	const out = {}
	for (const t of await userTables(pg)) {
		const f = `${qi(t.schema)}.${qi(t.name)}`
		const r = await pg.query(
			`select count(*)::bigint as n, coalesce(md5(string_agg(h, '' order by h)), '') as h from (select md5(x::text) as h from ${f} x) y`
		)
		out[`${t.schema}.${t.name}`] = {
			rows: Number(r.rows[0].n),
			rowHash: r.rows[0].h
		}
	}
	return out
}

export async function verificationFacts(pg) {
	return {
		tables: await rowHashes(pg),
		sequences: await sequences(pg),
		ledger: await ledgerFacts(pg),
		catalog: await catalog(pg)
	}
}

/** Index blocks read by one table-check query; the time budget is checked between chunks. */
const TABLE_CHECK_CHUNK_BLOCKS = 256
/** The most table names the table check returns in a list. */
const TABLE_CHECK_LIST_MAX = 20

/**
 * The table check. Needs `pageinspect` created in `pg`. For each ordinary
 * table one valid, non-partial btree index (primary key first, then the
 * smallest) is read: every leaf entry, dead or not, must point at a heap block
 * inside the table's file and at a line pointer inside that page. A table with
 * an entry pointing at missing data is suspect. It reads only; it never throws
 * for one table's trouble.
 *
 * The old engine runs each query synchronously, so no timer can stop one: the
 * index is read in chunks of leaf blocks and `budgetMs` is checked before each
 * chunk. Past the budget the current table and every later one count as not
 * checked (`too large`); a table already found suspect stays suspect.
 */
export async function checkTableFiles(pg, { budgetMs }) {
	const started = performance.now()
	const spent = () => performance.now() - started
	const tables = (
		await pg.query(`
		select quote_ident(n.nspname)||'.'||quote_ident(c.relname) as ref,
		       case when n.nspname = 'public' then c.relname else n.nspname||'.'||c.relname end as shown,
		       (select quote_ident(ix.nspname)||'.'||quote_ident(ic.relname)
		          from pg_index i
		          join pg_class ic on ic.oid = i.indexrelid
		          join pg_namespace ix on ix.oid = ic.relnamespace
		          join pg_am am on am.oid = ic.relam
		         where i.indrelid = c.oid and am.amname = 'btree'
		           and i.indisvalid and i.indisready and i.indislive and i.indpred is null
		         order by i.indisprimary desc, pg_relation_size(i.indexrelid), ic.relname
		         limit 1) as idx
		from pg_class c join pg_namespace n on n.oid = c.relnamespace
		where c.relkind = 'r' and ${USER_NS}
		order by 2`)
	).rows
	const suspect = []
	const notChecked = []
	let checkedTables = 0
	let unchecked = 0
	let entries = 0
	const skip = (table, why) => {
		unchecked++
		if (notChecked.length < TABLE_CHECK_LIST_MAX)
			notChecked.push({ table, why })
	}
	let outOfTime = false
	for (const t of tables) {
		if (!t.idx) {
			skip(t.shown, "no usable index")
			continue
		}
		if (outOfTime || spent() >= budgetMs) {
			outOfTime = true
			skip(t.shown, "too large")
			continue
		}
		let bad = false
		let failure = null
		let tooLarge = false
		try {
			const sizes = (
				await pg.query(
					`select (pg_relation_size($1::regclass)/8192)::int as heap, (pg_relation_size($2::regclass)/8192)::int as idx`,
					[t.ref, t.idx]
				)
			).rows[0]
			let tableEntries = 0
			for (
				let from = 1;
				from < sizes.idx;
				from += TABLE_CHECK_CHUNK_BLOCKS
			) {
				if (spent() >= budgetMs) {
					tooLarge = true
					break
				}
				const to = Math.min(
					from + TABLE_CHECK_CHUNK_BLOCKS - 1,
					sizes.idx - 1
				)
				const r = (
					await pg.query(
						`with leaf as (
							select g as blk, s.btpo_next
							from generate_series($3::int, $4::int) g, lateral bt_page_stats($2::text, g) s
							where s.type = 'l'),
						ent as (
							select distinct (t::text::point)[0]::bigint as blk, (t::text::point)[1]::int as off
							from leaf l, lateral bt_page_items($2::text, l.blk) i,
							     lateral unnest(coalesce(i.tids, array[i.htid])) t
							where not (l.btpo_next <> 0 and i.itemoffset = 1) and i.htid is not null),
						hdr as (
							select b.blk, (page_header(get_raw_page($1::text, b.blk::int))).lower as lower
							from (select distinct blk from ent where blk < $5::int) b)
						select (select count(*) from ent)::int as entries,
						  (select count(*) from ent where blk >= $5::int)::int as beyond_end,
						  (select count(*) from ent e join hdr h using (blk)
						    where h.lower < 24 or e.off > (h.lower - 24) / 4)::int as bad_slot`,
						[t.ref, t.idx, from, to, sizes.heap]
					)
				).rows[0]
				tableEntries += r.entries
				if (r.beyond_end > 0 || r.bad_slot > 0) {
					bad = true
					entries += tableEntries
					tableEntries = 0
					break
				}
			}
			entries += tableEntries
		} catch (e) {
			failure = `error: ${String(e?.message ?? e).slice(0, 120)}`
		}
		if (bad) {
			suspect.push(t.shown)
			checkedTables++
		} else if (failure) {
			skip(t.shown, failure)
		} else if (tooLarge) {
			outOfTime = true
			skip(t.shown, "too large")
		} else {
			checkedTables++
		}
	}
	return {
		checked: true,
		reason: null,
		suspectTables: suspect.slice(0, TABLE_CHECK_LIST_MAX),
		uncheckedTables: unchecked,
		checkedTables,
		entries,
		ms: Math.round(spent()),
		notChecked
	}
}
