# pg-3 design contract — the engine converter library (2026-11-19)

Shared by every pg-3 worker brief. Written by the pg-3 supervisor from `plans/briefs/BRIEF-pg-3.md`, the plan's last four sections (`plans/PLAN-pglite-engine-upgrade-2026-11-18.md`), `plans/INVENTORY-pglite-measurements-2026-11-19.md`, `plans/INVENTORY-pglite-conversion-prototype-2026-11-18.md`, and the prototype `plans/prototypes/pg-0/` (working code: port it, do not redesign it). If something here cannot be built as written, stop that item and report exactly why; do not reinterpret.

All new code lives in `src/lib/server/db/engineConversion/` (called `EC/` below) unless said. Nothing in the app calls it; `db/index.ts` never imports it.

## Installed (done by the supervisor)
- `@electric-sql/pglite` **0.2.17** — the app's engine, and "the 16 engine" in this lane.
- `pglite-pg18` → `@electric-sql/pglite@0.5.15` — "the 18 engine".
- `pglite-tools-pg16` → `@electric-sql/pglite-tools@0.2.4` — "the 16 tools" (`pglite-tools-pg16/pg_dump` exports `pgDump`).
- `pglite-tools-pg18` is **not** installed (its peer pin `@electric-sql/pglite: "0.5.15"` conflicts with the main 0.2.17 and fails `npm install`; ruled by the lead: queued for the swap lane). No code in this lane uses the 18 tools.

## Names (internal only; no user-visible word ships from this lane)
Qualify with "engine conversion" (NOMENCLATURE R3: "conversion" alone is the rulesets' word).
- Stages: `EngineConversionStage = "preflight" | "copy" | "export" | "schema" | "restore" | "verify" | "seal" | "archive"` (run in that order; `swap` belongs to the boot lane).
- `convertDirectory`, `EngineConversionOptions`, `EngineConversionResult` (`EngineConversionSuccess | EngineConversionFailure`).
- `EngineEntry = "engine16" | "tools16" | "engine18"`, `resolveEngineEntry`, `engine18OpenOptions`.
- `PreflightReport`, `preflightDisk`, `measureMemory`.
- `splitSql`, `rewriteDumpHeader`, `dumpStatements`.
- `VerificationFacts`, `ExportManifest`, `RestoreReport`, `ProbeReport`, `compareVerification`.
Any other exported name: pick a plain distinctive one and list it in your report.

## Modules and their API

### `EC/engines.ts` (the entry seam and the one open helper)
```ts
import { PGlite as PGlite18, type PGliteOptions as PGlite18Options } from "pglite-pg18"
export type EngineEntry = "engine16" | "tools16" | "engine18"
/** file:// URL a child process imports the entry from. */
export function resolveEngineEntry(which: EngineEntry): string
/** Every open of the 18 engine goes through this. */
export function engine18OpenOptions(extra?: PGlite18Options): PGlite18Options
```
- Specifiers live in ONE map in this file: `engine16 → "@electric-sql/pglite"`, `tools16 → "pglite-tools-pg16/pg_dump"`, `engine18 → "pglite-pg18"`. The swap lane later edits only this map (and the static import line).
- Resolution exactly as `resolvePgliteEntry` in `db/recovery.ts` (~1264): `createRequire(import.meta.url).resolve(spec)`, then `createRequire(path.join(process.cwd(), "index.js")).resolve(spec)`, `pathToFileURL(..).href`; last resort the bare specifier.
- `engine18OpenOptions(extra)` returns `{ ...extra, startParams: PGlite18.defaultStartParams.filter((x) => x !== "-F").concat(["-c", "wal_sync_method=open_datasync"]) }`. If `extra.startParams` is given, throw (callers never pass their own). The doc comment states the rule (pg-2c): the engine ships with `-F` (fsync off) and an unsynced WAL; this restores today's `O_SYNC` WAL; it is passed on every open because nothing is stored in the directory; test instances may keep the shipped flags for speed. Must be JSON-serialisable (the parent passes it to children).
- No top-level await.

### `EC/splitSql.ts`
- `splitSql(text: string): string[]` — port of `plans/prototypes/pg-0/splitSql.mjs` unchanged in behaviour (quotes, `E''`, backslash escapes while `standard_conforming_strings` is off tracked from `SET` statements, `"…"`, `$tag$…$tag$`, `--` and nested `/* */` comments; comment-only chunks dropped).
- `rewriteDumpHeader(text: string): string` — the two header rewrites from `importB.mjs`: `^SET standard_conforming_strings = off;$` → `… = on;` and `^SET client_encoding = 'SQL_ASCII';$` → `… = 'UTF8';` (multiline, first occurrence each). Doc comment states why: pglite-tools 0.2.4 fakes the startup reply without those two settings, so pg_dump writes `SQL_ASCII` and `scs=off` headers while copying server expressions verbatim in `scs=on` form; its own literals use `E''` when they hold backslashes, so forcing `on` is safe.
- `dumpStatements(text: string): string[]` = `splitSql(rewriteDumpHeader(text))`.

### `EC/preflight.ts`
- `directoryBytes(dir): number` (sum of regular file sizes, recursive; lstat; never opens a file for writing).
- `measureMemory(sourceBytes): { totalBytes: number; constrainedBytes: number | null; availableBytes: number; ruleBytes: number; belowRule: boolean }` — `availableBytes` = the smaller of `os.totalmem()` and `process.constrainedMemory()` (treat `0`, `undefined`, or a value above `totalmem` as no constraint → `constrainedBytes: null`). `ruleBytes` = `max(2 GiB, 1 GiB + 3 × sourceBytes)` (the plan's starting rule). **A measurement only, never a refusal** (PG6: "Always try, and report if it fails").
- `preflightDisk({ sourceBytes, workDir, archiveTo, exportBytes? }): { ok: boolean; needBytes: number; freeBytes: number; reason?: string }` — the need is a **sum**: working copy (`1.00 × source`) + export (`exportBytes` when measured, else `1.18 × source`) + target (`0.92 × source`, WAL cap) + archive (`0.35 × source`) + margin (`max(256 MiB, 0.10 × source)`). Factors from pg-2a (309 MB source: export 364.8 MB, target 284.2 MB with the WAL cap, archive 106.7 MB; 3.10× at verify with the cap). When `exportBytes` is given the export is already on disk: the need is target + archive + margin. Free space = `fs.statfsSync(dir).bavail * bsize` of the nearest existing ancestor of `workDir`; if `archiveTo`'s nearest existing ancestor is on another device (`statSync().dev` differs), the archive term is checked against that filesystem separately. `reason` (only when refusing) in plain words, numbers in GB to one decimal, e.g. `there is not enough free space on this drive: about 1.2 GB is needed and 0.4 GB is free`.
- Constants named and commented with their source (pg-2a). Disk is the one refusal.

### `EC/verify.ts` (pure: no fs, no engine)
Types shared with the children (the children produce these shapes as JSON):
```ts
export interface VerificationFacts {
  /** "schema.table" → row count and order-independent row hash md5(string_agg(md5(t::text), '' order by 1)) */
  tables: Record<string, { rows: number; rowHash: string }>
  /** "schema.sequence" → last_value as a decimal string, is_called */
  sequences: Record<string, { lastValue: string; isCalled: boolean }>
  /** null when drizzle.__drizzle_migrations does not exist */
  ledger: { rows: number; hash: string } | null
  /** each list: key → normalised text, as prototype common.mjs `catalog()` builds them; constraints exclude contype 'n' */
  catalog: Record<"indexes" | "columns" | "constraints" | "enums" | "views" | "triggers" | "extensions" | "functions" | "sequenceOwners", Record<string, string>>
}
export interface ExportManifest {
  format: 1
  database: string            // current_database() of the old engine
  serverVersion: string       // current_setting('server_version')
  pageBytes: number           // 4 MiB
  ledgerMissing: boolean      // true when the database has no drizzle.__drizzle_migrations
  tables: Array<{ schema: string; name: string; columns: string[]; file: string; rows: number; bytes: number;
                  pages: Array<{ offset: number; length: number; rows: number }> }>
  textBytes: number           // sum of all page lengths
  facts: VerificationFacts
}
export interface RestoreReport {
  statements: { pre: { total: number; failed: number }; post: { total: number; failed: number } }
  errors: Array<{ phase: "pre" | "data" | "sequences" | "post" | "finish"; what: string; message: string }>
  pagesLoaded: number
  pageMismatches: number
  database: string            // current_database()
  serverVersionNum: number    // current_setting('server_version_num')::int
  encoding: string            // pg_encoding_to_char(encoding) of the current database
  facts: VerificationFacts
  closedCleanly: boolean
}
export interface ProbeReport { opened: boolean; tables: Record<string, { present: boolean; rows: number | null }>; error?: string }
export interface VerificationProblem { check: string; detail: string }   // names and counts only, never row content
export function compareVerification(exported: ExportManifest, restored: RestoreReport, probe: ProbeReport | null):
  { ok: boolean; problems: VerificationProblem[] }
```
`compareVerification` checks, all required (plan §2 "Verification gate"): zero restore errors and zero page mismatches; every exported page's rows summed equals the table's rows; table set equal (missing / extra); per-table rows and row hash; sequences (both fields) and the set of sequences; ledger (both null, or count + hash equal); every catalog list (missing / extra / changed keys); `database === "postgres"`, `serverVersionNum` major 18 (`Math.floor(n / 10000) === 18`), `encoding === "UTF8"`; `closedCleanly`; the probe: `probe !== null`, `opened`, and for every probe table that is present, its `rows` equals the restored `facts.tables["public.<name>"].rows`. A `null` probe is a problem (the probe is required). Problems name the check and the table / key, never a value.

### `EC/children/*.mjs` (each runs in its own `node` process)
- Launch (`stages.ts`): `spawn(process.execPath, ["--input-type=module", "-e", BOOTSTRAP], { stdio: ["pipe", "pipe", "pipe", "ipc"] })`. `BOOTSTRAP` is a short constant string in `stages.ts`: it reads **one line** of JSON from stdin — `{ common: string, script: string, job: object }` (`common` and `script` are the sources of `children/common.mjs` and the child's own `.mjs`, imported by the parent with `?raw`) — imports `common` as `data:text/javascript;base64,…`, imports `script` the same way, and calls `await (default export)(job, commonModule)`. **The script travels on stdin; stdin then stays open** as the liveness pipe: on stdin `end` / `close`, or IPC `disconnect`, the child calls `process.exit(…)` at once (it holds only copies; the parent deletes them). On `SIGTERM` the child closes its instance if it can and exits 143 (port the prototype's handler).
- Messages child → parent over IPC (`process.send`): `{ type: "progress", … }` (optional), `{ type: "done", result }` exactly once at the end, `{ type: "failed", message }` on a caught error (then exit 1). Anything the engine prints goes to stdout/stderr, which the parent keeps the last 4 KiB of for the server log only.
- **Yield to the event loop** (`await new Promise((r) => setImmediate(r))`) after every COPY page in export and restore, every statement batch (≤ 50 statements) in restore, and every table in the facts queries — pg-2a measured that without it the child does not notice a closed stdin until it finishes.
- Every child reports `peakRssMB: Math.round(process.resourceUsage().maxRSS / 1024)` in its `done` result.
- Entry URLs (`resolveEngineEntry`) and every path come in `job` from the parent; children resolve nothing themselves and never touch `meta.json`.
- **`failAt` points inside children** (test seam): `job.failAt` may name a point; on reaching it the child calls `process.kill(process.pid, "SIGKILL")` — a real killed child. Points: `export:page` (after the first page is written), `schema:dump` (after `pre.sql` is written), `archive:write` (after the `.partial` file is written, before it is fsynced), `restore:data` (after the first table's COPY commits), `probe:open` (after the probe opens the target).
- `common.mjs`: ported helpers from `plans/prototypes/pg-0/common.mjs`: `qi`, `userTables`, `columnsOf`, `sequences`, `catalog` (constraints with `and c.contype <> 'n'`), `ledgerFacts` (null when `to_regclass('drizzle.__drizzle_migrations')` is null), `rowHashes`, `verificationFacts(pg) → VerificationFacts` (yields per table), `yieldNow()`, `failPoint(job, name)`, `peakRssMB()`. No per-column hashes (the plan keeps them for diagnosis only; not built here).
- `export.mjs` (16 engine, on `workDir/source` only): port of `exportB.mjs` data path with 4 MiB pages (`pageBytes` from job), non-generated columns, ctid-ordered byte-bounded pages, per-page row-count check; then `facts`; writes `export/data/<n>.copy` and, **last**, `export/manifest.json` (an `ExportManifest`); the `done` result carries `{ textBytes, tables, rows, pages, peakRssMB }`. A missing ledger sets `ledgerMissing: true` and `facts.ledger: null` (never a silent failure).
- `schema.mjs` (16 engine + 16 tools), two modes from `job.mode`:
  - `"schema"`: open `workDir/source`, `dumpDataDir("none")`, close, open an in-memory clone with `loadDataDir`, `pgDump` `--section=pre-data` → `export/pre.sql`, `--section=post-data` → `export/post.sql` (port of pg-2a `schema.mjs` / prototype `exportB.mjs` tail). The memory peak (1.5 GiB at 300 MB).
  - `"archive"`: open `workDir/source`, `dumpDataDir("gzip")`, write the bytes to `job.partialPath`, fsync that file, close. The parent renames.
- `restore.mjs` (18 engine): `new PGlite(job.target, job.openOptions)` where `job.openOptions` is built by the parent as `engine18OpenOptions({ postgresqlconf: "max_wal_size = 64MB\nmin_wal_size = 32MB" })` (the target must not exist: the open initialises it); runs `job.statements.pre` one at a time recording failures; one transaction per table with one `COPY … FROM '/dev/blob'` per page (port `importB.mjs`, per-page row check); `setval` for every exported sequence (`lastValue` string, `isCalled`); `job.statements.post`; `RESET ALL`; `ANALYZE`; then `facts`, `database`, `serverVersionNum`, `encoding`; `close()`; `done` result is a `RestoreReport`. Statements come from the parent (`export/statements.json`, `{ pre: string[], post: string[] }`, made by `dumpStatements`), so no SQL is split in a child.
- `probe.mjs` (18 engine): `new PGlite(job.target, job.openOptions)` (`engine18OpenOptions()`, no `postgresqlconf`), for each name in `job.tables` (the parent passes `RESTORE_PROBE_TABLES` imported from `db/recovery.ts`): `select to_regclass($1)` for `public.<name>`; if present, `select count(*)::bigint as n, coalesce(sum(octet_length(t::text)), 0)::bigint as b from public.<name> t` (reads every value, TOAST included); close; `done` result is a `ProbeReport`.

### `EC/stages.ts` (parent side)
- `runChild({ child: "export" | "schema" | "restore" | "probe", job, onSpawn? }): { child: ChildProcess; result: Promise<unknown> }` — the launcher above; `result` resolves with the `done` result or rejects with an `Error` whose message is plain (`the export process was killed (SIGKILL)`, `the restore process exited (code 1)`) and logs the stderr tail with `console.error`. While a child runs, a `SIGTERM` listener on `process` forwards `SIGTERM` to it and waits for it to exit; when that listener was the only one, it removes itself and re-raises `SIGTERM` on `process` once the child is gone (so a host with no handler of its own still terminates). The listener is removed when the child exits.
- One function per stage (copy, export, schema, restore, verify (+probe), seal, archive) used by `run.ts`.
- `copy`: `fs.cpSync(source, workDir/source, { recursive: true, mode: fs.constants.COPYFILE_FICLONE, errorOnExist: true })` (reflink where the filesystem offers it, a plain copy elsewhere).
- `seal`: fsync every file of the target (open `r+`… use `fs.openSync(f, "r")` + `fs.fsyncSync`), then every directory bottom-up, the target folder last. On `win32` a directory fsync error is ignored (Windows cannot fsync a directory). The doc comment says why: neither engine syncs data files (pg-2c), so this is the only real file sync in the path.
- `archive`: run `schema.mjs` in `"archive"` mode to `archiveTo + ".partial"`, rename to `archiveTo`, write the companion `archiveTo + BACKUP_META_SUFFIX` (import from `db/recovery.ts`) as `.partial` then rename: `JSON.stringify(meta, null, 2)` of the caller's `archiveMeta` with `lock` deleted (as `backup.ts` `archiveMetaFile` does); fsync both files and their folder.

### `EC/run.ts`
```ts
export interface EngineConversionOptions {
  source: string        // a Postgres 16 PGlite data directory; never opened, never written
  workDir: string       // must not exist; created; holds source/ and export/
  target: string        // must not exist; the sealed Postgres 18 directory
  archiveTo: string     // must not exist; the Postgres 16 archive (.tgz) written before swap (PG2)
  archiveMeta: Record<string, unknown>   // meta.json content for the companion; the library reads no meta.json
  onStage?: (stage: EngineConversionStage) => void   // called at each stage start; errors from it are ignored
  failAt?: EngineConversionStage | "export:page" | "schema:dump" | "archive:write" | "restore:data" | "probe:open"   // test seam
}
export interface EngineConversionSuccess {
  ok: true; target: string; archive: string; companion: string
  preflight: { disk: ReturnType<typeof preflightDisk>; memory: ReturnType<typeof measureMemory> }
  facts: VerificationFacts            // the restored side's facts (the "verification manifest")
  measurements: { stageMs: Partial<Record<EngineConversionStage, number>>; peakRssMB: Partial<Record<"export" | "schema" | "archive" | "restore" | "probe", number>>;
                  bytes: { source: number; exportText: number; target: number; archive: number; peakWorking: number } }
}
export interface EngineConversionFailure { ok: false; stage: EngineConversionStage; reason: string; preflight?: EngineConversionSuccess["preflight"] }
export function convertDirectory(options: EngineConversionOptions): Promise<EngineConversionResult>   // never throws
```
Order: `preflight` (source has `PG_VERSION` reading `16`; `workDir`, `target`, `archiveTo` and `archiveTo.partial` do not exist; disk sum; memory measured) → `copy` → `export` (then the disk sum rechecked with the measured `textBytes`) → `schema` (then the parent writes `export/statements.json`) → `restore` → `verify` (`compareVerification` with the probe; then **delete `workDir/export`**) → `seal` → `archive` → delete `workDir/source`; remove `workDir` if it is then empty; return success.
- A stage-name `failAt` throws in the parent **at the end of that stage's work** (its effects exist, the next stage has not begun). A child-point `failAt` is passed in the job of the child that owns it (`export:page` → export; `schema:dump` → schema; `archive:write` → schema in archive mode; `restore:data` → restore; `probe:open` → probe).
- **Any failure**: delete `workDir` (`fs.rmSync(..., { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })`), the target, `archiveTo.partial`, and — only if this run wrote them — `archiveTo` and its companion; never touch `source`. Return `{ ok: false, stage, reason }` with a plain-words reason and **no raw error or stack in it** ("never publish raw errors"); the raw error and stack go to `console.error` (the server log) only. Reasons are short and say what stopped, e.g. `the old database engine could not read the copy`, `the export process was killed`, `the converted copy did not match the original (3 differences)`, `the probe could not reopen the converted database`, the disk reason from `preflightDisk`. A rerun after any failure must succeed.
- No module-scope side effects, no top-level await. Imports from `db/recovery.ts` (`RESTORE_PROBE_TABLES`, `BACKUP_META_SUFFIX`) are fine: it opens no database.

## Rules every worker's code holds
1. The original (`source`) is never opened by any engine and never written; only `workDir/source` is opened (pg-2a §5: opening a 16 directory writes to it).
2. Every open of the 18 engine passes `engine18OpenOptions(…)` (directly in TS; via `job.openOptions` built by it in children). `engines.guard.test.ts` enforces it.
3. Comments state the rule, never history. Banned in comments (ratchet `src/lib/shared/conformance/commentHistory.test.ts`): "used to", "previously", "no longer", "was once", "the first version", "this file exists because", "the whole reason", "deliberately not", "until 0NNN", "since 0NNN"; and do not narrate with "now". No other product's name in any repo file. It is a session, never a chat.
4. No real data: never open, copy or read anything under `~/.local/share/SerenePub/` or `/home/jody/Serene Pub/`. All data is synthetic or the repo's committed fixtures.
