# BRIEF cal-1-w3 — app: the prompt says the whole leap rule; month names reach widgets — 2026-11-20

Worker for lane **cal-1** (part cal-1b). App repo `/home/jody/github/serene-pub`. The SDK is already rebuilt: `@serene-pub/sdk` exports `storyLeapLevels(rule)` (`[every, skipEvery?, keepEvery?, ...more]`, stopping at the first falsy level) and `StoryLeapRule.more?: number[]`; the `storyCalendar` variable (`core:var/story-calendar@1`) declares on `leap`: `skipEvery`, `keepEvery`, `more`, and 🚧 `furtherLevels: { every: number; addsLeapDay: boolean }[]` (every level after the first, in order; laid out by the host); `StoryClockV1` has 🚧 `months?: string[]`. Core's Chronicle widget (built) draws Move the clock's Month as an `sp-combobox` (part `chronicle.field-input`, no `name` attribute, options `""` = *No month*, then `"1"…"N"` with the names) when `clock.months` has names, else a number input; Year/Day/Hour/Minute are `type="number"` inputs; Day is drawn only once a month is set, Minute only once an hour is set; its year sentence is *A date needs a year.* Another worker (w2) edits the leap-rule editor files at the same time; do not touch them. Find symbols by name (line numbers drift).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. **You do not run `sdk:build`.**

## Hard rules
- **Edit tool only** for existing files: no `cat >>`, heredoc appends, `sed -i`, python/node rewrites, `prettier --write`. (A worker broke this rule in this lane already; the supervisor re-reads every diff.)
- No git command that changes the index or tree. Never `kill -9`. No migration. No SDK edits. Never `vitest -u`.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). It is a session, never a chat. Views never toast.
- Under `src/lib/server/pipelines/`: core runs the SDK; do not reimplement SDK logic — take the levels from `storyLeapLevels`.
- No new exported name beyond what is listed here. Anything else you notice → **Noticed, not done**.

## Files owned
- `src/lib/server/pipelines/prompt/assemble.ts` (the `storyCalendar` layout value only)
- `src/lib/server/pipelines/entities/variableLayouts.ts` (`storyCalendarParts`, its doc comment, `asStoryCalendarParts`, the `core:var/story-calendar@1` row's comment)
- `src/lib/server/pipelines/prompt/liquidParity.fixtures.ts` (`storyCalendar/content` only)
- `src/lib/server/pipelines/entities/variableLayouts.datedRows.test.ts`, `src/lib/server/pipelines/prompt/liquidParity.test.ts`, `src/lib/server/pipelines/boot/registryHashes.test.ts` (re-pin only if it moves for the reason below)
- `src/lib/client/components/sessionPage/requests/storyClock.ts` (`storyClockV1`), `src/lib/client/components/sessionPage/remoteChronicle.dom.test.ts`
- `docs/context-templates.md` (the `storyCalendar` bullet ~192 and **Telling the model how the calendar runs** ~302)

## The work
1. **The value.** In `assemble.ts`, where `layout("storyCalendar", calendarOf(storyTime) ?? undefined)` is called, pass a copy of the calendar whose `leap` (when present) also carries `furtherLevels = storyLeapLevels(leap).slice(1).map((every, i) => ({ every, addsLeapDay: i % 2 === 1 }))` (level 2 takes the day away, level 3 adds it back, …). Present (possibly `[]`) whenever `leap` is; nothing else changes; the stored calendar is not mutated. A small module-local helper in `assemble.ts` is fine (not exported).
2. **The words** — the shipped layout (`storyCalendarParts`, Handlebars), the code default (`asStoryCalendarParts`, reading `leap.furtherLevels`), and the Liquid twin must print the same bytes:
   - one level (`furtherLevels` empty or absent): `Leap day: every 4 years, in month 2` — **bytes unchanged**;
   - two levels: `Leap day: every 4 years, in month 2; not in years divisible by 100. The last of these that fits a year decides.`
   - three levels: `Leap day: every 4 years, in month 2; not in years divisible by 100; again in years divisible by 400. The last of these that fits a year decides.`
   - further levels continue `; not in years divisible by …` (addsLeapDay false) / `; again in years divisible by …` (true), then the one closing sentence.
   Update the doc comment above `storyCalendarParts` (its example block) and the row's comment. Keep the one-line-per-part structure and the existing `{{#if}}` break rules.
3. **Tests.**
   - `variableLayouts.datedRows.test.ts`: the existing pinned output (one level) stays byte-for-byte; add a three-level and a five-level case (values carrying `furtherLevels` as Assemble builds them; also assert `codeDefault` equals the template output). Add one test that Assemble's value builder gives `furtherLevels` for the real rule if it is reachable without exporting anything; else say so.
   - `liquidParity.test.ts`: the same three- and five-level calendars as `storyCalendar/content` cases (Handlebars and Liquid agree).
   - `registryHashes.test.ts`: run it. If a pin moves only because the SDK's `storyCalendar` variable now declares `skipEvery`, `keepEvery`, `more`, `furtherLevels`, re-pin it with the file's dated-comment style: `(was "<old>") — cal-1 2026-11-20: storyCalendar's leap declares skipEvery, keepEvery, more, furtherLevels`. If a pin moves for any other reason, do not re-pin: stop and report. Also run `src/lib/server/pipelines/boot/specHashes.test.ts`; it **must not** move — if it does, stop and report.
4. **Month names reach widgets.** `storyClockV1` fills `months: calendar.months.map((m) => m.name)` when the reading's calendar is non-null (key absent otherwise). The no-timeline literal in `requests/historyEntries.ts` stays as it is (not your file).
5. `remoteChronicle.dom.test.ts`: ~285 the sentence becomes `A date needs a year.`; the fixtures' `clock` gains `months` where a calendar is implied (read the file: `ANSWER` at ~32 has a month and day). Cases: (a) with names, Month is the combobox (part `field-input` on the `sp-combobox` host element — read `src/lib/client/components/hostElements/` and existing remote tests for how a host combobox appears in the DOM) listing the names; (b) without `months`, Month is a number input; (c) Day absent while no month is set (present with a year only), Minute absent while no hour. ⚠ Never hand a DOM node to `expect`; compare booleans/strings. The `field(name)` helper selects by `name`, which the combobox has none of; select it by part and element.
6. `docs/context-templates.md`: the `storyCalendar` bullet mentions `leap.furtherLevels` (🚧) for a custom layout; **Telling the model how the calendar runs**: replace "(🚧 the real calendar's exceptions, every 100 and every 400 years, aren't printed yet)" with the new wording and the real calendar's printed line: `Leap day: every 4 years, in month 2; not in years divisible by 100; again in years divisible by 400. The last of these that fits a year decides.` Say that a one-level rule prints as before, and that only a session whose template prints `storyCalendar` and whose calendar has exceptions sees a different prompt.

## Running tests (shared lock; paths first; one at a time; never `-u`; never pipe into `head`)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cal-1-w3-<n>.log 2>&1"`
Run: the five test files you own plus `specHashes.test.ts`, `src/lib/client/components/sessionPage/requests/` tests that cover `storyClockV1` (find them), and `src/lib/shared/conformance/commentHistory.test.ts`. Do not run tsc or `npm run check`; the supervisor does.

## Report (final message, under 450 words)
Changed files and functions; each test file with pass/fail counts and log path; which hash pins moved (old → new, why) and which did not; every new prompt or user-visible string verbatim; assumptions; Noticed, not done.
