# BRIEF cm-1-w1 — cast Memory: storage, the copy paths, the version writer (part cm-A)

**Edits: exact-string edits with the Edit tool only. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`.** The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` in this brief.)

Both repos are staged: run no git command that changes the index or working tree (`git diff` to read your own changes is fine). Never `git checkout` / `restore`.

App root `/home/jody/github/serene-pub`; paths below are under `src/lib/server/` unless they start with `src/` or `drizzle/`.

## Goal

The owner ruled (2026-11-14, 2026-11-18): a cast version's **Memory** is two optional values — **Remembers as of** (a line of the lorebook and a story date on it) and **Nothing before** (a story date). Empty by default: the character then reads exactly as the session does. This brief stores them on the `character_versions` row and makes every path that copies or creates a cast version carry them. Nothing reads them yet (another worker does the read); nothing in a socket or the UI changes here.

## Build

### 1. Schema + generated migration (`db/schema.ts`, `drizzle/*`)

On `characterVersions` (`db/schema.ts` ~9765–9955), after `retiredOrder` and before the profile block, seven nullable columns, no defaults, each with a one-line doc comment stating the rule:

| TS | SQL | note |
|---|---|---|
| `remembersAsOfBranchId` | `remembers_as_of_branch_id` | integer, FK `lorebookBranches.id`, `onDelete: "set null"` (a backstop only: the line delete moves Memories first); null = the main line |
| `remembersAsOfYear` / `Month` / `Day` | `remembers_as_of_year` / `_month` / `_day` | integer; a null year = no Memory (the character reads as the session does) |
| `nothingBeforeYear` / `Month` / `Day` | `nothing_before_year` / `_month` / `_day` | integer; a null year = no bar |

Add one partial index `character_versions_memory_branch_idx` on `remembersAsOfBranchId` where not null (the line delete looks Memories up by it), and one check `character_versions_memory_check`:
- a card version carries no Memory: `card_id IS NULL OR (remembers_as_of_year IS NULL AND remembers_as_of_branch_id IS NULL AND nothing_before_year IS NULL)`;
- the branch is null unless the year is set: `remembers_as_of_branch_id IS NULL OR remembers_as_of_year IS NOT NULL`;
- the usual date-part rule for each date, as `character_versions_date_check` writes it: `(month IS NOT NULL OR day IS NULL) AND (year IS NOT NULL OR month IS NULL)`.
Extend the table's doc comment by one sentence naming the Memory.

Generate (never hand-write): first `grep '"tag"' drizzle/meta/_journal.json | tail -1` (the highest is 0173 at the time of writing; the new index must exceed the highest), then from the app root `npm run db:generate -- --name character_versions_memory`. Read the generated SQL: it must contain only the seven `ADD COLUMN`s, the FK, the index and the check — nothing about any other table. If it contains anything else, stop and report (another lane's schema change is unstaged). No back-fill, no boot pass, no row seeded.

### 2. A pure helper module (new `src/lib/shared/lorebooks/castMemory.ts`)

Small and pure (it is shared code, imported by server and later by the client). Exports:
- `type CastMemory = { remembersAsOf: { branchId: number | null; date: StoryDate } | null; nothingBefore: StoryDate | null }` (import `StoryDate` from wherever `characters/versions.ts` imports it);
- `castMemoryOf(row)`: the Memory of a row carrying the seven columns (a null year → null for that value; the branch rides only with a year);
- `castMemoryColumns(memory)`: the seven columns for a `CastMemory` (nulls for a null value);
- `MEMORY_COLUMN_KEYS`: the seven TS keys, as a `const` tuple;
- `castMemoryRefusal(memory): string | null` — the refusals a person's save gets, in these exact words:
  - Nothing before later than Remembers as of (by `compareDates`, the ordering key — find it in `src/lib/shared/`; never a hand-rolled comparison): `Nothing before can't be later than Remembers as of.`
  - Remembers as of with no year: `Remembers as of needs a date: a year at least.`
  (The date-landing check against the book's calendar and "a line of this lorebook" are the socket's, in a later brief.)
Plus `src/lib/shared/lorebooks/castMemory.test.ts` (plain unit test).

### 3. The version writer (`characters/versions.ts`)

Owner correction (2026-11-18), verbatim: *"A new version never loses its Memory. … every new cast version is built by `copyOf` (`characters/versions.ts` 1448–1481) from `profileOf(source)` (`shared/characters/profile.ts:126`), which returns profile fields only. cm-A makes `copyOf` carry the seven Memory columns from the source (never overridden by `place`), with one test per path that creates a version: a run's story write (`storyWrite` 2046–2066); a person adding a change at a new date (`authorWrite` 1838–1862); a person editing a session-written version a line still reads (the retire-and-copy in `editCastVersion` 2243–2262, a Memory-only edit included); **Update ‹member› to card version** (`updateMemberToCardVersion` → `retireAndCopyCastVersion`, 785, 893–933); a card link, swap or unlink (`reparentCastVersions` ~1182). Back / Forward and the new-member paths already spread the row."* Re-verify every line number; if one of those paths does NOT go through `copyOf`, make it carry the seven columns the same way and say so.

- `copyOf` spreads `castMemoryColumns(castMemoryOf(source))` before `...place`; `place`'s `Pick` stays without them.
- **A run never writes Memory:** it stays out of `CastVersionChanges` (~1372) and `changeKeysOf` keeps refusing any other key. Test that a `changes` naming a Memory key is refused.
- `editCastVersion` (~2140) gains an optional `memory?: Partial<CastMemory>` on its `edit` param (a key left out = unchanged; `null` = clear that value). It counts as an edit (a Memory-only edit is not `NO_EDIT`); an edit whose Memory equals the row's and has nothing else is `NO_EDIT`. The merged Memory (row's, with the edit's keys over it) is refused with `castMemoryRefusal` (throw `new Error(sentence)`). In place: the seven columns are set with the other changes. Retire-and-copy: the copy carries the row's Memory (through `copyOf`) and then the edit's. `updateCastVersion` passes it through (its `edit` type follows `editCastVersion`'s). Memory edits record no redline in this brief.

### 4. The copy paths

Re-verify each line number first.
- **Duplicate** (`lorebooks/tableRegistry.ts` 847–866): it spreads the row and remaps `branchId` through `maps.branches`; remap `remembersAsOfBranchId` the same way (null stays null).
- **Timeless copy** (`lorebooks/timelessCopy.ts` ~386–434): clears both values (all seven columns null), as it clears the version's own date.
- **Fold into parent** (`lorebooks/foldInParent.ts` 1462–1490, 1541–1580, Apply): remaps `remembersAsOfBranchId` through `maps.branches` wherever `branchId` is remapped.
- **Merge** (`sockets/narrativeGraph.merge.ts`): the surviving member keeps its own Memory; a Memory line that is not a line of the target lorebook is cleared (Memory line → null with its date kept is WRONG: clear the whole "Remembers as of" value, keep "Nothing before"). **Merge undo** (`restoreCastVersions` ~646–727): the logged base's Memory is restored; a restored row whose Memory line has been deleted since is moved to its surviving line — the nearest existing ancestor line (`forkedFromBranchId` walk; main = null at the end) — so the insert cannot fail the foreign key (the skip test at ~621–623 checks only the row's own `branchId`).
- **The lorebook file is frozen** (owner 2026-11-16: "We aren't ready to re-enable exports"): do not add the columns to the export format. In `sockets/lorebooks.roundTrip.int.test.ts`, add `remembersAsOfBranchId: "branch"` to `REFS` for the versions table (~564–633), and list the seven columns wherever the test classifies columns as not carried, marked "not carried, by ruling" (follow how the test already lists such columns).
- The session branch copy and starter kits insert no versions (verify with one grep each and say so).

## Rules (quoted)

- CLAUDE.md: "Migrations are **generated** (`db:generate`). A new migration's index must exceed the highest applied or it is *silently skipped*. Never seed a row at a hardcoded id." · "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently." · "0.6 is in users' hands. A change to stored data or ids ships with a forward migration or boot pass and a test that a second boot changes nothing."
- A transaction abort detector is live in tests: a transaction body that catches a failed statement and carries on throws. Do not catch-and-continue inside a transaction.
- Comments state the rule, never history (the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses "no longer", "used to", "previously", "now").
- It is a **session**, never a *chat*. No other product's name in any file.
- New names in this brief are ruled (the column names above, `CastMemory`, `castMemory.ts`). Any other new exported name or file: stop and ask in your report.

## Files owned

`src/lib/server/db/schema.ts`, the generated `drizzle/<new>.sql`, `drizzle/meta/<new>_snapshot.json`, `drizzle/meta/_journal.json`, `characters/versions.ts`, `lorebooks/tableRegistry.ts`, `lorebooks/timelessCopy.ts`, `lorebooks/foldInParent.ts`, `sockets/narrativeGraph.merge.ts`, `sockets/lorebooks.roundTrip.int.test.ts`, new `src/lib/shared/lorebooks/castMemory.ts` + `castMemory.test.ts`, new `characters/versions.memory.int.test.ts`, new `db/castMemory<NNNN>.int.test.ts` (NNNN = the generated index).

Readable: anything. Out of scope: sockets (`amendments.ts`), the read path, any client file, docs, NOMENCLATURE, the SDK.

## Tests (Done means)

- New `db/castMemory<NNNN>.int.test.ts`, on the pattern of `db/entryDecay0162.int.test.ts` (`migrationsFolderThrough("<previous tag>")`, then the full chain): a row from before keeps every value with the seven columns null; the check refuses a branch without a year, a day without a month, a Memory on a card version; a second boot (`migrate` again) changes nothing.
- New `characters/versions.memory.int.test.ts`: one test per creating path above (the copy carries all seven); a Memory-only edit in place and on the retire-and-copy path; each refusal sentence; a run's `changes` with a Memory key is refused; the duplicate remaps the line; the timeless copy clears; the fold remaps; merge keeps the survivor's and clears a foreign line; merge undo moves a deleted line's Memory up. Find the existing tests' fixture helpers for each copier (grep the copier's existing `*.int.test.ts`) and reuse them.
- Existing: `sockets/lorebooks.roundTrip.int.test.ts`, the existing int tests of `characters/versions.ts`, `lorebooks/timelessCopy`, `lorebooks/foldInParent`, `sockets/narrativeGraph.merge` (grep for their names) must stay green.

Run tests only like this, one run at a time, always naming paths (never pipe vitest into `head`):
```
until ! pgrep -f "^node .*vitest" >/dev/null; do sleep 5; done
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > plans/cm-1-w1-<n>.log 2>&1"
```
Int tests that open a DB inside an `it` need a 60 s timeout. Typecheck at the end: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report errors in your files only; others are other lanes'). `npx prettier --check` on each file you changed.

## Stop and ask when

CLAUDE.md §Decisions applies; a name not given here is needed; the generated migration touches anything else; a creating path cannot carry the Memory without changing its signature beyond the above.

## Report

Return in your final message (do not write a report file): changed files; the migration file name and index; each creating path and how it carries the Memory (file:line); each copier; tests run with pass/fail counts and log paths; anything you could not do; **Noticed, not done**.
