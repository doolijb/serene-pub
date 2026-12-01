# BRIEF p6-12-w5 — one home for the reading-and-chain rule (part p6-2, follow-up)

Worker brief from supervisor lane `p6-12`. App only: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/`. Report: in your final message.

## Goal
`pipelines/runtime/host.read.sessionCast.ts` (~248–277) now copies part of `cast/memberAsRead.ts` `readingAndChainOf` (~500): when the run's memo (`runReads.sessionReadingAndChain(sessionId)`, `pipelines/runtime/runReads.ts`) gives `{ reading, chain }`, the cast read itself re-implements the fallback "no book → Main at its head with the session's cuts (`sessionCutsOf`)" and the empty `chainLines`, and falls back to `readingAndChainOf(db, { sessionId })` when an ancestor names a line. Two copies of one rule drift. Make the rule live once, in `cast/memberAsRead.ts`:
1. In `cast/memberAsRead.ts`, factor the part of `readingAndChainOf` that runs after the session's reading and chain are known into an exported function taking `(db, sessionId, held: { reading: LineReading | null; chain: number[] }, branchAncestry?)` and returning exactly what `readingAndChainOf(db, { sessionId })` returns (`reading`, `chain`, `chainLines`, `sessionReading`). `readingAndChainOf`'s session path calls it with `await sessionReadingAndChainOf(db, sessionId)`; its `opts.reading` path and its all-given path stay as they are. `ancestorLinesOf` takes the session's `branch_ancestry` when the caller already holds it (then it skips its own `sessions` select); absent, it reads it as today.
2. In `host.read.sessionCast.ts`, replace the inline block (the `held` / `ancestorNamesLine` / inline fallback, ~248–277) with one call of that function, given `await runReads.sessionReadingAndChain(sessionId)` and the cast read's own `session.branchAncestry` (the session row it read at its start, same cast read, no write between). The ancestor-names-a-line case then uses the memo too.
3. Name the new function from existing vocabulary (reading, overlay chain) and give it a docblock stating the rule (not its history).

## Proof
- `pipelines/runtime/host.read.sessionCast.frozen.int.test.ts`: green, its snapshot `pipelines/runtime/__snapshots__/host.read.sessionCast.frozen.json` unchanged (sha256 must stay `a1aec05d14884c68a145e590dc5f1b93d020197849b50946cb86d8b4a62c97b5`; check with `sha256sum` before and after).
- `pipelines/runtime/host.runReads.int.test.ts`, `host.sessionCastMemo.int.test.ts`, `host.narratorNameMemo.int.test.ts`, `cast/memberAsRead*.int.test.ts`, `sockets/sessions.seatMove.int.test.ts`: green.
- The four baselines (below): green except the known Lair `after` ceiling failure (84 > 78, being decided by the owner; do not touch any ceiling), all four fingerprints unchanged, and no count higher than now: Story 677 + 310, the Lair 1403 + 84, Chat 462 + 309, lean 317 + 10 (during + after, second world).

## Files owned (the only files you may edit)
`cast/memberAsRead.ts` (`readingAndChainOf`, `ancestorLinesOf` and the new function only), `pipelines/runtime/host.read.sessionCast.ts` (that block and its imports only). They hold other lanes' uncommitted work from today: build on it, never revert it. Exact-string edits only (the Edit tool); never rewrite a whole file.

## Files readable
Anything. NOT editable: everything else, in particular `pipelines/runtime/host.ts`, `pipelines/runtime/runReads.ts`, `state/reading.ts`, `pipelines/runtime/host.helpers.ts`, `pipelines/registrations/*`, `pipelines/runtime/sessionEvents.ts`, `db/schema.ts`, the SDK.

## Rules (quoted from the lane's rule files)
- **Both prompt fingerprints stay byte-identical** (Story `7be63a35b29178c7…`, the Lair `cb880fdda079607b…`); Chat `d5c6636c…` and lean `be3578c8…` too. If one moves, stop and report.
- P1: same inputs, same result. No module-level state. Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" in the sense of a change). It is a session, never a chat. No other product's name in any repo file.
- No new user-facing name, setting, table, column or migration.
- Do what this brief says at the size it says. Anything else goes under **Noticed, not done**. Stop and ask (in your report) when a file outside **Files owned** must change or the snapshot or a fingerprint would move.
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, and never pipe or copy prettier's output into a file. Never `git checkout` / `restore` in either repo.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by exact name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need neither `sdk:build` nor `npm run build`: never run either.)
- **Every vitest run goes through the shared lock**, from the app root, always with at least one path, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "KN2_SHA_LOG=/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/p6-12-w5-<n>.sha npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/p6-12-w5-<n>.log 2>&1"`
  (the baselines write their `sha256=… statements=…` lines to the `KN2_SHA_LOG` file.) Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors only in another lane's files are theirs: list them and carry on). Never `kill -9` anything.

## The four baselines
`src/lib/server/pipelines/runtime/unknownEntries.reply.int.test.ts`, `src/lib/server/sockets/sessions.lairUnknownEntries.int.test.ts`, `src/lib/server/pipelines/runtime/statementFloor.chat.int.test.ts`, `src/lib/server/pipelines/runtime/statementFloor.leanGenre.int.test.ts`.

## Report
`git diff --stat` of your two files; the new function's name and signature; snapshot sha before/after; the four baselines' during + after and fingerprints; tests with pass counts; Noticed, not done; any rule you broke.
