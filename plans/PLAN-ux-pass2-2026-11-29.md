# PLAN ux-pass2 — build the second UX review — 2026-11-29

**Go:** owner, 2026-11-29, on the ten findings of `plans/REVIEW-ux-pass2-2026-11-28.md`: "I approve all items you listed". The lead reads this as a go on each finding's ★ proposal, with the readings and the held points below.

Source of every item: `plans/REVIEW-ux-pass2-2026-11-28.md` (finding numbers below are its numbers). Screenshots: `plans/review-ux-2026-11-28/pass2/`.

## How the approval is read (each is an assumption; the owner may overturn it)

- **Finding 2 carries open question UX9 with it.** The finding's proposal is "Settle with UX9: whatever tells the connections module about a failure also tells it about a success." The owner approved the finding and never questioned UX9, so UX9's recommended answer is built: the reply path *asks the connections module* to re-check a connection (the module's own sync; at most once a minute per connection), after a reply that failed because the connection did not answer, and after a reply that succeeded while that connection has a sync error recorded. The reply path never writes the connections row (P2).
- **Finding 4:** the first of the two offered shapes: one "is typing", one Stop, and the bar says what a person is waiting for. Not the "administrators only" shape.
- **Finding 7:** the rewording and the small fixes. The wizard stays a modal: "Whether the wizard should become a docked form like the rest is a larger question for you" was not an item to build.
- **Finding 8:** the lead's pick as written: members see what a preset does in story terms; the cost line ("calls per turn", "another model call") shows to administrators only; the opening sentence loses "each pipeline's".

## Held (not built by this plan)

- **Finding 10, "Passphrase" with password rules.** Offered as an either/or (rename to password, or drop the character rules). `src/lib/shared/validation/passphrase.ts` is "the one passphrase rule", shared with the recovery reset; either answer changes what an account accepts or a canon word. Goes to the questions page.
- **Finding 9, the sentence "No notes yet".** STYLE-GUIDE §6.7 (R10, 2026-11-05): "A session widget with nothing to show draws nothing … not placeholder text". That is open question UX7. This plan hides the filters and Sort over an empty list and adds no sentence.
- **Finding 9, Characters' "Inventory: none"** and the empty Cast/World panels: UX7 again.
- **Finding 6/turn line retry controls:** UX6 is still open; the failed pill and Try again are not touched.

## Constraints on every lane

- pr-9 is close: no migration, no new setting, no new table. A new socket event or a new published SDK name: the lane stops and asks. Removing or renaming a published SDK name is the owner's call.
- Standing rulings that bind: members never see or touch model plumbing; it is a session, never a chat; one domain context per event family is the only place that toasts; toasts must not cover actions; no other-product names; browser code runs on plain-http LAN and phones; P1 (a new automatic behaviour shows its cause), P2 (one writer per thing), P5 (core derives UI from SDK declarations).
- STYLE-GUIDE.md is the design canon; `docs/<area>.md` moves with behaviour; any new name goes through NOMENCLATURE §1/§24/§25.
- Every sentence a person can read is reported marked ★.
- SDK source is edited in `../serene-pub-sdk`; lanes never run `sdk:build`, `npm run build` or vite. The lead builds the SDK once, at the grouped verification, after checking no serene-pub dev server is up.
- Tests only under the shared lock in a capped scope.

## Lanes

Round 1 (together): **ux2-B**, **ux2-C**. Round 2 (together): **ux2-D** (supervisor) and **ux2-A** (one worker). C and D both touch the session page's forms and the SDK's shared UI, so they never run together.

### ux2-B — a connection's health follows what replies show (finding 2, and "9 models" from 10)
1. One request into the connections module ("re-check this connection"), served by its existing model sync (`src/lib/server/connections/modelSync.ts`), throttled to once a minute per connection in that module. Called by the reply path on (a) a failure classified as unreachable, (b) a success on a connection whose `modelsSyncError` is set. Admin's "Needs you" row and Models card then follow within seconds, both ways.
2. P1: the re-check is automatic, so its cause is visible where an administrator looks (the connection's row or the Needs-you line says when and why it was last checked, using fields that already exist; no new column).
3. Find out why Connections showed "9 models" for a server that lists one. Report the cause; fix only if it is a defect inside the connections module (stale models kept after the address changes) and needs no stored-data change.

### ux2-C — the controls of a turn (findings 4, 5, 6, and from 9 and 10)
4. While a reply is written: one "is typing" and one Stop on screen; the bar above the composer says what is being waited for in plain words in place of "Respond · 1/2".
5. A reply with more than one version shows "2 / 2" between a back and a forward arrow.
6. The Actions row loses "Pick who speaks" and "Regenerate" (both already on screen); the dot on More gets a title or goes; the composer's one-item "⋮" menu becomes the item itself.
7. "Writing to Main" becomes "Writing to the story", or goes when there is only one place to write.
8. A retried reply is stamped when it was written.
9. On a phone the turn line fits ("Your move, or pick who speaks").

### ux2-D — forms and words (findings 1, 7, 8, 9, and from 10)
10. `EditSessionForm.svelte` asks for the user list only when the viewer may read it (finding 1). If a member is meant to add people to a session, the lane reports what that would need; it builds no new request.
11. Character wizard: sentence case, "sessions", the example agrees with its own advice, formats stated once, the two icons beside Name and Nickname get a title or go. Description becomes optional unless something on the server needs it (then the form says why).
12. Session settings: members see presets in story terms; the cost line shows to administrators; the opening sentence loses "each pipeline's".
13. Session side tabs: Lore hides its filters and Sort over an empty list; the Characters initial fits its box; Scenario's Save looks disabled only when there is nothing to save.
14. Wording: sign-in failure ("That username and passphrase don't match."); Admin › General's opening sentence; the Characters card line ("In the session '…'"); Document View's Home collapses its checklist when every step is done and says sessions; Settings › User's two write-mode settings share one heading and one explanation.

### ux2-A — a member at an address they may not open (finding 3)
15. `/connections`, `/models`, `/sampling`, `/loadouts` and `/admin`, opened by a member, all show the not-found page ("This page isn't available") with its own title.

## Done means

Each lane: its targeted tests green, a report, a scope review. Then the lead: SDK build and tests, tsc, full app tests, build, and the same walk as the review (administrator and member, desktop and phone) showing each finding gone.

## Challenger round — 2026-11-29 (one round; all five accepted). Where this section and the text above differ, this section wins.

1. **UX9 is not ruled by the approval (accept).** Lane ux2-B's items 1 and 2 are **not built**. Evidence: pass 1 said "no new probing schedule" and "the lane stops and asks"; P1 wants a new automatic behaviour off until opted in; the connections row has only `modelsSyncedAt` / `modelsSyncError`, so "why it was checked" cannot be shown from existing fields; the reply path's error writers hold no connection id (only `pipelines/runtime/dispatch.ts` does). UX9 goes back to the owner with a third, smaller option: Admin › Overview, when opened, runs the same forced sync Connections already runs (`syncConnectionModelsById`) for the connections that fill a loadout. ux2-B shrinks to item 3 (the "9 models" diagnosis), one worker.
2. **Item 12 (accept).** No SDK field exists for an administrators-only sentence, and none is added. The `callsPerTurn` line shows to administrators only (`SessionPresetControl.svelte:85-93`); the cost words inside SDK purpose sentences ("Each is another model call." `core-catalog/src/registry/genres.ts:228, 252, 801`; Minimal's "one model call a turn", `seed/presets.ts`; Story's "What it costs", `genres.ts:535`) are reworded in story terms, each changed sentence ★.
3. **Item 7 (accept).** ★11 of 2026-11-05 ("keeps the last channel shown and says *Writing to ‹channel›*") and memory `project_story_visual_novel_layouts_2026_11_11` ("the Composer follow rule is not touched without the owner") stand. Only the fallback label changes, "Main" → "the story" (`core-catalog/components/shared/composer/ComposerWidget.svelte:105`). The line never "goes".
4. **Item 11 (accept).** `CharacterForm.svelte:173-181` also refuses an empty description; the server does not need one (`sockets/characters.ts:1350`). Description becomes optional in both the wizard and the full form.
5. **Item 6 (accept).** "Pick who speaks" and the Regenerate (`retry`) chip are hidden only while the same control is drawn elsewhere on screen, following the `turnLineContinues` precedent (`SessionHostViews.svelte:140-153, 277`); never dropped outright.

Also taken from the challenger: **item 5** — `SessionMessage.svelte:797-829` already draws "n / m" with a back arrow when `metadata.swipes.history.length > 1`; the lane first finds why a regenerated reply did not show it (likely a data or projection defect). **Item 8** — show the time the reply was written; never rewrite `createdAt` (ordering in `seatKeys.ts:496` reads it). **Item 4** — the words come from the SDK's run status (`RunStatusFrame.name`, declared step statuses, `runStatus.ts:132, 163-167`), not a new table in core; the turn line stays quiet while a reply streams (owner, 2026-11-13, "char is typing" three times). **Item 15** — no page says "This page isn't available" today (`routes/+error.svelte:28` says "That page doesn't exist"); the lane uses the existing not-found sentence and page unless that cannot be drawn inside the shell, and reports the sentence ★.

**Rounds, revised:** round 1: **ux2-C** and **ux2-D** (file sets below are disjoint). Round 2: **ux2-A** and **ux2-B**, one worker each.
- ux2-C owns: `src/lib/client/components/sessionPage/**` (except nothing of D's), `src/lib/client/components/pipelines/RunProgressCard.svelte`, SDK `core-catalog/components/shared/messages/**`, `components/shared/composer/**`, `core-catalog/src/shared/ui/conversation/**`, `src/shared/ui/turn-order/**`, `docs/sessions.md`.
- ux2-D owns: `src/lib/client/components/sessionForms/**`, `modals/CharacterCreatorModal.svelte`, `characterForms/CharacterForm.svelte`, `sidebars/characterRowsView.ts`, `settingsTabs/UserSettingsTab.svelte`, `admin/sections/general/Page.svelte`, `routes/document-view/+page.svelte`, `routes/api/login/+server.ts`, SDK `core-catalog/src/registry/genres.ts`, `core-catalog/src/seed/presets.ts`, the SDK widgets behind the session's Lore, Characters and Scenario tabs, `docs/characters.md`, `docs/session-layout.md`.
- ux2-A owns: `Layout.svelte`, `routes/admin/+layout.svelte`, `shell/viewRoutes.ts`, the four plumbing route pages, `docs/getting-around.md`.
