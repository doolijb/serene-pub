# BRIEF tc-1b-w2 — turn controls: core raises the turn-order ask and runs exactly one registration — 2026-11-18

Worker brief from lane `tc-1b` (supervisor). Repo `/home/jody/github/serene-pub`. Report: return it as your final message (changed files with a `git diff --stat` of exactly those files, tests run with counts, anything you could not do, Noticed not done).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Rules (quoted; they bind you)
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`. Never `git checkout` / `restore`.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You need no sdk:build; the SDK is built.)
- **Edits are exact-string edits only** (the Edit tool, or a script that asserts each old string occurs exactly once). No scripted rewrites of whole files, no regex sweeps. Other lanes have uncommitted work in these files: build on it, never revert or reformat it.
- Every vitest run goes through the shared lock, one heavy command at a time, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1b-w2-<n>.log 2>&1"`
  Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (also under the lock).
- Comments state the rule, never history (a ratchet refuses "no longer", "used to", "previously", "now"). It is a session, never a chat. No other product's name.
- Never call `emitSessionEvent` inside a `db.transaction`. Inside a transaction use only `tx`.
- An int test that opens a DB inside an `it` needs a 60 s timeout.
- No new name beyond those given here. If you need one, stop that part and say so in your report.

## Context (owner rulings and the supervisor's design)
Owner (programme 2.3, TC2, TN1): turn order options are pipelines registered on one built-in core event, `core:event/turn-order-asked@1` — in the SDK `coreEvents.turnOrderAsked` / `CORE_EVENTS.turnOrderAsked`, id via `eventIdOf(...)`, flagged `runsOne: true` (`eventById(id)?.runsOne`). **Exactly one** registration on it runs per session: the session's stored choice (new column `sessions.turn_order_option`, drizzle `schema.sessions.turnOrderOption`, NULL = the default; another worker writes it), else the registration marked `default: true` (`RegistrationDecl.default`, merged across layers by the SDK's `effectiveRegistrations`). Its payload is `TurnOrderAskedPayload { sessionId, at, asked, cause? }` (exported by `@serene-pub/sdk`; `asked` = the id of the event that raised the ask, `cause` that event's `EventCause`).

**Nothing changes for any existing session:** no shipped genre registers on the event yet, so today's per-event turn-order registrations keep running exactly as they do, and with nothing registered on the ask it must cost no model call and **no extra database statement**.

## Files owned (edit only these)
`src/lib/server/pipelines/registrations/resolve.ts`, `src/lib/server/pipelines/registrations/resolve.test.ts`, `src/lib/server/pipelines/runtime/sessionEvents.ts`, `src/lib/server/pipelines/boot/eventMapCheck.ts`, `src/lib/server/pipelines/registrations/door.ts`, `src/lib/server/pipelines/registrations/door.int.test.ts`, new `src/lib/server/sessions/turnOrderAsked.int.test.ts`.

## The work
### A. resolve.ts
1. **Pure chooser**, exported:
   ```ts
   export function oneToRun(regs: readonly EffectiveRegistration[], stored: string | null): { chosen: EffectiveRegistration | null; missing?: string }
   ```
   `chosen` = the reg whose `key === stored` when `stored` is set and present; else the first reg with `default === true`; else null. `missing` = `stored` when it was set and not found among `regs`. Docblock states the rule.
2. **`registrationsOn(db, sessionId, event, opts)`**: `opts` gains `resolved?: SessionRegistrations` — when given (and `resolved.sessionId === sessionId`), use it instead of calling `effectiveRegistrations` (no extra statement). When `eventById(event)?.runsOne === true`: read the stored choice — for `eventIdOf(CORE_EVENTS.turnOrderAsked)` one select of `schema.sessions.turnOrderOption`, for any other runsOne event `null` — then `oneToRun(run, stored)`: return `run: chosen ? [chosen] : []`, `skipped` unchanged, plus a new field `choice: { stored: string | null; missing?: string }`. Every other event: exactly as today. Update the docblock.
3. **The genre layer's `default` mark.** The `registrations` table has no column for `default`: `rowOfDecl` drops it when `project.ts` writes a genre's declared defaults as rows, and `declOfRow` cannot restore it. Until it is stored (the supervisor asks the owner), restore it from the declaration: in `effectiveRegistrations` (and `presetRegistrations`, and the genre-only reader ~446 that calls `mergeLayers`), read the genre's declared registrations with `declaredGenreDefaults(genreId)` (`$lib/server/pipelines/registrations/genreDefaults`; in-memory, no statement — check it imports nothing that imports resolve.ts) and pass the set of keys declared `default: true` to `mergeLayers` as a new optional last parameter `defaultKeys: ReadonlySet<string> = new Set()`; in `mergeLayers`, give a projected genre registration whose key is in the set `default: true` (a new frozen object) before the genre changes merge. One comment line says why (the row has no column for the mark). A preset's `change { default: true }` is not covered (no storage) — do not try.

### B. sessionEvents.ts
1. Add `eventIdOf(CORE_EVENTS.turnOrderAsked)` (or the literal `"core:event/turn-order-asked@1"`, as the file does for turn-order-changed) to `OFF_LEDGER`, with the reason in the comment above it: the ask is a request about an event already on record.
2. A module-local (not exported) `ReadonlySet<string>` of the events that raise the ask — exactly these ten, from `sdkSessionEvents`: `messageCompleted, messageEdited, messageDeleted, messageHidden, memberAdded, memberRemoved, castChanged, sessionUpdated, sessionBranched, annexChanged` (the union of the events the present turn-order registrations answer: core-catalog `TURN_ORDER_EVENTS` plus Dungeon Crawler's `annex-changed`). Docblock: core raises the ask on one list, the cause in the payload; an option that should not answer a cause gates on it as its first step.
3. In `settleRest` (d): replace the session `select({ genreId })` with one `effectiveRegistrations(db, opts.sessionId)` call (it reads the session row itself and returns `genreId`; `null` when the session is gone → no dispatch, as today). Pass the result to `dispatchSessionEvent` as a new optional `registrations?: SessionRegistrations` opt, which hands it to `resolveSessionEventVerdict(db, genreId, event, { sessionId, registrations })`; there, when `registrations` is given for that session, the genre check is `registrations.genreId === genreId` (no `sessionGenreIs` query) and `registrationsOn(..., { resolved: registrations })`. Callers that pass nothing behave exactly as today.
4. Right after (d) and before (e) in `settleRest`: when the event is in the set **and** `onEvent(resolved.effective, <ask id>).length > 0`, raise the ask:
   ```ts
   await emitSessionEvent(db, {
     sessionId: opts.sessionId, userId: opts.userId, event: ASK_ID,
     payload: { sessionId: opts.sessionId, at, asked: opts.event, ...(cause ? { cause } : {}) } satisfies TurnOrderAskedPayload,
     ...(opts.lineage ? { lineage: opts.lineage, depthOnly: opts.depthOnly } : {}),
     ...(opts.io ? { io: opts.io } : {}), ...(opts.signal ? { signal: opts.signal } : {}),
     wait: true
   })
   ```
   (`at` is the asking event's instant; `wait: true` because settleRest already runs on the session's queue, so the order is written before the turn-ended work queued after it.) Wrap in try/catch with a `console.warn` like its neighbours. With nothing registered on the ask, this branch costs nothing: no statement, no import.
5. In `dispatchSessionEvent`, carry `choice.missing` from the verdict (add `choice?` to `SessionEventResolution`) to the run: in `dispatchOne`'s `runSpec` call, `meta.turnOrderOption = { via: "default", missing: <stored key> }` (merged with the existing `meta.preset` when both apply). That is how the run record says a stored choice no longer exists and the default ran.
6. Update the file header's "(d)" paragraph in one or two sentences: the ask after the events that can change whose turn it is.

### C. eventMapCheck.ts
`terminationOf`: for the ask's id return a sentence like `raised by core after an event that can change whose turn it is, on that event's lane: at most ${MAX_RUN_DEPTH} writes in a row answering their own events, then the tree waits for the session owner`. Update the docblock line.

### D. door.ts (`registrationDoor`, ~198–237)
The one-at-a-time pass runs `registrationFindings([d], ctx)` per registration, so on `turn-order-asked` every registration not marked `default` draws a false "mark none as default" warning; the whole-list pass keeps only `registration duplicate` and `emits cycle`, so two defaults in one list are never refused. Change: in the per-registration pass drop findings with `law === "registration default" && severity === "warn"` (keep its errors: `default` on a non-runsOne trigger, a non-true value, are per registration); in the whole-list pass also keep `law === "registration default"` (the `seen` set already de-duplicates repeated messages). Update the comment. Int test both at the door in `door.int.test.ts` (read its setup): (i) two registrations on the ask, one marked `default: true` → no `registration default` finding; (ii) two both marked `default: true` → an error with law `registration default` in `verdict.errors`. Use `register(coreEvents.turnOrderAsked, use('<a published slug>'), { label, default: true })` (find published slugs the file already uses).

### E. New `src/lib/server/sessions/turnOrderAsked.int.test.ts`
Set up a test DB like `src/lib/server/sessions/sessions.turnOrder.int.test.ts` (`vi.mock("$lib/server/db", …)` with `createTestDb`). Mock `runSpec` (`vi.mock("$lib/server/pipelines/runtime/runTurn", async (orig) => ({ ...(await orig()), runSpec: vi.fn(async (req) => <a minimal receipt object with runId, specId, outcome: "ok">) }))`) and record each call's `specId`, `registration.key` and `meta`. Declare a test genre in the SDK registry with `withGenreDefaults(genre("tc1b:genre/asked", { name: "Asked", family: "story", events: {} }), { registrations: [optA (default: true), optB] })` where `optA = register(coreEvents.turnOrderAsked, use(slugA), { label: "A", default: true })`, `optB = register(coreEvents.turnOrderAsked, use(slugB), { label: "B" })` over two **published** spec slugs in the test DB (query `pipeline_specs`; a registration to an unpublished spec is stale and left out). Write the two as **genre-scope** rows (`rowOfDecl(decl, { kind: "genre", genreId }, "genre")` from `registrations/rows.ts`) so the resolver sees them; the default mark comes from the declaration (A.3). Sessions: `insert(schema.sessions).values({ userId, isGroup: false, genreId: "tc1b:genre/asked" })`. Then, emitting `message-completed` through `emitSessionEvent(db, { sessionId, userId, event: sessionEvents.messageCompleted, payload: { cause: { kind: "user", userId } }, wait: true })` and `settleSessionEvents(sessionId)`:
1. **one runs** — exactly one runSpec call with a registration key on the ask (count calls whose `registration.key` is optA's or optB's key);
2. **the default** — with the column NULL, it is optA's;
3. **the stored key** — with `turn_order_option = optB.key` (write it with a direct update), it is optB's;
4. **none registered → nothing** — a session of a genre with no registration on the ask (e.g. the standard genre, or a second test genre with no defaults): no call on the ask, and the statement count of the emit equals the same emit's count for an event **not** in the asking list is not required — instead assert no runSpec call carries an ask registration key, and assert the ask was not raised (e.g. spy that no `session_changes`/plugin notify… simplest: no runSpec call whose input `event` is the ask id);
5. **a stored key that no longer exists** — `turn_order_option = "gone→nowhere"`: optA runs, and its runSpec call's `meta.turnOrderOption` is `{ via: "default", missing: "gone→nowhere" }`.
Also one pure test block for `oneToRun` in `resolve.test.ts` (stored present; stored missing → default + missing; no default and no stored → null).

## Files readable
`src/lib/server/pipelines/registrations/rows.ts`, `genreDefaults.ts`, `project.ts`, `src/lib/server/pipelines/runtime/runTurn.ts` (the `runSpec` request type, `meta`), `src/lib/server/pipelines/entities/eventMap.ts`, `src/lib/server/sessions/autoAdvance.ts`, the SDK's `sdk/src/events.ts`, `registrations.ts` in `/home/jody/github/serene-pub-sdk` (read only; never edit the SDK).

## Out of scope
`host.ts`, `db/schema.ts`, `sessions/settings.ts`, `sockets/*`, `branch.ts`, `rows.ts`, `project.ts`, `entities/eventMap.ts` (drawing the ask's edges in the event map is queued for the owner of that file — note it), the catalogue's options, Auto-advance, the stored-data pass, the settings form, removing any old name, `turnMode`.

## Stop and ask when
Raising the ask would change what an existing session does (any existing test in the Done list going red); a file outside the list must change; a new name, setting or migration is needed.

## Done means
Green, under the lock: `src/lib/server/sessions/turnOrderAsked.int.test.ts`, `src/lib/server/pipelines/registrations/resolve.test.ts`, `src/lib/server/pipelines/registrations/resolve.int.test.ts`, `src/lib/server/pipelines/registrations/door.int.test.ts`, and unchanged: `src/lib/server/sessions/sessions.turnOrder.int.test.ts`, `src/lib/server/sessions/turnOrder.write.int.test.ts`, `src/lib/server/sessions/fireTurn.int.test.ts`, `src/lib/server/sessions/autoAdvance.int.test.ts`. `tsc` 0 errors (report the count; list errors in files you did not touch, do not fix them). `npx prettier --check` on each file you edited.
