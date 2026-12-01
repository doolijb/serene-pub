# BRIEF nav-1b-w5 — the line navigator (the full view) and the picker's **Show the drawing** — 2026-11-18

Worker id: `nav-1b-w5`. Supervisor: lane nav-1b. App repo `/home/jody/github/serene-pub` only.

## Goal
From the line picker, **Show the drawing** opens the full view: the drawing (built: `LineDrawing.svelte`) beside the SAME list and the SAME reading side the picker already shows, one selection between them; lines the drawing cannot place listed in an **Undated** group; under ~480px of its own box it shows the list only. Nothing else about picking changes.

## Files owned (the only files you may edit)
- `src/lib/client/lorebooks/navigator/LineNavigator.svelte` (new)
- `src/lib/client/lorebooks/navigator/lineNavigator.dom.test.svelte.ts` (new)
- `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte` — the button, the grown layout, and moving the two halves' markup into snippets so both layouts share it; nothing else about picking.
- `src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts` — new cases only; never weaken or drop an existing assertion.

## Files readable
`LineDrawing.svelte` (its Props are the contract), `lineDrawing.ts` (`rowLabel`), `LineNode.svelte`, `LineList.svelte`, `lineTree.ts` (`linesOf`, `findLine`, `lineValueOf`), `src/lib/shared/lorebooks/lineColumns.ts` (`lineColumns(lines, spans, presents, calendar)`, `LineColumns.undated`), `src/lib/client/lorebooks/time/bookTime.svelte.ts`, `STYLE-GUIDE.md` §2.4, §5.3 (~604–700), §6.6 (~1333–1380), §9 (~2442–2463). Do not edit those.

## Rules that apply (quoted)
- Lane brief: "`LineNavigator.svelte` (the drawing beside the same `LineList` and side panel, one selection; an **Undated** group in the list; its own named `@container`, list only below ~480px)". "The drawing is imported with a dynamic `import()` from the dialog so the list never pays for it and nothing runs during server rendering." "Each line in the drawing is focusable and carries the same label as its list row; choosing one in either selects it in both." "`LinePickerDialog.svelte`: **Show the drawing** (and a way back to the list) — the dialog grows to hold the full view; nothing else about picking changes."
- STYLE-GUIDE §6.6: dialogs keep the header (Title, muted Description, X); "side by side when the dialog's own box is wide (`@container`, never a viewport variant) and stacked when it is not." §5.3: "Never a viewport variant (`sm:`, `md:`, `lg:`) inside a view". §2.4: "Selected row: `.sidebar-row-active` … with `aria-current`"; "Secondary button: `preset-tonal-surface`". §9: real buttons with accessible names, never an interactive inside an interactive, visible focus `outline-2 outline-primary-500 outline-offset-2`, 44px targets (`min-h-11`).
- Absent, never disabled.

## LinePickerDialog.svelte
- Move the list half's inner markup (find row, In use line, the `LineList` scroller) and the reading half's inner markup into two snippets (`{#snippet listSide()}` / `{#snippet readingSide()}` or similar) without changing a word, class, test id or behaviour; the list mode renders them exactly where they are today.
- `let full = $state(false)` (reset to false whenever the dialog opens, in the existing open effect). A header button, before the X, `btn preset-tonal-surface min-h-11` with a Lucide icon (`aria-hidden`): **Show the drawing** in list mode (only when `timeline` is on: a lorebook with no timeline has no dates to draw; absent otherwise), **Show the list** in full mode. It is hidden below the dialog's wide breakpoint (`hidden @min-[42rem]/line-picker:inline-flex`): a phone gets the list either way. Pressing **Show the drawing** loads the navigator with `import("./LineNavigator.svelte")` (kept in `$state.raw`, loaded once) then sets `full = true`; never a static import of `LineNavigator`, `LineDrawing` or `@xyflow/svelte` from the dialog.
- Grown layout in full mode: `Dialog.Content` widens from `max-w-4xl` to `max-w-7xl` and its wide-breakpoint height from `h-[min(90vh,720px)]` to `h-[min(94vh,960px)]` (both keyed on `@min-[42rem]/line-picker:` as today; the narrow `max-h-[calc(100dvh-2rem)]` and the one body scroller stay). The body renders `<Navigator …>` instead of the two halves.
- Props to the navigator: `branches={time.branches}`, `presents={time.presents}`, `spans` (the dialog's state), `calendar`, `lines={linesOf(tree)}`, `selected={reading}`, `inUse={branchId}`, `onselect={(id) => { const line = findLine(tree, id); if (line) pickRow(line) }}`, `list={listSide}`, `panel={readingSide}`.

## LineNavigator.svelte
```ts
interface Props {
	branches: readonly Sockets.Amendments.Branch[]
	presents: Sockets.Lorebooks.BookStoryTime["presents"] | null
	spans: Sockets.Lorebooks.LineSpans.Response | null
	calendar: StoryCalendar | null
	lines: readonly TreeLine[]      // import type { LineNode as TreeLine } from "./lineTree"
	selected: number | null         // the line being read
	inUse: number | null
	onselect: (id: number | null) => void
	list: Snippet
	panel: Snippet
}
```
- `model = $derived(lineColumns(branches, spans?.lines ?? null, presents, calendar))`.
- Root: `<div class="@container/line-navigator h-full min-h-0" bind:clientWidth={width} data-testid="line-navigator">`. `const DRAWING_MIN_PX = 480` with a comment (the width below which the drawing hands over to the list). `wide = width >= DRAWING_MIN_PX`. The drawing (and the Undated group) is **mounted only when `wide`** (`{#if}`, so a phone never mounts the flow); the layout switches with the matching container variant `@min-[30rem]/line-navigator:` (30rem = 480px): wide = a row, the drawing area `min-h-0 min-w-0 flex-1` (the drawing `h-full` plus the Undated group under it), and a side column `w-[24rem] shrink-0 min-h-0 overflow-y-auto` holding `{@render list()}` then `{@render panel()}`; narrow = one column, `{@render list()}` then `{@render panel()}`, natural height (the dialog's body scrolls).
- The Undated group (wide only, when `model.undated.length`): a `ListGroupLabel`-style heading **Undated** (find how other lists head groups: grep `ListGroupLabel`), one muted 12px sentence `Nothing on these lines is dated, so the drawing has no place for them.`, then one row per undated line in the order `model.undated` gives: a `<button type="button" class="min-h-11 …" data-testid="line-undated-row" aria-label={rowLabel(line, { inUse, timeline: true, spell })} aria-current={selected === id ? "true" : undefined}>` showing the name (and the tonal **In use** chip when in use), `sidebar-row-active` when selected, click → `onselect(id)`.
- Pass `selected` to `LineDrawing` as is (a line that is undated is simply not drawn as selected); `inUse`, `calendar`, `lines`, `onselect`, `model`.
- A comment on top states what it is (rule, never history).

## Tests
`lineNavigator.dom.test.svelte.ts` (mount through `LinePickerDialog` with the socket/interest mocks the existing `linePicker.dom.test.svelte.ts` uses, open it, press **Show the drawing**, wait for the dynamic import: `await vi.waitFor(...)`):
- selection shared between list and drawing: clicking a drawing node selects that line in the list (its `line-row` gets `aria-current="true"`) and the reading side names it; clicking a list row marks the matching `line-drawing-node` `aria-current="true"`;
- the hand-over: with the navigator's measured width below 480 there is no `line-drawing` and no Undated group, the list and the reading side are there; at ≥ 480 the drawing is there (control `clientWidth` with a getter on `HTMLElement.prototype` and a stub `ResizeObserver` that can fire its callbacks);
- the Undated group lists exactly the lines with nothing dated (a fixture with one: no fork date, no present, no points), its row selects in both;
- keyboard reaches every line: every line of the tree has exactly one tabbable control across the drawing nodes and the Undated rows (no `tabindex="-1"`), each with the same label as `rowLabel` gives;
- no disabled controls: no `[disabled]`, no `[aria-disabled="true"]` in the dialog;
- the label of a drawing node equals its list row's parts (name, In use, present/forked, sessions).
Stubs the drawing needs in happy-dom (from the worker who built it): `ResizeObserver` (observe/unobserve/disconnect), `DOMMatrixReadOnly` (a class with `m22 = 1`), `HTMLElement.prototype.offsetWidth`/`offsetHeight` (800/600), and a ~50 ms wait after `flushSync` + `tick`; fork edges do not render in happy-dom (no measurement) — do not test edges in the DOM. `vitest.config.ts` silences console output, so assert rather than log.
`linePicker.dom.test.svelte.ts` new cases: **Show the drawing** is there with the timeline on and absent with it off; it opens the navigator and **Show the list** goes back to the two halves; reopening the dialog starts in list mode; a pick made in the full view (choose a line in the drawing, then **Use this date** or **Follow the line's present**) commits exactly as in list mode.

## Done means
Under the lock in one command: `src/lib/client/lorebooks/navigator/lineNavigator.dom.test.svelte.ts src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts src/lib/client/lorebooks/navigator/lineDrawing.test.ts` all green; `tsc` no error in your files; `npx prettier --check` clean on `LineNavigator.svelte`, `lineNavigator.dom.test.svelte.ts` and `LinePickerDialog.svelte` (the existing `linePicker.dom.test.svelte.ts` already fails `--check` on lines you did not write: make yours clean, report the rest). UI strings you may add: exactly **Show the drawing**, **Show the list**, **Undated**, and *Nothing on these lines is dated, so the drawing has no place for them.* — nothing else.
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
