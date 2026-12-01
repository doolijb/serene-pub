# BRIEF nav-23-w1 — the shared story date field (part A) — 2026-11-18

Supervisor: lane `nav-23`. App repo `/home/jody/github/serene-pub` only. Report back in your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
One shared date field, `StoryDateField`, with a pure model, used by the clock editor and the moment bar's **Go to date…** form. Owner ruling 2026-11-18 (N3): "Replace all six with one shared date field" — one behaviour everywhere: the calendar's month names, the same error words, the same keyboard handling. Standing: story dates never default to 1-1-1 (the field never invents a date); absent, never disabled; `compareDates` is the one ordering key; browser code runs on phones and plain-http LAN.

## Files owned (edit only these)
- NEW `src/lib/shared/lorebooks/storyDateField.ts` (pure model, no Svelte)
- NEW `src/lib/shared/lorebooks/storyDateField.test.ts`
- NEW `src/lib/client/components/inputs/StoryDateField.svelte`
- NEW `src/lib/client/components/inputs/storyDateField.dom.test.svelte.ts`
- `src/lib/client/lorebooks/time/StoryClockEditor.svelte`
- `src/lib/client/lorebooks/time/MomentBar.svelte`
- `src/lib/client/lorebooks/time/moment.ts`
- `src/lib/client/lorebooks/time/moment.test.ts` and `src/lib/client/lorebooks/time/calendarClockEditors.dom.test.svelte.ts` — **only** to change an expectation the rules below change (one is known: see goToDate), or to add the clock-editor cases. Never delete a test.

## Files readable
`src/lib/shared/lorebooks/storyDate.ts` (`dateProblem` = SDK `storyTimeProblem`, `formatDate`, `StoryClock`, `StoryCalendar`), `../serene-pub-sdk/sdk/src/storyTime.ts` 488–515 (`storyTimeProblem`, read only), `src/lib/client/components/inputs/Select.svelte`, `src/lib/client/components/InlineError.svelte`, `src/lib/client/lorebooks/time/momentBar.ssr.test.ts`, other dom tests for patterns (`versionDateDialog.dom.test.svelte.ts`).

## Out of scope
Every other date form (VersionDateDialog, SessionLorebookReading, StartSessionForm: a later worker), the leap rule, the SDK (never touch `../serene-pub-sdk`), docs/NOMENCLATURE/STYLE-GUIDE (the supervisor writes them). No new exported names beyond those listed here.

## The model — `storyDateField.ts` (pin exactly these exports)
```ts
import { dateProblem, type StoryCalendar, type StoryClock } from "./storyDate"
export type StoryDatePart = "year" | "month" | "day" | "hour" | "minute"
/** What the inputs hold; a number input yields a number or null. */
export interface StoryDateDraft { year: number | null; month: number | null; day: number | null; hour: number | null; minute: number | null }
export const NEEDS_YEAR_SENTENCE = "A date needs a year."
export const NEEDS_MONTH_AND_DAY_SENTENCE = "A date here needs a month and a day."
export function emptyStoryDateDraft(): StoryDateDraft
/** The draft a clock fills in (null → empty). `parts: 'date'` leaves hour and minute null. */
export function storyDateDraftOf(clock: StoryClock | null | undefined, parts?: "date" | "clock"): StoryDateDraft
/** The stored value of a draft, or null while it has no year. Always all five keys. */
export function storyClockOfDraft(draft: StoryDateDraft, parts?: "date" | "clock"): StoryClock | null
/** One sentence at a time, and the part it is about; null when the date stands. */
export function storyDateFieldProblem(draft: StoryDateDraft, calendar: StoryCalendar | null | undefined, require?: "year" | "day", parts?: "date" | "clock"): { sentence: string; part: StoryDatePart } | null
```
Rules (owner-reviewed; the supervisor checks each):
1. Every value is `Math.trunc` of a finite number, else null (a non-number or an emptied input is null).
2. `storyClockOfDraft`: null when year is null. Otherwise `{ year, month, day, hour, minute }` where **a day with no month is left out (null)**, **a minute with no hour is left out (null)**, **an hour with no minute stores `minute: 0`** (as `StoryClockEditor.svelte:77` does today), and with `parts: 'date'` hour and minute are null. The left-out day/minute stay in the draft (the field keeps them) and come back when the month/hour is set.
3. `storyDateFieldProblem`, in this order: year null → `{ NEEDS_YEAR_SENTENCE, part: 'year' }`; `require: 'day'` and month or day missing (after rule 2) → `{ NEEDS_MONTH_AND_DAY_SENTENCE, part: month null ? 'month' : 'day' }`; else `sentence = dateProblem(storyClockOfDraft(draft, parts), calendar)` **verbatim** (the SDK's words, exactly as the server's `dateProblem` gives them), and `part` = the first of year → month → day → hour → minute whose prefix clock (parts up to and including it, the rest null, rule 2 applied) yields that same sentence; fallback `'year'`. A part left out by rule 2 is never checked and never named: no error is ever about a part that is not drawn.
4. Nothing here invents a date: no default year, month or day anywhere.

## The field — `StoryDateField.svelte`
Props (Svelte 5 runes):
- `value = $bindable<StoryClock | null>()` — the typed parts whenever a year exists, valid or not.
- `problem = $bindable<string | null>()` — OUT: the field's own sentence (`storyDateFieldProblem(...)?.sentence ?? null`), always kept current, including `NEEDS_YEAR_SENTENCE` while empty (hosts gate their own button on it).
- `calendar: StoryCalendar | null`; `legend: string`; `legendHidden?: boolean` (legend `sr-only`); `parts?: 'date' | 'clock'` (default `'date'`); `require?: 'year' | 'day'` (default `'year'`); `start?: StoryClock | null`; `extraProblem?: string | null`; `reads?: boolean`; `onenter?: () => void`; `id?: string`.

Behaviour:
- **Never clears a host's value by itself.** Once a year has been held, emptying the year does not write `null`: `value` keeps its last non-null value while the year is empty and `problem` says **A date needs a year.** The field writes `value = storyClockOfDraft(draft)` only when that is non-null.
- **Seeding:** on mount, the draft comes from `value` if non-null, else from `start` (and then writes `value` from the seeded draft, since a year exists), else empty. A NEW `start` from the host re-seeds only while the field is untouched. Never after the person typed.
- **Following the host:** when `value` changes from outside (not equal, part by part, to what the field last wrote — e.g. a host's step ±), the draft takes the new value. When the host sets `value` to null from outside, the draft resets to empty (or to `start` when given) and the field is untouched again.
- **Errors:** one sentence at a time through `InlineError` (`$lib/client/components/InlineError.svelte`, mounted only while there is an error, with an `id`): the field's own problem first, else `extraProblem` (the host's refusal: bounds, a taken date). **An empty untouched field shows no error** (untouched = no input event yet and the year is null); otherwise the error shows live. `aria-invalid="true"` on the faulty part's control only (for `extraProblem`, on none), and every input's `aria-describedby` names the error's id while it shows.
- `reads`: under the parts, when there is no problem and no `extraProblem` and `value` is non-null, one muted line `Reads as <strong>{formatDate(value, calendar)}</strong>` (spell with `formatDate` from `$lib/shared/lorebooks/storyDate`), `data-story-date-reads`.
- `onenter`: Enter in any of the field's inputs calls it (`preventDefault` first). Without it, Enter does its default (a surrounding `<form>` submits).

Markup (STYLE-GUIDE rules quoted below):
- A `<fieldset>` + `<legend>` (legend `text-xs` muted like today's, `sr-only` when `legendHidden`); a root `data-story-date-field`; ids from `$props.id()` (or the `id` prop as the prefix): `${uid}-year`, `-month`, `-day`, `-hour`, `-minute`, `-problem`.
- **All parts are `type="number"` inputs** (Year, Day, Hour, Minute; Month too when there is no calendar), `step="1"`, read with `valueAsNumber` (finite → trunc, else null). No `inputmode`, no text parsing. Day and Month `min="1"`; Hour `min="0" max="23"`; Minute `min="0" max="59"`. Arrow keys then step every part the same way, phones get the number keyboard with a minus sign, negative years work.
- Month with a calendar: the app `Select` (`$lib/client/components/inputs/Select.svelte`; props `label`, `options`, `value`, `onValueChange`, `invalid`, `describedBy`, `class`) with `label="Month"`, options `[{ value: "", label: "No month" }, ...calendar.months.map((m, i) => ({ value: String(i + 1), label: m.name }))]`.
- **Day is drawn only once a month is set; Minute only once an hour is set** (absent, never disabled — no `disabled` attribute anywhere for this). Hour and Minute are drawn only for `parts: 'clock'`.
- Labels, visible, exactly: **Year · Month · Day · Hour · Minute** (a real `<label for>` per input).
- 44px targets: inputs `min-h-11`; widths `w-24` (Year) / `w-20` (others) / Select `w-40`. Wrapping by container, not viewport: the parts row is `flex flex-wrap items-end gap-2` inside an element with `@container`; never a `min-width` wider than a phone.
- Input classes like today's: `input preset-filled-surface-200-800 rounded-lg text-sm`.

## Converting the two hosts
- **`StoryClockEditor.svelte`** (lines 38–93, 132–215): keep its seeding rule exactly (`edit()`: present's date with its time, else `openBookTime.start?.date` date parts only, else empty) — pass it as the field's starting `value` (set a local `$state<StoryClock|null>` when Edit is pressed, then mount the field with `bind:value bind:problem`, `parts="clock"`, `calendar={openBookTime.calendar}`, `legend` = "The story's present" with `legendHidden`, `reads`, `onenter={save}`). `save()` sends the value when `!problem`. **Set the clock** stays disabled while `problem`. Remove its own `draft`/`num`/`draftClock`/problem code and the "The clock needs a year." sentence (the field's **A date needs a year.** replaces it). Keep `advance()` and everything outside the edit block. Mount the field fresh on each Edit (`{#if editing}` already does).
- **`MomentBar.svelte`** (241–282, 431–503): the Go to date form holds the field with `parts="date"`, `calendar={openBookTime.calendar}`, `legend="Go to date"` `legendHidden`, `start` = `momentDate ?? present?.date ?? null` read when the form opens (mount fresh each open), `bind:value bind:problem`, no `reads` (its own line stays). Keep the form, **Go** (`type="submit"`), **Cancel**, and its own line under the field with its own words: while there is no problem and a value, *Reads the book as of ‹date›, ‹againstPresent›.*; with no value, *Any date, whether or not something happened on it.* (keep `id="{uid}-go-hint"`, `aria-live="polite"`). Remove `goYear/goMonth/goDay/goProblem/numberOf`. `go()` does nothing while `problem`; **Go** is disabled while `problem` (the host gates its own button). Navigate with `momentKey` of the date-only value (use `goToDate` from moment.ts on the value's parts so the key logic stays one place).
- **`moment.ts`** `goToDate(parts, calendar)` keeps its signature and return shape but delegates: build a draft `{ year, month, day, hour: null, minute: null }`, problem = `storyDateFieldProblem(draft, calendar, 'year', 'date')`, date = `storyClockOfDraft` reduced to `{ year, month, day }`. Consequence (rule 2): `{ year: 3, month: null, day: 4 }` now lands on Year 3 (the day is left out, never an error) — update that one expectation in `moment.test.ts` (~251) to `{ key: "Y3", date: { year: 3, month: null, day: null } }` (check `momentKey` for the exact key) and say so in a comment of the test as a rule, not as history. Keep `DateParts`.

## Tests (Done means these green)
- `src/lib/shared/lorebooks/storyDateField.test.ts`: every rule above in the shapes the DOM produces (numbers or null; a float truncs; NaN → null): needs-year; require day (month missing → part month; day missing → part day); hour without minute stores `minute: 0`; minute without hour left out, no error; day without month left out, no error, comes back when month set; SDK sentence verbatim with the right part for: month 13 in a 12-month calendar (month), day 31 in a 30-day month (day), hour 24 (hour), minute 60 (minute), month 13 AND hour 24 together (the full-clock sentence and its part); `parts: 'date'` drops hour/minute.
- `src/lib/client/components/inputs/storyDateField.dom.test.svelte.ts`: empty untouched shows no error and `problem` is the needs-year sentence; typing a year writes `value`; emptying the year after typing keeps `value` and shows **A date needs a year.** with `aria-invalid` on Year only; Day absent until a month is set and Minute absent until an hour; a calendar draws the month names and a **No month** row; an out-of-range month marks only Month invalid; `extraProblem` shows when the field has none; `reads` line; Enter calls `onenter`; `start` seeds and writes `value`; a host's new `value` from outside replaces the draft.
- Existing, must stay green: `src/lib/client/lorebooks/time/calendarClockEditors.dom.test.svelte.ts`, `moment.test.ts`, `momentBar.ssr.test.ts`.
- DOM test rule: **no DOM node is ever handed to `expect`** — assert booleans, strings and plain data (a failing assert on a happy-dom element has OOM-killed VS Code).

Run every vitest through the shared lock, exactly (from the app root, one path at least, never piped into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-23-w1-<n>.log 2>&1"`
then read the log. Then `npx svelte-check --threshold error` is NOT yours; run `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` once at the end and report the errors in your files only.

## Rules quoted for this work
- STYLE-GUIDE §6.4 Field help: "What went wrong is **`InlineError`** (`components/InlineError.svelte`): `role="alert"`, `text-error-600-400`, 13px, a 14px alert icon." InlineError: "Give it the `id` the control's `aria-describedby` names when it belongs to one control, and mount it only while there is an error."
- STYLE-GUIDE §9: "Every interactive element is a real `button`, `a` or input with an accessible name"; "Targets are 44px on touch."; "Nothing is hover-only."
- STYLE-GUIDE §10: "Sentence case everywhere"; "Labels are nouns, hints are sentences … errors say what went wrong and what to do."
- CLAUDE.md: "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`." "Browser code runs on plain-http LAN addresses and phones: no `crypto.randomUUID`, no `navigator.clipboard`." Views never toast.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" in comments). No other product's name. It is a session, never a chat.
- An effect that writes state it also reads loops: read the written state with `untrack` inside effect-called code.

## Hazards (verbatim)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore` in either repo.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You have no reason to run `sdk:build`: another lane owns the SDK. Never run it.)
- **Edit with exact-string `Edit` calls or `Write` for your new files only. No scripted rewrites (sed -i, python, awk) of any file** — one today deleted unrelated lines. Other lanes are editing other files right now (`sessions/seats.ts`, `runtime/host.ts`, the composer, the SDK): never touch them.
- Stop and report (do not decide) when: a name not given here is needed, a file outside Files owned must change, or a rule here conflicts with an existing test you would have to delete.

## Report (final message)
Changed files; tests run with pass/fail counts; `git diff --stat` of exactly your files; every UI string you added or changed; anything you could not do; Noticed, not done.
