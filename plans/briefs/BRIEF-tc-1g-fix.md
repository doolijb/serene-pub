# BRIEF tc-1g-fix — the standstill costs nothing in the plain case — 2026-11-19

One worker. Read `plans/briefs/BRIEF-r4-common.md` and `plans/REPORT-tc-1g-2026-11-19.md` ("Statements", "Open"). Return the full report in your final message.

The Edit tool ONLY for changes (no `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No builds, no SDK edits, no migration, no new name a person sees. Comments state the rule, never the history.

Rule (owner, standing): a setup that has not enabled a feature pays nothing. Today the owner's `sessions:view` pays 2 statements (3 with a preset) for the standstill reason in the **plain** case (a session with a turn order and a working Auto-advance), which is nearly every session.

Files: `src/lib/server/sessions/turnOrderPush.ts` (`turnStandstillOf`, ~58), `src/lib/server/sockets/sessions.ts` (the view block ~895–915 only), `src/lib/server/sessions/turnStandstill.int.test.ts`. Read-only: `pipelines/registrations/resolve.ts`, `sessions/settings.ts`, `sessions/autoAdvance.ts`.

1. **Plain case: 0 extra statements per owner `sessions:view`.** The view handler has already read the session row and (find out) resolves the session's registrations and settings for other parts of the frame, or the turn frame's own builder does. Hand `turnStandstillOf` what the view already holds (the session row, the resolved registrations, the resolved settings) instead of letting it read them again. If the view does not resolve registrations at all today, do not add a resolve for every view: instead decide the plain case from what is already in hand where that is sound (e.g. the turn frame shows a prepared order, so an option ran; and the session's resolved Auto-advance value if the view already has it) and only fall through to reads when that cheap test cannot rule the three cases out. State exactly which facts make the cheap test sound, and prove with tests that none of the three reasons is ever missed: for each of no-turn-order, no-auto-advance, no-extent, a session in that state still gets its reason on the view.
2. Re-pin `turnStandstill.int.test.ts`: plain 0 (with and without a preset); the three affected cases at whatever they now cost (lower or equal to today's 1 / 1 / 3); non-owner 0.
3. If 0 cannot be reached soundly, stop and report the smallest number reachable and why; do not trade correctness for the number.

Done: `tsc` 0 (command in the common brief); green under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/sessions src/lib/server/sockets/sessions.view src/lib/server/sockets/sessionSettings --maxWorkers=3 > <log in that scratchpad> 2>&1"` (adjust to the test files that exist; include any test that pins the statements of `sessions:view`).

Report under 250 words: what the view already held, the change, the numbers before and after, tests with totals and log path, assumptions, noticed and not done.
