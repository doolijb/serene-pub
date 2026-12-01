# BRIEF pg-12 — administrators are notified when the table check finds a suspect table — 2026-11-26

One `lane-worker`. Small task. Edit-tool edits only; never `git` anything but `diff`/`status`; never `npm run build`, `npm run sdk:build`, vite, or anything that writes `build/` or the SDK dist (the owner is using the current build); never read or write `~/.local/share/SerenePub`; never `prettier --write`; no migration (none is needed: if you think one is, STOP and report).

## Ruling (owner, 2026-11-26, quoted)
PG16 "Should administrators also get a notification?": "Yes: notify administrators when a table is suspect (recommended)".
Standing: PG15 (2026-11-25) "Run the check and warn, but still convert" — the check never fails or delays a conversion; a notification that cannot be raised never stops a boot.

## Read first
- `plans/REPORT-pg-11-2026-11-25.md` (what the table check is, where its warning shows, the ★ sentences).
- `src/lib/server/db/index.ts` `writeEngineMovedNote` (~line 846): the one place that, on the boot that moved the database, writes the History note and already knows the suspect tables (`recordedSuspectTables`).
- `src/lib/shared/notifications/kinds.ts` (whole file, 329 lines: `defineNotificationKind`, levels, `clearsOn`, `regardingFor`), and the nearest existing example: `DATA_UPGRADE_DONE` raised in `src/lib/server/attic/finish.ts` `announce` (~152–176) to every admin.
- `src/lib/server/notifications/store.ts` `raiseNotification`.
- NOMENCLATURE §1, §24, the notifications group section, the §19 **engine conversion** row, §25.

## Build
1. **One new notification kind** in `kinds.ts`: id `core:notification/engine-check-found@1`. Level: the warning level the file offers (not info, not an error that blocks). Text (★, lead's proposal, keep unless it breaks a rule of the file; report every sentence):
   - title: "Some tables may be missing rows after the database engine move"
   - detail: names the tables (a variable; one table or several must both read right; if the kind's templating cannot do plural forms, pass one already-joined string the way `writeEngineMovedNote` joins names) and ends with what to do: keep the original and the old-format backup until this has been looked at.
   - cta: "Open History"; href the same History view the engine note lands in (`/admin/history?type=data-upgrade` unless the engine note is filed elsewhere: check).
   - `clearsOn`: choose the option under which it stays until the admin has actually opened it (a warning must not vanish because a list was scrolled); say which and why. `regarding`: add the one `regardingFor` entry it needs, following the file's pattern, so a second raise would re-light the same row, never add a second.
2. **Raise it once, to every admin**, from the same code path that writes the engine note, only when `suspects.length > 0`, on the boot that moved the database. Best effort: wrapped like the note (a failure logs a warning and the boot continues). One writer: do not raise it from anywhere else (not from the status page, recovery, or the delete confirmation).
   - CHECK the 0.5.3 path: when a 0.5.3 folder is converted and then upgraded through the attic in the same start, are the administrators' `users` rows present at the moment `writeEngineMovedNote` runs? If not, the notification would reach nobody. Say what the order is (file:line) and, if admins are not there yet, raise it at the earliest point of that same start where they are, still once, still from one place. If that needs more than a small change, STOP and report with options.
   - The old-backup restore path (`db/recovery.ts`, which logs suspect tables after restoring an old-format backup): does a restore go through the same note-writing boot? Say yes/no with file:line. If a restore finds suspects and no notification would follow, report it under Noticed, not done; do not build it.
3. **Second boot changes nothing**: a test that the notification is raised once on the boot that moved a database with a suspect table, names the table, goes to every admin and to no member, and that a second boot raises nothing new. And that a healthy conversion raises none. Reuse pg-11's fixtures/helpers (`tableCheck.int.test.ts`, `upgrade.engine.int.test.ts`, `engineBootHarness.ts`); if a full boot harness is too heavy, test the function that raises with a fake record plus one harness case.
4. **Names and docs, same change**: NOMENCLATURE (the kind in the notifications group; one sentence in the §19 engine conversion row; a §25 line dated 2026-11-26, lane pg-12); `docs/troubleshooting.md`: one sentence where the table check warning is described, saying administrators also get a notification. No other-product names. Comments state the rule, never history ("no longer", "used to" fail a conformance test).

## Files owned
`src/lib/shared/notifications/kinds.ts`; `src/lib/server/db/index.ts` (`writeEngineMovedNote` and the smallest helper beside it; NEVER add a top-level `await` to this file); a new small module under `src/lib/server/db/` if that keeps `index.ts` thin; test files for the above; `NOMENCLATURE.md` and `docs/troubleshooting.md` (the named lines only). If a notification kind needs registering anywhere else to render (a list, an icon map, a client switch), that one line is yours too: name it in the report.

## Checks (run in the FOREGROUND, wait for them, report real output)
- `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-12-tsc.log 2>&1`
- Tests only in this form, never `-u`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-12-N.log 2>&1"`
  Run: your new tests, every test file under `src/lib/shared/notifications/` and `src/lib/server/notifications/`, `src/lib/server/db/engineConversion/tableCheck.int.test.ts`, `src/lib/server/attic/upgrade.engine.int.test.ts`, and the `commentHistory` conformance test.
- Never use `pkill -f`. Never `kill -9`.

## Stop and ask when
CLAUDE.md §Decisions applies. A migration, a new setting, a second writer, or a change outside the owned files seems needed.

## Report (final message; you cannot write report files, so put everything in the message)
Per item, file:line; every sentence a person can read, marked ★; the order finding for the 0.5.3 path; the restore-path answer; test and tsc summaries with log paths; what could not be run; Noticed, not done.
