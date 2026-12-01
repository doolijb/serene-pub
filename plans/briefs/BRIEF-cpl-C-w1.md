# BRIEF cpl-C-w1 — the replay fixture (record today's behaviour before any code moves) — 2026-11-20

Supervisor: cpl-C. You write ONE new test file and ONE new fixture file. You change no other file.

## Goal
A checked-in fixture recorded from the code AS IT STANDS NOW, and the test that compares a fresh run against it. Later work in this lane (story channels as a list, Back per channel) must leave every shipped genre byte-for-byte as today; this test is the proof.

## Files owned (new; Write tool)
- `src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts`
- `src/lib/server/pipelines/routines/fixtures/storyLaneReplay.json` (produced by the test in record mode; never typed by hand)

## Files readable (patterns to copy)
- `src/lib/server/pipelines/routines/routineGroups.int.test.ts` lines 1–195: mocks, the scripted `FakeAdapter` with `asked`, `living(name, seedKey)` (session from a preset seed key through `sessionsCreateHandler`), `send()`, `settle()`, `statementsOf()`.
- `src/lib/server/sessions/rewind.int.test.ts` header and mocks (Back/Forward through `rewindTurn` / `forwardTurn`).
- `src/lib/server/pipelines/routines/moments.ts` (`noteLineLanded`, `replayStoryLane`), `turnTally.ts`, `src/lib/server/sessions/rewind.ts` (`rewindStateOf`, `rewindUnitIds`, `rewindTurn`, `forwardTurn`, `retallyStoryLane`).

## What the test does
Mode: when `process.env.CPL_C_RECORD === "1"` it writes the recorded object to the fixture file (pretty JSON, 2-space indent, trailing newline) and passes; otherwise it reads the fixture and `expect(recorded).toEqual(fixture)` per section (one `it` per section is fine, or one `it` with labelled expects).

Fresh test DB per file (as routineGroups), `bootstrapPipelines(db)`, routines enabled (`setRoutinesEnabled(true)`; off in afterAll; `stopSystemTick()`), registrations cache off (default under Vitest).

1. **Story · Living** (`core-story-living`), one character, owner only. Send 4 lines on `main` (`send()`), `settle()` after each. Per turn record:
   - `asked` (the fake adapter's kinds, in order) — the cadence firings;
   - the session moments emitted: wrap `emitSessionEvent` with `vi.mock("$lib/server/pipelines/runtime/sessionEvents", async (orig) => ({ ...real, emitSessionEvent: async (db, opts) => { record(opts); return real.emitSessionEvent(db, opts) } }))` and keep only `turn-ended` / `round-ended` (`sessionEvents.turnEnded` / `roundEnded` from `@serene-pub/sdk`): `{ event, messageId, lane, turn, round, speaker, speakers, turnsBy }` — never `cause` / `lineage` (run uuids are random);
   - the routine runs created during the turn: `pipeline_runs` rows with `trigger_family = 'routine'`, their `spec_slug` (sorted) — never ids or uuids;
   - `sessions.turn_tally` after the turn (the stored JSON);
   - statements: `statementsOf(() => send(...))` → `{ total, sessionsSelects }` where `sessionsSelects` counts statements matching `/from "sessions"/i`.
2. After the 4 turns: `rewindStateOf(db, sessionId)` (server, `sessions/rewind.ts`) as returned; `rewindUnitIds(db, sessionId)`; then `rewindTurn(db, { sessionId, userId: ownerId })` → its `messageIds` and `ahead`; `turn_tally` after Back; `rewindStateOf` after Back; `forwardTurn(...)` → `messageIds`, `ahead`; `turn_tally` after Forward (record it; also assert it equals the tally before Back).
3. A line on a lane that is not a story lane: insert one `session_messages` row straight into the Story session on channel `aside` (role `user`, `userId: ownerId`, content "Aside.", plain metadata `{}`), then call `noteLineLanded(db, { sessionId, userId: ownerId, messageId })` from `moments.ts` directly (statementsOf around that call). Record the moments it emits (as above), `turn_tally` after, and `{ total, sessionsSelects }`.
4. **Chat** (`core-chat-basic`), one character: 3 lines on `main`; per turn `asked`, moments, tally, statements as in 1; then `rewindStateOf`, `rewindUnitIds`, Back (`messageIds`, `ahead`), tally after, Forward, tally after.
5. **Second boot**: read every session's `turn_tally` (`select id, turn_tally from sessions order by id`, JSON-stringified), run `bootstrapPipelines(db)` twice, read again: assert byte-equal (this one is a plain assertion, not part of the fixture).

Strip anything non-deterministic you find (timestamps, uuids). Ids (message ids, session ids) stay: they are deterministic in a fresh DB when the file runs alone. If a value proves non-deterministic between two compare runs, drop it from the fixture and say which in your report (for `total` statements: keep it only if two runs agree exactly).

## Procedure
1. Write the test. 2. Record once: `CPL_C_RECORD=1` in front of the vitest command (inside the `bash -c`). 3. Run the compare twice (no env var); both must pass. 4. Report.

Test command (the ONLY way you run tests; one at a time; never `-u`; never pipe into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-C-w1-<n>.log 2>&1"`
Timeouts: `vi.setConfig({ testTimeout: 240_000, hookTimeout: 180_000 })`; an `it` that opens or drives a DB needs at least 60 s.

## Rules (quoted from the lane's rules)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no `sdk:build`.)
- Write tool only for your two new files; no other file is edited. No `git checkout/restore/stash/add`. Never `kill -9`. No `prettier --write`.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" in comments). It is a session, never a chat (the genre id `core:genre/chat` and seed key `core-chat-basic` are names, fine). No other product's name.
- Your data dir: `fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-c-replay-"))`, removed in afterAll.

## Stop and ask when
Something in this brief cannot be recorded without changing a non-test file; a preset seed key does not exist; a value is non-deterministic and central (tally, unit ids). Stop that part and say so.

## Done means
The fixture file exists, produced by record mode; two compare runs pass; the second-boot assertion passes.

## Report (your final message)
Files written; the fixture's sections with one line each on what it holds (the per-turn `asked`, moments, tally, statement counts as numbers); what you stripped as non-deterministic; log paths with pass counts.
