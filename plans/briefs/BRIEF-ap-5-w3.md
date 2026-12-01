# BRIEF ap-5-w3 — `copyNamedRows`: copy what one session names into its notes and point everything at the copies — 2026-11-20

Supervisor: lane ap-5 (`plans/briefs/BRIEF-ap-5.md`). App repo only: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (why)
Owner rulings: AP6 (2026-11-18) "Remove both: the lorebook becomes exactly what the source ships"; AP8 (2026-11-18) "Before deleting, copy each row a session points at into that session's notes". Standing: the merge into notes (`lorebooks/foldInParent.ts`) is the copy path, never a new clone-and-move verb; a session's notes have no name; branches, presences and scenes captured from play are never deleted or replaced by an update.

A later part (ap-5b) deletes, at a plugin update, the entries and cast members the file no longer ships ("doomed" rows) from the provided lorebook P. Before that, for each session S that names one of them, it calls your `copyNamedRows`, which copies exactly the doomed rows S names into S's notes N and points every reference S and N hold at the copies, so the delete then takes nothing of S's and S reads the same. A peer worker (w4) writes `lorebooks/copyNamedRows.int.test.ts` at the same time against the API below — **keep the API exactly as written**; if you must change it, say so first thing in your report.

Already built (read them, don't edit them):
- `lorebooks/tableRegistry.ts`: `copyLorebookTables(t, from, to, { keepTurnTies: true, only: { entries, bindings, line } })` — the subset copy (only named rows; their amendments and versions on `line` with the fork cut, their template stat values and configs read as `rowsOnReading` reads them, sheets, sprite sets, gallery; never lines, scenes, links, presences, tags, suggestions, the world `lorebook` values; every copy on N's main; fresh member tags; a `historyEntryId` / `remembersAsOfBranchId` the maps lack is kept as it is).
- `lorebooks/foldInParent.ts` exports: `FoldContext` (with `subset: boolean`), `FoldedMember`, `snapshotOwn`, `findFoldedMembers(t, parentId, ownId, only?)`, `releaseCards`, `notesMemberNumbers`, `foldMembers`, `rewriteOwnRows`, `moveSessionRows`, `repointMembers`, `refileMemberRows`, `carryAncestorOverlays`, `carryOverlays`, `retagNotesMembers`, `dropNotesMembers`, `repointHeldAmendments`, `repointRedlines`. Read `foldInParent` (~1810–1980) for the order the merge runs them in.
- `state/sessionLoreRefs.ts`: `moveSessionLoreRefs(tx, sessionId, entries)`.
- `state/entriesOnReading.ts`: a held amendment the notes keep on their own entry is read.
- `lorebooks/starterKits.ts` ~575 `makeCopyCardless(tx, lorebookId, only?)`; `lorebooks/ownBook.ts` `ownBookOf` / `ownBookFor`; `state/reading.ts` `sessionReadingOf`, `lineOfReading`; `shared/lorebooks/lineReading.ts` `MAIN_LINE`.

## Files owned
- `lorebooks/copyNamedRows.ts` (new). Nothing else.

## The API (exact)
```ts
/** Rows of one lorebook, by table. */
export interface NamedRows { entries: ReadonlySet<number>; bindings: ReadonlySet<number> }

/** One reference outside the lorebook that names one of its rows. */
export interface NameHit {
	/** Which reference, e.g. "entry_amendments.entry_id (held)", "session_characters.cast_member_id". */
	reference: string
	/** The session whose row or notes hold it; null when no session does. */
	sessionId: number | null
	kind: "entry" | "member"
	/** The row of the lorebook it names. */
	id: number
}

/** Every reference outside `lorebookId` that names one of `rows`; with `sessionId`, only that session's own rows and its notes' rows. */
export async function namesOf(t: Db, lorebookId: number, rows: NamedRows, sessionId?: number): Promise<NameHit[]>

/** The sessions that name one of `rows`, by id, ascending (`namesOf`'s sessions). */
export async function sessionsNaming(t: Db, lorebookId: number, rows: NamedRows): Promise<number[]>

export interface CopyNamedResult {
	/** The session's notes; null when the session named nothing and nothing was written. */
	notesId: number | null
	/** The source ids copied. */
	copied: { entries: number[]; bindings: number[] }
	maps: IdMaps
	/** Seats whose member moved, for the caller to announce after commit. */
	seatChanges: SeatChange[]
}

/** Copy the rows of `rows` this session names into its notes and point everything it and its notes hold at the copies. Runs on the caller's transaction only. */
export async function copyNamedRows(t: Db, input: { sessionId: number; lorebookId: number; rows: NamedRows }): Promise<CopyNamedResult>
```

## `namesOf` — one list of references, used three ways (which sessions, which rows, and ap-5b's "nothing left" check)
Write the references as ONE list (an array of small specs, each a query returning `{ sessionId, id }`), so the three uses cannot drift. Every one of these, outside P only (a row of P itself is never a hit):
- **To an entry:** `entry_amendments.entry_id` held (`base` not null) in a session's notes; `lore_redlines.entry_id` with a `session_id`; `narrative_relationships.from_entry_id` / `to_entry_id` / `history_entry_id` in a notes book; `lorebook_entries.anchor_entry_id` and `scenes.history_entry_id` in a notes book; every other `history_entry_id` on a notes book's rows (`lorebook_bindings`, `entry_amendments`, `character_versions`, template `attribute_values` / `attribute_configs` of the notes' owners) and on a session's own rows (`attribute_values`, `attribute_configs`, `state_proposals`); owner ids of kind `location` / `session_location` on `attribute_values`, `attribute_configs`, `owner_sheets`, `zone_contents`, `attribute_carries` with a `session_id`; pack and place refs `{ entryId }` in session values (reuse `sessionLoreRefHolders`' scan rule from `state/sessionLoreRefs.ts`, or its query shape); `lore_imprints` / `lore_sources` entry subjects with a session; `ranking_subject_stats` (`lore-entry`, session) and `ranking_decisions` of a session's rankings; a notes book's `extra_json.ruleFed` (`entryFields`, `placeValues` keys).
- **To a cast member:** `scene_characters.binding_id` of a notes book's scenes; `session_characters` / `session_personas.cast_member_id`; `messages` / `session_messages.cast_member_id` (check which columns exist; `repointSpeakerStamps` in `messages/store.ts` shows what a speaker stamp is); `lorebook_bindings.overlay_of` and `parent_node_id` and `lorebook_entries.anchor_binding_id` in a notes book; `narrative_relationships.from_node_id` / `to_node_id` in a notes book; `binding_suggestions.resolved_binding_id` in a notes book; owner ids of kind `cast_member` with a `session_id` on the attribute tables above; `state_proposals.payload.owner` (`cast_member`, and `location` for entries); a notes book's `extra_json.ruleFed.castStates` keys. Member refs in `session_tags`, `session_changes`, `session_imprints`, `widget_settings`: read how `rekeySessionRefs` (`sessions/seatKeys.ts` ~1707) finds them; include them if it can be done as a query on those tables, else leave them out and say so (they move with the rest whenever anything else is named).
- A notes book is `lorebooks.session_id` not null (its session is that id). A reference in a lorebook that is neither P nor a session's notes is a hit with `sessionId: null`.
- `sessionsNaming` = the distinct non-null sessions of `namesOf`, ascending.

## `copyNamedRows` — what it does, in order
1. `named = namesOf(t, P, rows, S)`; the subset = the ids hit. Close it: add any row of `rows` that a row about to be copied names by `history_entry_id`, `anchor_entry_id` or `anchor_binding_id` (the named entries' amendments, the named members' versions, the named owners' template stat values and configs, the named entries and members themselves), until nothing new is added. If the subset is empty, return `{ notesId: null, copied: { entries: [], bindings: [] }, maps: <empty maps>, seatChanges: [] }` having written nothing (a session that names nothing is untouched; no notes are created for it).
2. N = `ownBookOf(t, S) ?? ownBookFor(t, S)`. Lock P and N, lower id first: `select pg_advisory_xact_lock(hashtext('lorebook-fold'), ${id})` (the merge's lock; re-entrant inside one transaction).
3. The line: when `sessions.lorebook_id = P`, `lineOfReading(await sessionReadingOf(t, S))` (with its session cuts); otherwise `MAIN_LINE`. State that as a comment.
4. `const { folded, released } = await findFoldedMembers(t, P, N, subset.bindings)`; `notesNumbers = await notesMemberNumbers(t, folded)`; `preCopy = await snapshotOwn(t, N)`; `await releaseCards(t, released)`; `maps = await copyLorebookTables(t, P, N, { keepTurnTies: true, only: { entries, bindings, line } })`.
5. `const c: FoldContext = { t, sessionId: S, parentId: P, ownId: N, maps, subset: true, preCopy, captured: new Set(), folded, notesNumbers, memberRows: { values: [], configs: [], zones: [] }, lineId: null }`.
6. In the merge's order, only these: `foldMembers`, `rewriteOwnRows`, `moveSessionRows`, `repointMembers` (keep its `SeatChange[]`), `refileMemberRows`, `carryAncestorOverlays`, `carryOverlays`, `retagNotesMembers`, `dropNotesMembers`; then `repointHeldAmendments(c)`, `repointRedlines(c)`, `moveSessionLoreRefs(t, S, maps.entries)`, and one local step of this file: **the notes' scene casts** — each `scene_characters` row of a scene of N (`scenes.lorebook_id = N`) whose `binding_id` the maps hold names the copy, or is deleted where the copy is already cast in that scene in that role (as `foldMembers` does for folded members). Never the whole-lorebook steps (`carryBookFacts`, `moveSessionLine`, `moveCaptures`, `refileOwnWorldRows`, `readOnlyNotes`).
7. `makeCopyCardless(t, N, [copies of the copied members])` (the merge does this for a provided parent; a copy from a provided lorebook is card-less).
8. Return the result. The session's `lorebook_id` and line are never changed: S keeps reading P (what P keeps) and N.

Header comment: what the file is for (the two rulings above, quoted with dates), what it owns, what it does not (the delete itself is the update's, `plugins/providedBooks.ts`), and the rule that it runs the merge's own steps on a subset copy. Comments state the rule, never history.

## Smoke test
w4 owns the real test file. Before you report, run w4's file if it exists and compiles, under the lock; otherwise write a throwaway smoke script only in the scratchpad (never in the repo) or just rely on `tsc`. Report which.

## Out of scope
Every other file (tableRegistry, foldInParent, sessionLoreRefs, entriesOnReading are done; fix nothing there — if one of them is wrong for your use, stop and report exactly what and where). The update, the delete, sockets, UI, docs, any migration. Anything else: **Noticed, not done**.

## Stop and ask (in the report, and stop that part) when
the API must change, a step from foldInParent misbehaves under `subset` (report the evidence), a migration seems needed, or a file outside Files owned must change.

## Rules (verbatim from the lane; each has cost data or hours)
- Write tool only for the new file; afterwards Edit tool (exact string replacements). No scripted rewrites (no sed -i, python, node scripts, `cat >>`), no `prettier --write`, never pipe prettier output into a file. Check format with `npx prettier --check <file>` (the repo's files are not all prettier-clean; just don't make yours worse than its neighbours).
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)
- No git command that changes the index or the tree. No build, no npm install, no migration.
- Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently. This module never imports `$lib/server/db`; every statement runs on `t`.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now" (ratchet `src/lib/shared/conformance/commentHistory.test.ts`). It is a session, never a chat. No other product's name.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w3-<n>.log 2>&1"`
- Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w3-tsc.log 2>&1`. Other lanes edit other files: report errors outside your file, don't fix them.

## Done means
`copyNamedRows.ts` exists with the API above; `tsc` 0 errors in it; `npx prettier --check` result reported; w4's test run if available.

## Report (your final message, under 450 words)
The file; each reference in the list and its query shape in one line each (and any left out, why); the closure rule as built; tests/smoke with log paths and counts; tsc; Noticed, not done; any rule you broke.
