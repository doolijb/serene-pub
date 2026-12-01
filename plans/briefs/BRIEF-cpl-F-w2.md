# BRIEF cpl-F-w2 — the fixed reference, part 2: the scene hook (record BEFORE any code change)

Supervisor: cpl-F. Repo: `/home/jody/github/serene-pub` (app). You write ONE new test file and its fixture. You change no other file.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Pin, byte for byte, what the **scene hook** does today at the end of every landed line — the hook is `watchSceneBoundaries` (`src/lib/server/scenes/boundaryWatcher.ts` ~743), called from `src/lib/server/pipelines/runtime/sessionEvents.ts` (b5) on `message-completed`: it binds a pending *End scene here* cue to the line and opens (Automatic) or offers (Suggested) the next scene; it binds a time action's pending marker to the line; and `followOpenSceneCast` refreshes the open scene's stored cast. The next step of the lane runs the hook only for sessions that have **Scene keeping** (the routine group of the scenes routine and the scene summaries routine); every shipped genre and preset must record the same thing before and after. You change no code under test.

## Files owned (the only files you may create or edit)
- `src/lib/server/pipelines/registrations/replyEndReference.scenes.int.test.ts` (new)
- `src/lib/server/pipelines/registrations/fixtures/replyEndReference.scenes.json` (new; written only by the test itself when `CPL_F_RECORD=1`)

## Files readable (read by line ranges)
- `src/lib/server/scenes/sceneLaneReference.int.test.ts` — THE harness to copy: db mock, recording socket server, `norm`, `settle`, `session(name, seedKey)`, `send`, `statementsOf`, `endSceneHere(sessionId)`, `setWorld`, `stateOf`, `exits`, record/compare (`CPL_D_RECORD` there; yours is `CPL_F_RECORD`), pinned date.
- `src/lib/server/scenes/boundaryWatcher.ts` 735–1105 (`watchSceneBoundaries`, `followOpenSceneCast`, `watch`, `bindTimeActionMarker`, `noteTimeAction`).
- `src/lib/server/sessions/sceneSettings.ts` (how a session's scene mode — `automatic` / `suggested` / `manual` — is stored and resolved; `sessionSceneContext`).
- `../serene-pub-sdk/core-catalog/src/seed/presets.ts` (preset seed keys: Story's default/Living and **Story · Minimal**, which drops both Scene keeping routines but keeps the group), `../serene-pub-sdk/core-catalog/src/genres/defaults.ts` 136–155 (Scene keeping).
- For Guide and Dungeon Crawler setup, grep an existing int test that sends a line in that genre and copy it; `boundaryWatcher.genre.int.test.ts` and `scenes/*.int.test.ts` show cast refresh and the time action.

## What to record (one fixture object; keep keys stable)
Run with the **registration cache ON** for the whole file (`setRegistrationCacheEnabled(true)` from `$lib/server/pipelines/registrations/resolve` in `beforeAll`, `false` in `afterAll`), the pub's production posture; say so in the header comment.

Per send, record: the cue rows of the session (trigger, state, `atMessageId` as "the sent line" / "the reply" / other relative label, channel), the scene rows (opened/closed at which relative line, channel, stored cast names), the socket frames members received (event names, recipients, order; ids and times normalised), the `pipeline_runs` rows the send created (spec slug, trigger family, outcome), and the statement total of the send.

Cases:
1. **Story (its default preset)** with scenes **Automatic**, then a second session with **Suggested**, then one with **Manual**. In each: play until a scene is open (or open one by hand as the scene reference does), send a line that brings a new character into the open scene (so the cast refresh has something to store), then *End scene here* at the newest line, then send one more line. Record each send.
2. **Story · Living, Automatic**: a *Time passes…* press (a time action), then a send — record the marker bound to the line and left pending.
3. **Story · Minimal** with an open scene (open it by hand if Minimal never opens one by itself): a send with a new character (cast refresh), then *End scene here* at the newest line, then a send.
4. **The Lair** and **Dungeon Crawler**, Automatic: an open scene, *End scene here* at the newest line, a send.
5. **Chat** and **Guide**: two sends each (their genres write no scenes: pin that the hook leaves no cue or scene row and pushes nothing for scenes).

Determinism: pin the date; normalise run ids, timestamps and absolute ids. The test must pass three times in a row without `CPL_F_RECORD`.

## Out of scope (written down, never built)
Any change to code under test. Any other test file. Re-recording any other fixture. Prettier writes.

## Rules you must follow (quoted from the lane's rules)
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no `sdk:build` at all.)
- Never `git checkout/restore/add/commit` in any repo; never `kill -9`; never start a dev server; no `npm install`; no `prettier --write`. Edit with the Edit/Write tools only.
- Never touch, stage or "fix" `src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts` or its fixture.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" in comments). No other product's name in any file. It is a session, never a chat (the genre is called Chat).
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Tests only in this form (one at a time, always with a path, never piped into `head`, never `-u`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && CPL_F_RECORD=1 npx vitest run src/lib/server/pipelines/registrations/replyEndReference.scenes.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-F-w2-<n>.log 2>&1"`
  (drop `CPL_F_RECORD=1` for the compare runs). An int test that opens a DB inside an `it` needs a 60 s timeout under load.

## Stop and ask (in your report, and stop that part) when
A case cannot be driven through real handlers without changing code under test; anything outside the two owned files would have to change.

## Done means
The file records (with `CPL_F_RECORD=1`) and then passes 3 times in a row without it. `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` shows no error in your file.

## Report (your final message)
Changed files; what each case records (one line each) and any case skipped and why; the per-send statement totals; the three pass logs' paths and counts; anything you noticed but did not do.
