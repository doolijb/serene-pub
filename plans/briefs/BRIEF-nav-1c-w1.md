# BRIEF nav-1c-w1 — line navigator: Top to bottom / Left to right, pinned names, the date cursor — 2026-11-20

Worker brief from the nav-1c supervisor. App repo `/home/jody/github/serene-pub`, client only. Use absolute paths. Prefix `nav:` = `src/lib/client/lorebooks/navigator/`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build` in this task: do not run one.)

## Goal
The line navigator's drawing already turns: `lineDrawing.ts` takes `orientation: "vertical" | "horizontal"` (`DrawingOrientation`), and `LineDrawing.svelte`, `LineNode.svelte`, `ForkEdge.svelte` follow it, with per-orientation tests in `lineDrawing.test.ts`. Nothing passes it: `LineNavigator.svelte` (~82–89) mounts `LineDrawing` without `orientation`. Build:
1. A switch of two buttons, **Top to bottom** (vertical) / **Left to right** (horizontal), remembered per browser.
2. In Left to right: each line's name stays in view at the drawing's left edge while its box is in view (kept inside its box).
3. In Left to right: one date cursor, a vertical rule across every row at the chosen date, with the spelled date.

Owner ruling (2026-11-18, quoted): "Mockups work. Run with it" — mockup B (horizontal) is the same drawing turned on its side, chosen by two buttons **Top to bottom** / **Left to right**.

## Files owned (the only files you may edit)
- `nav:direction.ts` (new), `nav:direction.test.ts` (new)
- `nav:lineDrawing.ts`, `nav:lineDrawing.test.ts`
- `nav:LineNavigator.svelte`, `nav:LineDrawing.svelte`, `nav:LineNode.svelte`
- `nav:LinePickerDialog.svelte` — **one prop only** (step 4); nothing else in it
- `nav:lineNavigator.dom.test.svelte.ts`

## Files readable
Everything. Especially `src/lib/client/components/pipelines/workspace/PipelineMap.svelte` 88–101 (the remembered direction) and 280–306 (the switch); `src/lib/shared/lorebooks/lineColumns.ts` (`AxisTick { date, along, label }`, `LineColumns.axis`); `src/lib/shared/lorebooks/storyDate.ts` (`compareDates`, `dateValue`, `dayOnly`, `formatDate`).

## Out of scope (never built)
`ForkEdge.svelte`, `lineColumns.ts` (no change at all), the server, the SDK, `package.json`, docs (the supervisor writes STYLE-GUIDE / `docs/sessions.md` / NOMENCLATURE), any other prop or behaviour in `LinePickerDialog.svelte`, the vertical drawing's label layout, a cursor in Top to bottom, any setting stored on the server.

## Steps

### 1. `nav:direction.ts` (+ test)
Exactly these exports:
```ts
export const DIRECTION_KEY = "serene-pub:line-navigator-direction"
export const DEFAULT_DIRECTION: DrawingOrientation = "vertical"
/** The remembered direction; the default when nothing valid is stored or storage is unusable. */
export function readDirection(store?: () => Pick<Storage, "getItem">): DrawingOrientation
/** Remembers the direction; does nothing when storage is unusable. */
export function rememberDirection(next: DrawingOrientation, store?: () => Pick<Storage, "setItem">): void
```
The stored value is the orientation itself (`"vertical"` / `"horizontal"`); anything else reads as the default. `store` defaults to `() => localStorage`, and it is **called inside the `try`** (in some browsers merely touching `localStorage` throws). Same shape as PipelineMap's: `try { … } catch {}`. Import `DrawingOrientation` as a type from `./lineDrawing`. Header comment states the rule (a per-browser view preference, never on the server; works without storage).
`direction.test.ts` (plain node test, pass a stub store; never rely on a global `localStorage`): default with nothing stored; default with junk stored; remembered round trip (`rememberDirection` then `readDirection` on the same stub); a store whose `getItem` throws and a store getter that throws both read the default; `rememberDirection` with a throwing `setItem` does not throw.

### 2. `nav:lineDrawing.ts`: the cursor's place (+ tests)
Add:
```ts
/** Where the date cursor sits, px along the axis in flow coordinates (as `DrawingTick.at`); null when there is no cursor. */
export function cursorAt(axis: readonly AxisTick[], date: StoryDate | null | undefined): number | null
```
Rules (state them in the function's comment and in the header):
- No date, or an empty axis → `null`.
- The axis is days, so the cursor reads the date's day: `const d = dayOnly(date)` (a clock's hour and minute are dropped; a clock at 09:30 on a tick's day sits on that tick).
- Order with `compareDates` only. Before the first tick or after the last → `null` (never a placeholder position).
- On a tick (`compareDates === 0`) → that tick's `along * ALONG_PX`.
- Between ticks `a` and `b` → `a.along + (b.along - a.along) * (dateValue(d) - dateValue(a.date)) / (dateValue(b.date) - dateValue(a.date))`, times `ALONG_PX`; when that denominator is not positive, `a`'s position.
- Amend the header rule "Nothing here reads a date; the dates are the model's." so it states the one exception (`cursorAt` places the cursor's date against the model's axis ticks). Add a header rule for the cursor.
Tests in `lineDrawing.test.ts`, one per case: no date; a date on a tick; a date between two ticks, in proportion (assert the exact number); a date before the first tick; a date after the last tick; a clock with hour/minute on a tick's day sits on the tick. Build axes from `lineColumns(...)` output or a hand-made `AxisTick[]`, whichever is clearer.
**Do not add a "transposed coordinates" test**: the two orientations differ in box size and cross axis. The existing per-orientation tests stay green and unchanged.

### 3. `LineDrawingContext`: the viewport's x
In `lineDrawing.ts` add `readonly viewportX: number` to `LineDrawingContext` (doc comment: the flow viewport's x translate, screen px). In `LineDrawing.svelte`'s `setContext` (~102–113) add `get viewportX() { return viewport.x }` beside `zoom`.

### 4. The cursor's date — `LinePickerDialog.svelte`, one prop
On the `<Navigator … />` mount (~377–391) add one prop: `cursor={readOnly ? followed : (draft ?? followed)}`. (`draft` ~116 and `followed` ~226 already exist.) Read-only shows the followed present; with no date at all there is no cursor. Nothing else changes in that file.

### 5. `LineNavigator.svelte`: the switch, passing the direction and the cursor
- New prop `cursor: StoryDate | null` (doc comment: the date the date cursor marks, Left to right only). Pass `{orientation}` and `{cursor}` to `LineDrawing`.
- `let orientation = $state<DrawingOrientation>(readDirection())` — read synchronously (this component is only ever loaded by a dynamic `import()` on the client), so the drawing never mounts in the wrong direction first. A press sets it and calls `rememberDirection`.
- The switch sits **inside `LineNavigator`, above the drawing**, inside the `{#if wide}` column, before the drawing's `div`; so it is shown exactly where the drawing is and absent otherwise (absent, never disabled). Lay it out as a `flex justify-end` row (`shrink-0`) so the drawing keeps the rest of the height.
- Markup: PipelineMap's switch (280–306), with these exact values:
```svelte
<div class="border-surface-200-800 flex overflow-hidden rounded-md border" role="group" aria-label="Drawing direction" data-testid="line-direction">
  <button type="button" class="btn btn-sm min-h-11 min-w-11 rounded-none {orientation === 'vertical' ? 'preset-pressed' : 'preset-tonal-surface'}"
    aria-pressed={orientation === "vertical"} title="Top to bottom" aria-label="Top to bottom" onclick={() => choose("vertical")}>
    <Icons.ArrowDown size={15} aria-hidden="true" />
  </button>
  …the same for "horizontal": title / aria-label "Left to right", Icons.ArrowRight…
</div>
```
`import * as Icons from "@lucide/svelte"` as PipelineMap does. `min-h-11 min-w-11` is the 44px touch target (STYLE-GUIDE §9: "Targets are 44px on touch").

### 6. `LineDrawing.svelte`: the cursor (Left to right only)
- New prop `cursor?: StoryDate | null` (default `null`). `const cursorPx = $derived(vertical ? null : cursorAt(model.axis, cursor))`.
- Draw it inside the existing `<ViewportPortal target="back">`'s `aria-hidden` div, after the ticks, only when `cursorPx != null`:
  - the rule: `absolute border-l-2 border-primary-500`, `top: 0; left: {cursorPx}px; height: {span}px;` (`span` already exists: the drawing's extent across its drawing columns);
  - the spelled date under the rows: `absolute -translate-x-1/2 font-mono text-meta whitespace-nowrap text-primary-ink`, `top: {span + 4}px; left: {cursorPx}px;`, text `formatDate(cursor, calendar)`.
  - Wrap both in one element with `data-testid="line-drawing-cursor"` (keep it `aria-hidden`, as the ruler is; the scrubber already announces the date).
- STYLE-GUIDE rules this follows (quoted): "Never `text-primary-500` on text … into the one utility" → the label uses `text-primary-ink`; rule 1 "Roles, never hex".
- Check in the dom test whether the `ViewportPortal` content renders in happy-dom. If it does not, stop that part and report it; do not restructure the drawing to work around it.

### 7. `LineNode.svelte`: names that stay in view (horizontal only)
Vertical is unchanged. In horizontal:
- Measure the label: `let labelWidth = $state(0)` and `bind:clientWidth={labelWidth}` on the outer label `span` (flow coordinates: the flow scales by CSS transform, which `clientWidth` ignores).
- The label's style in horizontal becomes `left: {labelLeft}px; top: {RAIL_INSET + 14}px; max-width: {Math.max(box.w - 2 * PAD, 0)}px;` (no `right: 0`, which would make its width depend on its left).
- `labelLeft = clamp(-ctx.viewportX / ctx.zoom - positionAbsoluteX, PAD, box.w - labelWidth - PAD)`, and `PAD` when that upper bound is below `PAD`. Put the clamp in `lineDrawing.ts` as a pure exported helper `stickyLabelLeft({ viewportX, zoom, nodeX, boxWidth, labelWidth }): number` with its rule in the header (a name sticks to the drawing's left edge while its box is in view, kept inside its box, `PAD` from each end), and test it in `lineDrawing.test.ts`: box fully in view (→ `PAD`), box partly scrolled off the left (→ the edge), box nearly gone (→ `boxWidth - labelWidth - PAD`), label wider than the room (→ `PAD`), zoom ≠ 1.
- No change to the flow library's setup. If pinning turns out to need one, stop and report.

### 8. Dom test (`lineNavigator.dom.test.svelte.ts`)
Add `localStorage.clear()` to `beforeEach` (inside try/catch is not needed in happy-dom). New tests, using the file's existing helpers (`openFull`, `settle`, `fire`, `has`, `all`, `text`); never hand a DOM node to `expect` (booleans and strings only, as the file's header says):
- the two buttons exist with `aria-pressed` `"true"` / `"false"` (Top to bottom pressed by default); pressing **Left to right** flips both and stores `"horizontal"` under `DIRECTION_KEY`;
- the choice survives a remount: press Left to right, `unmount` the app, `openFull()` again, **Left to right** is pressed;
- the cursor is present in Left to right with the spelled date (`formatDate(PRESENT, null)`; the dialog opens with `clock: null`, so the cursor is the followed present) and absent in Top to bottom;
- the switch is absent when the drawing is not shown: set `measured = 400`, `fire()`, `settle()`, then neither `[data-testid="line-direction"]` nor the drawing is present (the file's hand-over test shows the pattern; the condition is `wide`, i.e. `drawingFits`, 880px at a 16px rem).
- Keep the existing test "nothing in the dialog is disabled" green.

## Rules (quoted from CLAUDE.md, the lane brief and the common brief)
- Changes to existing files **only with the Edit tool**: no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`. New files with Write.
- No git command that changes the index or working tree (no `git checkout`, `restore`, `stash`, `add`, `commit`). No migration, no SDK change, no server change, no build, no npm install.
- Comments state the rule, never the history (the conformance ratchet `src/lib/shared/conformance/commentHistory.test.ts` rejects "no longer", "used to", "previously", "now"). No other product's name.
- "Words: the drawing's unit is a **drawing column**; never bare 'lane' in code, prose or copy." Never bare "column" in a new name either (NOMENCLATURE R3).
- "browser code runs on plain-http LAN addresses and phones (no `crypto.randomUUID`, no `navigator.clipboard`); views never toast; absent, never disabled; `$state(new Set())` is not reactive (use `SvelteSet`)."
- No new UI words beyond those in this brief (**Top to bottom**, **Left to right**, the group name *Drawing direction*). If you think another is needed, report it instead.
- Another lane (rg-1d) is working in `src/lib/server/pipelines/routines`, `src/lib/server/pipelines/runtime/runTurn.ts`, `src/lib/shared/conformance/wiring.test.ts`, `docs/pipelines.md`. Don't touch them; a red test or type error there is not yours: say so.

## Tests (shared lock, paths first, never `-u`, never pipe into `head`)
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/client/lorebooks/navigator --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1c-w1-<n>.log 2>&1"
```
The lock may make you wait: that is another lane's run. Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report errors in your files; others are not yours). `npm run check` under the same lock wrapper, output to `nav-1c-w1-check.log` in the scratchpad, then report only what it says about the files you touched. `npx prettier --check` on each file you touched.

## Done means
`src/lib/client/lorebooks/navigator` green; `tsc` clean in your files; `npm run check` clean in your files; prettier clean.

## Report (your final message, under 300 words)
Changed files; each step done or stopped (and why); tests with counts and log paths; tsc / check / prettier results; anything you decided that this brief did not say; noticed, not done.
