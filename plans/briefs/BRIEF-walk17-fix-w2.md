# BRIEF walk17-fix-w2 — the line picker dialog and its workspace hosts — 2026-11-20

Supervisor: walk17-fix (`plans/briefs/BRIEF-walk17-fix.md`). App repo `/home/jody/github/serene-pub`. You are a lane-worker: you type; the supervisor decides. Return your report as your final message (under 450 words); do not write a report file.

## Goal
Six fixes from browser walk 17 in the line picker dialog (workspace use) and its hosts. Fixes only: no new behaviour, setting, name or copy beyond what each item states.

## Files owned (the only files you may edit)
- `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte`
- `src/lib/client/lorebooks/navigator/extendLine.ts`, `extendLine.test.ts`
- `src/lib/client/lorebooks/navigator/lineHosts.dom.test.svelte.ts`
- `src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts` (only if a test there must follow item 1's new read)
- `src/lib/client/lorebooks/time/BranchChip.svelte`
- `src/lib/client/lorebooks/BookSettings.svelte`
- Tests under `src/lib/client/components/sessionForms/` **only** if one breaks because of item 1's new read (adjust it to ignore that read, as the existing forwards test ignores `lorebooks:lineSpans`); say which.

Another worker edits `lineDrawing.ts`, `lineDrawing.test.ts`, `LineDrawing.svelte`, `LineNode.svelte`, `lineNavigator.dom.test.svelte.ts` at the same time: never touch those.

## Items

### 1. (Defect 1, the most important) Presents stale until reload
Symptom: new dated lorebook, add history entries, fork, Open lines without reloading: every line says *Nothing on this line is dated yet, and no clock is set on it.* and Extend refuses *…so it has no end to extend.* Right after a reload.
Root cause (supervisor): the dialog reads each line's present from `time.presents` (`LinePickerDialog.svelte` ~191–198, `followedOf`; `extendLine`'s `present`). In the workspace `time` is `openBookTime`, filled by `LorebooksWorkspace.svelte` asking `lorebooks:storyTime` once per book open (~2035) and applying the family's replies (~2556–2566). The server sends that family only as the reply to `lorebooks:storyTime` / `setCalendar` / `setClock` (`src/lib/server/sockets/lorebookStoryTime.ts`); writing history entries or forking a line never re-sends it, so `presents` keeps the book-open snapshot (main null, a new fork absent). `lorebooks:lineSpans` is already asked on open (~116–131) and is current.
Fix (one place, no second listener — Sockets ruling: "one domain context per event family … is the only listener"): the dialog **asks** `lorebooks:storyTime` for its `lorebookId` on open, in the same `$effect` that asks the spans (`socket.emit("lorebooks:storyTime", { lorebookId: id })` beside `askSpans(id)`). Its reply reaches `time` through the host's existing listener (the workspace's `openBookTime.apply`; on the session side `BookTime.listen`). Do **not** declare an interest for `lorebooks:storyTime` in the dialog, and do not touch `bookTime.svelte.ts` or `LorebooksWorkspace.svelte`. Update the file's header comment (~13–15) to say the presents are asked on open too.
Test (dom, `lineHosts.dom.test.svelte.ts`, must fail before the fix): `openBookTime` holds stale presents (`{ main: null, branches: [] }`), the workspace's listener is registered as the workspace registers it (`listeners.set(interestKey("lorebooks:storyTime", BOOK), openBookTime.apply)` or the harness's equivalent); open the dialog from a host without any reload; assert one `lorebooks:storyTime` `{ lorebookId: BOOK }` was emitted; feed the listener a reply carrying the current presents; assert `[data-testid="line-present"]` reads *The line's present is ‹date›.* (spelled with `formatDate`). Existing tests that assert an exact list of emitted events must ignore this read the way they ignore `lorebooks:lineSpans`.

### 3. (Defect 3) Backward Extend to the line's first day
Symptom: a date equal to main's first dated day says *‹date› is already inside this line, between ‹same date› and ‹present›.*
Root cause: `extendLine.ts` ~60–65 treats `byDay(date, first) === 0` as "inside".
Fix: before that branch, when `first` and `byDay(date, first) === 0`: `{ kind: "none", reason: \`${spell(date)} is already this line's first day.\` }` (exact words, ★ lead's proposal: *‹date› is already this line's first day.*). Test in `extendLine.test.ts` (incl. a timed date on that day).

### 5. (Defect 5) Focus after Extend
Symptom: after a successful Extend focus drops to the page body.
Root cause: `extend()` (~408–474) clears `extendDate` and bumps `opens`, which remounts the Extend `StoryDateField` (`{#key opens}` ~888) and removes the **Extend** button that held focus (`extendResult` is null with no date).
Fix: after either successful Extend, `await tick()` and focus the Extend date field's first input (bind the Extend `<fieldset>` and `querySelector("input")`; the Year input is first). The status sentence stays `role="status"` and is not focused. Dom test in `lineHosts.dom.test.svelte.ts` for forwards and backwards: `document.activeElement` is an `INPUT` inside `[data-testid="line-extend"]` (booleans/strings to `expect`).

### 6. (Defect 6) `derived_inert` console warnings
Symptom: Svelte's `derived_inert` warning after **Read this line** from Book settings and on Escape-close.
Hypothesis (supervisor; verify, do not assume): `BookSettings.svelte` ~642 mounts the dialog under `{#if linesOpen}`, so `onclose` (`linesOpen = false`) destroys the dialog in the same flush that closes it; the dialog machine's close work (restoring focus to `finalFocusEl`, run after the flush) then reads the Skeleton Dialog root's `$derived` props (`node_modules/@skeletonlabs/skeleton-svelte/dist/components/dialog/anatomy/root.svelte` ~14) after teardown. `BranchChip.svelte` keeps its dialog mounted from the first **Open lines** on (`linesMounted`) and only sets `open` false.
Steps: (a) first write a dom test in `lineHosts.dom.test.svelte.ts` that spies `console.warn` and records whether any message contains `derived_inert`, for Book settings → Read this line, Book settings → Escape, and the line chip → Escape; let timers/frames run (`await tick()`, `await new Promise(r => setTimeout(r, 50))`). Confirm it fails before the fix. (b) Remove the cause, not the warning: if the hypothesis holds, Book settings mounts the dialog from the first Open lines on, as the chip does, and lets `open` go false (keep `finalFocus`). If the warning comes from elsewhere (e.g. a `$derived` inside `LinePickerDialog.svelte` read after teardown), fix that cause inside your files and state file:line. If the test cannot reproduce the warning in happy-dom, say so plainly, keep the test only if it is meaningful, and report the reading that leads to the cause.

### 7b. (Defect 7b, a11y) The chip's popover has no accessible name
`BranchChip.svelte` `Popover.Content` (~210) renders an unnamed dialog. Fix: `aria-label={label}` (★ proposed: the chip's own visible label). A small dom check is welcome.

### 9. (Defect 10) "main" → "Main" in words a person reads
Canon: **Main**. Only shown text; no identifier, event, data attribute or test id renamed.
- `BranchChip.svelte`: the chip's visible label (`label` ~85) → `"Main"`, but keep `data-lore-branch` carrying the old value (`data-lore-branch={current?.name ?? "main"}`) since it is an attribute, not text; `leftFrom` (~113) → `"Main"` (it feeds *from ‹line›…* and the delete confirmation); *Compare ‹line› with main* (~356) → *with Main*; the doc comment (~19–22) says the chip shows "Main" (keep that "main" is refused as a name).
- `BookSettings.svelte`: *Reading ‹line›* fallback (~464) → `"Main"`.
- Update any test that asserts the old visible word to the canon word; add one dom assertion in `lineHosts.dom.test.svelte.ts` that the chip reads *Main* on main and Book settings reads *Reading Main*.
Do not change `bookTime.svelte.ts`'s `lineName` or `bookReadout.ts` (other lanes' words; the supervisor reports them).

## Rules (quoted from CLAUDE.md, the lane brief and `plans/briefs/BRIEF-r4-common.md`)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)
- New files with Write; changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No migration, no SDK change, no build, no npm install.
- Sockets: one domain context per event family is the only listener and the only place that toasts; views register listeners for local state and never call `toaster`. `socket.off(event)` with no handler removes every listener app-wide: always pass the handler.
- Comments state the rule, never the history (the conformance ratchet rejects "no longer", "used to", "previously", "now" — careful: the existing status sentence *‹line›'s present is now ‹date›.* is copy, leave it).
- Views never toast; absent, never disabled; no raw id or raw error to a person. No other product's name. It is a session, never a chat. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`.
- Never hand a DOM node to `expect` (a failing assert on a happy-dom element has OOM-killed VS Code): booleans and strings.
- Do what is asked at the size asked; findings go under **Noticed, not done**. Stop and report (do not decide) if you need a new user-visible word beyond the ones above, a file outside **Files owned**, or a behaviour this brief does not state.

## Tests (Done means)
Under the shared lock, paths first, never `-u`, never pipe into `head`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/client/lorebooks/navigator src/lib/client/lorebooks/time src/lib/client/components/sessionForms --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk17-fix-w2-<n>.log 2>&1"`
Also the four BookSettings dom tests (`src/lib/client/lorebooks/providedBooks.dom.test.svelte.ts`, `bookSettingsAdvanced.dom.test.svelte.ts`, `time/timelineCard.dom.test.svelte.ts`, `editHistory/clearEditHistory.dom.test.svelte.ts`). Green, except failures in the other worker's files (name them, do not touch). Then `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — paste its tail. `npx prettier --check` on your files.

## Report
Changed files; per item the root cause as you confirmed it (file:line) and the fix; tests with counts and log paths; whether item 6's test reproduced the warning before the fix; anything you could not do and why; Noticed, not done.
