# BRIEF nav-1b-w4 — the line navigator's drawing: `lineDrawing.ts`, `LineDrawing`, `LineNode`, `ForkEdge` — 2026-11-18

Worker id: `nav-1b-w4`. Supervisor: lane nav-1b. App repo `/home/jody/github/serene-pub` only.

## Goal
Draw a lorebook's lines top to bottom against its dates (oldest first) with the flow library the app already ships (`@xyflow/svelte` 1.6.6, as `PipelineMap` uses it): each line a rail in its **drawing column**, dots for dated points, a ring for its present, a dashed tail; each fork leaving its parent at the date it forked; a date ruler; one selection shared with the list (the host owns it). Owner: "A visual tree that can be navigated … highly polished and beautiful component that we can reuse for tree/time navigation". This lane is vertical; the geometry takes an orientation so a later lane adds a horizontal switch without a rewrite. A later worker builds `LineNavigator.svelte` around this; do not build it.

## Files owned (new; the only files you may edit)
`src/lib/client/lorebooks/navigator/lineDrawing.ts`, `lineDrawing.test.ts`, `LineDrawing.svelte`, `LineNode.svelte`, `ForkEdge.svelte` (all in that folder).

## Files readable
- The model you draw: `src/lib/shared/lorebooks/lineColumns.ts` (types `LineColumns`, `DrawnLine`, `DrawnFork`, `AxisTick`; read its header comment). Do not edit it.
- `src/lib/client/lorebooks/navigator/lineTree.ts` (`LineNode` interface — import it as `type LineNode as TreeLine` to avoid clashing with your component name; `lineValueOf`), `LineList.svelte` (the row text your label must match, ~106–129; rail colours ~68–75).
- The pattern to copy: `src/lib/client/components/pipelines/workspace/PipelineMap.svelte` (imports + `@xyflow/svelte/dist/style.css` ~20–29; editing off ~326–329; `fitView`, `Controls`, `MiniMap` ~318–342; `colorMode` from `data-mode` in `onMount` ~179–194; `--xy-*` from theme tokens ~375–400) and `flow/ChainLabelNode.svelte` (invisible `Handle`s).
- Library source when unsure: `node_modules/@xyflow/svelte/dist/lib/` (e.g. `components/NodeWrapper/NodeWrapper.svelte`, `components/ViewportPortal/`, `container/SvelteFlow/types.d.ts`, `components/edges/BaseEdge.svelte`). Use only what 1.6.6 has. If the drawing needs something it cannot do, stop that part and report it; never upgrade.
- `STYLE-GUIDE.md` §2.4 (selection), §6.6 "The line picker" paragraph, §9 Accessibility.

## Rules that apply (quoted)
- STYLE-GUIDE §2.4: "Selected row: `.sidebar-row-active` … with `aria-current`". §9: "Every interactive element is a real `button`, `a` or input with an accessible name"; "**Never an interactive inside an interactive.**"; "Focus is visible: `outline-2 outline-primary-500 outline-offset-2`"; "Nothing is hover-only."; "Targets are 44px on touch."
- STYLE-GUIDE §6.6 (line picker): rails "by fork depth in non-signal tokens (`surface-400-600` for Main, then `secondary-500` / `tertiary-500` alternating — never `primary` or a signal colour)"; the line in use "with a tonal **In use** chip".
- Lane brief: "Set the flow library up as `PipelineMap` does: editing behaviours off, fit to view, controls, minimap, colour mode and tokens; the layout engine is never loaded" (never import elkjs or `flow/layout.ts`). "Each line in the drawing is focusable and carries the same label as its list row; choosing one in either selects it in both. The dashed tail is drawn but does nothing in this lane: it is decoration with no button." "Dots merge at the drawn scale when closer than a minimum distance, shown as a counted dot" — never in the model.

## `lineDrawing.ts` (pure TS: no Svelte import, no DOM)
```ts
import type { Edge, Node } from "@xyflow/svelte"   // types only
export type DrawingOrientation = "vertical" | "horizontal"
export const ALONG_PX = 28        // px per axis unit (lineColumns' MIN_GAP is 1 unit)
export const COLUMN_PX = 168      // vertical: px between drawing columns
export const ROW_PX = 64          // horizontal: px between drawing columns
export const RAIL_INSET = 14      // the rail's distance from the node box's leading edge
export const PAD = 12             // room before a rail's start and after its tail
export const TAIL_PX = 28         // the dashed tail
export const MERGE_PX = 14        // dots closer than this ON SCREEN merge
export const TICK_PX = 22         // ruler labels closer than this ON SCREEN thin out
export interface LineNodeData {
	lineId: number | null; value: string /* lineValueOf */; name: string; label: string
	depth: number; inUse: boolean; orientation: DrawingOrientation
	length: number /* px, end − start */; tail: number
	points: { offset: number; label: string }[] /* px from the rail's start */
	present: number | null /* px from the rail's start */
	[key: string]: unknown
}
export interface ForkEdgeData { from: { x: number; y: number }; to: { x: number; y: number }; orientation: DrawingOrientation; [key: string]: unknown }
export interface DrawingTick { label: string; at: number /* px along the axis in flow coordinates */ }
export function rowLabel(line: TreeLine, opts: { inUse: number | null; timeline: boolean; spell: (d: StoryDate) => string }): string
export function lineDrawing(model: LineColumns, opts: { orientation: DrawingOrientation; lines: readonly TreeLine[]; inUse: number | null; spell: (d: StoryDate) => string }): { nodes: Node<LineNodeData, "line">[]; edges: Edge<ForkEdgeData, "fork">[]; ticks: DrawingTick[] }
export function localAt(data: Pick<LineNodeData, "orientation">, offset: number): { x: number; y: number } // a point on the rail in node-local px
export function mergeDots(offsets: readonly number[], minDistance: number): { offset: number; count: number; first: number; last: number }[]
export function thinTicks(offsets: readonly number[], minDistance: number): number[] // indices kept
```
- `rowLabel` = the list row's visible parts joined by ", ": the name; `In use` when the line is the one in use; with the timeline, `present ‹date›` when it has a present, else `forked ‹date›` when it has a fork date; then `Your session ‹name› reads this line` for each of its sessions (`name?.trim() || "Untitled session"`). Same words as `LineList`, no new copy.
- Nodes: one per `model.columns` entry, **in that order** (placement order reads top to bottom, so Tab order follows the drawing). `id` = `lineValueOf(lineId)`; `type: "line"`; vertical `position = { x: column × COLUMN_PX, y: start × ALONG_PX − PAD }`, `width = COLUMN_PX − 24`, `height = PAD + length + TAIL_PX + PAD`; horizontal mirrors it (`x = start × ALONG_PX − PAD`, `y = column × ROW_PX`, `width = PAD + length + TAIL_PX + PAD`, `height = ROW_PX − 16`). Every node `focusable: false`, `selectable: false`, `draggable: false`, `connectable: false`, `ariaRole: "presentation"` (and remove the wrapper's `aria-roledescription` through `domAttributes` if the types allow; report if not) — the node's one control is the button inside `LineNode`. Name and label from the matching `TreeLine` (fallback name `Main` / the id's line name if missing).
- `localAt`: vertical `{ x: RAIL_INSET, y: PAD + offset }`, horizontal `{ x: PAD + offset, y: RAIL_INSET }`.
- Edges: one per `model.forks`, `id` `fork:<childId>`, `type: "fork"`, `source` = the `fromId` node, `target` = the child node, `focusable: false`, `selectable: false`; `data.from` = the parent's rail at the fork date, `data.to` = the child's rail start, in flow coordinates (vertical: `x = column × COLUMN_PX + RAIL_INSET`, `y = along × ALONG_PX`; horizontal mirrored with `ROW_PX`).
- Ticks: one per axis tick, `at = along × ALONG_PX`.
- `mergeDots`: offsets ascending; greedy from the first: a group takes each next offset while it is less than `minDistance` from the group's FIRST offset; a group's `offset` is the midpoint of its first and last; `first`/`last` are indices. `thinTicks`: keep index 0, then each next whose offset is at least `minDistance` past the last kept one.

## `LineDrawing.svelte`
Props (exact; the next worker codes against this):
```ts
interface Props {
	model: LineColumns
	/** The tree's lines (`linesOf(tree)`), for each node's name and label. */
	lines: readonly TreeLine[]
	/** The selected line's id (null is main); undefined when none is selected. */
	selected: number | null | undefined
	inUse: number | null
	calendar: StoryCalendar | null
	onselect: (id: number | null) => void
	orientation?: DrawingOrientation // default "vertical"
}
```
- `nodes`/`edges`/`ticks` from `$derived(lineDrawing(...))` into `$state.raw` as `PipelineMap` does; re-mount with `{#key}` when the shape changes so `fitView` re-runs. Selection, in-use and zoom reach the nodes through a context (`setContext`, a getter object like `PipelineMap`'s `MAP_CONTEXT_KEY`; put the key and its interface in `lineDrawing.ts`), so a click never rebuilds the nodes.
- `<SvelteFlow>`: `nodeTypes={{ line: LineNode }}`, `edgeTypes={{ fork: ForkEdge }}`, `{colorMode}` (the `data-mode` observer copied from `PipelineMap`), `fitView`, `fitViewOptions={{ padding: 0.08, maxZoom: 1 }}`, `minZoom={0.15}`, `nodesDraggable={false}`, `nodesConnectable={false}`, `elementsSelectable={false}`, `edgesFocusable={false}`, `nodesFocusable={false}`, `deleteKey={null}`, `selectionKey={null}`, `multiSelectionKey={null}`, `panActivationKey={null}`, `disableKeyboardA11y` (its built-in descriptions speak of selecting and moving nodes, which this drawing does not offer), `proOptions={{ hideAttribution: false }}`; `onlyRenderVisibleElements` stays OFF (an off-screen line must stay in the DOM so Tab reaches every line). The zoom: `bind:viewport` or `onmove`, kept in state for the context.
- `<Controls showLock={false} />`; `<MiniMap pannable zoomable width={140} height={100} nodeColor=…>` coloured by depth with the rail tokens (`var(--color-surface-500)`, `var(--color-secondary-500)`, `var(--color-tertiary-500)`).
- The date ruler: inside `<SvelteFlow>`, a `<ViewportPortal target="back">` holding, per tick kept by `thinTicks(ticks.map(t => t.at), TICK_PX / zoom)`, a dashed rule across the drawing's width and its label right-aligned in a gutter left of column 0 (vertical; mirrored on top for horizontal), `font-mono text-meta text-surface-600-400`, `aria-hidden="true"` (the dates are in each line's label and in the list).
- Root: `<div class="line-drawing relative h-full min-h-0 w-full" data-testid="line-drawing">`. Styles as `PipelineMap` ~375–400 (transparent background, edge stroke from `--color-surface-500`). Import `@xyflow/svelte/dist/style.css` here, as `PipelineMap` does.
- A comment on top states what it is (rule, never history).

## `LineNode.svelte` (one custom node per line)
- Two invisible `Handle`s (`!opacity-0`, `isConnectable={false}`): target at the start, source at the end (vertical Top/Bottom, horizontal Left/Right) — the library needs them for an edge to render; `ForkEdge` ignores their coordinates.
- One `<button type="button" data-testid="line-drawing-node" data-line={lineId ?? "main"} aria-label={data.label} aria-current={selected ? "true" : undefined}>` covering the node (`h-full w-full`, `text-left`, `rounded-md`, focus `outline-2 outline-primary-500 outline-offset-2`, `focus-visible:` only), click → `ctx.onselect(lineId)` (Enter/Space are the button's own). Inside it: an `aria-hidden="true"` SVG (size = the node box) and the visible label. Nothing interactive inside the button.
- SVG, all positions through `localAt`: the rail from offset 0 to `length` (`stroke-linecap="round"`, width 4; 5 when selected), the colour by depth via `currentColor` and the `text-*` token classes (depth 0 `text-surface-400-600`, odd `text-secondary-500`, even ≥ 2 `text-tertiary-500`); the dashed tail from `length` to `length + tail` (`stroke-dasharray="3 6"`, width 2); dots `r=6` at each merged group (`mergeDots(points.map(p => p.offset), MERGE_PX / zoom)`); a group of count > 1 is a larger dot (`r=9`) with its count as text inside, `text-[10px] font-semibold`, in the ground colour; the present a ring `r=8`, stroke the rail colour width 3, fill the dialog ground (`fill-surface-100 dark:fill-surface-900`). Unselected lines' SVG at `opacity: 0.5`; the selected one at 1.
- The visible label beside the rail's start (vertical: right of the rail, top-aligned to its start; horizontal: under the rail's start): the name, `truncate`, `text-sm`, semibold when selected; the selected label wears `sidebar-row-active` as a small pill; a tonal `In use` chip (`chip preset-tonal text-xs`) after the name when `inUse`. Ink stays full (`text-surface-950-50`) when unselected; only the SVG dims.
- Focus brings the line into view: on `focus` when it `:focus-visible`, if the button's rect is not inside the flow's rect (`closest(".svelte-flow")`), call `useSvelteFlow().setCenter(...)` on the label's flow position at the current zoom (`duration: 200`). Call `useSvelteFlow()` at component init.

## `ForkEdge.svelte`
`BaseEdge` with a path from `data.from` to `data.to`: vertical `M x1 y H (x2 − R) Q x2 y x2 (y + R)` (R = 10): it leaves the parent exactly at the fork date and turns into the child's rail; horizontal mirrored `M x y1 V (y2 − R) Q x y2 (x + R) y2`. Stroke the child's rail colour is not required; the theme edge stroke is fine. No label, no interaction, `aria-hidden` where the library allows.

## Tests — `lineDrawing.test.ts` (pure)
Model → nodes and edges, **both orientations**: node count, order = `model.columns` order, ids, positions/sizes for a small fixture (main + two forks + a grandchild), `focusable: false` on every node, point and present offsets relative to the rail start, edge `source`/`target` and `from`/`to` coordinates (from the parent's column at the fork date, to the child's start; same y vertical / same x horizontal), ticks `at`; `rowLabel` equals the list row's parts (in use, present vs forked, sessions, "Untitled session"); `localAt` both orientations; `mergeDots` (none merge when far apart, a cluster of 3 → one group of 3 at the midpoint, a chain longer than `minDistance` splits, zoomed out merges more); `thinTicks` (keeps the first, drops close ones, deterministic). Build the model with the real `lineColumns`.

## Done means
`src/lib/client/lorebooks/navigator/lineDrawing.test.ts` green under the lock; `tsc` no error in your files; `npx prettier --check` clean on your five files. A DOM test of the drawing is the next worker's; but before you finish, run one throwaway check that `LineDrawing.svelte` mounts in happy-dom and renders one `[data-testid="line-drawing-node"]` button per placed line (write it as `src/lib/client/lorebooks/navigator/lineDrawing.mount.dom.test.svelte.ts`, run it under the lock, report what you saw — stubs needed for `ResizeObserver`, element sizes, `DOMMatrixReadOnly` etc. — then DELETE that file by its exact name). Report the stubs the next worker will need.
## Rules you work under (quoted from the lane's guides; all apply)

- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- **Prettier, both halves:** never `prettier --write` (on any file), and never pipe or copy prettier's output into a file (no `npx prettier file > x`, no copying a formatted scratch file over a source file). Only `npx prettier --check <file>`; fix what it reports by hand with exact-string edits.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane never runs `sdk:build` nor `npm run build` at all.)
- Never `git checkout` / `restore` in either repo. Never `kill -9` anything. Other lanes have uncommitted work everywhere: build on it, never revert it.
- **Edits:** new files with Write; every change to an existing file is an exact-string Edit. Never rewrite an existing file wholesale. Edit ONLY the files listed under Files owned; anything else you think must change goes in your report.
- **Every vitest run goes through the shared lock**, one at a time, always with at least one path, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/<your-id>-<n>.log 2>&1"`
  then read the log. Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (other lanes' errors may show; report only yours, by file).
- Comments state the rule, never history (a ratchet test fails on "no longer", "used to", "previously", "now" as history). No other product's name in any repo file. It is a **session**, never a *chat*. Views never toast. **Absent, never disabled**: a control that does not apply is not rendered; no `disabled` attribute on anything you add. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `$state(new Set())`/`new Map()` are not reactive: use `SvelteSet`/`SvelteMap`. `socket.off(event)` always with its handler.
- **Words:** the drawing's unit is a **drawing column**; never the word "lane" in code, comments, test names or copy. Never introduce a name, UI string or setting not given in this brief; if you need one, stop that part and say so in your report.
- In a DOM test, never hand a DOM node to `expect` (a failing assert on a happy-dom element has OOM-killed the editor): assert on booleans and strings.
- Project style: tabs, no semicolons, double quotes (check with `npx prettier --check`).
- Report (your final message): changed files with `git diff --stat`-style counts, tests run with pass/fail counts, every UI string you added, anything you could not do, any rule you broke.
