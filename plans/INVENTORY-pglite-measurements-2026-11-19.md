# INVENTORY pg-2a — engine measurements before the swap — 2026-11-19

Saved by the lead from the worker's hand-back (condensed; nothing left out that a lane needs). Brief `plans/briefs/BRIEF-pg-2a.md`. Scratch only; synthetic data; no repo file changed; no real data touched. Scripts and logs: `scratchpad/pg-2a/`. Linux x86-64, Node 25.0.0. Old = PGlite 0.2.17 (PG 16.4) + tools 0.2.4; new = 0.5.15 (PG 18.6). Each engine in its own process.

**Synthetic data:** the repo's 176 migrations applied by the old engine (1,832 statements, 1 failed: `0022` column already exists), 137 tables, the migrations ledger added by hand; 46,038 rows; 308.9 MB on disk of which `pg_wal` 64 MiB. `pipeline_runs` 600 rows of ~450 KB JSON text. Lighter than the real copy in `pipeline_run_nodes`-style bulk.

## 1. CHECKPOINT and WAL (50k mixed writes)

| | old | new |
|---|---|---|
| `max_wal_size` / `min_wal_size` | 64MB / 80MB | 1GB / 80MB |
| `wal_segment_size` | 1MB | 16MB |
| `fsync` | on | **off** |
| 50k writes | 192 s | 5.2 s |
| `CHECKPOINT` advances the redo point | yes | yes |
| Segments deleted by `CHECKPOINT` or by close/reopen | none (recycled) | none (recycled) |
| Checkpoint by itself during the writes | no | no |

New engine: `postgresqlconf` and `initDbStartParams: ["-c", …]` set `max_wal_size` / `wal_recycle` at initdb and persist in `postgresql.conf`; `startParams` fails to initialise; on an existing directory `postgresqlconf` applies for that open only; `ALTER SYSTEM` is refused. The old engine ignores all of these.

## 2. Test template (same on both engines)

| | `nextval` after 10 inserts |
|---|---|
| `CHECKPOINT`, then `dumpDataDir` | 11 (no replay) |
| no `CHECKPOINT` | 34 (replay moved the sequence) |
| clean close and reopen, then dump | 11 |

Full schema, no rows: dump 43.8 MB old → 68.0 MB new (gzip 5.8 → 7.6 MB); `loadDataDir` median 253 ms old, 228 ms new; `loadDataDir` runs no initdb (188 ms warm on both).

## 3. Memory per stage (peak RSS, 309 MB source)

| stage | engine | peak RSS | wall |
|---|---|---|---|
| export (4 MiB pages) | old | 848 MiB | 3.3 s |
| export (1 MiB pages) | old | 852 MiB | 3.5 s |
| schema (in-memory clone + pg_dump) | old + tools | **1,503 MiB** | 1.9 s |
| archive (`dumpDataDir("gzip")`) | old | 1,142 MiB | 5.0 s |
| restore | new | 1,099 MiB | 7.6 s |
| probe | new | 635 MiB | 0.4 s |

Archive: 106.7 MB gzip; its tar's second entry is `/PG_VERSION` (leading slash, within the first KiB); today's `inspectArchive` strips leading slashes (`db/recovery.ts` ~532), so it passes.

## 4. Disk

| item | bytes |
|---|---|
| source copy | 308.9 MB |
| export text | 364.8 MB (1.18×) |
| target after restore + `ANALYZE` | 418.4 MB, of which **`pg_wal` 201.3 MB** |
| target opened with `max_wal_size = 64MB`, `min_wal_size = 32MB` | 284.2 MB (WAL 64 MiB), same time and memory |
| archive | 106.7 MB |

Peak at verify (source + export + target): 1,092 MB = 3.53×; with the WAL cap 958 MB = 3.10×. After the export is deleted (source + target + archive): 834 MB = 2.70×.

## 5. Killed child

- Restore child killed mid-way: source unchanged; rerun from a deleted working folder succeeded.
- Export child killed mid-way: the directory it opened changed (2 files: `global/pg_control`, a stale `postmaster.pid`); a normal export also writes 3 files. **Opening a 16 directory writes to it: the conversion must only ever open the working copy.** Rerun succeeded.
- Orphan: a child does **not** notice a closed stdin as the export is written (one long microtask chain); with a `setImmediate` yield after each page it exited 651 ms after its parent. Polling `process.ppid` untested.

## 6. A bare instance

| | old | new |
|---|---|---|
| in-memory, cold | 558 ms, 873 MB | 963 ms, 1,124 MB |
| in-memory, warm | 363 ms | 779 ms |
| empty disk dir, first open | 3.5 s | 1.14 s |
| disk dir, reopen | 162 ms | 166 ms |

## Plan claims
Confirmed: `CHECKPOINT` before the template dump is replay-free on the new engine; `loadDataDir` runs no initdb; the corrected stage order's disk sum; the archive passes `inspectArchive`; WAL settings can be set at initdb. Refuted: "children exit when stdin closes" (needs a yield per page); 1 MiB pages lower memory (they do not). Still unmeasured: the WAL soak beyond `min_wal_size` (pg-2b); real-size `pipeline_runs` and `pipeline_run_nodes`-style tables.

## What follows for the lanes
- pg-3: the working copy is the only directory an old engine opens; children yield per page and exit on a closed stdin; the target is created with a WAL cap at initdb (values to be chosen from pg-2b; 64MB/32MB measured here); the schema stage is the memory peak (1.5 GiB at this size).
- Swap lane: the template keeps its `CHECKPOINT`; expect a 1.55× template dump and no slower loads; the 61 files with a bare `new PGlite(` pay about 0.4 s and 0.2 GB more each.
- **Open: the new engine runs with `fsync = off`.** Whether it can be turned on (`postgresqlconf`), what that costs, and what a power cut does to a directory either way is unmeasured. It decides durability for every user, so it is measured before the swap lane is briefed (pg-2c).

# pg-2c — does the new engine keep data through a crash (2026-11-19)

Brief `plans/briefs/BRIEF-pg-2c.md`. Scratch only; scripts and logs `scratchpad/pg-2c/`.

**Answer.** As shipped, 0.5.15 is less safe than today's engine against a power cut: its start flags include `-F` (`fsync=off`) and it opens the WAL with no sync flag, so nothing is ever forced to disk. Today's engine opens the WAL `O_SYNC`. Opening the new engine with `-F` removed and `wal_sync_method=open_datasync` gives today's WAL behaviour at today's cost per commit.

| | old 0.2.17 | new as shipped | new, `-F` removed + `open_datasync` |
|---|---|---|---|
| `fsync` / `wal_sync_method` | on / open_datasync | off / fdatasync | on / open_datasync |
| WAL opened `O_SYNC` | yes | no | yes |
| sync syscalls in 2,000 commits | 0 | 0 | 0 |
| 2,000 single-row commits | 8.85 s (4.4 ms) | 0.22 s (0.11 ms) | 7.9 s (3.9 ms) |
| 50k writes in 500 batches | 24.4 s | 4.0 s | 6.1 s |
| SIGKILL mid-write, 10 trials: opened / acked commits lost / corruption | 10 / 0 / none | 10 / 0 / none | 10 / 0 / none |

- The emscripten `NODEFS` layer has no fsync operation in either engine: Postgres's fsync/fdatasync never reach Node. The only durability either engine has is the `O_SYNC` WAL. **Data files are never synced, today or after.**
- `postgresqlconf: ["fsync=on"]` and `ALTER SYSTEM` are overridden by `-F` in `PGlite.defaultStartParams`. What works: `startParams: PGlite.defaultStartParams.filter(x => x !== "-F").concat(["-c", "wal_sync_method=open_datasync"])`, **on every open** (nothing is stored in the directory). `open_sync` aborts the wasm at start. `wal_sync_method=fsync` makes no syscall.
- `close()` runs a shutdown checkpoint; a copy taken right after close is complete (identical 5 s later, reopens). No sync is issued at close on either engine.
- The SIGKILL drill shows engine recovery only (the page cache survives a process kill). A real power cut was not measured (needs root). Unmeasured also: a kill during a checkpoint, a 300 MB database, why `open_sync` aborts.
