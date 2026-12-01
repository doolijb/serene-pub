# BRIEF rg-1h-w2 — client: the session page reports whether its person is playing (RGN10, RGN11) — 2026-11-20

Worker of lane rg-1h (supervisor wrote this). App repo `/home/jody/github/serene-pub` only. Find symbols by name (line numbers drift: the tree holds other lanes' unstaged work — keep all of it).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no sdk:build; never run one, never run `npm run build`.)

## Goal

Owner rulings (quoted): RGN10 "Add an activity signal: the tab is visible, or the person did something recently". RGN11 "Active means visible and the person did something in the last 10 minutes". The server (worker w1) decides; the page only reports, and only when its session can have real-time routines.

## Already done by the supervisor (read, do not rewrite)
- `src/lib/shared/sessions/playing.ts`: `PLAYING_EVENT = "sessions:playing"`, `PLAYING_REPORT_GAP_MS = 10_000` (server ignores a socket's report sooner than this after its last), `PlayingReport { sessionId, visible, acted }`.
- `Sockets.Sessions.Attendance.Response.realTimeRoutines?: true` — the server's attendance push (`sessions:attendance`, already received by the session page in `sessionPageData.svelte.ts` `handleSessionsAttendance`) carries it only when the session has a real-time routine. **This is how the page knows.** Absent → the page reports nothing, installs no listener, starts no timer.
- `typedSocket.ts` has the `"sessions:playing"` entry (client → server, no response).

## Build

1. **New `src/lib/client/components/sessionPage/playingReports.ts`** — plain TS, no Svelte runes, injectable for tests:
   `startPlayingReports({ sessionId, emit, doc = document, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout })` → `{ resend(): void; stop(): void }`.
   - On start: one report `{ sessionId, visible: doc.visibilityState === "visible", acted: <same as visible> }` (opening the session counts as doing something).
   - Listeners on `doc`, all `{ passive: true }`: `pointerdown`, `keydown`, `wheel`, `touchstart`, and `scroll` with `{ passive: true, capture: true }`; plus `visibilitychange`. Keep the exact handler references; `stop()` removes every one with the same handler and options, and clears any pending timer. The handlers read nothing from the event (no key, no coordinates, no target).
   - **Acting**: remember the time locally; send `{ visible: <current>, acted: true }` only when the last report that carried `acted: true` went out at least `ACTED_EVERY_MS = 60_000` ago (or none has). Otherwise send nothing (no trailing timer for acting). So: at most one acting report per minute while the person keeps acting, and one at once when they act after a lull.
   - **Visibility change**: send `{ visible, acted: visible }` (coming back to the tab counts as doing something; hiding carries `acted: false`).
   - **`resend()`** (called by the page on each attendance push for its session — a reconnect or a server restart forgets reports): send `{ visible: <current>, acted: <the person acted within the last ACTED_EVERY_MS> }`.
   - **Spacing**: no two emits closer than `REPORT_SPACING_MS = 12_000` (above the server's 10 s gap, for network jitter). A report that would come sooner is held: keep only the latest pending report (merge `acted` with OR, `visible` = latest) and one timer for the moment spacing allows; nothing else ever starts a timer.
   - Comment the two client constants with one sentence of purpose each. Comments state the rule, never history.
2. **`src/lib/client/components/sessionPage/sessionPageData.svelte.ts`** — the session page is this event family's one client place (the Sockets ruling: one domain context per event family is the only listener/emitter; views never toast). Add only:
   - a `$derived` boolean: `attendance?.sessionId === sessionId && attendance?.realTimeRoutines === true` (read the file's own variable names);
   - one `$effect` that, while that boolean is true and `sessionId` is set, starts `startPlayingReports({ sessionId, emit: (r) => socket.emit(PLAYING_EVENT, r) })` inside `untrack`, keeps the handle in a plain variable, and returns a cleanup calling `stop()` (and clearing the variable). Unmount and a session change stop it.
   - in `handleSessionsAttendance`, after `attendance = msg` for this session: `playingReports?.resend()`.
   Nothing else in this file changes. No toast, no new listener on the socket.

## Tests (fake timers, no real waits; jsdom/happy-dom as the neighbouring `*.dom.test.ts` files do)
New `src/lib/client/components/sessionPage/playingReports.dom.test.ts`:
1. start sends one report; a `visibilitychange` to hidden sends one `{ visible: false, acted: false }` (after the spacing allows; assert with fake timers).
2. coalescing: 50 keydowns across 59 s send no acting report beyond the start's; a keydown at 61 s sends one; many keydowns over 5 minutes send at most 5 acting reports.
3. spacing: two reports asked within 12 s → the second goes out at 12 s, carrying the latest state; never two emits within 12 s.
4. `stop()` removes every listener (events after stop send nothing) and clears the pending timer (nothing fires after).
5. the events' payload carries only `sessionId`, `visible`, `acted` (assert the key set).
6. nothing for a session without real-time routines: test a small exported pure helper you add for the page's condition (e.g. `reportsPlaying(attendance, sessionId)` in `playingReports.ts`, used by the `$derived`) — false when the field is absent or the push is another session's; true only with `realTimeRoutines: true` for this session.

Run (shared lock, paths first, never `-u`, never pipe into head):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1h-w2-<n>.log 2>&1"`
Paths: `src/lib/client/components/sessionPage/playingReports.dom.test.ts src/lib/client/components/sessionPage/remoteAttendance.dom.test.ts src/lib/shared/conformance`.
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in files you did not touch are not yours: name them).

## Files owned (edit only these)
New `src/lib/client/components/sessionPage/playingReports.ts`, new `src/lib/client/components/sessionPage/playingReports.dom.test.ts`, `src/lib/client/components/sessionPage/sessionPageData.svelte.ts` (only the three additions above).

## Rules (quoted from the lane's rules)
- Browser code runs on plain-http LAN addresses and phones: "no `crypto.randomUUID`, no `navigator.clipboard`". Touch works (`touchstart`, `pointerdown`); a phone's screen lock fires `visibilitychange`.
- "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler." Same for `removeEventListener`: same handler, same capture flag.
- "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`." (You should need neither.)
- "Views never toast." "Comments state the rule, never history" — the ratchet `src/lib/shared/conformance/commentHistory.test.ts` fails on "no longer", "used to", "previously", "now" in comments.
- Edit tool only for existing files; no git command that changes index or tree; never `prettier --write`; never `kill -9`.
- Privacy: the report carries nothing but `sessionId`, visible/hidden and acted — no text, no coordinates, no key codes.
- No new names beyond those above (`startPlayingReports`, `reportsPlaying`, `ACTED_EVERY_MS`, `REPORT_SPACING_MS`, `playingReports`); if you need one, stop and report.

## Out of scope
The server (worker w1), `requests/sessionRuns.ts`, `StartSessionForm.svelte`, `client/lorebooks/**`, any widget, docs, NOMENCLATURE, the SDK.

## Stop and ask when
A name not given here is needed; a file outside Files owned must change.

## Done means
tsc clean in your files; green: `playingReports.dom.test.ts`, `remoteAttendance.dom.test.ts`, `src/lib/shared/conformance`.

## Report
Your final message: changed files with what you added (file:line), tests run with log paths and pass/fail counts, anything you could not do, Noticed-not-done. Do not write a report file.
