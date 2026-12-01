# BRIEF ap-5-w6 — a plugin's update deletes what its file no longer ships, after copying what sessions name — 2026-11-20

Supervisor: lane ap-5 (`plans/briefs/BRIEF-ap-5.md`). App repo only: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/` unless they start with `src/`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (why) — owner rulings, quoted
- AP6 (2026-11-18): "Remove both: the lorebook becomes exactly what the source ships" (both = entries and cast members the file dropped, and ones a person added by hand).
- AP8 (2026-11-18): "Before deleting, copy each row a session points at into that session's notes".
- AP5: "There's no plugins published yet that users have."
- Standing: branches, presences and scenes captured from play are never deleted or replaced by an update. Every branch on a provided lorebook is a session's line.
- Lead decisions: (1) a seat on a removed member moves to the copy: the character stays in play from the session's notes, card-less; (2) rows play wrote on P's main line (an entry with a source message, a member play discovered) are neither the file's nor hand-added: left, and counted; (3) an overlay a branched session still reads is pointed at the copy, so it stays one character; (5) a copy is card-less; (6) if one session's copy fails, the rows that session names are kept and listed as a problem; the update finishes for everyone else.
- Cold-review correction 4 (rules over decision 4): "step (4) also looks inside P: a doomed row that a session's captured scene, a scene's cast line, or a presence on a session's line hangs on is **kept and listed** in the report as kept because play uses it. The Done check 'row counts … equal before and after' then holds for play's rows in P as well."

P = the provided lorebook, N = a session's notes, S = a session. Built and verified (read, never edit): `lorebooks/copyNamedRows.ts` (`namesOf`, `sessionsNaming`, `copyNamedRows` — read its header and API), the subset copy in `lorebooks/tableRegistry.ts`.

## Files owned
- `plugins/providedBooks.ts`
- `plugins/providedBooks.int.test.ts` (only the pins this change flips, e.g. `goneUpstream` at ~514 and ~1107; keep every other test as is)
- `src/lib/shared/sockets/types.ts` — **only** the `ProvidedBook` interface (~1405): add one field (below). Nothing else in that file.

A peer worker (w8) writes the cases in `plugins/providedBooksMirror.int.test.ts` at the same time against the shapes below. Keep them exactly; if you must change one, say so first in your report.

## The shapes (exact)
`ProvidedSyncReport`: remove `goneUpstream`; add
```ts
/** The entries and cast members an update removed because the file no longer ships them, and what it kept or left. */
removed: { entries: number; members: number; kept: number; playWritten: number }
/** The removed rows a session named, copied into those sessions' notes first: distinct rows, and sessions. */
copied: { rows: number; sessions: number }
```
`kept` = rows the file no longer ships that the update kept (play uses them; a session still names them after the copy; a session's copy failed); each also gets one line in `problems`: `<slug>: kept <entry|cast member> '<name>' (#<id>): <why>`, why one of `a session's play uses it` · `a session still names it` · `the copy into a session's notes failed: <reason>`. `playWritten` = rows play wrote on P's main that the update left (decision 2).
Stored per slug on the plugin row (`plugins.provided`, JSON, next to `failed` / `refused`, written by `recordOutcome`): `removed: { [slug]: { at: string; entries: number; members: number; copiedRows: number; copiedSessions: number } }` — written when an update removed at least one row, the slug's key deleted when an update of a changed file removed none.
`Sockets.Plugins.ProvidedBook` gains `/** 🚧 What the last update removed, as one or two sentences; absent when it removed nothing. */ removed?: string`, filled by `providedBooksOf` from the stored outcome with exactly this wording (the brief's sentence; plural forms derived):
- *This update removed 3 entries and 1 cast member the plugin no longer ships.* (omit a zero part: *…removed 2 entries the plugin…*; singular *1 entry*, *1 cast member*)
- then, when `copiedRows > 0`: *4 of them were in use, so they were copied into the notes of 2 sessions.* (singular: *1 of them was in use, so it was copied into the notes of 1 session.*; when everything removed was in use and the total is 1: *It was in use, so it was copied into the notes of 1 session.*)
Put the sentence builder in one exported function in `providedBooks.ts` (e.g. `removedSentence`) so the test and the page use one wording.

## What the update does (inside `upgrade`'s existing transaction, `tx` only, ~1644)
1. Upsert the file's rows as today. In `upgradeCastAndStats` remove the older-mark skip (~1359, `if (!m.cardData && mark.cast === undefined) continue`) so the file's card-less member is created; `findLiveMember` matches are recorded first (they are, ~1256 — confirm). Re-anchor any shipped entry whose live `anchor_entry_id` points at a row about to be doomed from the file's own anchor (or null when the file gives none), before step 2 closes the set.
2. **The doomed set** (after the cast/stats upsert, when the next mark's `entries` and `cast` are known): P's main-line entries (`branch_id` null) whose id is not in the next mark's entries, and P's members whose id is not in the next mark's cast — minus rows play wrote (decision 2): an entry with `source_message_id` set; a member play discovered — find how a discovered member is written (grep the discovery writers) and what marks it; if nothing tells one apart, treat every unmarked member as hand-added, and say so as an open question. Close entries under `withEverythingFiledUnder` (`state/…`, as `sockets/entries.ts` ~1971 uses it). Count `playWritten`.
3. **Kept because play uses it** (before any copy): take out of the doomed set every row that play's rows **inside P** hang on — a captured scene (`scenes.session_id` set) dated by a doomed entry; a cast line (`scene_characters`) of a captured scene or of a scene on a line naming a doomed member; a presence (`cast_presences`) on a line (`branch_id` set) of a doomed member; and, by the same rule (every branch on P is a session's line), a link, an entry amendment, a character version, or a template stat value/config on a line (`branch_id` set) that names a doomed row, and an entry play wrote (`source_message_id`) anchored under a doomed entry. Each is `kept` with the why `a session's play uses it`. (These rows stay; a session pointing at them keeps pointing at P's row, so nothing is copied for them.)
4. **Copies:** `sessionsNaming(tx, P, doomed)`; for each session in id order, inside a savepoint (`tx.transaction(async (sp) => …)` — confirm drizzle on PGlite makes a nested call a savepoint; if not, stop and report), `copyNamedRows(sp, { sessionId, lorebookId: P, rows: doomed })`. On a throw, the rows that session names (`namesOf(tx, P, doomed, sessionId)`) are taken out of the doomed set and kept with why `the copy into a session's notes failed: <message>`; carry on with the next session. Collect each session's `seatChanges` with the session's `user_id`. `copied.rows` = distinct source rows copied; `copied.sessions` = sessions that got at least one.
5. **Nothing left:** `namesOf(tx, P, doomed)`; every hit's row is taken out of the doomed set and kept with why `a session still names it`.
6. **Members:** `deleteOwnerStats(tx, ["cast_member"], ids)` (`state/lorebookState.ts`), then delete the `lorebook_bindings` rows.
7. **Entries**, the entry door's sequence (`sockets/entries.ts` ~1971–1978): `withEverythingFiledUnder` → `deletePlaceStats` → `sweepLoreEntryRankings` → `foldRelationshipsUndatedBy` → delete. A history entry dating a tie that also stands undated must not fail the update (that is what `foldRelationshipsUndatedBy` is for).
8. Then rules, `sweepUnboundProvidedCards`, the lorebook's columns, calendar, mark — as today.
9. **After commit:** announce each session's seat changes with `announceSeatChanges(db, io, { sessionId, userId }, changes)` (`sessions/seats.ts` ~1889) when a socket server is up — the io the sockets keep on `globalThis.__SERENE_PUB_SOCKET_STATE__?.io` (see `sockets/sessions.overlay.ts` ~199); none (boot) → skip. Record the outcome per slug (`recordOutcome`, from `syncProvidedBooks`/`syncOne`).
- A second run with the same file writes nothing (the same-file path returns early as today — keep it so). A changed file with nothing doomed copies nothing.
- Update the doc comments this changes (`ProvidedSyncReport`, `upgrade`, `upgradeCastAndStats`, the file header if it describes what an update leaves). Comments state the rule, never history.

## Tests you run
`plugins/providedBooks.int.test.ts` whole (flip only the pins this change makes wrong — say which and why), `plugins/providedBooksMirror.int.test.ts` (w8's; run it when present and report its result; don't edit it), `lorebooks/copyNamedRows.int.test.ts`. If a mirror case fails because of your code, fix your code; if you think the case is wrong, report it with evidence.

## Out of scope
Every other file (the page, docs, NOMENCLATURE are another worker's). No migration. Anything else: **Noticed, not done**.

## Stop and ask (in the report, and stop that part) when
a name a person sees beyond the sentence above is needed, a migration seems needed, a file outside Files owned must change, `copyNamedRows` misbehaves (evidence, file:line), or savepoints are not available.

## Rules (verbatim from the lane; each has cost data or hours)
- Edit tool only (exact string replacements). No scripted rewrites (no sed -i, python, node scripts, `cat >>`), no `prettier --write`, never pipe prettier output into a file. Check format with `npx prettier --check <file>`.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)
- No git command that changes the index or the tree. No build, no npm install, no migration.
- Inside `db.transaction(async (tx) => …)` use only `tx` (and inside a savepoint only its handle) — the outer `db` deadlocks PGlite silently.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now" (ratchet `src/lib/shared/conformance/commentHistory.test.ts`). It is a session, never a chat. No other product's name. Views never toast.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w6-<n>.log 2>&1"`
- Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w6-tsc.log 2>&1`. Other lanes edit other files at the same time: report errors outside your files, don't fix them.

## Done means
`plugins/providedBooks.int.test.ts` green whole; w8's mirror file run and its result reported; `copyNamedRows.int.test.ts` still green; `tsc` 0 errors in your files.

## Report (your final message, under 500 words)
What you built per step; how a play-discovered member is told apart (or not); savepoints confirmed how; pins flipped and why; every sentence a person reads that you wrote (the `removed` sentence variants, the `problems` lines); tests with log paths and counts; tsc; Noticed, not done; any rule you broke.
