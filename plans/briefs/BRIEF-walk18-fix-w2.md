# BRIEF walk18-fix-w2 — the Select list inside a modal — 2026-11-20

Worker brief from the walk18-fix supervisor. App repo `/home/jody/github/serene-pub` only. Report in your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Walk 17 defect 7c, still open in walk 18: the date field's **Month** list inside the line picker dialog is unreachable for assistive tech. `src/lib/client/components/inputs/Select.svelte` (~351) wraps its `Combobox.Positioner` in Skeleton's `<Portal>` with no target, so the list is appended to `document.body`. While a modal dialog is open, the dialog (zag) marks everything outside its content `aria-hidden`, so the list sits under an `aria-hidden` ancestor; and its options have no accessible name of their own.

Fix so that, when the Select is inside a **modal** dialog, its list is inside that dialog's accessible subtree, and each option is named by its label. Every other use of Select (not in a modal: pages, popovers, sidebars) must behave exactly as before.

## Files owned (the only files you may edit)
- `src/lib/client/components/inputs/Select.svelte`
- a new dom test `src/lib/client/components/inputs/selectInDialog.dom.test.svelte.ts` (and, if the test needs a harness component, a new `src/lib/client/components/inputs/SelectInDialogHarness.test.svelte` or similar test-only file; say what you added)
- If, and only if, a dom test in the list below fails because of your change and the failure is only a changed DOM location or name that the test asserted, update that assertion and list it. Any other failure: report it, do not "fix" the test.

## Files readable
Anything. Skeleton reference: `AI-TEMP/skeleton-llms-svelte.txt` — read by section only: `grep -n "^# Portal" AI-TEMP/skeleton-llms-svelte.txt` then `sed -n` that section (Portal is at ~11608–11673: props `disabled`, `target: HTMLElement | undefined`, default `document.body`). The Portal source is `node_modules/@skeletonlabs/skeleton-svelte/dist/components/portal/anatomy/root.svelte`: it mounts into `target` in an `$effect`, so a target that changes re-mounts into the new target. Combobox: `grep -n "^# Combobox"`. Zag item props: `node_modules/@zag-js/combobox/dist/combobox.connect.mjs` (`getItemProps` sets `role="option"`, `aria-selected`, `aria-disabled`, no name).

**Never edit** (another lane, cal-1, is live in them, or other workers): the calendar editors (`lorebooks/time/StoryCalendarEditor.svelte`, `StoryClockEditor.svelte`, `LeapRuleRows.svelte`), `src/lib/client/components/inputs/StoryDateField.svelte`, anything under `src/lib/client/lorebooks/`, `NOMENCLATURE.md`, `STYLE-GUIDE.md`, docs, anything in `../serene-pub-sdk`.

## What to build
1. **Portal target.** Find the nearest modal dialog content element around the Select once it is in the DOM: `closest('[aria-modal="true"]')` (zag's modal Dialog.Content and alert dialogs set `aria-modal="true"`; a Skeleton Popover's content has `role="dialog"` but is not modal and must keep today's behaviour). Verify in `node_modules/@zag-js/dialog/dist` that modal content carries `aria-modal="true"` and in `node_modules/@zag-js/popover/dist` that non-modal popover content does not; report what you found. Pass that element as the Portal's `target`; with none, leave the target unset (body, as today). Get the element with the least machinery (an attachment `{@attach …}` on an element the Select renders, or an `$effect` reading the input by its id) — svelte is 5.57, attachments are available; Skeleton parts spread `...rest` onto their element. Keep `positioning` as it is.
2. **Clipping check.** The list is appended to the dialog content element itself (never an inner scrolling area). Look at the `Dialog.Content` classes of `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte` (~509) and three or four other dialogs that contain a Select (e.g. `grep -rl "inputs/Select.svelte" src/lib/client --include=*Dialog*.svelte`): if any content element itself sets `overflow-hidden`/`overflow-auto`, the list could be clipped there — report which, do not change those files.
3. **Option names.** Each `Combobox.Item` gets `aria-label={option.label}`. Where an option has a `hint`, keep the hint announced by giving the hint span an id and the item `aria-describedby` to it (an id that is unique even when two options share a value: e.g. built from `$props.id()` and the option's index in `visibleOptions`). The empty-list row is unchanged.
4. Comments state the rule (e.g. "Inside a modal the list goes into the modal's content: the modal hides everything outside it from assistive tech."), never the history.

## Test (write first, see it fail on today's code, then fix)
`selectInDialog.dom.test.svelte.ts`: render a Select inside an open Skeleton `Dialog` (modal), open the list (follow how `selectGroups.dom.test.svelte.ts` opens it), assert:
- the `role="listbox"` element is a descendant of the `[aria-modal="true"]` element, and has no ancestor with `aria-hidden="true"`;
- each `role="option"` has an accessible name equal to its label (`aria-label`), and a hinted option's `aria-describedby` points at an element whose text is the hint.
And one case outside any dialog: the listbox is still under `document.body` outside the Select's own subtree (today's behaviour). Record the failure on today's code in your report.

## Rules (quoted from CLAUDE.md, the multi-agent guide and the lane's common rules)
- New files with Write; changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, **no `prettier --write`**). Check formatting with `npx prettier --check <file>`.
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* No git command that changes the index or working tree (`add`, `commit`, `checkout`, `restore`, `stash`, `reset`). `git diff` / `git status` are fine.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* — In this lane: **no `sdk:build`, no build, no npm install, no migration, no SDK change** at all.
- Never `kill -9` anything.
- Comments state the rule, never the history: the conformance ratchet (`src/lib/shared/conformance/commentHistory.test.ts`) rejects "no longer", "used to", "previously", "now" in comments.
- Browser code runs on plain-http LAN addresses and phones: no `crypto.randomUUID`, no `navigator.clipboard`. No other product's name in any file. Views never toast.
- **Heavy DOM tests:** a failing `assert` on a happy-dom element has OOM-killed VS Code — always run under the memory-capped scope below.
- Stop and report (do not decide) if: a new prop, name or setting on Select is needed; a file outside Files owned must change; the fix would change Select's behaviour outside a modal.

## Tests
One heavy command at a time, under the shared lock, paths first, never `-u`, never pipe vitest into `head`:
```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk18-fix-w2-<n>.log 2>&1"
```
Done means green:
- `src/lib/client/components/inputs`
- every dom test that mounts Select, directly or through a component: the 190 paths listed one per line in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk18-fix/select-dom-tests.txt` (pass them in batches of about 60 with `$(sed -n '1,60p' <that file> | tr '\n' ' ')` etc.)
- `src/lib/shared/conformance`
Another lane is editing other files at the same time: for every failure, read it and say whether it involves Select (the listbox, options, portal, combobox) or not; a failure that does not involve Select is reported with its file and message, not fixed. An int test that opens a DB inside an `it` may time out under load; say so if it does.
Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — 0 errors in your files (list other files' errors by name only).

## Report (final message, under 450 words)
Root cause (file:line); the fix; what you verified in zag about `aria-modal`; the failing-first evidence; clipping findings; every test file changed and why; test commands with log paths and pass/fail counts per batch; tsc; assumptions; noticed, not done.
