# BRIEF nav-23-w3 — the other three date forms take the shared field (part B) — 2026-11-18

Supervisor: lane `nav-23`. App repo `/home/jody/github/serene-pub` only. Report back in your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Owner ruling 2026-11-18 (N3): "Replace all six with one shared date field" — one behaviour everywhere: the calendar's month names, the same error words, the same keyboard handling. The field is built: `src/lib/client/components/inputs/StoryDateField.svelte` with its model `src/lib/shared/lorebooks/storyDateField.ts` — **read both first; never edit them** (if the field needs a change, stop and report it). Two hosts already use it: `src/lib/client/lorebooks/time/StoryClockEditor.svelte` and `MomentBar.svelte` (read them as the pattern). Standing: story dates never default to 1-1-1; absent, never disabled; views never toast; phones and plain-http LAN.

The field in one paragraph: `value = $bindable<StoryClock|null>()` (all five keys; the typed parts whenever a year exists); `problem = $bindable<string|null>()` OUT (the field's own sentence, always current, `"A date needs a year."` while empty); `calendar`; `legend`, `legendHidden`; `parts: 'date'|'clock'`; `require: 'year'|'day'` (`'day'` adds **A date here needs a month and a day.**); `start` (seed on mount when `value` is null — and the seed is written to `value`); `extraProblem` (the host's refusal, shown when the field has none); `reads` (*Reads as ‹date›*, `data-story-date-reads`); `onenter`. It draws its own `InlineError` (an empty untouched field shows none), sets `aria-invalid` on the faulty part only, draws Day only once a month is set and Minute only once an hour is set. **It never writes `null` by itself**: emptying the year keeps `value` and sets `problem`. When the host changes `value` from outside (not what the field last wrote) the field follows it; when the host sets it to `null` the field resets. Each mount starts fresh.

## Files owned (edit only these)
- `src/lib/client/lorebooks/time/VersionDateDialog.svelte`
- `src/lib/client/components/sessionForms/SessionLorebookReading.svelte`
- `src/lib/client/components/sessionForms/StartSessionForm.svelte` — **only** the notes-date block, current lines ~928–1011 (from `let notesChangeOpen` through the reset `$effect` after `openNotesChange`), the markup ~2734–2782 (the `{#if notesChangeOpen}` fieldset), and line 32's `InlineError` import only if it becomes unused. Keep the names `notesClock`, `notesDateProblem`, `notesDateMissing`, `notesPicked`, `notesPickedWords` so lines 1365–1376 and 1796–1805 stay untouched.
- The six dom tests (change an expectation only where a rule below changes it; add cases; never delete a test): `src/lib/client/lorebooks/time/versionDateDialog.dom.test.svelte.ts`, `src/lib/client/components/sessionForms/sessionLorebookReadingTimeline.dom.test.svelte.ts`, `editSessionClockMoveBack.dom.test.svelte.ts`, `editSessionAdvanced.dom.test.svelte.ts`, `startSessionNotesTimeline.dom.test.svelte.ts`, `startSessionStoryDate.dom.test.svelte.ts` (same folder).

## Out of scope (never edit)
`EditSessionForm.svelte` (no new Save gate — see below), the field and its model, `StoryClockEditor`/`MomentBar`/`moment.ts`, `StoryCalendarEditor`/`LeapRuleRows`, the SDK, docs/NOMENCLATURE/STYLE-GUIDE (the supervisor writes them), and any file another lane edits (`sessions/seats.ts`, `runtime/host.ts`, the composer).

## 1. `VersionDateDialog.svelte` (54–111, 152–234)
- Replace the three string inputs with the field: `parts="date"`, `calendar={openBookTime.calendar}`, `legend={title}` `legendHidden`, `bind:value bind:problem`, `onenter={confirm}`, `reads={openBookTime.calendar != null}` (the *Reads as* line shows only with a calendar, as today).
- Re-seed on each open: on open, set the local value from `initial` (`{ year, month, day, hour: null, minute: null }` or null) and **remount the field** (e.g. a counter bumped in the open effect, `{#key}` on it), so a re-open starts fresh and untouched.
- `date` (the `StoryDate` confirmed) = the value's `{ year, month, day }` while the field has no problem, else null.
- **Only the bounds problem and the refuse-mode "taken" go through `extraProblem`**: `extraProblem = boundsProblem ?? (refused && date ? TAKEN_REDATE_SENTENCE(date) : null)`. **The merge-mode taken sentence is information (Confirm stays on): it stays the host's own muted line** (`data-version-date-taken`, `text-surface-700-300`, `TAKEN_SAVE_SENTENCE(date)`), drawn only in merge mode.
- `canConfirm` = a date, no field problem, no bounds problem, not refused, not busy. Remove `whole/yearOk/partsOk/calendarHint`, the Day's `disabled`/`title`, the Year asterisk and the placeholders. Keep the dialog shell, title, description, buttons and `data-testid`.

## 2. `SessionLorebookReading.svelte` (137–207, 308–399)
- In own-clock mode the fieldset (`data-testid="session-story-clock"`, its `{disabled}` and the legend *Where this session's story stands* — keep the host fieldset; the field nests inside it with its own legend hidden, or make the field's legend that text and drop the host legend: your choice, name it) holds the field: `parts="clock"`, `calendar={calendar}`, `bind:value={clock}`, `bind:problem={clockProblem}` (new local `$state<string|null>(null)`), no `start` (the host's first-set seed in `setClockMode` stays as it is: it sets `clock` before the field mounts).
- **`clock === null` means Follow** (129–130, 299). Clearing the year in own mode must leave the mode "own" and the field mounted, exactly as `writeClock` (192) behaves today — the field guarantees it (it never writes null). `ownPending` stays for "own chosen with nothing to start from" (the field mounts empty, untouched, no error).
- The host's own line under the field: while `!clockProblem && clock`, *Stands at ‹spell(clock)›. Moving it never moves the lorebook's present.* (keep `id="session-story-clock-hint"`, `aria-live="polite"`); otherwise nothing (the field shows its sentence). **"The clock needs a year." goes**: the field's **A date needs a year.** replaces it; *A day needs a month.* goes (the Day is absent until a month is set).
- Remove `year/month/day/hour/minute`, `written`, `same`, the follow `$effect` (158–166), `writeClock`, `dayNeedsMonth`. Keep `num` if the step still uses it. The step ± (`step()`), its problem line, the line picker, the read-only branch and everything else stay exactly.
- **No new Save gate:** the session form's Save behaves as today (the server refuses a clock that does not fit). Do not edit `EditSessionForm.svelte`.

## 3. `StartSessionForm.svelte` (owned ranges above)
- `{#if notesChangeOpen}` holds the field: `parts="date"`, `require="day"`, `calendar={realCalendar}`, `legend="The day the story begins"` (keep the `<!-- 🚧 -->` marker before it as today, and `data-notes-date` on a wrapper), `start={notesToday}` (today via `Intl` stays the host's seed), `bind:value={notesValue}`, `bind:problem={notesFieldProblem}` (two new local `$state`s). Remove the host's `InlineError` and hint div there (the field draws its error).
- Derive the kept names: `notesClock = notesChangeOpen && notesValue ? { year, month, day, hour: null, minute: null } : null`; `notesDateProblem = notesChangeOpen ? notesFieldProblem : null`; `notesDateMissing`, `notesPicked`, `notesPickedWords` keep their formulas. `openNotesChange` = `touch(); notesValue = null; notesFieldProblem = null; notesChangeOpen = true`. The reset effect clears `notesChangeOpen`, `notesValue`, `notesFieldProblem`. Remove `notesYear/notesMonth/notesDay/notesNum`.
- Start's gate and its reason (*Choose the date the story begins on.*, 1365–1376) stay as they are.

## Tests (Done means all six green)
Required new cases:
- `sessionLorebookReadingTimeline`: in own-clock mode, clearing the year leaves the mode "own", the field mounted, `clock` unchanged (non-null), and shows **A date needs a year.**; an out-of-range month (with a calendar) shows the SDK's sentence and the session form's Save is not gated by it (no change there).
- `versionDateDialog`: bounds and refuse-mode taken show through the field's error slot with Confirm off; merge-mode taken shows the muted line with Confirm on; a re-open re-seeds from `initial`.
- `startSessionStoryDate` or `startSessionNotesTimeline`: Change opens the field seeded with today; clearing the day draws **A date here needs a month and a day.** and Start waits with its reason.
Update selectors where the markup moved (labels are **Year · Month · Day · Hour · Minute**; the month with a calendar is the app `Select` labelled **Month** with a **No month** row).
- DOM test rule: **no DOM node is ever handed to `expect`** — assert booleans, strings and plain data (a failing assert on a happy-dom element has OOM-killed VS Code).

Run every vitest through the shared lock, exactly (from the app root, at least one path, never piped into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-23-w3-<n>.log 2>&1"`
then read the log. Run the six files together first to see the baseline before you edit. At the end run `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` once and report errors in your files only.

## Rules quoted for this work
- STYLE-GUIDE §6.4 Field help: "What went wrong is **`InlineError`** … `role="alert"`, `text-error-600-400`, 13px, a 14px alert icon." (the field draws it; hosts draw none for the date).
- STYLE-GUIDE §9: "Every interactive element is a real `button`, `a` or input with an accessible name"; "Targets are 44px on touch."
- STYLE-GUIDE §10: "Sentence case everywhere"; "errors say what went wrong and what to do."
- Standing: absent, never disabled. Views never toast. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. An effect that writes state it also reads loops: `untrack` the reads of written state.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" in comments). No other product's name. It is a session, never a chat.

## Hazards (verbatim)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore` in either repo.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You have no reason to run `sdk:build`: another lane owns the SDK. Never run it.)
- **Edit with exact-string `Edit` calls only. No scripted rewrites (sed -i, python, awk) of any file** — one today deleted unrelated lines. `StartSessionForm.svelte` is 3,900 lines: edit only the ranges named; read by ranges.
- Stop and report (do not decide) when: a name not given here is needed (beyond local variables), a file outside Files owned must change, the field needs a change, or a rule here conflicts with an existing test you would have to delete.

## Report (final message)
Changed files; tests run with pass/fail counts (baseline and final); `git diff --stat` of exactly your files; every UI string you added, changed or removed; anything you could not do; Noticed, not done.
