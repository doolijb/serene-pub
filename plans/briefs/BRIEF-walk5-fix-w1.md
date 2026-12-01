# BRIEF walk5-fix-w1 — the shell: Focus across a width trip, Escape, two end spaces — 2026-11-19

**Exact-string edits ONLY: no `sed -i`, no `cat >>`, no Python or other scripted rewrites, no `prettier --write`. Use the Edit tool for every change.**

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs NO `sdk:build`, NO `npm run build`, no SDK edits, no migration.)

Also: never `git checkout` / `restore` / `stash`; read-only git only (`git diff`, `git show HEAD:<path>`). Never `kill -9`. Comments state the rule, never history (no "no longer", "used to", "previously", "now" — a ratchet test fails on them). It is a session, never a chat. Views never toast. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `socket.off(event)` always with its handler. `$state(new Set())` is not reactive — `SvelteSet`/`SvelteMap`.

## Goal

Four defects a browser walk found in the shell (app root `/home/jody/github/serene-pub`). For each: find the cause, say whether it is a **regression** of the last two days' uncommitted work or **older** (compare `git diff HEAD -- <file>` with `git show HEAD:<file>`), fix at the cause, and add a failing-before test where testable without a browser (Layout.svelte is not mounted in tests; if a fix stays inside it, say "browser re-check" instead of inventing a harness).

### Item 1 — Focus stays Focus across a width trip
Walk: at 1500px wide a view in Focus; narrow the window to 880, widen back to 1500: the view returns as the 400px Dock with an empty main area, in every section. Rule from the lead: *"The view mode a person chose is theirs: narrowing may present it as the sheet, widening presents the chosen mode again. Find where the mode is overwritten on the narrow layout and stop it writing the person's choice."*

Located by the supervisor: `src/lib/client/components/Layout.svelte` ~1984–1989, the `$effect` that sets `fullPageView = null` (and `syncedFocus = null`) whenever `!desktop.matches`. Its comment explains why: Focus is a desktop shape; leaving it set below `lg` hid `<main>` behind the sheet. Supervisor's chosen approach (implement this unless you find it cannot work, then stop and report): keep the person's choice across the trip. On narrowing, remember the view that was in Focus (a plain module-level `let`, not reactive state, named for what it holds) and clear `fullPageView` as today so nothing below `lg` changes. On widening (`desktop.matches` true again), if that same view is still `activeView`, put it back in Focus through the normal path (`setViewWidth("focus")` or `fullPageView = activeView`; read `setViewWidth`, `openView`, the "Focus → the address" effect ~1300–1345 and the address effect ~1400–1445 first and make sure the restore neither pushes a second history entry nor triggers the step-down-goes-Home path). If the person closed the sheet or switched to another view while narrow, forget it (a different active view on widening: a view opened while narrow follows `openView`'s rule; read it and say what you chose). Update the effect's comment to state the rule.

STYLE-GUIDE (shell, §5): *"Focus puts the view OVER the page — `<main>` is hidden, never unmounted."* docs/getting-around.md "Widths": *"Focus: the view takes the window… Focus has its own address (`/characters`, `/lorebooks`…), so the browser's Back button returns to the width you came from… Opening one of those addresses directly shows the view focused over Home."*

### Item 2 — Escape
Walk: in **Characters**, Escape (even with its filter popover open) closes the whole view and navigates to `/` (the Get started wizard). In **Sessions edit** (Sessions view, a session's edit form open at desk width) Escape does nothing.

The documented rule today — STYLE-GUIDE ~474: *"**Escape steps down one layer**: full screen first (from anywhere, text fields included), then Focus to the width it came from, then the dock folds. The last two stay out of text fields, dialogs and open popovers and are desktop-only; none of them ever leaves a page."* STYLE-GUIDE ~885: *"**Escape over an in-view sub-route is Back** … the view hears `keydown` on its own element, only while focus is inside it and not in a text box, and calls `preventDefault`. A portaled popover or menu answers its own Escape."* docs/getting-around.md Keyboard: *"Esc: step down one layer: leave full screen (even from a text box), then, outside a text box, Focus goes back to the width it came from, then the sidebar folds away. It never leaves a session or stops a reply."* The lead adds: Escape *"never navigates to `/`, and with unsaved changes it goes through the existing unsaved-changes guard"* (the existing `viewEscapeGates`, ~583–590 and `escapeStep` ~1631).

Supervisor's findings (verify each; they are not proven):
- The shell handler is `handleShellKeys` (~1588–1628), attached by `<svelte:window onkeydown>` (~2742), so it runs in the **bubble phase after** the document-level listener of Skeleton/zag's dismissable layer. The Characters filter is a controlled Skeleton `Popover` (`CharactersSidebar.svelte` ~1662, `open={filterOpen}`): zag closes it on Escape at the document, the state flush runs as a microtask between listeners, so when the window handler runs `somethingOnTop()` (~1568) no longer sees an open `[data-part="content"][data-state="open"]` and the shell folds the view as well. Fix shape chosen by the supervisor: decide "something on top owns this Escape" **at the start of the dispatch** — a `keydown` listener on `window` in the **capture** phase that, for Escape, records `somethingOnTop()` (and the jump/layout-editor checks if useful) before any other listener runs; the bubble handler reads that record instead of re-asking. Do not move the whole handler to capture (in-view handlers that `preventDefault` in bubble must still win, per the §885 rule).
- The navigation to `/` is the effect ~1448–1457 ("Closing the view that was opened from its own address leaves an empty route behind it: go Home instead"): Escape folds a view that was opened from its own address, and the effect goes Home. Rule: Escape never navigates to `/`. Chosen fix: Escape's **fold** step does not run while the page under the view is that view's own empty address route (`viewForPath(page.url.pathname) !== null`, read how `openedFromRoute` and that effect decide it first); Focus → dock still steps. Leave the effect itself as it is for the close button and the phone sheet.
- Sessions edit "does nothing": not found. Candidates to check by reading: `isEditableTarget` (focus left in a text box by the form), `somethingOnTop()` matching a persistent `[data-part="content"][data-state="open"]` or a visible `[role="dialog"][aria-modal="true"]` drawn by the Sessions view or the session page under it, a `keydown` handler in `SessionsSidebar.svelte` / `EditSessionForm.svelte` / `PanelSplit.svelte` that calls `preventDefault`, or an escape gate. Say what you found with file:line; if you cannot find it by reading, say so: it goes on the browser re-check list. Fix only if the cause is clear and inside your files.
- The console showed 8 warnings `[svelte-put/shortcut] Trigger should have either key or code`. `@svelte-put/shortcut` is a dependency of `@xyflow/svelte` (the line navigator's drawing / the pipeline canvas), not of the shell. Confirm by reading `node_modules/@xyflow/svelte` (which prop passes a trigger with neither key nor code — e.g. a `deleteKey`/`selectionKey` set to null) and report; change nothing for it.

**Out of scope for item 2, report only:** the lead's wording orders Escape as *"popover, then dialog, then the detail back to its list"*. "The detail back to its list" (closing an open detail in a list-beside-detail view before the shell steps the width down) is not in the documented rule above and would need every list view to answer Escape. Do not build it; the supervisor raises it.

### Item 3 — Sessions edit end space
Walk: Sessions view at 1500 wide, a session's edit form open: the last card is flush with the pane bottom; the 16px end space does not show. STYLE-GUIDE §5 (~594): *"**A scroller never carries padding** … The inset is a **margin on the content wrapper inside** the scroller (`PanelSplit` draws `m-4` around a list, `mx-4 mt-3 mb-4` under a pinned toolbar, and `mx-4 mt-4` around a detail with a 16px spacer after its content, because a detail's wrapper can be shorter than what it holds and a bottom margin would then sit at the pane's edge; `AdminView` draws `mx-5 mt-6 mb-6`), so the scrollable overflow includes the inset on every side."* `PanelSplit.svelte` was rewritten by the last lane (one detail mount point; see its ~45–52 `after:h-4` spacer and ~145). Find why the spacer is missing for the Sessions edit form (the spacer on the wrong element, or the edit form scrolling inside its own box so the pane's spacer is never at the end). Fix at the cause in whichever of `PanelSplit.svelte` or the Sessions edit form's own scroll wrapper is wrong.

### Item 4 — Admin › Prompt edit page sticky save row
Walk: Admin › Prompts, a prompt's edit page at 1500×950: the sticky save row sits 9px below the viewport until scrolled to the end. Required: the row is fully visible at every scroll position. Files: `src/lib/client/admin/sections/prompts/IdPage.svelte` (changed by the last lanes) and the admin shell (`src/lib/client/admin/AdminView.svelte` draws `mx-5 mt-6 mb-6` per the rule above). Likely a `sticky bottom-0` inside a wrapper whose bottom margin/padding puts the scroller's end 9px past the sticky edge, or a height calc. Find it with the numbers (which element is 9px) and fix at the cause without changing the AdminView inset for other sections. Check whether other admin pages share the same sticky row pattern (grep `sticky bottom`): if the cause is shared, fix the shared place; list the pages affected.

## Files owned
- `src/lib/client/components/Layout.svelte` (items 1, 2)
- `src/lib/client/components/panels/PanelSplit.svelte`, and only the scroll wrapper of `src/lib/client/components/sessionForms/EditSessionForm.svelte` or `src/lib/client/components/sidebars/SessionsSidebar.svelte` if item 3's cause is there
- `src/lib/client/admin/sections/prompts/IdPage.svelte`, and `src/lib/client/admin/AdminView.svelte` or a shared admin sticky-row component only if item 4's cause is shared there
- Tests beside those files (new or extended), e.g. `src/lib/client/components/panels/*.dom.test*.ts`
- `STYLE-GUIDE.md` and `docs/getting-around.md`: only a sentence that a fix makes untrue (item 1 if behaviour across a width trip is worth stating; item 2 "none of them ever leaves a page" stays true). Quote any doc edit in your report.

## Files readable
Anything. Do not edit anything else; if a fix needs another file, stop that item and report.

## Stop and ask (in the report, and stop that item) when
A new user-visible word, setting or name would be needed; a file outside Files owned must change; the chosen approach above cannot work.

## Tests (only under the shared lock, one run at a time)
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk5-fix-w1-<n>.log 2>&1"
```
Always at least one path; never pipe vitest into `head`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report only errors in your files).

**Done means:** every test you touched or added green, plus `src/lib/client/components/panels` and `src/lib/client/admin/sections/prompts` green under the lock; `tsc` shows no error in your files; `npx prettier --check` result for each touched file reported (do not fix formatting you did not cause).

## Report (your final message, under 500 words)
Per item: cause (file:line), regression or older (evidence), change (files), test (name, failed before / passes now) or "browser re-check", or why left. The svelte-put finding. Every edit listed by file. Tests run with counts. Anything you noticed and did not do. Any rule you broke.
