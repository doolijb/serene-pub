# INVENTORY: does the engine conversion miss a damaged table file in the original? (pg-9, 2026-11-25)

Read-only investigation; nothing in the tree changed. Brief `plans/briefs/BRIEF-pg-9-junk.md`.

REPORT pg-9: does the conversion miss a damaged table file in the original?

**Answer: yes.** If a table's heap file is zeroed, truncated or deleted-in-part, the old engine reads it as fewer rows or none, with no error. The real `convertDirectory` then converts, verifies and reports success on a database that lost those rows. I reproduced it on real 0.5.3 data: `chat_messages` went from 20000 rows to 0 and the conversion returned `ok: true`.

Nothing in the repo was changed, and no server, build or vite dev was started. The only runs were in the scratchpad, one at a time under the flock and the 10G cap. Scratch data folders are deleted; scripts and logs are kept.

## Setup
- **Data used:** the 0.5.3 `tiny` fixture (pglite 0.2.17, Postgres 16.4). The `pg16/small` fixture is not in the repo; `placePg16Small` would build it. I added a 3000-row, 75-page table `big` to a copy, vacuumed and analysed.
- **Big fixture:** I also used the 0.5.3 big fixture (4021 pages, `chat_messages` 20000 rows over 1041 pages).
- **Real conversion:** it ran from a throwaway vitest config in the scratchpad with `root` set to the repo and `cacheDir` in the scratchpad. That works with nothing written in the repo; tsx cannot load the `?raw` imports.
- **Scripts and logs:** in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-9/`. Logs are `pg-9-*.log` one level up.

## Why random bytes did not raise an error
- **Settings:** `data_checksums` is off, `zero_damaged_pages` is off, `ignore_checksum_failure` is off.
- **How the engine is opened:** `openEngine16` is a plain `new PGlite(dir)` with nothing special.
- **No page-header check:** `pageinspect.get_raw_page` returned a random page with header values like `lower=44609` and `flags=-3890`, with no "invalid page" error. The wasm still contains the message strings, so the check is built in but is not applied. I did not find out why.
- **No setting turns it on.**
- **Loud failures come from downstream:** later reads trip over garbage ("could not access status of transaction", "memory access out of bounds", "out of memory"). A garbage page can also wreck the engine session ("cannot drop active portal").
- **Silent paths:** zeros, short files, and some random or 0xa5 pages read as "no rows".

## Table: damage, what the old engine returns, whether conversion succeeds, whether a check catches it
Conversion results are for `big`, a real table `chat_messages`, and `users` (referenced by foreign keys).

- **Check D:** JS page-header scan of every relation file, no engine needed.
- **Check G:** every index entry must point at an existing page and an existing line pointer.
- **Check B:** `relpages` larger than the file.
- **Check F:** count with an index versus count by seq scan.
- **Check amcheck:** `verify_heapam` and `bt_index_check(heapallindexed)`.

| Damage | Old engine reads | Conversion | D | G | B | F | amcheck |
|---|---|---|---|---|---|---|---|
| Whole file zeros | seq scan and `select *` return 0 rows; `count(*)` returns the old 3000 via a visibility-map index-only scan (0 on `chat_messages`); `COPY` and ctid queries return nothing | **Succeeds.** `big` 3000→0, `chat_messages` 5→0 and 20000→0, `ok: true`. `users` fails verify. | catches (zero pages) | **catches** | misses | misses on `chat_messages`, catches on `big` | misses |
| Truncated to 0 | 0 rows; `count(*)` on an index-only scan returns 3000 | **Succeeds** (0 rows) | misses | **catches** (all entries past end of file) | catches only if `relpages` was set (not on `chat_messages`) | `big` yes, `chat_messages` no | misses |
| Truncated mid-page | rows from the whole pages only (1520 of 3000); the short last page is ignored; on a one-page file, 0 rows | **Succeeds** | flags the file length not a multiple of 8 KiB | **catches** | only if `relpages` was set | `big` yes, `chat_messages` no | misses |
| Truncated to a page boundary (half) | half the rows (1480); 13117 of 20000 on `chat_messages` | **Succeeds** | misses | **catches** | only if `relpages` was set | `big` yes, `chat_messages` no | misses |
| One page zeroed | that page's rows disappear (2960 of 3000; 19967 of 20000) | **Succeeds** | catches (zero page; can't tell damage from a legitimate empty page) | **catches** (40 entries on an empty page) | misses | `big` yes, `chat_messages` no | misses |
| Whole file 0xa5 | inconsistent: `count(*)` and `select *` return 0 on some tables, ctid queries return garbage rows | **Fails**, loudly: export error, or verify mismatch on `users` | catches (insane headers) | misses | misses | partly | not tested (random errors loudly) |
| Whole file random | errors ("memory access out of bounds", "could not access status of transaction"); `users` `count(*)` returned 0 silently | **Fails** at export ("the old database engine could not read the copy") | catches | misses | misses | n/a (errors) | errors |
| One page random | errors; `chat_messages` `count(*)` returned 0 silently | **Fails** at export | catches | misses | misses | n/a | errors |
| File deleted | errors ("could not open file") on every read; `pg_relation_size` returns 0 | **Fails** at export | misses | **catches** | catches when `relpages` is set | n/a | errors |

Further notes on the table:
- **Why `users` is different:** emptying `users` fails verify with "9 differences". I did not see the problem list, only the count. I infer the restore's foreign-key constraints fail because other tables reference `users`. That is an accident, not a damage check, and the message says nothing about damage.
- **Why the export's own check catches 0xa5:** the export throws "page row mismatch" when `COPY` and the ctid query disagree. That is why 0xa5 fails in conversion.
- **What the verification gate says:** for every silent kind the gate's counts and hashes match, because both sides came from the same read. Only the exported row count and hash are smaller. Nothing in the export notices; it compares nothing against file size, `relpages`, `reltuples`, the visibility map or index entries.
- **`pg_relation_size` is useless as a check.** It is the file's length, so it agrees with the damaged file in every case.

## Answer to 3: does the old app lose the rows too?
**Yes, for any read that fetches rows.** I did not start the app. I used the same engine and app-style queries on the same damage:
- **Seq scans, `select *`, and heap-fetching lookups:** `chat_messages` returns 0 rows for `select id`, `order by id limit 2` and `where id=1`.
- **Truncated files:** index lookups on `chat_messages` throw "could not read block 0 … read only 0 of 8192 bytes". That is a loud error the person would already have seen. The export's seq scan reads such a file silently.
- **Tables the visibility map marks all-visible (vacuumed):** `select count(*)` and index-only id lookups still return the old values (3000 on `big`). So the old app can be inconsistent with itself.

The conversion does not make a damaged database worse than the old app showed. It faithfully carries over what a row read sees. What it adds is that the converted copy is self-consistent and clean, so the loss no longer announces itself, and the person gets a success message. The original is kept as `serene-pub.db.pg16-<stamp>`, so nothing is destroyed.

## Candidate checks: cost and false-alarm risk
All timings are warm, in a 128 MB buffer cache, on a 4021-page database (24k index entries).

- **G, index entries point at missing data (best candidate).**
  - **How:** for one btree per table (primary key first, skipping partial indexes), list the non-dead leaf entries with `pageinspect` `bt_page_items`. Every entry must point at a block below `nblocks` and at an offset within `(pd_lower−24)/4` of that page. The invariant holds because vacuum removes index entries before it truncates heap pages or line pointers.
  - **Catches:** every silent kind: zeros, truncation (any shape), one zeroed page, deleted file. It does not catch random or 0xa5 pages, which already fail loudly.
  - **Cost:** about 200 ms on the 0.5.3 big fixture (210–225 ms in every run), about 130 ms on the tiny one. It needs the `pageinspect` extension in the working copy, which exists in the installed `pglite-pg16` dist but not as a `contrib/*.js` wrapper (I used an inline `{name, setup}`). `create extension` followed by `drop extension` left `pg_class`, `pg_proc`, `pg_type` and `pg_extension` unchanged. I did not confirm the exported facts and dump come out identical.
  - **False alarms: zero in what I ran.** Healthy tiny and big fixtures; heavy-churn healthy databases (20000 rows with HOT and non-HOT updates, deletes, rollbacks, a savepoint rollback, partial and non-partial indexes, an unlogged table); un-vacuumed with dead index entries; vacuumed; vacuum-truncated tail (file shrunk 528→300 pages); and a SIGKILLed unclean shutdown checked after WAL replay on open (0 violations in 30656 entries each time).
  - **Blind spots:** tables with no valid non-partial btree (one in the big fixture, `chat_lorebooks`; `noindex` in my churn set), and damage that also destroys the index. It checks one index per table; a missing index file would make it error rather than pass.
  - **Not tested:** other index kinds, a table whose own index is the only damaged file, and very large databases (extrapolated to roughly 10 µs per entry, so 1M entries is about 10 s; unmeasured).
- **D, JS scan of every relation file for insane or zero page headers.**
  - **Cost:** 20–65 ms on 4021 pages.
  - **Catches:** zero pages, insane headers, partial pages.
  - **Misses:** all truncation at a page boundary and deletion.
  - **False alarm:** run on an unclean directory before WAL replay it flagged 47 zero pages in a healthy database. A zero page is also legal in a healthy table. Only usable after the engine has opened the copy and replayed.
- **B, `relpages*8192 > file size`.**
  - **Catches:** truncation, but only where `relpages` is set. 31–47 of 124–130 relations have `relpages=0` with data (never analysed), and `chat_messages` in the big fixture is one, so it missed every damage kind there.
  - **False alarms:** none on healthy fixtures. I think it would false-alarm on unlogged tables after a crash; I did not test that.
  - **Verdict:** weak.
- **F, index count versus seq count.** It depends on visibility-map bits, so it misses zeros on unvacuumed tables. Not reliable alone.
- **amcheck (`verify_heapam`, `bt_index_check` with `heapallindexed`).** Silent on every silent kind: it reports 0 problems on zeros, truncation and zeroed pages. It only errors where a page is random, which already fails loudly. It does not help.
- **Page-header validation switch / `data_checksums`.** None exists in this engine build.

I am not recommending shipping anything. G is the only candidate with false-alarm evidence behind it, and that evidence is limited to the cases above. A false alarm would block someone's upgrade, so the owner should decide whether to extend the evidence first.

## What I could not establish
- **Why header validation does not fire** in this build.
- **The exact 9-difference list for `users`** (only the count is reported). I did not capture the problem detail.
- **A real old app run:** I used the same engine's queries instead.
- **Any real 0.5.x user database with churn:** only the two fixtures and my synthetic churn.
- **Checks on very large databases or on Android/phone speed.**

## Noticed, not done
- The user-facing failure reason for loud export failures is "the old database engine could not read the copy", with no mention that the file may be damaged.
- The `users` verify failure message ("did not match the original (9 differences)") hides the real cause.
- `count(*)` can return a stale number through a visibility-map index-only scan, so a count-only check, here or in a diagnostic, is unreliable on vacuumed tables.
