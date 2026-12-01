# BRIEF cpl-D3-w2 — one settle point per story lane: the SDK fields, the messages component, the page — 2026-11-21

Supervisor: cpl-D3. You are a `lane-worker`. App root `/home/jody/github/serene-pub`; SDK root `/home/jody/github/serene-pub-sdk` (`sdk:` = `../serene-pub-sdk/sdk/src/`, `cat:` = `../serene-pub-sdk/core-catalog/`).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` and no `sdk:test` in this task: the supervisor runs both once, after you. Never `git checkout` / `restore` / `stash` in `../serene-pub-sdk`: most of it is uncommitted. Never run npm at the SDK root.)

**Tool rules (do not break):** edit existing files with the Edit tool only. No scripted rewrites (python/sed/awk/perl), no `cat >>`/heredoc into repo files, no `prettier --write`. No git command that changes the index or the tree. Never `kill -9`. Comments state the rule, never history (no "no longer", "used to", "previously", "now" as history). It is a session, never a chat. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. No other product's name in any file. Never `vitest -u`.

**Tests (app):** only under the shared lock, in a memory-capped scope, from the app root, always naming paths, never piped into `head`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-D3-w2-<n>.log 2>&1"`
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report only errors in your files).

## The ruling
Owner, 2026-11-21, CP10: "One settle point per story channel: a summary settles only its own channel's lines". The server (another worker, in parallel) keeps one session-wide line and adds a point per story lane. On the session payload, `settledLine` keeps its name and means `main`'s point; a new optional map `settledLineBy` beside it (★, the name built by default) carries each FURTHER story channel's point, by channel slug (`side` → number | null), sent only when the genre declares more than one story channel everyone at the table reads (CP8, as `rewind.channels`). A line on no story channel (any other channel, or lane 2+) belongs to `main`. All published SDK changes are ADDITIVE: no name removed or renamed.

## Files owned (only these)
- `src/lib/shared/sockets/types.ts` (the session payload's `settledLine` neighbourhood, ~5296–5302).
- `src/lib/shared/sessions/rewind.ts` (`rewindStateWith`, ~150–200).
- `src/lib/client/components/sessionPage/sessionPageProjections.ts` (the dossier's `settledThrough`, ~1115–1116). This file has other lanes' unstaged edits: touch only these lines.
- `sdk:sessionDossier.ts` (beside `settledThrough`, ~400–408).
- `sdk:events.ts` (`historySettled` ~1019–1031: its doc comment and `description`; `SessionChangePayload`'s `lane` ~1490 and `previousSettledMessageId` ~1508 doc comments).
- `cat:components/shared/messages/SessionContainer.svelte` (`settledMarkAfter` ~252–265 and `data-history-settled` ~735).
- Tests: `../serene-pub-sdk/sdk-tests/coreConversationScenes.test.ts` (one new test beside the settle-line test ~196); a new app test `src/lib/shared/sessions/rewind.perLane.test.ts`.
Must pass UNEDITED: `src/lib/shared/sessions/rewind.test.ts`, `src/lib/client/components/sessionPage/conversationDossier.identity.dom.test.svelte.ts`, `src/lib/client/sessionLayout/dossierFor.identity.dom.test.svelte.ts`.

## Build
1. **Payload type** (`types.ts`): after `settledLine?`, add
   `settledLineBy?: Record<string, number | null>` with a 🚧 ★ doc comment: each further story channel's settle point, by channel (CP10); sent only when the genre declares more than one story channel everyone at the table reads (`sharedStoryChannelsOf`), as `rewind.channels` is; `settledLine` is `main`'s point and every line on no story channel reads it. Also adjust the `settledLine` comment to say it is `main`'s point (a line on no story channel included).
2. **`rewindStateWith`** (`shared/sessions/rewind.ts`): Back's lift on a further story channel reads THAT channel's point: when `further` is set and `session.settledLineBy` is an object that has the asked channel as an own key, the Back lane's line is that value when it is a number, else null; otherwise it stays `settledLine`. `backPastLine` uses that line (null line → false, so the server's word stands). `pastLine` (Regenerate, `main`) keeps `settledLine`. Pure, no allocation added on the hot path beyond a property read. New test `rewind.perLane.test.ts`: a state with `channels.side.back = REWIND_REFUSALS.settled`, `settledLine: 10`, `settledLineBy: { side: 3 }`, a side person line id 5 → Back on side lifts (null); with `settledLineBy: { side: 8 }` and side person line 5 → stays refused; without `settledLineBy` the old rule against `settledLine` holds (copy the setup style of `rewind.test.ts`).
3. **Dossier (SDK)** `sdk:sessionDossier.ts`, after `settledThrough?`:
   ```ts
   /**
    * 🚧 ★ Each further story channel's settle line, by channel slug (CP10, owner 2026-11-21: "a summary
    * settles only its own channel's lines") — the session payload's `settledLineBy`. `settledThrough` is
    * `main`'s, and the line of every channel this leaves out (a line on no story channel rides `main`).
    * Absent: a genre with one story channel, or a host that predates it. The conversation draws each
    * channel's mark from its own line.
    * @ruling owner 2026-11-21 (CP10)
    */
   settledThroughBy?: Record<string, number | null>
   ```
   Also add to `settledThrough`'s comment one sentence: it is `main`'s line (and every channel `settledThroughBy` leaves out).
4. **Events (SDK)** `sdk:events.ts`: keep the slug, version and payload shape. `historySettled`'s doc comment: raised by `settleThrough` once per story lane whose settle line moved. Its `description` (★ new wording, build exactly this): `"A story lane's settle line moved: Back no longer reaches the message the payload names, or any earlier line on that lane. The payload's lane names the story lane (absent: main, which also carries every line on no story channel); a write that moves several lanes raises one event per lane."` `SessionChangePayload.lane`'s comment gains: `` `history-settled`: the story lane whose settle line moved; absent: `main`. `` (do not add a `channel` field: R1, `lane` is the payload's word). `previousSettledMessageId`'s comment: where that lane's line stood before. If an SDK test pins the event description text, list it in your report (do not edit it; the supervisor decides).
5. **Page dossier** (`sessionPageProjections.ts` ~1116): beside `settledThrough`, add `settledThroughBy` only when `session.settledLineBy` is a plain object: copy its entries whose value is a number or null (`...(by ? { settledThroughBy: by } : {})`). Nothing else in the file.
6. **`SessionContainer.svelte`**: one local function `settledLineOn(channel: unknown): number | null`: `lane = laneOf(channel)` (already imported from `./sceneMarks`); `by = conv.dossier?.settledThroughBy`; when `by` is an object with `lane` as an own key, its value when a number, else null; otherwise `conv.settledThrough`. `settledMarkAfter` reads `settledLineOn(conv.lane.current)` instead of `conv.settledThrough` (keep it reactive: read `conv.dossier?.settledThroughBy` and `conv.settledThrough` in the derived, outside the `untrack`). `data-history-settled` per row: `settledLineOn(msg.channel)` (null → no attribute). Do not touch `conversation.svelte.ts`. Keep the file's comment style (🚧, the rule).
7. **SDK test** in `coreConversationScenes.test.ts`, after the settle-line test: a dossier with `settledThrough: 3` and `settledThroughBy: { side: … }` where the rows include lines on `side` — find how the file builds `dossier(...)` and its message rows and how a copy is shown on a lane (search for `lane` / `channel` in that file and in `sessionPage`-style mounts there); assert rows on `main` are marked against 3 and rows on `side` against side's own value. If showing a `side` lane copy is not reachable from that test file's harness, assert only the per-row `data-history-settled` on rows whose `channel` is `side` (they are drawn hidden but present) and say so. You do not run it; the supervisor runs `sdk:test` after the build. Keep it small: a failing assert on a happy-dom element has OOM-killed the editor before.

## Run
App: `src/lib/shared/sessions/rewind.test.ts src/lib/shared/sessions/rewind.perLane.test.ts src/lib/client/components/sessionPage/conversationDossier.identity.dom.test.svelte.ts src/lib/client/sessionLayout/dossierFor.identity.dom.test.svelte.ts`, and tsc. Note: the app's `@serene-pub/sdk` types come from the SDK's `dist` until the supervisor's `sdk:build`; a tsc error that `settledThroughBy` is not on the dossier type in `sessionPageProjections.ts` before that build is expected: say so instead of working around it.

## Stop and ask (in your report) when
a name not given here is needed; a file outside **Files owned** must change; an SDK test pins the description.

## Report (your final message)
Changed files with line ranges; tests with counts; deviations; Noticed, not done.
