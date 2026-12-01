# REPORT st-1-w2 — start-up status page and request gate — 2026-11-24

Status question: none relayed.

## Changed files
- new `src/lib/server/startup/statusPage.ts`, `statusPage.test.ts` (21 tests)
- `src/hooks.server.ts`
- new `src/hooks.server.startupGate.test.ts` (24 tests)
- `src/hooks.server.engineGate.test.ts` (edits below)
- `src/lib/server/db/engineConversion/page.ts`, `page.test.ts`
- `src/lib/server/db/unopenablePage.ts` (PAGE_STYLE only: `h3`, `ul.startup-steps`)

Names: `requestsWaitDuringStartup`, `renderStartupStatusPage`, `renderStartupStoppedPage`, `startupLogPlace`, type `StartupLogPlace`, `renderEngineConvertingDetail`; in hooks `startupGate`, `androidStartupGate`, `startupGateResponse`, `startupStoppedResponse`, `ensureStartupImport`, `isPageRequest`, `withSecurityHeaders`.

## Gate flow as built (`src/hooks.server.ts`)
Order kept: form origin -> control routes -> devtools 204 -> `startupGate(event)` (line ~287; called ~360) -> unchanged database-state code.
- `requestsWaitDuringStartup()` true (Android): `androidStartupGate`: today's `convertingBefore` / `noteStartupRequested` / awaited import / `convertingAfter` / `await appReady` (rejection throws).
- 1. `isStartupInProgress()` -> `startupGateResponse`.
- 2. record null and import not settled -> `ensureStartupImport()` (not awaited, rejection handled at once) -> gate response.
- 3. `await ensureStartupImport()` (rejection -> `startupStoppedResponse`); in-progress now -> gate response; `await appReady` in try (rejection -> stopped response); then database-state code. A converting engine state there renders the status page.
- Remote peer or non-page request: bare 503 + `Retry-After: 5` (stopped: no Retry-After). Local page request (GET/HEAD, not `/api/`, `/socket.io/`, `*/__data.json`): the status page / stopped page. Security headers on all. Stopped error logged once per distinct error object via `console.error("[startup] Start-up stopped:", error)`.

## Before / after during start-up
- Before: every request hung on `await appReady`, except during a running conversion (local: converting page on every path and method; remote: bare 503).
- After (non-Android): local GET/HEAD page: status page (503, Refresh 5); local `/api/*`, socket, `__data.json`, any POST: bare 503 + Retry-After 5; remote anything: bare 503 + Retry-After 5. Nothing hangs. After a stop: local page -> stopped page; others bare 503. After Try again the record, not `appReady`, decides.
- Android: unchanged timing; its `engineGateResponse` now serves the status page (with the engine detail, Refresh 5) to a local peer on every path/method and bare 503 (no Retry-After) to others, exactly as before in status, headers, timing. I chose to keep that function unchanged in behaviour and only swap which page it renders.

## User-visible sentences (all ★)
Status page: title `Serene Pub — starting`; h1 `Serene Pub is starting.`; list items: step words from `STARTUP_STEP_LABELS` (bold) then ` — <state>` in a `.state` span: `Done`, `Running for 12 s` / `2 min 5 s` / `1 h 3 min`, `Waiting`, `Not started`, `Stopped`; `finish` with progress: `Getting things ready (2 of 6)`; `<p class="muted">This page refreshes by itself.</p>`. Engine detail inside the running engine item (converting sentences unchanged, heading h3 `Where things are`). If a running step has no usable `startedAt` the page says just `Running` (my addition, not in the brief).
Stopped page: title `Serene Pub — start-up stopped`; h1 `Serene Pub could not finish starting.`; `<strong><step words></strong> did not finish.`; same list; `Serene Pub does not try again by itself.`; file: `The start-up log says why: <code>path</code>. <strong>View Logs</strong> in the tray menu opens it.`; terminal: `The start-up log says why: it is the output of the terminal or service that started Serene Pub.`
The em dash separating words and state is mine.

## Edits to existing tests (and why)
`hooks.server.engineGate.test.ts`:
1. Imports `beforeAll`, progress writers.
2. The startup mock: factory now counts evaluations and runs `onStartupImport` at evaluation (the real module starts the pass when evaluated), via `hoisted.startupModule()`.
3. Added `beforeAll` (one request, wait 20 ms): the first request is answered from the record while the import runs; the database-state tests need the import settled.
4. `afterEach` ends the pass.
5. "gate while a conversion runs" `beforeEach`: `convertingPass()` (running pass, running `engine` step, converting state) in place of only a converting state (old trigger).
6. `/api/anything` split out of the local page list: now bare 503 + Retry-After 5.
7. "first request ... during the startup import" rewritten: fresh handler, first request starts the import (evaluated once) and answers at once (local status page, remote bare 503).
8. POST to Try again path while converting: now bare 503 + Retry-After (a non-page request), still no retry.
`page.test.ts`: removed case D from the page `cases` table (type narrowed); stage lines, low-memory, four-places assertions now on `renderEngineConvertingDetail`; replaced title/h1/refresh test with a detail test (calm line, h3, troubleshooting, no title/h1/refresh line) and "no page carries Refresh". Console-text tests untouched.

## Tests run
`statusPage.test.ts` + `startupGate.test.ts` + `engineGate.test.ts` + `page.test.ts` + `commentHistory.test.ts`: 5 files, 99 tests passed (`scratchpad/st-1-w2-6.log`); startupGate re-run after a type fix: 24 passed (`st-1-w2-7.log`). tsc: 0 errors (`st-1-w2-tsc.log`). Prettier clean on all touched files except `src/hooks.server.ts`, whose one warning (line ~118, `console.log(` in the updater block) is pre-existing and not mine. New files and `page.ts`/`page.test.ts`/engineGate test were formatted by writing prettier output of those files only (no `--write`).

## Choices
- Fresh module state per gate test (`vi.resetModules` + `vi.doMock`): vitest does not re-run a `vi.mock` factory after `resetModules`, so counts need `doMock`.
- Dynamic imports for statusPage/recoveryAccess in hooks (matches the file's existing style); only `progress.ts` is a static import.
- Dropped the `refreshLine` field from `page.ts`'s `Copy`; `copyFor`'s converting branch kept for `describeEngineBootState`.

## Noticed, not done
- `launcher/controlRoutes.ts` keeps its own `import("$lib/server/startup")` (`kickStartup`) separate from the hooks' cached import; both are cached by the module system, so one evaluation.
- Stale `/tmp/serene-pub-vitest-*` dirs belong to other lanes; mine opened no database.
- `hooks.server.ts` still has several "no longer"/"used to" comments outside my edit (not added to).
