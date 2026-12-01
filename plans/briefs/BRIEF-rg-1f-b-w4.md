# BRIEF rg-1f-b-w4 — Keep running off: real-time routines run while someone has the session open (RGN7, 2026-11-20)

Supervisor: rg-1f-b. App repo `/home/jody/github/serene-pub`. Report back in your final message (under 600 words).

## Ruling (owner, 2026-11-20; quoted — do not reinterpret)
**RGN7** — "Off means: runs only while someone has the session open", note: "Open and active while off. Off allows things to continue while idle/gone up to a limit."
Lead's reading (to build): with **Keep running while nobody is playing** off, a routine on the system clock runs while at least one person has the session open, and pauses, with **one** routine-log note, when the last one leaves; with it on, it keeps running while people are idle or gone, up to the existing limits (`capsOf`) — that half is unchanged.

The supervisor established the facts: the server knows reliably who has a session open — `usersHere(io, sessionId)` in `src/lib/server/sessions/attendance.ts` ~72 (a person is here while any connected socket of theirs holds the interest key `sessions:attendance#<id>`; cleared on disconnect; a background tab is still here; see that file's header). The server has **no** active-vs-idle signal (the client reads `document.visibilityState` in a few views but sends nothing). So build on **"open" alone**; add no new signal, no new setting, no new number.

## Today (read these first)
- `src/lib/server/pipelines/routines/run.ts` ~413–431: `pausedAs`, and the hold — `if (f.startedByTick && !f.runNow && facts.idleRunMinutes == null) { await pausedAs(KEEP_RUNNING_OFF); return }` — pauses every tick-started firing however recently anyone played (the defect: a real-time routine never runs with Keep running off, and since every interaction clears the pause map, each send followed by a tick writes another line).
- `src/lib/server/pipelines/routines/interaction.ts`: the pause map (`pause` returns true only when not paused already — that is what keeps it to one line), `pauseOf`, `noteInteraction` (clears a session's pauses), `KEEP_RUNNING_OFF` (~152).
- `src/lib/server/pipelines/routines/evaluate.ts` ~347–352: a system-clock unit whose `pauseOf` is set is not queued. `routines/log.ts` ~207: the Routines menu's `paused` reads `pauseOf`.
- `src/lib/server/sessions/attendance.ts` (imports `$lib/server/db`, so the routines modules — which take `db` as a parameter and never import it — must not import it) and `src/lib/server/sockets/index.ts` ~106 and ~128–138 (where each module is handed `io`: see `installStartedFromPush(io)` in `sessions/startedFromPush.ts` ~56–66 for the binding pattern on a `globalThis` symbol).
- `src/lib/server/sockets/interest.ts` `InterestIo` (~66) and `scopesWantedAnywhere` (~222): a test can drive them with plain Maps.

## Build (decided by the supervisor)
1. **New leaf module `src/lib/server/sessions/heldOpen.ts`** (imports only `sockets/interest.ts` and shared code — never `$lib/server/db`): move `ATTENDANCE_EVENT` and `usersHere` here from `attendance.ts` (`attendance.ts` imports them and re-exports them, so no importer changes); add `installHeldOpen(io: InterestIo | null)` (binds `io` on a `globalThis` symbol like `installStartedFromPush`; `null` unbinds, for tests) and `sessionHeldOpen(sessionId: number): boolean` — true while anyone has the session open; false when no `io` is bound. Header comment: what "open" means (point to `attendance.ts`), and that there is no idle signal.
2. `attendance.ts` `installAttendance(io?: InterestIo)` also calls `installHeldOpen(io)` when given one; `sockets/index.ts` ~138 passes `io` (that one line only).
3. `interaction.ts`:
   - `KEEP_RUNNING_OFF` becomes **"Paused: nobody has this session open."** (★ proposed sentence; the owner rules it later — build it as written).
   - `pauseOf(sessionId, groupKey)`: a stored `KEEP_RUNNING_OFF` pause reads as no pause while `sessionHeldOpen(sessionId)` (so the evaluate step queues the firing and the Routines menu shows nothing paused while someone is here); every other pause reads as stored.
   - a small `liftPause(sessionId, groupKey, reason)` that removes the group's pause only when its stored reason is `reason`.
   - Update the header comment (~31–35) to the new rule.
4. `run.ts` ~426–430: with Keep running off, a tick-started firing that is not Run now: if `sessionHeldOpen(f.sessionId)` → `liftPause(f.sessionId, unit.key, KEEP_RUNNING_OFF)` and go on to the caps check as today (the system's and the owner's limits still apply; `keepRunning` stays `{ idleTimeoutMinutes: null }`); else → `pausedAs(KEEP_RUNNING_OFF)` and return (one line: `pause()` refuses a second). Change nothing else in `run.ts`. Comment states the rule.
5. The setting's help line, `src/lib/server/sessions/settingsForm.ts` ~1713 (that string only): **"Off, this session's real-time routines run only while someone has it open; on, they keep running after everyone has left, for at most the time below."** (★ proposed). Leave ~1727 ("How long after anyone last played they keep running.") as it is. Update any test that pins the old help line or the old pause sentence (`grep -rn "go on running between visits\|Paused until someone plays: Keep running" src --include=*.ts`), by Edit, to the new words.

## Tests (Done means)
`src/lib/server/pipelines/routines/keepRunning.int.test.ts` — read it whole; its cases ~180–260 pin the defect (paused on the first tick right after play). Rewrite those cases, keep the rest:
- Off, nobody has the session open (no `io` bound, or a bound stub with no socket holding the key): a tick pauses the group with the new sentence; a second tick writes no second line; the Routines menu reads it paused.
- Off, someone has it open (bind a stub `io` with `installHeldOpen` — a socket `{ id, user: { id }, interest: new Set(["sessions:attendance#<id>"]) }` in `sockets.sockets`): a tick runs the routine; no pause line; the Routines menu reads nothing paused.
- Off, open → the last person leaves (rebind the stub with no key) → the next tick writes exactly one note; they come back → the next tick runs, and no extra line was written.
- The defect: with someone open, a send then a tick then a send then a tick writes no pause line at all.
- On: unchanged (its existing cases stay green).
- `unbind` in `afterEach` (`installHeldOpen(null)`).
- `src/lib/server/sessions/attendance.int.test.ts` stays green (it calls `installAttendance()` with no argument).
Run: `src/lib/server/pipelines/routines`, `src/lib/server/sessions/attendance.int.test.ts`, any test you updated for the new words, `src/lib/client/components/sessionForms`, `src/lib/shared/conformance`. Typecheck once at the end.

## Files owned (edit only these)
new `src/lib/server/sessions/heldOpen.ts`; `src/lib/server/sessions/attendance.ts`; `src/lib/server/sockets/index.ts` (the `installAttendance` line only); `src/lib/server/pipelines/routines/interaction.ts`; `src/lib/server/pipelines/routines/run.ts` (~413–431 only); `src/lib/server/sessions/settingsForm.ts` (the one help string only); `src/lib/server/pipelines/routines/keepRunning.int.test.ts`; tests that pin either old sentence (their sentence only).
**Never edit**: docs, NOMENCLATURE, `evaluate.ts`, `log.ts` (if the design above does not hold without editing them, stop and report why); anything under `src/lib/client/lorebooks/**`; `src/lib/client/components/sessionForms/EditSessionForm.svelte` (another lane is live there).

## Stop and ask (in your report; stop that part) when
A name beyond `heldOpen.ts`, `installHeldOpen`, `sessionHeldOpen`, `liftPause` seems needed; presence turns out not to be reliable in some path you find (say which, file:line); a file outside Files owned must change; a test you did not write fails for a reason you cannot tie to your change.

Commands (exact; one heavy command at a time — the lock serialises across lanes):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1f-b-w4-<n>.log 2>&1"` — always at least one path; never pipe vitest into `head`; never `-u`. Read the log with grep/tail afterwards.
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (paste the tail of its output).
Standing failures you may see and must leave: `pipelines/boot/paramsSlotWiring.test.ts` (2 tests), `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`.

## Rules (quoted from the project's rules; they bind you)
- *"This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."*
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."*
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You run no `sdk:build` at all in this task.)
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no heredoc appends, no python or scripted rewrites, no `prettier --write`. No git command that changes the index or working tree (`add`, `commit`, `checkout`, `restore`, `stash`). No migration. No `npm run build`. Never `kill -9`.
- Comments state the rule, never the history: never "no longer", "used to", "previously", "now" in a comment (a conformance test rejects them). No other product's name in any file. It is a **session**, never a *chat*. Views never call `toaster`.
- `socket.off(event)` with no handler removes every listener app-wide — always pass the handler (if you touch sockets at all).
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Do what this brief says at the size it says. Anything else you notice goes in your report under **Noticed, not done**.

## Report
Changed files with line ranges; the rule as built in one paragraph; every sentence a person reads that you changed (old → new, quoted); tests run with log paths and counts; tsc result; Noticed, not done; any rule you broke.
