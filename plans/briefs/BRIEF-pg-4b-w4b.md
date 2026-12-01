# BRIEF pg-4b-w4b — the progress page, Try again, the gate before the app is ready, the health state

Read `plans/briefs/BRIEF-pg-4b-common.md` first; every rule in it binds you. Worker id: `w4b`. Worker `w4a` runs at the same time on `state.ts`, `db/index.ts` and `startup/index.ts` (disjoint files). The contract between you is below; until w4a lands `retryEngineConversion` in `$lib/server/startup`, `tsc` may report that one missing export in your file — that is expected; anything else is yours.

## Where the tree is
- The app's engine is Postgres 18. A Postgres 16 data folder found at start-up is converted by itself in production (owner ruling PG4: "By itself at the first start of the new version"), and in dev only with `SERENE_PUB_DEV_ENGINE_CONVERSION=1` (PG9/PG10). While it runs, `db` is a stub and `appReady` is pending.
- `engineConversion/page.ts` (pg-4a) renders the latch, refused and failed pages with `renderRecoveryDocument` (status 503) and `escapeHtml`; `describeEngineBootState` gives the console text. `hooks.server.ts` ~161–220 serves engine pages only after `await appReady`. `launcher/controlRoutes.ts` `healthStateOf` maps states for the launcher.

## The contract (in `state.ts`, added by the supervisor; do not change)
```ts
export type EngineBootState =
  | { kind: "latched"; cause: EngineBootCause; dataDir: string; dbPath: string }
  | { kind: "failed"; stage: string; reason: string; dataDir: string; dbPath: string }
  | EngineConvertingState
export interface EngineConvertingState {
  kind: "converting"
  stage: EngineConversionStage | "swap"   // preflight, copy, export, schema, restore, verify, seal, archive, then swap
  dataDir: string; dbPath: string
  archive: string; keptAs: string        // absolute paths
  lowMemory: boolean
  startedAt: string
}
export function activeEngineConversion(): EngineConvertingState | null   // globalThis; never imports db
```
`$lib/server/startup` will export `retryEngineConversion(): Promise<{ started: boolean }>` — resolves once a new attempt has started (from the `failed` state only); the work continues in the background. The `refused` kind is being removed (w4a removes it from `state.ts`); remove its copy from `page.ts` and its cases from the tests.

## Rules (quoted from the lane)
- Pages before the app is ready (cold-review correction 6, 2026-11-19): "local peers see paths and names; everyone else gets the bare 503." Ruling 2 of 2026-09-09 (`recoveryAccess.ts`): `isRecoveryRequestAllowed(event)` decides local; LAN phones are local. The bare 503 is `renderUnavailablePage()` (body exactly `Service Unavailable\n`) — "during a conversion remote requests must be answered by that page, not left hanging."
- Correction 4 (2026-11-19): "`hooks.server.ts` reads the conversion state from `engineConversion/state.ts` (which must not import `db`) before line 164." Supervisor's addition: read it **again after** `await import("$lib/server/startup")` and before `await appReady` — the very first request is what evaluates `db/index.ts`, which only then decides to convert; without the second read that request waits on `appReady` for the whole conversion.
- PG7: "The page has a "Try again" button; nothing retries by itself." The button is offered to local peers only. Supervisor's decision: Try again runs **in the same process** (no restart): it clears the recorded failure and starts the attempt; the response is a 303 to `/`, which then shows the progress page.
- PG6: the low-memory sentence (★ provisional): "This machine has little memory for this; it may take long or stop. Nothing is changed if it stops."
- PG8 (owner, 2026-11-19): "Stay on the new version showing the failure page until someone presses Try again" — `failed` reports `"ready"` (the launcher's gate counts only `"ready"` as up and rolls everything else back; `launcher/internal/update/gate.go` ~153–170: `"starting"` is waited on with no cap, `"recovery"`/`"failed"` end the gate). The converting state reports `"starting"` (the conversion is a long start-up; the gate waits). Latched and unopenable stay `"recovery"`.
- STYLE: these standalone pages reuse the recovery pages' shell (`renderRecoveryDocument`, `button.primary`, the `<form method="post" …>` shape in `src/routes/recovery/pages.ts` ~82–84); no script; no third look. Every interpolated value through `escapeHtml`. No raw error, stack or path reaches a remote person.

## What to build
1. **`page.ts`**
   - The converting page (local peers), with exactly these sentences (★, from plan §6 where marked):
     - title `Serene Pub — moving to a newer database engine`
     - h1 `Serene Pub is moving your pub to a newer database engine.` (plan)
     - calm (strong, as the other pages do) `Your current database is not being changed; a copy is being converted.` (plan)
     - the step: `Step N of 8: <words>.` — preflight 1 `checking there is room to work`; copy 2 `copying the database to work on`; export 3 `copying your data out` (plan); schema 4 `writing down how the database is laid out`; restore 5 `loading your data into the new engine`; verify 6 `checking the copy against the original`; seal 7 `saving the converted copy to disk`; archive 8 `writing a backup in the old format`. Stage `swap`: `Finishing: putting the converted database in place.`
     - when `lowMemory`: the PG6 sentence above.
     - "Where things are": Data folder, Database, `Original, kept afterwards as` → `keptAs`, `Backup in the old format` → `archive`.
     - muted: `This page refreshes by itself every few seconds.` and the troubleshooting line the other pages carry.
     - The response carries a `Refresh: 5` header (no script, no meta tag).
   - The failed page gains, after its facts, `<h2>What to do next</h2>`, the sentence `Try again starts the conversion again. Your database stays exactly as it is until a conversion has finished and been checked.` (★) and one form: `<form method="post" action="/recovery/engine-conversion"><button class="primary" type="submit">Try again</button></form>`. Export the path as `ENGINE_TRY_AGAIN_PATH = "/recovery/engine-conversion"` (🚧★).
   - The latch page for an unfinished conversion: when the stage is `swap`, its next-step line says `finish it` instead of `deal with it` (PG10: the latch page says a conversion was interrupted and how to resume it, the switch). Nothing else in the latch copy changes; it reads the running major from `state.ts` already.
   - Remove the `refused` copy and the `OTHER_VERSION_LINE` if nothing else uses it.
   - `describeEngineBootState` handles `converting` (headline, calm, the step line, the four places, the troubleshooting line), in the same console shape.
2. **`hooks.server.ts`** (**`pgrep -af "vite dev|build/index.js"` and check each hit's cwd before EVERY edit**; a hit in this repo → stop, "blocked on a dev server"):
   - After the control-route and devtools early returns: `const { activeEngineConversion } = await import("$lib/server/db/engineConversion/state")`; if a conversion is active → local: `renderEngineBootPage(state)`, remote: `renderUnavailablePage()`; the security-header pass; return — on every path, `/recovery` included. Then `noteStartupRequested()`, the startup import, **the same check again**, then `await appReady` as today.
   - In the existing `!databaseState.ok` → engine branch (local peers only): when the state is `failed`, the method is `POST` and the path is `ENGINE_TRY_AGAIN_PATH` → `await retryEngineConversion()` (from the startup module already imported there) and answer `303` with `location: /` (whatever `started` says; log `started: false` once). Any other request in an engine state → the page as today (a `converting` state there renders the converting page). Remote peers never reach the retry (they get the bare 503 first).
   - Keep one shared helper for "local page or bare 503, then headers" if it removes duplication; no other change.
3. **`launcher/controlRoutes.ts`**: `healthStateOf` — engine `converting` → `"starting"`; `failed` → `"ready"`; anything else not ok → `"recovery"`; update its comment (drop "refused"). The `StartupModule` type already carries `engine?: { kind: string }`.
4. **Tests**
   - `engineConversion/page.test.ts`: the converting page at every stage (step number and words; swap line), the low-memory line present only when `lowMemory`, the `Refresh: 5` header, the four places escaped (a path with `<&>"` in it), no form on the converting or latch pages, the Try again form on the failed page with the exact action; the latch `finish it` / `deal with it` split; `describeEngineBootState` for converting; no refused cases.
   - `src/hooks.server.engineGate.test.ts`: with an active conversion and an `appReady` that never settles, a local GET of `/`, `/recovery` and `/api/anything` gets the converting page (the step line) and a remote one gets status 503 with body exactly `Service Unavailable\n` and no path; the first-request case (the conversion becomes active only during the startup import, `appReady` pending) still answers at once; local POST to `ENGINE_TRY_AGAIN_PATH` in the failed state calls `retryEngineConversion` once and answers 303 to `/`; a remote POST gets the bare 503 and never calls it; a local GET of that path in the failed state gets the failed page with the button; security headers on every one of these responses. Mock the startup module the way the file already does.
   - `launcher/controlRoutes.test.ts`: pin converting → `starting`, failed → `ready`, latched → `recovery`, unopenable → `recovery`; remove refused.

## Files owned
`src/lib/server/db/engineConversion/page.ts`, `src/lib/server/db/engineConversion/page.test.ts`, `src/hooks.server.ts`, `src/hooks.server.engineGate.test.ts`, `src/lib/server/launcher/controlRoutes.ts`, `src/lib/server/launcher/controlRoutes.test.ts`.

## Out of scope
`state.ts`, `db/index.ts`, `startup/index.ts` (w4a); recovery routes; NOMENCLATURE; docs (the supervisor writes those from your report).

## Stop and ask when
A sentence a person reads is needed beyond the ★ list; the gate cannot answer before `appReady` as described; a file outside Files owned must change.

## Done means
- `tsc` 0 except a missing `retryEngineConversion` export while w4a works (say so).
- Under the lock, green: `src/lib/server/db/engineConversion/page.test.ts src/hooks.server.engineGate.test.ts src/lib/server/launcher/controlRoutes.test.ts src/routes/recovery`. Report counts and each failure's output.
- `npx prettier --check` on your edited files.

## Report
Common brief's shape, plus every sentence a person reads, verbatim, and who sees it (local / remote).
