# BRIEF nav-1e-w2 — NV4 (the workspace follows to the parent line) and NV5 (Close) (2026-11-20)

Worker brief from the nav-1e supervisor. App repo `/home/jody/github/serene-pub` only. Line numbers are stale: find symbols by name.

## Owner rulings (2026-11-20, quoted; do not reinterpret)
- **NV4** — "The workspace follows to the parent line, like the sessions": after Delete of the line the workspace is reading, the workspace reads the deleted line's parent (the line the confirmation names), not Main. Fix at the one place the workspace picks its line after the delete; if the server names the parent in its reply use that, add no new event. Test: delete a fork of a fork while reading it → the workspace reads its parent.
- **NV5** — "Call it Close": the lone **Cancel** beside the *In use* chip in the line detail reads **Close**. Shown text only; test updated.

## Files owned (edit only these)
- `src/lib/client/lorebooks/time/BranchChip.svelte` — only the function `remove(id)` and its comment (and one import line if needed).
- `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte` — only the two button labels named below.
- `src/lib/client/lorebooks/navigator/lineHosts.dom.test.svelte.ts`, `src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts` — tests added or updated for these two items.

## NV4
Today `BranchChip.svelte` `remove(id)` emits `amendments:deleteBranch` and, when `branchId === id`, calls `onSwitch(undefined)` (Main). The server moves the deleted line's sessions with the rule `survivingLineOf` (`src/lib/shared/lorebooks/lineReading.ts`: the line's own while it survives, else the nearest line of its chain that survives, Main when none does); the confirmation names that line (`leftFrom` in the same component; text from `time/deleteLine.ts`: *Sessions played on it move to ‹leftFrom›, the line it forked from*).
1. First check whether anything else picks the workspace's line after a delete (grep `setBranch` / `branch:` in `LorebooksWorkspace.svelte`, `loreRoute`, `bookTime.svelte.ts`; `handleAmendmentsList` in `LorebooksWorkspace.svelte` follows only an open session's copy). Also check whether the `amendments:deleteBranch` reply names the parent (`src/lib/server/sockets/amendments.ts`, read only). Report what you found. If something other than `remove` resets the workspace to Main, stop and report it (do not edit it).
2. Fix in `remove`: when `branchId === id`, switch to `survivingLineOf(id, branches, branches.filter((b) => b.id !== id)) ?? undefined` (Main stays `undefined` for `onSwitch`), unless the reply already names the parent and `remove` can wait for it simply (prefer the pure rule: no new listener). The comment states the rule: the reader follows to the line the deleted one left, as its sessions do.
3. Test in `lineHosts.dom.test.svelte.ts`, beside the existing "Rename A emits the rename; Delete A emits the delete and switches to main" test (keep it; it still holds for a line forked from Main): lines A (from Main) and B (forked from A), reading B, press **Delete B** twice (as that test does) → the delete is emitted for B and the switch goes to A's id, not Main.

## NV5
In `LinePickerDialog.svelte` there are two places where a tonal **Cancel** stands alone beside the **In use** chip (no other verb):
- the `readingSide` snippet's timeline-off branch: `Cancel`, then `{#if alreadyReading}` the In use chip, else **Use this line**;
- the `workspaceReading` snippet: `Cancel`, then `{#if reading === branchId}` the In use chip, else **Read this line**.
In each, the button reads **Close** exactly when the In use chip shows beside it, and **Cancel** otherwise (`{alreadyReading ? "Close" : "Cancel"}`, `{reading === branchId ? "Close" : "Cancel"}`). Same element, same `onclick`, same classes. Do not touch any other Cancel (the date form's Cancel beside **Use this date** stays). Update any test that asserts **Cancel** in those two states; add one assertion per place: In use shown → **Close**; another line being read → **Cancel**.

## Stop and ask (in your report; stop that part)
A name not given here; a file outside Files owned; another place that resets the workspace to Main.

## Rules (quoted from the guide and CLAUDE.md)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` and no build at all in this task.)
- Changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No migration, no SDK change, no npm install. Never `kill -9`.
- `socket.off(event)` with no handler removes every listener app-wide; always pass the handler. Views never toast.
- Comments state the rule, never the history (ratchet rejects "no longer", "used to", "previously", "now"). No other product's name. It is a **session**, never a *chat*. The first line's name is shown as **Main**; no sentence builds a possessive from a line name.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1e-w2-<n>.log 2>&1"`
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in files you do not own are not yours: name them).

## Done means
Green: `src/lib/client/lorebooks/navigator src/lib/client/lorebooks/time src/lib/shared/conformance`; tsc with no error in your files.

## Report (your final message, under 300 words)
What else picks the workspace's line (found or not); the reply's content; changed lines; tests with log paths and counts; any rule you broke.
