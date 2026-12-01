# BRIEF rg-1h-w1 — server: "held open" becomes "someone is playing" (RGN10, RGN11) — 2026-11-20

Worker of lane rg-1h (supervisor wrote this). App repo `/home/jody/github/serene-pub` only. Find symbols by name (line numbers drift: the tree holds other lanes' unstaged work — keep all of it).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no sdk:build; never run one, never run `npm run build`.)

## Goal

Owner rulings (quoted): RGN7 "Off means: runs only while someone has the session open". RGN10 "Add an activity signal: the tab is visible, or the person did something recently". RGN11 "Active means visible and the person did something in the last 10 minutes".

So, with **Keep running while nobody is playing** OFF, a tick-started firing of a real-time (system-clock) routine runs only while at least one socket holding the session's attendance key, whose user may open the session (owner or guest, as built), last reported **visible** AND **acted within `PLAYING_WINDOW_MS`** (10 min). Otherwise the group pauses with ONE routine-log note. Keep running ON: unchanged. A holder that never reported counts as NOT playing.

## Already done by the supervisor (read, do not rewrite)
- `src/lib/shared/sessions/playing.ts`: `PLAYING_WINDOW_MS`, `PLAYING_EVENT = "sessions:playing"`, `PLAYING_REPORT_GAP_MS = 10_000`, `PlayingReport { sessionId, visible, acted }`.
- `src/lib/shared/sockets/types.ts`: `Sockets.Sessions.Attendance.Response.realTimeRoutines?: true`; `Sockets.Sessions.Playing.Params`.
- `src/lib/client/sockets/typedSocket.ts`: the `"sessions:playing"` entry. `src/lib/shared/sockets/interest.ts`: `SCOPED_EVENTS` entry `["sessions:playing", (p) => p?.sessionId]` (use `scopeOfPayload(PLAYING_EVENT, payload)` to read the session id).

## Build

1. **`src/lib/server/sessions/heldOpen.ts`** (leaf: it must not import `db`, `attendance.ts` or anything heavy).
   - Re-export `PLAYING_WINDOW_MS` from the shared file.
   - Reports live **on the socket** (like `server/notifications/viewing.ts`'s `VIEWING_PROP`, so a disconnect forgets them with nothing to clean): a property (name it `PLAYING_PROP = "sessionPlaying"`) holding `Map<sessionId, { visible: boolean; actedAt: number | null; asked?: true }>` plus the socket's last accepted report time (for the gap). Memory only: no table, no statement.
   - `sessionHeldOpen(sessionId)`: true when some socket in `io.sockets.sockets` holds `sessions:attendance#<id>` in `socket.interest`, has a report for the session with `visible === true` and `actedAt != null && Date.now() - actedAt <= PLAYING_WINDOW_MS`, and its user's access verdict is "may" (the existing 60 s verdict cache and `mayOpen` read). Ask for verdicts only for users who have such a playing socket (no access read for anyone not playing). Keep its name and signature (callers: `routines/interaction.ts` `pauseOf`, `routines/run.ts`, `routines/log.ts`).
   - `settleHeldOpen(sessionId)`: as now (await the reads it started), and then, when the session is still not held open: for each holder socket whose user may open the session and that has **no report** for this session and was not asked yet, mark it asked and call the binding's optional `ask(sessionId)` **once per session per call** (at most one ask call per settle, however many sockets). This heals a page that opened before the session gained a real-time routine (its attendance push said nothing); it runs only on the Keep-running-off path of a tick-started system-clock firing, so a session without real-time routines never reaches it.
   - `installHeldOpen(binding)`: binding gains optional `ask?: (sessionId: number) => void`.
   - `acceptPlayingReport(socket, raw, may: (sessionId, userId) => Promise<boolean>)` or equivalent exported function the handler uses: parse strictly — `raw` an object, `sessionId` a positive integer (via `scopeOfPayload`), `visible` and `acted` booleans; anything else → ignore. Ignore unless `socket.interest` holds `sessions:attendance#<sessionId>`. Ignore when the last accepted report of this socket was less than `PLAYING_REPORT_GAP_MS` ago. Then the access verdict (cached; await a read when missing); not "may" → ignore. Store: `visible`; `actedAt = acted ? Date.now() : previous actedAt ?? null`. Never throws, never emits, never replies (no error that reveals a session exists).
   - Update the file's head comment: "held open" now means someone who may open it is playing (visible + acted within the window); state the rule, never history (no "no longer", "used to", "previously", "now" as in "is now").
2. **`src/lib/server/sessions/attendance.ts`**
   - The frame (`sessionAttendanceFrame`): add `realTimeRoutines: true` only when the session has a routine that the system tick wakes. Use exactly the system tick's test (`routines/tick.ts` `systemTick`: `effectiveRegistrations` → `declaredGroupsOf` → `wakeableUnits(routineUnitsOf(...))` → some unit with `cadenceClock(u.cadence) === "system"` and `cadenceMomentKinds(getCadence(u.cadence.id)).includes("system-tick")`), with dynamic imports as tick.ts does; put it in one exported function (e.g. `hasRealTimeRoutines`) with a comment naming tick.ts as the same test. **Cost rule:** cache the answer in memory per session, keyed with the session's `genreId` + `presetId`, which you read by adding those two columns to the frame's existing owner select (no new statement). Clear the whole cache from `onRegistrationsChanged` (`pipelines/registrations/resolve.ts`; register the listener once per module instance). A warm cache adds **zero statements** to a push.
   - `installAttendance(io)`: pass `ask: (id) => broadcastSessionAttendance(io, id)` to `installHeldOpen`. Register the handler: `io.on("connect", (socket) => socket.on(PLAYING_EVENT, handler))` inside `installAttendance` (the `io` from `connectSockets` has `on`; widen the parameter type minimally). The handler: if the session's cached answer is known to be `false`, ignore; else `acceptPlayingReport(...)` with the binding's verdict cache. Never `socket.off(event)` without its handler (none needed: the socket's listeners die with it).
   - `noteAttendanceChange`: when a socket drops a session's attendance key, delete its report for that session.
   - Update the head comment (the "No second signal and no heartbeat" passage) to state the playing report; rule, not history.
3. **`src/lib/server/pipelines/routines/interaction.ts`**: `KEEP_RUNNING_OFF = "Paused: nobody is playing this session right now."` (★ owner copy, provisional). Fix the head comment and `pauseOf` doc to say "someone is playing" (visible, acted within 10 minutes) instead of "has the session open". Nothing else.
4. **`src/lib/server/pipelines/routines/run.ts`**: only the comment above the Keep-running-off branch (search `Keep running while nobody is playing, off`) — "someone is playing it" instead of "someone has the session open". The code there stays (it already calls `settleHeldOpen` then `sessionHeldOpen`).
5. **`src/lib/server/sessions/settingsForm.ts`** (search `keepRunningFields`): the "on" field's description becomes exactly (★ owner copy): `Off, this session's real-time routines run only while someone is playing: its tab is on screen and they did something in the last 10 minutes; on, they keep running after everyone has left, for at most the time below.` Change nothing else in this file.

## Tests (fake time: `vi.spyOn(Date, "now")` as the file's `laterBy` does; no real waits)

- **`src/lib/server/pipelines/routines/keepRunning.int.test.ts`**: its `holdOpen(sessionId, holders)` helper builds fake sockets; give each a report `{ visible: true, actedAt: Date.now() }` by default (through the exported accept function or by setting the property), and add a variant for hidden / never-reported. Update the `KEEP_RUNNING_OFF` string assertion. Existing tests stay green. Add:
  1. visible + acted recently → runs (the existing "someone has it open" test covers it once its helper reports).
  2. visible but last acted 11 min ago (use `laterBy(11, …)` around the ticks) → pauses with exactly one note across several ticks.
  3. hidden → pauses (one note).
  4. acts again after the pause (a fresh report) → the next tick runs, no extra note.
  5. a holder that never reported does not count (pause), and `settleHeldOpen` calls the binding's `ask` exactly once for that session, and not again on the next settle.
  6. a stranger's report is ignored (holds the key, not owner/guest) — the routine stays paused.
  7. Keep running on (minutes set) → runs with nobody reporting.
- **`src/lib/server/sessions/attendance.int.test.ts`** (or a new `heldOpen.test.ts` beside it for the pure parts): the accept function ignores: malformed payloads (missing/extra-typed fields, string id, negative id), a socket without the key, a second report within 10 s (accepted again after 10 s), a socket whose user may not open the session; it never emits. A session without real-time routines: its frame has no `realTimeRoutines` key, and a second push of the same frame (cache warm) runs the same number of statements as the first push did before your change would (count statements as other tests in the repo do — grep `statementCount\|countStatements\|onStatement` under `src/lib/server` for the existing helper; if none fits, assert the frame builder makes no registration read on the second push by spying `effectiveRegistrations`). A session with a system-clock routine (add one the way `keepRunning.int.test.ts` `ownRoutine` does): its frame carries `realTimeRoutines: true`; after `invalidateRegistrations()` the answer is read again.

Run (shared lock, paths first, never `-u`, never pipe into head):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1h-w1-<n>.log 2>&1"`
Paths: `src/lib/server/sessions src/lib/server/pipelines/routines src/lib/shared/sockets src/lib/shared/conformance`.
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in files you did not touch are not yours: name them).

## Files owned (edit only these)
`src/lib/server/sessions/heldOpen.ts`, `src/lib/server/sessions/attendance.ts`, `src/lib/server/sessions/attendance.int.test.ts`, a new `src/lib/server/sessions/heldOpen.test.ts`, `src/lib/server/pipelines/routines/interaction.ts`, `src/lib/server/pipelines/routines/run.ts` (the one comment), `src/lib/server/pipelines/routines/keepRunning.int.test.ts`, `src/lib/server/sessions/settingsForm.ts` (the one description). Any test elsewhere that asserts the old pause sentence or help line: report it, don't edit it.

## Files readable
`src/lib/server/pipelines/routines/{tick,evaluate,log}.ts`, `src/lib/server/pipelines/registrations/resolve.ts`, `src/lib/server/sockets/{interest,index}.ts`, `src/lib/server/notifications/viewing.ts`, `src/lib/shared/sockets/interest.ts`, `src/lib/shared/sessions/playing.ts`.

## Rules (quoted from the lane's rules)
- "Edit tool only for existing files; no git command that changes index or tree; no migration; `socket.off(event)` always with its handler; comments state the rule, never history." The ratchet `src/lib/shared/conformance/commentHistory.test.ts` fails on "no longer", "used to", "previously", "now" in comments.
- "Inside `db.transaction(async (tx) => …)` use only `tx`." "Never `kill -9` anything." Never `prettier --write`.
- Sockets ruling: "An event in `SCOPED_EVENTS` must carry its scope key (`sessionId`…) in the payload."
- Privacy: the report is taken only from a socket that holds the session's attendance key AND whose user may open the session; anything else is ignored silently; it carries nothing but visible/hidden and acted; rate-limited per socket; memory only. A person learns nothing about others from it.
- "It is a session, never a chat." No new names beyond those above; if you need one, stop and report.

## Out of scope
The client (worker w2), `routines/tick.ts`, `routines/evaluate.ts`, `sockets/index.ts`, docs, NOMENCLATURE, the SDK. A new timer of any kind on the server.

## Stop and ask when
A name not given here is needed; a file outside Files owned must change; a migration; the tick turns out not to re-evaluate `sessionHeldOpen` each 5 minutes for a paused group.

## Done means
tsc clean in your files; green: `keepRunning.int.test.ts`, `attendance.int.test.ts` (+ `heldOpen.test.ts`), the rest of `src/lib/server/sessions`, `src/lib/server/pipelines/routines`, `src/lib/shared/sockets`, `src/lib/shared/conformance`.

## Report
Your final message: changed files with the symbols you added (file:line), tests run with log paths and pass/fail counts, anything you could not do, Noticed-not-done. Do not write a report file.
