# REPORT nav-1i — leftover undated forks are re-checked at every start (NV14) — 2026-11-23

Brief: `plans/briefs/BRIEF-nav-1i.md` (rewritten after NV14; cold review folded in). One worker. Built; 4 files / 38 tests green; `tsc` 0.

## Changed
- `src/lib/server/lorebooks/forkDatesPass.ts` — rule (b): `storableDay`, `dayBefore`, `ownFirstDay`, the branch in `plannedForkDates`; `own` count; one more log sentence.
- `src/lib/server/startup/index.ts` — the `fork-dates` task has no `doneMarker`: it runs at every start. A task with no marker simply runs (`runStartupTasks`); the stored `fork-dates` key stays, unread.
- `forkDatesPass.int.test.ts`, `forkDatesPass.boot.int.test.ts` — new cases; rule (a) fixtures untouched. `forkDatesPass.provided.int.test.ts` unchanged, green.
- `docs/lorebook-time.md`; NOMENCLATURE *fork dates pass* row and §25.

## Rule (b)
Applies only where the line a fork left holds nothing dated and has no present. The fork is dated the latest storable date strictly before its earliest own dated row (E): day → day−1; first day → the month-only date; month-only → the month before; first month → the year-only date; year-only → the year before. No calendar step. Blocked only when the parent line holds an unstorable row dated after that date; the fork's own unstorable rows are skipped when finding E.

**Reads stay equal** (asserted with `readsOfBook` before/after for the basic fork with a sibling, a dated child and three sessions; all five step-back shapes; both chains): a line is never cut from itself, and every ancestor row is undated, so no date cuts anything. **Write path changes:** the fork owns its days after the date; tested with `historyEntryOfDate` (a history write on the fork's first day lands on main before dating, on the fork after).

Chains: only the grandchild holds dated rows (40) → grandchild (39), middle left. Only the middle holds rows (60, 70) → middle (59) by rule (b), grandchild (70) by rule (a) from the state before the pass.

## Cost per start
- No undated fork anywhere: 1 statement (asserted).
- A book whose fork stays left (a fork, nothing dated, timeline on): 16 statements per start, every start, pinned.

## ★ (for the owner)
1. **The switch-on sentence is false for some left forks, and was already false before this lane for blocked ones:** the Timeline card says "N could not be dated: nothing on them is dated yet." for every left fork, blocked ones included (`client/lorebooks/time/TimelineCard.svelte` 253–256; `sockets/lorebooks.ts` 1190–1192). Not changed. Proposal: "N could not be dated yet." or count blocked separately with its own sentence.
2. Rule (b)'s date rule as above.
3. Left, never guessed: no storable own row; the date before E out of the stored range; a parent-line unstorable row after it.
4. New log sentence: "n of them from the day before the first dated thing written on the line itself".
5. Doc sentences in `docs/lorebook-time.md` (the leftover-lines paragraph).
6. Rows with a month or day below 1, or a day with no month, are skipped when finding E (`placeableDate`'s normalisation was not reused: `storyTime.ts` not in scope).
7. P1: nothing tells a person a fork was dated at start-up; server log and docs only.
8. The 16 statements per start for a book with a left fork.

## Deviations
A calendar check (`dateProblem`) refuses a date off the book's calendar; it never steps. No rule (b) case in the provided-lorebook suite.

## Noticed, not done
`src/lib/generated/docs/pages/lorebook-time.html` needs regenerating; prettier `--check` warns on the three touched files (unknown whether before).

## Open
★1 and ★7 with the owner. Scope review to run.

## Scope review (2026-11-23)
No edit outside the owned files; rule (b)'s date and the `blocked` recompute match the corrections, also for zero and negative years. Five findings, queued as `plans/briefs/BRIEF-nav-1i-fix.md` (runs after pg-4b): (1) the earliest own row should use rule (a)'s normalisation (`placeableDate`), else a fork holding (5,3,0) and (5,3,10) is dated after one of its own rows; (2) a fork left because its own rows could not be used is counted as plain left, so "nothing on them is dated yet" is false for it: count it with `blocked`; stale `forksDated` comment in `types.ts`; (3) the docs sentence; (4) `own?` missing from the NOMENCLATURE row and ledger line; (5) a test title and indentation. The Timeline card's sentence stays with the owner (★1).

## nav-1i-fix (2026-11-23, one worker)

All five items of `plans/briefs/BRIEF-nav-1i-fix.md` done; 2 files / 37 tests green on the new engine, tsc 0.
1. E is built from `placeableDate` (now exported, `state/storyTime.ts:1145`); `storableDay` removed. Own row `{year:5, month:0}` dates the fork at year 4; (5,3,0)+(5,3,10) dates it (5,2).
2. A fork whose own dated rows cannot be placed counts as `blocked`; plain `left` only when nothing is dated. `forksDated` comment in `shared/sockets/types.ts` covers rule (b).
3. `docs/lorebook-time.md` ~262 sentence as briefed.
4. NOMENCLATURE row and §25 line name `{ dated, left, blocked, own? }`.
5. Test title, indentation, year −2147483648 accepted as a fork date (`DATE_PART_MIN`).

Noticed, not done: header comment of `forkDatesPass.ts` 25–31 does not mention unusable own rows count as blocked; `src/lib/generated/docs/pages/lorebook-time.html` is regenerated by the build.
