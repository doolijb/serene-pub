# BRIEF sh-1-w1 — store which card a shared copy came from; refuse a second copy (server) — 2026-11-18

Worker 1 of lane `sh-1` (supervisor: the lane-supervisor that wrote this). Report: `plans/REPORT-sh-1-w1-2026-11-18.md` (if Write refuses it, return the report as your final message).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore` in either repo.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane never runs `sdk:build` at all.)

## Goal

Owner ruling SH1 (2026-11-18): "Store the source and stop offering a card that guest already copied into this session." The field is used only to refuse a second copy (this worker) and to hide the offer (worker 2, not you). The copy still has no link the sharer can reach through.

## Steps, in this order

1. **Schema.** `src/lib/server/db/schema.ts`, table `lorebookBindings` (~1588), directly after `createdBy` (~1610): add
   `copiedFromCharacterId: integer("copied_from_character_id").references(() => characters.id, { onDelete: "set null" })` — nullable, no default.
   Its declaration comment says what it is and what it is NOT, e.g.: the shared card a guest's copy was made from (`copySharedCard`), set only there; read only to refuse a second copy and to hide the offer; not `character_id` (the member is card-less, this is no link); never read for content, never joined to show the sharer anything, never sent to a client; null for every other member, and for copies made before the column (not back-filled). Keep it rule-shaped (no history words).
2. **Generate.** From the app root: `npm run db:generate -- --name lorebook_bindings_copied_from`. Check: the new file is `drizzle/0171_lorebook_bindings_copied_from.sql` (index 0171 > 0170), `_journal.json` gains idx 171, and the SQL contains ONLY the `ADD COLUMN "copied_from_character_id" integer` and its `FOREIGN KEY ... REFERENCES "public"."characters"("id") ON DELETE set null` statement. If it contains anything else, or prompts interactively, or `--name` is not passed through, STOP and report — do not hand-edit migrations, do not delete generated files.
3. **The refusal, in `src/lib/server/cast/sharedCardCopy.ts`** (beside `sharedCardRefusal`):
   - `SHARED_CARD_REFUSALS.alreadyCopied(name: string)` → `` `You already brought ${name} into this session.` `` (the brief's sentence, exactly).
   - `export async function copiedCardIdsOf(db: Db, sessionId: number, userId: number): Promise<number[]>` — the shared cards `userId` already holds a copy of in this session: the distinct `copied_from_character_id` of `lorebook_bindings` rows with `created_by = userId`, `copied_from_character_id` not null, `overlay_of` null, in **the same books a session's seats resolve against**, using the existing helpers in `src/lib/server/sessions/seats.ts`: `seatBookOf(db, sessionId)` gives `attachedId`, `ownBookId` and `ancestorBooks` (`{ lorebookId, mark }`, a branch's parent notes); a row in an ancestor book counts only when the member was made at or before that mark — use `memberMadeBy(tx, memberId, mark)` (seats.ts ~371, currently not exported: add the word `export` to it and change nothing else in seats.ts). No new walk over sessions. `seatBookOf` null → `[]`.
   - `export async function alreadyCopiedRefusal(db: Db, input: { sessionId: number; cardId: number; userId: number; pickedAgain?: boolean }): Promise<string | null>` — null when `cardId` is not in `copiedCardIdsOf(...)` and `pickedAgain` is not true; else `SHARED_CARD_REFUSALS.alreadyCopied(<the card's name>)`, the card's name read here from `characters.name` (this module may read it; `sockets/sessions.update.ts` may NOT — rule below). `pickedAgain`: the same save already picks this card once (as the other seat kind) — refused the same way.
   - `copySharedCard`: after the existing `pg_advisory_xact_lock(lorebookId)`, call `alreadyCopiedRefusal(tx, { sessionId, cardId, userId })` and throw its sentence as an `Error` (as the other refusal is thrown); and write `copiedFromCharacterId: cardId` in the `insertCastMemberCopy` values beside `createdBy: userId`.
   - Update the file's header comment so it states the rule (it currently says "with no link back to the card"; the column is not a link — say what it is used for).
4. **`src/lib/server/sockets/sessions.update.ts`** `seatPreflight` loop (~212–218): after the existing `sharedCardRefusal` and `bringOwnOff` checks, call `alreadyCopiedRefusal(d, { sessionId, cardId: entry.characterId, userId, pickedAgain })`, where `pickedAgain` is true when an earlier entry of the same de-duplicated list already had this `characterId` (one card picked as a character AND as a player seat in one save). Return the refusal. Import it from `$lib/server/cast/sharedCardCopy`. Do not read `characters.name` in this file.
5. **`src/lib/server/lorebooks/tableRegistry.ts`** ~506–514 (duplicate / clone / session-start copy): add `copiedFromCharacterId: null` beside `createdBy: null`.
6. **`src/lib/server/sockets/lorebooks.ts` — no client writes or reads the column:**
   - `lorebooks:createBinding` dropped keys (~2513–2515): add `copiedFromCharacterId: _ignoredCopiedFromCharacterId,` beside `createdBy` / `castMemberLock` (extend the comment there to cover it).
   - `lorebooks:updateBinding` dropped keys (~2804–2806): the same.
   - Strip it from every cast member row this file sends: do it once in `castMemberRowsOf` (~1569, the function every `lorebooks:bindingList` / `createBinding` / `updateBinding` row goes through; `buildLorebookBindingList` at ~2029 calls it). Return type becomes `(Omit<M, "copiedFromCharacterId"> & Sockets.Lorebooks.CastRowVersion)[]`. Check every caller of `castMemberRowsOf` in the file still typechecks (some use the row server-side; none should need the column).
   - `src/lib/shared/sockets/types.ts` ~9172: `type CastMemberRow = SelectLorebookBinding & …` becomes `Omit<SelectLorebookBinding, "copiedFromCharacterId"> & …`. **This file is shared with lane `sdk-5`, which is editing it now: make only this one exact-string Edit; never rewrite the file, never reformat it.** If `tsc` then errors in a file not listed under Files owned, STOP that part and report the file:line — do not edit it.

## Tests (extend; keep every existing case)

- `src/lib/server/sockets/sessions.sharedCardSeat.int.test.ts`:
  - a guest who already copied card A (one save) and saves again picking A (either kind) is refused with `SHARED_CARD_REFUSALS.alreadyCopied("<A's name>")`, and no new member / seat is made;
  - NEW test: one card picked as both a character and a player seat in ONE save → refused with the same sentence, nothing written. (The existing test at ~500–520 uses two cards and stays as it is.)
  - deleting the copy's member (the binding row) frees the card: a later pick copies again;
  - the copy's row has `copiedFromCharacterId = card.id`, `createdBy = guest`, `characterId` null;
  - **branch:** in a branch of the session (see how `branchAncestry` sessions are built in e.g. `src/lib/server/characters/versions.write.int.test.ts` or `src/lib/server/state/reading.sessionCuts.int.test.ts`; a branch reads its parent's notes members through `ancestorBooks`), a guest whose copy was made in the parent's notes before the fork cannot copy the card again in the branch (refused with the sentence), and `copiedCardIdsOf(db, branchId, guestId)` contains the card. If building a branch in this test proves impossible without touching a non-owned file, report it instead.
- `src/lib/server/cast/createdBy.int.test.ts` (~155 calls `copySharedCard`): the copy carries `copiedFromCharacterId`; a lorebook duplicate (the table registry path) nulls it; a forged `copiedFromCharacterId` in a `lorebooks:createBinding` payload is not written; a forged one in `lorebooks:updateBinding` is not written (one test each; look for the existing forged-`createdBy` tests in this file or `src/lib/server/sockets/` and follow them); a `lorebooks:bindingList` row carries no `copiedFromCharacterId` key.
- NEW `src/lib/server/db/copiedFrom0171.int.test.ts` in the style of `src/lib/server/db/entryLocks0169.int.test.ts` (copy its structure: `migrationsFolderThrough("0170_scene_redlines")`, a row inserted at 0170, then migrate to the real folder): the column exists and is null on the old row; deleting the referenced character nulls it (`on delete set null`); a second `migrate` changes nothing (same ledger and rows).

Run them, one command at a time, always through the shared lock (never pipe vitest into `head`):

```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/sh-1-w1-<n>.log 2>&1"
```

Paths: the three test files above plus `src/lib/server/characters/frozenColumns.guard.test.ts`, `src/lib/shared/conformance/commentHistory.test.ts`, `src/lib/server/sockets/lorebooks.duplicate.int.test.ts`. An int test that opens a DB inside an `it` needs a 60 s timeout under load. Then typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — 0 errors in your files; list any error in another file without touching it. `npx prettier --check` each changed file.

## Rules your work depends on (quoted)

- CLAUDE.md Hard rules: "Migrations are **generated** (`db:generate`). A new migration's index must exceed the highest applied or it is *silently skipped*. Never seed a row at a hardcoded id." · "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently." · "Never `kill -9` the dev server." · "It is a **session**, never a *chat*."
- Common: "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." "No other product's name in any repo file."
- Brief correction 1: "No client writes the column." … "`buildLorebookBindingList` … strips it from the rows it sends: the column is never read by a client."
- Brief correction 2: "The refusal and the offer filter check the same set of books a session's seats resolve against (its own notes plus the ancestor notes up to each mark), using the existing helper, not a new walk."
- Brief correction 3: "The refusal lives in `cast/sharedCardCopy.ts` beside `sharedCardRefusal`, with its sentence added to `SHARED_CARD_REFUSALS`; the socket calls it. `sockets/sessions.update.ts` never reads `characters.name` (`characters/frozenColumns.guard.test.ts` 22–25)."
- `sharedCardCopy.ts` "takes its handle first and never statically imports `$lib/server/db`. Runs on the caller's `tx`."
- Removing the copy from the cast frees the card again (the check is by row). Existing copies stay null; no back-fill.
- NOMENCLATURE R3: qualify names, never a bare noun. Use exactly the names in this brief; if you need any other new exported name, STOP and report.

## Files owned (the only files you may edit)

`src/lib/server/db/schema.ts` (the one column) · the generated `drizzle/0171_*.sql`, `drizzle/meta/0171_snapshot.json`, `drizzle/meta/_journal.json` (by `db:generate` only) · `src/lib/server/cast/sharedCardCopy.ts` · `src/lib/server/sessions/seats.ts` (the word `export` on `memberMadeBy`, nothing else) · `src/lib/server/sockets/sessions.update.ts` · `src/lib/server/lorebooks/tableRegistry.ts` · `src/lib/server/sockets/lorebooks.ts` · `src/lib/shared/sockets/types.ts` (the one `CastMemberRow` edit) · `src/lib/server/sockets/sessions.sharedCardSeat.int.test.ts` · `src/lib/server/cast/createdBy.int.test.ts` · new `src/lib/server/db/copiedFrom0171.int.test.ts`.

## Files readable

Anything. Notably `src/lib/server/sessions/seats.ts` (`SeatBook`, `seatBookOf`, `findSeatMembers`, `memberMadeBy`), `src/lib/server/sockets/sessions.participants.ts`, `src/lib/server/characters/versions.ts` (`insertCastMemberCopy`), `src/lib/server/utils/testDb.ts`.

## Out of scope (never build)

The offer / client side (`sessions:castToTake`, `EditSessionForm.svelte`, the DOM test — worker 2); docs and NOMENCLATURE (worker 2); any link the sharer can see; back-fill; the composer; files owned by lane `sdk-5` (the SDK repo, `pipelines/entities/prompts.ts`, `pipelines/boot/registrySync.ts`, `sockets/pipelines.ts`, `sockets/plugins.ts`, `sessions/exposure.ts`, `sessions/settingsForm.ts`, admin prompts pages).

## Stop and ask (in the report) when

A name not given here is needed; the generated migration is not exactly the one column and FK at 0171; a file outside Files owned must change; `tsc` errors in a file you don't own; anything in CLAUDE.md §Decisions applies.

## Done means

The test files above green under the lock (report counts per file), `tsc` 0 errors in owned files, prettier clean on changed files. Report: changed files, the migration's file name and its full SQL, tests with counts, what `castMemberRowsOf`'s callers needed, open questions, Noticed not done.
