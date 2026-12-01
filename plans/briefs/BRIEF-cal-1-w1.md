# BRIEF cal-1-w1 — SDK: leap levels beyond three, month names on the story clock, the Chronicle's date form — 2026-11-20

Worker for lane **cal-1** (part cal-1a). Supervisor re-reads your diff. SDK repo: `/home/jody/github/serene-pub-sdk`; app repo `/home/jody/github/serene-pub`. Find every symbol by name (line numbers drift).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. **You do not run `sdk:build` at all in this task; the supervisor does.**

## Hard rules for this task
- **Edit tool only** for existing files. No `cat >>`, `sed -i`, python/node rewrites, `prettier --write`. Write tool only for a brand-new file (none expected). Scratch scripts go in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/` with names starting `cal-1-`.
- No git command that changes the index or tree in any repo (no checkout/restore/stash/add/commit). Never `kill -9`. No migration. No npm at the SDK root.
- Comments state the rule, never history: none of "no longer", "used to", "previously", "now" (as history), "was". No other product's name. It is a session, never a chat.
- Every new exported symbol carries exactly one TSDoc stability tag: `@experimental` (rule of `sdk-tests/surface.test.ts`). Never `@public`.
- Do not rename or remove any published name. Every change is additive; stored calendars read and count days exactly as before.
- Do nothing outside this brief; anything else you notice goes under **Noticed, not done** in your report.

## Files owned (edit only these)
- `sdk/src/storyTime.ts`, `sdk/src/variables.ts` (the `storyCalendar` variable's `leap` fields only), `sdk/src/widgets.ts` (`StoryClockV1` only)
- `core-catalog/src/genres/dungeon-crawler/storyScripts.ts` (`leapIn`, `calendarDay` only)
- `core-catalog/components/shared/chronicle/ChronicleWidget.svelte` (the Move the clock form only), `core-catalog/src/shared/ui/chronicle/index.ts` (`chronicleClockFromDraft`'s year sentence only)
- `sdk-tests/storyCalendarLeap.test.ts`, `sdk-tests/storyCalendar.test.ts`, `sdk-tests/dungeonCrawlerStory.test.ts`, `sdk-tests/coreChronicle.test.ts`
- `INTEGRATING.md` (the leap paragraph under the story calendar, ~1851–1857, and one clause where `StoryClockV1` / the Chronicle's clock is described), `guides/time.md` (one short paragraph on leap levels), `guides/widgets.md` (one line for `StoryClockV1.months`)

## Step 0 — fixed reference FIRST, before any edit to the math
Before touching `storyTime.ts`, write a scratch script (e.g. `.../scratchpad/cal-1-ref.ts`) that imports from `/home/jody/github/serene-pub-sdk/sdk/src/index.ts` and, for each of four rules on the twelve months of `twelve-months` (`STORY_CALENDAR_PRESETS`), leap month 2:
`{ every: 3, skipEvery: 9, keepEvery: 27 }`, `{ every: 4, skipEvery: 4, keepEvery: 4 }`, `{ every: 2, skipEvery: 6 }`, `{ every: 4 }`
computes, over years −200…400, `storyDayIndex({ year, month: 1, day: 1 })` and `storyDaysInMonth(year, 2)`; reduces each rule's list to a checksum (e.g. `h = ((h * 31 + n) % 2147483647 + 2147483647) % 2147483647`, start 7, over the index then the month length per year) plus its sum, plus spot values for years −200, −1, 0, 1, 27, 400. Run it with tsx from `sdk-tests` (e.g. `cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsx <script>`). Paste the numbers as literals into a new `describe` in `storyCalendarLeap.test.ts` ("a rule of one to three levels counts exactly as before"), with the test recomputing the same checksum/sum/spots with the new code. Put the raw output in your report.

## Step 1 — `sdk/src/storyTime.ts`
- `StoryLeapRule` gains `more?: number[]` with a 🚧 doc comment: *the levels after `keepEvery`, each a whole multiple of the one before (needs `keepEvery`)*. Update the interface's lead comment to say the rule is a chain of levels, at most `STORY_LEAP_MAX_LEVELS`.
- Two additive exports, each `@experimental` and 🚧:
  - `export const STORY_LEAP_MAX_LEVELS = 8`
  - `export function storyLeapLevels(rule: StoryLeapRule): number[]` → `[every, skipEvery?, keepEvery?, ...more]`, stopping at the first absent level. "Absent" keeps today's truthiness: a level is present when it is truthy (the present code tests `leap.skipEvery ? … : 0` and `!leap.skipEvery`), and `more` is read only when `Array.isArray(rule.more)`; stop at the first falsy item of `more` too. `every` is always the first element.
- Every reader goes through `storyLeapLevels`:
  - `isLeapYear`: count the **leading** levels that divide the year (stop at the first that does not — this is today's early-return order); leap when the count is odd. (Zero → not leap.)
  - `leapDaysThrough`: `Σ (-1)^i * floorDiv(year, L[i])`.
  - `storyTimeOfDayIndex`'s average year: `yearDays + Σ (-1)^i / L[i]` (only when there is a leap rule).
  For one to three levels these are the present expressions term for term.
- `storyCalendarProblems`: the three present leap sentences stay **byte-for-byte**. Add, in this order after the `keepEvery` checks, only when `c.leap.more !== undefined`:
  - not an array → push `'Each further level of a leap rule must be a whole number, a multiple of the level before.'` (the same sentence as a bad item; no fourth new sentence), and skip the checks below.
  - `keepEvery === undefined` → `'A leap rule can add more levels only after its kept years.'`
  - else each item must be `isInt` and ≥ 1 and a multiple of the level before (`keepEvery` for item 0, the previous item after) → push `'Each further level of a leap rule must be a whole number, a multiple of the level before.'` **once** (not per item).
  - `3 + more.length > STORY_LEAP_MAX_LEVELS` → `'A leap rule has at most 8 levels.'` (build the number from the constant: `` `A leap rule has at most ${STORY_LEAP_MAX_LEVELS} levels.` ``).
  Equal levels stay accepted (`more: [400]` after `keepEvery: 400` is fine).
- `parseStoryCalendar` copies `more` (a fresh array) after `keepEvery`, and omits it when it is an empty list.
- Presets unchanged.

## Step 2 — `sdk/src/variables.ts`
The `storyCalendar` variable's `leap` object gains declared fields (all `optional: true`, `D(...)` descriptions in the file's style):
`skipEvery` (number: *Years divisible by this are not leap years, unless a later level says otherwise.*), `keepEvery` (number: *Years divisible by this are leap years again.*), `more` (list of number: *The further levels, in order, each a multiple of the one before.*), `furtherLevels` (list of object `{ every: number, addsLeapDay: boolean }`: *Every level after the first, in order: its years, and whether it adds the leap day back (true) or takes it away (false). Laid out by the host.*). The prompt value's field name is `furtherLevels` with items `{ every, addsLeapDay }` — ★ provisional, mark 🚧 in the description comment if the file marks provisional fields that way.

## Step 3 — `sdk/src/widgets.ts`
`StoryClockV1` gains `months?: string[]` — doc: *🚧 The book's calendar month names, in order; absent when the book has no calendar.*

## Step 4 — the Dungeon Crawler copy (`storyScripts.ts`, inside the `DUNGEON_CRAWLER_STORY_PREAMBLE` template string: ES5, `var`, no arrow functions, no imports; backticks in comments are escaped `\``)
Add a helper in the preamble (name it `leapLevels(leap)`, internal to the script) that builds the list **level by level** and stops at the first absent (falsy) level: `every`, then `skipEvery`, then `keepEvery`, then the items of `leap.more` when `Array.isArray(leap.more)`. Never divide by an absent level. Rewrite `leapIn` (count leading dividing levels; odd → leap; no levels → false) and the leap term of `calendarDay` (`Σ (-1)^i * fd(yb, L[i])`) over it. Keep the comments saying which SDK function each mirrors.

## Step 5 — the Chronicle's Move the clock
`ChronicleWidget.svelte` (find `FIELDS`, `submitMove`, the `{#each FIELDS as f}` block):
- Year, Day, Hour, Minute become `type="number"` (keep `data-widget-part="chronicle.field-input"`, `name={f.key}`, the Enter handler).
- Month: when `answer?.clock.months?.length`, a `<select>` with the **same** `data-widget-part="chronicle.field-input"` and `name="month"` (no new part name), first option value `""` labelled `t("No month")`, then one option per name with value `String(i + 1)`; its `onchange` writes `draft.month`. Otherwise a number input like the others.
- Day is drawn only when `draft.month.trim() !== ""`; Minute only when `draft.hour.trim() !== ""`. A part not drawn **stays in the draft**; `submitMove` blanks it before calling `chronicleClockFromDraft` (day blanked when month is empty; minute blanked when hour is empty), so no error ever names a hidden part.
- The widget keeps its own view and imports nothing from the app. Do not add a `<style>` block.
`core-catalog/src/shared/ui/chronicle/index.ts`: in `chronicleClockFromDraft`, `'Give the clock a year.'` becomes `'A date needs a year.'`; every other sentence stays.

## Step 6 — tests (extend; keep every existing assertion)
- `storyCalendarLeap.test.ts`: Step 0's describe; four-, five- and eight-level rules (e.g. `{ every: 4, skipEvery: 100, keepEvery: 400, more: [2000] }`, `{ every: 2, skipEvery: 6, keepEvery: 18, more: [54, 162] }`, `{ every: 2, skipEvery: 4, keepEvery: 8, more: [16, 32, 64, 128, 256] }`) compared, over years −200…400, against a **brute-force count written independently in the test** (year by year: the last level that divides the year decides — even index → leap; day index of 1 January built by summing year lengths from year 1, negative before it), for `storyDayIndex`, `storyDaysInMonth(year, 2)`, plus `storyTimeOfDayIndex` round trips on a few dates per year sample (negative years included); nine levels refused (`more` of six items) with the exact sentence; `more` without `keepEvery` refused; a non-multiple refused; `more: []` parsed away; `more` copied by `parseStoryCalendar`; `storyLeapLevels` outputs for one/two/three/five levels and for `keepEvery` without `skipEvery` (stops after `every`).
- `storyCalendar.test.ts`: only if an assertion there must change (say so); else leave it.
- `dungeonCrawlerStory.test.ts` (the `calendarDay` parity test): add the five-level calendar `{ every: 2, month: 2, skipEvery: 6, keepEvery: 18, more: [54, 162] }` on `ownCalendar`'s months over years −200…400, the one-level `twelve-months` preset, and a two-level calendar (e.g. `{ every: 3, month: 2, skipEvery: 9 }`), beside the existing three-level ones; and a `leapIn`-backed `addMinutes` case if cheap (optional).
- `coreChronicle.test.ts`: ~179 the sentence becomes `'A date needs a year.'`. Add one mounted case (with the existing `mountEmpty('chronicle', …)` helper and `{ timeout: 120_000 }`, like the tests near the end of the file): an `answer()` whose `clock.months` lists names and whose present has a year only → open Move the clock, the Month field is a `select`, no Day field; choose month 3 → a Day field appears. Compare **booleans and strings only** (`assert.equal(x === null, true)`), never pass a DOM element to `assert` (a failing assert on a happy-dom element has OOM-killed VS Code). If driving the mounted form proves impractical in this harness, say so in the report and stop that case; do not invent a helper.

## Running tests (only under the shared lock; one at a time; never pipe into `head`)
Per file, from sdk-tests:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsx --test storyCalendarLeap.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cal-1-w1-leap.log 2>&1"`
(same for the other three files, one log each). Also run the type check once: same lock wrapper around `cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsc --noEmit > .../cal-1-w1-tsc.log 2>&1`. Do **not** run the whole `sdk:test`; the supervisor does.

## Docs
- `INTEGRATING.md` leap paragraph: add that the rule may continue with `more` (levels after `keepEvery`, each a multiple of the one before), at most `STORY_LEAP_MAX_LEVELS` (8) levels, `storyLeapLevels(rule)` lists them, and the `storyCalendar` variable's leap carries `furtherLevels` (`{ every, addsLeapDay }[]`, levels 2+). Mark the new names 🚧. One clause where the story clock / Chronicle is described: `StoryClockV1.months` (🚧).
- `guides/time.md`: one short paragraph — the leap rule as levels, an example of five levels, the limit.
- `guides/widgets.md`: one line for `StoryClockV1.months`.

## Report (your final message, under 500 words)
Changed files with the functions touched; Step 0's raw output; each test file with pass/fail counts and log path; the tsc result; every new sentence/name verbatim; assumptions; Noticed, not done.
