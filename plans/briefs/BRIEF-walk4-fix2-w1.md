# BRIEF walk4-fix2-w1 — PanelSplit: one mount point for the detail — 2026-11-18

Worker for lane `walk4-fix2` (supervisor reads your report). Repo: `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs no `sdk:build` at all, and no `npm run build`.)

## Goal

`src/lib/client/components/panels/PanelSplit.svelte` renders its `detail` snippet in a different `{#if}` branch per mode: desk at ~line 265 (inside the grid's detail pane), compact at ~line 282 (`{:else if hasDetail}`). When the shell crosses 900px (`ViewModeTracker` flips `mode` between `compact` and `desk`, e.g. the dock at 400px ↔ the sheet), the open detail is destroyed and re-created and every unsaved edit in it is lost (seen: the Edit session form's pending line pick).

Rule (lead's ruling): **the detail has one mount point in both layouts; the layouts differ by CSS / container classes, not by which `{#if}` branch holds the snippet.**

Suggested shape (verify, then decide; name your choice in the report):
- One outer element in both modes: desk `grid min-h-0 flex-1` with the `grid-template-columns` style; compact `flex min-h-0 flex-1 flex-col` (no style). Same element, classes/style toggled by `mode`.
- List pane: rendered when `mode === "desk" || !hasDetail` (compact still shows one pane at a time, exactly as today). Keep both kinds (`sections` / list) and their current classes per mode: desk sections `flex min-h-0 overflow-y-auto` + `data-panel-split-sections`; compact sections `flex min-h-0 flex-1 flex-col overflow-y-auto` + `data-panel-split-sections`; desk list `{listPaneClass} @container/list` + (`panel-edge border-r` unless `fills`) + `data-panel-split-fills`; compact list `{listPaneClass} @container/list flex-1`, `listBody(false)`.
- Detail pane: one element `{paneClass} @container/detail` (+ `flex-1` in compact), present when `mode === "desk" ? !fills : hasDetail`. Inside it one `{#if hasDetail}` holding the ONE `{@render detail()}`, its wrapper's classes chosen by mode: desk `mx-4 mt-4 flex min-h-0 w-[calc(100%-2rem)] max-w-[1120px] flex-1 flex-col self-center {detailEndSpace}`; compact `mx-4 mt-4 flex min-h-0 flex-1 flex-col {detailEndSpace}`. The `{:else if empty}` / empty-message branches stay (they only ever show at desk).
- Make sure the conditions wrapping the detail stay truthy across a mode flip while `hasDetail` is true, so Svelte keeps the same block instance (no `{#key}`, no branch whose condition mentions `mode` in a way that changes when the detail is open).
- Keep every existing class the ssr tests assert (`panelSplit.ssr.test.ts`, `sectionList.ssr.test.ts`): read them first; they must stay green unmodified unless an assertion is about the old compact markup having no outer wrapper — if you must change an assertion, say which and why.
- Update the header comment to state the rule (one mount point for the detail; the modes differ by classes). Comments state the rule, never history (no "no longer", "used to", "previously", "now").

If you find the two layouts truly need different DOM parents (focus trap, portal, a caller relying on the compact panes being direct children of its own element), STOP: report the constraint with file and line. Do not work around it by saving and restoring form state.

## Files owned
- `src/lib/client/components/panels/PanelSplit.svelte`
- a new dom test `src/lib/client/components/panels/panelSplitMode.dom.test.svelte.ts` (and, if needed, a tiny fixture component `src/lib/client/components/panels/PanelSplitModeFixture.svelte`)
- `src/lib/client/components/panels/panelSplit.ssr.test.ts` only if an assertion must follow the new outer wrapper (say so)

## Files readable
Everything. Callers of `PanelSplit` (read, never edit): `admin/AdminView.svelte`, `lorebooks/LorebooksWorkspace.svelte`, `components/connections/ConnectionIndexView.svelte`, `components/connections/ModelsListView.svelte`, `components/sidebars/{Apps,Models,Characters,Sampling,Tags,Loadouts,Users,Sessions,Settings,Conversations,Help,Connections}Sidebar.svelte`, `components/library/{LibraryDetail,LibraryView}.svelte`, `components/panels/SectionSplitFixture.svelte`. For each, check the parent of `<PanelSplit>` is a flex column that gives it height (the desk grid already relies on `min-h-0 flex-1`), so the compact outer wrapper lays out like the old direct children. List any caller that looks at risk.

Patterns for dom tests: look at existing `*.dom.test.svelte.ts` files in `src/lib/client/components` (e.g. `grep -l "mount(" src/lib/client/components/**/*.dom.test*.ts`) and copy their setup (happy-dom, `mount`/`flushSync`/`unmount` from `svelte`, `$state` in a `.svelte.ts` test for the props).

## The test (must fail on today's code, pass after)
Mount `PanelSplit` (through a fixture if snippets are easier that way) with `mode` held in `$state`, `hasDetail: true`, and a **stateful detail**: e.g. a fixture child component that holds a `$state` counter or an `<input>` whose typed value is not bound to anything outside, plus a module-level mount counter incremented in the child's script. Flip `mode` desk → compact → desk with `flushSync()`; assert the child mounted once, the same DOM node is still in the document (`toBe` the node captured before the flip), and its local state survived. Cover both `kind="list"` and `kind="sections"`. Also assert compact with `hasDetail: false` still shows the list and no detail, and desk with nothing open still shows the empty message. Run it once against the unmodified file first and note in your report that it failed.

⚠ A failing `assert` on a happy-dom element has OOM-killed VS Code: assert on booleans/strings/counts (`expect(a === b).toBe(true)`, `textContent`), never `expect(element).toBe(...)` with a big diff.

## Rules quoted for you
- Exact-string edits only (the Edit tool). Never `sed -i`, never a Python or scripted rewrite of a file, never `prettier --write`, never pipe prettier output into a file.
- Never `git checkout` / `restore` / `stash`. Never `kill -9`.
- Stay out of `src/lib/server/db/`. No new user-visible name, setting or copy.
- `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`.
- Tests only under the shared lock, from the app root, always with at least one path, never piped into `head`:
  `cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk4-fix2-w1-<n>.log 2>&1"` then read the log.
- Typecheck only if needed: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (the supervisor runs it anyway).

## Done means
Green under the lock: `src/lib/client/components/panels` (all of it). Report: the shape you chose, the test (and that it failed before), every caller with "looks fine" / "at risk because …" for the browser walk, files changed, any rule you broke.
