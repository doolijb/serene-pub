# BRIEF ap-5-w4 — the test for `copyNamedRows` — 2026-11-20

Supervisor: lane ap-5 (`plans/briefs/BRIEF-ap-5.md`). App repo only: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (why)
Owner rulings: AP6 (2026-11-18) "Remove both: the lorebook becomes exactly what the source ships"; AP8 (2026-11-18) "Before deleting, copy each row a session points at into that session's notes". At a plugin update the entries and cast members the file no longer ships ("doomed") are deleted from the provided lorebook P. Before that, for each session S that names one of them, `copyNamedRows` copies exactly the doomed rows S names into S's notes N and points everything S and N hold at the copies. Your test proves, case by case, that after `copyNamedRows` **and then the delete**, S reads exactly what it read before (ids through the copy's maps), nothing of S's or N's is lost by cascade, and `namesOf` finds nothing left.

A peer worker (w3) is writing `lorebooks/copyNamedRows.ts` at the same time. Write against this API exactly:
```ts
export interface NamedRows { entries: ReadonlySet<number>; bindings: ReadonlySet<number> }
export interface NameHit { reference: string; sessionId: number | null; kind: "entry" | "member"; id: number }
export async function namesOf(t: Db, lorebookId: number, rows: NamedRows, sessionId?: number): Promise<NameHit[]>
export async function sessionsNaming(t: Db, lorebookId: number, rows: NamedRows): Promise<number[]>
export interface CopyNamedResult { notesId: number | null; copied: { entries: number[]; bindings: number[] }; maps: IdMaps; seatChanges: SeatChange[] }
export async function copyNamedRows(t: Db, input: { sessionId: number; lorebookId: number; rows: NamedRows }): Promise<CopyNamedResult>
```
`copyNamedRows` runs on the caller's transaction: call it inside `db.transaction(async (tx) => …)` and use only `tx` there. It never changes `sessions.lorebook_id` or the session's line: S keeps reading P (what P keeps) and N. A copy is card-less (`makeCopyCardless`). Copied rows sit on N's main.

## Files owned
- `lorebooks/copyNamedRows.int.test.ts` (new). Nothing else.

## Files readable
Anything. Start from the merge's tests, which build exactly these worlds: `lorebooks/foldInParent.int.test.ts` (fixtures `world`, `card`, `place`, `reads`, `dump`, `overlayOf`, `personRead`, `slotValue`; the before/after `reads` comparison) and `lorebooks/foldProvided.int.test.ts` (a provided lorebook a session reads). The guard in `lorebooks/foldInParent.ts` `readSession` (~315) lists the readers the session page uses: `seatMembersAsRead` (`pipelines/prompt/seatCards`), `membersAsRead` (`cast/memberAsRead`), `sessionEntriesAsRead` (`lorebooks/ownBook`), `stateFor` (`state/resolve`), and entry texts as read (dated and held amendments applied). Where a held amendment is written: `pipelines/runtime/host.ts` ~300–330. Notes lore links through `alsoReads`: `pipelines/runtime/host.loreWrites.ts` ~721–800. Cast Memory (migration 0174): `character_versions` memory columns, `remembers_as_of_branch_id`.

## The delete your test runs after the copy (the update's own steps, outside `copyNamedRows`)
Inside one transaction, `tx` only:
- Entries, the entry door's sequence (`sockets/entries.ts` ~1971): `const gone = await withEverythingFiledUnder(tx, ids)`; `await deletePlaceStats(tx, gone)`; `await sweepLoreEntryRankings(tx, gone)`; `await foldRelationshipsUndatedBy(tx, <the entries' where>)`; delete the `lorebook_entries` rows.
- Members: `await deleteOwnerStats(tx, ["cast_member"], ids)` (`state/lorebookState.ts`), then delete the `lorebook_bindings` rows.
Put this in one helper in the test file (`deleteDoomed`).

## Cases (one `it` each, 60 s timeout; each builds its own world)
Each case: build P, a session S attached to P with notes N, the pointer under test, and at least one P row that is NOT doomed. Take S's reads before; run `copyNamedRows` with the doomed set; run `deleteDoomed`; take S's reads after; compare with ids through `maps`. Also assert `namesOf(tx, P, doomed)` is empty after the copy, and that row counts of the referencing table for N and S are equal before and after (only ids changed).
1. **A held amendment** S wrote on a doomed P entry is still read, same text (the entry's text as S reads it, held change applied); the amendment's id is unchanged.
2. **A notes link** (a `narrative_relationships` row in N) from an N entry to a doomed P entry (as `alsoReads` writes it) survives and reads between the same two things.
3. **A redline** of S (`lore_redlines.session_id = S`) on a doomed entry survives, on the copy.
4. **A notes scene's cast**: a scene in N casting a doomed P member keeps that cast line, on the copy.
5. **A pack item and a place**: S's session value holding `{ entryId }` of a doomed item, and a place value naming a doomed place, name the copies; the pack's other items stay.
6. **An overlay becomes one character**: N holds a member overlay of a doomed P member; afterwards S's seat reads one character (the overlay's changes on top), not two.
7. **A session on a forked line** (S on a branch of P, with an amendment / version on its branch and another dated after its fork on main) reads the same before and after; the after-fork main row is not copied.
8. **A Memory on S's fork** (cold-review correction 3: a cast version with Memory and `remembers_as_of_branch_id` on S's line) reads the same before and after.
9. **A session with no pointers** (attached to P, names no doomed row) is untouched: `copyNamedRows` returns `notesId: null`, N's and S's rows are byte-identical before and after, and `sessionsNaming` does not list it while it lists a session from another case built in the same world.
10. **A seat on a doomed member** stays in play from N, card-less, and earlier lines keep their speaker (stamps on the copy); `seatChanges` names the seat.

If a case fails because `copyNamedRows.ts` (or a step it calls in `foldInParent.ts`, `tableRegistry.ts`, `sessionLoreRefs.ts`, `entriesOnReading.ts`) misbehaves, **do not edit those files**: keep the case, mark nothing skipped, and report the failure with the evidence (expected vs got, the row, your reading of the cause with file:line). If the module isn't there yet when you finish writing, wait by re-checking the file every few minutes (Bash `ls`, no sleep loops over 5 minutes in one call), up to about 30 minutes, then run.

## Out of scope
Every non-test file. Any migration. Anything else: **Noticed, not done**.

## Rules (verbatim from the lane; each has cost data or hours)
- Write tool only for the new file; afterwards Edit tool (exact string replacements). No scripted rewrites (no sed -i, python, node scripts, `cat >>`), no `prettier --write`, never pipe prettier output into a file. Check format with `npx prettier --check <file>`.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`." Your test's data dir prefix: `serene-pub-vitest-copynamed-`.
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)
- No git command that changes the index or the tree. No build, no npm install, no migration.
- Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now". It is a session, never a chat. No other product's name.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w4-<n>.log 2>&1"`
- Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w4-tsc.log 2>&1`.

## Done means
`lorebooks/copyNamedRows.int.test.ts` with the ten cases, run under the lock; every failure reported with evidence (never skipped or loosened to pass); `tsc` 0 errors in your file.

## Report (your final message, under 450 words)
Cases and their result; for each failure: expected, got, cause as you read it (file:line); log paths and counts; tsc; Noticed, not done; any rule you broke.
