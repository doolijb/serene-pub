# BRIEF tc-1b — turn controls: core raises the ask, runs one registration, stores the choice — 2026-11-18

Supervisor lane. Read `.claude/guides/multi-agent.md`, `plans/briefs/BRIEF-r4-common.md`, then `plans/PLAN-turn-controls-2026-11-18.md` whole (its "Cold review corrections" rule), `plans/REPORT-tc-1a-2026-11-18.md`, NOMENCLATURE §1, §24 and the turn rows, `../serene-pub-sdk/INTEGRATING.md` §1e, §1f. Report: `plans/REPORT-tc-1b-2026-11-18.md` (if the Write tool refuses that path, return the full report in your final message).

Rulings (owner): programme row 2.3 (turn order options are pipelines registered on one built-in core event; exactly one active per session; nothing implied); TC2; TN1; plan corrections 2026-11-18.

## Step 0 (SDK, small, first; you are the only lane in the SDK while you do it)
Add the typed payload the lead settled: `core:shape/turn-order-asked@1` and `TurnOrderAskedPayload { sessionId, at, asked, cause? }` beside the `deletion-asked` precedent (`sdk/src/shapes.ts` and where that interface lives), bound to `CORE_EVENTS.turnOrderAsked`; `asked` is the id of the event that raised the ask, `cause` its `EventCause`. Tests in `sdk-tests/turnOrderAsked.test.ts`; census / surface lists where a new export must be named. Then one `npm run sdk:build` (shared lock) and `sdk:test` (only the four known failures).

## Goal (app)
- After each event that can change whose turn it is (the list the present turn-order registrations answer; one core list, the cause in the payload), the host raises `turnOrderAsked` and runs **exactly one** registration on it: the one the session stored, else the one marked `default` (`effectiveRegistrations` → `registrationsOn(db, sessionId, event)`, `pipelines/registrations/resolve.ts` ~488).
- **Nothing changes for any session yet:** no shipped genre registers on the event until tc-1d, so today's per-event turn-order registrations keep running exactly as they do. With no registration on the event the ask does nothing and costs no model call and (prove it) no extra statements per reply worth noting — run `npm run test:budgets` and report Story's and the Lair's numbers before and after.
- New nullable column `sessions.turn_order_option` (text; null = the default entry). Schema edit, then `npm run db:generate`; the migration takes the next free index (0172 unless another lane generated first — check `drizzle/meta/_journal.json` immediately before generating, and that the file holds only this column).
- The choice is written at create (`sockets/sessions.create.ts` ~1114–1150: a preset's or the create form's turn-order choice goes to the column when the genre has registrations on the event; otherwise today's path is untouched) and copied by a branch (`sessions/branch.ts` ~160–228, the explicit column list). A setter the settings form will call in tc-1g: one server function that validates the key against the session's effective registrations on the event and writes the column (no socket event yet unless one already carries session setting writes generically; tc-1g owns the form).
- `pipelines/boot/eventMapCheck.ts` knows the event. `sessions/turnOrderPush.ts` / `sockets/sessions.ts` change only if the push frame must carry the option's name (prefer not).

## Files owned
SDK: `sdk/src/shapes.ts`, the payload interface file, `sdk-tests/turnOrderAsked.test.ts`, census/surface test lists. App: `pipelines/runtime/host.ts` (the raise and the run-one only), `pipelines/runtime/host.helpers.ts`, `pipelines/runtime/sessionEvents.ts`, `pipelines/registrations/resolve.ts`, `pipelines/boot/eventMapCheck.ts`, `db/schema.ts` + the generated migration and snapshot, `sessions/settings.ts`, `sessions/turnOrderPush.ts`, `sockets/sessions.ts` (only if needed), `sockets/sessions.create.ts` (the turn-order choice only), `sessions/branch.ts` (the column), new `sessions/turnOrderAsked.int.test.ts`, a migration test in the style of `db/copiedFrom0171.int.test.ts`, NOMENCLATURE (the column's row, §25).

## Out of scope
The ready-made options and the catalogue (tc-1d); Auto-advance (tc-1e); the stored-data pass (tc-1c); the settings form (tc-1g); removing any old name; `turnMode`.

## Stop and ask when
Raising the ask would change what any existing session does; a published name beyond the two above is needed; a second migration is needed.

## Done means
New `sessions/turnOrderAsked.int.test.ts` (one runs; the default; the stored key; none registered → nothing; a stored key that no longer exists falls back to the default and says so in the run record), the migration test (a second boot changes nothing), and unchanged and green: `sessions.turnOrder.int.test.ts`, `turnOrder.write.int.test.ts`, `fireTurn.int.test.ts`, `autoAdvance.int.test.ts`; `tsc` 0; `test:budgets` reported.
