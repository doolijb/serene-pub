# BRIEF ap-5-w2 — the merge's steps exported, a subset flag, two new re-point steps — 2026-11-20

Supervisor: lane ap-5 (`plans/briefs/BRIEF-ap-5.md`). App repo only: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (why)
When a plugin update deletes entries and cast members its file no longer ships, a session started earlier that still points at one of them gets a copy of exactly those rows in its own notes (owner ruling AP8, 2026-11-18: "Before deleting, copy each row a session points at into that session's notes"). Standing rule: the merge into notes (`lorebooks/foldInParent.ts`) is the copy path, never a new clone-and-move verb. A later worker writes `lorebooks/copyNamedRows.ts`, which builds a `FoldContext` and runs the merge's own steps on a subset copy. Your part: make those steps reusable from outside the file, add a subset flag, and add two new map-driven steps. A peer worker (w1) adds `CopyOptions.only` to `lorebooks/tableRegistry.ts` at the same time (don't edit it). P = the provided lorebook (`c.parentId`), N = the session's notes (`c.ownId`), S = the session (`c.sessionId`).

## Files owned (edit only this)
- `lorebooks/foldInParent.ts` — exports, the subset flag, the two steps. Nothing else in it changes behaviour for `foldInParent` itself.

## Files readable
Anything. Useful: `db/schema.ts` (`entryAmendments` ~9610, `loreRedlines` ~11251), `lorebooks/tableRegistry.ts` (`remapAmendedFields` ~187, `IdMaps`), `state/entriesOnReading.ts` (how held amendments are read), `pipelines/runtime/host.ts` ~300–330 (where a held amendment is written), `lorebooks/foldInParent.int.test.ts`, `lorebooks/foldProvided.int.test.ts`.

## Do
1. **Export, unchanged in behaviour:** `FoldContext`, `FoldedMember` (types), `snapshotOwn`, `findFoldedMembers`, `releaseCards`, `notesMemberNumbers`, `foldMembers`, `rewriteOwnRows`, `moveSessionRows`, `repointMembers`, `refileMemberRows`, `carryAncestorOverlays`, `carryOverlays`, `retagNotesMembers`, `dropNotesMembers`. Do NOT export or change the whole-lorebook steps (`carryBookFacts`, `moveSessionLine`, `moveCaptures`, `refileOwnWorldRows`, `readOnlyNotes`, `lockAndRead`).
2. **The subset flag** (cold-review correction 1, quoted: *"The reused fold steps act on the named rows only. `findFoldedMembers` / `foldMembers` take only `only.bindings` (an overlay of a member that survives the update is not touched and never a 'problem'); `FoldContext` gains a subset flag under which `moveSessionRows` skips its `lorebook` owner arm and the annex imprints arm (the session still reads P; its world layer stays)."*):
   - `FoldContext` gains `subset: boolean` (doc: the copy holds only named rows of P and the session still reads P). `foldInParent` sets it `false`.
   - Under `subset`, `moveSessionRows` leaves an owner of kind `lorebook` as it is (P stays P) and skips the `annex` imprint arm. Every other arm runs as today (it is map-driven: entries, members and amendments the maps hold move; the rest stay).
   - `findFoldedMembers(t, parentId, ownId, only?: ReadonlySet<number>)`: with `only`, a notes member clashing on a card, and a member overlay, count only when the member of P they sit beside is in `only`. Without it, as today.
   - Check every other exported step for a P→N whole-book assumption that would be wrong when the copy holds only some of P's rows and the session keeps reading P; if you find one, guard it with the flag the same way and name it in the report. Do not change a step's behaviour when `subset` is false.
3. **`repointHeldAmendments(c)`** (new, exported): a held amendment is a row of `entry_amendments` with `base` not null, kept by the session's notes (`lorebook_id = c.ownId`) on another book's entry. Each one whose `entry_id` is in `c.maps.entries` names the copy instead; its id is kept (a redline, an imprint or Back/Forward may name it). Its `history_entry_id`, and the ids inside its `fields` (the keys `remapAmendedFields` lists: `lorebookBindingId`, `anchorBindingId`, `parentNodeId` through `maps.bindings`; `anchorEntryId`, `historyEntryId` through `maps.entries`; `sceneId` through `maps.scenes`), go through the maps, keeping any id the maps lack (`through`, not `via`: P's surviving rows stay valid). Its `branch_id` stays. One doc comment stating the rule.
4. **`repointRedlines(c)`** (new, exported): each `lore_redlines` row of this session (`session_id = c.sessionId`) whose `entry_id` is in `c.maps.entries` names the copy; its `amendment_id` goes through `c.maps.amendments`, keeping an id the map lacks. A redline with no session (a hand edit inside P) is not touched: edit history never travels.
5. Neither new step is called from `foldInParent` (the brief scopes them to the subset copy). If you find the whole merge has the same gap (held amendments, session redlines), put it under **Noticed, not done**.
6. A short paragraph in the file header (or above the exports) saying these steps also serve the subset copy (`copyNamedRows`), under the `subset` flag. Comments state the rule, never history.

## Out of scope
`tableRegistry.ts`, `entriesOnReading.ts`, `sessionLoreRefs.ts` (w1's), `copyNamedRows.ts` (later), any test file other than running them, any migration. Anything else you find: **Noticed, not done**.

## Stop and ask (write it in the report and stop that part) when
a step's behaviour for the whole merge would have to change, a name visible to a person is needed, a migration seems needed, or a file outside Files owned must change.

## Rules (verbatim from the lane; each has cost data or hours)
- Edit tool only for existing files (exact string replacements). No scripted rewrites (no sed -i, python, node scripts, `cat >>`), no `prettier --write`, never pipe prettier output into a file. Check format with `npx prettier --check <file>`.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)
- No git command that changes the index or the tree (`checkout`, `restore`, `reset`, `add`, `stash`). No build, no npm install, no migration, no `db:generate`.
- Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently. Every step takes `c.t`.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now" (ratchet `src/lib/shared/conformance/commentHistory.test.ts`). It is a session, never a chat. No other product's name.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w2-<n>.log 2>&1"`
- Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w2-tsc.log 2>&1`. Other lanes (and w1, in `tableRegistry.ts`) edit other files at the same time: report errors outside your file, don't fix them.

## Done means
`lorebooks/foldInParent.int.test.ts` and `lorebooks/foldProvided.int.test.ts` green whole; `tsc` 0 errors in your file; `npx prettier --check` clean on it.

## Report (your final message, under 400 words)
Changed file; what you exported; every place you guarded with `subset` and why; the two steps' rules as built; tests with log paths and counts; tsc result; Noticed, not done; any rule you broke.
