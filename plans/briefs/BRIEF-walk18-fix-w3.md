# BRIEF walk18-fix-w3 — the lines dialog survives the breakpoint; derived_inert — 2026-11-20

Worker brief from the walk18-fix supervisor. App repo `/home/jody/github/serene-pub` only. Report in your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
1. **(Walk 17 defect 8, still open in walk 18.)** With the lines dialog ("Lines of this story") open in the lorebook workspace, resizing the window across the workspace's phone breakpoint closes it, and it stays closed when the window is widened again. Make it stay open, or reopen in place, across the switch.
2. **(Walk 17 defect 6.)** One `derived_inert` warning was seen once while closing Book settings with Escape, opening lines from the chip and resizing across the breakpoint. After item 1, try to reproduce it in a dom test; fix only if the cause is in your files, otherwise report what you tried.

Fixes only: no new behaviour, setting, copy or store.

## Cause (supervisor, verify)
`LorebooksWorkspace.svelte` ~3370–3425 renders two layouts, `{:else if mode === "desk"}` and `{:else}` (compact), each rendering `{@render workspace()}` and `{@render momentBar(false|true)}`. Crossing the breakpoint unmounts one branch and mounts the other, so **every** component inside remounts:
- `BranchChip.svelte` (rendered by the `momentBar` snippet ~2955–3005, directly when the timeline is off, or inside `MomentBar.svelte`'s `branchChip` snippet ~281–295 when it is on; `MomentBar` itself also switches on `compact` ~476),
- `BookSettings.svelte` (rendered by the `workspace` snippet ~3078).
Each of those two hosts owns its own `LinePickerDialog`, with its open state in a local `$state`: `BranchChip.svelte` ~70–71 `linesOpen` / `linesMounted` (set at ~235–236, dialog at ~424–436); `BookSettings.svelte` ~162–164 (set at ~471–472, dialog at ~650–666). The remount discards that state, so the dialog is gone.

## The fix to build (one owner of each open state, above the switch; no second listener, no new store, no context)
- `BranchChip.svelte`: `linesOpen` becomes a bindable prop, `linesOpen = $bindable(false)`, documented in its Props interface with one line (e.g. "Whether the lines dialog is open; a host above a layout switch binds it so the dialog outlives a remount."). `linesMounted` starts as `untrack(() => linesOpen)` so a chip mounted with the dialog open mounts it open; the Open lines button keeps setting both. Nothing else in the chip changes.
- `BookSettings.svelte`: the same, `linesOpen = $bindable(false)`, `linesMounted` seeded the same way.
- `MomentBar.svelte`: a bindable `linesOpen = $bindable(false)` passed through to its `BranchChip` with `bind:linesOpen` in the `branchChip` snippet.
- `LorebooksWorkspace.svelte` (only these lines): two `$state(false)` booleans, one for the chip's dialog and one for Book settings' (name them plainly, e.g. `chipLinesOpen`, `settingsLinesOpen`, each with a one-line comment stating why it lives here), bound into every `BranchChip` / `MomentBar` the `momentBar` snippet renders and into the `BookSettings` the `workspace` snippet renders. No other change in this file.
- Keep the existing rule: a host keeps the dialog mounted from its first Open lines on and closes it through `open`, never by unmounting it mid-close (the `finalFocus` callbacks query the live trigger, so focus returns to the remounted chip / Open lines button).
- **Check the teardown:** when the old host unmounts with the dialog open, the Skeleton/zag Dialog may call its `onOpenChange` (→ `onclose` → `linesOpen = false`), which would now close the new one through the binding. The test below must catch this; if it happens, find the smallest guard inside your files (and say exactly what it is and why it is safe), or stop and report.

If this cannot be done without restructuring the workspace (more than the bindings above), change nothing and report the smallest change that would.

## Files owned (the only files you may edit)
- `src/lib/client/lorebooks/time/BranchChip.svelte`
- `src/lib/client/lorebooks/time/MomentBar.svelte`
- `src/lib/client/lorebooks/BookSettings.svelte`
- `src/lib/client/lorebooks/LorebooksWorkspace.svelte` — only the two booleans and the `bind:linesOpen` on the hosts.
- `src/lib/client/lorebooks/navigator/lineHosts.dom.test.svelte.ts`
- new test-only harness files under `src/lib/client/lorebooks/navigator/` (e.g. `LineHostsSwitchHarness.test.svelte`); name them in your report.

## Files readable
Anything. **Never edit** (another lane, cal-1, is live in them): `time/LeapRuleRows.svelte`, `time/StoryCalendarEditor.svelte`, `time/StoryClockEditor.svelte`, `src/lib/shared/lorebooks/leapRule.ts`, the prompt layouts, `components/sessionPage/requests/storyClock.ts`, `docs/**`, `NOMENCLATURE.md`, `STYLE-GUIDE.md`, `components/inputs/**`, anything in `../serene-pub-sdk`. Also do not edit `navigator/LinePickerDialog.svelte` or `navigator/LineList.svelte` (another worker just changed them); if the guard needs a change there, stop and report.

## Tests (write first, see them fail on today's code, then fix)
In `lineHosts.dom.test.svelte.ts` (follow its existing setup: `mountChip`, `mountSettings`, `openLinesFromChip`, `press`, `settle`, the `listeners` map, the "closing a dialog raises no derived_inert warning" block ~837), with a small harness component that renders the host under `{#if wide} … {:else} … {/if}` (two branches, the same host in each, both bound to one `linesOpen` held by the harness — exactly what the workspace does), for **the line chip** and for **Book settings**:
- open lines; flip `wide`; settle: a `[data-testid="line-picker-dialog"]` (or the dialog's role) is present and open; flip back: still open.
- after the switch, Escape closes it and focus goes to the remounted host's trigger (the chip's button / Open lines), if the existing tests already check focus that way.
- item 2: a test in the derived_inert block that does what the walk did — open lines from the chip, flip `wide`, Escape, flip again, and for Book settings Escape then reopen — and expects no `derived_inert` warning (spy `console.warn` like the existing `inert()` helper). If it never warns even before your change, keep it as a guard and say it could not be reproduced.
Record which tests failed before the fix.

Run under the shared lock, paths first, never `-u`, never pipe vitest into `head`:
```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk18-fix-w3-<n>.log 2>&1"
```
Done means green: `src/lib/client/lorebooks` and `src/lib/shared/conformance`. A lazy-load "loading" timeout in `lineNavigator.dom.test.svelte.ts` under load is a known flake: re-run that file alone. Failures in cal-1's files (`leapRuleRows`, `calendarClockEditors`) are not yours: list them. Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — 0 errors in your files (list others by file name only).

## Rules (quoted from CLAUDE.md, the multi-agent guide and the lane's common rules)
- New files with Write; changes to existing files with the **Edit tool only** (no `sed -i` even for a temporary debug line, no `cat >>`, no python or scripted rewrites, **no `prettier --write`**). Check formatting with `npx prettier --check <file>`.
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* No git command that changes the index or working tree. `git diff` / `git status` / `git show :<path>` are fine.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* — In this lane: **no `sdk:build`, no build, no npm install, no migration, no SDK change** at all.
- Never `kill -9` anything.
- **Sockets:** one domain context per event family is the only listener; views never add a socket listener and never toast. `socket.off(event)` with no handler removes every listener app-wide.
- `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`. Read state written in an effect-called method through `untrack`.
- Comments state the rule, never the history: the conformance ratchet (`src/lib/shared/conformance/commentHistory.test.ts`) rejects "no longer", "used to", "previously", "now" in comments.
- It is a session, never a chat. No other product's name. Absent, never disabled. No raw id or raw error shown to a person.
- Stop and report (do not decide) if: a name beyond `linesOpen` and the two workspace booleans is needed; a file outside Files owned must change; the fix would change what a person sees other than the dialog staying open.

## Report (final message, under 450 words)
Per goal: root cause (file:line), the fix (each file, what changed), the teardown finding, the failing-first evidence, item 2's outcome. Every test file changed or added. Test commands with log paths and pass/fail counts; tsc; prettier --check on every file you touched (and whether the file passed before you, via `git show :<path> | npx prettier --check --stdin-filepath <path>`). Assumptions. Noticed, not done.
