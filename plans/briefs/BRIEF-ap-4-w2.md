# BRIEF ap-4-w2 — a plugin's lorebook follows its file: card reuse, stat values, the book's own columns (ap-4a, reduced) — 2026-11-18

Worker brief from the `ap-4` supervisor. App only, in `/home/jody/github/serene-pub`. The SDK (`../serene-pub-sdk`) is read, never edited.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (owner rulings)
AP6 "Remove both: the lorebook becomes exactly what the source ships"; AP7 "Extend the refresh to all of it" + "And drop deleted rows".

**This brief is a reduced part of ap-4a.** The supervisor verified that deleting a provided lorebook's entries or cast members would delete rows OUTSIDE the provided lorebook by foreign-key cascade (a session's notes: held amendments `entry_amendments.lorebook_id = notes` written by `pipelines/runtime/host.ts` ~315; notes lore links in `narrative_relationships` reaching into the attached book through `alsoReads`, `pipelines/runtime/host.loreWrites.ts` ~721–800; `lore_redlines` session rows; `scene_characters` of notes scenes). That is a stop-and-report for the supervisor's lead. So:
- **Do NOT delete any `lorebook_entries`, `lorebook_bindings`, `narrative_relationships`, `scenes`, `cast_presences`, `lorebook_branches` or `lorebook_tags` row.** Entries and cast members the file dropped, and ones a person added, stay as today (counted in `goneUpstream`).
- Do NOT remove the `continue` at `providedBooks.ts` ~1268 (`if (!m.cardData && mark.cast === undefined) continue`): it waits on the deletes.
- Ties, exits and scenes: left alone (no mark tells the file's from play's).

What you build, inside `upgrade()`'s existing transaction (`plugins/providedBooks.ts` ~1355–1469; `tx` only inside it):

### 1. A re-created member reuses its card
Today `createMember` (~1126, called ~1151 and ~1269) always creates a new card, though `known.character` holds the old one; the old card is orphaned and can look like a duplicate character.
- `stampProvidedCharacter` (~1056) writes the member's file key too: the mark becomes `{ plugin, slug, version, uuid, key }`. `ProvidedCharacterMark.key?: string` and its reader in `markedCharacter` are already added by the supervisor in `providedMarks.ts` (do not edit that file). Every stamp in the upgrade passes the key (`createMember`, the overwrite path ~1200, ~1203). A fresh import stamps keys too: `markBroughtCharacters` (~1029) is called after the baselines; pass it the baselines' key-by-character map (`cast[key].character`) so each brought card gets its key (a card with no baseline is stamped without one).
- In `createMember(m, known?)`, when `m.cardData` is present: reuse a card when (a) `known?.character` names a live card (`characters.is_deleted = false`) whose genuine mark (`markedCharacter`) names this plugin and slug, or else (b) a live card of this plugin and slug whose mark's `key === m.key` and that no `lorebook_bindings` row binds. Reuse = overwrite it from the file exactly as the existing overwrite path does (~1182–1200: strip `extensions.serenepub.dowry`, `overwriteCharacterFromParsedData(id, cardData, undefined, book.userId, tx)`, then stamp), and bind it. A card already bound by another member of THIS book is not reused (`lorebook_bindings_character_unique`: one member per card per book). Otherwise create as today.
- Then sweep, at the end of the upgrade's transaction: every live card with a genuine mark of this plugin and slug that no `lorebook_bindings` row (any lorebook) binds:
  - when a seat uses it (`session_characters.character_id` or `session_personas.persona_id` names it, removed or not) → keep it and drop its mark (`withoutProvidedMark` on `characters.extensions`; check whether the card's current card version (`character_versions` with `card_id`) carries the mark in its `extensions` too — `keepStoredProvidedMark` in `sockets/characters.ts` ~992 reads it from the version first — and drop it there as well if so);
  - otherwise soft-delete it through the existing sequence, as `deleteProvidedBooks` does (~1535–1553): `fillSeatsBeforeCardDelete(tx, id)` → `resolveFollows(tx, { cardId: id })` → `makeMemberCardless` for any member linked to it (none expected) → `isDeleted = true`.
  Count the swept cards in the log/report only through existing fields (no new report field: a new field is a new name — stop and ask instead).

### 2. Template stat values follow the file
Today unchanged values are skipped, changed ones rewritten, missing ones re-created; values the file dropped are only counted (~1320–1321).
- After the stat upsert, delete every **template-layer** `attribute_values` row (`session_id`, `branch_id`, `history_entry_id`, `scene_id`, `valid_from_message_id`, `source_session_id`, `source_message_id` all null) whose owner stays and whose id is not in the next stats mark: the owners are the book itself (`owner_kind = 'lorebook'`, `owner_id = book.id`), the members in the next cast mark, and the entries in the next entries mark (use the owner kinds `importedStatRows` maps entries to; read `utils/lorebookImportMapper.ts`). This takes values the file dropped and values a person added on those owners. A value of an owner the file does not ship (an unmarked entry or member) is left (its owner stays too).
- No foreign key points at `attribute_values` (verified in `drizzle/meta/0170_snapshot.json`), so the delete cascades nothing. Leave `attribute_configs` and sheets alone (the file's configurations are not diffed today: report it).
- `goneUpstream` stops counting stat values; reword its JSDoc in `ProvidedSyncReport` to entries and cast members only.

### 3. The book's own columns follow the file
At the same `tx.update(schema.lorebooks)` that saves the mark (~1436–1453), also set:
- `name`: `card.name || "Imported Lorebook"` (the importer's rule, `sockets/lorebooks.ts` ~5486); `description`: `card.description` (the existing upgrade writes entry text without the importer's retag, so the description is taken the same way; say so in the report).
- story time, as an overwrite does (`sockets/lorebooks.ts` `overwrittenStoryTime` ~5239 and `importedStoryTime` ~5173): the file's calendar (`readStoryCalendar`, `$lib/shared/lorebooks/storyDate`) and main's clock (`clockColumns`, `clockProblem`, `$lib/server/state/storyTime`); a file carrying no story time → `storyCalendar: null` and `clockColumns(null)`. Then, as `landImportedCalendar` (~5201) does, project the book's dated rows (`datedRowsOf(tx, book.id)`, `datesThatDoNotLand`) through the file's calendar; when one does not land, the book is free-form with the file's clock if free-form places it, and the sentence `landImportedCalendar` returns goes into `said` (the report's warnings). Those two functions are private to `sockets/lorebooks.ts`, which is not your file: re-implement them as small private helpers in `providedBooks.ts` from the same exported pieces, and name the duplication in the report. Only `lorebooks` columns are written: never `sessions.story_clock_*` nor a line's clock (correction 7).
- `timelineEnabled`: `false` only when `card.extensions?.serenepub?.timelineEnabled === false`, else `true` (the importer's rule, ~5497). When the value changes, do what the person's door does (`sockets/lorebooks.ts` ~1155–1175): drop the timeline pass mark (`withoutTimelinePassMark`, `TIMELINE_OFF_BY_PASS_KEY`, `$lib/server/lorebooks/timeline`) and set the same value on the notes that overlay this book (`lorebooks.overlay_of = book.id`). No socket push (there is no socket here; report it).
- A changed column counts as a write (`written++`), so `queueImportedBook` runs.
- Rules: already done by `upgradeRules`; leave it.
- Update the file's header JSDoc (~19–43) so it states the rules in force (comments state the rule, never history: no "no longer", "used to", "previously", "now").

## Files owned (edit only these)
`src/lib/server/plugins/providedBooks.ts`; a new test `src/lib/server/plugins/providedBooksMirror.int.test.ts`; `src/lib/server/plugins/providedBooks.int.test.ts` (only the pins this change flips, e.g. stat values "gone left alone" in the test at ~1056 — say which); `docs/plugins.md` (the paragraph at line 54); `docs/lorebooks.md` (ONLY the plugin paragraph at ~354 — another worker edits the Starter lorebooks section; exact-string edits only).
`providedBooks.ts` and `providedBooks.int.test.ts` carry uncommitted work by earlier lanes (AP4 + AP5): build on it, never revert it.

## Files readable
Anything. `sockets/lorebooks.ts` (importer: `createLorebookFromParsedCard` ~5460, overwrite ~5590–5660, story time ~5170–5250, `importedBookRules`), `sockets/characters.ts` (`createCharacterFromParsedData` ~1458, `overwriteCharacterFromParsedData` ~1609), `sessions/seats.ts` (`fillSeatsBeforeCardDelete`), `characters/versions.ts` (`resolveFollows`), `cast/cardless.ts`, `plugins/providedMarks.ts`, `plugins/providedBooks.int.test.ts` lines 1–136 and 861–1032 for fixtures (a plugin package with a provided lorebook file, its version bumps).

## Out of scope
Any delete of entries, members, ties, exits, scenes, presences, branches, tags; seats' `removed_name`; any migration; the SDK; `foldProvided`; `providedPrimers.ts` / `starterKits.ts` (another worker); `providedMarks.ts` (another worker's file now). Files of lane `tc-1b` (never touch): `pipelines/runtime/host.ts`, `host.helpers.ts`, `sessionEvents.ts`, `pipelines/registrations/resolve.ts`, `db/schema.ts`, `sessions/branch.ts`, `sockets/sessions.create.ts`, `sessions/settings.ts`.

## Tests (Done means)
New `plugins/providedBooksMirror.int.test.ts`:
- a member the person removed comes back on its old card: same `characters.id`, no new card row, the card's text is the file's, its mark carries `key`;
- an older orphan (a marked card of this plugin and slug, bound by nothing, no seat) is soft-deleted at an update; one a seat uses is kept and loses its mark; a card bound in another lorebook is untouched;
- template values: a value the file dropped is deleted; a value a person added on a shipped member is deleted; a session-layer value and a template value with `source_session_id` set are untouched; a value of an unmarked member stays;
- the book's name, description, calendar, clock and timeline switch follow the file; a file with no story time leaves the book free-form with no clock; a file calendar a dated row does not fit leaves the book free-form and the sentence reaches `report.warnings`; a session's own clock is untouched; notes overlaying the book follow its timeline switch;
- a second sync writes nothing.
Then run the whole `plugins/providedBooks.int.test.ts` and `lorebooks/foldProvided.int.test.ts`, and `plugins/providedBooksPubWide.int.test.ts`, `plugins/hiddenCarrierCards.int.test.ts`.
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report only errors in your files).

Every vitest run goes through the shared lock, one at a time, always with explicit paths:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-4-w2-<n>.log 2>&1"`
Never pipe vitest into `head`. An int test that opens a DB inside an `it` needs a 60 s timeout.

## Docs
`docs/plugins.md` line 54 and `docs/lorebooks.md` ~354: when the plugin's copy changes, the book's name, description, calendar, clock and timeline switch follow it too, and a stat value it no longer carries (or one added by hand) goes; entries and cast members it dropped are still left alone; a member that comes back keeps its old character card. Keep the existing voice; no "now"/"no longer".

## Edit discipline (hard)
- Exact-string edits only (the Edit tool). No scripted rewrites (`sed -i`, `perl -pi`, python rewriting a file, `prettier --write`). A worker today deleted unrelated lines with a scripted rewrite.
- Before reporting, run `git diff --stat -- <each file you were given>` and `git status --short` and confirm you changed nothing else.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not need `sdk:build`: never run it.)
- Never `git checkout` / `restore` in either repo. Never `kill -9`.
- Inside `db.transaction(async (tx) => …)` use only `tx` (the outer `db` deadlocks PGlite silently).
- No migration, no schema change.

## Stop and ask (in the report, and stop that part) when
A ★ is unruled; a name not given here is needed (a report field, a mark field other than `key`, an event); a file outside Files owned must change; anything you write would delete or rewrite a row outside the provided lorebook (other than the cards in step 1 and the overlay notes' timeline switch in step 3).

## Report
Return in your final message (do not write a report file): changed files with `git diff --stat`, what each step does (file:function), tests run with pass/fail counts and log paths, tsc result for your files, which existing pins changed and why, Noticed-not-done, any rule broken.
