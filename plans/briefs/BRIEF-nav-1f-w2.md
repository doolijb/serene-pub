# BRIEF nav-1f-w2 — the Memory drawing: where it opens (fold, cast workspace, line picker) — 2026-11-20

Worker for lane nav-1f (supervisor: nav-1f). App repo `/home/jody/github/serene-pub`. Absolute paths. Line numbers drift: find every symbol by name.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` at all in this task.)

## Goal
A cast member's **Memory** fold gets a button that opens the line picker dialog (in its workspace form) with the line navigator's drawing shown and the cast member's Memory drawn on it. Owner rulings (quoted): cm-1 — "the fold shows only with **Show advanced controls** on and a timeline lorebook"; the one writer of a Memory is `amendments:update { memory }`. Lane brief, correction 1: "For the opened member the overlay draws the fold's own `memory` prop and saves to that same version through the fold's `onSave` (never its own emit: `updateCastAmendment`'s `requestId` keeps the central toast quiet). Only the *other* members use "in force at the reading": `castVersionAt` over `castAmendmentsFor`, with the base version's Memory from `castRows[].baseMemory`." Correction 3: "The fold sits inside `{#key castSelected.key}`; the dialog mounts in `CastWorkspace` outside that key, `finalFocus` to the fold's button when it still exists. **Read this line** from here switches the workspace's line through `loreRoute.navigate({type:"setBranch"})` as Book settings does. **Extend** is absent in the cast view." Correction 4: "one cast prop on `LinePickerDialog` that opens through `showDrawing()` and renders the side list in its non-drawing branch (below `canDraw` the navigator is not mounted)." Owner NV3 (2026-11-20): where the body is = "The present of the line the workspace is reading".

The pure module is written: `src/lib/shared/lorebooks/castMemoryBands.ts` (read it; do NOT edit it). Its types `MemoryMember`, `MemoryDrawingIn`, `MemoryDrawing`, `MemoryReading` are your contract.

## Files owned (only these)
- `src/lib/client/lorebooks/time/CastMemory.svelte` (the button and its prop only)
- `src/lib/client/lorebooks/CastWorkspace.svelte` (the dialog's mount, the shared save, the members' Memories, the prop it passes to the fold)
- `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte` (the one prop and what it does, below)
- `src/lib/client/lorebooks/time/castMemory.dom.test.svelte.ts` (add tests; keep every existing test unchanged)

A peer worker (w1) writes at the same time `navigator/CastMemoryOverlay.svelte`, `navigator/LineNavigator.svelte`, `navigator/LineDrawing.svelte`, `castMemoryBands.test.ts`, `navigator/castMemoryOverlay.dom.test.svelte.ts`: never touch those. w1 gives `LineNavigator` the prop `memoryDrawing?: MemoryDrawing | null`, and `CastMemoryOverlay` this list part (use exactly these props):
```svelte
<CastMemoryOverlay part="list" branches={…LineBranch[]} drawing={…MemoryDrawing} calendar={…} lineName={(id) => string} />
```
(optional list props `toggles`, `drawn`, `ontoggle`, `chosen`, `onchoose`, `refusal` — leave them out in the dialog's list view). Its root is `data-testid="memory-drawing-list"`, rows `data-testid="memory-row"`. If w1's files are not there yet when you test, write your tests anyway and report which wait on w1.

## Files readable
`castMemoryBands.ts`, `castMemory.ts`; `cast/castVersions.ts` (`castVersions`, `castVersionAt`), `cast/castSave.ts` (`updateCastAmendment`), `castPool.ts`; `BookSettings.svelte` (its `LinePickerDialog` mount: copy its shape); `loreRoute.svelte.ts`; `navigator/linePicker.dom.test.svelte.ts`, `navigator/lineHosts.dom.test.svelte.ts` (how the dialog is opened in tests); `time/bookTime.svelte.ts` READ ONLY (another lane may edit it). STYLE-GUIDE §6.6 (the line picker paragraph).

## 1. `CastMemory.svelte`
New optional prop `onShowOnLines?: () => void` (doc: opens the lines dialog with this Memory drawn; absent, no button). When given, a tonal `btn btn-sm preset-tonal-surface min-h-11` button right after the not-in-force sentence, before the fieldsets: `Icons.GitBranch` (size 15, `aria-hidden`) and the words **Show on the lines**, `data-cast-memory-lines`, `type="button"`. Shown for a reader too (seeing is allowed; only saving is not). Mark it `<!-- 🚧 ★ Provisional copy: the owner has not seen this label. -->`. Nothing else in the fold changes.

## 2. `CastWorkspace.svelte`
- Pull the fold's inline `onSave` (the `updateCastAmendment(socket, { lorebookId, id: castSelected!.versionId!, subject: "cast", memory })` call) into one function, e.g. `saveShownMemory(memory: Partial<CastMemoryValue>)`, and use it for the fold's `onSave` AND the drawing: one save door.
- `let memoryLinesOpen = $state(false)` and `let memoryLinesMounted = $state(false)`; the fold gets `onShowOnLines={() => { memoryLinesMounted = true; memoryLinesOpen = true }}`.
- A `$derived.by` `memoryDrawing: MemoryDrawingIn | null` — null without `selectedMember` or `castSelected`; else:
  - `opened`: `{ castId: selectedMember.id, name: selectedMember.name, memory: memoryShown }` (the fold's own `memory` prop value);
  - `others`: for each of `allMembers` other than the selected one: `row = castRows.find(r => r.id === m.id)`, `rows = castAmendmentsFor?.(m.id) ?? []`, `versions = castVersions({ baseVersionId: row?.baseVersionId ?? null, rows, line }).versions`, `node = castVersionAt({ versions, rows, line, moment: null, shownVersionId: row?.castVersionId ?? null })`; its Memory is `row?.baseMemory ?? EMPTY_MEMORY` when `node.kind === "beginning"`, else `node.row?.memory ?? EMPTY_MEMORY`; keep only members whose Memory has `remembersAsOf` or `nothingBefore`; `name: m.name`. (moment null is the version in force at the present of the line being read, as `castInForceNow` reads it.)
  - `onSave`: `readOnly ? undefined : saveShownMemory` (a shared or provided lorebook draws, never saves).
- Mount, after the root `data-lore-section="cast"` div (outside every `{#key}`), shaped as Book settings' mount:
  `{#if memoryLinesMounted}<LinePickerDialog open={memoryLinesOpen} opensFrom="workspace" {lorebookId} time={openBookTime} timeline={book.timelineEnabled} branchId={line.branchId} clock={null} memoryDrawing={memoryLinesOpen ? memoryDrawing : null} finalFocus={…the fold's [data-cast-memory-lines] button, or null when gone…} onpick={(choice) => loreRoute.navigate({ type: "setBranch", branch: choice.branchId ?? undefined })} onclose={() => (memoryLinesOpen = false)} />{/if}`
  For `finalFocus` prefer an element ref of this component's own root over a document-wide query.

## 3. `LinePickerDialog.svelte`
- New optional prop `memoryDrawing?: MemoryDrawingIn | null` (default null; doc: the cast workspace's Memory drawing, opened from a Memory fold; the drawing is shown at open and Extend is absent).
- `memoryReading = $derived({ branchId, present: followedOf(branchId) })` — the committed `branchId` (the line the workspace reads), never the row being looked at.
- In the on-open effect, after the resets (which set `full = false`): when `memoryDrawing` is set, `void showDrawing()`.
- `canExtend` gains `&& !memoryDrawing`.
- The `<Navigator …>` mount gains `memoryDrawing={memoryDrawing ? { ...memoryDrawing, reading: memoryReading } : null}`.
- The non-drawing branch (the list view, and whenever the window is too narrow): when `memoryDrawing` is set, render `<CastMemoryOverlay part="list" branches={time.branches} drawing={{ ...memoryDrawing, reading: memoryReading }} {calendar} lineName={(id) => findLine(tree, id)?.name ?? "Main"} />` at the top of the `line-reading` section, before `{@render readingFor()}`. Import `CastMemoryOverlay` statically.
- Nothing else changes: title, description, verbs, the session paths.

## 4. Tests (add to `time/castMemory.dom.test.svelte.ts`, in a new `describe("Show on the lines", …)`)
- the button is absent with advanced controls off, and with the lorebook's timeline off (follow the file's existing fold-absent cases);
- pressing **Show on the lines** opens the dialog (`line-picker-dialog`) titled **Lines of this story**, and its `memory-drawing-list` holds the opened member's row (`memory-row` with the member's name; needs w1's component);
- Extend is absent in that dialog for the owner (`line-extend` absent), while Book settings' own dialog still has it (only if that case is cheap with this file's fixture; else skip it and say so);
- another member whose version in force has a Memory is listed (a second `memory-row`); a member with none is not;
- a reader (read-only lorebook): the button shows and the dialog opens, and `memory-handle-end` is absent (only if the drawing mounts in this fixture; else say so).
Mock nothing new beyond what the file mocks.

## Rules (quoted from the lane's sources)
- New files with Write; changes to existing files with the Edit tool only (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No migration, no SDK change, no build, no npm install.
- "Comments state the rule, never the history (the conformance ratchet rejects "no longer", "used to", "now")." Do not write "now", "previously", "used to", "no longer" in comments.
- No other product's name. Views never toast. Absent, never disabled. No raw id or raw error text to a person. No possessive built from a line or character name. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `socket.off(event)` always with its handler. `$state(new Set())` is not reactive on mutation.
- "Members never see model plumbing" (not touched here). "It is a session, never a chat."
- Tests under the shared lock, paths first, never `-u`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1f-w2-<n>.log 2>&1"`
  Never pipe vitest into `head`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in w1's files: name them, don't fix them).

## Stop and ask (in your report; stop that part)
A name not in this brief; a file outside Files owned; a datum the client does not already hold; a member with several versions in force on different lines at one reading.

## Done means
Green: `src/lib/client/lorebooks/time/castMemory.dom.test.svelte.ts`, `src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts`, `src/lib/client/lorebooks/navigator/lineHosts.dom.test.svelte.ts`; your files clean in `tsc`. Report (under 400 words) in your final message: changed files, each test file with its count and log path, `tsc` result, any rule you broke, anything you could not do or that waits on w1.
