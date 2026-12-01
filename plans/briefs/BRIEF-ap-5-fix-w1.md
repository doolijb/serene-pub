# BRIEF ap-5-fix-w1 — what makes a session name a removed row (`copyNamedRows.ts`) — 2026-11-20

Supervisor: lane ap-5-fix. App repo `/home/jody/github/serene-pub`. No migration, no SDK change, no build.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build` here.)

## Goal
A plugin update deletes the entries and cast members of its lorebook P that its file no longer ships. Before it does, every session that names one gets it copied into that session's notes (`copyNamedRows`), and what the session holds is pointed at the copy. You widen **what counts as naming** in `src/lib/server/lorebooks/copyNamedRows.ts`, in three parts. Another worker is changing the caller (`plugins/providedBooks.ts`) at the same time against the API below; do not touch it.

Rulings (owner 2026-11-18): AP6 "Remove both: the lorebook becomes exactly what the source ships"; AP8 "Before deleting, copy each row a session points at into that session's notes".

## Files owned (the only files you may edit)
- `src/lib/server/lorebooks/copyNamedRows.ts`
- `src/lib/server/lorebooks/copyNamedRows.int.test.ts`

## Files readable
`src/lib/server/state/lineSql.ts` (`onLineAtSql`, `sessionCutSql`), `src/lib/server/state/reading.ts` (`sessionReadingOf`, `lineOfReading`, `rowsOnReading`), `src/lib/shared/lorebooks/lineReading.ts` (`Line`, `LineStep`), `src/lib/server/lorebooks/tableRegistry.ts` (~840–950: how the subset copy filters amendments and versions by line; ~362–414 the attribute tables), `src/lib/server/lorebooks/foldInParent.ts` (`repointMembers` ~1340: `rekeySessionRefs` with `memberMoveTranslator(maps.bindings)` already moves `seated-member:<id>` refs in `widget_settings` and the `annex` rows of `session_imprints`), `src/lib/server/sessions/seatKeys.ts` (header, ~994–1050 `chosenImages` / `pickMembers`, ~1195–1210 annex imprint audiences and progress `fates`, ~1679–1697 the SQL pre-filters), `src/lib/server/db/schema.ts` (`sessionImprints` ~3493, `sessionChanges` ~3305, `castAmendments` ~9782), `../serene-pub-sdk/sdk/src/events.ts` ~1417 (`SessionChangePayload`), `drizzle/meta/0176_snapshot.json`.

## Part A — a session's line inside P counts as naming
A session S that reads P (`sessions.lorebook_id = P`) on a fork (`sessions.lorebook_branch_id` set) can hold rows **inside P, on its line**, on a row about to be removed. Those rows go by cascade with the removed row, so S must count as naming it and get the copy (the subset copy already copies amendments and versions on S's line, fork cut included, onto the notes' main).

Build:
1. A helper that lists the sessions reading P on a fork (optionally only one session), in id order, with each one's line: `sessionReadingOf(t, id)`; skip when null or `reading.lorebookId !== P`; `line = lineOfReading(reading)`; the line's **branch steps** are `line.steps.filter(s => s.branchId !== null)`; skip a session with none. Main is P's own (the file's rows and play's main-line rows), never one session's line, so main-line rows never count here.
2. Per such session, four kinds of hits (all `lorebook_id = P` / P's owners, each `branch_id IN (branch step ids)` **and** on the line at its head with the fork cut):
   - `entry_amendments`: `base IS NULL`, `entry_id` in the entries asked about, `onLineAtSql(A.branchId, {year, month, day}, line)` → an entry hit.
   - `character_versions`: `cast_member_id` in the members asked about, `onLineAtSql(cv.branchId, {year, month, day}, line)` and `sessionCutSql(cv, line)` → a member hit.
   - `cast_amendments`: `lorebook_binding_id` in the members asked about, `onLineAtSql(branchId, {year, month, day}, line)` → a member hit. (The table is frozen: a boot pass lifted every cast amendment into character versions, and the subset copy carries those versions; a cast amendment on S's line still makes S name the member.)
   - `attribute_values` and `attribute_configs`, template layer (`session_id IS NULL`): owner `cast_member` in the members asked about, or `location` in the entries asked about; select the rows, then keep those `rowsOnReading(t, rows, reading)` keeps (the reader's own filter, as `tableRegistry` does at ~377) → a member or entry hit by owner.
   Each hit: `{ reference: "<table>.<column> (on the session's line)", kind, sessionId: S, id }`.
3. API (the other worker codes against exactly this):
   - `namesOf(t, lorebookId, rows, sessionId?, opts?: { lines?: boolean })`: with `opts.lines` true it also returns Part A's hits (for `sessionId` alone when given). Default (absent/false): exactly what it returns today plus Part B — the references **outside** P. Update its doc comment.
   - `sessionsNaming(t, lorebookId, rows)`: always includes Part A's sessions (call `namesOf` with `{ lines: true }`).
   - `copyNamedRows`: its own `namesOf(t, parentId, rows, sessionId)` call passes `{ lines: true }`.
   Update the module's header comment to state the rule (comments state the rule, never history: no "no longer", "used to", "previously", "now").

## Part B — four more references in `REFS` (~205–321)
Member refs in these stores are the seat-ref string `seated-member:<cast member id>` (see `seatKeys.ts`). Add specs (each `session_id IS NOT NULL`, honouring `forSession`):
- `widget_settings.values`: the `chosenImages` items (`<ref>=<image>`, ref on the left) and `pickMembers` (array of refs) → member hits. E.g. `regexp_matches(coalesce(("values"::jsonb -> 'chosenImages')::text, '') || ' ' || coalesce(("values"::jsonb -> 'pickMembers')::text, ''), 'seated-member:([0-9]+)', 'g')` in a lateral join, id `(m[1])::int` matched against the ids.
- `session_imprints`, `subject_kind = 'annex'`: `audience_before`, `audience_after`, and `before -> 'v' -> 'fates'` / `after -> 'v' -> 'fates'` → member hits, same regex. (`seat-bench` keys are `<character|player>:<seat id>`, seat ids, not members: not a reference.)
- `session_changes.payload`: every `seated-member:<id>` in the payload text (`lost.speaker`, `speaker`, `addressee`, `speakers`, `turnsBy` keys …) → member hits; and `payload ->> 'entryId'` (the entry a scene summary was saved as) → entry hits.
- `session_tags`: holds `session_id` and `tag_id` (a person's `tags` row: id, user_id, name, description, color_preset) and names no member or entry. Add no spec; put a one-line comment in `REFS` saying so.
Verify each column and path against the schema / snapshot before writing it; if one is not as described, report it rather than guess.

## Part C — the copy points `session_changes` at the copies
`repointMembers` (via `rekeySessionRefs`) already moves `widget_settings` and annex imprint refs to the copies; `session_changes.payload` is moved by nothing, so after a copy it would still name the removed member and the caller's "nothing left" check would keep the row. Add a local step in `copyNamedRows.ts` (beside `repointSceneCasts`, same style, its own doc comment stating the rule), run in `copyNamedRows` after `repointNotesDating`: for this session's `session_changes` rows, every string that is exactly `seated-member:<from>` (values and object keys, at any depth) becomes `seated-member:<to>` by `maps.bindings`, and a top-level numeric `entryId` becomes its copy by `maps.entries`; write back only rows that changed. Keep it a pure rewrite function plus a thin write, as `seatKeys.ts` does.

## Tests (`copyNamedRows.int.test.ts`, add; edit no existing case)
Follow the file's existing helpers and world setup.
1. A session reading the book on a fork, with an entry amendment, a character version, a cast amendment and a template stat value on its fork for rows of the subset, and no other reference: `namesOf(…, sessionId)` (default) finds nothing; with `{ lines: true }` it finds each; `sessionsNaming` lists the session; `copyNamedRows` copies the entry and the member into the notes (the amendment text and version description and stat value present on the notes' copies). A row on the fork dated after a child fork's cut, and a row on main, do not count.
2. A session naming a member only through `widget_settings.values.pickMembers` (and another case or the same through `chosenImages`): found, copied, and afterwards `namesOf` (default) finds nothing for that session.
3. Same for an annex `session_imprints` row's `audience_after`.
4. Same for a `session_changes` row whose payload has `speaker: "seated-member:<id>"` and one with `entryId`: found, copied, payload re-pointed to the copies.

## Rules (quoted from the lane's rules)
- Edit tool only for existing files: no `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`; no git that changes the index or the tree (no checkout, restore, stash, add, commit); no build, no npm install, no migration.
- Inside `db.transaction(async (tx) => …)` use only `tx`; every statement here runs on the caller's `t`.
- Comments state the rule, never the history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`).
- It is a session, never a chat. No other product's name in any file.
- Do not introduce any other exported name than `opts.lines` on `namesOf`; local (unexported) helpers are fine. If you need another, stop and report.
- Another lane (rg-1e) is live in session settings and routines files: stay in your two files. A failing test outside your area: re-run it alone once, report it, don't fix it.
- Tests under the shared lock, paths first, never `-u`, never pipe vitest into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/lorebooks/copyNamedRows.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-fix-w1-<n>.log 2>&1"`
  An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — the other worker edits `providedBooks.ts` meanwhile; report errors in your files only, and any in theirs as seen.

## Stop and ask (in your report; stop that part) when
a column or path is not as described; a new exported name beyond `opts.lines` is needed; a file outside your two must change; anything here reads two ways.

## Done means
`copyNamedRows.int.test.ts` green (log path), `tsc` clean in your files. Report (your final message): changed functions with file:line, the four spec references as written, the Part C step, tests with counts and log paths, anything not done, any rule broken.
