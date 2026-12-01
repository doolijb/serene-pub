# BRIEF scn-1 — honour a genre's scenario declaration; Chat declares one — 2026-11-20

One supervisor. SDK part first (one line + one comment), one `npm run sdk:build` from the app root, then the app part (at most 2 workers). Read `.claude/guides/multi-agent.md`, `plans/briefs/BRIEF-r4-common.md`, `plans/PLAN-programme-2026-11-15.md` ("Rulings 2026-11-20" both batches: SC1, SC2), `docs/sessions.md` (~358, ~427, ~504), NOMENCLATURE (`session-scenario` row ~592; §1, §24), `src/lib/server/pipelines/boot/specHashes.test.ts` 1–40. Return the full report in your final message. From a read-only planning pass: find every symbol by name, line numbers are approximate.

## Rulings (owner, quoted)
- SC1: "Honour it, and first set Chat (and any core genre that should have one) to declare a scenario".
- SC2, note: "How about chat and lair. I'm having trouble seeing a purpose for it in dungeon crawler". Built as: Chat gains one, the Lair keeps its own, Dungeon Crawler and the Guide declare none, **Story is left exactly as it is** (asked as SC3).
- From the question as asked: "A session that already holds scenario text keeps showing it, whatever its genre declares." and "a genre that declares none has no Scenario field and no *Add a scenario*."

## Facts
1. `SessionShape.scenario?: boolean`, absent = no field (`sdk/src/descriptors.ts` ~1082–1087); no validator reads it; its doc comment is stale.
2. `core-catalog/src/registry/genres.ts`: Story ~578 `true`; Chat ~778 `false`; Guide ~920 `false`; Lair ~1213 `true`; Dungeon Crawler ~1600 `false`. The SDK tree has other unstaged edits in this file: touch only the Chat line.
3. The Lair's scenario is the shared one (same flag, same `sessions.scenario` column).
4. No app code reads the flag. The shape already reaches the client whole (`Sockets.Sessions.Genres.Response`; `EditSessionForm.svelte` ~392 `modeShape`; `createSession.svelte.ts` ~726 `flow.shape`): no new payload field.
5. Surfaces: `StartSessionForm.svelte` ~1344–1355, ~3779–3808 (field and *Add a scenario*); `EditSessionForm.svelte` ~3371–3393; `routes/document-view/sessions/new/+page.svelte` ~333–339 and `[id]/edit/+page.svelte` ~651–654; `SessionViewPanel.svelte` ~583 (shows held text only: unchanged); preset editor `admin/sections/session-presets/IdPage.svelte` ~2262–2271 (applied by `applyPresetDefaults.ts` ~129–143); the Author's note widget (`sessionPage/requests/sessionScenario.ts`; only Story's layout places it).
6. Stored in `sessions.scenario`; written by `sessions.update.ts` ~417, ~622; copied on branch (`sessions/branch.ts` ~163); sent through `host.read.sessionCast.ts` ~764 → `promptFields.ts` ~553–559 → `templateContext.ts` ~416.
7. A genre's shape is stored only in its create spec (`pipeline_spec_versions.genre`), content-addressed (`boot/store.ts` ~131–160): an edited document publishes a new row and moves the pointer; no migration.
8. **Chat's reply template (`core-catalog/src/genres/chat/respond.ts` ~56–65) does not print `{{scenario}}`.** That is with the owner as SC4 and is NOT in this lane: do not edit any prompt template.

## Build
1. **SDK.** `genres.ts` Chat: `scenario: true`. Correct the comment at `descriptors.ts` ~1084–1085: *Chat, Story and the Lair say `true`; Dungeon Crawler and the Guide say `false`.* Expect exactly one pin to move: `core:spec/assistant-create@1.0.0` (`specHashes.test.ts` ~277): record the new hash with a dated note, no version bump. Any other moved pin, or any moved prompt or template snapshot: stop and report. Tests: `specHashes.test.ts`, `registryHashes.test.ts`, `contentAddressing.int.test.ts` (second boot changes nothing).
2. **One pure rule.** New `src/lib/client/components/sessionForms/scenarioField.ts`: `offersScenario(shape, heldText)` is true when the shape is unknown (the existing fallback, `EditSessionForm.svelte` ~389–391), when `shape.scenario === true`, or when `heldText.trim()` is non-empty. Table test `scenarioField.test.ts`.
3. **Start form.** The section (~3780) also requires `offersScenario(flow.shape, flow.fields.scenario)`; text typed or preset-filled survives a genre switch and keeps the field. Rewrite the comment at ~1344 to the rule. Dom test: Dungeon Crawler (no field, no action), Chat (action), Dungeon Crawler with preset text (field).
4. **Session settings.** The block (~3371–3393) under the rule, judged on the stored text at load, so clearing the box mid-edit does not remove it. If the card around it is then empty, the card is absent. Dom test in `sessionSettingsForm.dom.test.ts`.
5. **Accessible routes.** The same rule in both pages; if `new` does not have the genre's shape, load it the way `[id]/edit` does (~56); if that needs a new request, stop and report.
6. **Preset editor.** The Scenario default is absent when the preset's genre declares none and the preset holds none. If the page does not have the shape, stop and report.
7. **Server unchanged.** No refusal on create or update; the prompt variable prints stored text. One assertion in an existing prompt test: a Dungeon Crawler session with stored scenario still renders it.
8. **Docs.** `docs/sessions.md` ~427 and `docs/genres.md` (★: *Scenario appears when the session's genre has one (Chat, Story and the Lair do), or when the session already holds scenario text.*).

## Files owned
SDK: `core-catalog/src/registry/genres.ts` (the Chat line), `sdk/src/descriptors.ts` (the comment). App: `sessionForms/scenarioField.ts` + test, `StartSessionForm.svelte`, `EditSessionForm.svelte`, the two `document-view/sessions` pages, `session-presets/IdPage.svelte`, `specHashes.test.ts`, the tests named, the two docs, NOMENCLATURE §25 if a word moves. Anything else: stop and report.

## Not in this lane
Story (SC3). Any prompt template (SC4). The plugin repos (SC5). The Author's note widget and its requests (a custom layout placing it in a genre with no scenario still offers it: report only). No new setting, socket, payload field, name or migration.

## Rules
As `BRIEF-r4-common.md`. `sdk:build` only under the shared lock and only when no `vite` / `node build/index.js` process has its cwd in the app repo (VS Code's svelte language server and the owner's installed app under `/home/jody/Serene Pub/` do not count and are never touched); never while another lane is in the SDK — the lead says when. `npm run sdk:test` from the app root: exactly three standing failures. Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > <log in that scratchpad> 2>&1"`. Typecheck `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`. Edit tool only for existing files; no git command that changes index or tree; comments state the rule, never history; absent, never disabled; views never toast.

## Done
Tests of Build 1–7 green by path; `src/lib/client/components/sessionForms`, `src/lib/server/pipelines/boot`, `src/lib/shared/conformance` green; `tsc` 0; `sdk:test` three standing; one recorded hash move. Report under 500 words: built per item (file:line), the hash, every ★, tests with log paths, what stopped, noticed and not done.

## HELD (2026-11-20) on SC4, with corrections from the cold review
The Chat line cannot ship before SC4: the field's label says "This field will be visible in prompts" (`EditSessionForm.svelte` ~3376–3378) and Chat's template prints no scenario. The lane starts when SC3 and SC4 are answered; if SC4 = print, Build gains: `ASSISTANT_RESPOND_TEMPLATE` prints the scenario only when there is one (a session with none keeps its prompt byte-for-byte: test), its pin moves, and stored template presets pick up the edit by the existing boot path (state how).
Corrections:
1. **Preset editor (Build 6):** `Sockets.SessionAdmin.GenreRow` carries no shape (`shared/sockets/types.ts` ~4027–4039): read the shape through the existing `sessions:genres` request; no new request, no new payload field.
2. **No flash (Build 2, 4):** `modeShape` is null until `sessions:genres` arrives. "Not loaded yet" is not "unknown": while the genres are loading the field is absent unless the session holds text; "unknown" (loaded, and this genre is not among them: a switched-off plugin's) keeps the every-capability fallback. `offersScenario` takes the three states apart; table test covers each.
3. **Accessible `new` page (Build 5):** it sends no genre, so the server creates the standard genre (Story), which declares a scenario: no shape loading there; leave it as it is. The `[id]/edit` page follows the rule.
4. Existing Chat sessions read the active spec version (`listSessionGenres` → `activeVersionId`): after boot they see the new declaration; nothing is pinned to the old one. The stale comment is at `descriptors.ts` ~1082–1084 (it says "adventure").

## GO (2026-11-20) — owner rulings, quoted
SC3: "Story keeps its scenario, as today". SC4: "Chat's prompt prints the scenario when there is one". SC5: "Leave both as they are: neither has a Scenario field" (no plugin repo is touched).
Build as above with the "HELD … corrections" section applied, plus **Chat's prompt (SC4)**, in the SDK part: `core-catalog/src/genres/chat/respond.ts` `ASSISTANT_RESPOND_TEMPLATE` prints the scenario only when there is one, in the manner the shared turn template does (`core-catalog/src/shared/calls.ts` ~76: same variable, same guard; place it where that template places it relative to the character's description; ★ state the exact lines added). A Chat session with no scenario keeps its prompt byte-for-byte (test: render before/after with no scenario, equal; with one, exactly the added block differs). Expect two pins to move (`assistant-create`, `assistant-respond`): record both with a dated note; any other moved pin or snapshot: stop and report. State how an existing install's stored Chat respond template picks up the edit (the boot path that refreshes shipped template rows; a pub's own duplicate keeps its wording) and test that a second boot changes nothing. `promptFields.ts` ~553–559 decides which scenario prints (the session's, else none for a group, else the character's): unchanged; say in the report what a Chat session with no session scenario and a character scenario prints after the change (it may START printing the character's scenario: that is a behaviour change for existing Chat sessions with such characters — report the count of prompt-affecting cases precisely, with the rule, so the owner knows; do not suppress it).
`docs/sessions.md` and `docs/genres.md` say Chat's scenario is sent.
