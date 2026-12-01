# BRIEF cm-1-w2 — cast Memory: the save door and deleting a line (part cm-B)

**Edits: exact-string edits with the Edit tool only. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`.** The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` in this brief.)

Both repos are staged: run no git command that changes the index or working tree (`git diff` to read changes is fine). Never `git checkout` / `restore`. Another worker (w3) is editing the read path at the same time (`host.read.lorebookEntries.ts`, `state/reading.ts`, `cast/memberAsRead.ts`, bindings, `assemble.ts`): never touch those.

App root `/home/jody/github/serene-pub`; paths are under `src/lib/server/` unless they start with `src/`.

## Background (already built, read it first)

The owner ruled a cast version's **Memory**: *Remembers as of* (a line of the lorebook + a story date) and *Nothing before* (a story date), both optional. Stored on `character_versions` (migration 0174): `remembersAsOfBranchId` (FK `lorebook_branches`, `set null` backstop; null = main), `remembersAsOfYear/Month/Day` (null year = no Memory), `nothingBeforeYear/Month/Day` (null year = no bar). `src/lib/shared/lorebooks/castMemory.ts` has `CastMemory`, `castMemoryOf(row)`, `castMemoryColumns(memory)`, `MEMORY_COLUMN_KEYS`, `castMemoryRefusal(memory)`. `characters/versions.ts` `updateCastVersion(tx, id, { memory?: Partial<CastMemory>, changes?, place? }, opts)` writes it (a key left out stays; null clears; refusal sentences thrown; a run's `changes` can never carry it). Read `git diff src/lib/server/characters/versions.ts` and `castMemory.ts` before you start.

## Build

### 1. The save door (`sockets/amendments.ts`, `shared/sockets/types.ts`, `client/sockets/typedSocket.ts`)

Ruled (2026-11-18), verbatim: *"Memory travels as its own key on the cast-version edit (`updateCastVersion` callers, `sockets/amendments.ts` ~1511, ~1550), not inside `changes`. A person may set it on a locked member (the lock stops runs only); a provided lorebook refuses through the existing checks; "Nothing before" later than "Remembers as of" is refused: *Nothing before can't be later than Remembers as of.* … A date is required in Remembers as of (year at least)."*

- Find the socket handler whose path reaches `rewriteCastChange` (~1449) / `updateCastVersion`. Add an optional `memory?: Partial<CastMemory>` to its Params type in `shared/sockets/types.ts` (and wherever `typedSocket.ts` needs it). A Memory-only save (no fields, no place) is valid and calls `updateCastVersion(tx, row.id, { memory }, { redline: person })` (or passes `memory` alongside the other edit in the same call; one write per save).
- Before writing, in this order, refuse in words: `castMemoryRefusal` over the merged Memory (row's Memory with the save's keys over it — call it even when the merge equals the row, so a Remembers-as-of with no year gets its sentence, not "Nothing to change"); the line must be a line of this lorebook — for an overlay row (a session's notes standing for a member of the attached lorebook, `overlay_of`) the lorebook of the member it stands for — sentence: `That line is not a line of this lorebook.`; each date must land on the lorebook's calendar: `assertDateLands(tx, lorebookId, date, "Remembers as of")` and `(…, "Nothing before")` (read `assertDateLands`'s signature: the fourth arg is the label its sentence uses).
- A Memory dated after the story's now is **allowed** (foreknowledge). The member's lock does not stop it. A provided (read-only) lorebook is refused by the existing checks the handler already runs — verify, do not add a second check.

### 2. Deleting a line moves Memories (`sockets/amendments.ts` `amendments:deleteBranch`, ~2264; its transaction)

Ruled CM4 (owner 2026-11-18): *"Deleting a line moves Memories on it to the parent line, and the delete says how many."* The rules (verbatim from the lane brief and its cold-review corrections):
- *"every Memory on the deleted line moves to the line it forked from (`survivingLineOf`, `shared/lorebooks/lineReading.ts` 187–197; a root fork's parent is main = null), keyed on the Memory line column alone (overlay rows in a session's notes can name a line of the attached lorebook). A Memory dated later than the fork point goes back to the fork date, exactly as a session's clock does (`clockPastDeleted`, `lineReading.ts` ~210)."*
- *"count only Memories on versions whose own `branch_id` is not the deleted line (versions written ON the deleted line are deleted with it …); count distinct characters as `coalesce(overlay_of, id)` (a member and its overlay in a session's notes are one character); when the move puts a Memory back to the fork date, **Nothing before** is clamped to the same date in the same move if it would otherwise be later."*
- Do it inside the existing transaction, with `tx` only, beside where sessions on the line are moved (~2379–2386 in the old numbering; re-find). Pure parts (the new Memory for a row given the deleted line and its parent; the clamp) go in `src/lib/shared/lorebooks/castMemory.ts` as pure functions with unit tests in `castMemory.test.ts`. Reuse `survivingLineOf` / `clockPastDeleted` (or their date rule) — never a second copy of the fork-date rule.
- The response echoes N (characters moved). Add the field to the deleteBranch Response type.

### 3. The count before the press (`sockets/lorebookStoryTime.ts` `bookLinesReply` ~139)

*"The count exists before the press: each line row carries it … and the response echoes it."* Each line row gains the number of characters whose Memory is on that line (same counting rule as above) and whether at least one of those Memories is later than the line's fork date. One added aggregate in the query that already builds the rows (a join/subquery or a single grouped statement for all lines of the book, never one statement per line). Field names: `memoryCharacters: number` and `memoryLaterThanFork: boolean` on the line row type (decided implementation names; report them).

### 4. The confirmation (`client/lorebooks/time/deleteLine.ts` + its test, `client/lorebooks/time/BranchChip.svelte` ~262–274)

- `DeletedLine` gains the two values. `deleteLineWarning` adds, after the sessions sentences, when N > 0 (exact copy, ruled):
  - `‹N› characters whose Memory is on it will remember as of ‹parent›, the line it forked from.` — singular: `1 character whose Memory is on it will remember as of ‹parent›, the line it forked from.` (‹parent› = `leftFrom`).
  - with a fork date and `memoryLaterThanFork`: `A Memory later than ‹date›, where ‹line› forked, goes back to ‹date›.`
  - both omitted when N is 0.
- The first sentence's list of what goes gains "cast versions" (*"the existing warning in `client/lorebooks/time/deleteLine.ts` ~25 gains "cast versions" in its list of what goes"*): "…its amendments, its own entries, its cast versions, its scenes, …" — place it naturally in the list and update the test.
- `BranchChip.svelte` passes the two values from the line row into `DeletedLine`. Nothing else in the chip changes.

## Rules (quoted)

- CLAUDE.md: "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently." · Sockets: "views register listeners for local state and never call `toaster`." · "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler." · Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- A transaction abort detector is live in tests: a transaction body that catches a failed statement and carries on throws.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" — ratchet `src/lib/shared/conformance/commentHistory.test.ts`). It is a **session**, never a *chat*.
- Copy rules (STYLE-GUIDE): plain words, one sentence, no jargon; the sentences above are ruled — use them exactly.
- Any other new name, sentence or user-visible change: stop and ask in your report (★).

## Files owned

`src/lib/shared/lorebooks/castMemory.ts` + `castMemory.test.ts` (add only), `sockets/amendments.ts`, `src/lib/shared/sockets/types.ts`, `src/lib/client/sockets/typedSocket.ts`, `sockets/lorebookStoryTime.ts`, `src/lib/client/lorebooks/time/deleteLine.ts` + its test, `src/lib/client/lorebooks/time/BranchChip.svelte`, `sockets/amendments.deleteBranch.int.test.ts`, new `sockets/amendments.castMemory.int.test.ts`, `sockets/lorebookLines.int.test.ts`.

Out of scope: the read path, `CastWorkspace.svelte` and any new UI, docs, NOMENCLATURE, `characters/versions.ts` (if it needs a change, stop and ask).

## Tests (Done means)

- New `sockets/amendments.castMemory.int.test.ts` (drive the real socket handler the way the existing amendments int tests do): a Memory-only save writes; each refusal (order, no year, foreign line, a date that does not land, provided lorebook); foreknowledge allowed; allowed on a locked member; Clear (null) clears one value and keeps the other; an overlay row validates against the attached lorebook.
- `sockets/amendments.deleteBranch.int.test.ts`: a Memory on the deleted line moves to the parent (a root fork → main); a later Memory goes back to the fork date and Nothing before is clamped; a Memory on a version written ON the deleted line is not counted; a member and its overlay count once; the response's N; a Memory on another line is untouched.
- `sockets/lorebookLines.int.test.ts`: the line row's two values.
- `deleteLine` test: the sentences, singular/plural, omitted at 0, "cast versions" in the list.
- `castMemory.test.ts`: the pure move and clamp.

Run tests only like this, one run at a time, always naming paths (never pipe vitest into `head`):
```
until ! pgrep -f "^node .*vitest" >/dev/null; do sleep 5; done
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > plans/cm-1-w2-<n>.log 2>&1"
```
Int tests that open a DB inside an `it` need a 60 s timeout. Typecheck at the end: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report errors in your files only). `npx prettier --check` on each file you changed (compare against `git show :<file> | npx prettier --stdin-filepath <file>` to tell drift you added from drift already there).

## Stop and ask when

CLAUDE.md §Decisions applies; a name or sentence not given here is needed; a file outside Files owned must change.

## Report

Return in your final message (no report file): changed files; the save door's rules as built (file:line); the delete move (file:line); the two line-row fields; tests with pass/fail counts and log paths; **Noticed, not done**.
