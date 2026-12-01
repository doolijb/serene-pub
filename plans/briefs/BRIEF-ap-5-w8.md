# BRIEF ap-5-w8 — the mirror tests for a plugin update that deletes what its file no longer ships — 2026-11-20

Supervisor: lane ap-5 (`plans/briefs/BRIEF-ap-5.md`). App repo only: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (why) — owner rulings, quoted
- AP6 (2026-11-18): "Remove both: the lorebook becomes exactly what the source ships" (entries and cast members the file dropped, and ones a person added by hand).
- AP8 (2026-11-18): "Before deleting, copy each row a session points at into that session's notes".
- Standing: branches, presences and scenes captured from play are never deleted or replaced by an update.
- Lead decisions: a seat on a removed member moves to the copy (the character stays in play from the session's notes, card-less); rows play wrote on P's main line (an entry with a source message, a member play discovered) are left and counted; an overlay a branched session still reads is pointed at the copy (one character); a copy is card-less; if one session's copy fails, the rows it names are kept and listed as a problem and the update finishes for everyone else.
- Cold-review correction 4: a doomed row that a session's captured scene, a scene's cast line, or a presence on a session's line hangs on is kept and listed as kept because play uses it; row counts of play's rows in P are equal before and after.

A peer worker (w6) is changing `plugins/providedBooks.ts` at the same time so that a changed file's update (`syncProvidedBooks`): upserts the file's rows; computes the doomed set (P's main-line entries and members not in the next mark, minus play-written ones); keeps rows play's rows inside P hang on; copies, per session that names a doomed row, exactly those rows into its notes (`lorebooks/copyNamedRows.ts`, built and tested — read its header and its test `lorebooks/copyNamedRows.int.test.ts` for how to build each pointer and how to compare reads); keeps any row still named; deletes the rest (members via `deleteOwnerStats` then delete; entries via the entry door's sequence). Write against these shapes exactly:
```ts
// ProvidedSyncReport (returned by syncProvidedBooks): `goneUpstream` is gone; new:
removed: { entries: number; members: number; kept: number; playWritten: number }
copied: { rows: number; sessions: number }   // distinct source rows copied; sessions that got at least one
// problems: one line per kept row: `<slug>: kept <entry|cast member> '<name>' (#<id>): <why>`
//   why ∈ "a session's play uses it" · "a session still names it" · "the copy into a session's notes failed: <reason>"
// plugins.provided (JSON on the plugin row): removed: { [slug]: { at, entries, members, copiedRows, copiedSessions } }
//   written when an update removed ≥ 1 row; the slug's key deleted when a changed file's update removed none
// Sockets.Plugins.ProvidedBook.removed?: string — from providedBooksOf, e.g.
//   "This update removed 3 entries and 1 cast member the plugin no longer ships. 4 of them were in use, so they were copied into the notes of 2 sessions."
//   (zero part omitted; singular "1 entry", "1 cast member", "1 of them was in use, so it was copied into the notes of 1 session."; total 1 and in use: "It was in use, so it was copied into the notes of 1 session.")
// exported sentence builder in providedBooks.ts (name it after reading w6's file, e.g. `removedSentence`).
```

## Files owned
- `plugins/providedBooksMirror.int.test.ts` only. Keep its existing tests; where one pins that a dropped entry or member stays (the AP8 hold), flip it to the new rule and say which.

## Cases (each through a real update: import a provided book with `syncProvidedBooks`, build the session and the pointer, change the file to drop rows, sync again; 60 s timeouts; use the file's existing fixtures)
1. Each pointer `copyNamedRows.int.test.ts` covers, through the update: a held amendment still read with the same text; a notes link (`alsoReads`); a session redline; a notes scene's cast; a pack item and a place; a notes overlay becomes one character; a session on a forked line reads the same; a Memory on the session's fork reads the same; a session that names nothing is untouched. Group them sensibly (one world can carry several pointers of one session).
2. A seat on a removed member stays in play (from the notes, card-less) and earlier lines keep their speaker.
3. A second run with the same file writes nothing (report counts zero, rows byte-identical).
4. A changed file with nothing doomed copies nothing (`copied` zero, no notes created).
5. An older mark (no `mark.cast`) with a card-less member whose tag text differs from the file's: the file's member is created and the old one is removed (copied first if a session names it).
6. A history entry dating a tie that also stands undated is removed without failing the update.
7. The report sentence: `providedBooksOf` gives the `removed` sentence for the slug after an update with copies; after a later changed-file update that removes nothing, it is absent.
8. Row counts of every table that references the removed rows, for N and S, are equal before and after apart from re-pointed ids — and for play's rows inside P (a captured scene, its cast line, a presence on the session's line): the doomed row they hang on is kept, `removed.kept` counts it, `problems` has its line.
9. A row play wrote on P's main (an entry with `source_message_id`) is left and counted in `playWritten`.
10. A hand-added entry and a hand-added member (no mark) are removed (AP6 "both").

If a case fails because of `providedBooks.ts`, **don't edit it**: keep the case, never skip or loosen it, and report the failure with evidence (expected, got, your reading of the cause, file:line). If w6's code isn't in yet when you finish writing (check for `removed:` in `ProvidedSyncReport`), re-check every few minutes (no single wait over 5 minutes), up to about 40 minutes, then run.

## Out of scope
Every non-test file. Any migration. Anything else: **Noticed, not done**.

## Rules (verbatim from the lane; each has cost data or hours)
- Edit tool only for the existing file (exact string replacements). No scripted rewrites (no sed -i, python, node scripts, `cat >>`), no `prettier --write`, never pipe prettier output into a file. Check format with `npx prettier --check <file>`.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)
- No git command that changes the index or the tree. No build, no npm install, no migration.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now". It is a session, never a chat. No other product's name.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w8-<n>.log 2>&1"`
- Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w8-tsc.log 2>&1`.

## Done means
`plugins/providedBooksMirror.int.test.ts` with the cases above, run under the lock; every failure reported with evidence (never skipped or loosened); `tsc` 0 errors in your file.

## Report (your final message, under 500 words)
Cases and results; existing tests flipped (which, why); for each mirror case, what the update kept-and-listed vs deleted; failures with evidence; log paths and counts; tsc; Noticed, not done; any rule you broke.
