# BRIEF p6-12-w2 — the speaker's name once per run; one card read in `scriptExtras` (part p6-1)

Worker brief from supervisor lane `p6-12`. App only: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/`. Report: `plans/REPORT-p6-12-w2.md` (if the Write tool refuses it, put the whole report in your final message).

## Goal
Fewer `cardsNow` reads (`cast/seatedCast.ts` ~68: two statements per call, plus a seat read and a member read when read through seats) per run, with every value the same.
1. `pipelines/runtime/runStatus.ts`: the speaker's display name must be read at most once per run. `createStatusRelay` already memoises `speakerName()` (~327, ~380). Verify, by reading every path that reaches `speakerDisplayName` / `cardsNowAsSeatsRead` in this file, whether any status fill or receipt fill in one run reads the name more than once. If it is already once per run, change nothing in this file and say so with the line numbers that prove it. If it is not, make it once, keeping today's rule that a run with no speaker (`undefined`) reads nothing.
2. `pipelines/scripts/chains.ts` `scriptExtras` (~727–812): today it reads the speaker's card through `cardsNowAsSeatsRead(db, sessionId, [currentCharacterId])` (which calls `cardsNow` then `cardsAsSeatsRead`) and then, for `castNames`, selects the seated cards and calls `cardsNow` again, then `seatCardsAsRead`. Make it one `cardsNow` for the union of ids (speaker card + seated cards), then `cardsAsSeatsRead(db, sessionId, [speakerCard])` (exported from `pipelines/prompt/seatCards.ts` ~436) for the speaker exactly as `cardsNowAsSeatsRead` does (`pipelines/prompt/seatCards.ts` ~490–499: with no session id, or the card unknown, it returns the plain `cardsNow` result), and the existing `seatCardsAsRead` for `castNames`. `speakerName`, `castNames` and every other extra must be exactly today's values, including when the speaker's card is not seated, when there is no session id, and when a read throws (the whole block is best-effort: a failed read costs the extras, never the turn).
3. A test: extend the existing `scriptExtras` test if there is one (`grep -rln scriptExtras src/lib/server --include=*.test.ts`), else add `pipelines/scripts/chains.scriptExtras.int.test.ts`, asserting the extras for: a seated speaker, an unseated speaker card, no `currentCharacterId`, a named trigger speaker (`scope.speaker`), and the statement count drop (count `db.$client.query` calls as `src/lib/server/utils/statementProfile.ts` does, or use `startStatementProfile`). Capture the expected extras by running the test against today's code BEFORE you change `scriptExtras`, then keep the expectations unchanged.

## Files owned (the only files you may edit)
`pipelines/runtime/runStatus.ts`, `pipelines/scripts/chains.ts` (`scriptExtras` only), and the test file in step 3. These files may hold other lanes' uncommitted work from today: build on it, never revert it. Exact-string edits only (the Edit tool); never rewrite a whole existing file.

## Files readable
Anything. NOT editable: `pipelines/prompt/seatCards.ts`, `cast/seatedCast.ts`, `pipelines/runtime/host.ts`, `pipelines/runtime/runTurn.ts` (another worker or lane owns them), `pipelines/runtime/host.helpers.ts`, `pipelines/registrations/*`, `pipelines/runtime/sessionEvents.ts`, `db/schema.ts`, the SDK.

## Rules (quoted from the lane's rule files)
- **Both prompt fingerprints stay byte-identical** (Story `7be63a35…`, the Lair `cb880fdd…`). P1: same inputs, same result.
- No module-level state (no caches at module scope). Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" in the sense of a change). It is a session, never a chat. No other product's name in any repo file.
- No new user-facing name, setting, table, column or migration.
- Do what this brief says at the size it says. Anything else you find goes under **Noticed, not done**. Stop and ask (in your report, and stop that part) when a file outside **Files owned** must change.
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, and never pipe or copy prettier's output into a file. Never `git checkout` / `restore` in either repo.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by exact name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not need `sdk:build` nor `npm run build`: never run either.)
- **Every vitest run goes through the shared lock**, from the app root, always with at least one path, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/p6-12-w2-<n>.log 2>&1"`
  Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors only in another lane's files, e.g. `pipelines/entities/swapTarget.fixture.ts`, are theirs: list them and carry on). Never `kill -9` anything.
- An int test that opens a DB inside an `it` needs a 60 s timeout.

## Done means
Your test green (expectations captured before the change, unchanged after); any existing `runStatus*` / `chains*` tests green; `tsc` clean in your files; `npx prettier --check` on each file you touched. Do NOT run the four statement baselines (the supervisor does).

## Report
`git diff --stat` of your files; what you found for runStatus (with lines); the statement count before/after for `scriptExtras` in your test; tests with pass counts; Noticed, not done; any rule you broke.
