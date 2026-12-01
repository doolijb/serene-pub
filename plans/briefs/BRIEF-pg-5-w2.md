# BRIEF pg-5-w2 — the surfaces: Data tab, /recovery, socket types, docs, NOMENCLATURE

Read `plans/briefs/BRIEF-pg-5-common.md` FIRST and whole: its safety rules, commands and THE DESIGN bind you, and its sentences and labels (S1–S9, L1, C1, P1) are the only new words you may use, exactly as written there. This brief adds only what is yours.

Another worker (w1) is building `src/lib/server/db/recovery.ts` at the same time. Code against the contract in the common brief (§5 `BrokenDirEntry.kind` gains `"kept-original"`; §6 `restoreBlockedReason(paths)` and `backupNeedsConversion(name, paths)`). Never edit `recovery.ts`. Until w1 lands, `tsc` will show errors about those names: that is expected; check with `grep -n "restoreBlockedReason\|backupNeedsConversion\|kept-original" src/lib/server/db/recovery.ts`.

## Goal
Every place a set-aside kind is worded gives the kept original its own true label (L1); deleting one says what is lost (C1); the `/recovery` restore says before it starts that an old-engine backup is converted first (S6), refuses up front while a conversion is unfinished (S8), and does not claim a restore-failed folder that a failed conversion does not leave (S7). Docs and names follow.

## Files owned (edit only these)
- `src/lib/shared/sockets/types.ts` — ONLY `namespace Backups` (~18281–18348): `SetAsideRow.kind` gains `"kept-original"`; update its doc comment (a database a recovery set aside, a restore that did not open, or the original kept by a database engine conversion).
- `src/lib/client/components/settingsTabs/DataSettingsTab.svelte`:
  - the row label (~296–298): `broken` → "set aside by a recovery" (unchanged), `restore-failed` → "a restore that did not open" (unchanged), `kept-original` → L1. Use an explicit three-way choice, never a two-way ternary that would call a kept original "a restore that did not open".
  - `deleteSetAside` (~137–148): for a kept original the confirm text is `Delete "<name>" and everything in it?\n\n` + C1 + ` ${formatBytes(bytes)}. This cannot be undone.`; other kinds keep today's text. Pass the kind into the function.
  - The "Databases set aside" card intro (~276–281): append P1 as one more sentence.
  - The header comment (lines 3–28): one sentence that the set-aside list also holds the kept original (PG3), stated as a rule.
  - Nothing else: no new listener, no `notify`/toast, no restore here (ruling 2026-09-09; the header already says so).
- `src/routes/recovery/pages.ts` — `brokenTable` row label (~109–113): three-way, `kept-original` → L1 (keep the existing two words for the other kinds).
- `src/routes/recovery/restore/+server.ts`:
  - First, right after the backup is found: `const blocked = restoreBlockedReason(paths)`; when set → `renderProblemPage("The restore cannot go ahead", [blocked, "Nothing was changed."])` (S8), no token issued.
  - `const converts = await backupNeedsConversion(backup.name, paths)`. On the confirm page, when `converts`, add S6 as one more paragraph right after the first one ("Serene Pub will put …").
  - On a failed restore, the third paragraph is S7 when `converts`, else today's restore-failed sentence. The first two paragraphs stay.
  - Header comment: one sentence stating that an old-engine backup is converted inside the same request (no progress page; the confirm step says so).
- `src/routes/recovery/delete-broken/+server.ts` — the kind sentence (~38–40): three-way; `kept-original` → C1. The third paragraph ("This cannot be undone…") stays.
- `src/routes/recovery/routes.test.ts` — add tests (below).
- `docs/troubleshooting.md` — "The database engine doesn't match" (~220–226): delete the two sentences "Backups made by the older engine cannot be restored by this version yet; restoring one is refused with "… holds a database from an older database engine (Postgres 16), which this version of Serene Pub cannot restore."" and say instead: backups made by the older engine restore like any other, from the recovery page or `npm run db:recover -- --restore <file>`; they are converted first, which can take several minutes, and if that stops nothing is changed and nothing is left behind; a restore is refused while a conversion has not finished. In the **What you see** paragraph, after "nothing deletes it by itself", add that an administrator can delete it from **Settings › Data** or **Admin › Data and backups**, where it is listed with its size and date. Also check the "Database won't open" subsections (~111–219) for any sentence these changes make false, and fix only those.
- `docs/system-settings.md` — "Data and backups" (~92–96): the list also shows the original database kept by a database engine conversion (with its size, date and a Delete that says it is the last way back to the older version without a backup file; nothing deletes it by itself); backups made by the older engine restore from the recovery page or `npm run db:recover`, converted first.
- `NOMENCLATURE.md` — two edits only:
  1. §19 row **engine conversion** (line ~1223): in *Owns*, after `the converter library (`convertDirectory`)`, add `and its inner `convertWorkFolder` (export through seal on a filled work folder: the boot's conversion and the restore of an old-engine backup both run it)`; in *Does not own*, replace `listing the kept original in Data and backups (pg-5)` with `the restore of an old-engine backup and the set-aside listing that shows and deletes the kept original (`db/recovery.ts`: kind `kept-original`, `KEPT_ORIGINAL_PREFIX`)`. Keep the row on one line.
  2. §25 change ledger: append one bullet at the END of the ledger list, in the shape of the 2026-11-23 pg-4b bullet: `- **2026-11-24 (lane pg-5 — old-engine backups restore again; the kept original is listed and deletable; owner PG3, PG5, PG11 "Make your best guesses for the rest and go"; no migration, no setting, no event family; 🚧 ★ names and copy provisional).**` then: *changed* ⏳ **engine conversion**: `convertWorkFolder` (`WorkFolderConversionOptions`, `WorkFolderConversionSuccess`, `WorkFolderConversionResult`) is the inner of `convertDirectory`; a restore of a Postgres 16 backup extracts it into `serene-pub.db.restoring-<stamp>/source` and runs it, then the restore's two renames; a failed one leaves nothing behind. *new (implementation, `db/recovery.ts`)* the set-aside kind `kept-original` (`KEPT_ORIGINAL_PREFIX`), `restoreBlockedReason`, `backupNeedsConversion`, `restoreBackup`'s test seam `conversionFailAt`; `db/lock.js` `setRunningLockLength`. ★ copy: S1, S6, S7, L1, C1, P1 (quote each in italics as the pg-4b bullet does). No retired word.
  Before writing, read NOMENCLATURE §1 and §24 (headings at lines 29 and 1772) and check none of the new words is in §23 Retired words (line 1534). Edit with the Edit tool on the exact strings; the file is shared, so re-read right before each edit.

## Files readable (read, never edit)
`src/lib/server/db/recovery.ts`, `src/lib/server/sockets/backups.ts` (no change is needed there: it forwards `listBrokenDirs`; if you think one is, report it), `src/lib/client/admin/sections/data/Page.svelte` (embeds `DataSettingsTab`), `src/routes/recovery/{guard.ts,finish.ts,+server.ts}`, `STYLE-GUIDE.md` §10 Writing (quoted below), `plans/briefs/BRIEF-pg-5-common.md`.

STYLE-GUIDE §10, quoted: "Sentence case everywhere." · "A button says what happens." · "One name per thing, across the whole flow" · "Labels are nouns, hints are sentences, empty states are invitations, errors say what went wrong and what to do." · "No filler" · "Help is one sentence."

## Out of scope (written down, never built)
A restore button or flow in Data and backups (withdrawn: ruling 2026-09-09). A progress page. Marking old-engine backups in the backups list. The CLI (`scripts/*`: a later worker). `admin/supportReport/gather.ts`. Any edit to `recovery.ts`, `lock.js`, `engineConversion/*`. New sentences beyond the common brief's list: if one seems needed, stop and report it.

## Tests to write (`src/routes/recovery/routes.test.ts`; follow the file's `event()` helper and its temp data folder; clean up every file and folder you create, and put `meta.json` back as you found it)
- A restore post while `meta.json` has `engineConversion: { stage: "export", failure: { stage: "export", reason: "x", appVersion: null } }` answers the S8 page (heading and S1 present), with no confirm token and no folder created.
- The confirm page for a copy of the committed tiny 0.5.3 archive (`path.join(FIXTURES, "tiny", "serene-pub.db.tgz")`, `FIXTURES` from `$lib/server/attic/testFixture`) placed in `backups/` contains S6; the confirm page for the file's existing junk `BACKUP` does not.
- `GET /recovery` with a `serene-pub.db.pg16-2026-11-20T00-00-00-000` folder in the data folder lists it with L1; a `POST /recovery/delete-broken` naming it (first post, no token) answers the confirm page containing C1 and deletes nothing.
Nothing here restores (the file's header says why).

## Done means
- `src/routes/recovery/routes.test.ts src/routes/recovery/guard.test.ts src/lib/shared/sockets/gatedEvents.test.ts src/lib/shared/conformance/commentHistory.test.ts` green (if w1 has not landed, the new routes tests fail on the missing helpers: report which, and stop there; the supervisor reruns).
- `tsc`: 0 errors in your files once w1 has landed.
- svelte-check: 0 errors in `DataSettingsTab.svelte`.

## Report (your final message)
Changed files with what changed (file:line for each item); every sentence you placed and where (they must be the common brief's, verbatim); tests run with exact counts and every failure's output; `tsc` and svelte-check results for your files; any rule you broke; **Noticed, not done** (include anything in the docs that is still false and is outside your lines). One line answering any relayed status question.
