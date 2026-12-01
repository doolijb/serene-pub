# BRIEF cpl-F-w1 — the fixed reference, part 1: read aloud and goals (record BEFORE any code change)

Supervisor: cpl-F. Repo: `/home/jody/github/serene-pub` (app). You write ONE new test file and its fixture. You change no other file.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Pin, byte for byte, what the end of a reply does today for automatic **read aloud** in all five core genres, and what a **goal tick** does today in Story, so the next steps of the lane (which move read aloud behind a registration, and later move goals) can prove they changed nothing a person sees. The code under test is NOT changed by you; the reference records today's behaviour.

## Files owned (the only files you may create or edit)
- `src/lib/server/pipelines/registrations/replyEndReference.int.test.ts` (new)
- `src/lib/server/pipelines/registrations/fixtures/replyEndReference.json` (new; written only by the test itself when `CPL_F_RECORD=1`)

## Files readable (models to copy from — read by line ranges)
- `src/lib/server/scenes/sceneLaneReference.int.test.ts` — THE harness model: db mock, recording socket server (`recordingIo`, `recorderOf`), `norm`, `settle`, `session(name, seedKey)` (creates a session from a preset seed key), `send`, `statementsOf` (counts SQL statements), `maxRunId`, record/compare pattern (`CPL_D_RECORD`), pinned date.
- `src/lib/server/speech/onMessageSettled.int.test.ts` — fake text adapter, the `dispatchSpeech` mock that stores a fake WAV (copy it), the `fireAction` wrapper pattern (`h.fire`), `settleSpeechRuns` from `$lib/server/speech/onMessageSettled`.
- `src/lib/server/speech/onMessageSettled.ts` (what is recorded: `worthSpeaking`, `markPending`, the `fireAction` of `READ_ALOUD_ACTION` with `kind: "maintenance"`, `automatic: true`).
- `src/lib/server/sessions/goalsReached.ts` and `src/lib/server/pipelines/runtime/host.ts` lines ~1140–1175 (the annex write: `annex-changed` emit, then `noteGoalsReached`, then `pushAnnexViews`).
- `src/lib/server/sockets/sessions.taskSweep.int.test.ts`, `src/lib/server/sessions/actionsPush.perPush.int.test.ts`, `src/lib/server/sessions/oneUndoRule.int.test.ts` — find how existing tests turn the sweep's *Mark goals reached* duty (`goal-reached` on `core:task/sweep-duties@1`, node `duties` of `core:spec/story-sweep`) on, and how they press an annex field (`core:annex#story-goals`, served by `core:spec/set-annex-field` through `fireAction`; see `src/lib/server/sessions/annexFields.ts`).
- Genre ids and preset seed keys: `../serene-pub-sdk/core-catalog/src/registry/genres.ts` (`STORY_GENRE_ID` …), `../serene-pub-sdk/core-catalog/src/seed/presets.ts`. For Guide and Dungeon Crawler, find an existing int test that sends a line in that genre (grep `guide` / `dungeon-crawler` under `src/lib/server/**/*.int.test.ts`) and copy its setup.

## What to record (one fixture object; keys below are suggestions, keep them stable)
Run with the **registration cache ON** for the whole file (`setRegistrationCacheEnabled(true)` from `$lib/server/pipelines/registrations/resolve` in `beforeAll`, `false` in `afterAll`): it is the pub's production posture. Say so in the file's header comment.

**A. Read aloud.** For each genre — Story, Guide, Chat, The Lair, Dungeon Crawler — and for each stored `speechReadAloud` value `off`, `make`, `play` (written on the session's `genreFields`; for a genre that does not declare the field, store it anyway: today it is ignored, and that is what is pinned), one session, one person line, one reply. Per reply record:
- the lines that landed (role, channel, whether narration; content only if deterministic),
- every `message-settled` payload's `kind` (wrap `emitSessionEvent` as the scene reference does),
- every automatic read-aloud fire (wrap `fireAction`; record `action`, `kind`, `automatic`, and whether `messageId` is the reply's) — let the REAL `fireAction` run,
- whether `dispatchSpeech` was called and the words it was asked to speak (mock it as the speech int test does; record a stable subset of its call, e.g. the text and the speaker kind),
- after `settleSpeechRuns(sessionId)`: whether the reply's `metadata.spoken` holds a spoken record, and that no `spoken.pending` is left,
- the socket frames the session's members received during the send and speech (event names and recipients in order; normalise ids and times),
- the `pipeline_runs` rows the send created (spec slug, trigger family, outcome), in id order,
- the statement count of the send (total), measured with `statementsOf` around the send AND the speech settle.

Also, in Story with `speechReadAloud` `off`: a person's manual **Read aloud** press on the reply (through the same door a person uses: `sessions:fireAction`, or `fireAction` with `fromPressDoor` as the existing tests do) — record that the speak run ran and its frames.

**B. Goals (Story).** One Story session with *Mark goals reached* on.
- **Hand tick:** the goals note set to `- [ ] Find the key` (by a press of the annex field), then pressed again to `- [x] Find the key`. Record for the second press: the line said (channel, role, isNarratorResponse, metadata, content), the notification rows raised (kind, recipient user ids as owner/guest labels, regarding, vars), the socket frames in order (so the order of the annex view push frame relative to the `sessionMessage` frame and any notification frame is pinned), the run rows, the statement count. Add one guest member to the session first so "every member" is visible.
- **Ticked again:** untick, then tick again — record that the line is said again.
- **Sweep tick:** if you can make the sweep routine (`core:spec/story-sweep`) run with the fake adapter answering its JSON request with a goals note that ticks a goal (the sweep's prompt asks for one JSON object; the fake adapter can answer by recognising the request), record the same as the hand tick. If that needs more than a small, deterministic fake, skip it and say why in your report.

**C. Determinism.** Pin the date as the scene reference does; replace run ids, timestamps and absolute ids with stable placeholders or relative numbers. The test must pass three times in a row without `CPL_F_RECORD`.

## Out of scope (written down, never built)
Any change to code under test. Any other test file. Re-recording any other fixture. Prettier writes.

## Rules you must follow (quoted from the lane's rules)
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no `sdk:build` at all.)
- Never `git checkout/restore/add/commit` in any repo; never `kill -9`; never start a dev server; no `npm install`; no `prettier --write`. Edit with the Edit/Write tools only.
- Never touch, stage or "fix" `src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts` or its fixture.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" in comments). No other product's name in any file. It is a session, never a chat (except chat-completions wire vocabulary; the genre is called Chat).
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Tests only in this form (one at a time, always with a path, never piped into `head`, never `-u`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && CPL_F_RECORD=1 npx vitest run src/lib/server/pipelines/registrations/replyEndReference.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-F-w1-<n>.log 2>&1"`
  (drop `CPL_F_RECORD=1` for the compare runs). An int test that opens a DB inside an `it` needs a 60 s timeout under load.

## Stop and ask (in your report, and stop that part) when
A case cannot be driven through real handlers without changing code under test; a genre cannot reply with the fake adapter; anything outside the two owned files would have to change.

## Done means
The file records (with `CPL_F_RECORD=1`) and then passes 3 times in a row without it. `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` shows no error in your file.

## Report (your final message)
Changed files; what each case records (one line each) and any case skipped and why; the per-reply statement totals you recorded; the three pass logs' paths and counts; anything you noticed but did not do.
