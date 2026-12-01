# BRIEF tc-1c-w4 — the pass's test: four more cases, and the mapping's unit test — 2026-11-19

**Edit with the Edit tool only** (Write only for a file you create). No `sed -i`, no `cat >>`, no shell redirects into source files, no python/node string replacement on files, no scripted rewrites, no `prettier --write` — and do not write prettier's output back into a file by any route. If `npx prettier --check` fails on your lines, fix them by hand with Edit, or report it. The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`.)

Also: never `git checkout` / `restore` / `add`; never `kill -9`. Comments state the rule, never history (ratchet: no "no longer", "used to", "previously", "now" in comments). It is a session, never a chat.

**Tests only under the shared lock**, at least one path, never piped into `head`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1c-w4-<n>.log 2>&1"` then read the log.

## Context

`src/lib/server/pipelines/boot/turnControlsPass.ts` is a boot pass that rewrites stored turn-control values from old shapes into new ones so that no existing session behaves differently; its design is `plans/briefs/BRIEF-tc-1c-w1.md`. Its test `turnControlsPass.int.test.ts` (read all of it) passes 23/23. Another worker (w3, brief `plans/briefs/BRIEF-tc-1c-w3.md` — read its Part A) is changing the module right now. Write your cases against the module **as w3's Part A describes it**; before running, wait until w3's changes are in (the module contains `UPGRADE_ORIGIN` and `isOldKeyOfAny`; re-check every few minutes). **Do not edit the module**; a failure you believe is the module's goes in your report with expected vs got.

## Files owned (edit only these)

- `src/lib/server/pipelines/boot/turnControlsPass.int.test.ts`
- `src/lib/server/sessions/turnControlsMapping.test.ts`

## Add to `turnControlsPass.int.test.ts`

Built in the same main `beforeAll` (before the pass runs), each asserted in its own `it`, numbered on from 20 (21, 22, …):

21. **A rebind whose session is gone**: insert a `pipeline_node_rebinds` row (session scope) on `core:spec/story-turn-order` `decide.rules.strategy` naming `core:task/turn-user-split@1` with a `scope_id` no session has (e.g. the max session id + 100000), and a second such row naming `acme:task/turn-y@1` → after the pass the known one is gone and the plugin one is still there.
22. **An old row of another genre's spec**: a Story session with a session-scope change row at an old key of the Chat/assistant handle (`registrationKeyOf({ family: "event", event: eventIdOf(<an event>) }, <the assistant handle's spec from TURN_ORDER_BY_GENRE>)`) holding `values: { pool: { limit: 2 } }` → deleted after the pass; the session's readings equal before/after (use `same`).
23. **A row at an old key that registers**: a Story session with a session-scope row at an old Story key that has a trigger (`triggerFamily: "event"`, `triggerRef` the event id, `specSlug: "core:spec/story-turn-order"`, `values: { pool: { limit: 5 } }`) → untouched after the pass, and `first.left.registeringRows >= 1`.
24. **Origins**: the session row fixture 13a gained at the By user key, and the preset rows fixture 13c gained, carry origin `"upgrade"`; fixture 12's default-marked By user preset row carries `"upgrade"`; fixture 13d's genre rows keep `"admin"` (already asserted).

Keep every existing assertion; adjust one only if w3's Part A changes what it should be (say which and why). The second-run test (18) and the four-reads test (19) must still pass with your fixtures in.

## Add to `turnControlsMapping.test.ts`

A `describe("autoAdvanceInNewShape", …)` (the function is in `turnControlsMapping.ts`; read its doc comment): `off` → `false` and no `autoAdvanceRuns`; `next` / `round` with `runsDeclared: true` → `true` + that extent, over an `autoAdvanceRuns` already there; a locked wrapper `{ value: 'round', lock: true }` → `{ value: true, lock: true }` + `{ value: 'round', lock: true }`; `{ value: 'next', askAtStart: true }` → `{ value: true, askAtStart: true }` + plain `'next'`; `runsDeclared: false` with `pinnedRuns: 'next'`: `'next'` → `true` and no `autoAdvanceRuns`, `'round'` → `null`; no old string (`true`, absent, `'yes'`) → `null`; the input record is never mutated; other keys kept.

## Done means

Both files pass under the lock (run them together in one run, after w3's changes are in), and `npx prettier --check` passes on both.

## Report

Final message: the cases added (one line each), results with counts, any failure you believe is the module's (expected vs got), anything you could not build as written.
