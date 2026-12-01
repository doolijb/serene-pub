# BRIEF nav-1b-w3 — the line picker: Cancel, "Not in use yet", one column on a phone, no `disabled` — 2026-11-18

Worker id: `nav-1b-w3`. Supervisor: lane nav-1b. App repo `/home/jody/github/serene-pub` only. Three fixes from the scope review of lane nav-1a, in the dialog it built. (A later worker adds a **Show the drawing** button to this dialog; do not add it.)

## Files owned (the only files you may edit)
- `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte`
- `src/lib/client/lorebooks/navigator/LineDateScrubber.svelte`
- `src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts` (add cases; never weaken or drop an existing assertion)

## Files readable
`src/lib/client/lorebooks/navigator/{LineList.svelte,lineTree.ts}`, `src/lib/client/components/sessionForms/SessionLorebookReading.svelte` (the host that mounts the dialog; the existing dom test mounts it), `STYLE-GUIDE.md` §6.6 (~1333–1375) and §5.3 (~604–700).

## Rules that apply (quoted)
- STYLE-GUIDE §6.6: "a tonal button between Cancel and the confirm" — buttons: secondary is `btn preset-tonal-surface min-h-11`, the one filled primary per surface is `preset-filled-primary-500`. Targets are 44px on touch (`min-h-11`).
- STYLE-GUIDE §6.6: the read-then-pick split is "side by side when the dialog's own box is wide (`@container`, never a viewport variant) and stacked when it is not."
- STYLE-GUIDE §5.3: "Never a viewport variant (`sm:`, `md:`, `lg:`) inside a view". "A container makes itself the containing block for `position: fixed` descendants."
- Project rule: absent, never disabled.
- The verbs (Follow, the date field, Use this date, Use this line) show by the `readOnly` prop only.

## Fix 1 — closing must not look like a pick
Today a row click highlights a line and commits nothing; with the timeline on no verb names the line, and the only way out is the icon-only X or Escape.
- Add a visible **Cancel** button (exact copy: `Cancel`), `btn preset-tonal-surface min-h-11`, beside the verbs: in one row with **Use this date** (timeline on) or with **Use this line** / the **In use** chip (timeline off), Cancel first, the filled verb after it. It calls `onclose()` and commits nothing (never `onpick`). Absent when `readOnly` (there are no verbs to sit beside).
- When the line being looked at (`reading`) differs from the one in use (`branchId`) and the form is not read-only, show one sentence under the line's name in the reading side (muted `text-surface-700-300 text-sm`, `data-testid="line-not-in-use"`):
  - timeline on: `Not in use yet. Press Follow the line's present or Use this date to read ‹line›.`
  - timeline off: `Not in use yet. Press Use this line to read ‹line›.`
  where ‹line› is `readingLine.name`. Exactly these strings.
- DOM tests (mount through `SessionLorebookReading` as the existing tests do, so "the form's values" are the host's): pick a different line in the list, then **Cancel** → the form's line and clock are unchanged and the dialog closed; the same with **Escape**; the sentence shows only while the looked-at line differs from the one in use (absent on open, present after picking another line, absent after picking the in-use line again); timeline-off wording; read-only: no Cancel, no sentence.

## Fix 2 — a phone-width dialog reads as one column
Today `Dialog.Content` fixes its height (`h-[min(90vh,720px)]`, ~275) and below 40rem the two halves each take half (`flex-1`, ~301–306, ~362–363), leaving about two list rows.
- Below the wide breakpoint the dialog's body scrolls as ONE column: no fixed height, no `flex-1` halves, no inner scroller on the list; the list first, the chosen line and its controls after it. The header (title, description, X) stays at the top, outside the scroll.
- At the wide breakpoint keep today's layout exactly: fixed height `min(90vh,720px)`, side by side, each half scrolling on its own.
- The decision is a container query on the dialog's own frame, never a viewport variant. Since an element cannot query its own size, make the `Dialog.Positioner` (fixed, full-screen, `p-4`) a named container `@container/line-picker` and key every narrow/wide decision (the content's fixed height, the row direction, the halves' `flex-1` / `min-h-0` / `overflow-y-auto`) on `@min-[42rem]/line-picker:` — 42rem = the 40rem content breakpoint plus the positioner's 2rem padding; say so in one comment (rule, never history). Below it, `Dialog.Content` is `max-h-[calc(100dvh-2rem)]` with its body `overflow-y-auto` (one scroller). Remove the old unnamed `@container` / `@min-[40rem]:` classes in this dialog.
- DOM / unit check: a test that reads the class strings and proves the narrow defaults: `Dialog.Content`'s fixed height and both halves' `flex-1` appear only under the `@min-[42rem]/line-picker:` variant (no unconditional `h-[min(90vh,720px)]`, no unconditional `flex-1` on the halves), and the positioner carries `@container/line-picker`. (happy-dom does no layout; strings are the check.)

## Fix 3 — `LineDateScrubber` has an unused `disabled` prop
Remove the `disabled` prop and every use of it (~29, 38, 170, 198, 210, 218, 226): nothing passes it, and the rule is absent, never disabled. Behaviour otherwise unchanged.

## Done means
`src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts` green under the lock (all existing 25 cases plus yours), and the seven session-form dom tests that mount this dialog still green — run them in the same locked command: `src/lib/client/components/sessionForms/{startSessionModes,startSessionStoryDate,editSessionOwnNotesReading,editSessionAdvanced,editSessionLorebookLine,editSessionClockMoveBack,sessionLorebookReadingTimeline}.dom.test.svelte.ts` (spell the seven paths out; the shell inside `bash -c` may not expand braces); `tsc` no error in your files; `npx prettier --check` clean on your three files. Report how the dialog reads at ~400px wide.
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
