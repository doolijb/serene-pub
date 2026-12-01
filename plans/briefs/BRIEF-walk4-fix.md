# BRIEF walk4-fix — the defects browser walk 4 found — 2026-11-18

Supervisor lane. Read `.claude/guides/multi-agent.md`, `plans/briefs/BRIEF-r4-common.md` and `plans/REPORT-walk-4-2026-11-18.md` (the evidence for every item below). Plans behind the surfaces: `plans/PLAN-line-navigator-2026-11-18.md`, `plans/PLAN-date-field-and-leap-rows-2026-11-18.md`, `plans/PLAN-turn-controls-2026-11-18.md`. Read the relevant `STYLE-GUIDE.md` section before any restyle. Report: return the full report in your final message (the lead saves `plans/REPORT-walk4-fix-2026-11-18.md`).

Another lane (`pg-1a`) is editing `src/lib/server/db/transactionGuard.ts` and its test at the same time: do not touch `src/lib/server/db/`. Do not run `npm run build` or `sdk:build`. No SDK edits in this lane; if an item needs one, stop that item and report.

For each item: find the cause first, fix it at the cause, add or extend a test that fails before the fix where the logic is testable without a browser (pure functions, stores, socket handlers). Fix only what the item names. Anything else you see goes under **Noticed, not done**. No new setting, flag, event, table or user-visible name; no new copy except where an item says so. Rules that apply everywhere: absent, never disabled; views never toast; comments state the rule, not history.

## Navigator (`src/lib/client/lorebooks/navigator/`, `src/lib/shared/lorebooks/lineColumns.ts`)

1. **A line is never drawn from before its fork.** Flood and Harvest put their present dot at a date they share with the parent, above their fork row. A forked line's first drawn point is its fork; points dated before the fork belong to the parent's axis only. Find whether the cause is the span read (`lorebooks:lineSpans`), `lineTree.ts` or `lineDrawing.ts`, and fix there. A line whose present is before its fork date (legal data: the fork date is where it left, its present can sit earlier only if the data says so) is drawn at the fork with its present label, never above it. Pure-function test.
2. **Readable at open.** The drawing opens at about 0.49 zoom on a 1600×1000 window, text about 6px. Rule: the opening view never renders ruler or label text under the style guide's smallest text size; when the whole tree does not fit at that scale, open at that scale centred on the selected line's present (or the main line's present when nothing is selected) and let the person pan. **Fit** keeps its meaning (fit everything) but is also clamped to the same minimum.
3. **Labels use the room they have.** "Harvest line" clips to "Har…" beside its chip with empty space next to it. A label truncates only when the space to the next drawn thing is really used up.
4. **Light theme contrast.** Fork edges and line axes meet the style guide's contrast rule for non-text marks in both themes; take colours from the existing role tokens, add no literals.
5. **No dead toggle.** At widths where the drawing cannot show (walk: 880), **Show the drawing** is absent. One condition decides both "the drawing can show" and "the toggle is offered".
6. **Undated group.** The plan calls for an Undated group in the list for lines and points with no date in a timeline lorebook; the walk could not get one to show (a timeline book with nothing dated plus a fork lists the fork under Main). Read the plan's wording first: if the plan's rule is met and the walker expected something the plan does not say, change nothing and say so; otherwise fix.
7. **An unsaved pick survives a layout switch.** Narrowing 1200 → 1000 swaps the shell to its sheet layout, which closes the picker and discards the choice. Find what unmounts. Preferred fix: the pending choice lives in the form state that owns the picker (so a re-mount reopens with it, or at least the form keeps the pending value and shows it). If the only fix is in the shell's layout switch itself, stop this item and report what would have to change.

## Date field (`StoryDateField.svelte`, `storyDateField.ts`, the Go to date panel)

8. Hour (and Minute) are absent while "No month" is chosen, as Day already is.
9. **Go to date in a narrow container.** With a history entry open at 1500×950 the fields stack badly: month select 43px wide with no text, Day under the buttons. The field lays out by its container (container query, per the style guide), with a minimum width on the month select that fits the longest month name, and wraps whole fields, never squeezes one.
10. "A date needs a year." shows once: inline at the field; the panel does not repeat it.

## Session settings

11. **Auto-advance label and its "runs" row move together.** They update 0.2–2.7 s after the click and can disagree under quick clicks. The control shows the pending value at once, the dependent row follows the same value, and a refused or failed save returns both to the stored value (the domain context toasts, never the view). Quick clicks settle on the last click.

## Admin › Prompts

12. **Save and continue editing** saves and then shows "You have unsaved changes". After a successful save the form's baseline is the saved value.
13. Every "By pipeline" filter count reads 25. Each count is the number of prompts that filter would list.

## Provided character page

14. A provided cast member's page (read-only, **Copy to my characters**) still shows `{{char:1}}` under the name, an **Edits** button and a delete icon. On a provided card every control that changes or deletes it is absent, and the raw macro line is not shown; the "comes with the pub" sentence used on the lorebook banner is shown on the card page too (same wording, same component if one exists). Also the Characters list row menu on provided cards: delete and edit entries absent. Media can still be added to a provided card where WK1/WK2 ruled it (owner 2026-11-18: "Media can still be added, just can't update the casts configuration") — do not remove that.

## Workers and done

Workers: at most 2 at once on disjoint files (suggested split: navigator items 1–7; everything else). Exact-string edits only; never `sed -i`, never a scripted rewrite, never `prettier --write`.

Done means: `tsc` 0 and `npm run check` 0 errors (commands in the common brief); under the shared lock, green: every test file touched or added, `src/lib/shared/lorebooks`, `src/lib/client/lorebooks`, the date field and leap rule tests, the Auto-advance tests (`sockets/autoAdvanceManual.int.test.ts`, `sessions/autoAdvance.int.test.ts`), the prompts socket tests, `sockets/characters.providedCard.int.test.ts`, and the conformance ratchets under `src/lib/shared/conformance`. Report under 500 words: per item — cause, what changed (files), test added, or why it was left; then **Noticed, not done**; then what a browser walk must re-check.
