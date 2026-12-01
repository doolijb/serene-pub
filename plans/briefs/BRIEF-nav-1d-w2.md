# BRIEF nav-1d-w2 — the line chip and Book settings open the line picker — 2026-11-20

Worker for lane nav-1d (supervisor writes the report). App repo `/home/jody/github/serene-pub`. Client only.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
The lorebook workspace's line chip (`BranchChip.svelte`) lists every line in a flat menu. Replace that list with one button that opens the line picker dialog (`LinePickerDialog`) in its workspace use, keep every write the chip has (Fork, Compare, Rename, Delete), and give Book settings one **Open lines** button that opens the same dialog.

## Files owned (the only files you may edit)
- `src/lib/client/lorebooks/time/BranchChip.svelte`
- `src/lib/client/lorebooks/BookSettings.svelte`

Another worker is, at the same time, adding to `navigator/LinePickerDialog.svelte` the prop `opensFrom?: "session" | "workspace"` (default `"session"`) and the workspace use. Do not edit that file or any other. Until that worker lands, `tsc`/`check` may flag `opensFrom` as unknown: that one error is expected; anything else is yours.

## The dialog's contract (as you mount it)
```svelte
<LinePickerDialog
  open={linesOpen}
  opensFrom="workspace"
  {lorebookId}
  time={openBookTime}          // the workspace's singleton, `./time/bookTime.svelte` (from BranchChip: `./bookTime.svelte`)
  timeline={timeline.value}     // `bookTimeline()` from `bookData.svelte`, read at init, `.value` in markup
  branchId={/* the line being read, null = main */}
  clock={null}
  onpick={(choice) => /* switch the workspace to choice.branchId */}
  onclose={() => (linesOpen = false)}
  finalFocus={() => /* the button that opened it, or null */}
/>
```
Never pass `readOnly` (every reader, share recipients included, switches lines). In the workspace use the dialog's one switching verb (**Read this line**) calls `onpick({ branchId, clock: null })` then `onclose()`; Extend (owner only) is inside the dialog and none of your business.

## 1. `BranchChip.svelte`
Read it whole first (442 lines). Today the popover holds, in order: the heading *Lines of this story* and its paragraph; the flat list `<ul role="menu">` (~215–365) — a **main** row, and for each branch a row that switches (`onSwitch(b.id)`), its fork sentence `forkedAt(b)`, and, unless `readOnly`, a Rename icon button (inline input 238–255) and a Delete icon button (confirmation 256–301); then `<hr>`, **Compare ‹line› with main**, and **Fork ‹line›**.
Change it to:
- Heading and paragraph: unchanged.
- In place of the `<ul>`: one full-width button shaped as Compare is (`btn btn-sm preset-tonal-surface w-full justify-start`, `GitBranch` icon), label **Open lines**, `data-lore-open-lines`. It closes the popover (`open = false`, `reset()`) and opens the dialog (`linesOpen = true`). Choosing a line in the dialog calls exactly what the flat list called: `onSwitch(choice.branchId ?? undefined)` (main is `undefined`).
- For the line being read, only when it is a branch (`current` not null; absent on main, as the row was): its fork sentence `forkedAt(current)` (`text-surface-600-400 text-meta`), then, unless `readOnly`:
  - **Rename ‹label›** (`PenLine` icon) and **Delete ‹label›** (`Trash2` icon; `preset-tonal-error`), each a full-width button shaped as Compare. `title`/`aria-label` not needed beyond the visible words.
  - Pressing Rename shows the row's same inline input (`aria-label="New name for ‹name›"`, Enter submits, the check button `aria-label="Rename this line"`) and calls the existing `rename(current.id)` (`amendments:renameBranch`).
  - Pressing Delete shows the row's same confirmation (*Deleting ‹name› …* from `deleteLineWarning(...)` with the same arguments, then **Delete ‹name›** and **Cancel**) and calls the existing `remove(current.id)` (`amendments:deleteBranch`, then back to main).
  - Same state variables (`renaming`, `renameTo`, `confirmingDelete`), same events, same `reset()`.
- `<hr>`, Compare and Fork: unchanged.
- Mount the dialog after `</Popover>` (a sibling, so closing the popover never unmounts it). `finalFocus`: return the chip's trigger button (e.g. a `bind:this` wrapper around the trigger and `querySelector("button")`, or whatever Skeleton's `Popover.Trigger` allows); null if not found.
- `useTypedSocket`, `notify` (the existing fork success toast) and the `amendments:fork:error` listener stay exactly as they are. Update the component's doc comment only where it describes the flat list. Keep `data-lore-branch` on the trigger (an SSR test reads it).

## 2. `BookSettings.svelte`
- Add one card, placed straight after the `{#if readOnly} … {:else} … {/if}` block (so it shows for the read-only primer row too) and before *What this book holds*: `<section class="card preset-filled-surface-100-900 space-y-3 p-3" data-book-settings-lines>` rendering the existing `behaviour` snippet with label `Lines`, value `Reading ‹branchName ?? "main"›`, explain `Open lines to see every line of this story, by fork and date, and choose the one to read.`, action `{ label: "Open lines", run: () => (linesOpen = true) }`.
- Mount the dialog once at the end of the markup, `branchId={branchId}`; `onpick` switches the workspace through the route singleton: `loreRoute.navigate({ type: "setBranch", branch: choice.branchId ?? undefined })` (`import { loreRoute } from "./loreRoute.svelte"`) — exactly what the line chip's switch does in `LorebooksWorkspace.svelte` (~2966). No new prop on `BookSettings`, no setting stored.
- Nothing else in the file changes.

## Rules (verbatim from the lane's contract)
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You have no reason to build.)
- Changes to existing files with the Edit tool only: no `sed -i`, no `cat >>`, no heredoc appends, no python or scripted rewrites, no `prettier --write` (not even into a scratch file). No git command that changes the index or working tree. No migration, no SDK or server change, no build, no npm install.
- Comments state the rule, never history: the conformance ratchet rejects "no longer", "used to", "previously", "was once", "the first version", "deliberately not". It is a session, never a chat. No other product's name.
- Absent, never disabled. Views never toast (the existing fork success `notify` stays; add none). `socket.off(event)` always with its handler.
- Read line ranges, not whole large files. Any new name or copy beyond this brief: stop and ask in your report.

## Tests (shared lock; paths first; never `-u`; never pipe into `head`)
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/client/lorebooks/time/momentBar.ssr.test.ts src/lib/client/lorebooks/time/deleteLine.test.ts src/lib/client/lorebooks/bookSettingsAdvanced.dom.test.svelte.ts src/lib/client/lorebooks/providedBooks.dom.test.svelte.ts src/lib/client/lorebooks/time/timelineCard.dom.test.svelte.ts src/lib/client/lorebooks/editHistory/clearEditHistory.dom.test.svelte.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1d-w2-<n>.log 2>&1"
```
The lock is shared with other lanes; a run may wait. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in `pipelines/routines`, `runTurn.ts` or `wiring.test.ts` belong to another lane). `npm run check`, reading only lines that name your two files. `npx prettier --check` on your two files.

## Done
The six test files green (an existing test that asserted the flat list: report it with the assertion, don't delete it); tsc and check clean for your files apart from the expected `opensFrom` error if the other worker has not landed. Report (final message, under 400 words): files changed; tests with counts and log paths; every label and sentence you added or removed (as written); any rule you could not follow; anything noticed and not done.
