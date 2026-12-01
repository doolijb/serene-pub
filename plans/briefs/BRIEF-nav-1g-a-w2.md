# BRIEF nav-1g-a-w2 — callers of `ensureSessionLine`: refusal before work, in words — 2026-11-20

Worker for lane nav-1g-a (supervisor reviews every diff). App repo `/home/jody/github/serene-pub` only. Line numbers are approximate: find every symbol by name. Other lanes edit nearby files today: re-read a file right before each Edit.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane never runs `sdk:build` nor any build.)

## Context (already built by w1 — read it first)
Owner ruling (2026-11-20): "Forks on a dated lorebook should always have a start date, and enforce safety". In `src/lib/server/state/storyTime.ts`: `forkDateFor`, `ForkDate` (`undated` | `moment`/`present`/`latest` with `date` | `asks`), `sessionForkDateFor(db, sessionId, reading?)`. In `src/lib/server/lorebooks/sessionLine.ts`: `sessionLineRefusal(db, sessionId, saidTo?)` (read-only pre-check: the sentence, or null; the owner gets the owner's sentence, anyone else and `saidTo` absent get the others' sentence naming the owner), and `ensureSessionLine(tx, sessionId, saidTo?)`, which on `asks` inserts nothing and throws `forPeople(new StateRefusal(sentence), sentence)` (`StateRefusal` from `state/write.ts`, `forPeople` from `pipelines/runtime/host.types.ts`). Rule from the lead: the refusal is said **before any work**, through the pre-check the pipeline host already uses, in words each reader can act on; never a raw error, never a toast from a view; inside `db.transaction` only `tx`.

## Files owned (Edit tool only; never `sed -i`, `cat >>`, scripts, `prettier --write`)
- `src/lib/server/pipelines/runtime/host.loreWrites.ts` (`historyDayInNotes`, `forkedLoreLine`, a small helper if needed)
- `src/lib/server/pipelines/runtime/host.ts` — ONLY the lore-write sites that reach `forkedLoreLine` (after each `sessionLoreWriteTo(...)`, ~6876, ~7381, ~7653, ~7786; check each); no other change.
- `src/lib/server/sockets/scenes.ts` — ONLY `forkRidingSessions` and its two call sites in `sceneCompileHandler`.
- `src/lib/server/sockets/entries.ts` — ONLY the `ensureSessionLine(tx, params.sessionId)` call (~1102): pass the actor.
- `src/lib/server/lorebooks/ownBook.ts` — ONLY the `ensureSessionLine` calls (~470 in `loreWriteTargetFor`, ~2204 in `applyOverlayItems`).
- Tests: `src/lib/server/pipelines/runtime/host.forkTiming.int.test.ts`, `src/lib/server/sockets/scenes.compileForksRiding.int.test.ts`, `src/lib/server/sockets/entries.firstWriteFork.int.test.ts`, `src/lib/server/lorebooks/applyForksLine.int.test.ts`, `src/lib/server/pipelines/runtime/host.historyWrites.int.test.ts`, `src/lib/server/pipelines/runtime/host.notesMeet.int.test.ts`.
Another worker (w4) is fixing other test files at the same time; do not edit test files outside your list.

## Build
1. **Host pre-check** (correction 3). At each host lore write whose target can fork (`sessionLoreWriteTo` answered `route === "book"`), right after the target is known and before any transaction: `const noLine = await sessionLineRefusal(db, sessionId, scope.userId)`; if set, `throw forPeople(new HostScopeError(\`${node.key}: ${noLine}\`), noLine)` — the same shape as the `loreWriteRefusal` refusal beside it. A write on the notes route (`own-book`) forks nothing and is not checked. If the four sites are identical, one small private helper in `host.loreWrites.ts` is fine (no exported name unless needed; if one is, name it in your report as 🚧 ★).
2. **`historyDayInNotes`** (correction 5): in the pending-fork branch, predict the fork date with `sessionForkDateFor(tx, a.sessionId)` (the same function `ensureSessionLine` uses, so the prediction and the fork agree): `undated` → as today (no fork date: the notes take the day); a date → `compareDates(dayOnly(a.date), date) <= 0`; `asks` → `false` (the day is not the notes'; the write is refused like every other write by the pre-check, or by `ensureSessionLine` as a backstop — never written to the notes while other writes are refused). Update its doc comment.
3. **Scene compile** (correction 4): `forkRidingSessions(tx, lorebookId, scenes, userId)` answers `{ forked: number[]; skipped: { sessionId: number; sentence: string; sceneIds: number[] }[] }`. For each riding session: `sessionLineRefusal(tx, sessionId, userId)`; a sentence → skip that session (nothing forked, its scenes stay waiting on the line they ride and are NOT compiled); else `ensureSessionLine(tx, sessionId, userId)`. In both call sites the skipped sessions' scenes are left out of what compiles (the entry path re-reads `dayUnfiled` after forking: filter the skipped scene ids out). When nothing is left to compile and a session was skipped, refuse with the skipped sentence(s) (joined by a space) instead of `BRANCH_SESSION_SCENES` / "No scenes…". When other scenes compile, the compile goes on and the server log names each skipped session (`console.info`, one line). Do NOT add a field to the compile's reply (that is a ★ for the owner).
4. **The actor** (`saidTo`): `entries.ts` passes the handler's `userId`; `ownBook.ts` `applyOverlayItems` passes `input.userId` when it has one (check the input type); `loreWriteTargetFor` keeps no `saidTo` unless its input already carries a user. Do not change any other caller.
5. **`ownBook.ts` ~470** (`loreWriteTargetFor` forks on the handle it is given when `opts.fork !== false`): find every caller that does not pass `fork: false` (expected: `characters/versions.ts` `storyWrite`, passing its `tx`, after its own checks). If every such caller passes a transaction handle after its checks, change no code and say so with file:line; if one passes the outer `db` or forks before its checks, stop and report it (do not restructure).
6. **Trace, don't change**: for every caller of `ensureSessionLine` (direct: `state/write.ts` `bookWritePlace` ×2, `state/durable.ts` `recordToTimeline`, `sockets/entries.ts`, `sockets/scenes.ts`, `lorebooks/ownBook.ts` ×2, `rulesets/ties.ts`, `host.loreWrites.ts` `forkedLoreLine`; indirect through `loreWriteTargetFor`: `characters/versions.ts`), write one line in your report: how the refusal reaches the person (which catch, which event or run halt, whether the words are the sentence), file:line. Anything that would show a raw error or nothing at all goes under "Noticed, not done" with file:line — do not fix it.

## Tests (paths first, never `-u`; under the shared lock)
- `host.forkTiming.int.test.ts`: for each rung (session clock, line clock, the later of present and latest row) the history day the notes take and the line's fork date agree; on a dated book with nothing dated a lore write on the `book` route is refused before anything is written (a `HostScopeError` carrying the people sentence, no row, no fork, flag still set), and a history write is refused too and not written to the notes; undated book unchanged.
- `scenes.compileForksRiding.int.test.ts`: a riding session that can't be dated is skipped (not forked, its scenes stay waiting), the other riding session forks and the line's own scenes compile; when only the skipped session's scenes wait, the refusal is the sentence.
- `entries.firstWriteFork.int.test.ts`: the refusal reaches the actor as `entries:create:error` with the owner's sentence; nothing inserted, no fork.
- `applyForksLine.int.test.ts`: Apply on a dated book with nothing dated refuses in words and forks nothing.
- `host.historyWrites.int.test.ts`, `host.notesMeet.int.test.ts`: run; a case that now fails only because its dated book is empty gets a date in its setup (e.g. main's story clock, or a session clock) unless it is about the date; never weaken an assertion; name each change and why.
Command (one run at a time, from the app root):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1g-a-w2-<n>.log 2>&1"`
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in files you did not touch are not yours: name them).

## Rules
Inside `db.transaction(async (tx) => …)` use only `tx`. No migration, no new setting, no SDK change, no new socket event, no new wire field. Comments state the rule, never history (no "now", "no longer", "used to", "previously" in comments). It is a session, never a chat. Never `git add/commit/checkout/restore/stash`; never `kill -9`; never a build.

## Out of scope
`storyTime.ts`, `sessionLine.ts` (w1's; if you need a change there, stop and report), the client, docs, existing dateless forks, any field on the compile reply.

## Stop and ask (in your report, and stop that part) when
A name not given here is needed (other than private helpers), a file outside Files owned must change, or a test can only pass by weakening it.

## Done means
tsc clean for your files; green: your six test files. Report in your final message (no report file): changed files with file:line, the per-caller trace, each test changed and why, commands with log paths and totals, assumptions, noticed-not-done.
