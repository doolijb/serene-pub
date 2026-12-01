# BRIEF rg-1f-a-w1 — the `remarked` routine-log kind in the SDK, and one INTEGRATING sentence — 2026-11-20

Worker for lane rg-1f-a (supervisor reads your report). SDK repo `/home/jody/github/serene-pub-sdk` only. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'.

**You run no build and no test at all** — the supervisor runs the one `sdk:build` and `sdk:test` after you. Never `git checkout` / `restore` / `stash` in the SDK repo (most of it is uncommitted). Changes to existing files with the Edit tool only: no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`. No git command that changes the index or working tree.

## Goal
Owner ruling RGN3 (2026-11-20), quoted: "Add a third kind to the published shape, named as proposed, and use the sentence as written" — the kind is `remarked`. A routine-log line of kind `remarked` is a **note**: not a run, not a refusal; the pub wrote it into the routine log (first writer: the app's boot pass that folds two routines into one routine group, with a sentence like “Scene boundaries” and “Scene summaries” now run together, with the settings of “Scene boundaries”.). Today such a line has no reader and reads as "Failed".

## Files owned (edit only these)
1. `/home/jody/github/serene-pub-sdk/sdk/src/widgets.ts` — `RoutineLogEntryV1` (~2741–2764).
2. `/home/jody/github/serene-pub-sdk/core-catalog/components/shared/routine-log/routineLog.ts`
3. `/home/jody/github/serene-pub-sdk/sdk-tests/coreRoutineLog.test.ts`
4. `/home/jody/github/serene-pub-sdk/INTEGRATING.md` — §1i only, one bullet (below).

Readable: `core-catalog/components/shared/routine-log/RoutineLogWidget.svelte` (the line markup: `data-kind`, the outcome span, `wrote` only for a run, the Run now chip only when `runNow`, the admin-only Inspect button), `sdk/src/component.ts` (re-exports the type; no change expected).

## The edits
**A. `widgets.ts`.** `kind: 'ran' | 'skipped' | 'paused' | 'failed' | 'stopped'` gains `'remarked'` (the union stays spelled in this one place only; everything else derives with `RoutineLogEntryV1['kind']`). Give the `kind` field a doc comment, and widen the interface's comment so it no longer implies every line is a run or a firing that did not run. The comment must say: `remarked` is a line that is not a run and not a refusal: a note the pub wrote into the routine log, its words in `reason`; a widget that does not know a kind shows the line's text (`reason`). Keep the existing 🚧 and `@experimental`. Comments state the rule, never history (a conformance ratchet rejects "no longer", "used to", "previously", "now" in comments — avoid those words in any comment you write).

**B. `routineLog.ts`.**
- `OUTCOME` gains `remarked: 'Note'` (the fallback word if a note ever arrives with no text; the label is ★ with the owner, build it as given).
- `outcomeOf`: a `remarked` line's outcome is its `reason` alone (trimmed), never prefixed ("Note: …" or "remarked: …" is wrong); with no reason it is `'Note'`. A kind the map does not know (a newer host) shows its `reason` alone when it has one, else the kind — so the shipped widget does what the doc comment tells widget authors.
- `routineLogView`'s filter: a note follows the **Show skipped** setting (`settings.skipped`), like `skipped` and `paused` lines. The existing filter already does this (it keeps only `ran`/`failed`/`stopped` regardless); do not add `remarked` to that always-kept list. Update the doc comments that describe the lines (the `RoutineLogLine.outcome` example and the filter's comment) so a note is named.
- `wrote` stays a run's only (no change). Nothing else in the widget changes: a note has no `runNow`, so no Run now chip; it keeps the admin Inspect button like a skipped line (the inspector shows it as a note).

**C. `coreRoutineLog.test.ts`** — add one test in `describe('the plain half', …)`, built with the file's `entry(...)` helper (that `entry({ kind: 'remarked', … })` type-checks is the shape test: `sdk:test` runs `tsc --noEmit` first): a `remarked` entry with reason `“Scene boundaries” and “Scene summaries” now run together, with the settings of “Scene boundaries”.` → its line's `outcome` is exactly that sentence, `kind` is `'remarked'`, `wrote` is null even if `wrote` has items; with `{ ...ROUTINE_LOG_DEFAULTS, skipped: false }` the note is not shown; with no reason its outcome is `'Note'`. Also one assertion that an unknown kind (cast `as never`) with a reason shows the reason alone.

**D. `INTEGRATING.md` §1i.** In the "Writes in order across runs: `RunOptions.writeAfter`" bullet's list of Limits (after "**A detached child run escapes the gate.**" item, before the "Routine groups" bullet), add one item, this sentence carrying the owner's words (RGN5, 2026-11-20: "Keep it as a stated limit: two routines that both change state belong in a group that runs one after another"):

`  - **State a step applies itself is not ordered.** A step that applies state itself (`core:task/set-state@1`) is not put in order side by side; two routines that both change state belong in a group that runs one after another.`

(Match the surrounding list's two-space indent and wrap width.) Nothing else in INTEGRATING.

## Out of scope
`core-catalog/src/genres/defaults.ts` (no routine group is declared in this lane), NOMENCLATURE, docs, the app repo, every other SDK file. Anything else you notice goes in **Noticed, not done**.

## Stop and ask (in your report) when
A file outside the four must change; a name not given here is needed.

## Report
Return in your final message: each file and what changed (line ranges), `npx prettier --check` result per edited `.ts` file (warnings are fine to report, never fix by `--write`), rules you could not keep, Noticed not done.
