# BRIEF tc-1b-w1 — turn controls: the stored choice (column writes, setter, create, branch) — 2026-11-18

Worker brief from lane `tc-1b` (supervisor). Repo `/home/jody/github/serene-pub`. Report: return it as your final message (changed files with a `git diff --stat` of exactly those files, tests run with counts, anything you could not do, Noticed not done).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Rules (quoted; they bind you)
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`. Never `git checkout` / `restore`.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You need no sdk:build.)
- **Edits are exact-string edits only** (the Edit tool, or a script that asserts each old string occurs exactly once). No scripted rewrites of whole files, no regex sweeps. Other lanes have uncommitted work in these files: build on it, never revert or reformat it.
- Every vitest run goes through the shared lock, one heavy command at a time, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1b-w1-<n>.log 2>&1"`
  Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (also under the lock).
- Comments state the rule, never history (a ratchet refuses "no longer", "used to", "previously", "now"). It is a session, never a chat. No other product's name.
- Inside `db.transaction(async (tx) => …)` use only `tx`; the outer `db` deadlocks PGlite silently.
- An int test that opens a DB inside an `it` needs a 60 s timeout.
- No new name beyond those given here. If you need one, stop that part and say so in your report.

## Context (decided by the supervisor)
Owner ruling (programme 2.3, TC2, TN1 "Use these names"): turn order options are pipelines registered on one core event, `core:event/turn-order-asked@1` (`eventIdOf(coreEvents.turnOrderAsked)` from `@serene-pub/sdk`); exactly one runs per session — the session's stored choice, else the registration marked `default`. The choice is the **turn order option**, stored in the new nullable column `sessions.turn_order_option` (drizzle `turnOrderOption`, text; NULL = the default). The supervisor has already added the column to `src/lib/server/db/schema.ts` and generated `drizzle/0172_sessions_turn_order_option.sql` (`ALTER TABLE "sessions" ADD COLUMN "turn_order_option" text;`). Do not touch schema.ts or the migration.

No shipped genre registers on the event yet, so nothing you write may change what any existing session does.

## Files owned (edit only these)
1. `src/lib/server/sessions/settings.ts` — add one exported function at the end of the file:
   ```ts
   export async function setTurnOrderOption(db: Db, sessionId: number, key: string | null): Promise<{ error?: string }>
   ```
   Validates `key` against the session's effective registrations on the event (`effectiveRegistrations(db, sessionId)` and `onEvent(resolved.effective, eventIdOf(coreEvents.turnOrderAsked))` from `$lib/server/pipelines/registrations/resolve` — use a dynamic `await import(...)` if a static import would create a cycle; check). `null` clears the column (back to the default) and is always allowed for an existing session. A key that is not among them → `{ error: <one plain sentence naming the key, e.g. "'x' is not a turn order option of this session."> }` and no write. A missing session → an error sentence too. On success write `sessions.turn_order_option` and return `{}`. Docblock: what it owns (the one writer after create and branch), that tc-1g's settings form calls it. No socket event.
2. `src/lib/server/sockets/sessions.create.ts` — the turn-order choice only. The insert is a bare spread of `params.session` (see the destructure at ~433–462): once the column exists, a client's `params.session.turnOrderOption` would be written unchecked. Add `turnOrderOption: requestedTurnOrderOption,` to that destructure (with a short comment: not written by the spread; checked and written once the row exists, below), and add `turnOrderOption?: unknown` to the cast type there. Then, right after the swaps block (~1114–1160, the `refusedSwaps` block; keep it untouched), add: when `typeof requestedTurnOrderOption === "string" && requestedTurnOrderOption !== ""`, call `setTurnOrderOption(db, newSession.id, requestedTurnOrderOption)` (dynamic import); on `error`, `console.warn` with the session id and the sentence and leave the column null (the session starts on the default). A preset's choice is **not** written here: a preset states its turn order as a registration-layer change marking one registration `default: true`, which the default (NULL) already follows. Nothing else in the file changes.
3. `src/lib/server/sessions/branch.ts` — in the explicit `.values({ … } satisfies InsertSession)` list (~158–228) add `turnOrderOption: original.turnOrderOption,` with a one-line comment (the branch keeps its parent's turn order option). Check that `original` is read with all columns (it is `select()` of the row, or add the column to its select if it is a narrowed select).
4. New `src/lib/server/db/turnOrderOption0172.int.test.ts` — in the style of `src/lib/server/db/copiedFrom0171.int.test.ts` (read it): `migrationsFolderThrough("0171_lorebook_bindings_copied_from")`, migrate, insert a user and a session through raw SQL (minimum columns: read the `sessions` table in schema.ts for NOT NULL columns without defaults), migrate the real folder, expect `turn_order_option` null on the old session, then snapshot the ledger hashes and the sessions rows, migrate again, expect equal (a second boot changes nothing).
5. New `src/lib/server/sessions/turnOrderOption.int.test.ts` — the setter and the copy: (a) a session whose genre has no registration on the event: `setTurnOrderOption(db, id, "anything")` returns an error and writes nothing; `null` succeeds; (b) a session with two registrations on the event: insert two **session-scope** registering rows (`registrations` table; build them with `rowOfDecl(register(coreEvents.turnOrderAsked, use('<slug>'), { label }), { kind: "session", sessionId }, "owner")` from `$lib/server/pipelines/registrations/rows`, or the equivalent columns — read `rows.ts`), pointing at two **published** spec slugs that exist in the test DB (query `pipeline_specs` for two slugs; a registration to an unpublished spec is judged stale and dropped from `effective`). Then the setter accepts each row's `key`, writes it, and refuses a third key. Call `invalidateRegistrations()` from `resolve.ts` after inserting rows if a cache is involved (the cache is off under vitest; harmless). (c) `branchSession` (read `branch.ts` for the exported function and its arguments; find an existing branch int test for a minimal setup and copy its setup) copies `turn_order_option`. If (c) needs more than ~40 lines of setup, write it anyway but say so.
   And, if an existing int test already drives `sessions:create` cheaply (search `src/lib/server/sockets/*create*.int.test.ts` and `sessions.create`), add one case there or here: a create carrying `turnOrderOption: "not-an-option"` starts with the column null. If no cheap harness exists, say so in the report; do not build one.

## Files readable
`src/lib/server/pipelines/registrations/resolve.ts`, `rows.ts`, `src/lib/server/db/schema.ts`, `src/lib/server/utils/testDb.ts`, `src/lib/server/sessions/sessions.turnOrder.int.test.ts` (test DB setup pattern: `vi.mock("$lib/server/db", …)` with `createTestDb`), the SDK's `register`, `use`, `coreEvents`, `eventIdOf` (`@serene-pub/sdk`).

## Out of scope
The host's raise and run-one (another worker), any client code, socket types, the settings form, the stored-data pass, removing any old name, `turnMode`.

## Stop and ask when
A file outside the list must change; a new name, setting, socket event or migration is needed; the create path would change for a request that carries no `turnOrderOption`.

## Done means
`npx vitest run src/lib/server/db/turnOrderOption0172.int.test.ts src/lib/server/sessions/turnOrderOption.int.test.ts` green (plus the create case's file if you touched one); `tsc` 0 errors (report the count; if errors are in files you did not touch, list them, do not fix); `npx prettier --check` on each file you edited.
