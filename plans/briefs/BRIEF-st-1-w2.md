# BRIEF st-1-w2 — the start-up status page and the request gate — 2026-11-24

Supervisor: lane st-1 (start-up status). Repo: `/home/jody/github/serene-pub` (app only). Use absolute paths; your cwd resets between shell calls.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`: the SDK is untouched.)

Also: never `prettier --write`; never `git checkout` / `restore` / `stage`; never start a server; never `kill -9` anything; never pipe vitest into `head`. You cannot wait on background work: run every command in the foreground.

## Goal

Today, while Serene Pub starts (lock wait, backup, migrations, the 0.5 data conversion, start-up tasks), every request hangs on `await appReady` in `src/hooks.server.ts` with no page; only a running engine conversion gets a page. Build: **one start-up status page** answered for every request during start-up (local peers see it; everyone else the bare 503), the engine converting page folded into it as the `engine` step's detail, and a page for a start-up that stopped.

The start-up progress record already exists: `src/lib/server/startup/progress.ts` (written by your supervisor). **Read it first, whole.** A second worker (w1) is wiring its writers into `db/index.ts` and `startup/index.ts` at the same time; you only READ the record (and drive its writers in your tests). Do not edit `progress.ts`; if its API lacks something you need, stop and say so.

## Files owned (the only files you may edit)

- new `src/lib/server/startup/statusPage.ts` and new `src/lib/server/startup/statusPage.test.ts`
- `src/hooks.server.ts`
- `src/hooks.server.engineGate.test.ts` (edit only where it asserted the old converting page, the old gate trigger, or the hang; list each edit in your report)
- new `src/hooks.server.startupGate.test.ts`
- `src/lib/server/db/engineConversion/page.ts` (the converting page moves into the status page; the failed and latch pages, their wording, and `describeEngineBootState` stay exactly as they are) and `src/lib/server/db/engineConversion/page.test.ts` (edit only the converting-page assertions: its title, h1 and refresh line, ~lines 72, 158, 164, 205)
- `src/lib/server/db/unopenablePage.ts` — the shared shell only: you may add rules to `PAGE_STYLE` (e.g. `h3`, the steps list); no new stylesheet anywhere else, no change to any existing page's markup or wording.

## Files readable

Anything. In particular: `plans/briefs/BRIEF-st-1.md` (lane brief; its corrections block rules), `src/lib/server/db/recoveryAccess.ts` (`isRecoveryRequestAllowed`), `src/lib/server/db/engineConversion/state.ts`, `src/lib/server/startup/index.ts` (read only: `appReady`, `getDatabaseState`, `retryEngineConversion`), `src/lib/server/launcher/controlRoutes.ts` (read only), `src/lib/server/utils/appDataDir.ts`, `src/lib/server/utils/androidWrapper.ts`.

## Out of scope (written down, never built)

`db/index.ts`, `startup/index.ts`, `launcher/controlRoutes.ts` (w1's); docs, NOMENCLATURE; `engineConversion/{stages,run,engines,boot,state,record}.ts`, `children/**`, `db/recovery.ts`, `db/engineConversionBoot.int.test.ts` (lane pg-8 is editing those now: never touch them); `launcher/` (Go), `android/`, `scripts/customize-build.js`; no client JavaScript on any page (the `Refresh` header is the only refresh); no new setting, no socket event.

## Rules you must keep (quoted)

- Ruling 2 of 2026-09-09 (`db/recoveryAccess.ts`): "pages before the app is ready show details only to local peers; everyone else gets the bare 503." The status page and the failure page go only to a peer `isRecoveryRequestAllowed(event)` accepts; everyone else gets `renderUnavailablePage()` (plain `Service Unavailable`).
- PG7 (owner): "nothing retries by itself." PG8 (owner, 2026-11-19): a stopped conversion stays on the failure page (`renderEngineBootPage` failed state, unchanged).
- "No raw error, id or internal task name to a person." The failure page shows no error text.
- Lane correction 5 (names, R1/R3): "**step** is already a term (NOMENCLATURE ~141: a node as placed in a pipeline) and the conversion page says "Step N of 8" of a conversion STAGE. So: the concept is **start-up step**, never the bare noun, in code and copy … on the status page the conversion's own line keeps its wording but must not sit under a label that calls the outer thing a bare "step" (the page lists what start-up is doing without numbering the outer list as "Step N")." So: identifiers say `startupStep…`, never a bare `step` for the outer concept; the page's outer list is a plain `<ul>` with no heading and no numbers.
- Lane correction 1 (Android): "when `SERENE_PUB_PLATFORM=android` … the new gate does NOT answer: requests wait exactly as today (the existing engine-conversion gate there is left exactly as it is today; do not make it better or worse). One named predicate, marked ⏳ transitional with its reason, tested."
- Lane correction 2: "The gate sits BEFORE the start-up import, and the import is started without being awaited … read the record before importing (as `convertingBefore` is read at `hooks.server.ts` 190–193); the request that finds no start in progress and no finished start STARTS the import (not awaited; its rejection handled) and is then answered from the record, so the bare entrypoint's first request (the auto-opened tab) still starts the boot." Why: `db/index.ts` has a top-level `await acquireDatabaseLock()` and, in dev and under Vitest, awaits `dbReady` at module scope, so awaiting the import hangs.
- Lane correction 3: "The hook gates on "a start is in progress" according to the RECORD, not on the first `appReady`: today, after Try again, the hook renders a stale converting snapshot and then every request hangs on the replaced `appReady`."
- STYLE-GUIDE §10: sentence case; errors say what went wrong and what to do; no filler. It is a **pub** (never "instance"/"server" in copy).
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously"…). Several existing comments in `hooks.server.ts` say "no longer" / "used to": do not add more, and if you rewrite a comment block you touch, write the rule.
- Every interpolated value goes through `escapeHtml`. Security headers (`SECURITY_HEADERS`) go on every response the gate returns.

## `src/lib/server/startup/statusPage.ts` (new)

Imports only light modules: `$lib/server/db/unopenablePage` (`renderRecoveryDocument`, `escapeHtml`), `$lib/server/db/engineConversion/page` (the converting detail below), `$lib/server/db/engineConversion/state` (types), `./progress` (types, `STARTUP_STEP_LABELS`), `$lib/server/utils/appDataDir`, `$lib/server/utils/androidWrapper`. It must open no database.

Exports (names are yours to refine within the R3 rule; say them in the report):

- `requestsWaitDuringStartup(env = process.env): boolean` — ⏳ transitional: true when `env.SERENE_PUB_PLATFORM === "android"`. Its doc comment states the reason: the Android shell counts its 120 s limit by poll passes with no read timeout, so a hanging request stops the count and it waits through any migration; a 503 every 500 ms would end in "Server startup timed out." after two minutes, and its Restart ends Node mid-migration (the PGlite WAL hazard). Expires when the Android lane teaches the shell to read the status page. Tested both ways.
- `renderStartupStatusPage({ progress, engine, now })` → `Response` (status 503, `Refresh: 5`, `cache-control: no-store` from the shell). `progress: StartupProgress | null` (from `startupProgress()`), `engine: EngineConvertingState | null` (from `activeEngineConversion()`), `now: Date`.
- `renderStartupStoppedPage({ progress, logPlace })` → `Response` (status 503, no `Refresh`). `logPlace: { kind: "file"; path: string } | { kind: "terminal" }`.
- `startupLogPlace(env = process.env)` → `{ kind: "file", path: <getAppDataDir()>/logs/server.log }` when `env.SERENE_PUB_LAUNCHER_VERSION` is set (the launcher writes the server's output there: `launcher/internal/paths/paths.go` 210–219, resolving the data folder the same way `getAppDataDir()` does), else `{ kind: "terminal" }`.

**Status page content** (ship these words; every one is ★ for the owner, so list them all in your report):

- `<title>`: `Serene Pub — starting`
- `<h1>`: `Serene Pub is starting.`
- a `<ul>` (class of your choice) with one `<li>` per step in `progress.steps`, in record order: the step's words from `STARTUP_STEP_LABELS`, then its state in words:
  - `done` → `Done`
  - `running` → `Running for <duration>` where duration is `<s> s` under a minute, `<m> min <s> s` under an hour, else `<h> h <m> min` (from `startedAt` to `now`)
  - `pending` → `Waiting`
  - `skipped` → `Not started`
  - `failed` → `Stopped`
  - `finish` with `progress` set: its words read `Getting things ready (<done> of <total>)`.
- Under the `engine` step, when that step is `running` and `engine` is non-null: the converting detail (below) inside its `<li>`.
- `<p class="muted">This page refreshes by itself.</p>`
- With `progress` null or no steps: the `<h1>` and the refresh line only.

**Stopped page content** (★, list them):

- `<title>`: `Serene Pub — start-up stopped`
- `<h1>`: `Serene Pub could not finish starting.`
- When `failedStartupStep`-equivalent (the step in `progress.steps` with state `failed`) exists: `<p><strong><label></strong> did not finish.</p>`
- The same steps list (states as above).
- `<p>Serene Pub does not try again by itself.</p>` (the sentence the engine failed page already uses)
- file: `<p>The start-up log says why: <code><path></code>. <strong>View Logs</strong> in the tray menu opens it.</p>`; terminal: `<p>The start-up log says why: it is the output of the terminal or service that started Serene Pub.</p>`

## `src/lib/server/db/engineConversion/page.ts`

- `engineConversionStageText(state)` is already exported (your supervisor renamed `stepText`); keep it.
- Add `export function renderEngineConvertingDetail(state: EngineConvertingState): string` — an HTML fragment with the converting page's sentences **unchanged in wording**: `<p class="calm"><strong>Your current database is not being changed; a copy is being converted.</strong></p>`, `<p>Step N of 8: ….</p>` (via `engineConversionStageText`), the low-memory `<p>` when `lowMemory`, `<h3>Where things are</h3>` + the `<dl>` of the four places (Data folder, Database, Original, kept afterwards as, Backup in the old format), and `<p class="muted">More in <code>docs/troubleshooting.md#the-database-engine-doesnt-match</code>.</p>`. (The heading level drops from h2 to h3 because it sits inside the steps list; the words do not change.)
- `renderEngineBootPage` keeps the failed and latched pages byte-for-byte; narrow its parameter to `Exclude<EngineBootState, EngineConvertingState>` (one page for converting: the status page). Drop the `Refresh` branch from it. `copyFor`'s converting branch stays for `describeEngineBootState` (the console text is unchanged).
- `page.test.ts`: replace the converting-page assertions (title, h1, refresh line, Refresh header) with assertions on `renderEngineConvertingDetail` (same sentences present, every value escaped). Leave every other assertion alone.

## `src/hooks.server.ts` — the gate (decided; build this)

Keep the order: form-origin check → control routes (`/api/launcher/*`) → the devtools 204 → **the start-up gate** → the existing after-`appReady` handling (database state pages, the Try again POST, the `/recovery/*` pass-through), all unchanged after the gate.

Module state: one cached start-up import (`let startupImport: Promise<typeof import("$lib/server/startup")> | null`) with a settled flag and a remembered rejection. Starting it: `noteStartupRequested()` then `import("$lib/server/startup")`, with a rejection handler attached at once (an unheld rejection kills Node).

Per request (not Android):

1. `isStartupInProgress()` (static import from the leaf `$lib/server/startup/progress` is fine: it imports nothing) → **gate response**.
2. Else, when `startupProgress()` is null and the import has not settled: start the import if it has not started (not awaited) → **gate response** (the record may still be empty: the page then shows the heading and the refresh line).
3. Else: `await` the import (it has settled or is about to: the record ended, or no pass ever began, e.g. the dev latch); a rejection → **stopped response**. If `isStartupInProgress()` became true meanwhile → gate response. `await appReady` inside a `try`; a rejection → **stopped response** (today: `handle` threw, a bare SvelteKit 500). Then the existing database-state code. Where that code would render the engine page for a `converting` engine state, render the status page instead (local) — one page for converting.

**Gate response** (start-up in progress): a peer `isRecoveryRequestAllowed` refuses → `renderUnavailablePage()` + `Retry-After: 5`. A local peer making a page request → `renderStartupStatusPage({ progress: startupProgress(), engine: activeEngineConversion(), now: new Date() })`. A local peer making any other request → `renderUnavailablePage()` + `Retry-After: 5`. "A page request" = method `GET` or `HEAD`, and the path is not under `/api/`, not under `/socket.io/`, and does not end in `/__data.json` (API, socket and SvelteKit data requests get the bare 503: the lane brief asks "API and socket requests during start-up … give them the bare 503 with `Retry-After`"; today they hang). Security headers on all.

**Stopped response** (the import or `appReady` rejected): log the error once per distinct error object (`console.error("[startup] Start-up stopped:", error)`) so the start-up log says why; then a local page request → `renderStartupStoppedPage({ progress: startupProgress(), logPlace: startupLogPlace() })`; everyone else and every non-page request → `renderUnavailablePage()` (no `Retry-After`: nothing retries by itself). Security headers on all.

**Android** (`requestsWaitDuringStartup()` true): today's path exactly — `convertingBefore` / `noteStartupRequested()` / awaited import / `convertingAfter` / `await appReady` (a rejection throws, as today). Its `engineGateResponse` serves the status page to a local peer (one page for converting) and the bare 503 to everyone else, exactly as today in status, headers and timing; say this choice in your report.

Keep the existing comment blocks accurate: rewrite the "Startup no longer blocks…" / engine-gate comment above the gate to state the rule as it stands after your change (and without "no longer").

## Tests

1. `src/lib/server/startup/statusPage.test.ts`: each state's words; durations (`12 s`, `2 min 5 s`, `1 h 3 min`); `finish` with progress; the engine detail present only under a running engine step with a converting state; empty record → heading + refresh line only; no bare "Step" in the outer list (only inside the engine detail line); every value escaped (a data folder path with `<`); `Refresh: 5`, status 503, `cache-control: no-store`; the stopped page names the failed step's words, says nothing retries by itself, shows the file path or the terminal sentence, carries no `Refresh`, and contains no error text; `requestsWaitDuringStartup` both ways; `startupLogPlace` both ways.
2. `src/hooks.server.startupGate.test.ts` (mock `$lib/server/startup` as `hooks.server.engineGate.test.ts` does; drive the record with `progress.ts` writers; reset the record and the engine state in `beforeEach`/`afterEach`): for each step (`lock`, `engine`, `backup`, `update`, `old-data`, `finish`) a local GET of `/` gets the status page with that step running, `appReady` never resolving, and the handler resolving; a remote peer gets `Service Unavailable` with `Retry-After`; local `/api/x`, `/socket.io/?EIO=4`, `/x/__data.json` and a local POST get the bare 503 with `Retry-After`; control routes still answer first (a request to `/api/launcher/health` without a token → bare 404, not the gate); **nothing hangs**: with a pass running and `appReady` = a never-settling promise, ten mixed requests all resolve (use `Promise.race` against a short timer to prove it); the first request with no record starts the import exactly once without awaiting it (count the mock's evaluations; an import that never resolves still gets an answer); after `endStartupProgress("ok")` and a resolved `appReady`, `/` reaches the app (`resolve` called); a rejected `appReady` → local stopped page naming the failed step, remote bare 503, logged once across two requests; **Try again**: database state engine failed and `appReady` resolved → POST the Try again path → 303 (the mock `retryEngineConversion` begins a pass, starts `engine`, sets a converting state) → GET `/` shows the engine detail with the CURRENT stage (change the stage between two requests and see it change: nothing stale) → engine done, backup running → update running → finish running (each a status page, `appReady` replaced by a never-settling promise meanwhile) → pass ended ok, state ok, `appReady` resolved → `/` reaches the app; **Android**: with `SERENE_PUB_PLATFORM=android` and a pass running but no conversion, the request waits on `appReady` (prove it is still pending after a short timer, then resolve `appReady` and see it reach the app); with a conversion active it gets the status page at once.
3. `src/hooks.server.engineGate.test.ts`: keep green; edit only what asserted the old trigger (the gate now reads the record: set up a running pass with a running `engine` step where the tests set a converting state), the old page's title/words, the `/api/anything` progress page (it now gets the bare 503 with `Retry-After`), and the "first request … during the startup import" test (rewrite it for the new flow: the first request starts the import and answers at once). List every edit.
4. `src/lib/server/db/engineConversion/page.test.ts`, `src/lib/shared/conformance/commentHistory.test.ts`.

**How to run tests (the shared heavy-test lock; always at least one path; one command at a time; foreground):**

```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/st-1-w2-<n>.log 2>&1"; echo exit=$?
```

Then read the log with `tail -n 60 <log>` (never pipe vitest itself). Typecheck once at the end, under the same lock: `flock <lock> bash -c "cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/st-1-w2-tsc.log 2>&1"`; report errors in YOUR files and list others separately (other lanes' in-flight files may show errors; do not fix them). `npx prettier --check` on every file you touched.

## Stop and ask when

CLAUDE.md §Decisions applies: any user-visible word beyond those given here, a new name not given here, a setting, a file outside **Files owned**, a remote peer that would need to see anything but the bare 503, or a client that cannot keep working with a 503 during start-up. Stop that part and say so.

## Done means

`statusPage.test.ts`, `hooks.server.startupGate.test.ts`, `hooks.server.engineGate.test.ts`, `page.test.ts`, `commentHistory.test.ts` green; no new tsc error in your files; prettier clean.

## Report

Write your report to `/home/jody/github/serene-pub/plans/briefs/REPORT-st-1-w2.md`: changed files; the gate's flow as built (file:line); what each kind of request gets during start-up, before and after; every user-visible sentence (★); each edit to an existing test and why; test counts and log paths; choices you made; Noticed, not done.
