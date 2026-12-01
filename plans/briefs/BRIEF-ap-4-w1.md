# BRIEF ap-4-w1 — nobody edits a provided card by hand (ap-4c) — 2026-11-18

Worker brief from the `ap-4` supervisor. App only, in `/home/jody/github/serene-pub`. The SDK (`../serene-pub-sdk`) is read, never edited.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Owner AP1 (2026-11-17): "The plugins and core catalogues starter lorebooks are not owned by users, but by the source. Admins have limited management and can't mutate or delete them, only disable them or remove the plugin. To mutate, the admin/user clones it first."
A **provided card** is a character card carrying a genuine provided mark (`markedCharacter(extensions, uuid)` in `src/lib/server/plugins/providedMarks.ts` returns non-null) whose owner is present (`providedOwnerPresent(db, mark.plugin)`). Every hand door that changes a provided card, or a cast member of a live provided lorebook, refuses — the enabling administrator included.

## Rules (quoted for you)
- Correction 6 (cold review, rules over everything): *"The card sentence lives in `src/lib/shared/lorebooks/primerRow.ts` beside `primerRowEditRefusal`, taking a plugin name or null: **This character comes with ‹plugin›: make your own copy to change it.** / with null **This character comes with the pub: make your own copy to change it.** (core's rows name "the pub", `providedMarks.ts` 137–139). The cast-member doors keep `PROVIDED_BOOK_CAST_REFUSAL` where it already answers; the new sentence is for card doors. The decider is called at doors only, never inside `overwriteCharacterFromParsedData` / `createCharacterFromParsedData` (the sync itself calls those, `providedBooks.ts` 1100, 1193)."*
- Brief: *"One decider `providedCardProblem` beside `primerRowEditProblem` ... Every hand door that changes a provided card or a provided lorebook's cast member refuses with it, the enabling administrator included: update, delete, avatar / face, gallery, sprites, version restore, stat values, the lock switch, a person's card action that writes. Reading, copying ("Copy to my characters"), duplicating the lorebook, and disabling or removing the plugin stay."*
- *"The client must not offer what the server refuses: where a provided card shows edit controls, they are absent (find the existing read-only path used for a provided lorebook's rows and reuse it; if it needs more than two client files, report instead)."* Absent, never disabled.
- CLAUDE.md: Views never toast; one domain context per socket family toasts. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. Comments state the rule, never history (no "no longer", "used to", "previously", "now" — a ratchet test checks). It is a session, never a chat.
- The name `providedCardProblem` is given. Name the sentence function `providedCardEditRefusal(pluginName: string | null)` (mirrors `primerRowEditRefusal`). Any OTHER new exported name, prop, wire field or event: stop and report, do not add it.

## What the supervisor verified (use it)
Doors and where they are (line numbers approximate):
1. `sockets/characters.ts`:
   - `saveCard` (~846) — called only by `charactersUpdate` (~1174) and `sockets/redlines.ts` 705 (`characterVersions:restoreRedline`). Put the card check at the top of `saveCard` once the stored card is read: it then covers update, version choice, and the redline text restore. `saveCard` is never called by the sync.
   - `restoreCardFace` (~2906) — called only by `sockets/redlines.ts` 723. Check there.
   - `charactersDelete` (~1189), `charactersSetAvatar` (~2829), `charactersUploadGalleryImage` (~2532), `charactersDeleteGalleryImage` (~2609), `charactersReorderGallery` (~2715). The gallery doors take a card or a cast member (`canEditCastMember` at ~2519): for a member, refuse when the member's lorebook is a live provided lorebook.
   - Lines ~992–1001: the update keeps the stored provided mark — leave that code; the refusal comes first.
   - Leave alone: `charactersGet`, `charactersList`, `charactersDuplicate`, `charactersExportCard`, `charactersShare`, `charactersSetDefaultPersona`, the imports.
2. `sockets/sprites.ts`: the `spriteWrite` wrapper (~211) covers create/update/delete set, upload, add standard, update, delete, reorder; the owner is resolved near ~160–200 (`canEditCastMember` at ~175 for a member). Add the check once in the wrapper's owner resolution. Also `charactersFillSprites` (~663) and `charactersExpressSprite` (~724) (card actions that write). Leave `charactersListSprites`, `charactersTestSprite`, `charactersPreviewSpriteFill` (read / preview), `sessionMessagesSetSprite`, `sessionsSetSpriteSet` (a session's choice, not a card write).
3. `sockets/media.ts`: `mediaSetFrame` (~529), `mediaSetVisibility` (~594), `mediaDelete` (~661) on a media item that is a provided card's art (its face, gallery, sprites) or a live provided lorebook member's art. Find how media.ts already learns what a media item belongs to; if telling "this media is a provided card's" needs more than one query helper or touches another file, report instead of guessing. Leave list/thumbnail/cull/cache/spoken handlers.
4. Further files (the supervisor counted two; that is the limit for this brief):
   - `sockets/cardState.ts`: `cardStateSet` (~228), `cardStateSetSheets` (~244) — the card's stat values. Leave get and the slot/sheet authoring handlers (they author under the author's namespace, not on a card).
   - `sockets/portrait.ts`: `charactersGeneratePortrait` (~143, a card action that writes the gallery) and `charactersSetLikenessImage` (~202). Member path at ~82 (`canEditCastMember`): refuse a live provided lorebook's member. Leave `charactersPreviewPortrait`.
   - Already closed, test only, do not edit: the cast-member lock switch in `sockets/lorebooks.ts` (~2709–2745) refuses through `primerRowEditProblem` before it writes `castMemberLock`.
   - Not doors (leave): `sockets/describeLikeness.ts` ("Nothing is saved"), `sockets/images.ts` 572 (a read), `sockets/characterFolders.ts` (a person's own folder).
   If you find another hand door that writes a card and is not listed, report it; do not edit a file not listed here.

## The decider
In `src/lib/server/plugins/providedMarks.ts`, beside `primerRowEditProblem`:
`providedCardProblem(db: Db, target: { characterId: number } | { castMemberId: number }): Promise<string | null>`
- `characterId`: read the card's `uuid` and `extensions`; a genuine mark whose owner is present → `providedCardEditRefusal(null)` for `core`, else the plugin's name via `providedOwnerNames`; else null.
- `castMemberId`: the member's lorebook is a live provided lorebook (same test as `primerRowEditProblem`: `markedBook` + `providedOwnerPresent`) → the card sentence naming that lorebook's plugin; else null. A member of a person's own lorebook is the person's, whatever card it links.
- Takes the `db` (or `tx`) it is handed. JSDoc states the rule (called at doors only, never by the syncs).
- `providedMarks.ts` already holds an uncommitted edit by the supervisor (`ProvidedCharacterMark.key`); keep it. You are the only worker on this file now.

## Files owned (edit only these)
`src/lib/shared/lorebooks/primerRow.ts`, `src/lib/server/plugins/providedMarks.ts` (the decider only), `src/lib/server/sockets/characters.ts`, `src/lib/server/sockets/sprites.ts`, `src/lib/server/sockets/media.ts`, `src/lib/server/sockets/cardState.ts`, `src/lib/server/sockets/portrait.ts`, a new test `src/lib/server/sockets/characters.providedCard.int.test.ts`, `docs/characters.md`, and at most two client files for the read-only path (name them in the report before editing; if it needs a wire field in `src/lib/shared/sockets/types.ts`, or more than two client files, do not edit the client: report what it needs).
`sockets/characters.ts`, `sockets/sprites.ts`, `sockets/media.ts` carry uncommitted work by earlier lanes: build on it, never revert it.

## Files readable
Anything. Patterns: `primerRowEditProblem` callers in `sockets/entries.ts`, `sockets/lorebooks.ts`; existing tests `src/lib/server/plugins/primerRowReadOnly.int.test.ts`, `src/lib/server/plugins/providedBooks.int.test.ts` (fixtures for a plugin with a provided book and its carrier card). Client read-only path: `src/lib/client/lorebooks/BookSettings.svelte`, `LorebooksWorkspace.svelte` and grep `primerRowEditRefusal` / `readOnly` under `src/lib/client`.

## Out of scope
The sync (`providedBooks.ts`, `providedPrimers.ts`), any migration, the SDK, plugin install/uninstall, `foldProvided`, run outlets (`sprites/attach.ts`, `characters/portrait.ts`, `pipelines/runtime/*`). Files of lane `tc-1b` (never touch): `pipelines/runtime/host.ts`, `host.helpers.ts`, `sessionEvents.ts`, `pipelines/registrations/resolve.ts`, `db/schema.ts`, `sessions/branch.ts`, `sockets/sessions.create.ts`, `sessions/settings.ts`.

## Tests (Done means)
New `sockets/characters.providedCard.int.test.ts`: for a plugin's provided card, the enabling administrator is refused with the exact sentence (plugin name) at update, delete, set avatar, gallery upload/delete/reorder, a sprite write, fill sprites, card stat `set`, generate portrait, set likeness image, media delete/set frame of its face, redline restore (if cheap to set up; else say so); a live provided lorebook's member gallery/sprite door refuses; the lock switch on that lorebook's member is refused; `charactersGet` and `charactersDuplicate` still work; the same doors on the person's own card still work; once the plugin row is gone the update lands. Core (`null`) sentence: one pure test of `providedCardEditRefusal(null)`.
Also run `src/lib/server/plugins/primerRowReadOnly.int.test.ts` and the existing int tests of every socket file you edit that exist (e.g. `sockets/sprites*.int.test.ts`, `sockets/media*.int.test.ts`, `sockets/cardState.int.test.ts`, `sockets/portrait*.int.test.ts`; list which).
Typecheck the files you touched: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report only errors in your files; others are other lanes').

Every vitest run goes through the shared lock, one at a time, always with explicit paths:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-4-w1-<n>.log 2>&1"`
Never pipe vitest into `head`. An int test that opens a DB inside an `it` needs a 60 s timeout.

## Docs
`docs/characters.md`: one short paragraph where provided cards / cards that come with a lorebook are described: a character that comes with the pub or a plugin can't be changed by anyone, the administrator included; the sentence; **Copy to my characters** (from its cast member) makes one of your own.

## Edit discipline (hard)
- Exact-string edits only (the Edit tool). No scripted rewrites (`sed -i`, `perl -pi`, python rewriting a file, `prettier --write`). A worker today deleted unrelated lines with a scripted rewrite.
- Before reporting, run `git diff --stat -- <each file you were given>` and `git status --short` and confirm you changed nothing else.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not need `sdk:build` at all: never run it.)
- Never `git checkout` / `restore` in either repo. Never `kill -9`.
- Inside `db.transaction(async (tx) => …)` use only `tx`.

## Stop and ask (in the report, and stop that part) when
A ★ is unruled; a name not given here is needed; a wire field or event is needed; a file outside Files owned must change; a door needs judgment about who may write.

## Report
Return in your final message (do not write a report file): changed files with `git diff --stat`, each door refused (file:handler), doors left and why, tests run with pass/fail counts and log paths, tsc result for your files, the client files and what changed (or what the client would need), new UI copy, Noticed-not-done, any rule broken.
