# BRIEF nav-23-w2 — the leap rule as rows (part D) — 2026-11-18

Supervisor: lane `nav-23`. App repo `/home/jody/github/serene-pub` only. Report back in your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
In the calendar editor (Book settings), the leap rule is edited as a chain of rows. Owner ruling 2026-11-18 (N2): "A chain of rows: every N years, except every N, unless every N, with add and remove". The stored shape does not change: `StoryLeapRule { every; month; skipEvery?; keepEvery? }` (SDK `../serene-pub-sdk/sdk/src/storyTime.ts` 279–290, 362–374 — read only). It is not exported from `@serene-pub/sdk`'s index: type it as `NonNullable<StoryCalendar["leap"]>` (`StoryCalendar` from `$lib/shared/lorebooks/storyDate`).

## Files owned (edit only these)
- `src/lib/client/lorebooks/time/StoryCalendarEditor.svelte` (the Leap day fieldset 383–424, the stored summary 290–291, the shown problems list 567–572, `toggleLeap` 229–231)
- NEW `src/lib/client/lorebooks/time/LeapRuleRows.svelte`
- NEW `src/lib/shared/lorebooks/leapRule.ts`
- NEW `src/lib/shared/lorebooks/leapRule.test.ts`
- NEW `src/lib/client/lorebooks/time/leapRuleRows.dom.test.svelte.ts`
- `src/lib/client/lorebooks/time/calendarClockEditors.dom.test.svelte.ts`: **add** tests only (another worker may also add to it for the clock editor; append inside `describe("the calendar editor", …)` with one exact-string `Edit`, never rewrite the file). Keep the test "Save keeps skipEvery and keepEvery after a month is renamed" (~74) green and unchanged.

## Files readable
`src/lib/shared/lorebooks/storyDate.ts`, `src/lib/client/components/inputs/Select.svelte`, `src/lib/client/components/InlineError.svelte`, the SDK presets `STORY_CALENDAR_PRESETS` (`real-calendar`: `{ every: 4, month: 2, skipEvery: 100, keepEvery: 400 }`; `twelve-months`: `{ every: 4, month: 2 }`).

## Out of scope
The SDK's `StoryLeapRule` type and math; a fourth level; the prompt's wording of the leap rule (`variableLayouts.ts` 462–493); every date field (another worker); docs/NOMENCLATURE/STYLE-GUIDE (the supervisor writes them). No exported names beyond those listed here.

## The model — `leapRule.ts` (pin exactly these exports)
```ts
export type LeapRule = NonNullable<StoryCalendar["leap"]>
/** The rows' numbers, top to bottom: [every], [every, skipEvery], [every, skipEvery, keepEvery]; [] for none. */
export function leapRowsOf(rule: LeapRule | null | undefined): (number | null)[]
/** The rule the rows say, keys in `parseStoryCalendar`'s order: every, month, skipEvery, keepEvery (absent keys left out, never undefined-valued). [] → null. An emptied row (null) is written as 0 so the SDK check refuses it. */
export function leapRuleOfRows(rows: readonly (number | null)[], month: number): LeapRule | null
/** One problem per row, or null. */
export function leapRowProblems(rows: readonly (number | null)[]): (string | null)[]
/** The rule in words. */
export function leapRuleWords(rule: LeapRule, monthName: string): string
export const MAX_LEAP_ROWS = 3
```
- `leapRowProblems`: row 0 that is not a whole number ≥ 1 → the SDK's own sentence verbatim **A leap rule needs a whole number of years, 1 or more.**; row i > 0 whose previous row is valid and which is not a whole number ≥ 1 that is a whole multiple of it → **This must be a multiple of ‹previous N›.** (e.g. *This must be a multiple of 100.*). A row under an invalid row gets no problem of its own. **Equal levels are accepted** exactly as the SDK accepts them (each level a whole multiple of the one before; 4 then 4 is fine). So a stored calendar opens with no error it did not have before.
- `leapRuleWords`: *A leap day in ‹Month› every ‹N› years.* · two rows: *A leap day in February every 4 years, except every 100 years.* · three: *A leap day in February every 4 years, except every 100 years, unless the year is also a 400th.* N = 1 reads *every year*. Ordinals: 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 22nd, 23rd, 101st, 111th, 400th.

## The rows — `LeapRuleRows.svelte`
Props: `rule = $bindable<LeapRule | null>()`, `months: readonly { name: string }[]`.
- Local `rows = $state<(number | null)[]>(leapRowsOf(rule))` seeded once on mount. **Write `rule` only after an edit** (input, Add, Remove, month change), as `leapRuleOfRows(rows, month)`. Opening the editor must not change `draft` at all.
- **No rows:** one button **Add a leap day** (icon `Plus`, `btn btn-sm preset-tonal-surface`), which seeds `rows = [4]` and `{ every: 4, month: 1 }` (today's `toggleLeap`). The month `Select` is drawn only once a row exists.
- **With rows:** the month `Select` first (app `Select`, `label="The month that takes the leap day"`, visible, `class="w-40 text-sm"`, options `months.map((m, i) => ({ value: String(i + 1), label: m.name || \`Month ${i + 1}\` }))`), then an `<ol>` of rows. Row words: row 1 *Every ‹N› years*, row 2 *except every ‹N› years*, row 3 *unless every ‹N› years*: the leading word(s) as text, one number input in place of ‹N› (`type="number"`, `min="1"`, `step="1"`, `inputmode="numeric"`, `min-h-11`, `w-24`, classes `input preset-filled-surface-200-800 rounded-lg text-sm`, read with `valueAsNumber`: finite → `Math.trunc`, else null), then *years*. Input accessible names (`aria-label`): row 1 **Leap day every how many years**, row 2 **Except every how many years**, row 3 **Unless every how many years**.
- The LAST row only has an icon button **Remove** (`btn-icon btn-icon-sm preset-tonal-surface`, `min-h-11 min-w-11`, `Icons.X`), `aria-label` naming the row in quotes from its numbers: *Remove "Every 4 years"*, *Remove "except every 100 years"*, *Remove "unless every 400 years"*. Removing row 1 removes the leap day (`rule = null`) — this replaces the checkbox, which is deleted with `toggleLeap`.
- **Add an exception** (icon `Plus`, `btn btn-sm preset-tonal-surface`) under the list seeds the previous row's N × 2 (or 2 when the previous row is empty); with three rows it is **absent** (never disabled).
- Each row's problem (from `leapRowProblems`) under that row via `InlineError` with an `id`, tied by the input's `aria-describedby` and `aria-invalid="true"` on that input only.
- Under the rows, `aria-live="polite"`, one muted sentence from `leapRuleWords(rule, monthName)` while no row has a problem.
- Focus: after Remove, the new last row's input; after Add an exception, the new input; after Add a leap day, the first input; after removing row 1, the **Add a leap day** button. (Use `tick()` then focus by id; ids from `$props.id()`.)
- One wrapping flex line per row (`flex flex-wrap items-center gap-2`) inside an `@container` wrapper; no `min-width` wider than a phone.

## `StoryCalendarEditor.svelte`
- The **Leap day** `<fieldset>` keeps its legend and holds `<LeapRuleRows bind:rule={draft.leap} months={draft.months} />` (check the binding writes into the `$state` draft; if `bind:` on a nested optional key is awkward, pass `rule={draft.leap}` and an `onchange` callback — your choice, name it in the report). Delete `toggleLeap` and the checkbox block.
- `removeMonth` keeps its rule (a leap month past the last month drops the rule).
- The stored summary (290–291) uses `leapRuleWords(stored.leap, stored.months[stored.leap.month - 1]?.name ?? \`Month ${stored.leap.month}\`)` as its own sentence: `{n} months, {days} days a year{weekdays…}{eras…}. {leap sentence} Dates are checked against it …` (drop the old *, one more every N years* clause; keep the rest exactly).
- The shown problems list (567–572): leave out the SDK sentences about the leap rule (those starting `A leap rule`) — the rows show their own; the Save gate (`problems.length`, line ~163) stays on the full list, unchanged.
- **Not dirty on open:** `dirty` compares `JSON.stringify(draft)` with `JSON.stringify(stored)` (57–58). Opening and closing a stored `real-calendar` and a stored `twelve-months` must leave `hasUnsavedChanges` false (the rows write nothing until edited; when they do write, keys are in the order every, month, skipEvery, keepEvery).
- Fixes both present defects: removing and re-adding no longer drops the exceptions silently (the rows replace the checkbox; removing is per row, last first), and a value that does not divide a later row shows its error on that row.

## Tests (Done means these green)
- `leapRule.test.ts`: rows ↔ rule both ways for 0–3 rows with key order checked via `JSON.stringify`; emptied row → 0; problems (row 0 invalid; not a multiple; equal accepted; a row under an invalid row gets none); words for 1/2/3 rows, N = 1, ordinals listed above.
- `leapRuleRows.dom.test.svelte.ts`: no rows → only **Add a leap day**, no month Select; Add a leap day → rule `{every:4, month:1}` and focus on the input; Add an exception seeds ×2 and is absent at three rows; only the last row has Remove, its label in quotes; Remove focuses the new last input; removing row 1 → rule null; a non-multiple shows **This must be a multiple of 100.** on that row with `aria-invalid` there only; the live sentence.
- `calendarClockEditors.dom.test.svelte.ts` (added cases): open + Cancel on stored `real-calendar` and on stored `twelve-months` → `hasUnsavedChanges` stays false (mount with a `$state` props object and read the bound prop, or read it through a callback — see how the existing tests mount); the existing "Save keeps skipEvery and keepEvery…" stays green.
- DOM test rule: **no DOM node is ever handed to `expect`** — assert booleans, strings and plain data (a failing assert on a happy-dom element has OOM-killed VS Code).

Run every vitest through the shared lock, exactly (from the app root, at least one path, never piped into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-23-w2-<n>.log 2>&1"`
then read the log. At the end run `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` once and report errors in your files only.

## Rules quoted for this work
- STYLE-GUIDE §6.4 Field help: "What went wrong is **`InlineError`** (`components/InlineError.svelte`): `role="alert"`, `text-error-600-400`, 13px, a 14px alert icon." InlineError: "Give it the `id` the control's `aria-describedby` names when it belongs to one control, and mount it only while there is an error."
- STYLE-GUIDE §9: "Every interactive element is a real `button`, `a` or input with an accessible name; icon-only buttons carry `aria-label`"; "Targets are 44px on touch."
- STYLE-GUIDE §10: "Sentence case everywhere"; "A button says what happens".
- Standing ruling: absent, never disabled. CLAUDE.md: `$state(new Set())`/`new Map()` is not reactive on mutation; arrays in `$state` are. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. Views never toast.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" in comments). No other product's name. It is a session, never a chat.

## Hazards (verbatim)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore` in either repo.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You have no reason to run `sdk:build`: another lane owns the SDK. Never run it.)
- **Edit with exact-string `Edit` calls or `Write` for your new files only. No scripted rewrites (sed -i, python, awk) of any file** — one today deleted unrelated lines. Another worker edits `StoryClockEditor.svelte`, `MomentBar.svelte`, `moment.ts` and may append to `calendarClockEditors.dom.test.svelte.ts` at the same time: never touch the first three; for the test file re-read right before your one Edit. Other lanes are editing other files (`sessions/seats.ts`, `runtime/host.ts`, the composer, the SDK): never touch them.
- Stop and report (do not decide) when: a name not given here is needed, a file outside Files owned must change, or a rule here conflicts with an existing test you would have to delete.

## Report (final message)
Changed files; tests run with pass/fail counts; `git diff --stat` of exactly your files; every UI string you added or changed; anything you could not do; Noticed, not done.
