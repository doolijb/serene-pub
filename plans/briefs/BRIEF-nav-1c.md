# BRIEF nav-1c — line navigator: Top to bottom / Left to right — 2026-11-20

One supervisor with one worker, or the supervisor's worker alone (small lane). App repo, client only. Read `.claude/guides/multi-agent.md`, `plans/briefs/BRIEF-r4-common.md`, `plans/PLAN-line-navigator-2026-11-18.md` (§2, §4 line nav-1c, §5, and the cold review corrections, which rule), `plans/REPORT-nav-1b-2026-11-18.md` (what the drawing is as built, and its review), STYLE-GUIDE (the sections on toggles / pressed buttons, container queries, a11y), NOMENCLATURE rows *line navigator*, *drawing column*. Return the full report in your final message.

## Rulings (owner; quote, do not reinterpret)
- 2026-11-18: "Mockups work. Run with it" — mockup B (horizontal) is the same drawing turned on its side, chosen by two buttons **Top to bottom** / **Left to right**.
- Words (plan correction 4): the drawing's unit is a **drawing column**; never bare "lane" in code, prose or copy.
- Standing: browser code runs on plain-http LAN addresses and phones (no `crypto.randomUUID`, no `navigator.clipboard`); views never toast; absent, never disabled; `$state(new Set())` is not reactive (use `SvelteSet`); P3 (no setting: this is a per-browser view preference, never stored on the server).

## This lane
Files: `src/lib/client/lorebooks/navigator/LineNavigator.svelte`, `LineDrawing.svelte`, `LineNode.svelte`, `ForkEdge.svelte` (only if the edge's path needs the direction), `lineDrawing.ts` (+ `lineDrawing.test.ts`), new `navigator/direction.ts` + `direction.test.ts`, `lineNavigator.dom.test.svelte.ts`; `docs/lorebook-time.md` (one sentence where the drawing is described); `NOMENCLATURE.md` only if a name is added (then §25). Anything else: stop and report.

1. **One model, two directions.** The column layout (`sh:lorebooks/lineColumns.ts`) gives abstract `(along, column)`; `lineDrawing.ts` maps it to x/y. Add the direction to that mapping (vertical: `along` → y, column → x, as built; horizontal: `along` → x, column → y). No change to `lineColumns.ts`. Dots, the ring for the present, the dashed tail and the fork edges turn with it.
2. **The switch:** two buttons with `aria-pressed`, **Top to bottom** / **Left to right**, in the navigator's bar; remembered per browser the way `PipelineMap` remembers its own view choice (`src/lib/client/components/pipelines/workspace/PipelineMap.svelte` ~88–101: find it, reuse the pattern, wrap storage in try/catch, work without it). `direction.ts` holds the read / write / default (default: Top to bottom) and is unit-tested.
3. **Left to right:** the line names stay pinned at the row's start while the drawing scrolls sideways; **one date cursor** runs across every row (the chosen date as a vertical rule with the spelled date), so dates on different lines can be compared by eye. The cursor follows the navigator's one selection (the date the scrubber holds); it adds no second state.
4. **Narrow:** below ~480px of its own container the navigator shows the list only (as built) and the switch is **absent**.
5. Keyboard and screen reader: the two buttons are reachable and announce pressed; nothing about the list or the scrubber changes.

## Stop and report
- If pinning names needs a change to the flow library's setup beyond what `LineDrawing.svelte` owns, or a `package.json` change.
- If the mapping cannot turn without touching `lineColumns.ts`.

## Tests
`direction.test.ts` (default, remembered, storage that throws); `lineDrawing.test.ts`: the same columns give transposed coordinates in the two directions, and fork edges connect the same points; dom test: the buttons' pressed state, the choice survives a remount, the cursor is present in Left to right with the spelled date, the switch is absent when narrow.

## Rules
New files with Write; changes to existing files with the Edit tool only (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No migration, no SDK change, no server change, no build, no npm install. Comments state the rule, never the history (the conformance ratchet rejects "no longer", "used to", "now"). No other product's name. Another lane is working in `src/lib/server/pipelines/routines` and `runtime/runTurn.ts`: do not touch them, and a red test there is not yours. Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > <log in that scratchpad> 2>&1"`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` and `npm run check` output for the touched `.svelte` files only.

## Done
`tsc` 0; green: `src/lib/client/lorebooks`, `src/lib/shared/lorebooks`, `src/lib/shared/conformance`. Report under 400 words: the mapping; where the choice is remembered (the key); how names are pinned; the cursor; every label and sentence a person reads (★); tests with log paths; assumptions; noticed and not done; what nav-1d needs.

## Cold review corrections (2026-11-20) — these rule over the text above

1. **The direction is already built as `orientation`** (`lineDrawing.ts` 39, 188–191, 230–234; `LineNode.svelte`; `ForkEdge.svelte`; `LineDrawing.svelte` 64–93, with per-orientation tests in `lineDrawing.test.ts`). The one missing piece is that `LineNavigator.svelte` (~82–89) never passes it. Item 1 reads: pass the existing `orientation` prop from the remembered choice; the mapping, ruler, handles and fork paths already turn. `ForkEdge.svelte` leaves the file list. The coordinates are **not** transposed (the cross axis and box sizes differ by orientation): drop the "transposed" test; the existing per-orientation tests stay green.
2. **The switch sits inside `LineNavigator`, above the drawing** (the navigator has no bar; the dialog's header belongs to `LinePickerDialog`). Follow the switch `PipelineMap.svelte` has (280–306: `aria-pressed`, `preset-pressed`, the same two labels; STYLE-GUIDE ~1309–1316). Its own storage key, named by the pattern of `serene-pub:pipeline-map-direction`.
3. **The cursor's date comes from the dialog.** `LinePickerDialog.svelte` joins the file list **for one prop only**: it passes `draft ?? followed` (its lines ~116, ~226) to `LineNavigator`, which passes it to `LineDrawing`. With `readOnly` the cursor shows the followed present; with no date at all there is no cursor.
4. **Placing the cursor:** in `lineDrawing.ts`, from `model.axis` (each tick has `date` and `along`; compare with `compareDates`); amend that file's header rule ("Nothing here reads a date") to state the one exception. A date on a tick sits on it; a date between two ticks sits between them in proportion to `dateValue`; a date before the first or after the last tick has **no cursor** (never a placeholder position). No change to `lineColumns.ts`. One test per case. The cursor is drawn in Left to right only (the ruling's "one date cursor across rows").
5. **Names:** a drawing column can hold several lines, so there is no name column. Each line's name **sticks to the drawing's left edge while its box is in view, kept inside its box**: expose the viewport's x through the existing `LineDrawingContext` (`lineDrawing.ts` ~101–107; `LineDrawing.svelte` ~99–113 already publishes `zoom`) and offset the label inside `LineNode` by `clamp(-viewport.x / zoom - positionAbsoluteX, PAD, boxWidth - labelWidth)`. No change to the flow library's setup; `fitView` uses node bounds and is unaffected.
6. **Narrow:** the drawing shows only where `wide` is true (`LineNavigator.svelte` ~63; `drawingFits`, about 880px of its own box, not 480px). The switch is shown exactly where the drawing is; absent otherwise. Write the dom test against `wide`.
7. **Docs:** `STYLE-GUIDE.md` §6.6's line navigator entry (~1392, "runs dates top to bottom") joins the file list and is updated in this change; the user docs sentence goes in `docs/sessions.md` (~578, where the picker is described), not `docs/lorebook-time.md`.
