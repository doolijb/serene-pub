# BRIEF tc-1d-w1 — a preset's default mark is stored (step 0) — 2026-11-18

Worker for lane `tc-1d` (supervisor: tc-1d). App repo `/home/jody/github/serene-pub` only. Report: return it as your final message (changed files, tests run with counts, anything you could not do).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` in this task.)

## Rules you work under (quoted)
- **Edit by exact-string replacement only** (the Edit tool). No scripted rewrites (sed -i, awk, python, node scripts that rewrite files), no `prettier --write`, never `git checkout` / `restore`. Other lanes have uncommitted work in these files: build on it, never revert a line you did not write.
- "Migrations are **generated** (`db:generate`). A new migration's index must exceed the highest applied or it is *silently skipped*. Never seed a row at a hardcoded id." Before `npm run db:generate`, read `drizzle/meta/_journal.json` and note the highest `idx` (0172 at brief time — re-check right before generating). If the generated file's index is not exactly highest+1, stop and report. Rename the generated file to a meaningful tag the way `0172_sessions_turn_order_option` was (check how 0172's file name and its `_journal.json` `tag` agree; keep the two in step). Exactly one migration, one column; if `db:generate` emits anything else (another table's drift), stop and report — do not hand-edit SQL.
- "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently."
- "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." It is a session, never a chat.
- Every vitest run goes through the shared lock, one heavy command at a time:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1d-w1-<n>.log 2>&1"` (always at least one path; never pipe vitest into `head`). Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — must be 0 errors at the end of your task.
- An int test that opens a DB inside an `it` needs a 60 s timeout.

## Goal
1. **Column.** `src/lib/server/db/schema.ts`, table `registrations` (~8582): add `isDefault: boolean("is_default").notNull().default(false)` beside `dropped`, with a one-line doc comment: "This layer marks the registration the one that runs by default on an event where one runs (`RegistrationDecl.default`, `RegistrationChange.default`); false says nothing." (Name chosen by the supervisor after `session_presets.is_default`; do not rename.)
2. **Generate** the migration (see the rule above); the expected name is `0173_registrations_is_default` (whatever index is next). Add `src/lib/server/db/registrationsIsDefault0173.int.test.ts` modelled exactly on `src/lib/server/db/turnOrderOption0172.int.test.ts`: migrate through 0172, insert a user, a session, and one `registrations` row (genre scope: `scope_kind 'genre'`, `scope_ref 'x:genre/y@1'`, `key 'k'`, `origin 'genre'`), migrate to the real folder, expect `is_default = false`, then a second migrate changes nothing (ledger + rows). Use the next index's tag names in the file name/describe.
3. **Comment ratchet (review addition 6):** reword tc-1b's comment at `schema.ts` ~2758 (near `turnOrderOption` on `sessions`) so it carries no history word; then run `src/lib/shared/conformance/commentHistory.test.ts` — the two other hits it reports in `pipelines/runtime/sessionEvents.ts` belong to another worker: list them, do not edit that file.
4. **`src/lib/server/pipelines/registrations/rows.ts`:** carry the mark both ways. `changeFields(row)` adds `...(row.isDefault ? { default: true as const } : {})`; `fieldColumns(d)` writes `isDefault: d.default === true` (extend its `Pick<…>` return type). So a genre row (`rowOfDecl`, origin genre — written by `registrations/project.ts`), a preset's registering row, a preset change row (`rowOfChange`) and an administrator-preset row all store it; `rowOfDrop` stores false (it passes `{}`). **A session row never carries it**: in `rowOfDecl` / `rowOfChange`, when `scope.kind === "session"` write `isDefault: false` whatever the declaration says (the session's choice is `sessions.turn_order_option`). Update the file's header if it lists columns.
5. **`src/lib/server/pipelines/registrations/presetRows.ts`:**
   - `CHANGE_FIELDS` (~48) gains `"default"` so a preset's `change { key, default: true }` from the form survives `presetChangesOf…` parsing.
   - `presetChangesRefusal` (~200–230): today it passes the door only the keys the preset touched, so a preset that touches one option on a runs-one event draws a false "none is marked default" finding. Pass the door every registration of `standing` (the merged list) whose trigger is an event on which the touched set has a registration **and** that event is flagged `runsOne` (`eventById(id)?.runsOne === true` from `@serene-pub/sdk`; check how `resolve.ts` imports `eventById`), plus the touched ones as today. Nothing else in the function changes.
6. **Tests** — new `src/lib/server/pipelines/registrations/presetDefault.int.test.ts` (copy the DB/boot setup of `src/lib/server/sessions/turnOrderAsked.int.test.ts`: `vi.mock("$lib/server/db", …createTestDb)`, `bootstrapPipelines`, a test genre with two registrations on `coreEvents.turnOrderAsked` built with `register(coreEvents.turnOrderAsked, use(slug), { label, default: true })` on the first, inserted as genre rows with `rowOfDecl`):
   (a) a preset whose changes are `{ change: [{ key: optB.key, default: true }] }` saved with `writePresetChanges` and read back with `presetChangesOfPreset` (or the module's reader) still says `default: true`;
   (b) a session on that preset: `registrationsOn(db, sessionId, ASK)` runs `optB` (the preset's mark replaced the genre's), and with `sessions.turn_order_option = optA.key` runs `optA`;
   (c) `rowOfDecl(decl with default: true, { kind: "session", sessionId }, "owner").isDefault === false`;
   (d) `presetChangesRefusal` for that preset returns null and the door is not given a false "none marked" case — assert by calling `registrationDoor` the way the function now does, or simply that a preset touching only `optB` with a `values` change and no default returns null.
   Run: the new test, `src/lib/server/db/registrationsIsDefault0173.int.test.ts`, `src/lib/server/pipelines/registrations/resolve.int.test.ts`, `src/lib/server/pipelines/registrations/door.int.test.ts`, `src/lib/server/sessions/turnOrderAsked.int.test.ts`, `src/lib/server/sessions/turnOrderOption.int.test.ts`, `src/lib/shared/conformance/commentHistory.test.ts` (expected to still fail only on the two sessionEvents.ts lines).

## Files owned
`src/lib/server/db/schema.ts` (the `registrations` column and the one comment only), the generated `drizzle/0173_*.sql`, `drizzle/meta/0173_snapshot.json`, `drizzle/meta/_journal.json` (as generated), `src/lib/server/pipelines/registrations/rows.ts`, `src/lib/server/pipelines/registrations/presetRows.ts`, new `src/lib/server/db/registrationsIsDefault0173.int.test.ts`, new `src/lib/server/pipelines/registrations/presetDefault.int.test.ts`.

## Files readable
Anything. Especially `registrations/resolve.ts` (`effectiveRegistrations`, `mergeLayers`, `oneToRun`, `registrationsOn`), `registrations/project.ts`, `registrations/door.ts`, `../serene-pub-sdk/sdk/src/registrations.ts` (`RegistrationDecl.default`, `RegistrationChange.default`, law `registration default`).

## Out of scope
`resolve.ts`, `sessionEvents.ts`, anything SDK, NOMENCLATURE (the supervisor writes it). No other column, no data pass.

## Stop and ask when
`db:generate` produces more than this column, or an index other than highest+1; a test outside the list breaks because of the column; you would need a file not owned.

## Done means
`tsc` 0; the listed tests green (commentHistory except the two sessionEvents.ts lines); `git diff --stat` touches only the owned files — paste it in your report.
