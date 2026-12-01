# BRIEF tq-4-w3 — follow-ups across the three genre plugins — 2026-11-19

Worker of lane tq-4 (supervisor's brief `plans/briefs/BRIEF-tq-4.md`). Workers w1 and w2 moved each plugin's turn order into its genre's defaults. This brief finishes what that move implies. Return your report as your final message (you cannot save files in `plans/`).

## The rule that drives this (SDK, read-only: `/home/jody/github/serene-pub-sdk/sdk/src/declarations.ts` 505–545, `sdk/src/registrations.ts` 1207–1260)
- `createPipelineFindings`: "Exactly one create pipeline per declared genre — registered on `session-created` in the genre's defaults, or ⏳ locked to it." Once a genre states defaults (`withGenreDefaults`), its create pipeline is found **only** by registration: a genre with defaults that do not register `coreEvents.sessionCreated` fails with "has no create pipeline".
- `presetChangesOf` (a preset's `bindings`): "a binding the defaults already hold changes nothing", and a binding's `config` is still recorded as that registration's alias config (`aliasConfigs[key] = binding.config` happens before the skip). So a preset may keep `{ spec: respond, config: respondDefault }` while the defaults register `respond`.
- INTEGRATING §1f: "Every core genre's defaults hold `register(coreEvents.messageOffered, saveMessageSpec())` … ⏳ A preset still declared with `bindings` gets `{ spec: 'core:spec/save-message' }` on `message-offered` written in when it binds nothing there." The starter template registers it as `register(coreEvents.messageOffered, use('core:spec/save-message'))`.
- Writing Room (finished by w1) is the model: `/home/jody/github/serene-pub-plugin-writing-room/src/index.ts` lines 49–66 and 111–116.

## Files owned (the only files you may edit)
- `/home/jody/github/serene-pub-plugin-twenty-questions/`: `src/index.ts`, `test/turnNatural.test.ts`, `test/announcement.test.ts`.
- `/home/jody/github/serene-pub-plugin-writing-room/`: `src/genre.ts`, `test/writingRoom.test.ts`, `test/announcement.test.ts`.
- `/home/jody/github/serene-pub-plugin-whodunit/`: `src/genre.ts`, `test/whodunit.test.ts`.
Build outputs the plugins' own scripts write under each repo's `dist/` are allowed.

## Build
1. **Twenty Questions `src/index.ts`**: the `twentyQuestionsShipped` defaults register, in this order, `register(coreEvents.sessionCreated, createSession)`, `register(coreEvents.messageOffered, use('core:spec/save-message'))` (import `use` from `@serene-pub/sdk`), `register(coreEvents.messageRespond, respond)`, then the existing turn order registration (unchanged). Update the comment above it to say what the defaults hold (the create pipeline, the saved message, the reply, and the genre's one turn order option, its default). The preset keeps `bindings: [createSession, { spec: respond, config: respondDefault }]` (the respond binding carries the shipped config); reword its line comment so it stays true (e.g. "The reply is bound with the shipped configuration; the rest is the genre's defaults."). Twenty Questions has no answer form: register none.
2. **Twenty Questions tests**: `test/turnNatural.test.ts` "is the genre's default option" asserts `toHaveLength(1)` and reads `registrations[0]`: make it find the registration on `core:event/turn-order-asked@1` among the defaults and assert there is exactly one such, with the same expectations. `test/announcement.test.ts` ~166 "registers the genre's turn order as its default option": same fix (do not take the first registration). Both files must typecheck; they cannot run today (the genre's `slots` throw).
3. **Writing Room `src/genre.ts`**: the comment `// Auto-advance: after the author sends, …` sits above `channels:`; move it so it is directly above `autoAdvance: AUTO_ADVANCE_FIELD,` inside `fields` (Edit: remove it at the first place, add it at the second). The `formAddressed` comment (~236) says "**bound by the shipped preset**": change those words to "**registered in the genre's defaults**" and keep the rest of the reasoning.
4. **Writing Room tests**: `test/writingRoom.test.ts` ~122 title "the four fields are the ones a shipped prompt interpolates" — retitle to say Auto-advance plus the four fields a shipped prompt interpolates; assertions unchanged. `test/announcement.test.ts`: (a) line ~42 `expect(requires).toEqual([])` — a genre that registers its spine requires core's own events and core's default save; restate as "requires nothing outside core": `expect(requires.filter((r) => !r.startsWith('core:'))).toEqual([])`, with a one-line comment stating that rule; (b) "sit under this package's namespace and answer this genre alone" (~54): the turn order spec carries no genre lock (it suits Turn order asked and is registered by the genre's defaults). Keep the namespace check for every pipeline; keep the `input.genre` check for every pipeline except `WRITING_ROOM_TURN_ORDER_SPEC_ID` (import it from `../src/specs/turnOrder.js`); for that one assert instead that `genreDefaultsOf(extension.genres![0]!)?.registrations` holds a registration whose `pipeline` is it on `core:event/turn-order-asked@1`. Retitle if the title stops being true. Change nothing else.
5. **Whodunit `src/genre.ts`**: the `formAddressed` comment (~200) "**bound by the shipped preset**" → "**registered in the genre's defaults**", rest kept. **Whodunit `test/whodunit.test.ts`** ~319: `assert.equal(preset.bindings[sessionEvents.formAddressed]?.spec, WHODUNIT_ANSWER_FORM_SPEC_ID)` — the answer form is registered by the genre's defaults, not the preset: assert it there instead (`genreDefaultsOf(extension.genres![0]!)?.registrations` has a registration on `sessionEvents.formAddressed` with `pipeline === WHODUNIT_ANSWER_FORM_SPEC_ID`); rephrase the comment above it to match ("Declared AND answered … the genre's defaults register an answer pipeline anyway …"), rule-only, no new dates; retitle "the preset binds every required event…" only if it stops being true. Leave the pinned `showcase.whodunit:spec/turn-order` hash alone (it cannot be recomputed while the genre throws).

## Verify
- Writing Room: `npm run typecheck` (0); `npm test` under the lock (all green, report counts); `npm run check:all` (exit 0, quote warnings); `npm run package` (exit 0, the zip path).
- Twenty Questions: `npm run typecheck` (the only errors left are the baseline ones in `test/announcement.test.ts` `slots`/`surface`, `test/components.test.ts`, `test/questionLog.test.ts` — list them); `npx vitest run test/storyTurnOrder.test.ts` under the lock (green); then `npm run build` (the plugin's own `tsc` step, refreshing `dist/*.js`) and `npm run check:all`, and quote what it prints — the expected stop is the genre's `slots` refusal; if it is anything else, quote it exactly.
- Whodunit: `npm run typecheck` (only the four known `test/whodunit.test.ts` `slots`/`sheets` errors); `npm run build`; `npm run check:all`, quoted (expected: the `slots` refusal).

## Out of scope
Slots/attributes; any file not listed; the SDK; the app; READMEs.

## Stop and ask when
a name not given here is needed; a check prints a finding you cannot clear within these files; a script fails for a missing dependency or stale SDK build (never install, never rebuild the SDK); a file outside **Files owned** would have to change.

## Rules (verbatim; all apply)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs **no** `sdk:build` at all.)
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i` (not even a no-op), no `cat >>`, no python or scripted rewrites, no `prettier --write`. No temporary debugging lines left in any file.
- **No git command that changes the index or working tree in any repo.** Read-only `git diff` / `git status` are fine.
- **No `npm install` / `npm ci` / `npm update` anywhere.** Only the plugins' own scripts and `npx vitest run <path>`.
- Tests start engines: run under the shared lock, logs in the scratchpad, never in a repo:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd <repo> && <command> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-4-w3-<n>.log 2>&1"`
  Another lane may hold the lock for a long time: wait, never bypass. Never pipe a test run into `head`.
- Comments state the rule, never the history (no "no longer", "used to", "previously", "now", dates, "was …"). No other product's name in any file. It is a session, never a chat.
- Never start, stop or signal anything under `/home/jody/Serene Pub/`. Nothing is published or pushed.

## Report (final message, under 400 words)
Changed files; per item what changed; commands with exit codes and counts; warnings quoted; the remaining typecheck errors listed; the zip path; what `check:all` printed for Twenty Questions and Whodunit; anything not done and why; any rule broken.
