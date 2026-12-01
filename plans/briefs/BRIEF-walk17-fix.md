# BRIEF walk17-fix — line navigator defects from browser walk 17 — 2026-11-20

One supervisor, at most 2 workers. App repo. Read `.claude/guides/multi-agent.md`, `plans/briefs/BRIEF-r4-common.md`, `plans/REPORT-walk17-2026-11-20.md` (the defect numbers below are its), `plans/REPORT-nav-1c-2026-11-20.md`, `plans/REPORT-nav-1d-2026-11-20.md`, STYLE-GUIDE §6.6, NOMENCLATURE rows *line picker*, *line navigator*. Return the full report in your final message.

Fixes only: no new behaviour, name, setting or copy beyond what an item states. Each fix starts from the root cause, stated in the report with file and line.

## Files
`src/lib/client/lorebooks/navigator/**`, `src/lib/client/lorebooks/time/BranchChip.svelte`, `src/lib/client/lorebooks/BookSettings.svelte`, the lorebook time store that feeds the dialog its lines (`bookTime.svelte.ts` or whichever holds line presents — name it), their tests; STYLE-GUIDE §6.6 and NOMENCLATURE (+§25) only where a rule or word moves. Anything else: stop and report.

## Items
1. **(Defect 1, the one that matters most) Presents stale until reload.** In the workspace, after history entries are created or a line is forked, the dialog shows every line as undated and Extend refuses. Find which data the dialog reads for each line's present and dated points (the lines list in the book context; `lorebooks:lineSpans` through `askSpans`), why it is not current when entries were written in this page, and fix it at the source: the owner of that data refreshes on the events that change it, or the dialog asks on open — one place, no second listener for an event family (Sockets ruling). A dom or store test that fails before the fix: entries added, dialog opened without reload, the present shows.
2. **(Defect 2) Left to right axis labels overlap.** Tick labels must not draw over each other: when two labels would collide, the later one is dropped or shortened by a deterministic rule (state it; tested in `lineDrawing.test.ts` as pure geometry where possible). No label lost for the cursor's own date.
3. **(Defect 3) A backward Extend to the line's first day** falls into the "inside this line, between ‹first› and ‹present›" sentence with the same date twice. Add the case to `extendLine.ts`: sentence (★, lead's proposal) *‹date› is already this line's first day.* Tested.
4. **(Defect 4) Top to bottom: line names out of view.** The names stay visible at the top of the drawing while it scrolls, the way Left to right pins them at the left (same mechanism, bounded, inert). The date cursor stays Left to right only (nav-1c, as built): do not add one.
5. **(Defect 5) Focus after Extend.** After a successful Extend focus stays on the Extend date field (the status sentence is `role="status"` and is announced without focus). Tested.
6. **(Defect 6) `derived_inert` warnings** after Read this line from Book settings and on Escape-close: find the derived read after teardown and remove the cause (not the warning).
7. **(Defect 7, a11y)** (a) flow-library edges and handles are out of the accessibility tree (`aria-hidden`, not focusable) in the line drawing; no raw id in any accessible name there; (b) the chip's popover gets an accessible name (★ proposed: the chip's own visible label); (c) the date field's Month list inside the dialog: find why it mounts under the `aria-hidden` page and why its options have no name; fix if the cause is inside the listed files, otherwise report the cause and the file.
8. **(Defect 8) Resize across the phone breakpoint closes the dialog:** find why (a host unmounting its dialog on the breakpoint); fix if inside the listed files and it changes nothing else; otherwise report.
9. **(Defect 10) "main" → "Main"** in the words a person reads on `BranchChip.svelte` and `BookSettings.svelte` (canon: Main). Only shown text; no identifier, event or test id renamed; tests updated to the canon word.

Not in this lane (report only, do not change): defect 9 (where the workspace goes after deleting the line being read), defect 11 (the Cancel button by "In use"), the routine findings.

## Tests
As stated per item; dom tests for 1, 5, 7a, 9. Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > <log in that scratchpad> 2>&1"`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (run it for real; paste its output).

## Rules
New files with Write; changes to existing files with the Edit tool only (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No migration, no SDK change, no build, no npm install. Comments state the rule, never the history (the conformance ratchet rejects "no longer", "used to", "now"). No other product's name. Views never toast; absent, never disabled; no raw id or raw error to a person.

## Done
`tsc` 0; green: `src/lib/client/lorebooks`, `src/lib/shared/lorebooks`, `src/lib/client/components/sessionForms`, `src/lib/shared/conformance`. Report under 500 words: per item the root cause (file:line) and the fix; every word a person reads that changed (★); tests with log paths; what was reported and not fixed; assumptions; noticed and not done.
