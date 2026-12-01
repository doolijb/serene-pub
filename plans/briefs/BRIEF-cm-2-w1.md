# BRIEF cm-2-w1 — one writer for the Memory columns, a guard, and an honest count — 2026-11-19

**Edit tool only.** No `sed -i`, no `cat >>`, no `tee`, no python/node scripted rewrites, no `prettier --write`, no heredoc into a repo file. Every change to a repo file is an Edit (or Write for a brand-new file). The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`: this brief touches no SDK file.)

Repo `/home/jody/github/serene-pub`. Run no git command that changes the index or the working tree (no `git add`, `checkout`, `restore`, `stash`, `reset`). Never `kill -9`. No migration. Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite. Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts` forbids "no longer", "used to", "previously", "now" as history). Another worker (w2) edits pipeline/runtime read files at the same time; another lane (`tc-1c`) edits `pipelines/boot/`, `pipelines/registrations/`, `seed.ts`, `registrySync.ts`: never touch those.

## Rules your work depends on (quoted)

- CLAUDE.md P2: *"A module owns its data and every write to it; peers use its contract … never its tables or internals. Two writers of one thing is a bug."*
- Lane brief item 1: *"Every write of the seven Memory columns goes through `src/lib/server/characters/versions.ts`. Move the line-delete move (`sockets/amendments.ts` ~2505) and the merge-undo restore (`sockets/narrativeGraph.merge.ts` ~702–715) behind functions exported from `versions.ts` that take the caller's `tx` … Extend `characters/versionsWriter.guard.test.ts` so an `.update(...characterVersions...)` that sets any `MEMORY_COLUMN_KEYS` outside the allowed modules fails. Retired versions: the move is a repair of a reference to a line that is going away, so it applies to every version that names the line, retired or not, and writes no edit history (say this rule once, in the function's comment); the **count** shown to the person (`memoryCharacters`, `memoryCharactersMoved`) counts characters whose version **in force or still selectable** names the line, not ones whose only such version is retired."*
- Owner CM4 (2026-11-18): *"Deleting a line moves Memories on it to the parent line, and the delete says how many."* The delete's existing rules stay exactly as they are: versions written ON the deleted line are not counted and go with it; distinct characters are `coalesce(overlay_of, id)`; a Memory later than the fork date goes back to it and *Nothing before* is clamped with it (`memoryOffDeletedLine`, `shared/lorebooks/castMemory.ts`).
- "Selectable" here means **not retired** (`retired_order IS NULL`): a retired version is read only through a session's Back cut (`state/lineSql.ts` `sessionCutSql`), never offered on the rail.

## Build

1. **`characters/versions.ts`** gains, near the other Memory code (`castMemoryColumns` / `MEMORY_COLUMN_KEYS` are already imported there):
   - `memoryRowsOnLines(h, lineIds)` **moved here** from `sockets/lorebookStoryTime.ts` (same statement, same doc comment), with one more selected column, the retire mark (`retiredOrder: V.retiredOrder`). `lorebookStoryTime.ts` imports it from `versions.ts` instead; nothing else about its callers changes.
   - `memoryCharactersOf(rows)`: the number of distinct `character` values among rows whose `retiredOrder` is null. One-line doc comment stating the count rule.
   - `moveMemoriesOffLine(tx, deleted, movedTo)`: selects `memoryRowsOnLines(tx, [deleted.id])`, applies `memoryOffDeletedLine(castMemoryOf(row), deleted, movedTo)` to each, writes the result's `castMemoryColumns` with `tx.update(schema.characterVersions)…where(id)`, and returns the rows it moved (with `character` and `retiredOrder`). Its doc comment states, once: the move is a repair of a reference to a line that is going away, so it applies to every version that names the line, retired or not, and writes no edit history. `deleted` is typed as the line shape `memoryOffDeletedLine` already takes.
   - `restoreBaseMemory(tx, castMemberId, memory)`: the merge-undo write — the `tx.update` at `narrativeGraph.merge.ts` ~702–715 moved verbatim (same `where`: base version of that member, not retired), taking the columns object the caller already builds (`memoryOf(loggedBase)`), typed as the seven Memory columns. Doc comment: a repair that puts a logged Memory back; no edit history.
2. **`sockets/amendments.ts` `amendmentsDeleteBranchHandler`** (~2498–2511): replace the loop with `const moved = await moveMemoriesOffLine(tx, deleted, movedTo)` and `memoryCharactersMoved: memoryCharactersOf(moved)`. Remove imports that become unused. Do not touch anything else in this file.
3. **`sockets/narrativeGraph.merge.ts` `restoreCastVersions`**: call `restoreBaseMemory(tx, newBindingId, memoryOf(loggedBase))` in place of the inline update. Nothing else changes.
4. **`sockets/lorebookStoryTime.ts` `memoryOfLines`**: `memoryCharacters` via `memoryCharactersOf(rows)`; `memoryLaterThanFork` considers only rows whose `retiredOrder` is null (the sentence is about what the person can see).
5. **The guard.** `characters/guardScan.ts`: `ScanResult` gains `opaqueSets: ScanHit[]` — a `.set(arg)` on an update chain of a guarded table whose `arg` is not an object literal, or is an object literal with a spread (`...x`) element. Keep every existing field and behaviour; `frozenColumns.guard.test.ts` must stay green. `characters/versionsWriter.guard.test.ts`: a new test, *no write of a Memory column outside versions.ts*: outside `versions.ts` (and the attic, which `scanAll` already skips), a finding is (a) a column write (`r.columns`, `kind: "write"`) on `characterVersions` whose column is in `MEMORY_COLUMN_KEYS` (import it from `$lib/shared/lorebooks/castMemory`), or (b) an `opaqueSets` hit on `characterVersions` (a set the scan cannot see into could set one). Add positive controls in the existing style (a literal `remembersAsOfYear` set, a `.set(castMemoryColumns(x))`, a `.set({ ...x })` are found; a literal `{ extensions: … }` set is not). The ALLOWED list stays empty. Update the header comment (one or two sentences) to say the Memory columns are guarded for updates too. If any other `.update(characterVersions)` site outside `versions.ts` is found by (b) (`plugins/providedBooks.ts` ~1547 sets a literal `{ extensions }` and must NOT be found), report it rather than allow-listing it.

## Tests (add, then run)

- `sockets/amendments.deleteBranch.int.test.ts`: a retired version that names the deleted line is moved too; a character whose only version naming the line is retired is **not** counted in `memoryCharactersMoved`; one with a selectable version is.
- `sockets/lorebookLines.int.test.ts`: `memoryCharacters` leaves out a character whose only version naming the line is retired.
- `characters/versions.memory.int.test.ts` "merge and its undo" must stay green unchanged.
- The guard test.

Run, one command, under the shared lock (always at least one path; never pipe vitest into `head`):

```
S=/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad
cd /home/jody/github/serene-pub && flock $S/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/characters src/lib/server/sockets/amendments.deleteBranch.int.test.ts src/lib/server/sockets/lorebookLines.int.test.ts src/lib/server/sockets/amendments.castMemory.int.test.ts > $S/cm-2-w1-<n>.log 2>&1"
```

Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > $S/cm-2-w1-tsc.log 2>&1` (report errors in your files only; others are other lanes'). `npx prettier --check` each file you touched.

## Files owned (edit only these)

`src/lib/server/characters/versions.ts`, `src/lib/server/characters/guardScan.ts`, `src/lib/server/characters/versionsWriter.guard.test.ts`, `src/lib/server/sockets/amendments.ts` (the delete handler's Memory loop and imports only), `src/lib/server/sockets/narrativeGraph.merge.ts` (the one update only), `src/lib/server/sockets/lorebookStoryTime.ts`, `src/lib/server/sockets/amendments.deleteBranch.int.test.ts`, `src/lib/server/sockets/lorebookLines.int.test.ts`.

## Stop and report (do not decide) when

A name other than `memoryCharactersOf`, `moveMemoriesOffLine`, `restoreBaseMemory`, `opaqueSets` seems needed; another file must change; a migration seems needed; an existing test must be loosened.

## Report (final message, under 300 words)

Changed files; functions added/moved with signatures; tests run with pass counts and log paths; tsc result for your files; anything noticed and not done; any rule broken.
