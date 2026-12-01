# BRIEF ap-4-w3 — a core starter refreshes all of it, and drops what the release no longer ships (ap-4b) — 2026-11-18

Worker brief from the `ap-4` supervisor. App only, in `/home/jody/github/serene-pub`. The SDK (`../serene-pub-sdk`) is read, never edited.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (owner rulings)
AP7 "Extend the refresh to all of it" + "And drop deleted rows". AP5 "A users own custom starter lorebook is their own, unchanged." "Starters disabled, never deleted."

Today `plugins/providedPrimers.ts` `upgradePrimer` (216–319) diffs entries, places and leads only; the header (23–24) says cast, ties, exits, calendar, clock, name, description and Rules are written at import only. Build:

1. **Entries** (entries, places, leads — `primerItems`): as today, plus every entry row of the starter row whose id is not in the next `mark.entries` (gone from the release, or added by hand) is **deleted**.
2. **Cast** by key in `mark.cast` (the existing `ProvidedCastMark` record, keyed by the primer cast member's `key`; `binding` = the member id, `character` = null, `hash`/`up` as you need — reuse the shape, do not add fields). A row whose mark has no `cast` matches its card-less members once **by name** (the member's name as written, `insertCastMember(... name ...)`); a matched member whose name or description differs is rewritten (find the existing writer for a card-less member's own name/description — `writeCastVersion` / `CastVersionChanges` in `characters/versions.ts` or the member-edit writer — and use it; say which). A primer member with no row is created as `writePrimerInto` creates one. Every member of the row not in the next `mark.cast` is **deleted**.
3. **Exits, ties, lead links, sheet values**: every `narrative_relationships` row of the starter row (`lorebook_id = row`) and every template-layer `attribute_values` row (`session_id`, `branch_id`, `history_entry_id`, `scene_id`, `valid_from_message_id` null) owned by a `cast_member` or `location` of the row is deleted, then rewritten from the primer by the halves of `writePrimerInto` you extract (below).
4. **Book columns** from the release: `name` (`i18nText(primer.name) ?? primer.id`), `description` (`i18nText(primer.description) ?? ""`), `primaryRuleset` = `primer.ruleset`, `rulesetVersion` null, `storyCalendar` = `content.calendar` or **null** when the release has none, clock = `clockColumns(content.clock)` or **`clockColumns(null)`** when none (`$lib/server/state/storyTime`).
5. A row whose content hash is unchanged but whose mark has no `cast` counts as **changed once** (or existing pubs never refresh); after it the mark has `cast`, and a second boot changes nothing.
6. The primer's hash (`primerShaOf`) covers name, description, ruleset, content — keep it.
7. A whole starter the release no longer ships keeps its row (correction 7: "Starters disabled, never deleted"); only rows inside a shipped starter are dropped. Never touched: any lorebook without its own genuine mark (`primerRowOf` already requires `markedBook`): a person's own starter (admin kit), copies (`bookFromKit`), session notes.

## The rules for deletes (quoted; they rule)
- *"Deletes go through the existing delete steps, not a hand-made order. Entries: the sequence the entry door runs (`sockets/entries.ts` 1972–1978: `withEverythingFiledUnder` → `deletePlaceStats` → `sweepLoreEntryRankings` → `foldRelationshipsUndatedBy`) ... Cast members: `deleteOwnerStats(["cast_member"])` as `sockets/narrativeGraph.ts` 186 / `narrativeGraph.merge.ts` 453–462 do."* Read those call sites and copy their order inside your transaction (`tx` only). Helpers: `withEverythingFiledUnder`, `sweepLoreEntryRankings` (`utils/lorebookEntries.ts` ~848, ~876), `deletePlaceStats`, `deleteOwnerStats` (`state/lorebookState.ts` ~451, ~466), `foldRelationshipsUndatedBy(tx, <SQL condition on lorebook_entries>)` (`utils/relationshipGuards.ts` ~442). An entry kept by the release must never go by the `anchor_entry_id` cascade: before the delete, a kept row whose `anchor_entry_id` names a doomed row is set null (primers write no anchors today, so this is a guard).
- **What the supervisor verified:** no session reads a starter row (`sockets/sessions.shared.ts` `checkLorebookOwnership` ~119–151 admits only `kind === "book"`; `lorebooks/starterKits.ts` `kitReadRefusal` ~273; a start copies the row through `bookFromKit` → `duplicateLorebookRows`, new ids), so no session notes, seats or other lorebook should reference a starter row's entries or members. **Guard it anyway, and never delete a row outside the starter row:** before deleting, look for rows of OTHER lorebooks or sessions that reference a doomed entry or member through a cascading or set-null FK — `entry_amendments` / `narrative_relationships` / `lorebook_entries` (`anchor_entry_id`) / `scenes` (`history_entry_id`) with a different `lorebook_id`; `lore_redlines.entry_id`; `scene_characters.binding_id`, `session_characters.cast_member_id`, `session_personas.cast_member_id`, `messages.cast_member_id`, `session_messages.cast_member_id`, `lorebook_bindings.overlay_of` / `anchor_binding_id` from another lorebook. A doomed row with any such reference is NOT deleted and is named in `report.problems` in one line (`<primer id>: kept <n> rows another lorebook or a session still names`). Test that guard with one seeded cross reference.
- No `lorebook_branches`, `cast_presences`, `scenes` or `lorebook_tags` row is deleted by this refresh (a starter row has none from play; leave any that exist).

## Extract from `writePrimerInto` (`lorebooks/starterKits.ts` ~760–954)
Split it so the refresh reuses the halves, with the fresh write's behaviour unchanged (same rows, same values; row insert order may move): e.g. a helper that, given `entryOf` (primer key → entry id) and `memberOf` (primer cast key → member id), writes the exit relationships + exit pieces, every cast sheet / pieces / `at` value, the ties and the lead links; and a helper that inserts one primer cast member card-less. `writePrimerInto` becomes: columns + entries + members + that helper. Keep its JSDoc rule text accurate; export only what `providedPrimers.ts` needs (name the exports in the report; they are implementation helpers, not vocabulary). `starterKits.ts` carries uncommitted work by earlier lanes: build on it.

## Files owned (edit only these)
`src/lib/server/plugins/providedPrimers.ts`, `src/lib/server/lorebooks/starterKits.ts` (only the extraction), `src/lib/server/plugins/providedPrimers.int.test.ts`, `docs/lorebooks.md` (ONLY the Starter lorebooks section, ~330–352: another worker edited the plugin paragraph at ~354 and must keep it; exact-string edits only).
`providedPrimers.ts` and `providedPrimers.int.test.ts` carry uncommitted work by earlier lanes: build on it, never revert it.

## Files readable
Anything. `plugins/providedBooks.ts` (exports `CONTENT_COLUMNS`, `rowHashOf`, `saveMark`, `serial`; do not edit it), `plugins/providedMarks.ts` (do not edit), `sockets/entries.ts` ~1950–1985, `sockets/narrativeGraph.ts` ~170–200, `sockets/narrativeGraph.merge.ts` ~440–470, the SDK's primer shape `../serene-pub-sdk/sdk/src/primers.ts` 68–128 (entries, places, leads, cast carry `key`; relationships have none; exits use place key + `towards`), `../serene-pub-sdk/core-catalog/src/registry/primers.ts`.

## Out of scope
Plugin-provided lorebooks (`providedBooks.ts`), any migration, the SDK, `foldProvided`, sessions. Files of lane `tc-1b` (never touch): `pipelines/runtime/host.ts`, `host.helpers.ts`, `sessionEvents.ts`, `pipelines/registrations/resolve.ts`, `db/schema.ts`, `sessions/branch.ts`, `sockets/sessions.create.ts`, `sessions/settings.ts`.

## Tests (Done means)
In `plugins/providedPrimers.int.test.ts` (see how it registers or varies a primer today and follow it):
- a changed primer: an entry it dropped and an entry added by hand are deleted; a place's stats go with it; a cast member it dropped is deleted, a renamed / re-described one is rewritten, a new one is created; ties, exits (lore links and exit pieces), lead links and sheet values equal the release's; name, description, ruleset, calendar and clock follow; a release with no calendar / clock clears them;
- an older row with no `mark.cast` and an unchanged hash refreshes once and matches its members by name (same member ids); a second boot changes nothing (no writes, same mark);
- a history-entry-dated tie that also stands undated cannot fail the refresh (the `foldRelationshipsUndatedBy` case; seed it on the row);
- the guard: a doomed entry named by another lorebook's row is kept and the report names it;
- an admin kit (a person's own starter, no mark) and a copy (`bookFromKit`) are untouched.
Then run the whole `plugins/providedPrimers.int.test.ts`, `plugins/coreRow.int.test.ts`, `plugins/primerRowReadOnly.int.test.ts`, and the int tests of `starterKits` (`lorebooks/starterKits*.int.test.ts`, `sockets/starterKits*.int.test.ts`; list which).
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report errors in your files; say whether the whole run was clean).

Every vitest run goes through the shared lock, one at a time, always with explicit paths:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-4-w3-<n>.log 2>&1"`
Never pipe vitest into `head`. An int test that opens a DB inside an `it` needs a 60 s timeout.

## Docs
`docs/lorebooks.md` Starter lorebooks section: a starter lorebook that comes with Serene Pub follows each release whole (its entries, places, leads, cast, ties, ways out, sheets, name, description, rules, calendar and clock); what a release no longer ships is removed from it; a starter lorebook the release drops altogether stays, and an administrator can turn it off; starter lorebooks of your own and copies never change. Update the header JSDoc of `providedPrimers.ts` (lines 15–24) to state the rule in force. Comments state the rule, never history (no "no longer", "used to", "previously", "now").

## Edit discipline (hard)
- Exact-string edits only (the Edit tool). No scripted rewrites (`sed -i`, `perl -pi`, python rewriting a file, `prettier --write`). A worker today deleted unrelated lines with a scripted rewrite.
- Before reporting, run `git diff --stat -- <each file you were given>` and the full `git status --short`, and confirm you changed nothing else.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not need `sdk:build`: never run it.)
- Never `git checkout` / `restore` in either repo. Never `kill -9`.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- No migration, no schema change.

## Stop and ask (in the report, and stop that part) when
A ★ is unruled; a name not given here is needed (a mark field, a report field, an event); a file outside Files owned must change; a delete would reach a row outside the starter row.

## Report
Return in your final message (do not write a report file): changed files with `git diff --stat`, what each step does (file:function), the exported helpers, tests run with pass/fail counts and log paths, tsc result, Noticed-not-done, any rule broken.
