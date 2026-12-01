# BRIEF walk17-fix-w1 — the line drawing: axis labels, Top to bottom names, a11y of edges and handles — 2026-11-20

Supervisor: walk17-fix (`plans/briefs/BRIEF-walk17-fix.md`). App repo `/home/jody/github/serene-pub`. You are a lane-worker: you type; the supervisor decides. Return your report as your final message (under 400 words); do not write a report file.

## Goal
Three fixes from browser walk 17 in the line navigator's drawing (`src/lib/client/lorebooks/navigator/`). Fixes only: no new behaviour, setting or copy beyond what each item states.

## Files owned (the only files you may edit)
- `src/lib/client/lorebooks/navigator/lineDrawing.ts`
- `src/lib/client/lorebooks/navigator/lineDrawing.test.ts`
- `src/lib/client/lorebooks/navigator/LineDrawing.svelte`
- `src/lib/client/lorebooks/navigator/LineNode.svelte`
- `src/lib/client/lorebooks/navigator/lineNavigator.dom.test.svelte.ts`

## Files readable
Anything. Useful: `ForkEdge.svelte`, `LineNavigator.svelte`, `node_modules/@xyflow/svelte/dist/lib/components/Handle/Handle.svelte` (~215–232: `role="button"`, `aria-label`, `tabindex="-1"`, then `{...rest}` last), `node_modules/@xyflow/svelte/dist/lib/components/EdgeWrapper/EdgeWrapper.svelte` (~134–144: `aria-label` defaults to `Edge from ${source} to ${target}`, `role={edge.ariaRole ?? ...}`, then `{...edge.domAttributes}` last). `Edge.ariaLabel` is typed `string` only; `domAttributes` excludes `aria-label` and `role`.

## Items

### A. (Defect 2) Left to right: axis labels draw over each other
Root cause (supervisor): `LineDrawing.svelte` ~189–194 thins ticks with `thinTicks(offsets, TICK_PX / zoom)`, a 22-screen-px spacing that suits the one-line labels stacked Top to bottom but not Left to right, where each label is a whole spelled date ("Wednesday, 10 June", `font-mono text-meta`, centred on its tick with `-translate-x-1/2`) far wider than 22px — so neighbours overlap ("Monday, 1 JuWednesday, 10 June").
Fix, as a pure, deterministic rule in `lineDrawing.ts`, used by `LineDrawing.svelte` Left to right only (Top to bottom unchanged):
- A Left to right tick label's width is estimated from its characters: `label.length × DRAWN_TEXT_PX × 0.62` flow px (the drawing's text is monospace at `DRAWN_TEXT_PX`; labels sit inside the viewport portal so they scale with the zoom and the estimate is zoom-independent). Keep the factor a module-private `const` with a one-line comment; do not export a new name unless the test truly needs it.
- Two kept labels must not overlap: their centres are at least `(wA + wB) / 2 + LABEL_GAP` apart, and never closer than the existing `minDistance`.
- The later one is dropped (never shortened). Ticks are taken oldest first.
- **The tick the date cursor sits on is kept first** (when `cursorAt` lands exactly on a tick's `at`); every other tick is then kept oldest first only if it clears every kept label. With no cursor on a tick, the plain oldest-first rule. The cursor's own label (under the rows) is never thinned.
- Prefer extending `thinTicks` with optional trailing parameters (e.g. `labels?: readonly string[]`, `pin?: number | null`) over a new exported function, so existing callers and tests keep their meaning. Update the `lineDrawing.ts` header's rule list (one line on the Left to right label rule).
- Tests in `lineDrawing.test.ts` (pure geometry): two ticks whose labels would overlap keep only the first; far-apart ticks keep both; the pinned (cursor) tick is kept and its overlapping neighbour before it is dropped; deterministic (same input, same output); vertical/no-labels call is unchanged.

### B. (Defect 4) Top to bottom: line names out of view
Root cause (supervisor): `LineNode.svelte` ~76–84 places a vertical name at a fixed `top: PAD - 4` inside its box; only Left to right sticks (`stickyLabelLeft` with `ctx.viewportX`). The opening view centres on the present (zoom-1 floor), so a box's top — and its name — lies above the view.
Fix, same mechanism, bounded, inert:
- `LineDrawing.svelte`: add `get viewportY() { return viewport.y }` to the context; `lineDrawing.ts`: add `readonly viewportY: number` to `LineDrawingContext` with a doc line (flow viewport's y translate, screen px).
- `LineNode.svelte`: Top to bottom, the name's `top` comes from the same `stickyLabelLeft` rule run down the box (pass `viewportX: ctx.viewportY`, `nodeX: positionAbsoluteY`, `boxWidth: box.h`, `labelWidth: <label's clientHeight>`), minus the existing 4px offset, so at rest it is exactly where it is today (`PAD - 4`). Measure the label height with `bind:clientHeight` on the same span. Update `stickyLabelLeft`'s doc comment to say the rule also runs down the box Top to bottom with the y values. Do not add a second function.
- Bounded: the name must never draw over another line wherever it sticks. Today `labelRoomOf` (`lineDrawing.ts` ~214–229) measures the room only for the label's row at the box's top. Change it so, Top to bottom, the room is measured against every later-column box that meets **any part of the box's own span** (from `me.y` to `me.y + me.h`), not only the top row; update the header rule and the `label room` tests to match (a later-column line that meets the box lower down now also stops the label). Left to right is unchanged.
- Inert: the label stays inside the line's one button; no new control, no new focus stop.
- **Do not add a date cursor Top to bottom** (nav-1c rule).
- Test: `stickyLabelLeft` already has tests; add a `lineDrawing.test.ts` case for the widened room. In `lineNavigator.dom.test.svelte.ts`, if the stub viewport allows, one test that a vertical name's `top` style changes when the viewport's y moves the box's top off screen; if happy-dom cannot drive the viewport, say so and leave it to the pure tests.

### C. (Defect 7a) Edges and handles out of the accessibility tree
Root cause (supervisor): `lineDrawing.ts` ~273–289 builds edges with no `ariaLabel`/`domAttributes`, so the flow library names each `Edge from line:main to line:1` (raw ids) with `role="img"`; `LineNode.svelte` ~110–115 and ~196–201 mount two `Handle`s per node, which render `role="button"` with the library's handle label and `tabindex="-1"`: four unlabelled "Handle" buttons for two lines.
Fix:
- Edges: `ariaRole: "presentation"` and `domAttributes: { "aria-hidden": "true" }` (keep `focusable: false`).
- Handles: pass `aria-hidden="true"` and make them not focusable (try `tabindex={undefined}` through the rest spread, which comes after the library's `tabindex="-1"`; verify in the DOM test that the attribute is gone). If the types or the library make that impossible, keep `tabindex="-1"` with `aria-hidden`, and say so. Do not remove the handles (the flow library needs them to draw edges).
- Dom test in `lineNavigator.dom.test.svelte.ts`: with the drawing open, every `.svelte-flow__edge` and every `.svelte-flow__handle` has `aria-hidden="true"`; no handle has a `tabindex`; no element that is not inside an `aria-hidden="true"` subtree has an `aria-label` containing `line:`. Booleans and strings to `expect` only (never hand a DOM node to `expect`: a failing assert on a happy-dom element has OOM-killed VS Code).

## Rules (quoted from CLAUDE.md, the lane brief and `plans/briefs/BRIEF-r4-common.md`)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)
- New files with Write; changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree (`checkout`, `restore`, `stash`, `add`, `reset`). No migration, no SDK change, no build, no npm install.
- Comments state the rule, never the history (the conformance ratchet rejects "no longer", "used to", "previously", "now").
- No other product's name in any file. No raw id or raw error to a person. Absent, never disabled.
- `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`.
- Do what is asked at the size asked; findings go under **Noticed, not done**. Stop and report (do not decide) if you need a new user-visible word, a file outside **Files owned**, or a behaviour this brief does not state.

## Tests (Done means)
Run under the shared lock, paths first, never `-u`, never pipe into `head`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/client/lorebooks/navigator --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk17-fix-w1-<n>.log 2>&1"`
Green: `src/lib/client/lorebooks/navigator` (another worker edits other files there at the same time; if a failure is in a file you do not own, name it and do not touch it). Then `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — paste its tail. `npx prettier --check` on your files.

## Report
Changed files; per item what you changed (file:line); tests with counts and log paths; anything you could not do and why; Noticed, not done.
