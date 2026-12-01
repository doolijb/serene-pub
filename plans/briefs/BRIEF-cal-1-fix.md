# BRIEF cal-1-fix — three small follow-ups from the scope review — 2026-11-20

One worker. App repo `/home/jody/github/serene-pub`. Read `plans/briefs/BRIEF-r4-common.md` and the "Scope review" section at the end of `plans/REPORT-cal-1-2026-11-20.md`. Another lane is live in `src/lib/client/lorebooks/**` and `components/inputs/Select.svelte`: do not touch those.

1. **Test that the chosen month is sent.** In `src/lib/client/components/sessionPage/remoteChronicle.dom.test.ts`: with a clock fixture that has `months`, pick a month in the Month control, give a year, press the form's submit, and assert the emitted set-clock request carries that month (1-based or as the widget sends it: read `ChronicleWidget.svelte` ~210–215, ~407–420 in `../serene-pub-sdk/core-catalog/components/shared/chronicle/` to see; do not edit the SDK). If the dom test cannot drive the combobox's `change`, dispatch the event the widget listens for and say so. If the test shows the month is NOT sent, stop and report: do not fix the widget.
2. **Wording that tells history.** `docs/context-templates.md` ~302 ("prints as before") and the test title at `src/lib/server/pipelines/entities/variableLayouts.datedRows.test.ts` ~377 ("as before"): state the rule instead, e.g. *A one-level rule prints `Leap day: every 4 years, in month 2`.* Find the files by grep if the paths differ.
3. **NOMENCLATURE §15, the story calendar variable row** (~1061): bring its Parts line in step with what the layout prints for a rule with further levels and name `leap.furtherLevels` (🚧, as §25 ~4517 already records). Edit that one row only; re-read the lines right before editing (another lane may append to §25).

Rules: Edit tool only for existing files (no `cat >>`, sed, python rewrites, `prettier --write`); no git command that changes index or tree; no SDK change, no build, no npm install; comments state the rule, never history.
Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > <log in that scratchpad> 2>&1"` for the two test files and `src/lib/shared/conformance`.
Report under 200 words: what changed (file:line), test totals with log paths, anything not done.
