# BRIEF cal-1-w2 — app: the leap rule's rows beyond three — 2026-11-20

Worker for lane **cal-1** (part cal-1b). App repo `/home/jody/github/serene-pub`. The SDK is already rebuilt: `@serene-pub/sdk` exports `STORY_LEAP_MAX_LEVELS` (8) and `storyLeapLevels(rule)` (`[every, skipEvery?, keepEvery?, ...more]`, stops at the first falsy level), and `StoryLeapRule` has `more?: number[]` (levels after `keepEvery`, each a whole multiple of the one before). `storyCalendarProblems` refuses: *A leap rule can add more levels only after its kept years.* / *Each further level of a leap rule must be a whole number, a multiple of the level before.* / *A leap rule has at most 8 levels.*; `parseStoryCalendar` copies `more` and drops an empty list. Another worker (w3) edits the prompt and Chronicle files at the same time; do not touch them. Find symbols by name.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. **You do not run `sdk:build`.**

## Hard rules
- **Edit tool only** for existing files: no `cat >>`, heredoc appends, `sed -i`, python/node rewrites, `prettier --write`. (A worker broke this rule in this lane already; the supervisor re-reads every diff.)
- No git command that changes the index or tree. Never `kill -9`. No migration. No SDK edits.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). It is a session, never a chat. Absent, never disabled. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `$state(new Set())` is not reactive — `SvelteSet`.
- No new exported name beyond what is listed here. Anything else you notice → **Noticed, not done**.

## Files owned
- `src/lib/shared/lorebooks/leapRule.ts`, `src/lib/shared/lorebooks/leapRule.test.ts`
- `src/lib/client/lorebooks/time/LeapRuleRows.svelte`, `src/lib/client/lorebooks/time/leapRuleRows.dom.test.svelte.ts`, `src/lib/client/lorebooks/time/calendarClockEditors.dom.test.svelte.ts` (only if an assertion there must change or a five-row case belongs there)
- `src/lib/server/sockets/entries.storyCalendar.int.test.ts`, `src/lib/server/sockets/lorebooks.roundTrip.int.test.ts`
- `docs/lorebook-time.md` (the **Leap day** bullet ~184, and one sentence on versions)

## The work
1. `leapRule.ts`
   - `MAX_LEAP_ROWS = STORY_LEAP_MAX_LEVELS` (import from `@serene-pub/sdk`; update its doc comment).
   - `leapRowsOf(rule)`: the rule's levels in `storyLeapLevels`' order — `every`, `skipEvery`, `keepEvery`, then `more` — but a level is a row whenever its key is present (`!== undefined`, as today), so a row emptied to 0 mid-edit is still a row (the supervisor's decision: `storyLeapLevels` drops a 0, which would hide a row the SDK check then refuses). `more` read only when `Array.isArray`, and only after `keepEvery`.
   - `leapRuleOfRows(rows, month)`: rows 4+ go into `more` (`?? 0` for an emptied row, as rows 1–3 do). Key order exactly `every, month, skipEvery, keepEvery, more` (the existing "not dirty"/JSON-order tests must still hold).
   - `leapRowProblems`: already general; keep it.
   - `leapRuleWords`: levels from row 2 on alternate: level 2, 4, 6, 8 → `, except every ‹years(n)›`; level 3, 5, 7 → `, unless the year is also a ‹ordinal(n)›`. Five levels read: *A leap day in February every 4 years, except every 100 years, unless the year is also a 400th, except every 2000 years, unless the year is also a 4000th.* One to three levels: bytes unchanged.
2. `LeapRuleRows.svelte`
   - Row words alternate (1-based rows): row 1 *Every*; even rows *except every*; odd rows from the third *unless every*. Compute from the index (no fixed three-item arrays).
   - Input names (`aria-label`): rows 1–3 unchanged (*Leap day every how many years*, *Except every how many years*, *Unless every how many years*); from row 4 they carry the row number: *Row 4: except every how many years*, *Row 5: unless every how many years*, … *Row 8: except every how many years*.
   - **Add an exception** shows while `rows.length < MAX_LEAP_ROWS` (absent at 8, never disabled). Remove stays on the last row only. The `Remove "…"` label uses the row's words.
3. Tests
   - `leapRule.test.ts`: `MAX_LEAP_ROWS` is 8; four-, five- and eight-level rows ↔ rule (key order via `JSON.stringify`, `more` present only from row 4); `leapRowsOf` of a five-level rule; an emptied row 5 written as 0; `leapRuleWords` for five levels (the sentence above verbatim) and that one/two/three levels are unchanged.
   - `leapRuleRows.dom.test.svelte.ts`: adding rows up to 8 (Add an exception absent at 8), row 4's input name, row 4 and 5's words, the five-level read-back sentence. ⚠ Never hand a DOM node to `expect` (compare booleans/strings, as the file does).
   - `entries.storyCalendar.int.test.ts`: a `more` case beside the skipEvery/keepEvery one — the real calendar plus `more: [2000]` stored and read back (`toMatchObject({ skipEvery: 100, keepEvery: 400, more: [2000] })`), and a nine-level rule refused (expect the handler's refusal to carry *A leap rule has at most 8 levels.*; read how the file asserts refusals). 60 s timeout per test that opens a DB.
   - `lorebooks.roundTrip.int.test.ts`: find the calendar fixture (~107 `storyCalendar: C`, ~1252); add `more` to a leap rule that round-trips (export → import), or one new case if adding to the shared fixture would move unrelated assertions. Report which.
4. `docs/lorebook-time.md` **Leap day** bullet: "a rule has at most three rows" → eight rows; the rows continue *except every …* / *unless every …* alternately; one example of a five-row rule in words. Add one sentence (the lead's decision): a lorebook file whose calendar has more than three leap rows needs this version of Serene Pub or later; an earlier 0.6 install reading it keeps only the first three rows.

## Running tests (shared lock; paths first; one at a time; never `-u`; never pipe into `head`)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cal-1-w2-<n>.log 2>&1"`
Run: the five test files above plus `src/lib/shared/conformance/commentHistory.test.ts`. Do not run tsc or `npm run check`; the supervisor does.

## Report (final message, under 400 words)
Changed files and functions; each test file with pass/fail counts and log path; every new user-visible string verbatim; assumptions; Noticed, not done.
