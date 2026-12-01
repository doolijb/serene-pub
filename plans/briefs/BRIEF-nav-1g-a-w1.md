# BRIEF nav-1g-a-w1 — the fork-date rule on the server (core) — 2026-11-20

Worker for lane nav-1g-a (supervisor reviews every diff). App repo `/home/jody/github/serene-pub` only. Line numbers are approximate: find every symbol by name. Other lanes edit nearby files today: re-read a file right before each Edit.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane never runs `sdk:build` nor any build.)

## Goal
Owner ruling (2026-11-20): "Forks on a dated lorebook should always have a start date, and enforce safety". A **dated lorebook** is exactly `timelineOfBook(db, lorebookId)` (`src/lib/server/lorebooks/timeline.ts`). Undated lorebooks behave byte-for-byte as today. Forks that already exist with no date are untouched and keep working (no migration, no boot pass, no row changed).

## Files owned (edit only these; Edit tool only, never `sed -i`, `cat >>`, scripts, `prettier --write`)
- `src/lib/server/state/storyTime.ts`
- `src/lib/server/lorebooks/sessionLine.ts`
- `src/lib/server/sockets/amendments.ts` (only `amendmentsForkHandler` and its imports)
- `src/lib/server/sockets/lorebookStoryTime.ts` (only `storyTimeReply` and imports)
- `src/lib/shared/sockets/types.ts` — ONLY the `BookStoryTime` interface (~8706): add one field. Another task is editing the `PlayedDates` comments in this file right now: re-read just before your Edit and touch nothing else.
- Tests: `src/lib/server/lorebooks/sessionLine.int.test.ts`, `src/lib/server/lorebooks/sessionLine.forkTiming.int.test.ts`, `src/lib/server/sockets/amendments.int.test.ts`, and one NEW file `src/lib/server/state/forkDateFor.int.test.ts`.

## Files readable
`state/reading.ts` (`sessionReadingOf`, `readingOfSessionRow`, `linePresentOf`, `datedOnReading`), `shared/lorebooks/storyDate.ts` (`dayOnly`, `compareDates`), `shared/lorebooks/lineReading.ts`, `state/write.ts` (`StateRefusal`), `pipelines/runtime/host.types.ts` (`forPeople`), `utils/lorebookEntries.ts` (`takesBeginning`), existing tests for setup patterns.

## Build
1. **`forkDateFor`** in `storyTime.ts`, near `storyStartOf`:
   ```ts
   /** 🚧 Where a new fork starts (`forkDateFor`). */
   export type ForkDate =
   	| { cause: "undated" }
   	| { cause: "moment" | "present" | "latest"; date: StoryDate }
   	| { cause: "asks" }
   export async function forkDateFor(db: Db, args: { lorebookId: number; branchId: number | null; line?: Line | null; moment?: StoryDate | null }): Promise<ForkDate>
   ```
   The one rule (supervisor's correction, wins over any older text): (a) timeline off (`timelineOfBook`) → `undated`. (b) `moment` with a year → `moment`, `dayOnly(moment)`. (c) else the LATER of the line's present (`storyNowOf(db, lorebookId, branchId, { line })`, as a day) and the latest dated row the line reads → `present` or `latest` (equal → `present`). (d) neither → `asks`. **There is no "today" rung** (`storyToday` is never used here).
   "Latest dated row the line reads": extract the row scan of `storyStartOf` rung 3 into one private helper both use (`storyStartOf`'s behaviour and result stay exactly as today: its tests must pass unchanged). `forkDateFor` considers what rung 3 considers PLUS history entries (`typeId === HISTORY_TYPE_ID`, date by `historyEntryDate(fields)`), because a line with a stored clock can have history dated after its clock. Rows are judged with `datedOnReading(row, date, { branchId, moment: null, forkedAt: null, line })`.
2. **`sessionForkDateFor(db, sessionId, reading?)`** in `storyTime.ts`: the date a branch session's first write forks its line at. `reading` = `sessionReadingOf` (given or read). No reading → `undated`; `reading.timelineOff` → `undated`; else `forkDateFor(db, { lorebookId: reading.lorebookId, branchId: reading.branchId, line: reading.line, moment: reading.moment })`. (`reading.moment` is the session's own clock, else the line's stored clock, else null — what the session reads now; null means it reads the line at now, so the later-of rule applies.)
3. **Sentences**, exported from `sessionLine.ts` (★ copy, comment them `★ copy`):
   - `NEW_LINE_NEEDS_DATE_SENTENCE` (put this one in `storyTime.ts`): `This lorebook keeps a timeline, so a new line needs the date it starts. Choose a date and fork again.`
   - `sessionLineSentence(a: { session: string | null; owner: string; to: "owner" | "owner-advanced-off" | "others" }): string` — `‹s›` is `“name”` (trimmed, curly quotes) or `This session` when the name is empty:
     - owner: `‹s› can't start its own line: this lorebook keeps a timeline and the story has no date yet. Set the Story clock in the session's settings, then try again.`
     - owner-advanced-off: `‹s› can't start its own line: this lorebook keeps a timeline and the story has no date yet. Turn on Show advanced controls, set the Story clock in the session's settings, then try again.`
     - others: `‹s› can't start its own line: the story has no date yet. Ask ‹owner› to set its Story clock.`
     (The Story clock is set in Edit session only with advanced controls on; `users.show_advanced_controls`. Only the owner moves the clock; never tell anyone else to.)
4. **`sessionLineRefusal(db, sessionId, saidTo?: number | null): Promise<string | null>`** in `sessionLine.ts`: null unless the session has `line_on_first_write` set and an attached lorebook (`sessions.lorebook_id`) and `sessionForkDateFor` answers `asks`; then the sentence for `saidTo`: the session's owner (`sessions.user_id`) gets `owner` or `owner-advanced-off` by the owner's `showAdvancedControls`; anyone else, and `saidTo` absent/null, gets `others` naming the owner as `displayName || username`. A read only, no lock: the pre-check other code calls before any work.
5. **`ensureSessionLine(tx, sessionId, saidTo?: number | null)`**: after the lock and the re-read, the date is `sessionForkDateFor(tx, sessionId, reading)` (reuse the reading it already reads for `forkedFromBranchId`): `undated` → stores no date (as today); `moment`/`present`/`latest` → stores that date; `asks` → nothing is inserted or updated, and it throws `forPeople(new StateRefusal(sentence), sentence)` with the sentence `sessionLineRefusal` would give for `saidTo` (share one private helper; no second wording). `StateRefusal` comes from `$lib/server/state/write` and `forPeople` from `$lib/server/pipelines/runtime/host.types`, both by `await import()` (this file must never import `$lib/server/db`). Update the file's header comment and the function's doc comment to the rule (comments state the rule, never history: no "now", "no longer", "used to", "previously").
6. **`amendmentsForkHandler`**: inside its existing transaction, after `lockBookCalendar`, call `forkDateFor(tx, { lorebookId, branchId: from, moment: the given date or null })`: `undated` → exactly today's code path (a given date still checked with `assertDateLands` and stored); `moment` → `assertDateLands(..., "The fork date")` then store it; any other answer (a dated lorebook and no date given) → `throw new Error(NEW_LINE_NEEDS_DATE_SENTENCE)` (the handler is `refusable`, so the sentence is the `:error`), nothing inserted.
7. **The chip's date** — one optional field on `Sockets.Lorebooks.BookStoryTime` (types.ts), after `start`:
   ```ts
   /**
    * 🚧 ★ name. Where a fork made at now from each line starts (`forkDateFor`): the later of the
    * line's present and the latest dated row it reads. `null` when the lorebook keeps no timeline
    * or nothing on the line is dated: the person chooses the date.
    */
   forkAtNow?: { main: StoryClock | null; branches: { branchId: number; date: StoryClock | null }[] }
   ```
   `storyTimeReply` fills it for main and every branch. Do not scan the book's rows once per line: give `storyTime.ts` one exported helper (e.g. `forkAtNowOf(db, lorebookId, presents)`) that loads the dated rows once, reuses the presents the reply already computed, and judges each line through the same private helpers `forkDateFor` uses, so both always agree. Hour and minute are null on the wire.

## Tests (paths first, never `-u`; under the shared lock)
- NEW `state/forkDateFor.int.test.ts`: undated book → `undated`; a moment → that day; present only; latest row only (an entry amendment, a cast version, a history entry dated after a stored line clock); both, the later wins; nothing → `asks` (never today's date); a branch reads through its parent up to its cut; `sessionForkDateFor` with a session clock, with the line's clock, with neither; `forkAtNowOf` equals `forkDateFor` per line.
- `sessionLine.int.test.ts` / `sessionLine.forkTiming.int.test.ts`: each rung (moment, present, latest), the refusal on a dated book with nothing dated (nothing forked, the flag still set, the session's line unchanged, `StateRefusal` with the people sentence; owner vs others vs advanced off), undated book unchanged (no date stored). Existing cases that now hit the refusal only because their book is dated and empty: give the setup a date (e.g. main's story clock on the book, or a session clock) unless the case is about the date; never weaken an assertion. Say each one you changed and why.
- `amendments.int.test.ts`: dateless fork refused on a dated book with the sentence and nothing inserted; accepted with a date; a date the calendar can't place refused as today; undated book: dateless fork accepted exactly as today. Existing dateless fork calls on dated books: add a date unless the case is about dateless forks (then make that book undated).
Command (one run at a time, from the app root):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1g-a-w1-<n>.log 2>&1"`
Also run unchanged: `src/lib/server/state` storyTime/storyStart tests (find them: `ls src/lib/server/state | grep -i story`). Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in files you did not touch are not yours: name them).

## Rules
Inside `db.transaction(async (tx) => …)` use only `tx`. No migration, no new setting, no SDK change, no new socket event. Comments state the rule, never history. It is a session, never a chat. No raw id or raw error reaches a person. Do not touch any other caller of `ensureSessionLine` (another worker does those after you). Never `git add/commit/checkout/restore/stash`; never `kill -9`; never a build.

## Out of scope
Callers of `ensureSessionLine` other than its own file; `host.ts`, `host.loreWrites.ts`, `scenes.ts`, `entries.ts`, `ownBook.ts`; the client; docs; existing dateless forks.

## Stop and ask (in your report, and stop that part) when
A name not given here is needed (other than private helpers), a file outside Files owned must change, a migration is needed, or a test can only pass by weakening it.

## Done means
tsc clean for your files; green: the four test files above plus the storyTime/storyStart state tests. Report in your final message (no report file): changed files with the symbols (file:line), each test changed and why, test commands with log paths and pass/fail totals, assumptions, noticed-not-done.
