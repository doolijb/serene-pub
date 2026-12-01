# BRIEF walk18-fix-w1 — list rebuild, possessive, flow keys, "Main" — 2026-11-20

Worker brief from the walk18-fix supervisor. App repo `/home/jody/github/serene-pub` only. Report in your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Four small fixes in the lorebook line picker and its neighbours (walk 18 defects 1, 2, 4; walk 17 defect 10). Fixes only: no new behaviour, name, setting or copy beyond what each item states. Each fix starts from the root cause; state it in your report with file:line.

## Files owned (the only files you may edit)
- `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte`, `navigator/LineList.svelte`, `navigator/LineDrawing.svelte`
- `src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts`, `navigator/lineNavigator.dom.test.svelte.ts`, `navigator/extendLine.test.ts` (only if a text assertion needs it)
- `src/lib/client/lorebooks/navigator/lineHosts.dom.test.svelte.ts` — **only** the one assertion at ~591 (`Main's present is now …`). Another worker edits this file after you; touch nothing else in it.
- `src/lib/client/lorebooks/time/CompareLines.svelte`, `time/compareLines.dom.test.ts`
- `src/lib/client/lorebooks/time/bookTime.svelte.ts`
- `src/lib/client/lorebooks/bookReadout.ts`, `src/lib/client/lorebooks/bookReadout.test.ts`
- Test files under `src/lib/client/lorebooks/` whose assertion fails **only** because `openBookTime.lineName(null)` now returns `"Main"` (item 4): change that expected text and nothing else; list each in your report.

## Files readable
Anything. **Never edit** (another lane, cal-1, is live in them): `time/LeapRuleRows.svelte`, `time/StoryCalendarEditor.svelte`, `time/StoryClockEditor.svelte`, `src/lib/shared/lorebooks/leapRule.ts`, the prompt layouts, `components/sessionPage/requests/storyClock.ts`, `docs/lorebook-time.md`, `docs/context-templates.md`, `NOMENCLATURE.md`, `STYLE-GUIDE.md`, anything in `../serene-pub-sdk`. Also never edit `BranchChip.svelte`, `MomentBar.svelte`, `BookSettings.svelte`, `LorebooksWorkspace.svelte`, `components/inputs/**` (other workers).

## Items

### 1. A fork made in this page is missing from the open-lines list (walk 18 defect 1)
Walk: read the line "Rider lives" (a fork of Main), Fork it as "Grandchild", Open lines: the filter says "Filter 3 lines" but two rows show, and Rider lives has no expand state. Grandchild appears only after typing in the filter.

What the supervisor found (verify, do not trust): `LinePickerDialog.svelte` ~675–690 renders `<LineList>` inside `{#key query.trim()}` with `expanded={filtering ? … : chainValuesTo(tree, branchId)}`. `LineList.svelte` passes `expanded` to Skeleton's TreeView as `defaultExpandedValue` (~103), which is read once at mount. While the filter is empty the list is never remounted, so a line that becomes a parent after the list mounted is not in the open set; typing in the filter remounts it (the key changes) with a fresh open set. The dialog stays mounted between opens (hosts keep it mounted from the first Open lines on), so reopening does not help either.

The list's present rule for what starts open: the line in use and every line above it (`chainValuesTo(tree, branchId)`, which includes the line itself); while filtering, every line.

Do:
1. **First** write the dom test in `linePicker.dom.test.svelte.ts` and run it to see it **fail** before any fix: mount the dialog open (follow the file's existing setup) with Main → Rider lives, the line in use Rider lives; then give `time.branches` a child of Rider lives (Grandchild, `forkedFromBranchId` = Rider lives' id) the way the host's listener would; assert the Grandchild row is shown and the Rider lives row is expanded (`aria-expanded="true"` on its branch control, or whatever the Tree View exposes — say which). Record the failure message.
2. Find the cause with that test. If it is the open set read only at mount, fix it at the source in the smallest way: rebuild the list when the set of lines changes, the same way the filter does (e.g. key it on the lines' ids as well as the query — never on presents or points, which change often). If the cause is something else (e.g. the Tree View's node context for a row that turns from leaf to branch), fix that instead and say so.
3. The test passes; the rest of the file still passes.

### 2. Possessive (walk 18 defect 2)
No sentence builds "‹name›'s": a name ending in *s* reads wrong, and names are a person's free text. The supervisor found one sentence in the owned files: `LinePickerDialog.svelte` ~426
`extended = \`${readingLine.name}'s present is now ${spell(extendDate)}.\``
→ ★ (proposed, provisional) `The present of ${readingLine.name} is now ${spell(extendDate)}.`
Grep the owned source files again for any other `'s` appended to a line name (`}'s`, `)'s`, `+ "'s"`) and report what you find (do not change ones outside owned files). Update the assertions that expect the old sentence (`lineHosts.dom.test.svelte.ts` ~591 only, and any in `linePicker.dom.test.svelte.ts`).

### 3. `[svelte-put/shortcut] Trigger should have either key or code` (walk 18 defect 4)
Cause (supervisor, verify): `navigator/LineDrawing.svelte` ~234–237 passes `deleteKey={null} selectionKey={null} multiSelectionKey={null} panActivationKey={null}` to `SvelteFlow`. In `node_modules/@xyflow/svelte/dist/lib/components/KeyHandler/KeyHandler.svelte`, `getShortcutTrigger` turns a `null` key into a trigger `{ key: '' }`, and `@svelte-put/shortcut` (`src/shortcut.js` ~140) warns on every keydown/keyup for a trigger with neither key nor code: four warnings per key press while a drawing is mounted. An empty array of keys produces no trigger at all (`Array.isArray(key) ? key : [key]`), and the prop types accept `KeyDefinition[]`.
Fix: pass `[]` for those four props, with one comment stating the rule (e.g. "An empty key list binds no key; null becomes a trigger with no key, which the shortcut library warns about on every key press."). Test in `lineNavigator.dom.test.svelte.ts` (follow how it already mounts the drawing): with the drawing mounted, spy `console.warn`, dispatch a `keydown` and `keyup` on `window`, expect no call containing `svelte-put/shortcut`. Check the test fails with the old `null`s if the drawing really mounts the flow's KeyHandler in happy-dom; if it cannot be made to fail, say so.

### 4. "main" → "Main" in words a person reads (walk 17 defect 10, the rest)
Shown text only; no identifier, event, data attribute, test id or comment-only change required (comments may say Main where they describe the shown word; leave code sentinels alone).
- `time/CompareLines.svelte` ~88 `{lineName} beside main`, ~103 `and main are telling the same story…`, ~188 the column header `main` → **Main**.
- `bookReadout.ts` ~149–151 `branchesDetail`: `"main only"` → `"Main only"`; the joined list starts `"Main"`. Keep the filter `b !== "main"`: the workspace passes `"main"` as a sentinel in `branches` (`LorebooksWorkspace.svelte:977`), which you do not edit.
- `time/bookTime.svelte.ts` ~105–107 `lineName(null)` returns `"Main"`. Before changing it, list every caller of `openBookTime.lineName` / `time.lineName` (grep `src/`) and confirm each uses the result only as shown text (no comparison with `"main"`, no key, nothing sent to the server). If any does more, stop and report instead of changing it.
- Update the tests that assert the old text (`compareLines.dom.test.ts`, `bookReadout.test.ts`, and any lorebooks test that fails only because of `lineName`).
- Not yours, report only: `time/StoryClockEditor.svelte:35` ("The story's present · main", cal-1's), `docs/lorebook-time.md` (~242), and any other lowercase shown "main" you notice in files you do not own (file:line).

## Rules (quoted from CLAUDE.md, the multi-agent guide and the lane's common rules)
- New files with Write; changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, **no `prettier --write`**). Check formatting with `npx prettier --check <file>`.
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* No git command that changes the index or working tree (`add`, `commit`, `checkout`, `restore`, `stash`, `reset`). `git diff` / `git status` are fine.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* — In this lane: **no `sdk:build`, no build, no npm install, no migration, no SDK change** at all.
- Never `kill -9` anything.
- Comments state the rule, never the history: the conformance ratchet (`src/lib/shared/conformance/commentHistory.test.ts`) rejects "no longer", "used to", "previously", "now" in comments. (The word "now" in a user-facing string is fine; in a comment it is not.)
- It is a session, never a chat. No other product's name in any file. Views never toast. Absent, never disabled. No raw id or raw error shown to a person. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`.
- Stop and report (do not decide) if: a new name, prop, setting or copy beyond what an item states is needed; a file outside Files owned must change; the cause is not what the item describes and the fix would change behaviour.

## Tests
One heavy command at a time, under the shared lock, paths first, never `-u`, never pipe vitest into `head`:
```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk18-fix-w1-<n>.log 2>&1"
```
Then read the log. Done means green: `src/lib/client/lorebooks` and `src/lib/shared/conformance`. Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — 0 errors in your files (errors in cal-1's files are not yours: list their file names). An int test that opens a DB inside an `it` may need a 60 s timeout under load; a timeout there is not your failure, but say so.

## Report (final message, under 500 words)
Per item: root cause (file:line), the fix, the failing-first evidence for items 1 and 3. Every shown sentence changed (old → new). Every test file changed and why. Test commands with log paths and pass/fail counts; tsc result. Anything reported, not fixed. Assumptions. Noticed, not done.
