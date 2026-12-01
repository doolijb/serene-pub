# BRIEF walk4-fix-w4 — the provided cast member's page and provided card rows (walk 4 item 14) — 2026-11-18

Worker of supervisor lane `walk4-fix`. Repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs no `sdk:build` and no `npm run build` at all.)

## Goal
Walk evidence (`plans/REPORT-walk-4-2026-11-18.md` §D): "A provided cast member's page is read-only with **Copy to my characters**, but shows `{{char:1}}` under the name, an Edits button and a delete icon; only the lorebook banner carries the 'comes with the pub' line." Lane rule: **on a provided card every control that changes or deletes it is absent, and the raw macro line is not shown; the "comes with the pub" sentence used on the lorebook banner is shown on the card page too (same wording, same component if one exists). Also the Characters list row menu on provided cards: delete and edit entries absent. Media can still be added to a provided card** (owner 2026-11-18, WK1: "Media can still be added, just can't update the casts configuration") — **do not remove** gallery, sprite or art adding.

Find the cause of each first (file:line), fix it at the cause, and add or extend a dom test that fails before the fix. Fix only what is named; anything else goes under **Noticed, not done**.

## Where to look (supervisor's pointers — verify)
- The page the walker saw is a cast member of a provided lorebook in the Cast workspace: `src/lib/client/lorebooks/CastWorkspace.svelte` (`readOnly = book.readOnly` ~254; the member form mount ~2430–2462 passes `onDelete` unconditionally; the version rail ~2490–2570) and `src/lib/client/lorebooks/cast/CastMemberForm.svelte` (delete button ~953 with `Icons.Trash2`; the member's binding `{{char:1}}` is drawn somewhere in the page header — find it).
- The **Edits** button is probably `src/lib/client/lorebooks/time/VersionRail.svelte` ~393 (`data-version-edits-toggle`, "Show the edit history under each version") — a toggle that shows history, not a control that changes the card. If that is what it is, it is **not** a change control: leave it, and report it as "two readings" for the supervisor. If the walker's "Edits" is something that edits, it goes.
- The lorebook banner's sentence: `providedRowLine(book)` in `src/lib/client/lorebooks/starterKitCards.ts` (~38; "Comes with Serene Pub" / "Comes with ‹plugin›"), drawn by `LorebooksWorkspace.svelte`'s `sharedSubtitle` snippet (~2830, `data-lore-shared`, "… · read only"). There is no banner component; reuse `providedRowLine` (same wording) on the cast member's page of a provided book. Do not extract a new component (that would be a new name).
- The character card page (`src/lib/client/components/characterForms/CharacterViewPanel.svelte`) already shows the server's `readOnly.reason` ("This character comes with the pub: make your own copy to change it.", `providedCardEditRefusal`, `src/lib/shared/lorebooks/primerRow.ts`) with **Copy to my characters**, and hides hero actions via `canChange`. Check whether any change or delete control (or a raw macro line) still shows there for a provided card; fix only if so.
- The Characters list row: `src/lib/client/components/listItems/CharacterRowItem.svelte` (`menuItems` ~80–125, "Edit" / "Delete" entries) and its host `src/lib/client/components/sidebars/CharactersSidebar.svelte`. Find how a list row knows a card is provided (the list payload's own field — read `src/lib/shared/sockets/types.ts` for the characters list item; never add a socket field). If the list payload carries nothing that says so, stop that part and report what is missing.

## Files owned (the only files you may edit)
`src/lib/client/lorebooks/CastWorkspace.svelte`, `src/lib/client/lorebooks/cast/*` (components and their dom tests), `src/lib/client/lorebooks/time/VersionRail.svelte` (only if the Edits control proves to be a change control), `src/lib/client/components/characterForms/CharacterViewPanel.svelte`, `src/lib/client/components/listItems/CharacterRowItem.svelte`, `src/lib/client/components/sidebars/CharactersSidebar.svelte`, and the dom tests beside those (create or extend).

## Out of scope (never built here)
Another lane edits `src/lib/server/db/` — never touch it. No server edits, no SDK edits, no socket type changes. No new setting, flag, event, socket field, component name or user-visible name; **no new copy** beyond reusing the banner's existing wording through `providedRowLine`. `LorebooksWorkspace.svelte` and `starterKitCards.ts`: read only.

## Rules quoted
- "Absent, never disabled." A control a person cannot use is not drawn — `disabled` is not enough.
- "Views never toast." "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." "It is a session, never a chat." "No other product's name in any repo file."
- "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`." "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler." Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Exact-string edits only (the Edit tool). Never `sed -i`, never a scripted rewrite (no python/node rewriting files), never `prettier --write`; never pipe prettier output into a file. Never `git checkout` / `restore` / `stash`. Never `kill -9`.

## Stop and ask (in your report; stop that part) when
A new name, setting, flag, event, socket field or copy is needed; a file outside **Files owned** must change; an item has two reasonable readings (the Edits toggle is one candidate).

## Tests — Done means
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report the count; list errors in files you didn't touch). Vitest **only** under the shared lock, one run at a time, always with paths, never piped into `head`:

```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk4-fix-w4-<n>.log 2>&1"
```
Green required: every file you touch or add; `src/lib/client/lorebooks/cast/`; the dom tests of `CastWorkspace`, `CharacterViewPanel`, `CharacterRowItem`, `CharactersSidebar` (find them with `grep -rl <Name> src --include=*.test.*`); `src/lib/server/sockets/characters.providedCard.int.test.ts` (regression, unchanged). `npx prettier --check` each file you edited (report whether it was clean before your edit if it warns).

## Report (your final message)
Per part (macro line, delete, Edits, banner sentence, card page, list row menu, media kept): cause (file:line), what changed, test added (did it fail before?), or why left. Then tests with pass/fail counts and log paths; tsc count; **Noticed, not done**; any rule you broke. Under 500 words.
