# BRIEF tc-1i-w1 — TCP1: the stored-data pass converts a Manual session under a locked Auto-advance `true` — 2026-11-19

Worker of lane tc-1i (supervisor writes the report). App repo `/home/jody/github/serene-pub`. Return your report as your final message (you cannot save files in `plans/`).

## Goal

Owner ruling **TCP1** (2026-11-19, quote, do not reinterpret): *"The lock wins: such a session auto-advances from now on, and the upgrade note names it".*

Today `src/lib/server/pipelines/boot/turnControlsPass.ts` leaves a session exactly as it was (`left.sessions`) when it is on the old **Manual** turn order (a known-task Manual / `turn-none` rebind, no column, no boolean own `autoAdvance`) below an Auto-advance `true` that a preset or the genre **locks** (fixture `f10` / test 10 in `turnControlsPass.int.test.ts`). Its reading is off (Manual) and no stored value can say "off" under the lock, so `planSession` returns null (lines ~729–737) and the fallback loop (~756–760) lists it.

**Only this case (call it S1) is converted.** Every other reason the pass leaves something stays exactly as today and listed: S2 a column write that would bypass `dropped` old rows; S3 a session's own Auto-advance string that cannot be converted; S4 sessions under a preset whose proposal fails (except an S1 session inside it, which converts in the fallback loop); P1 a preset's own unconvertible string; P2 fold conflicts; P3 a preset whose sessions cannot all be planned. **An S1 session that is also S2 or S3 stays left, exactly as today (nothing written for it).**

## What to build (in `turnControlsPass.ts`)

1. `Reading` gains `manual: boolean` (what `readState` already computes as `manual`); `sameReading` does not compare it.
2. `planSession(i, presetSettings, defaultKey, opts: { target?: Reading; column?: string } = {})`: `opts.target` replaces `i.target` as the reading to reproduce; `opts.column` is the column written from the start (`let column = opts.column ?? i.before.column`). Existing calls unchanged.
3. A function (internal, not exported; name it plainly, e.g. `lockWinsPlanOf`) for S1, called **only in the fallback loop** (`for (const i of group)`, ~756) when `planSession` returned null. It returns `{ plan, lockedBy: "preset" | "genre" }` or null:
   - null unless `i.target.manual`, `!i.target.on`, and `i.target.option !== null`;
   - `c = cascadeFields({ declared: ctx.declared, pinned: ctx.pins, preset: presetSettings, stored: i.before.fields })`; null unless `c.autoAdvance === true` (strictly `true`; a locked old string is not S1);
   - the lock: null unless the same cascade with `stored: { ...i.before.fields, autoAdvance: false }` still gives `autoAdvance === true` (the session cannot turn it off);
   - `lockedBy`: `"genre"` if that cascade with `preset: null` still gives `true`, else `"preset"`;
   - target = `{ ...i.target, on: true, runs: autoAdvanceOf(c.autoAdvance, c.autoAdvanceRuns).runs }`;
   - `plan = planSession(i, presetSettings, defaultKey, { target, column: i.target.option })` — the session's turn order goes to the column; null if `plan` is null (this is where S1+S2 stays left: the written column drops the `dropped` signature) or if `typeof plan.fields.autoAdvance === "string"` (S1+S3 stays left).
   - On success the fallback loop stores the plan in `plans` (so `sessionWriteOf` writes it: fields, column, value-row move, old value rows deleted, known-task rebinds deleted) and records the session in a map of lock-won sessions (with `lockedBy`); it is **not** added to `leftSessions`.
4. **The note.** A new exported constant beside `SCRIPTED_SESSION_NOTE`, ★ provisional copy, one line to change:
   `export const MANUAL_UNDER_LOCK_NOTE: (sessionName: string, lockedBy: "preset" | "genre") => string`
   giving exactly: `The session "‹name›" was on Manual turns under a preset that locks Auto-advance on; the lock applies, so the session auto-advances.` — with `a genre` in place of `a preset` when `lockedBy` is `"genre"`. Doc comment: one line, like `SCRIPTED_SESSION_NOTE`'s, citing TCP1.
   In `sessionWriteOf`: `note = scriptedNoteFor(i) ?? <the lock-won note for i>`, topic `"wiring"`, `objectLabel` = the session name. A session with no name (null or empty) is named **`Untitled session`** (the app's label for an unnamed session) in both `objectLabel` and the sentence — never an id. (Leave `scriptedNoteFor`'s own fallback as it is.) The note is written by `runSessionWrite` through `writeUpgradeNotes(t, [note], TURN_CONTROLS_NOTE_EVENT)` inside the session's own transaction (only `tx` / `t`, never `db`), so a second boot has nothing to note. `report.notes` counts it.
5. Words: the module header's **Why it exists** gains one present-tense rule sentence: the one exception is TCP1 — a session on Manual below an Auto-advance `true` that its preset or genre locks takes the lock (auto-advances), its turn order goes to the column, and one upgrade note names it, in the same transaction. Update `TurnControlsPassReport.notes`' doc (upgrade notes: TN3's and TCP1's) and `left.sessions`' doc if it claims every lock case is left. Comments state the rule, never history.

Nothing else in the pass changes. Plugin-owned rows (`owner_plugin_id` presets, their registration rows, a plugin's rebind) stay untouched. `dropped` old-key rows are never deleted.

## Tests (in `turnControlsPass.int.test.ts`)

- **(a) Test 10** becomes the TCP1 case (keep fixture `f10` / `f10-s`): `f10-s` is not in `first.left.sessions`; its Manual rebind is gone (`rebindCount` 0); its column is the default option's key (the key `before["f10-s"]` read as its option); its reading after is `{ on: true }` with the option unchanged; the preset's settings are unchanged; exactly one logbook row (object type `data-upgrade`) has `objectId` `wiring`, `event` `TURN_CONTROLS_NOTE_EVENT`, `objectLabel` the session's name and `summary` `MANUAL_UNDER_LOCK_NOTE(name, "preset")`. The `same(...)` helper does not apply to `f10-s` (its reading changes by ruling); every other fixture's assertions stay as they are.
- **(b)** Test 18 (second run writes and notes nothing) must still pass unchanged; it already checks `logbookAfterFirst === logbookBefore + first.notes`.
- **New describe on its own fresh database** (`createTestDb()` + `bootstrapPipelines`, as tests 27–29 do): a Story session on Manual (known-task `core:task/turn-manual@1` rebind on the Story spec's `decide.rules.strategy`) under a **genre** lock of Auto-advance `true` (find how the Story genre's own settings/pins are stored — `getSessionGenre(db, id).settings` feeds `genreLayerValues` — and set `autoAdvance: { value: true, lock: true }` there on the fresh DB only):
  - the note's summary says `a genre` (`MANUAL_UNDER_LOCK_NOTE(name, "genre")`), and the session reads on after the pass;
  - **(c)** a second pass on that database costs exactly what test 19 pins (4 statements, all selects; use the `logging` helper) and writes no note;
  - **(e)** crash test with test 28's technique (a plpgsql trigger that raises): on another fresh S1 session, a trigger on `admin_logbook` inserts that raises makes the pass reject, and afterwards the session is unchanged (rebind still there, column null, fields unchanged) and no note exists; drop the trigger, rerun: converted with exactly one note. Use distinct function/trigger names (e.g. `tc_1i_fail`).
- **(d)** In the main fixture database after the first pass: no S1 session remains (assert `f10-s` absent from `left.sessions`); the count of `dropped` old-key rows is unchanged (use `oldDroppedCount(db)` before and after, or `freshDropped` + the fixtures' own dropped rows as test 14 does); test 27 (plugin preset rows) passes **unchanged**.
- No "no old string anywhere" scan and no source-scan guard.
- In your report, list what `first.left.sessions` and `first.left.presets` hold in the main fixture database after your change, by fixture key (map ids back through `S` / `P`), and say for each which reason (S2, S3, S4, P1, P2, P3) leaves it.

Run (under the shared lock, paths first, never `-u`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/pipelines/boot/turnControlsPass.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1i-w1-<n>.log 2>&1"`
Then typecheck once: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (under the same lock and scope; log to the scratchpad). If a test fails on a missing module right after another lane's `npm install`, wait a few minutes and rerun once before diagnosing.

## Files owned
- `src/lib/server/pipelines/boot/turnControlsPass.ts`
- `src/lib/server/pipelines/boot/turnControlsPass.int.test.ts`

## Files readable
`src/lib/server/sessions/turnControlsMapping.ts`, `src/lib/server/attic/notes.ts`, `src/lib/server/pipelines/entities/sessionGenres.ts` (`cascadeFields`, `getSessionGenre`), `src/lib/server/sessions/exposure.ts` (`genreLayerValues`), `src/lib/server/pipelines/registrations/*`, schema.

## Out of scope (never build)
Converting S2, S3, S4 (other than S1 inside it), P1, P2, P3. Removing or changing any old-shape reader (`oldManualOf`, `autoAdvanceOf`'s string branch, `storedChoiceOf`, `droppedOldTurnOrder`, the settings form's bridges). NOMENCLATURE, docs, any other file (the supervisor does those). A new report field. A migration, setting, event or socket event.

## Stop and ask (stop that part, say why in your report) when
A file outside **Files owned** must change; a name other than the one given here is needed; the S1 definition above does not match what the code does (e.g. `f10-s` fails planning for another reason); a migration seems needed.

## Rules (quoted from CLAUDE.md, the lane's common rules and the guide)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore` in either repo. No git command that changes the index or working tree (no add, checkout, restore, stash, commit).
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (No `sdk:build` is needed in this task: do not run one. No npm, no app build.)
- **The Edit tool only** for changes to existing files: no `sed -i`, no `cat >>`, no python/node replace scripts, no whole-file rewrites of an existing file with Write. Each change is an Edit you can show.
- Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently.
- Never `kill -9` anything. Never pipe vitest into `head`.
- Comments state the rule, never the history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" in the narrative sense).
- No raw id in any sentence a person reads. It is a session, never a chat.
- Report: changed files, tests run with counts and log paths, the left-list breakdown asked above, any assumption, Noticed-not-done, any rule you broke.
