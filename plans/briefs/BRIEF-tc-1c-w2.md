# BRIEF tc-1c-w2 — the turn controls stored-data pass: its test — 2026-11-19

**Edit with the Edit / Write tools only.** No `sed -i`, no `cat >>`, no shell redirects into source files, no scripted rewrites, no `prettier --write`. The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`.)

Also: never `git checkout` / `restore` / `add`; never `kill -9`. Comments state the rule, never history (the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses "no longer", "used to", "previously", "now" in comments). It is a session, never a chat.

**Tests run only under the shared lock**, always with at least one path, never piped into `head`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/pipelines/boot/turnControlsPass.int.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1c-w2-<n>.log 2>&1"` then read the log.

## Goal

Write `src/lib/server/pipelines/boot/turnControlsPass.int.test.ts`: the acceptance test of a boot pass that rewrites stored turn-control values from old shapes into new ones. **The acceptance test is that no existing session behaves differently after the pass, and that a second run writes nothing.** Another worker is writing the module `src/lib/server/pipelines/boot/turnControlsPass.ts` at the same time; write against the API below. If the module is not there yet when you want to run, finish writing, then wait and re-check (`ls`) every few minutes; once it exists, run and report failures precisely (which fixture, expected vs got). **Do not edit the module**; a failure that looks like the module's bug goes in your report with the evidence.

## Files owned (edit only this)

- `src/lib/server/pipelines/boot/turnControlsPass.int.test.ts` (new)

## Files to read (do not edit)

- `src/lib/server/sessions/turnControlsOldShapes.int.test.ts` 1–140 and its helpers: copy its `beforeAll` / mocks / `afterAll` (test DB, `bootstrapPipelines`, users, the data dir `serene-pub-vitest-turn-controls-pass-` under `os.tmpdir()`, removed in `afterAll` by that exact path). You need no model connection or fire stubs unless you use them.
- `src/lib/server/pipelines/boot/seed.rebindMove.int.test.ts` 1–135: how it creates spec rows for the respond specs and the retired `core:spec/turn-order` / `core:spec/turn-order-narrator` (insert a bare `pipeline_specs` row when the slug is not published after boot), and how it inserts rebind rows.
- `src/lib/server/sessions/turnControlsMapping.ts` (the bridge: `turnOrderOfOldShape`, `autoAdvanceOf`, `oldManualOf`, `oldTurnOrderValues`, `OLD_STRATEGY_NODES`).
- `src/lib/server/pipelines/registrations/resolve.ts` 542–700 (`registrationsOn`, `storedChoiceOf`).
- `src/lib/server/sessions/autoAdvance.ts` 209–224, `src/lib/server/sessions/settings.ts` 101–250 (`resolveSessionSettings`).
- `src/lib/server/sessions/presetEditor.ts` 316–350 (`normalizePresetSettings`).
- `src/lib/server/attic/notes.ts` (the logbook rows a note writes: `admin_logbook`, `objectType: "data-upgrade"`).
- `plans/briefs/BRIEF-tc-1c-w1.md` — the module's design, so you know what it promises. Read it all.

## The API under test

```ts
import { turnControlsPass, SCRIPTED_SESSION_NOTE, TURN_CONTROLS_NOTE_EVENT, type TurnControlsPassReport } from "./turnControlsPass"
// TurnControlsPassReport: { sessions, presets, genres, rebindsDeleted, valueRowsDeleted, notes,
//   left: { sessions: number[]; presets: number[]; pluginRebinds: number; registeringRows: number }, oldDropped }
```

## How to read "behaves the same" (helpers)

Readings through the **real** readers, which stay in place after the pass:
- **Turn order option**: `registrationsOn(db, sessionId, ASK, { payload: { sessionId, at: Date.now(), asked: <a cause every Story option answers> } })` → the key of `run[0]` (pick the cause from the options' `when: { path: 'event.asked', in: [...] }`; read it from the effective registration or from core-catalog). Also take it once with no payload (`run[0]?.key`, the choice unjudged).
- **Auto-advance**: `const doc = await resolveSessionSettings(db, id); const manual = await oldManualOf(db, { sessionId: id, genreId: doc!.genreId, pipelines: doc!.pipelines }); autoAdvanceOf(doc!.fields.autoAdvance, doc!.fields.autoAdvanceRuns, { manual })` → `{ on, runs }`. Also once without `pipelines` (the settings form's path); both must agree.
- **Equal** = same option key, same `on`, and same `runs` when `on` is true.
- Take every fixture's reading **before** `turnControlsPass(db)` and **after** it; assert equal. **Exception** — Story speaker / retired-spec fixtures: the old boot moved such a row onto Story's turn-order spec before the reader saw it (`moveSpeakerRebinds`, which this pass replaces), so a reader run on the raw fixture does not see it; for those, assert the **explicit** expected after-reading (e.g. the By user option), not the raw before-reading.

Option keys: `registrationKeyOf({ family: "event", event: ASK }, o.spec)` over `TURN_ORDER_BY_GENRE.find(t => t.genre.id === storyGenre.id)!.options`. Old per-event keys: `registrationKeyOf({ family: "event", event: eventIdOf(<event>) }, "core:spec/story-turn-order")`. Story's old spec: `core:spec/story-turn-order`, nodes `decide.rules.strategy` and `strategy`.

## Fixtures (one `describe` per group; build them all in a `beforeAll` of the main describe, run the pass ONCE, then assert each in its own `it` — the pass reads everything before writing, so one run covers all)

Insert rows directly (sessions: `userId, isGroup: false, name, genreId, presetId?, genreFields?, turnOrderOption?`; presets: `session_presets` `name, genreId, settings, defaults, ownerPluginId?`; rebinds; registrations rows with `scopeKind/scopeRef/sessionId|presetId, key, values, dropped, origin`).

1. **Own old Auto-advance strings** (Story): `autoAdvance: 'off'` → `false`; `'next'` → `true` + `autoAdvanceRuns: 'next'`; `'round'` → `true` + `'round'`. Readings equal.
2. **Preset old strings** (an administrator's Story preset, `owner_plugin_id` null): plain `'next'`; locked `{ value: 'round', lock: true }` → `autoAdvance: { value: true, lock: true }` and `autoAdvanceRuns: { value: 'round', lock: true }`. A session under each (no own value): readings equal.
3. **turnMode** (Story): session own `turnMode: 'model'` → `turn_order_option` = the model option's key, `turnMode` gone from `genre_fields`. Preset `settings.turnMode: 'model'` → the preset has a registration row at the model option's key with `is_default = true`, `turnMode` gone from its settings; a session under it with a null column reads the model option before and after.
4. **Rebinds on `decide.rules.strategy`** (Story, one session each): `core:task/turn-user-split@1` → column = By user key; `turn-random@1` → Random; `turn-narrator@1` → Narrator; `turn-round-robin@1` → column null; `turn-scripted@1` (no script) → null; `turn-manual@1` → null and `genre_fields.autoAdvance === false`; `turn-none@1` → same as Manual. Each rebind row deleted.
5. **A rebind on the `strategy` node** (the other old node) → mapped the same way.
6. **Speaker / retired rows**: a Story session with a `speaker` row on `core:spec/story-respond` naming `turn-user-split@1` and nothing on Story's turn-order spec → reads By user after (explicit), row deleted; a Guide session (`core:genre/guide`) with a `speaker` row on `core:spec/guide-respond` → row deleted, nothing written to the session, readings equal; a Chat session with a `strategy` row on `core:spec/turn-order` → row deleted, nothing written.
7. **Manual + own boolean**: Story, own `autoAdvance: true` + a Manual rebind → stays `true`, rebind deleted, reads on (as before: an own boolean beats Manual).
8. **Manual + own old string**: own `'round'` + Manual → `autoAdvance: false`, readings equal (off).
9. **turnMode model + Manual rebind**: reads the model option and on, before and after; column = model key.
10. **Locked `true` above + Manual**: an administrator's Story preset with `autoAdvance: { value: true, lock: true }` and a session under it with a Manual rebind → the session is in `report.left.sessions`, its row and rebind untouched, readings equal (off). (The preset holds no old shape, so it is not rewritten.)
11. **Plugin rebind**: a Story session with `acme:task/turn-x@1` on `decide.rules.strategy` → row untouched, `report.left.pluginRebinds >= 1`, readings equal.
12. **Preset swaps**: an administrator's Story preset with `defaults.swaps: [{ spec: 'core:spec/story-turn-order', node: 'decide.rules.strategy', definition: 'core:task/turn-user-split@1' }]` and an existing session under it (null column, no rebind) → the preset has a default-marked row at the By user key, the swap entry is gone, and the session reads Round robin before and after (its column was written, or whatever the pass chose — assert the reading, then assert the stored column equals the round-robin key or null consistently with the reading). A second preset with a Manual swap → `settings.autoAdvance === false`, swap gone; a session under it reads as before.
13. **Values (part 6)**, Story: (a) session layer: a session on By user (rebind) with a change row at the old key for `core:event/message-completed@1` (pick any old event key) holding `values: { pool: {...}, mentioned: {...}, voices: {...}, unprompted: {...}, history: {...} }` → after, a session row at the By user option key holds those five nodes; the old row is gone. The values the runner reads for that option are equal before and after: `registrationValueLayers(db, { specSlug: <by-user option spec>, sessionId, registrationKey: <by-user key> })` (`registrations/values.ts`). (b) the model option: `decide.model.advise` at the old key → `advise` at the model option key. (c) preset layer: an administrator's preset with an old-key change row holding `pool` → each Story option key gets a preset change row with it; `registrationValueLayers` for a session under it equal before/after for the round-robin option. (d) genre layer: a genre-scope row `scopeKind: 'genre', scopeRef: storyGenre.id, key: 'admin:' + <old key>, origin: 'admin', values: { mentioned: {...} }` → `admin:<option key>` rows exist; values equal before/after for a Story session with no preset.
14. **Dropped old rows** stay: a session-scope `dropped: true` row at an old key → still there after; counted in `report.oldDropped`. Report in your final message how many dropped old-key rows a fresh install holds (count them right after `bootstrapPipelines`, before your fixtures).
15. **Plugin-owned preset**: a Story preset with `ownerPluginId` set (any integer) and `settings.autoAdvance: 'round'` → untouched.
16. **TN3**: a Story session with `turn-scripted@1` on `decide.rules.strategy` and a session-scope change row at an old key with `values: { "decide.rules.strategy": { scripts: { select: [<a script id>] } } }` (insert a `pipeline_scripts` row for the id if one is needed, or use any integer: the pass reads only the array) → exactly one `admin_logbook` row with `objectType: 'data-upgrade'`, `objectId: 'wiring'`, `event: TURN_CONTROLS_NOTE_EVENT`, `objectLabel` the session's name, `summary === SCRIPTED_SESSION_NOTE(name)`; the scripted session with no script → no note; a Guide session with the same script and rebind → no note.
17. **A stored column wins**: a Story session with `turn_order_option` = Random's key and a By user rebind → rebind deleted, column unchanged, readings equal.
18. **Second run writes nothing**: run `turnControlsPass` again on a drizzle handle with a logger over the same client (see `bootstrap.queries.int.test.ts` 33–46: `drizzle((db as any).$client, { schema, logger: { logQuery } })`); assert no statement starting with `insert`, `update` or `delete` (case-insensitive), the report all zero except `left` (same left ids as the first run) and `oldDropped`, and no new `admin_logbook` row.
19. **Nothing old costs four reads**: in a separate `describe` with its **own fresh** test DB (`createTestDb` + `bootstrapPipelines`, no fixtures), run the pass on the logging handle: exactly 4 statements, all `select`, and the zero report.
20. **Preset round trip** (correction 5): the converted preset of fixture 2 (locked) passes `normalizePresetSettings(db, storyGenre.id, settings)` with `ok: true` and `settings` deep-equal to what is stored.

## Out of scope

Editing any other file; the attic test; wiring into boot.

## Done means

The file is written, `npx prettier --check` passes on it, and it has been run under the lock once the module exists: report the pass/fail per `it`, with the evidence for each failure.

## Report

Final message: the file, the cause chosen for the option reading, the count of dropped old-key rows on a fresh install, test results per `it`, any failure you believe is the module's (with expected vs got), and any fixture you could not build as written and why.
