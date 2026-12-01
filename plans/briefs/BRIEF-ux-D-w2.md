# BRIEF ux-D-w2 — 24px targets on Admin › Pipelines and Admin › Loadouts — 2026-11-28

`lane-worker` under supervisor ux-D. Repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
The UX review measured 56 controls under 24px on Admin › Pipelines (`src/lib/client/admin/sections/pipelines/Page.svelte`, which is mostly the shared `AdminChangelist`) and 29 on Admin › Loadouts (`src/lib/client/admin/sections/defaults/Page.svelte`). Give each a 24px minimum target (`min-h-6` / `size-6`) **without changing the rows' heights or the look**. Target sizes only: no wording, colour, layout or behaviour change. The supervisor has read the code; the list below is the whole job.

### A. `src/lib/client/components/admin/AdminChangelist.svelte` (the Pipelines list; shared by every admin changelist, which is intended)
1. **Sortable column headers** (~line 647, the `<button>` inside each `<th>`): add `min-h-6` to the button's class. So the header row keeps its height (36px: 10+16+10 today), change the column `<th>`'s `py-2.5` (~line 637) to `py-1.5` (6+24+6). Leave the bulk-select checkbox `<th>` (~623) as it is.
2. **The row's title link in the table** (~line 696-699, the `cls` passed to `titleLink`): add `inline-flex min-h-6 items-center` to `"text-surface-950-50 font-medium hover:underline focus-visible:underline"`. So each row keeps its 40px height (10+20+10 today), change the body `<td>`s' `py-2.5` to `py-2` (both the checkbox `<td>` ~685 and the column `<td>` ~691; 8+24+8).
3. **The stacked row's title link** (~line 723-726): add `min-h-6` to its class (it is `block truncate …`).
4. **Text buttons** that stand on their own (not inside a sentence): add `inline-flex min-h-6 items-center` to the action bar's **Select all …** (~540) and **Clear selection** (~549) buttons, the filter rail's **Clear** (~798), and the paginator's **Show all … / Show … a page** (~778). Leave the ones that are already `min-h-8` or larger (`Clear all`, the filter chips, the facet rows, `btn-sm` buttons) as they are.

### B. `src/lib/client/components/inputs/Select.svelte` (every Select's chevron, ~line 363-368)
The `Combobox.Trigger` takes its size from Skeleton's base `btn-icon btn-icon-xs` (23.6px; the long comment above it says so). Add `size-6` to its class so it is 24 × 24. A Tailwind utility beats the base layer, as the comment explains. Update the one phrase in that comment that states the size (`whatever box size the base gives these buttons (23.6px today)`) so it states the rule: the trigger is `size-6` (24px, the smallest pointer target), matching the clear button's `h-6 w-6`. Change nothing else in the file.

### C. `src/lib/client/admin/sections/defaults/Page.svelte` (Loadouts)
In the `addConnection` snippet (~line 1236-1249), the quiet link `<a class="underline" href="/admin/connections/new">Add a connection</a>` stands after a sentence in a flex row (not inside the sentence): give it `class="inline-flex min-h-6 items-center underline"`. Nothing else in the file: the "?" details trigger is already `size-6` (24px), the buttons are `btn-sm` (32px), and the Selects are fixed by B.

## Tests
- New `src/lib/client/components/admin/adminChangelistTargets.dom.test.svelte.ts`: mount `AdminChangelist` (look at how other tests mount admin pages, e.g. `src/lib/client/admin/sections/pipelines/recentRunsGenre.dom.test.svelte.ts`, and at the props in the component) with ~3 rows, a primary `name` column and a second column, both with `sortValue`, and a `rowHref`. Assert (strings and booleans only, never a DOM node handed to `expect`): every `thead button` has class `min-h-6`; every `tbody a` has classes `inline-flex` and `min-h-6`; every column `th` has `py-1.5` and every `td` has `py-2` (so the row heights stay as they were).
- In `src/lib/client/components/inputs/selectGroups.dom.test.svelte.ts` (or a new `selectTarget.dom.test.svelte.ts` beside it, if adding to it is awkward): the Select's trigger (`[data-part="trigger"]` inside `[data-scope="combobox"]`, or however that file finds parts) has class `size-6`.
- Run, in one vitest call: `src/lib/client/components/admin src/lib/client/components/inputs src/lib/client/admin` (every existing test beside the code you changed). Then `npx prettier --check` on each file you touched (a file that was already unformatted before you started: say so; format only your own lines, by hand).

## Files owned (edit only these)
- `src/lib/client/components/admin/AdminChangelist.svelte` (classes listed in A only)
- `src/lib/client/components/inputs/Select.svelte` (the trigger's class and the one comment phrase only)
- `src/lib/client/admin/sections/defaults/Page.svelte` (the one link class only)
- New `src/lib/client/components/admin/adminChangelistTargets.dom.test.svelte.ts`; `src/lib/client/components/inputs/selectGroups.dom.test.svelte.ts` or a new test beside it.

## Files readable
Anything in the repo.

## Out of scope
Every other admin page and component; any wording; checkbox sizes; anything under `src/lib/server/`; `src/routes/admin/*`, `src/routes/+page.svelte`, the session page, `Layout.svelte`, `HelpSidebar.svelte`, `CreationModePicker.svelte`, `generationStatus.ts`, `debugMeta.ts` (other tasks are editing those right now); `STYLE-GUIDE.md` and docs (the supervisor edits those).

## Stop and ask (in your report, without building it) when
A change would alter a row's height or a visible layout beyond the 0.4px of the chevron, or a change outside the files owned seems needed.

## Rules (binding, quoted from the project rules)
- STYLE-GUIDE §4.2: "Input, filter box, button | 40px; 32px for the small size"; "Touch target | 44px, everywhere a finger can land". §9: "Targets are 44px on touch. A 32px control gets a 44px hit area on coarse pointers." This task sets the floor under those: 24 × 24 at any width, inline text links inside a sentence exempt.
- STYLE-GUIDE §9: "Focus is visible: `outline-2 outline-primary-500 outline-offset-2`, never removed without a replacement of equal contrast." (Don't touch focus styles.)
- "Comments state the rule, never history (a conformance test fails on "no longer", "used to")." — e.g. never "was 23.6px".
- No migration, no new setting, no new table, no new socket event, no new published name.
- Edit-tool edits only. Never `git` anything but `diff`/`status`/`log`. Never `prettier --write` (use `npx prettier --check <file>`). Never `npm run build`, `npm run sdk:build`, vite dev or preview. Never `pkill -f`; never `kill -9`. Nothing in `../serene-pub-sdk` is edited. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no sdk:build.)
- A reference fixture (anything under `fixtures/`) is never re-recorded or edited: if one fails, STOP and report.
- Tests only in this form, never `-u`, never piped into `head` (another lane shares the lock; long waits are normal; never bypass it):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-D-w2-N.log 2>&1"`

## Report (your final message)
Changed files with line numbers; tests run with real pass/fail counts and log paths; prettier results; anything you could not do and why; **Noticed, not done** (e.g. other controls under 24px you saw on these two pages and left).
