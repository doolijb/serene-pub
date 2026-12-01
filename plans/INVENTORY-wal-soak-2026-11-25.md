# INVENTORY: does the write-ahead log stay bounded? — measurement (pg-2b, 2026-11-25)

Scratch only; nothing in the tree changed. Scripts and raw logs: `<scratchpad>/pg-2b/` (`soak.mjs`, `lib.mjs`, `kill.mjs`, `log-a.txt`, `log-b.txt`, `log-kill.txt`, `log16-a.txt`). The worker left the logs but no report; the lead read them and ran the old-engine comparison.

**Answer: no. While the app runs, the log grows without bound on the new engine, and it did on the old engine too.** The app issues no `CHECKPOINT` anywhere (`src/lib/server/db`: none), and nothing in the engine issues one by itself during a run. A `CHECKPOINT`, or a clean close, brings it back down.

## New engine (`@electric-sql/pglite` 0.5.15, opened with the app's own options)
Settings: `max_wal_size` 64MB, `min_wal_size` 32MB, `wal_recycle` on, `checkpoint_timeout` 5min, `wal_level` replica, `fsync` on, `synchronous_commit` on, segment 16MB.
Soak: 200,000 mixed writes (inserts, updates, deletes; bodies 200 bytes to 4 KB; transactions of 1 to 30 statements), one process, engine never closed, 131 s.

| Writes | (a) no checkpoint: log | (b) `CHECKPOINT` every 20,000: log |
|---|---|---|
| 0 | 16 MB | 16 MB |
| 25,000 | 48 MB | 32 MB |
| 50,000 | 80 MB | 64 MB |
| 100,000 | about 130 MB | 64 MB |
| 200,000 | **240 MB (15 segments), still rising in a straight line** | **64 MB, flat from 65,000 on** |

- (a) grows one 16 MB segment per about 13,000 writes, about 1.2 KB of log per write. No plateau.
- A `CHECKPOINT` at the end of (a) took 88 ms and brought the log from 240 MB to 64 MB (data folder 437 → 261 MB).
- In (b) each `CHECKPOINT` took 19 to 52 ms.
- Clean close 5 ms; reopen about 100 ms; all 69,303 live rows present; log 80 MB after reopen.
- Killed without closing (own child, SIGKILL, after 40,000 rows): reopen with replay 377 ms, all 40,000 rows present, log 64 MB after.
- Process memory flat at about 655 MB throughout.
- (c) "what the app does today" equals (a): the app runs no checkpoint.

## Old engine (`pglite-pg16`, 0.2.17, default options), for comparison
100,000 of the same writes with no checkpoint: log 5 MB → 117 MB, straight line (1 MB segments); a `CHECKPOINT` brought it to 64 MB. So the growth is not new with the swap.

## What it means
A pub that runs for weeks without a restart accumulates log in its data folder in proportion to what it writes; it is given back at the next clean stop or the next checkpoint. Not measured: how much a real session writes per message (pipeline runs are large rows), so no figure for "MB per day of play" yet. Not measured: Windows, Android.

## Remedy (not built; owner question PG14)
The app asks for a `CHECKPOINT` itself. Candidates: (1) when the log passes its configured limit (`pg_ls_waldir()` sum above `max_wal_size`, checked on a slow timer, only if anything was written); (2) on a fixed timer after writes (for example every 5 minutes, Postgres's own `checkpoint_timeout`); (3) only at quiet moments (no run in flight). Cost seen: 20 to 90 ms per checkpoint at these sizes, during which the single database handle is busy. No budgets test was added: the plan adds one only if the log is bounded as the app runs today.
