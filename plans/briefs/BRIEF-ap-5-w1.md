# BRIEF ap-5-w1 — a subset copy in the table registry; the notes read their own held amendments; a session's pack and place refs move — 2026-11-20

Supervisor: lane ap-5 (`plans/briefs/BRIEF-ap-5.md`). App repo only: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (why)
When a plugin update deletes entries and cast members its file no longer ships, a session started earlier that still points at one of them gets a copy of exactly those rows in its own notes (owner ruling AP8, 2026-11-18: "Before deleting, copy each row a session points at into that session's notes"). The copy path is the existing whole-lorebook copy `copyLorebookTables` with a new **subset** option, never a new clone verb. A peer worker (w2) is exporting the merge's steps in `lorebooks/foldInParent.ts` at the same time; a later worker builds `lorebooks/copyNamedRows.ts` on both. P = the provided lorebook (source), N = the session's notes (target, `lorebooks.session_id`), S = the session.

## Files owned (edit only these)
- `lorebooks/tableRegistry.ts`
- `lorebooks/tableRegistry.copyInto.int.test.ts`
- `state/entriesOnReading.ts`
- `state/sessionLoreRefs.ts`

## Files readable
Anything. Useful: `state/lineSql.ts` (`onLineAtSql` ~78, `sessionCutSql` ~139, `historyDateColumns` ~104), `state/reading.ts` (`rowsOnReading` ~687, `sessionReadingOf` ~331, `lineOfReading` ~518), `shared/lorebooks/lineReading.ts` (`Line` ~99), `characters/versions.ts`, `utils/lorebookBindingToken.ts`, `lorebooks/foldInParent.ts` (how the merge calls the copy, ~1767).

## Do
### 1. `CopyOptions.only` in `lorebooks/tableRegistry.ts`
Add, with a one-sentence doc comment (🚧 like its sibling):
```ts
only?: { entries: ReadonlySet<number>; bindings: ReadonlySet<number>; line?: Line }
```
`Line` from `$lib/shared/lorebooks/lineReading`. Without `only`, every spec behaves byte-for-byte as today (the duplicate and the merge depend on it). With `only`:
- **Members** (`lorebookBindings`): copy only rows whose id is in `only.bindings`. Each copy takes a fresh tag from the target's numbering (`deriveNextBindingToken`, filling `maps.tags`) even when the target holds no members yet, so the notes' next number stays above every tag they hold — verify that is what `deriveNextBindingToken` gives; if it is not, say so and keep the target's `next_binding_number` above every tag it holds. `relink` touches only copied rows.
- **Entries**: copy only rows in `only.entries`; `relink` only copied rows (anchor via `maps.entries` as today).
- **Copy nothing** (return early) in: lines (`lorebookBranches`, and its relink), entry vectors, entry annotations, scenes, scene casts, links (`narrativeRelationships`), presences, the book's tags, dismissed duplicate pairs, binding suggestions. (Redlines, cast amendments and merge logs already copy nothing.)
- **Follow `maps`** as today: entry amendments (held ones excluded as today), character versions, sprite sets, sprites, member gallery, the attribute tables.
- **The line filter** (`only.line` given): copy only rows the session reads on that line at its head, with the fork cut — never `onLineSql` alone (it checks membership only, so rows dated after S's fork on main would be copied):
  - entry amendments: `onLineAtSql(a.branchId, { year: a.year, month: a.month, day: a.day }, only.line)`;
  - character versions: the same on `characterVersions` AND `sessionCutSql({ sourceSessionId, sourceMessageId, writeOrder, retiredOrder }, only.line)`;
  - attribute configs and values: mirror `rowsOnReading` (`state/reading.ts` ~687) at the head: line membership, the fork cut through the row's history entry date (an undated row is never cut), and the `validFromMessageId` session cut. Either write the SQL mirror or call `rowsOnReading` with a head reading built from the line; say which, and why it agrees with the reader.
  - Every copied row lands on the target's main (`branchId` null; `via(maps.branches, …)` already gives null since no line is copied).
- **Owner kinds** in the attribute tables: with `only`, copy `cast_member` and `location` only — never `lorebook` (the session still reads P's world).
- **References the maps lack**: with `only`, a `historyEntryId` (attribute rows, amendments, versions, members' relink) and a version's `remembersAsOfBranchId` that the maps do not hold stay as they are (the row of P the session still reads) instead of `via`'s null. Every other reference keeps today's `via` rule. Cold-review correction 3, quoted: *"The subset copy fills no `maps.branches`, and `via()` would null `remembers_as_of_branch_id`. In the subset copy keep that column as it is when the line is on S's line of P (S still reads P)."*
- `keepTurnTies` keeps working with `only` (the caller passes both).
- Update the file header's consumer list in one sentence (a subset copy for a session's notes); comments state the rule, never history.

### 2. `state/entriesOnReading.ts` ~107–135 (`entryOverlaysFor`)
Today a held amendment (`base` not null) is read only when the reading's holder is another book (`holder !== lorebookId`). Add: a held amendment kept by `lorebookId` on an entry of `lorebookId` itself is read whenever that book's entries are read (with or without a holder): it is the notes' own change on their own entry. Held amendments on another book's entry keep today's rule. Keep it one query. Update the doc comment above the function (one sentence).

### 3. `state/sessionLoreRefs.ts`: `moveSessionLoreRefs`
Beside `dropSessionLoreRefs`, export
```ts
export async function moveSessionLoreRefs(tx: Db, sessionId: number, entries: ReadonlyMap<number, number>): Promise<number>
```
Every value on this session's own layer (`session_id = sessionId`, the holder kinds `holderKinds()` gives) that names an entry in `entries` (a pack item or a place, `{ entryId }`, via `isSlotLoreRef`) names the mapped entry instead; every other field of the ref and every other item stays as it was. Returns the number of values rewritten. `tx` only. Reuse the holder scan's filter (`::text LIKE '%"entryId"%'`); do not change `sessionLoreRefHolders` / `countSessionLoreRefs` / `dropSessionLoreRefs` behaviour.

### 4. Tests in `lorebooks/tableRegistry.copyInto.int.test.ts`
Add a `describe` for the subset copy into a book that holds rows: only the named members and entries are copied (with their amendments, versions, sprite sets, gallery, stat values, configs, sheets); world (`lorebook`) values, lines, scenes, links, presences, tags, suggestions are not; an amendment on another line and one dated after the line's fork are not copied; a version cut by the line's session cut is not; a kept `remembersAsOfBranchId` and `historyEntryId` of a row the maps lack; copied rows sit on main; fresh tags. The existing tests stay green unchanged. Items 2 and 3 are tested by a later worker through `copyNamedRows`; you may add a focused case if cheap, in the files you own only.

## Out of scope
`foldInParent.ts` (w2's), `copyNamedRows.ts` (later), `plugins/*`, any migration, any other file. Anything else you find: **Noticed, not done**.

## Stop and ask (write it in the report and stop that part) when
a name not given here is needed in a user-facing place, a migration seems needed, a file outside Files owned must change, or today's behaviour without `only` would have to change.

## Rules (verbatim from the lane; each has cost data or hours)
- Edit tool only for existing files (exact string replacements). No scripted rewrites (no sed -i, python, node scripts, `cat >>`), no `prettier --write`, never pipe prettier output into a file. Check format with `npx prettier --check <file>`.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)
- No git command that changes the index or the tree (`checkout`, `restore`, `reset`, `add`, `stash`). No build, no npm install, no migration, no `db:generate`.
- Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now" (ratchet `src/lib/shared/conformance/commentHistory.test.ts`). It is a session, never a chat. No other product's name.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w1-<n>.log 2>&1"`
- Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w1-tsc.log 2>&1`. Other lanes edit other files at the same time: report errors outside your files, don't fix them.
- An int test that opens a DB inside an `it` needs a 60 s timeout.

## Done means
`lorebooks/tableRegistry.copyInto.int.test.ts` green (new and old cases), plus `lorebooks/tableRegistry.int.test.ts`, `lorebooks/foldInParent.int.test.ts` and `lorebooks/foldProvided.int.test.ts` still green (the merge uses the copy without `only`); `tsc` 0 errors in your files; `npx prettier --check` clean on your files.

## Report (your final message, under 400 words)
Changed files; each decision you took (the attribute-row line filter's form; the tag minting); tests run with log paths and counts; tsc result; Noticed, not done; any rule you broke.
