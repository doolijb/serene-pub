# BRIEF — build lane `cm-1` — cast Memory: a character may read as of its own point (programme 1.5)

Repos `/home/jody/github/serene-pub` (app), `/home/jody/github/serene-pub-sdk` (SDK: edit it there; never
`git checkout / restore / stash` in it). Supervisor: read `.claude/guides/multi-agent.md`, then
`plans/INVENTORY-memory-distances-repairs-2026-11-17.md` part 1 (**re-verify every file:line**),
`plans/PLAN-entry-time-and-lines-2026-11-14.md` 55–130 (the ruled design, the read path, rule 7) and 215–230
(★1, ★13), `plans/REPORT-kn-2a-2026-11-16.md` and `plans/REPORT-wt-1b-2026-11-17.md` (the two per-speaker read
params, how the speaker is resolved once in the host's lore read, the panel's one switch per pipeline),
`plans/REPORT-tm-1-2026-11-16.md` / `-tm-2-` (with the timeline off, story time plays no part: `timelessNull`,
`reading.timelineOff`), `docs/lorebook-cast.md`, `docs/lorebook-time.md`, `STYLE-GUIDE.md` (advanced folds;
one sentence of help; date fields), `NOMENCLATURE.md` §1, §24 and rows **reading**, **line**, **moment**,
**cast version**, **known**.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Both repos are staged by the lead: run no git command that changes the index or the working tree. `npx prettier
--check` only, never `--write`. **Migration: generated only** (`npm run db:generate`; never hand-written; its
index must exceed the highest applied, 0168: check `drizzle/meta/_journal.json`; add the column(s) to
`db/schema.ts` and generate in the **same** change; no row seeded at a fixed id; a test that a second boot
changes nothing). Never `npm test` / `npm run build` at the SDK root; `sdk:build` only from the app root after
checking no dev / preview server (`pgrep -af "vite"`; the Svelte language server's esbuild does not count; an
isolated walk instance may be running a built server on another port: that is not a `vite dev`, but **ask
`pgrep -af "node build"` too and wait for it to end before `sdk:build`**) and no vitest is up. Tests only as
`systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > plans/cm-1-<n>.log 2>&1"`
(always at least one path), one at a time, after `until ! pgrep -f "^node .*vitest" >/dev/null; do sleep 5; done`.
`NODE_OPTIONS=--max-old-space-size=10240` for `tsc` and `npm run check`. Inside `db.transaction` only `tx`. No
full run, no `npm run build`.

## Owner

2026-11-13: "That works, make it an advanced fold on the cast member. Also provide a vertical time view like i
suggested for other entries" · "I think we need to simplify that to one mechanism though we can display it in
different ways." Ruled 2026-11-14 ("Lets go with all your recommendations", ★1, ★13): "a cast version's
**Memory** is a reading (line and date) plus one optional date, *nothing before*, that applies to events. Time
travel, a mind in a younger body, a time loop and amnesia are these two values." Stored on the
`character_versions` row (new, a migration). Read path step 1: "pick the reading: the session's, or the
speaking character's own Memory". Rule 7: "A Memory naming a deleted line falls back to the line it forked
from, and says so." 2026-11-15: "When querying on a characters history/knowledge, have it be a toggle that's
on by default". Standing: with the Timeline off, dates play no part; a narrator voicing everyone reads all;
comprehension and fidelity first; the model is never told what a character does not know.

## What Memory is (do not widen it)

Two values on a cast version, both optional, both empty by default (then the character reads as the session
does, exactly as today): **a reading** (a line of the lorebook and a story date on it) and **nothing before**
(a story date). They change only **what that character reads when it is the speaker of a turn**. It is not a
list of what the member saw (the Timeline tab shows a member's scenes; the Knows tab shows ties).

## Build

1. **Storage (migration).** On `character_versions`: the Memory's line (a reference to the lorebook's line /
   branch, nullable) and date parts (year, month, day, nullable), and *nothing before*'s date parts (nullable):
   follow how a version's own date and line are stored on that row (`db/schema.ts` ~9700–9790) for column
   shapes and naming (§24; ★ names). Generated migration; export / duplicate / branch-copy paths that copy a
   cast version carry the new columns the way they carry the version's own date (find every copier of
   `character_versions`: the lorebook duplicate, the session branch copy, the notes overlay, starter kits; the
   lorebook **file** is frozen: do not add the columns to the export format (owner 2026-11-16: "We aren't ready
   to re-enable exports"); the io round-trip test's column classification must list them as "not carried, by
   ruling").
2. **The save door.** The cast version's existing save path (find it: `characterVersions:*` /
   `writeMemberEdit`) accepts and validates the values: the line must be a line of this lorebook; a date must
   land on the lorebook's calendar (`assertDateLands`); *nothing before* may not be after the Memory's date
   when both are set (refuse in words, ★); only whoever may edit that version may set them. A Memory dated
   after the story's now is **allowed** (foreknowledge).
3. **The fold.** On the Member tab's version zone in `client/lorebooks/CastWorkspace.svelte`, behind **Show
   advanced controls** (`showsAdvancedControls`, `client/advancedControls.ts`; the cast workspace does not use
   it yet: follow `BookSettings.svelte`), a fold 🚧 **Memory** (★ label) with: *Remembers as of* — a line pick
   and a date (reuse the existing line + date control the workspace or `SessionLorebookReading` uses; do not
   build a seventh date form: if none is reusable as a component, use the smallest existing one and say so)
   and *Nothing before* — a date; each with one sentence of help (★); a **Clear** for each. Shown only when the
   lorebook keeps a timeline (with the Timeline off the fold is absent, and stored values are kept untouched).
   The owner's "vertical time view" for a cast member already exists as the Timeline tab: verify and say so; do
   not build another.
4. **The read.** In the host's lore read, where the speaker is already resolved for `knownToSpeaker` and
   `speakerInCast` (`pipelines/runtime/host.read.lorebookEntries.ts`), and in the earlier-scenes read: when the
   speaker's cast version **in force** has a Memory:
   - **the reading** replaces the session's reading for that speaker's lore reads: entries, versions, links
     and history are read at `readingOf(line, date)` (`state/reading.ts:217`) instead of the session's reading;
   - ***nothing before*** leaves out **events** dated before it for that speaker: history days, scene
     summaries and earlier scenes (not undated lore, not Perpetual entries);
   - a narrator turn, a turn with no single speaker, or a speaker with no Memory reads exactly as today
     (prompt bytes identical);
   - the session's transcript in the window is not filtered (as with the other two params);
   - **rule 7:** a Memory whose line was deleted falls back to the line it forked from (walk up until a line
     exists; main at the end) and the receipt says so (★ sentence).
   Receipts: one line per read in the manner of the other two filters (★). Statement cost: the speaker's
   version is already loaded for the cast read; the Memory rides on it: no extra statement when no Memory is
   set (prove against `plans/perf-2-shas-final.txt`: both baselines byte-identical in shas **and** counts).
5. **The switch.** One on-by-default read param, in the manner of `knownToSpeaker` and `speakerInCast`
   (boolean, default `true`, declared on the same reads that carry `speakerInCast`, placed after it; name by
   §24, ★), read by the host from the query that asked, and gathered by the panel into one switch per pipeline
   (`pipelines/config/panel/ganged.ts` `GANGED_PARAMS` is a table: add the entry). Off → the speaker reads as
   the session does. SDK: the param on the contracts, doc comments, the guide, `INTEGRATING.md`; `sdk:build`;
   registry hashes re-pinned with "(was …)"; param-enumerating tests re-pinned (old → new).
6. **Timeline off:** Memory plays no part (the fold is absent, the read ignores stored values); test.
7. **Docs and names:** `docs/lorebook-cast.md` (Memory: what the two values do, with the four examples the
   ruling names), `docs/lorebook-time.md`, `docs/pipelines.md` (the third switch), `NOMENCLATURE.md` (a
   **Memory** row with its charter: purpose, why it exists, what it owns, what it does not — the Timeline tab
   and the Knows tab own the other two things; §25).

## Tests

Storage: the migration applies; a second boot changes nothing; copies carry the columns; the lorebook file
does not. Save door: each refusal; foreknowledge allowed. Read: a fixture world with two lines and dated
entries: a speaker with a Memory on the other line at an earlier date reads that line's entries as of that
date; *nothing before* drops earlier history days and scene summaries and keeps Perpetual lore; a deleted
line falls back with the receipt; narrator turn and param off are byte-identical to today; the Timeline off.
Panel: the one switch. Both prompt baselines byte-identical with unchanged counts. DOM: the fold shows only
with advanced controls on and a timeline; saves; Clear. SDK suite: the four known failures only. `tsc` 0;
`npm run check` 0 errors in lane files.

## Workers (at most 2 at once; sequential on a shared file)

1: the migration, the save door, the copiers, the SDK param and its build. 2: the read, the receipts, the
fixture world, the panel entry. Then 3: the fold and docs. Briefs `plans/briefs/BRIEF-cm-1-w<n>.md`.

## Stop and ask when

CLAUDE.md §Decisions applies; a cast version cannot name a line without a new table; "the version in force
for the speaker" is ambiguous on a branch (state the rule the cast read uses and follow it); the read would
cost a statement when no Memory is set; a prompt baseline moves; the reusable date control does not exist and
a new one would be the seventh.

## Report

Final message = the report (lead saves `plans/REPORT-cm-1-<date>.md`): the columns and migration index; the
save door's rules; the fold (labels and sentences ★); the read (what each value changes, rule 7, receipts ★);
the param (name ★) and the panel; statement counts; tests; **Noticed, not done**. Under about 700 words.

## HELD (2026-11-17) — cold review; waits on the owner (rulings page CM1–CM4 / D74)

Not launched. The design holds; corrections for the rewrite:
1. **The read.** `sessionReadingOf` (`state/reading.ts` 331–380) carries `holderBookId` (the notes overlays),
   `sessionCuts` and `timelineOff`, which `readingOf` (217) does not: build the speaker's reading as the
   **session's reading with only the line and moment swapped**. Pick the version in force at the **session's**
   reading (the body), take its Memory once, never re-resolve the cast at the Memory's reading (the book memo
   is keyed by the reading, `host.read.lorebookEntries.ts:255`; the cast inside it resolves at that reading,
   :357). The speaker's own profile stays at the session's reading. Cost, stated honestly: one extra book read
   whenever a Memory is set; zero extra statements when none is.
2. **Rule 7 cannot work as written:** `amendments:deleteBranch` deletes the branch row
   (`sockets/amendments.ts` ~2406) and the existing `branchId` key cascades (`db/schema.ts:9727`). No cascade
   for the Memory's line: `deleteBranch` **moves Memories on that line to its parent in the same transaction**,
   as it already moves sessions (~2379–2386), and says so in the delete's result (★: it changes the delete flow).
3. **Copiers, corrected:** the duplicate (`lorebooks/tableRegistry.ts` 853–866) spreads the row and remaps only
   `branchId`: the new line column must be remapped through `maps.branches`; `lorebooks/timelessCopy.ts`
   386–434 clears both values (as it clears the version's own date); `lorebooks/foldInParent.ts` 1462–1480,
   1541–1568 (Apply); `sockets/narrativeGraph.merge.ts` 702–725 (clear or remap). The session branch copy and
   starter kits insert no versions. An overlay row lives in the notes while the line belongs to the attached
   lorebook: validate "a line of this lorebook" against the lorebook of the member the overlay stands for
   (`overlay_of`). `writeCastVersion` copies the version in force (`characters/versions.ts` 1672–1676), so a
   Memory carries forward to new versions: intended. Keep the Memory out of the change keys a pipeline can
   write (a person's setting). Round-trip test: add the line column to `REFS` as `"branch"`
   (`sockets/lorebooks.roundTrip.int.test.ts` 622–633).
4. **The "vertical time view" is the versions rail** (`VersionRail`, `CastWorkspace.svelte` 104, 2394; built
   2026-11-14), not the Timeline tab.
5. **Invariants with tests:** a Memory never moves write dating (`host.loreWrites.ts` 263–266, 407–410), the
   clock, or `current-date`.
6. **UI:** reuse `SessionLorebookReading` (32–70) through `lorebookId` and bindable `branchId` / `clock` with
   copy props (its wording is about sessions; a null clock means "follows the line's present", while a Memory
   needs a date), or `VersionDateDialog`.
7. **Cut:** A storage, copiers, save door, the `deleteBranch` move ‖ the SDK param and the panel entry (under
   Advanced); B the read and its fixture; C the fold and docs.

---

## Refresh 2026-11-18 — rules over everything above where they differ

Supervisor lane (five parts cm-A … cm-E). Read `.claude/guides/multi-agent.md` and `plans/briefs/BRIEF-r4-common.md` first. Report: `plans/REPORT-cm-1-2026-11-18.md` (if the Write tool refuses that path, return the full report in your final message).

**Rulings (owner, 2026-11-18):** CM1 "Fold: Memory. Fields: "Remembers as of ‹line, date›" and "Nothing before ‹date›"". CM2 nothing-before drops "Events only: history days, scene summaries and earlier scenes". CM3 the prompt shows "The session's date: the body is in the present". CM4 "Deleting a line moves Memories on it to the parent line, and the delete says how many".

**What changes in the text above:** Rule 7 (the read-time fallback for a deleted line, its receipt and its test) is removed: CM4 moves the Memory at the delete. The ★ labels are ruled (CM1). The date control is `src/lib/client/components/inputs/StoryDateField.svelte`. The highest migration is whatever `drizzle/meta/_journal.json` says at generation (0172 or later; check immediately before generating). Storage stays on the `character_versions` row (ruling 2026-11-14): the fold edits the version shown on the rail.

### Stored (cm-A; the only part with a migration; owns `db/schema.ts`)
On `character_versions`, cast versions only, all nullable, no defaults: `remembers_as_of_branch_id` (FK `lorebook_branches`, `set null` as a backstop only; null = the main line), `remembers_as_of_year`, `_month`, `_day` (a null year = no Memory: the character reads as the session does), `nothing_before_year`, `_month`, `_day` (a null year = no bar). Checks: the branch is null unless the year is set; the usual date-part check. One generated migration; no back-fill; no boot pass; a second boot changes nothing.
Copiers: duplicate (`lorebooks/tableRegistry.ts` 847–866) remaps the Memory line through `maps.branches`; timeless copy (`lorebooks/timelessCopy.ts` ~386–420) clears both values; a session-start copy goes through the duplicate; merge (`sockets/narrativeGraph.merge.ts` ~692) keeps the surviving member's Memory and clears a line that is not the target lorebook's; Back needs nothing; the lorebook file does not carry it. A run never writes Memory (it stays out of `CastVersionChanges`, `characters/versions.ts` ~1394); a run's story write on an unlocked member copies the version in force, Memory included (1694–1723).
Files: `db/schema.ts`, generated `drizzle/*`, `characters/versions.ts`, `lorebooks/tableRegistry.ts`, `lorebooks/timelessCopy.ts`, `lorebooks/foldInParent.ts`, `sockets/narrativeGraph.merge.ts`, `sockets/lorebooks.roundTrip.int.test.ts`, new `characters/versions.memory.int.test.ts`.

### Save door and delete-a-line (cm-B, after A)
Memory travels as its own key on the cast-version edit (`updateCastVersion` callers, `sockets/amendments.ts` ~1511, ~1550), not inside `changes`. A person may set it on a locked member (the lock stops runs only); a provided lorebook refuses through the existing checks; "Nothing before" later than "Remembers as of" is refused: *Nothing before can't be later than Remembers as of.* (the read tolerates a stored pair that violates it and reads no events). A date is required in Remembers as of (year at least).
Delete (`amendments:deleteBranch`, `sockets/amendments.ts` 2260–2443; transaction 2307–2423): every Memory on the deleted line moves to the line it forked from (`survivingLineOf`, `shared/lorebooks/lineReading.ts` 187–197; a root fork's parent is main = null), keyed on the Memory line column alone (overlay rows in a session's notes can name a line of the attached lorebook). A Memory dated later than the fork point goes back to the fork date, exactly as a session's clock does (`clockPastDeleted`, `lineReading.ts` ~210). N counts characters (distinct cast members). The count exists before the press: each line row carries it (`bookLinesReply`, `sockets/lorebookStoryTime.ts` ~139) and the response echoes it. Sentences in the confirmation (`client/lorebooks/time/deleteLine.ts` 24–49, `BranchChip.svelte` 262–274): *‹N› characters whose Memory is on it will remember as of ‹parent›, the line it forked from.* (singular *1 character whose Memory is on it will…*); with a fork date and at least one later Memory: *A Memory later than ‹date›, where ‹line› forked, goes back to ‹date›.* Both omitted when N is 0.
Files: new `shared/lorebooks/castMemory.ts` + test, `sockets/amendments.ts`, `shared/sockets/types.ts`, `client/sockets/typedSocket.ts`, `sockets/lorebookStoryTime.ts`, `client/lorebooks/time/deleteLine.ts` + test, `BranchChip.svelte`, `sockets/amendments.deleteBranch.int.test.ts`, new `sockets/amendments.castMemory.int.test.ts`, `sockets/lorebookLines.int.test.ts`.

### The read (cm-C, after A; may run beside B)
The version in force is picked at the session's reading (the body). Its Memory swaps only line and moment on the session's reading, for the speaker's lore reads:
- Lore entries, versions, links, history days: `pipelines/runtime/host.read.lorebookEntries.ts` (`sessionReadingOf` ~202, speaker ~218, the book memo keyed by reading ~255): pass the speaker's swapped reading to `readBook`.
- **Nothing before** drops dated events earlier than the bar by `compareDates`: history days, attended-day summaries (same file ~999–1041: filter the `out` rows by date), earlier scenes (`scenes/earlierScenes.ts` ~46, filtered in the binding `pipelines/runtime/bindings.outlets.ts` ~249 by `openedStoryClock`). It never drops undated lore, Perpetual entries, knowledge ties (`lorebooks/entryKnowledge.ts` ~319), presences (`sessions/firsthandFilter.ts` ~359) or the transcript window. Tests: ties and presences byte-identical with and without a Memory.
- **What the character lived through in THIS session is kept.** The session's own notes days and its earlier scenes are not cut by "Remembers as of" (the character was there in body); only "Nothing before" applies to them. This is the lead's choice and is asked of the owner as CM5: build it this way, in one clearly named place, so the other answer is a one-line change.
- The speaker's own profile and cast (`host.read.sessionCast.ts` 264, 399, `membersAsRead`) stay at the session's reading; `cast/memberAsRead` surfaces the Memory columns so no statement is added.
- **CM3:** `currentDate` (`core:var/current-date@1`; `pipelines/prompt/assemble.ts` `currentDateOf` ~344, from `storyTime.now`) stays the session's. Close the hole at `assemble.ts` 373–378: when `now` is null it falls back to the newest allocated history entry, which with a Memory on another line would print the Memory's date — the fallback must use the session's reading, never the speaker's Memory. Test it.
- Memory adds no text to any prompt; receipts go to the run log. Timeline off: the read ignores the values, stored values are kept. A narrator turn, the param off, and no Memory set are byte-identical to today (both prompt baselines, unchanged statement counts).
Files: `state/reading.ts`, `cast/memberAsRead.ts`, `host.read.lorebookEntries.ts`, `bindings.outlets.ts`, `prompt/assemble.ts`, new `sessions/speakerMemory.ts` + test, new `pipelines/runtime/speakerMemory.reads.int.test.ts`, `pipelines/runtime/earlierScenesQuery.int.test.ts`.

### The switch, panel and SDK (cm-D, after C; only when the SDK is free)
One on-by-default read param `speakerMemory` beside `speakerInCast` (`pipelines/config/panel/ganged.ts` ~41; SDK `contracts/src/queries.ts`, `INTEGRATING.md`, `guides/genres-presets-and-routines.md`, new `sdk-tests/speakerMemory.test.ts`, the registry-hash and param-enumerating tests). Additive.

### The fold and docs (cm-E, after B)
New `client/lorebooks/time/CastMemory.svelte` + `castMemory.dom.test.svelte.ts`; `client/lorebooks/CastWorkspace.svelte` (the version zone ~2508–2606, behind `showsAdvancedControls`), `CastWorkspaceFixture.svelte`; fold **Memory**; **Remembers as of**: the lorebook's lines as today's flat list (the navigator's picker replaces it later) plus `StoryDateField`, starting from the lorebook's present (`bookPresentOf`, `versions.ts` ~1203), never 1-1-1; **Nothing before**: `StoryDateField`; each with **Clear**; one help sentence per field (provisional copy, listed in the report). Read-only on a provided lorebook (`book.readOnly`, `CastWorkspace.svelte` ~254); absent with the timeline off. Docs: `docs/lorebook-cast.md`, `docs/lorebook-time.md`, `docs/pipelines.md`; NOMENCLATURE (the Memory row, §25).

### Order and other lanes
A → (B ∥ C) → E; D last, when no other lane is in the SDK. Turn-control lanes are generating migrations and editing `db/schema.ts` and the SDK today: cm-A starts only when the lead says `db/schema.ts` is free.

## Cold review corrections (2026-11-18) — these rule over the Refresh where they differ

1. **A new version never loses its Memory.** The Refresh's claim that a run's story write already carries it is wrong: every new cast version is built by `copyOf` (`characters/versions.ts` 1448–1481) from `profileOf(source)` (`shared/characters/profile.ts:126`), which returns profile fields only. cm-A makes `copyOf` carry the seven Memory columns from the source (never overridden by `place`), with one test per path that creates a version: a run's story write (`storyWrite` 2046–2066); a person adding a change at a new date (`authorWrite` 1838–1862); a person editing a session-written version a line still reads (the retire-and-copy in `editCastVersion` 2243–2262, a Memory-only edit included); **Update ‹member› to card version** (`updateMemberToCardVersion` → `retireAndCopyCastVersion`, 785, 893–933); a card link, swap or unlink (`reparentCastVersions` ~1182). Back / Forward and the new-member paths already spread the row.
   - Merge undo (`sockets/narrativeGraph.merge.ts` `restoreCastVersions` 646–727, not "~692"): the logged base's Memory is restored; a restored row whose Memory line has been deleted since is moved to its surviving line (or cleared), so the insert cannot fail the foreign key (the skip test at 621–623 checks only the row's own `branchId`).
   - The fold (`lorebooks/foldInParent.ts` 1482–1490, 1573ff) remaps the Memory line through `maps.branches`.
   - The fold in the cast workspace edits the version shown on the rail. When that version is not the one in force at the lorebook's present, the fold says so in one sentence (provisional copy; list it).
2. **The swap reaches links and relationships; the cast does not move.** Links come from `readGraphEntryLinks(db, sessionId)` (`utils/graphEntryLinks.ts` 85–109) and the relationship reads (`pipelines/runtime/bindings.relationships.ts`: `relationships-known`, `relationship-search`, perspectives), which always take `sessionReadingOf`: thread an optional reading into both and pass the speaker's swapped reading, so a character is never told of a relationship formed after their Memory. Both files join cm-C's Files owned. Inside `readBook` the cast is still resolved at the SESSION's reading (`membersAsRead(db, ids, { reading })`, `host.read.lorebookEntries.ts` 355–358): only entries and overlays swap; names and tags never read as of the Memory moment.
3. **"What the character lived through in this session"** (the lead's choice, asked as CM5) is defined as: the history entries behind THIS session's scenes (`scenes.history_entry_id`, read at `host.read.lorebookEntries.ts` 1002–1007 through `sessionSceneCastsOf`), taken from the session-reading book read (already memoised) and unioned into the speaker's rows behind one named flag in one place. Other lore this session filed (a room, an item) follows the Memory like any lore. Say so in the report.
4. **Earlier scenes.** The earlier-scenes binding knows the speaker only where the `firsthandFor` port is wired (`bindings.outlets.ts` 250–262), and no shipped pipeline wires it. Do not wire it. Carry the speaker's Memory on the run scope from the lore read that already holds it (no extra statement when no Memory is set), apply **Nothing before** to earlier scenes where the speaker is known, and report plainly that in the shipped genres that part of CM2 does not take effect until the port is wired (a ★ for the owner; it would move the prompt baselines).
5. **The delete's count and move say only true things** (cm-B): count only Memories on versions whose own `branch_id` is not the deleted line (versions written ON the deleted line are deleted with it; the existing warning in `client/lorebooks/time/deleteLine.ts` ~25 gains "cast versions" in its list of what goes); count distinct characters as `coalesce(overlay_of, id)` (a member and its overlay in a session's notes are one character); when the move puts a Memory back to the fork date, **Nothing before** is clamped to the same date in the same move if it would otherwise be later.

**CM5 ruled (owner, 2026-11-18):** "Yes: what the character lived through in this session is theirs". Correction 3 above is the rule, no longer the lead's choice.
