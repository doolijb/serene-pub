# BRIEF nav-1g-b-w1 — date the forks that have no date: the safety test, the write, the boot pass — 2026-11-20

Worker for lane nav-1g-b (supervisor re-reads every diff). App repo `/home/jody/github/serene-pub` only. Report in your final message (under 600 words): changed files with line numbers, tests run with counts and log paths, anything you could not do, any rule you broke.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You never need `sdk:build` here: do not run it, and run no build.)

## Goal
Installs of 0.6 hold forks (`lorebook_branches` rows) with no fork date (`fork_year IS NULL`) on lorebooks that keep a timeline. Owner rulings 2026-11-20: NV6 "Forks on a dated lorebook should always have a start date, and enforce safety"; NV7 "At update, give each old fork the date of the newest thing it could already see". The date rule is already written, read-only: `plannedForkDates(db, lorebookId)` in `src/lib/server/lorebooks/forkDatesPass.ts` (read its header; do not change its rule — if you think it is wrong, say so in the report). It answers, for every dateless fork of a dated book, `{ branchId, parentId, date | null }` (null = left as it is: nothing dated on its parent's line and no present).

**The property that makes this safe:** for every fork that gets a date, the rows the fork reads are IDENTICAL before and after, on the day of the pass, proved through the REAL reading functions. Build that test FIRST (step 1), and only then the write (step 2).

## Files owned (edit only these)
- `src/lib/server/lorebooks/forkDatesPass.ts` (add to it; keep `plannedForkDates` as it is)
- `src/lib/server/lorebooks/forkDatesPass.int.test.ts` (new)
- `src/lib/server/lorebooks/forkDatesPass.boot.int.test.ts` (new)
- `src/lib/server/startup/index.ts` (one new task entry only)

Readable: anything. Patterns to copy: fixtures in `src/lib/server/state/forkDateFor.int.test.ts` (test DB setup, `vi.mock("$lib/server/db")`, `createTestUser`, inserting books / entries / bindings / branches / sessions / characterVersions / entryAmendments); statement counting `countStatements` in `src/lib/server/lorebooks/entryKnowledge.int.test.ts` ~189; the boot marker mechanism `src/lib/server/startup/bootMarkers.ts` and its test `bootMarkers.int.test.ts`; the existing one-shot pass `src/lib/server/lorebooks/timelinePass.ts` and its startup entry (`startup/index.ts` ~490–511, task `timeline-switch`).

## Out of scope
Any other file (the socket handler, the client, docs and NOMENCLATURE are another worker's). Any migration (the columns exist; if one seems needed, stop and report). The SDK. Changing `state/storyTime.ts`, `state/reading.ts` or any reader.

## Steps

### 1. The reads-equal test — `forkDatesPass.int.test.ts` (first)
A helper `readsOf(reading)` that snapshots, through the real readers, what a reading sees (use the exported functions; find them by name):
- entries and their amendments as read: `entriesAsRead(db, lorebookId, reading, "book", null)` and `entryOverlaysFor` (`state/entriesOnReading.ts`) — map to plain ids/names, sorted;
- history entries on the reading (`entriesAsRead` with `[HISTORY_TYPE_ID]`) and the present: `storyNowOf(db, lorebookId, reading.branchId, { line: reading.line })` (for a session, pass its clock as `sessionStoryClock`, as the session readers do);
- cast members as read: `membersAsRead(db, memberIds, { reading })` (`cast/memberAsRead.ts`; covers versions and cast amendments) — reduce to version ids and amended fields;
- presences: the server reader in `state/presencesOnReading.ts`.
A branch reading at now: `readingOf(db, lorebookId, { branch: id })`; a session's: `sessionReadingOf(db, sessionId)` (`state/reading.ts`).
In this step apply the planned dates in the test itself (a plain `update lorebook_branches set fork_year/month/day` per planned date), then compare `readsOf` before vs after with `toEqual`.

Fixtures (each its own book; a fixture helper like `forkDateFor.int.test.ts`'s):
1. A dated book, a dateless fork of main; main holds an unheld dated entry amendment, a dated cast version of a member, a cast amendment, a presence arrival, a history entry and an entry with a Beginning, all at different dates; main's clock later than all of them → the planned date is the clock's day. Reads equal.
2. A fork of a dateless fork (both dateless): both planned; the child's date covers everything the parent's line reads. Reads equal for both, and for a DATED grandchild under the dateless fork.
3. A dateless fork with three sessions on it (`sessions.lorebook_branch_id` = the fork): one with a story clock earlier than the planned date, one later, one with none. Each session's readings (`sessionReadingOf`) equal before/after.
4. A dateless fork whose parent has rows dated AFTER the parent's present (parent clock Year 5, rows at Year 9) → planned Year 9, reads equal.
5. A dated book where nothing is dated (no clock, no dated row) → planned `date: null` (left); nothing written.
6. An undated book (`timelineEnabled: false`) with a dateless fork and dated rows → plan is empty.
7. A fork whose own rows are dated later than anything on its parent chain → date = the parent chain's newest; the fork's own rows still read (reads equal).
8. An unfiled scene on the parent (a `scenes` row with a story date and no `history_entry_id`) dated after the planned date: `unfiledScenesByEntry` (`scenes/unfiledScenesByEntry.ts`) on the fork's line includes it before and NOT after. Assert exactly that, named as EXPECTED (scenes are not among the rows the date rule weighs; harmless: the scene is still on its own line).
Also assert, on fixtures 1, 2, 4, 7: each planned date equals `forkDateFor(db, { lorebookId, branchId: parentId })`'s date (the rule nav-1g-a built; `state/storyTime.ts`).
Run it (command below). It must be green before step 2.

### 2. The write — `dateDatelessForks` in `forkDatesPass.ts`
```ts
/** 🚧 Gives every fork with no fork date on a lorebook that keeps a timeline the date `plannedForkDates` plans; one caller's transaction, under the book's lock. */
export async function dateDatelessForks(tx: Db, lorebookId: number): Promise<{ dated: number; left: number }>
```
- `await lockBookCalendar(tx, lorebookId)` (`state/storyTime.ts`) first, then `plannedForkDates(tx, lorebookId)`.
- For each planned fork with a date, in the plan's order: `update lorebook_branches set fork_year, fork_month, fork_day where id = … and fork_year is null` (month null ⇒ day null; the table's checks require it).
- Returns `{ dated, left }` (left = planned with `date: null`). An undated book or a book with no dateless fork: `{ dated: 0, left: 0 }` and no write.
- It takes the `tx` it is handed and uses nothing else (inside `db.transaction` only `tx`: the outer `db` deadlocks PGlite).
Switch the step-1 tests to apply through `db.transaction((tx) => dateDatelessForks(tx, id))` (keep the planner assertions). Add: a second call returns `{ dated: 0, left: <same left> }` and changes no row.

### 3. The boot pass — `dateDatelessForksAtBoot(db)` in `forkDatesPass.ts`, registered as task `fork-dates`
- ONE select first: the lorebooks that keep a timeline (`bookTimelineSql()` from `lorebooks/timeline.ts`, so notes over a lorebook answer with its switch) AND have a branch with `fork_year IS NULL` (an `exists` subquery), ordered by id, selecting id and name. Nothing found → return; no other statement.
- For each: `db.transaction(async (tx) => dateDatelessForks(tx as unknown as Db, id))`. A book that throws is logged (`console.warn`, book name and id) and the loop goes on; at the end, if any failed, throw an Error naming how many (so the marker is not written and the next boot retries; the dates already written stay — the pass is idempotent).
- One `console.log` per book with `dated > 0`: `[fork-dates] "‹name›" (#‹id›): ‹dated› line(s) given the date they start, ‹left› left (nothing on them is dated yet)`. When the total left > 0, one closing line: `[fork-dates] ‹m› line(s) on ‹k› lorebook(s) left without a date: nothing on them is dated yet`. Nothing logged for a book with `dated` 0.
- Returns `{ books, dated, left }`.
- Register in `startup/index.ts` directly AFTER the `timeline-switch` task (which runs after `plugins`): `name: "fork-dates"`, `failsHealth: true`, `doneMarker: "fork-dates"`, dynamic import as the neighbours do, with a short doc comment stating the rule (comments state the rule, never history).

Tests in `forkDatesPass.boot.int.test.ts`:
- Second boot: a dated book with dateless forks (a fork of a fork; a fork with sessions), a book where nothing is dated, an undated book with a dateless fork. Run the task through `runWithBootMarker(db, { name: "fork-dates", doneMarker: "fork-dates", run })`; snapshot all `lorebook_branches` rows (every column, `updated_at` included); clear the marker (`UPDATE system_settings SET boot_markers = boot_markers - 'fork-dates' WHERE id = 1`; make sure the `system_settings` row id 1 exists in the test DB, as `bootMarkers.int.test.ts` does — never insert any other row at a fixed id); run again: identical rows; spy `console.log`: no per-book line on the second run. The undated book's fork is still dateless.
- Statement count: on a DB with no dateless fork on a dated book (a dateless fork on an undated book may exist), `dateDatelessForksAtBoot` alone issues exactly 1 statement and writes nothing; through `runWithBootMarker` with no marker: the marker read + that 1 select + the marker write. Use the `countStatements` pattern.
- The two behaviours that begin that day for a now-dated fork (EXPECTED, by the existing rules for dated forks; test them on a fork dated by the pass):
  (a) `clockPastDeleted(clock, fork)` (`shared/lorebooks/lineReading.ts`) returns a session clock later than the new date unchanged BEFORE the pass and pulled back to the new date (no time of day) AFTER; and, if a Memory fixture is practical, `bookLinesReply(lorebookId)` (`sockets/lorebookStoryTime.ts`) reports `memoryLaterThanFork` false before and true after for a Memory remembering the fork at a date later than its new date (else test the pure function only and say so);
  (b) `forkThatCuts(source, target, branches)` (`shared/lorebooks/moveDownTheTree.ts`) for an entry on the fork moving down to its parent: null before (the fork has no date), the fork with `at` = the new date after; so an entry of the fork that began after the new date cannot move down (`canMoveTo`-style check in the same module, if exported).

## Rules (quoted from CLAUDE.md and the lane brief)
- "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently."
- "Never seed a row at a hardcoded id." No migration. "Migrations are generated (`db:generate`)" — none here.
- "0.6 is in users' hands. A change to stored data or ids ships with a forward migration or boot pass and a test that a second boot changes nothing."
- Story dates never default to 1-1-1, and no date is made up: a fork with nothing dated is left (never today's date).
- Edit tool only for existing files (no `sed -i`, `cat >>`, scripted rewrites, `prettier --write`). No git command that changes index or tree (`git add/commit/checkout/restore/stash` are banned). Never `kill -9`.
- Comments state the rule, never history (the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses "no longer", "used to", "previously", "now" as history). It is a session, never a chat.
- An int test that opens a DB needs `vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })`. Never pipe vitest into `head`.

## Tests (the only way to run them)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1g-b-w1-<n>.log 2>&1"` (paths first, never `-u`; logs only in that scratchpad). Run from `/home/jody/github/serene-pub`.
Done means green: `src/lib/server/lorebooks/forkDatesPass.int.test.ts`, `src/lib/server/lorebooks/forkDatesPass.boot.int.test.ts`, `src/lib/server/startup/bootMarkers.int.test.ts`, `src/lib/server/state/forkDateFor.int.test.ts`. Do not run `tsc` (the supervisor does).

## Stop and ask (in your report, and stop that part) when
a reader you need is not exported, a name not given here is needed in a non-test file, a migration seems needed, a file outside Files owned must change, or the reads-equal test finds a fixture whose reads DIFFER (report the fixture and the differing rows; do not change the rule to make it pass).
