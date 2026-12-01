# BRIEF cpl-F-w5 — F1 in the host: automatic read aloud only where its registration is

Supervisor: cpl-F. Repo: `/home/jody/github/serene-pub` (app). The SDK dist is already rebuilt with the catalogue half (see below); you change nothing in `../serene-pub-sdk`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Owner rulings (quoted): CF1 "By being there: core calls its function only when the genre's registration is present"; CF4 "also give read aloud and goals a registration of their own, separate from the action and the sweep"; CF8 (lead's applied guess) "an action-kind registration that core finds by key, as the summarizer does. No new SDK mechanism, no run per reply." CF2 default (lead's guess): "the registration says the genre HAS the feature; the existing setting stays the person's on and off; no stored choice moves." Cold review: "check the new registration AND the *Read aloud* action registration BEFORE `markPending` (today a refused `fireAction` shows a 'Speaking…' flicker)".

Already built (catalogue, dist rebuilt): `core:spec/speak-message` contributes a third action, key `read-aloud-on-settle` (`SPEAK_MESSAGE_ACTION_KEYS.readAloudOnSettle`, exported by `@serene-pub/core-catalog`), venue `form`, audience nobody, label "Read replies aloud". Story, Guide and The Lair register it (`action` family, identity `core:spec/speak-message#read-aloud-on-settle`); Chat and Dungeon Crawler do not. All five still register `#read-aloud` and `#say-it-as`.

## Design (the supervisor's; follow it)
1. New `src/lib/server/pipelines/registrations/readAloudRegistration.ts`, modelled on `summaryRegistration.ts` (same folder; read it whole):
   - `readAloudOnSettleIn(effective)`: true when `effective` holds an `action` registration whose action key (`parseActionIdentity`) is `SPEAK_MESSAGE_ACTION_KEYS.readAloudOnSettle` (any spec) with mode not "off", AND a registration on `READ_ALOUD_ACTION` (`core:spec/speak-message#read-aloud`, import the constant from `$lib/server/speech/onMessageSettled` or move nothing: use `onAction` from `resolve.ts`) with mode not "off". Pure.
   - `readAloudRegistrationStateIn({ effective, offered, defaults })` → `{ state: "found" } | { state: "switchedOff", by: "mode" | "session" | "preset" } | { state: "none" }`, the exact rule of `summaryRegistrationStateIn` applied to the on-settle candidates. Pure.
   - `READ_ALOUD_ABSENT` sentences and `readAloudAbsentSentence(state, reader)` (★ the owner may reword; keep each in one place):
     - short (everyone): `"Replies are not read aloud by themselves in this session. Read aloud on a message still works."`
     - full (an administrator, when a preset left it out): `"Replies are not read aloud by themselves in this session. Switch \"Read replies aloud\" back on under Actions in the session preset (Admin, Session presets, \"What this preset runs\"). Read aloud on a message still works."`
     - for `state: "none"` (the genre never registers it) the short one.
   - Header docblock (🚧): which registration reads aloud automatically — found by what a genre registers, never by a spec id typed in core; the session's *Read aloud* setting stays the person's on and off.
2. `src/lib/server/speech/onMessageSettled.ts`, `worthSpeaking`: keep the kind check and the settings read first (a session whose Read aloud is Off — every genre without the field, every earlier reference — pays exactly today's reads); right after `if (settings.readAloud === "off") return false` add ONE `effectiveRegistrations(db, p.sessionId)` read and `if (!readAloudOnSettleIn(resolved?.effective ?? [])) return false`, BEFORE the row read and so before `markPending`. No warning log on that return (quiet: nothing was asked). Update the module docblock: the automatic run starts only for a session whose effective registrations hold `read-aloud-on-settle` and the Read aloud verb; a genre or preset that leaves either out reads nothing aloud by itself, and the message verbs still work. Do NOT move the call out of `sessionEvents.ts` (b6) and do not change `sessionEvents.ts`.
3. Settings card sentence: `src/lib/server/sessions/settingsForm.ts` (the form builder; `resolved` is already in hand there ~1780–1840): when the form draws the genre's *Read aloud* field (key `speechReadAloud`, `SPEECH_FIELD_KEYS.readAloud` in `$lib/shared/sessions/speechSettings`) and `readAloudRegistrationStateIn(resolved)` is not `found`, add `readAloudAbsent: readAloudAbsentSentence(state, { isAdmin: viewer.isAdmin })` to the form response. No extra statement (use `resolved`). `src/lib/shared/sockets/types.ts` (`Sessions.SettingsForm.Response`, ~6160–6176): add `readAloudAbsent?: string` with a docblock (🚧: the sentence the Read aloud card shows when replies are not read aloud by themselves in this session). `src/lib/client/components/sessionForms/SessionSettingsForm.svelte` (~321): pass `readAloudAbsent={form?.readAloudAbsent}` to `SpeechSettingsBlock`; `SpeechSettingsBlock.svelte`: a new optional prop `readAloudAbsent?: string`, drawn right under the Read replies aloud switch (inside its `data-setting` div, after the choices) as `<p id="{id}-absent" class="text-surface-600-400 text-xs">…</p>` and referenced from the switch group's `aria-describedby`. Absent when undefined (never a disabled look). No toast.
4. `src/lib/server/pipelines/boot/specHashes.test.ts` ~1959: the pin of `core:spec/speak-message@1.0.0` moves (the third action); update it with a one-line comment in the file's existing style naming why, and report old → new.

## Files owned (the only files you may edit)
- new `src/lib/server/pipelines/registrations/readAloudRegistration.ts`
- new `src/lib/server/pipelines/registrations/readAloudRegistration.test.ts` (pure)
- new `src/lib/server/speech/readAloudRegistration.int.test.ts`
- `src/lib/server/speech/onMessageSettled.ts`
- `src/lib/server/sessions/settingsForm.ts`
- `src/lib/shared/sockets/types.ts` (the one field)
- `src/lib/client/components/sessionForms/SessionSettingsForm.svelte`, `src/lib/client/components/sessionForms/SpeechSettingsBlock.svelte`
- `src/lib/server/pipelines/boot/specHashes.test.ts` (the one pin)
- existing tests that break ONLY because sessions in them have no projected registrations (e.g. `speech/onMessageSettled.int.test.ts`, `speech/manualSpeechMark.int.test.ts`, settings-form tests): fix the setup (project the genre's registrations as the app's boot does), never the assertions about behaviour; list each.

## Tests to write (60 s timeout per `it` that opens a DB)
- Pure: `readAloudOnSettleIn` true only with both; false with the on-settle one off/absent, false with the verb absent; `readAloudRegistrationStateIn` found / switchedOff by mode / session / preset / none; the sentence pick.
- `speech/readAloudRegistration.int.test.ts` (copy the setup of `speech/onMessageSettled.int.test.ts`, with registrations projected as at boot):
  1. Story, Guide, The Lair at `make` and at `play`: a settled reply starts the speak run (`fireAction` of `READ_ALOUD_ACTION`, `automatic: true`).
  2. Chat, Dungeon Crawler at `make` (stored raw): no run, no `spoken.pending` written, and no statement against `registrations` during the settle (wrap the client's `query` as `statementsOf` in `scenes/sceneLaneReference.int.test.ts` does).
  3. A made-up genre that declares the *Read aloud* field but registers no `read-aloud-on-settle` (declare it in-test with the SDK `genre(...)` and the catalogue's speech fields, or reuse a pattern from an existing test): at `make`, no run and no `spoken.pending` ever written (no flicker).
  4. Story at `play` in a session whose PRESET drops the on-settle registration (a preset row dropping its key, as `seed/presets.ts` `drop:` lists do; see `pipelines/registrations/presetRows.ts` and its tests): no run, no pending mark; the manual Read aloud press on the same line still speaks.
  5. Story at `play` in a session whose OWN rows drop it (`pipelines/registrations/sessionRows.ts`): same.
  6. The settings form for case 4 carries `readAloudAbsent` (short for the owner, full for an administrator); for a plain Story session it carries none.
  7. Boot twice (`projectRegistrations` as the boot runs it): the `registrations` rows are identical row for row after the second pass, and Story/Guide/Lair hold the on-settle row.

## Must stay green, unchanged (run them; never re-record: `CPL_F_RECORD` and `CPL_D_RECORD` stay unset)
`src/lib/server/pipelines/registrations/replyEndReference.int.test.ts`, `src/lib/server/pipelines/registrations/replyEndReference.scenes.int.test.ts`, `src/lib/server/scenes/sceneLaneReference.int.test.ts`, `src/lib/server/speech/onMessageSettled.int.test.ts`, `src/lib/server/speech/manualSpeechMark.int.test.ts`, `src/lib/server/pipelines/boot/specHashes.test.ts`, `src/lib/server/pipelines/registrations/summaryRegistration*.test.ts`, every `src/lib/server/sessions/settingsForm*` test, and your new files.

## Out of scope (written down, never built)
Moving the read-aloud call; any change to what speech says; any new setting; showing or hiding the card (the genre's fields decide, unchanged); the scene hook; goals; anything in the SDK; `storyLaneReplay` (never touch it or its fixture; its failure is standing); `src/lib/server/db/**`, `vitest.config.ts`, `src/routes/recovery/**` (another lane's).

## Rules you must follow (quoted from the lane's rules)
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no `sdk:build`.)
- Never `git checkout/restore/add/commit`; never `kill -9`; never start a dev server; no `npm install`; no `prettier --write`. Edit with the Edit tool only (Write only for new files).
- Views never toast. Absent, never disabled. Members never see model plumbing. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. Svelte 5 runes.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat (the genre is Chat).
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Tests only in this form (one command at a time; several paths per command are fine; never piped into `head`; never `-u`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-F-w5-<n>.log 2>&1"`
  Type check: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`; Svelte: `npx svelte-check --threshold error` only if quick, else report it not run (the lead runs `npm run check`).

## Stop and ask (in your report) when
A reference fixture moves; a name beyond `readAloudRegistration.ts`'s exports and `readAloudAbsent` is needed; a file outside Files owned must change.

## Done means
All "must stay green" files and your new files pass; tsc clean for your files.

## Report (your final message)
Changed files with line ranges; statement counts (a Story `make` reply before/after from the reference; Chat's settle path's registration reads: 0); the specHashes pin old → new; logs and counts; Noticed, not done.
