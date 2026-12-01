# BRIEF pg-1a — transaction abort detector on today's engine — 2026-11-18

One worker. Read `plans/briefs/BRIEF-r4-common.md` and §1 plus the lane list of `plans/PLAN-pglite-engine-upgrade-2026-11-18.md`. Return the full report in your final message (the lead saves it).

Another lane (`walk4-fix`) is editing client files and a few socket handlers at the same time. You own only `src/lib/server/db/transactionGuard.ts` and `src/lib/server/db/transactionGuard.int.test.ts` (create the test file if it is absent; check for an existing test of the guard first and extend that one instead). No SDK edits, no `npm run build`, no `sdk:build`, no migration.

## Why

On the engine we are moving to, a statement that fails inside a transaction aborts the whole transaction; code that catches that failure and carries on then loses everything it wrote, silently, at commit. Today's engine behaves the same way in principle, but nothing reports it. The detector makes every such site visible now, before the engine changes.

## What

`transactionGuard.ts` already wraps the transaction callback (near line 141). Extend the wrap:

- Flag the transaction when a statement run through `tx` rejects (cover every path a statement takes through the wrapped handle: Drizzle's query execution, `tx.execute`, raw `query` / `exec` if exposed). Find the narrowest point all of them pass through rather than patching each method.
- Clear the flag when a `ROLLBACK TO SAVEPOINT` succeeds for a savepoint opened before the failure (Drizzle's nested `tx.transaction` uses savepoints: a nested transaction that fails and is caught by the outer body is the legitimate pattern and must not be flagged).
- When the callback **resolves** while flagged: in dev and test, throw an error that names the failed statement's first 120 characters and the original error's message, and says the transaction body continued after a failed statement; in production, log one warning with the same content and let the commit proceed as it does today (same split the guard already uses for the outer-handle rule; reuse its mode switch).
- A callback that rejects is unaffected (the failure propagated; nothing was swallowed).
- No cost when nothing fails: no extra statement, no per-statement allocation beyond what a rejection handler needs.

Error text is for developers and logs only; it never reaches a message body or a toast.

## Tests (`transactionGuard.int.test.ts`)

1. A body that catches a failed statement and returns → throws the detector error in test mode.
2. A body whose failure propagates → the original error, not the detector's.
3. A nested transaction that fails and is caught by the outer body, which then writes and returns → commits, no detector error, the outer write is present.
4. A clean body → commits; statement count through the handle unchanged by the wrap.
5. Production mode → warning logged, no throw.

## Done

`tsc` 0. Under the shared lock: `src/lib/server/db` green. Do **not** run the full suite and do **not** fix any site the detector would flag: the lead runs the full suite afterwards and the findings go to their owners. Instead list, from reading only, whether the four known "catch and continue" sites (`sessions/branch.ts` ~330, `sockets/narrativeGraph.merge.ts` ~898 and ~1469, `sockets/scenes.ts` ~2578) catch a database failure or an application refusal raised before any statement fails (the second kind will not trip the detector). Report under 300 words.
