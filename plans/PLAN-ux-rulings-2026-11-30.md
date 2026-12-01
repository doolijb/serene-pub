# PLAN ux-rulings — build the owner's answers UX1–UX13 — 2026-11-30

**Go:** owner, 2026-11-30: thirteen answers on the questions page, recorded verbatim in `plans/RULINGS-ux-2026-11-30.md`. Each answer rules a ★ that an approved review item was waiting on ("Fix/improve all", 2026-11-28; "I approve all items you listed", 2026-11-29), so each is built as answered. Where an answer leaves something unsaid, the reading is listed below as an assumption.

## How the answers are read (assumptions; the owner may overturn)

- **UX1 "Remove the shipped character".** The shipped character is the *starter character* offered as the first card on the home wizard's **Pick a character** step (`src/lib/shared/characters/starterCharacter.ts`; nothing is seeded, a row exists only after a person picks the card). Removing her = the offer card, its module and its docs go. A copy a person already made is their own character and is not touched (no data change). The Ninth Mile starter lorebook stays as it is, including its entries that name Nell (she is part of that world's text). The default persona's portrait was not answered: nothing changes there.
  **Consequence to report, not to solve:** on a fresh install the Pick a character step has no ready-made card; a person writes or imports one first. The lane checks the step is still passable and reports what a first run looks like.
- **UX3:** `package.json` version only; no release-notes page is written (not asked).
- **UX7:** nothing built; the three empty-panel points (Cast/World hint, Lore "No notes yet", "Inventory: none") are closed.
- **UX10:** minimum 12, maximum unchanged, the three character rules go. Only *setting* a passphrase is checked; signing in with an older, shorter one keeps working (the lane verifies sign-in never runs the schema).
- **UX13:** the Add guests picker for a non-administrator reads `conversations:people` (`UserSelectModal` already has that `source`); administrators keep `users:list`. With Messages off for the pub a member's button is not offered (or says why): the lane reports which, ★.

## Constraints on every lane

- pr-9 is close: **no migration, no new table, no new setting, no new socket event, no new/renamed/removed published SDK name**. A lane that needs one stops and reports.
- UX12 stores one new value inside the message row's existing metadata JSON (the owner allowed "one new stored value on the message"). Older rows have none and show their creation time; no boot pass. `createdAt` is never rewritten (ordering reads it).
- Standing rulings that bind: members never see or touch model plumbing; DG3 "never publish raw errors directly to the message body"; "Old failed replies keep what they showed (no rewrite)" (2026-11-17); it is a session, never a chat (the genre name "Chat" is the ruled exception, UX2); one domain context per event family toasts; P1, P2, P5; browser code runs on plain-http LAN and phones.
- STYLE-GUIDE.md and `docs/<area>.md` move in the same change; NOMENCLATURE §25 ledger gets a line for any term added, renamed or retired (the *starter character* row is retired: §23).
- Every sentence a person can read is reported ★, old → new.
- Lanes never run `sdk:build`, `npm run build` or vite. Tests only under the shared lock in a capped scope.

## Lanes

Round 1 (together): **uxr-M** (supervisor) and **uxr-H** (one worker). Round 2 (together): **uxr-S** and **uxr-P** (one worker each). The lead does UX3 and the shared files (NOMENCLATURE, STYLE-GUIDE lines queued by lanes).

### uxr-M — the message and the turn line (UX5, UX6, UX11, UX12)
1. **UX5.** For a failed reply the message body carries only the plain sentence for everyone; the service's raw text is no longer drawn under the message for an administrator, and is readable in **Inspect run**. First find where the raw text is drawn and whether Inspect run already shows it (then only the message changes). Old failed rows: what they stored stays stored; only what is drawn changes.
2. **UX6.** `TurnLine.svelte:123`: the pill reads **Last run failed**; the reason is the pill's `title`. Try again stays.
3. **UX11.** `SessionMessage.svelte:832-833`: the lone forward arrow (no second version yet) is titled ★ "Write another version; this one is kept". When versions exist the arrow keeps its present title.
4. **UX12.** The write that finishes a reply stores the time it was written in the row's metadata; the message shows that when present, else `createdAt`. `docs/sessions.md:273` is corrected. One writer (P2): the module that already makes the finishing write.
- Owns: SDK `core-catalog/components/shared/messages/**`, `core-catalog/src/shared/ui/conversation/**`; app `src/lib/shared/utils/generationStatus.ts`, the server file(s) that make the finishing write of a reply (named in the report; `runtime/host.ts` and `sockets/sessions.messages.ts` belong to this lane for this build), the Inspect run view, `docs/sessions.md`, `docs/troubleshooting.md`.

### uxr-H — Home and onboarding (UX1, UX2, UX8)
5. **UX1.** Remove the starter character: the card and its state in `src/routes/+page.svelte` (~200-202, 446-450, 1276-1288, 3172-3225), `isStarterCharacterRow` use in `src/lib/client/wizard/wizardPicks.ts`, the module `src/lib/shared/characters/starterCharacter.ts` and its test, `docs/getting-started.md:82-84`, the mention in `docs/lorebooks.md:334` if it names her as a character to pick, the comment in SDK `core-catalog/src/primers/ninth-mile.ts:6-9`. Onboarding's other sentences that promise a ready character are found and reported ★.
6. **UX2.** `src/routes/+page.svelte:3141`: "a plain chat with the model" → ★ "a plain conversation with the model". The genre's name stays.
7. **UX8.** The onboarding model list preselects the Recommended model when one is marked, opens scrolled to it, and the reason line describes the selected row; with no mark the first stays preselected. A person's own pick is never overridden once made.
- Owns: `src/routes/+page.svelte`, `src/lib/client/wizard/**`, `src/lib/shared/characters/starterCharacter*.ts`, `docs/getting-started.md`, `docs/lorebooks.md` (that paragraph), the one comment in `ninth-mile.ts`.

### uxr-S — session lists and session settings (UX4, UX13)
8. **UX4.** Sessions opens as cards at Half and Focus, like Characters (STYLE-GUIDE §6.4 L6): the *default* display changes; a person's stored choice still wins; the width rule (§5.2 L7) is untouched. STYLE-GUIDE §6.4 is updated.
9. **UX13.** `EditSessionForm.svelte`: **Add guests** shows to a session's owner who is not an administrator when the pub's Messages are on, with `UserSelectModal source="conversations:people"`; administrators unchanged. The server's existing gate on adding a guest is read, not changed.
- Owns: `src/lib/client/components/sidebars/SessionsSidebar.svelte` and the list-mode helper it uses, `src/lib/client/components/sessionForms/EditSessionForm.svelte`, `modals/UserSelectModal.svelte`, `docs/sessions.md` is uxr-M's: queue the lines; `docs/group-sessions.md`.

### uxr-P — passphrase and Admin › Overview (UX9, UX10)
10. **UX10.** `src/lib/shared/validation/passphrase.ts`: min 12, no character-class rules; the hint sentence ★; every place that repeats the old rule in words (forms, docs, env/recovery docs) follows.
11. **UX9.** When Admin › Overview is opened, the server runs the connections module's own forced sync (`syncConnectionModelsById`, the call Connections already makes) for the connections that fill a loadout, then answers `admin:overview` from the fresh state. Not on a timer, not from the reply path. The call goes through the connections module (P2); the overview handler writes nothing itself. If the sync is slow, Overview must not hang: the lane reports how it bounds the wait (answer first, then re-emit, using the existing event).
- Owns: `src/lib/shared/validation/passphrase.ts` and tests, the account forms that print the rule, `src/lib/server/sockets/adminOverview.ts`, `src/lib/server/admin/attention.ts`, the Admin Overview page component, `docs/system-settings.md` / the accounts docs page, `docs/connections.md` (one sentence).

### Lead
12. **UX3.** `package.json` → `0.6.0-pr-9`; find and run the checks that read the version.

## Done means

Each lane: targeted tests green, a report, a scope review. Then the lead: one grouped verification for this plan **and** the unverified part of `PLAN-ux-pass2-2026-11-29.md` (SDK build and tests, tsc, full app tests, build), then one walk as administrator and member, desktop and phone, with the stand-in model, covering both plans.

## Challenger round — 2026-11-30 (one round; all five accepted). Where this section and the text above differ, this section wins.

1. **UX9 (accept).** `admin:overview` is asked for by the rail, the Admin sidebar, every section change, once a minute while Admin is open, and every `admin:overviewStale` push (`src/lib/client/admin/adminHealth.svelte.ts:19-24, 72-79, 90-104, 120-136`); a sync inside the handler would be a background check and could loop (`modelSync.ts:315, 478` mark the overview stale). So: **only the Overview page's own open** asks for the re-check, by a param on the existing event (`admin:overview { recheck: true }`; never the rail, sidebar, minute tick or stale push). The handler answers at once from stored state, then calls **one connections-module function** that force-syncs the connections `loadoutsFilledBy(defaults, id)` names and broadcasts what `connectionsSyncModels` broadcasts (`sockets/connections.ts:2554-2586`: `connections:models`, `connections:list`, `connectionDefaults:list`), under the same per-user forced-sync budget; the existing stale push then refreshes Overview. uxr-P also owns `src/lib/server/sockets/connections.ts`, `src/lib/client/admin/adminHealth.svelte.ts` and `docs/environment-variables.md`.
2. **UX5 (accept).** The text drawn under a failed message for an administrator is the row's `error.connection` (connection name · model, plus `detail`): built at `src/lib/server/utils/generationStatus.ts:263-279` (the plan's `shared/` path was wrong), drawn at SDK `SessionMessage.svelte:1155-1166`. Inspect run today shows only the run's `haltReason` (`inspector/receiptView.ts:531-534`) and refuses when no run wrote the row (`sessionPage/requests/inspectRun.ts:23-24`). So, **before the line leaves the message**: Inspect run opened from a failed message draws that message's stored `error.connection`, including when no run is recorded (the refusal sentence, then the stored detail). If a failure class cannot be shown there, it is reported ★ and its line is **not** removed. uxr-M also owns `src/lib/client/sessionLayout/messageLayouts.css` (the rule at ~544 for the removed part), `src/lib/client/components/pipelines/inspector/**`, `sessionPage/requests/inspectRun.ts`; the STYLE-GUIDE.md:2028 entry is queued for the lead.
3. **UX13 (accept).** "With Messages off for the pub, a member still cannot add guests" is enforced on the server (P1): `sessions:addGuest` (`src/lib/server/sockets/sessions.ts` ~1280-1300), for a non-administrator, applies the existing `assertMessagingOn` (`src/lib/server/conversations/store.ts:96-107`). No new name or event. uxr-S owns that one handler in `sockets/sessions.ts` for this build. Both gates in `EditSessionForm.svelte` change (button 3223, modal mount 3973).
4. **UX1 (accept; scope unchanged).** Removing the starter character ends item B4 of the 0.6 readiness build (2026-10-30, "an offline starter character plus a Freeform world"): an offline first run has no ready-made character (Browse the library needs the internet); Create one, Import and **Talk to an AI** (no character) remain, so the step stays passable. The Ninth Mile primer's "no cast on purpose" reason goes with her: `ninth-mile.ts:5-9` and `docs/lorebooks.md:334` are rewritten. The owner is told. Lead: NOMENCLATURE.md:438 (term retired, §23) and §25.
5. **UX12 (accept).** Assumption, stated: one row-level time, "when the row was last finished, whichever version is shown" (a per-version time would need a parallel array in `messages/reasoningMetadata.ts`: not built, reported ★). Every write that finishes a reply stamps it through one helper: the successful finish (`pipelines/runtime/host.ts:4187-4201`; metadata is written there only when non-null, so the key must be written even when `thought` is null) and the two stop paths (`pipelines/runtime/liveRow.ts:546-552`, `sockets/sessions.messages.ts:1940-1948`). uxr-M owns `liveRow.ts` too.

Also from the challenger: **UX8** the Recommended mark depends on hardware facts that arrive after the list (`DetectedModelPicker.svelte:50`), so the preselect waits for it and never takes back a person's own pick; uxr-H owns `DetectedModelPicker.svelte`. **UX11** the wait sentence (`swipeWhen[1]`) keeps winning as the arrow's title when present. **UX10** the invite page shows no rule hint (`src/routes/invite/+page.svelte:108-130`): Noticed, not done. Anchors for every item are in the briefs.
