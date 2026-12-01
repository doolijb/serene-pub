# BRIEF tc-1g-w1 — the owner's turn controls, server half — 2026-11-19

Worker of lane tc-1g (supervisor reads `plans/briefs/BRIEF-tc-1g.md`; you do not need it). App repo `/home/jody/github/serene-pub`, SDK `/home/jody/github/serene-pub-sdk`. Return your full report in your final message (you cannot save report files in `plans/`).

- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You should need no `sdk:build`; the supervisor runs it.)

## Editing rules (each has cost hours here)
- **Edit tool only.** No `sed -i`, no `cat >>` / shell redirects into repo files, no python or scripted rewrites, no `prettier --write`, no rewriting a whole existing file. New test files may be created with Write.
- No git command that changes the index or working tree (no add, checkout, restore, stash, commit). The tree holds much staged work from other lanes: leave it.
- Tests only under the shared lock, paths first, never `-u`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1g-w1-<n>.log 2>&1"`
  Never pipe vitest into `head`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (also under the lock). No `npm run build`.
- Never `kill -9`. No migration, no new setting, no new event or socket event. Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now" (a conformance test counts them). It is a **session**, never a chat. No raw id ever reaches a person. Members never see model plumbing.
- A new exported name: tell the supervisor in your report (it records it in NOMENCLATURE §25). Do not edit NOMENCLATURE, docs or STYLE-GUIDE.
- Standing failures you leave alone: `pipelines/boot/paramsSlotWiring.test.ts` (2), `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`, `plugins/pluginVariables.int.test.ts`, `plugins/pluginDefaultConfigName.int.test.ts`.
- Anything you find that is not in this brief: **Noticed, not done** in the report. If something below cannot be built as written, stop that item and say exactly why; never reinterpret.

## Already done by the supervisor (do not redo)
In `src/lib/shared/sockets/types.ts`: `SettingsForm.Address` gains `| { kind: "turnOrderOption" }`; `SettingsForm.Field` gains `group?: string`; `Sessions.TurnOrder.Push` gains `standstill?: "no-turn-order" | "no-auto-advance" | "no-extent" | null` (absent = keep the last value; `null` = clear); `SessionAdmin.PresetEditor.Setting` gains `showIf?: { field: string; equals: unknown }`. SDK `sdk/src/sessionDossier.ts` `turn.standstill?` (worker 2 consumes it). `addressId` in `settingsForm.ts` will not typecheck until you add the new case.

## Files you own
- `src/lib/server/sessions/settingsForm.ts`
- `src/lib/server/sessions/settings.ts` — only the refusal sentence in `setTurnOrderOption` (~434)
- `src/lib/server/sockets/sessionSettings.ts`
- `src/lib/server/sessions/turnOrderPush.ts`
- `src/lib/server/sockets/sessions.ts` — only the view's turn-frame block (~895–915, `turnOrderFrameOf` inside the `sessions:view` handler)
- `src/lib/server/sockets/sessions.update.ts` — only to send the owner a turn frame after a `session-updated` whose `changed` can move the standstill (task 4)
- `src/lib/server/sessions/presetEditor.ts`
- `src/lib/server/sockets/sessionAdmin.ts` — only the one call `normalizePresetSettings(...)` (~1127), to pass the preset's stored settings
- Tests: `src/lib/server/sessions/settingsForm.int.test.ts`, `src/lib/server/sessions/turnOrderOption.int.test.ts`, `src/lib/server/sessions/presetEditor.int.test.ts`, `src/lib/server/sessions/sessions.turnOrder.int.test.ts` (or a new `src/lib/server/sessions/turnStandstill.int.test.ts`), and any `src/lib/server/sockets/sessionSettings*` / `sessionAdmin*` test that pins what you change.

Readable: anything. Key: `src/lib/server/pipelines/registrations/resolve.ts` (`registrationsOn` 639–691, `storedChoiceOf` 574–620, `oneToRun`, `onEvent`, `effectiveRegistrations`), `src/lib/server/sessions/turnControlsMapping.ts` (`autoAdvanceOf`, `autoAdvanceInNewShape`, `oldManualOf`), `src/lib/server/sessions/autoAdvance.ts` 209–231, `src/lib/server/utils/statementProfile.ts`, SDK `sdk/src/settings.ts` (`FieldDecl.group` 292, `showIf` 323, `isVisible` 1240), `core-catalog/src/registry/genres.ts` (`AUTO_ADVANCE_FIELD` 81, group "Turns").

## Tasks

### 1. Carry the declared group (settingsForm.ts `genreGroup`)
Every genre field the form emits carries `group: <FieldDecl.group>` when the declaration has one. Nothing else; no group name is invented.

### 2. The Turn order control (settingsForm.ts)
Rulings, quoted: "Turn order is a new address kind, emitted only when the session has more than one registration on the event; owner reach; ignores Show advanced controls." Label **Turn order**, description "Who is prepared to speak next, and in what order."
- Address `{ kind: "turnOrderOption" }`; `addressId` → `JSON.stringify(["turnOrderOption"])`. `updateSetting`'s kind guard (~1425) accepts it.
- In `build`, resolve `effectiveRegistrations(db, sessionId)` **once, before** `genreGroup`, and pass it in; reuse that same resolution for the pipeline groups below (no second call).
- Options = `onEvent(resolved.effective, eventIdOf(coreEvents.turnOrderAsked))` (see how `settings.ts` 429–432 does it), in registration order. Emit the field only when there are **two or more**.
- Each option is a member `{ key: <registration key>, label }`; `label` = the registration's `label` (i18n-aware, as `text()` does), else its pipeline's name (`pipelineSpecs.name`; batch the names in one select, or reuse the `names` map the build already reads — move it up if needed). **Never an id**; a test asserts no member label contains `:`. If a name can genuinely be missing, report what you did.
- **The value** (correction, rules over everything): read through `registrationsOn(db, sessionId, eventIdOf(coreEvents.turnOrderAsked), { resolved })` — "the one place the stored choice is read" — never "column, else default". Value = `run[0]?.key`. `inherited` = the key of the option marked `default: true` (what a reset gives). `control: "enum"`, `reach: "owner"`, `source` = `"session"` when the column is set else `"genre"`, `editable: true` for the owner and an administrator in their own session (no lock exists for it).
- **Left out for tc-1c's leftover sessions**: when `session.turnOrderOption` is null **and** `run[0]?.key` differs from the default option's key (the old-shape branch of `storedChoiceOf` read something else), emit no field (until the owner answers TCP1). Report how the form detects them (that condition) and that such an owner sees nothing new.
- A stored key that is not offered any more reads as the default (`oneToRun`); the control shows the default selected, no extra sentence.
- `group`: the declared group of the genre's `autoAdvance` field when the genre declares one (Turns in the core genres), else none. Position: immediately before the `autoAdvance` field in the genre group's fields; when the genre declares no `autoAdvance`, first. If the genre group would otherwise be null (no genre fields at all) but the control is due, return a genre group holding just it.
- **Write**: `located` entry with `changes: "turnOrderOption"`; value null or equal to the default key → `setTurnOrderOption(db, sessionId, null)`; else `setTurnOrderOption(db, sessionId, value)`; a returned `error` throws `SettingRefusal(error + " Nothing was saved.")` (match how other refusals end; check `updateSetting`). Widen the `changes` union (`Located.changes`, `updateSetting`'s return, `sessionSettings.ts` `let changes`) to include `"turnOrderOption"`.
- `settings.ts` ~434: the refusal becomes exactly `That turn order is not offered in this session.` (no key).
- `sockets/sessionSettings.ts`: `changed: [changes]` then carries `turnOrderOption` on `session-updated`. **Check** every consumer of `session-updated`'s `changed` (grep `changed.includes`, `changed:` in `src/lib/server`, the SDK's payload type) and report whether any switches on a closed list of values; if one would refuse or mis-handle `turnOrderOption`, stop and report rather than editing it.

### 3. Auto-advance's extent locked with an old-string lock (settingsForm.ts)
Correction, quoted: "The extent is presented locked only while the switch is locked **at an old string** (tc-1e note 3); a locked `true` with an open extent keeps the extent editable." So: when the `autoAdvance` setting has `lockedAt` and its raw value is one of `"off" | "next" | "round"`, the `autoAdvanceRuns` field is presented with the same `lockedAt`, `editable: false`, the same `readOnlyReason` the switch gets, and is not located. Keep `showIf` handling, `oldManualOf` call and every ⏳ bridge (`autoAdvanceOf` string branch, `oldManualOf`, the write bridge 372–391) exactly as they are — do not touch them.

### 4. The standstill on the owner's turn frame (turnOrderPush.ts, sockets/sessions.ts, sessionSettings.ts, sessions.update.ts)
Correction, quoted: "The reason rides on the turn frame sent with `sessions:view` (`sockets/sessions.ts` 895–915, `turnOrderFrameOf`), which goes to one viewer whose access is known: the server sets it **for the owner only** and never sends it to anyone else." Pushes (`pushTurnOrder`) carry **no** `standstill` and cost nothing more.
- Values, first that applies wins:
  1. `"no-turn-order"`: no registration in the session's effective list on Turn order asked.
  2. `"no-auto-advance"`: the session's genre declares no `autoAdvance` field (TA1).
  3. `"no-extent"`: Auto-advance reads on and its extent is null — exactly the `autoAdvance.ts` 214–231 reading (`resolveSessionSettings` + `oldManualOf` + `autoAdvanceOf`; reuse its functions, do not write a second rule; you do not own `autoAdvance.ts`, so any helper goes in `turnOrderPush.ts`).
  4. otherwise `null`. Auto-advance simply switched off is `null` (no sentence).
- The view frame for the owner (`access.isOwner`) always states the property (`standstill: <value or null>`); for anyone else the property is absent. Keep the lane scoping (`laneScopedRecipients`) as it is.
- **After a change that can move it**: nothing re-sends the view on `session-updated` today, so send the **owner** (not the asker unless the asker is the owner; guests may edit sessions) one turn frame with `standstill` stated, through the same lane scoping, only on: an owner's setting change in `sessionSettings.ts` (`changes` = `genreFields` or `registrations` or `turnOrderOption`), and in `sessions.update.ts` after the `session-updated` emit when `changed` holds a value that can move it (the preset, genre fields, the session's registrations/rebinds/functions — find the exact `changed` words used there and list them in your report). Find the existing helper for emitting to one user's sockets (how `broadcastToSessionUsers` / `emitToUser` reach a user id) and reuse it. `sessions:turnOrder` is scoped; its payload carries `sessionId`. Never on a push.
- **Statements** (correction: "At no extra statement" is withdrawn; measure with `utils/statementProfile.ts`): (a) a session with a turn order and a working Auto-advance costs **0** more per reply and per push (pushes unchanged; `npm run test:budgets` is not needed — run the statement floor tests `src/lib/server/pipelines/runtime/statementFloor.chat.int.test.ts` and `statementFloor.leanGenre.int.test.ts`, and find the Story reply floor test (pins "Story 680+307"; grep for it) and run it: expected unchanged Chat 462+309, Story 680+307); (b) state the extra statements per `sessions:view` for the owner in each of the four cases (plain, and the three reasons). Target 0 for the plain case: use what the view handler already resolved (read the handler first: which of the session row, the genre, the effective registrations, the resolved settings does it already have?). Pin the plain-case number in a test.
- Name any new exported function by NOMENCLATURE §24 (distinctive, qualified) and list it in your report.

### 5. Preset editor, server half (presetEditor.ts, sessionAdmin.ts one line)
- `presetEditorView` settings: each `Setting` carries `showIf` copied from the declaration when it has one (no new rule; the client evaluates it with the SDK's `isVisible`).
- Auto-advance through the same mapping as the session form: the genre layer's and the preset layer's `autoAdvance` (and `autoAdvanceRuns`) are presented in the new shape — boolean switch, extent — via `autoAdvanceInNewShape` / `autoAdvanceOf` from `turnControlsMapping.ts`, keeping `lock` / `askAtStart`; never an old string shown on the boolean control.
- **Saving** (correction, quoted): "The preset editor's save replaces the whole settings map. A preset tc-1c left in the old shape (`left.presets`) must not be rewritten because an administrator saved something else: the editor shows the mapped values, and a save writes the Auto-advance keys only when the administrator changed them." Implement in `normalizePresetSettings`, given the preset's stored settings as a new optional last parameter (the `sessionAdmin.ts` call passes `existing.settings`; check `existing` holds it): when the stored map's Auto-advance is in the old shape and the submitted `autoAdvance` / `autoAdvanceRuns` pair (values and lock / askAtStart) equals what `presetEditorView` presents for the stored map, the output keeps the stored `autoAdvance` / `autoAdvanceRuns` entries exactly as stored (including absence); otherwise it writes what was submitted.
- Test: open a left (old-shape) preset, change an unrelated setting, save through the same path the socket uses; its stored Auto-advance value is byte-identical (`JSON.stringify` equal). And: the view shows the mapped boolean and extent; `showIf` is carried on the extent.

## Tests that must pin (write or extend)
- The control is absent with one option and present with two (Story has five options; Chat has one).
- Member labels never contain `:`.
- Choosing the default stores null; choosing another stores its key; an unknown key is refused with the new sentence.
- A tc-1c leftover (column null, old rebind/`turnMode: model` mapping to a non-default option) gets no control; a plain Story session gets it.
- The extent is locked where the switch is locked at an old string; a locked `true` leaves the extent editable.
- Each of the three standstill values is stated on the owner's view frame in its case; a non-owner viewer's frame has no `standstill` property; the plain case states `null` and costs the measured number (pin it).
- The preset editor carries `showIf` on the extent; the byte-identical save above.

Run, under the lock: `src/lib/server/sessions`, `src/lib/server/sockets/sessionSettings*`, `src/lib/server/sockets/sessionAdmin*`, `src/lib/server/sockets/sessions.update*`, the statement floor tests, `src/lib/shared/conformance`; and `tsc` (0 errors expected once worker 2 is done; report any error in your files, and say which errors are in worker 2's files — client components, SDK components).

## Report (final message)
Changed files; per task what you built; every new name; the `changed` consumers check; the `changed` words in `sessions.update.ts` you send on; statement numbers (per reply Chat/Story, per view in 4 cases); test files, counts and log paths; assumptions; Noticed, not done; any rule you broke.
