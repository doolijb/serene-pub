# BRIEF cp1-fix-w2 — two frozen-column accesses (product fix) and the guest pipeline-cards proof — 2026-11-18

Worker of lane `cp1-fix` (supervisor reads your report). Repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

A. Remove two accesses to frozen character-version columns that lane ap-4 added outside the versions module (a product defect: the guard test is right).
B. Restore the proof in the guest pipeline-cards test with a card source that still exists.

## Files owned (the only files you may edit)

- `src/lib/server/plugins/providedPrimers.ts` (one block, below)
- `src/lib/server/sockets/media.ts` (one function, `providedArtProblem`)
- `src/lib/server/plugins/providedPrimers.int.test.ts` (one fingerprint line, below)
- `src/lib/server/sockets/characters.providedCard.int.test.ts` (add ONE test case, below; change nothing else)
- `src/lib/server/sockets/sessions.guestEditSession.int.test.ts` (the pipeline-cards case and its setup)

Files readable: anything. Out of scope: every other file, including `characters/versions.ts` and the guard test itself (no `ALLOWED` entry is added: the guard's rule allows none for these).

## The rule (quoted from `src/lib/server/characters/frozenColumns.guard.test.ts` header)

"Character versions (S4 stage 1) hold every card and cast-member version in `character_versions`. The columns that held the same data before are FROZEN (⏳, dropped in S5): nothing may read or write them except the versions module (`characters/versions.ts`), the lift (`characters/versionsLift.ts`) and the attic (`src/lib/server/attic/`, out of the scan). Two writers of one thing is a bug (P2), and a session-path module that reads a card copy reads a stale one." `lorebookBindings` frozen columns include `description` and `faceMediaId`.

The guard reports: `src/lib/server/plugins/providedPrimers.ts:545 lorebookBindings.description write` and `src/lib/server/sockets/media.ts:545 lorebookBindings.faceMediaId read`.

## A1. `providedPrimers.ts` ~541–545 — delete the second writer

In the release sync's cast loop, the member's new description is already written by the versions module's writer, `writeCastVersion(tx, { member: row.id, changes, writtenBy: "plugin:core", at: … })` (~533). The block right after it,
```ts
if ((row.description ?? "") !== m.description)
	await tx
		.update(schema.lorebookBindings)
		.set({ description: m.description })
		.where(eq(schema.lorebookBindings.id, row.id))
```
writes the frozen copy a second time. Delete that block (exactly those lines). Nothing else in the function changes. A member edited any other way leaves the frozen copy as it was; this path does the same. If removing it leaves an import unused, remove the import (check with `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` only if needed; the supervisor runs tsc).

### A1 test consequence: `providedPrimers.int.test.ts` ~755

The fingerprint `describeHolds` compares `${m.name}|${m.description}|<base versions' name/description>` between a refreshed starter row and the release written fresh. `m.description` is the frozen `lorebook_bindings.description` copy (a whole-row select). With one writer, a refreshed row's frozen copy keeps its first value while a fresh write's copy has the release's, so that term compares a stale copy by rule. Remove ONLY the `${m.description}|` term from that template string; the base versions' `name/description` (the member's real words) stay compared, as do `m.name` and everything else. Add a short comment on the line saying the member's words are its versions' (`character_versions`), the binding's own description column being frozen.

## A2. `media.ts` `providedArtProblem` ~539–543 — read the version's face

Replace the select of `schema.lorebookBindings.id` where `lorebookBindings.faceMediaId = row.id` with a select of `schema.characterVersions.castMemberId` from `character_versions` for the versions that wear the file as their OWN face — exactly the predicate `src/lib/server/media/access.ts` ~42–47 uses (`wornByVersion`):
```ts
and(
	isNotNull(schema.characterVersions.castMemberId),
	eq(schema.characterVersions.faceMediaId, fileId),
	sql`NOT ('faceMediaId' = ANY(${schema.characterVersions.follows}))`
)
```
(a followed face is the card's file, which the card branch above already answers for). Add each non-null `castMemberId` to `members`. Do not export or move `wornByVersion`; write the predicate inline (add `isNotNull` to the `drizzle-orm` import). Keep the function's doc comment true.

### A2 test: one case in `characters.providedCard.int.test.ts`

Read the file's fixture: it already has a live provided lorebook's cast member `bookMemberId`. Add one test in the `"a live provided lorebook's cast member"` describe: a file in that lorebook (a `files` row with the book's `lorebookId`, owned by the admin) set as the member's base version's own face (`character_versions.face_media_id` on the member's base row, `faceMediaId` not in `follows`); a media door that runs `providedArtProblem` (`media:setFrame` handler `mediaSetFrame`, or another door in `media.ts` that calls it — read which ones and their params) refuses with the file's provided sentence (the file uses `SENTENCE`/the plugin-name sentences: match what `providedCardProblem` returns for a cast member). Before your media.ts change this case would pass only through the frozen column; write it so it proves the version read (the frozen `lorebook_bindings.face_media_id` stays null in your fixture).

## B. `sessions.guestEditSession.int.test.ts` — `sessions:pipelineCards is the owner's`

Intent (file header, owner ruling G1 2026-11-16): the owner's pipeline cards are not a guest's — a guest, an administrator guest and a stranger get `[]`; the owner gets the list. `owner.cards.length > 0` is what makes the guests' `[]` a real proof (there was something to withhold). It is 0 because the only swappable node the default Story session had was the turn-order strategy, which lane tc-1d removed (owner TN4: a turn order is a set of options, never a swapped node; no core node offers swaps).

A card source that still exists: the generic swap machinery, proven in `src/lib/server/pipelines/entities/bindings.int.test.ts` ~315–335 with the test-only pipeline in `src/lib/server/pipelines/entities/swapTarget.fixture.ts` (`swapTargetSpec`, `SWAP_TARGET_SPEC`, `SWAP_TARGET_NODE`; its `strategy` node offers swaps). Do the same here, scoped to this test's own session so the file's other cases are untouched:
- publish `swapTargetSpec()` with `saveDocument(db, …, { publish: true })` (once; `beforeAll` or inside the case),
- register it on Message completed for THIS session: `rowOfDecl(eventRegistration("core:event/message-completed@1", SWAP_TARGET_SPEC), { kind: "session", sessionId: t.sessionId }, <origin>)` inserted into `schema.registrations` (read `registrations/rows.ts` for the scope type and a fitting origin; if a session-scope row does not make `listSessionPipelineCards` list the card — it resolves one slug per event the genre lists (`bindings.ts` ~692–727) — use the genre-scope row the bindings test uses but for a genre/session combination that touches no other case, and say which and why),
- keep every existing assertion, and replace `expect(owner.cards.length).toBeGreaterThan(0)` with a stronger one: the owner's cards include the fixture's card (`spec === SWAP_TARGET_SPEC && nodeKey === SWAP_TARGET_NODE`) with more than one option. Update the case's comment to say where the card comes from (no core node offers swaps; the fixture's does).
Do not delete the case or weaken the three `[]` assertions.

## Rules you must follow (quoted from the lane's rules)

- "exact-string edits only: no sed -i, no shell redirects into files, no scripted rewrites." Use the Edit tool.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`." and "Never `prettier --write`, never pipe prettier output into a file." Never `git checkout` / `restore` in either repo. If `--check` fails, report whether the lines you touched are the cause; do not reformat the file.
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build. Never run `npm run build`: a browser walk runs against a built copy.)
- **One heavy command at a time, across lanes.** Every vitest run goes through the shared lock, exactly:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cp1-fix-w2-<n>.log 2>&1"`
  Always at least one path; never pipe vitest into `head`. Read the log with grep / tail. An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- Inside `db.transaction(async (tx) => …)` use only `tx`. Never `kill -9` anything. Never seed a row at a hardcoded id.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat. Views never toast.
- No new exported names. Do what this brief says at the size it says; anything else under Noticed, not done.

## Done means

One locked run, all green: `src/lib/server/characters/frozenColumns.guard.test.ts`, `src/lib/server/plugins/providedPrimers.int.test.ts`, `src/lib/server/sockets/characters.providedCard.int.test.ts`, `src/lib/server/sockets/mediaFrame.int.test.ts`, `src/lib/server/sockets/media.int.test.ts`, `src/lib/server/sockets/sessions.guestEditSession.int.test.ts`, `src/lib/server/pipelines/entities/bindings.int.test.ts`. Then `npx prettier --check` on the files you edited.

## Report (final message)

Per item: what you changed (file:line), the new test case's name, the test run (files / passed / failed), prettier result, anything you could not settle, any rule you broke.
