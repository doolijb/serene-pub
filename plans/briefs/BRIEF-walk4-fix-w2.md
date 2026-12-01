# BRIEF walk4-fix-w2 — story date field and Admin › Prompts (walk 4 items 8, 9, 10, 12, 13) — 2026-11-18

Worker of supervisor lane `walk4-fix`. Repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs no `sdk:build` and no `npm run build` at all.)

## Goal
Fix five defects a browser walk found. Evidence: `plans/REPORT-walk-4-2026-11-18.md` §B item 8, §C, §D (Admin › Prompts). Plan behind the date field: `plans/PLAN-date-field-and-leap-rows-2026-11-18.md`. For each item: **find the cause first, fix it at the cause**, and add or extend a test that fails before the fix wherever the logic is testable without a browser (pure functions, stores, socket handlers). Fix only what the item names; anything else goes in your report under **Noticed, not done**.

## Files owned (the only files you may edit)
- `src/lib/client/components/inputs/StoryDateField.svelte`, `src/lib/client/components/inputs/storyDateField.dom.test.svelte.ts`
- `src/lib/shared/lorebooks/storyDateField.ts`, `src/lib/shared/lorebooks/storyDateField.test.ts`
- `src/lib/client/lorebooks/time/MomentBar.svelte`, `src/lib/client/lorebooks/time/momentBarGo.dom.test.svelte.ts`
- `src/lib/client/admin/sections/prompts/*` (IdPage, NewPage, Page, promptsAdmin.ts and its test)
- Only if the cause is there (say so with evidence): `src/lib/client/forms/unsavedEdits.svelte.ts` (+ a test beside it), `src/lib/client/components/admin/changelist.ts` / `changelist.test.ts` / `AdminChangeForm.svelte`, `src/lib/server/pipelines/config/library.ts` and `src/lib/server/sockets/pipelines.promptReaders.int.test.ts`. A fix in a shared file must name every other page it changes.

## Out of scope (never built here)
Another lane edits `src/lib/server/db/` — never touch it. No SDK edits. Never edit `src/lib/client/lorebooks/navigator/*` (another worker owns it — `LinePickerDialog.svelte` also mounts the date field; if your change to `StoryDateField` would need a change there, report it instead). No new setting, flag, event, table, socket field or user-visible name; **no new copy** (no new sentence, label or button text).

## Rules quoted
- "Absent, never disabled." A control that cannot act is not drawn.
- "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." "No other product's name in any repo file. It is a session, never a chat. Views never toast."
- "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`." "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler." "number input `bind:value` is a number." Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Exact-string edits only (the Edit tool). Never `sed -i`, never a scripted rewrite, never `prettier --write`; never pipe prettier output into a file. Never `git checkout` / `restore` / `stash`. Never `kill -9` anything.
- STYLE-GUIDE §5.3 (container queries): "Inside a view, use container variants … Never a viewport variant (`sm:`, `md:`, `lg:`) inside a view: the window is wide while the column is narrow, and the rule fires in the wrong place." A component that lays out by its own width uses its own `@container` (named, e.g. `@container/story-date`) and `@…/name:` variants. STYLE-GUIDE §3.2: sizes from the closed table only (`text-meta` 11, `text-xs` 12, `text-chip` 13, `text-sm` 14 …), never `text-[13px]`.
- STYLE-GUIDE §6.14 (unsaved changes) applies to item 12: read it (`grep -n "### 6.14" STYLE-GUIDE.md`, then that section only).

## Items

8. **Hour and Minute are absent while "No month" is chosen, as Day already is.** In `StoryDateField.svelte` the Day part is drawn only when `draft.month !== null`; Hour/Minute (when `parts === "clock"`) are drawn regardless. Make them follow the same rule. In `storyDateField.ts`, `storyClockOfDraft` leaves out a day with no month ("the draft keeps them"); leave out an hour (and so the minute) with no month in the same way, and restate the doc comment as the rule. Tests: `storyDateField.test.ts` (an hour with no month is not stored; the draft keeps it; restoring a month brings it back) and the dom test (No month → no Hour, no Minute inputs).

9. **Go to date in a narrow container.** Walk: at 1500×950 with a history entry open, the Go to date form stacks badly — the month select 43px wide with no text, Day under the Go and Cancel buttons (correct from Book settings, where there is more room). The form is `MomentBar.svelte`'s `goToDateForm` snippet (a `flex flex-wrap` row: the field, Go, Cancel, a hint). Likely cause to verify: the field's inner `<div class="@container">` gives it inline-size containment, so inside a wrapping flex row it contributes no min-content width and is squeezed; its parts are flex items that can shrink. Rule: the field lays out by **its container** (a named container query), the month select has a **minimum width that fits the longest month name** of the calendar in use (derive it from the names, e.g. in `ch`, never a magic px), and the field **wraps whole parts, never squeezes one** (`shrink-0` parts, wrap). In the Go form, the field takes the row it needs and the buttons follow it (they may wrap onto their own line). Check Book settings' and the other hosts' rendering stays right by reading their markup (`StoryClockEditor.svelte`, `VersionDateDialog.svelte`, `StartSessionForm.svelte`, `LinePickerDialog.svelte` — read only). Happy-dom does no layout: a dom test can only assert the classes/attributes that carry the rule; say what the browser walk must check.

10. **"A date needs a year." shows once: inline at the field; the panel does not repeat it.** Today the field shows its sentence once touched or once a year exists (`showing` in `StoryDateField.svelte`), and `MomentBar`'s hint line also prints `goProblem` after a refused Go. Remove the repeat from the hint line. The field must still show its sentence after a refused Go when the person never typed (an empty untouched field says nothing today, so removing the hint's copy alone would leave no message). Preferred, because it needs no new prop: the field shows its sentence once the form it sits in is submitted (`HTMLFieldSetElement.form`, listen for `submit` on it, remove the listener on teardown, mark the field as shown). If that cannot work, a prop is the fallback — then stop and report the proposed prop name instead of adding it. Dom test in `momentBarGo.dom.test.svelte.ts`: with an empty year, pressing Go shows the sentence exactly once in the form.

12. **Save and continue editing saves and then shows "You have unsaved changes".** Admin › Prompts › a prompt (`IdPage.svelte`): on `pipelines:libraryUpdatePrompt` it sets `draft = toDraft(saved)` then `edits.markSaved()`. Rule: after a successful save the form's baseline is the saved value. Find why the baseline and the draft disagree after the save (read `src/lib/client/forms/unsavedEdits.svelte.ts`, how `edits` is constructed in `IdPage.svelte`, and `toDraft` — e.g. the baseline captured from a different object, normalisation differences such as trimmed text, field order, `null` vs `""`, or `markSaved` running before the reassigned draft is read). Fix at the cause; test it (a unit test of the class or of a pure helper, failing before).

13. **Every "By pipeline" filter count reads 25.** Each count must be the number of prompts that filter would list. The generic counting is `facetOptions` in `src/lib/client/components/admin/changelist.ts` (~208–247, counts against the rows the other facets and search leave) and the Pipeline facet's `values` is `pipelinesFitting(r, pipelines)` (`promptsAdmin.ts`), which reads each pipeline's `promptPools` from `pipelines:library` (`src/lib/server/pipelines/config/library.ts` ~568, ~710). Find out which is wrong: if every pipeline's `promptPools` lists every pool, the count *and* the list would both say 25 — then check what picking the filter actually lists (the list and the count must come from the same `values`); if they differ, fix the one that is wrong. If the counts are true (every prompt really fits every pipeline), say so with the evidence and change nothing. Test in `promptsAdmin.test.ts` / `changelist.test.ts` (or the int test if the cause is the server's `promptPools`).

## Stop and ask (in your report; stop that part) when
A new name, prop, setting, flag, event, socket field or copy is needed; a file outside **Files owned** must change; an item has two reasonable readings.

## Tests — Done means
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report the count; list errors in files you didn't touch, don't fix them). Run vitest **only** under the shared lock, one run at a time, always with paths, never piped into `head`:

```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk4-fix-w2-<n>.log 2>&1"
```
Green required: every test file you touch or add; `src/lib/shared/lorebooks/storyDateField.test.ts`, `src/lib/client/components/inputs/storyDateField.dom.test.svelte.ts`, `src/lib/client/lorebooks/time/momentBarGo.dom.test.svelte.ts`, `src/lib/client/lorebooks/time/leapRuleRows.dom.test.svelte.ts`, `src/lib/client/lorebooks/time/calendarClockEditors.dom.test.svelte.ts`, `src/lib/client/admin/sections/prompts/`, `src/lib/client/components/admin/changelist.test.ts`, `src/lib/server/sockets/pipelines.promptReaders.int.test.ts`, `src/lib/server/sockets/pipelines.promptWording.int.test.ts`. Also any other dom test that mounts `StoryDateField` (`grep -rl StoryDateField src --include=*.test.*`). `npx prettier --check` each file you edited.

## Report (your final message)
Per item: cause (file:line), what changed (files), test added (name; did it fail before the fix?), or why it was left. Then tests run with pass/fail counts and log paths; tsc count; **Noticed, not done**; any rule you broke. Under 600 words.
