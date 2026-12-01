# BRIEF sh-1-w2 — hide the offer of a card already copied; docs and names — 2026-11-18

Worker 2 of lane `sh-1`. Worker 1 built the server half (column `lorebook_bindings.copied_from_character_id`, migration `0171_lorebook_bindings_copied_from`, `copiedCardIdsOf` / `alreadyCopiedRefusal` / `SHARED_CARD_REFUSALS.alreadyCopied` in `src/lib/server/cast/sharedCardCopy.ts`, the preflight in `sockets/sessions.update.ts`). Report: `plans/REPORT-sh-1-w2-2026-11-18.md` (if Write refuses it, return the report as your final message).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore` in either repo.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane never runs `sdk:build` at all.)

## Goal

Owner ruling SH1 (2026-11-18): "Store the source and stop offering a card that guest already copied into this session." The screen does not offer what the server refuses.

## Step 0 — correct worker 1's typing (small, do first)

Worker 1 stripped the column from cast member rows by deleting the key and changed `CastMemberRow` to `Omit<…>`; that broke `src/lib/client/components/lorebookForms/entryManager.ts:250` (not ours) and needed two `as unknown as` casts. Replace with: every row sent carries **null** for it.
- `src/lib/server/sockets/lorebooks.ts` `castMemberRowsOf` (~1569): return type back to `Promise<(M & Sockets.Lorebooks.CastRowVersion)[]>`; in the `members.map`, replace the destructure with `const m = { ...member, copiedFromCharacterId: null }` (or equivalent) under a one-line comment saying the rule: the card a copy came from is the server's; every row sent to a client carries null. Remove the two `as unknown as (typeof binding)[]` casts and their comments at ~2628 and ~2662, restoring `;[binding] = await castMemberRowsOf(db, [binding])`.
- `src/lib/shared/sockets/types.ts`: revert the one line `type CastMemberRow = Omit<SelectLorebookBinding, "copiedFromCharacterId"> &` back to `type CastMemberRow = SelectLorebookBinding &` — one exact-string Edit. **This file is shared with lane `sdk-5`, editing it now: exact-string Edits only, never rewrite or reformat the file, touch nothing outside the lines named in this brief.**
- `src/lib/server/cast/createdBy.int.test.ts`: the test asserting a `lorebooks:bindingList` row has no `copiedFromCharacterId` key now asserts it is `null` on a real copy (a copy made with `copySharedCard`, whose stored value is the card id); the forged create/update tests' "not echoed" checks expect `null`.
- `src/lib/server/sockets/sessions.sharedCardSeat.int.test.ts`: add one case beside the branch test: a branch whose mark is before the parent's copy was made (mark `0`) — `copiedCardIdsOf(db, branchId, guestId)` is `[]` (the member made after the fork is not the branch's).

## Step 1 — the offer (server)

- `src/lib/shared/sockets/types.ts`, `namespace CastToTake` → `interface Response` (~7565): add, after `members`,
  ```ts
  /** 🚧 The shared cards the caller already has a copy of in this session (`copiedCardIdsOf`); the pickers leave them out. Empty with `error`. */
  copiedCardIds: number[]
  ```
  (one exact-string Edit in that interface).
- `src/lib/server/sockets/sessions.participants.ts` `sessionsCastToTakeHandler` (~805–828): with access, `copiedCardIds: await copiedCardIdsOf(db, params.sessionId, socket.user!.id)` (import from `$lib/server/cast/sharedCardCopy`); without access, `copiedCardIds: []`. The response keeps `sessionId` (it is a scoped event). Do not change `castToTakeOf` in `sessions/guestSeats.ts`.
- `src/lib/server/sockets/sessions.castToTake.int.test.ts`: update any exact-shape assertion for the new field, and add one case: a guest who copied a shared card gets its id in `copiedCardIds`; another guest (or the owner) asking gets `[]`.

## Step 2 — the screen

`src/lib/client/components/sessionForms/EditSessionForm.svelte`:
- A state `copiedCardIds` (`$state<number[]>([])`, replaced whole, never mutated), set in the guest branch's `sessions:castToTake` listener (~1336–1347) from `msg.copiedCardIds ?? []`, beside `bookMembers`.
- `sharedToOffer` (~1032): `isGuest && canBringOwn ? sharedRows.filter((r) => !copiedCardIds.includes(r.id)) : []`; update its comment to say both rules.
- `sharedOfKind` (~203–206): leave out a card picked in **either** picker: `!sharedPicks.some((p) => p.card.id === r.id)`. `addSharedPick` (~207–211): add only when no pick of either kind holds that card. Update their comments to the rule: one shared card is one copy, so a card picked in one picker leaves both.
- Svelte 5 runes; no `$state(new Set())` (not reactive on mutation; use an array replaced whole as above). Views never toast.

`src/lib/client/components/sessionForms/editSessionSharedCards.dom.test.svelte.ts` (look at how its harness answers events, ~55): add cases —
- a card picked in the persona picker is not listed in the Characters picker (and the reverse);
- a card whose id is in the `sessions:castToTake` reply's `copiedCardIds` is listed in neither picker, while another shared card still is.

## Step 3 — docs and names

- `docs/sessions.md` § **What guests may seat** (~629, the **Guests can bring their own characters** bullet): add that a guest brings each shared character once: once a copy of it is in the session (its notes, or for a branch the notes it reads from where it branched), it is no longer listed under **Shared with you** and picking it again is refused (*You already brought ‹name› into this session.*); one character can't be picked as both a character and a persona in one save; removing the copy from the cast lists it again. Keep the doc's plain user-facing tone; no internal names.
- `docs/characters.md` ~324 (the paragraph about a guest picking a shared character): one or two sentences: the copy remembers which character it came from only so the guest isn't offered it twice; you (the sharer) still see no change and can't reach the copy through your character; copies made before this aren't remembered, so those characters can be offered once more.
- `NOMENCLATURE.md` (shared file, already modified by others: exact-string Edits only):
  - §9: a new row directly **after** the row `| **seat from a shared card** · \`copySharedCard\` 🚧 | …` (~455). Shape it like its neighbours (purpose, why, owns, does not own, ⚠ not): term cell `**copied from** (a shared card's copy) 🚧 · \`lorebook_bindings.copied_from_character_id\` / \`copiedFromCharacterId\` · \`copiedCardIdsOf\` · \`alreadyCopiedRefusal\` · \`SHARED_CARD_REFUSALS.alreadyCopied\``; text: Built 2026-11-18 (lane sh-1; owner SH1, 2026-11-18: "Store the source and stop offering a card that guest already copied into this session"; migration **0171**). The shared card a guest's copy was made from: nullable FK to `characters.id`, `on delete set null`, written only by `copySharedCard`. **Purpose:** refuse a second copy of one card by one person in one session, and leave it out of that person's **Shared with you** pickers (wire `sessions:castToTake` 🚧 `copiedCardIds`). **Owns** nothing else: never read for content, never joined to show the sharer anything, never sent to a client (every cast member row the lorebook events send carries null; `lorebooks:createBinding` / `updateBinding` drop it from a payload). The set checked is the books a session's seats resolve against (`seatBookOf`: attached book, own notes, ancestor notes up to each mark via `memberMadeBy`). Removing the copy's member frees the card (the check is by row). A duplicate / clone / session-start copy stores none. Copies made before 0171 hold null (no back-fill). Sentence 🚧 *You already brought ‹name› into this session.* — also for one card picked as both seat kinds in one save. ⚠ Not `character_id` (the copy is card-less; this is no link), not `created_by` (who made the member). Also note the screen rule: a card picked in one picker leaves both.
  - §25: append a line at the end of the file in the style of the 2026-11-17/18 lines: `- **2026-11-18 (lane sh-1 — a shared card's copy remembers its card; owner SH1, 2026-11-18: "Store the source and stop offering a card that guest already copied into this session"; migration 0171; 🚧 names and copy provisional).**` then *new* §9 row **copied from** with the names above; *new* wire `sessions:castToTake` `copiedCardIds`; *changed* `SHARED_CARD_REFUSALS` gains `alreadyCopied`; `memberMadeBy` exported from `sessions/seats.ts`; `castMemberRowsOf` sends the column as null; *changed (screen)* the guest's pickers leave out a card picked in the other picker. No retired word.

## Tests

One command at a time, always through the shared lock (never pipe vitest into `head`):

```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/sh-1-w2-<n>.log 2>&1"
```

Paths: `src/lib/server/cast/createdBy.int.test.ts src/lib/server/sockets/sessions.sharedCardSeat.int.test.ts src/lib/server/sockets/sessions.castToTake.int.test.ts src/lib/client/components/sessionForms/editSessionSharedCards.dom.test.svelte.ts src/lib/client/components/sessionForms/editSessionGuestSeats.dom.test.svelte.ts src/lib/shared/conformance/commentHistory.test.ts`. Report counts per file (read them from the log). An int test that opens a DB inside an `it` needs a 60 s timeout under load. Then `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (0 errors in your files; list others without touching them) and `npm run check` (0 errors; list any outside your files without touching them).

## Rules your work depends on (quoted)

- Brief correction 1: "No client writes the column." … "the column is never read by a client."
- Brief correction 4: "**The screen does not offer what the server refuses.** `EditSessionForm.svelte` `sharedOfKind` (203–206) / `addSharedPick` (208) hide a card picked in either picker". Rulings: "A player seat is never refused and never merged into a character seat" (owner, 2026-11-05) is about a member already in the session; each shared pick is a new copy, so SH1 (2026-11-18) governs it.
- Brief: "A scoped event keeps its scope key." CLAUDE.md: "An event in `SCOPED_EVENTS` must carry its scope key (`sessionId`, `lorebookId`…) in the payload, or `emitToUser` silently sends nothing." · "views register listeners for local state and never call `toaster`." · "`socket.off(event)` with no handler removes **every** listener app-wide; always pass the handler." · "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`." · "It is a **session**, never a *chat*." · Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Common: "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." "No other product's name in any repo file." "Behaviour that moves: update the `docs/<area>.md` in the same change." New names: "add the row to the group section and a line to §25 in the same change."
- NOMENCLATURE R3: qualify, never the bare noun. Use exactly the names in this brief; if you need any other new name (exported symbol, wire field, UI string), STOP and report.
- Existing copies stay null and are not back-filled. Out of scope: any link the sharer can see; back-fill; the composer.

## Files owned (the only files you may edit)

`src/lib/server/sockets/lorebooks.ts` (step 0 only) · `src/lib/shared/sockets/types.ts` (the two named edits only) · `src/lib/server/cast/createdBy.int.test.ts` · `src/lib/server/sockets/sessions.sharedCardSeat.int.test.ts` · `src/lib/server/sockets/sessions.participants.ts` (the castToTake handler only) · `src/lib/server/sockets/sessions.castToTake.int.test.ts` · `src/lib/client/components/sessionForms/EditSessionForm.svelte` · `src/lib/client/components/sessionForms/editSessionSharedCards.dom.test.svelte.ts` · `src/lib/client/components/sessionForms/editSessionGuestSeats.dom.test.svelte.ts` (only if its castToTake mock must gain the field) · `docs/sessions.md` · `docs/characters.md` · `NOMENCLATURE.md` (the §9 row and the §25 line).

## Files readable

Anything. Notably `src/lib/server/cast/sharedCardCopy.ts`, `src/lib/server/sessions/guestSeats.ts`, `src/lib/shared/sockets/interest.ts` (~163, castToTake's scope key), `plans/briefs/BRIEF-sh-1.md`.

## Out of scope (never build)

Anything in lane `sdk-5`'s files (the SDK repo, `pipelines/entities/prompts.ts`, `pipelines/boot/registrySync.ts`, `sockets/pipelines.ts`, `sockets/plugins.ts`, `sessions/exposure.ts`, `sessions/settingsForm.ts`, admin prompts pages); `entryManager.ts`; the owner's pickers; any change to the migration or schema.

## Stop and ask (in the report) when

A name not given here is needed; a file outside Files owned must change; `tsc` / `check` errors in a file you don't own that your change causes; anything in CLAUDE.md §Decisions applies.

## Done means

The six test files green under the lock (counts per file), `tsc` and `npm run check` 0 errors from your files, docs and NOMENCLATURE updated. Report: changed files, tests with counts, tsc/check results, open questions, Noticed not done.
