# INVENTORY: what shows while Serene Pub starts (2026-11-24)

Read-only inventory for the owner's request of 2026-11-24: "Also need to open and display a page showing current status. I.E. database upgrades, database migrations, etc in progress. Same in the tray icon menu."

## Start-up status inventory: serene-pub (read-only, 2026-11-24)

**Short answer:** the only start-up step whose progress can be seen from outside the function that runs it is the engine conversion. It has a stage variable, a page that refreshes itself, and the health state `starting`. Everything else gives no outside signal while it runs: the lock wait, the pre-migration backup, migrations and data upgrades, the seed sync, the attic restore and the start-up tasks. Each of those writes one log line when it finishes, and a browser request just hangs on `await appReady`. The tray only knows `starting / ready / recovery / failed`, and it stops polling once the start gate ends.

All paths below are relative to `/home/jody/github/serene-pub/`.

---

### 1. Start-up states on the server

**Order of a boot.**
- `db/index.ts` evaluates at module scope (`src/lib/server/db/index.ts:536-553`):
  - takes the lock (`acquireDatabaseLock`, :265-322);
  - reads and logs the shutdown marker (:546-547);
  - makes the engine decision (`decideAfterLockNow` → `applyEngineDecision`, :424-510).
- `dbReady = initialiseDatabase()` (:1128) runs these in order (:855-878):
  1. an engine conversion, if one is pending (`runEngineConversion`);
  2. `runInitialisation()` (:881-1119):
     - migration-set check (:885-898);
     - `openDatabase` (:902);
     - ledger splice, which takes its own "pre-squash-0.6" backup first (:919-947);
     - ledger repair (:950-955);
     - the version switch (:983-1025), which calls `runMigrations()` (:671-699): `backupBeforeMigrations` first (:677-683), then `runMigrationsWithUpgrades` (:685-692);
     - the meta.json version stamp (:1030-1056);
     - seed sync, only when the version changed, on a fresh install, or in dev (:1070-1118): `defaults.sync`, `syncWidgetStyles`, `convertPanelsToV2`, `syncWidgetSettings`;
  3. `writeEngineMovedNote` (:870).
- Then `appReady = runStartupTasks()` (`src/lib/server/startup/index.ts:805`) runs `startupTasks` one after another (:773-787).

**Start-up task list** (`startup/index.ts:63-706`, in order):

| Task | Flags |
|---|---|
| `attic` | critical, :75 |
| `recovery` | :94 |
| `messages` | :105 |
| `replies` | :124 |
| `spoken-pending` | :144 |
| `scene-summaries` | :168 |
| `embedding` | :194 |
| `llm-lane-widths` | :221 |
| `pipelines` | failsHealth, :244; also runs `finishAtticUpgrade`, the attic wiring, :254-259 |
| `own-books` | :285 |
| `kept-own-books` | :305 |
| `seat-members` | failsHealth + marker, :322 |
| `character-versions` | failsHealth + marker, :345 |
| `deleted-card-members` | failsHealth + marker, :371 |
| `seat-keys` | failsHealth, :398 |
| `seat-names` | :417 |
| `dc-cairns` | failsHealth + marker, :437 |
| `dc-crawl-clock` | failsHealth, :457 |
| `summaries-to-routine` | failsHealth, :477 |
| `plugins` | :489 |
| `timeline-switch` | failsHealth + marker, :505 |
| `fork-dates` | :534 |
| `components` | :550 |
| `eventMap` | :573 |
| `layout-presets` | :601 |
| `session-layouts` | :650 |
| `services` | :667 |
| `downloads` | :695 |

There is no "current task" variable. The only state kept is `startupFailures` (:748-752, filled at :783). A grep for `currentTask|startupProgress|bootStatus` finds nothing in `src`. A task skipped by its boot marker logs `[<name>] skipped: done <when> (boot marker <marker>)` (`startup/bootMarkers.ts:51-53`).

**`DatabaseState`** (`startup/index.ts:725-738`):
- Variants: `{ok:true} | {ok:false; error: DatabaseUnopenableError} | {ok:false; engine: EngineBootState}`.
- Set when `dbReady` rejects (:760-771).
- Its own comment says it is "Meaningful only after `appReady` has settled" (:733-735). There is nothing like "migrating" or "attic".

**Engine conversion states** (`db/engineConversion/state.ts`):
- `EngineBootState = latched | failed | EngineConvertingState` (:116-130).
- `EngineConvertingState` (:133-146) holds `stage`, the paths, `archive`, `keptAs`, `lowMemory` and `startedAt`.
- It lives on `globalThis` under `Symbol.for("serene-pub.engineConversion.active")`, read by `activeEngineConversion()` and written by `setActiveEngineConversion()` (:149-165).
- It is set when a conversion starts (`db/index.ts:489-502`) and at each stage through `onStage` (:771-777). It is cleared in `finally` (:795).
- The stage sequence comes from `run.ts` `begin()` → `onStage` (run.ts:162-165, :281-284), plus `"swap"` (boot.ts:261).
- Within a stage there is no finer progress: the child processes report only `done` or `failed` over IPC (`stages.ts:33`).
- `resume-swap` and `recordInterruptedAttempt` run synchronously at module scope (`db/index.ts:457-480`). Nothing can observe them.
- `failed` is kept in `engineState` and then `DatabaseState`. `latched` is dev only.

**Observability of each long step:**

| Step | Outside-visible progress? |
|---|---|
| Lock wait (`acquireDatabaseLock`, polls up to a deadline) | Log only: "Database lock released after Ns. Continuing..." (:315-318). `process.exit(1)` on refusal (:270-273). |
| Engine conversion | **Yes**: `activeEngineConversion()` stage, the page, health `starting`. Console: `describeEngineBootState` once at the start (:502). On success: "[db] Done. The database was moved to a newer database engine and everything was checked against the original. …" (:790-792). |
| Ledger-splice backup | Log after: "Database backed up before the ledger splice: …" (:938-940). |
| Pre-migration backup (`backup.ts:345-382`; one `dumpDataDir("gzip")` blob, :241, plus an optional user-files tar, :255) | No. Log after only: "Database backed up before migrating: <path> (N MB)" (backup.ts:374-380). |
| Migrations | Log before only: "Running migrations to update database schema..." (:1006) or "Versions match but migrations are pending — running them." (:996-998). Log after: "Migrations applied. Data upgrades run: …" (:693-698). |
| Data upgrades (`dataUpgrades/index.ts:273-368`), including the 0.5.3 attic stash `0095_schema_0_6_0` | Log after each: `[data-upgrade] ran ${tag}` (:363). No callback. |
| Seed sync | No log of its own, no state. |
| Attic restore (`attic/restore.ts:70-204`: one transaction, about 25 ETL and repair steps, then reconciliation) | No callback, no state. Log only on success (`startup/index.ts:80-83`): "[attic] 0.5.3 data restored in the 0.6 shape; its upgrade notes are in Admin → History once the configurations are wired". The plan confirms "the attic keeps no flags in `meta.json`" (see §6). |
| Attic wiring (`finish.ts`, inside `pipelines`) | Log after: "[attic] 0.5.3 upgrade finished: configurations wired, N turn order(s) set; the attic is gone" (`startup/index.ts:256-259`). Afterwards an admin notification, *Your 0.5.3 data was upgraded to 0.6* (docs/upgrading-from-0.5.md:17). |
| Boot passes / start-up tasks | Per-task result log lines only. Failures go to `startupFailures` once they happen. |

---

### 2. What a browser sees before the app is ready (`src/hooks.server.ts`)

- **Control routes** come first (:167-173). They never hang.
- **Engine gate before `appReady`** (:197-208, `engineGateResponse` :123-146). It checks `activeEngineConversion()` both before and after importing `startup`.
  - A **local peer** gets `renderEngineBootPage` (status 503, `Refresh: 5`; `page.ts:160-202`).
  - **Anyone else** gets `renderUnavailablePage()`: plain text `Service Unavailable`, 503 (`unopenablePage.ts:143-151`).
  - Converting page copy (`page.ts:82-104`, :53-69, :177-179):
    - title "Serene Pub — moving to a newer database engine"
    - h1 "Serene Pub is moving your pub to a newer database engine."
    - "Your current database is not being changed; a copy is being converted."
    - step line "Step N of 8: <words>." with the words "checking there is room to work", "copying the database to work on", "copying your data out", "writing down how the database is laid out", "loading your data into the new engine", "checking the copy against the original", "saving the converted copy to disk", "writing a backup in the old format"; or "Finishing: putting the converted database in place."
    - optionally "This machine has little memory for this; it may take long or stop. Nothing is changed if it stops."
    - "This page refreshes by itself every few seconds."
    - a "Where things are" list
- **`await appReady`** (:209). During the lock wait, backup, migrations, seed sync, attic and every start-up task, **every request, local or remote, hangs with no page**. When `appReady` rejects (an unrecognised boot failure, a migration or backup error, or the critical `attic` failing), `handle` throws. There is no `src/error.html` (only `src/app.html`) and no `handleError` hook, so the response is presumably SvelteKit's default 500 error (inferred, not run).
- **After `appReady`, if `DatabaseState` is not ok** (:224-282). A remote peer gets the bare 503.
  - **Engine failed** (local peer): `page.ts:106-117`, no auto-refresh.
    - title "Serene Pub — the database conversion stopped"
    - "The database engine conversion stopped."
    - "Nothing was changed; your database is exactly as it was."
    - "The conversion stopped at the **<stage>** step: <reason>." / "Serene Pub does not try again by itself."
    - "Try again starts the conversion again. Your database stays exactly as it is until a conversion has finished and been checked."
    - a **Try again** form that POSTs to `/recovery/engine-conversion` (:240-257); the 303 goes to `/`, which shows the progress page.
  - **Dev latch:** "This data folder was made by a different database engine." / "A database engine conversion in this data folder did not finish." (`page.ts:119-156`).
  - **Unopenable database:** `renderDatabaseUnopenablePage` (`unopenablePage.ts:167-226`), no auto-refresh. h1 "Serene Pub started, but the database could not be opened.", calm line "Nothing has been changed, moved or deleted.", and an **Open recovery** button. `/recovery/*` routes pass through (:261-270).
- **Local vs remote rule** (`src/lib/server/db/recoveryAccess.ts:46-87`). Only the raw TCP peer counts, never a forwarded header. Allowed: `127.0.0.0/8, ::1, 10/8, 172.16/12, 192.168/16, 169.254/16, fc00::/7, fe80::/10`. If no Node request is available, the check falls back to `getClientAddress()` only while `ADDRESS_HEADER` is unset.
- **Self-refresh:** only the converting page refreshes (`Refresh: 5`, page.ts:200). After a conversion, the self-refresh lands on `await appReady` and hangs through backup, migrations and attic.
- **Pages that do not exist today:** none for "migrations running", "backup being taken", "0.5 data being converted" (stash or attic restore), "start-up tasks running", or "waiting for the database lock". The plan says so explicitly (§6).
- **Client side:** only `ConnectionTimeoutModal.svelte` ("Connection timed out", :28-30), which is not start-up related.

---

### 3. Launcher and tray

**Server side** (`src/lib/server/launcher/`):
- **`controlRoutes.ts` has exactly two routes** (:42-46):
  - `GET /api/launcher/health` → 200 JSON `HealthBody` (:136-153): `{version, ready, state: "starting"|"ready"|"recovery"|"failed", pid, startedAt, failedTasks: string[], clients: number|null}`.
  - `POST /api/launcher/shutdown` → 202 `{ok:true}` (:328-330).
  - Every refusal is a bare 404. Checks (:118-132): loopback peer, Host in {127.0.0.1, localhost, [::1]}, no proxy headers, no Origin, Bearer token.
  - Health never awaits. `kickStartup()` starts the boot on a launcher-spawned server (:239-252).
- **`healthStateOf`** (:189-201):
  - startup module not loaded yet → `starting`
  - `appReady` pending → `starting`: this covers the lock, the **engine conversion**, backup, **migrations**, the **attic** and every task
  - `appReady` rejected → `failed`; `failedTasks` holds `startupFailures` (e.g. `["attic"]`), or `[]` for a migration or backup error
  - engine `converting` after `appReady` settled → `starting`: only reachable during a **Try again** retry, because `appReady` is not replaced until the retry finishes (`startup/index.ts:919-976`)
  - **stopped conversion (engine `failed`) → `ready`** (PG8, comment :181-188)
  - latch or unopenable → `recovery`
  - a `failsHealth` task failed → `failed`
- **`runtimeFile.ts:21-36`** is the `RuntimeRecord` the launcher reads: pid, port, host, controlUrl, openUrl, version, token, startedAt, dataDir, …
- **`stop.ts:36-84`:** a stop during start-up waits up to `MAX_STARTUP_WAIT_MS` = 5 min for `appReady` and logs "[shutdown] Stop requested (…) during startup — stopping once startup finishes." (:66).
- **`launcherEnv.ts`** is the in-app update gate only.

**Go launcher** (`launcher/`, README `launcher/README.md`):
- **Tray menu** (`launcher/internal/tray/tray.go:17-31`, :148-173):
  - Open · Open Window · Open Browser
  - Open on start · Default: Window · Default: Browser
  - View Logs · Settings
  - a disabled **status line**, initially "Starting…" (:161-162)
  - a hidden notice line (:165-167)
  - Start / Restart (hidden), Roll back now (hidden)
  - Quit
  - The tooltip is "Serene Pub — <status>" (:248). `show()` sets only the title text, Start/Restart and Roll back (:242-268).
- **Status texts** (`launcher/internal/supervisor/supervisor.go`):
  - "Starting…" (:376)
  - "Starting… (preparing your data)": the gate's `OnStarting`, fired at the first `starting` health after a TCP accept (:390). That is effectively every start, not only an upgrade.
  - "Running at <url>" (:630-635)
  - "Running in recovery mode" (:408)
  - "Serene Pub started with errors — see View Logs" (:423)
  - "Serene Pub didn't start within 60 seconds — see View Logs" (:425)
  - "Serene Pub couldn't start — see View Logs" (:380)
  - "Stopped" (:454), "Stopped unexpectedly (exit N)" (:460)
  - "Stopping…", "Will quit when the update finishes" (:613)
  - Update notices: "Updating to %s…", "Finishing update…" with **Roll back now** (`launcher/internal/update/machine.go:39,44,240,303`; supervisor.go:213-216)
- **How it gets status:** `control.Client.Health` (`launcher/internal/control/control.go:20-32, 84-101`). It polls only inside `update.Gate` (`launcher/internal/update/gate.go:110-185`, every 500 ms):
  - TCP accept must happen within 60 s;
  - `starting` is waited on with no cap;
  - `ready` → Healthy, `recovery` → Recovery, `failed` → Failed.
  - **After the gate ends there is no more health polling.** Later health calls only count `clients` (`open.go:56-69`).
  - Attaching to an existing server sets "Running at …" without checking `state` (supervisor.go:245-253; `Decide` checks only pid and health pid, `decide.go:25-40`).
- **When the client opens:**
  - Plain start: only after **Healthy**, if AUTO_OPEN_CLIENT allows it (supervisor.go:396-406). Recovery opens `/recovery` (:409-411).
  - After an update or attach: `openAfter`, with an 8 s grace for reconnecting tabs (`open.go:13, 31-75`).
  - A second launcher instance opens the client as soon as `runtime.json` names a live pid, possibly **before ready** (`launcher/cmd/serene-pub/main.go:100-108`).
  - Tray **Open** works during a start, because `openURL` falls back to `srv.Runtime()` (supervisor.go:490-499).
  - The window helper only calls `Navigate(url)`. It has no loading page of its own (`launcher/cmd/serene-pub-window/window_webview.go:28-33`).
- **Bare entrypoint** (`scripts/customize-build.js:154-183`): AUTO_OPEN_CLIENT (default 1, off in containers) opens a browser **1 s after listening, before ready**. The launcher sets AUTO_OPEN_CLIENT=0 for its child. The browser's first request is what starts the boot.

**What health and the tray say, by phase:**

| Phase | Health | Tray during a plain start | Tray during an in-app update |
|---|---|---|---|
| Engine conversion | `starting` | "Starting… (preparing your data)"; no client opened | "Finishing update…" + Roll back now |
| Migrations / backup | `starting` | same | same |
| Attic | `starting` | same | same |
| Stopped conversion | `ready` | "Running at <url>"; client auto-opens on the failure page | update **commits** (PG8) |
| Try again pressed (retry running) | `starting` again | still "Running at …" (no polling) | — |

Pressing **Roll back now** mid-conversion stops the server mid-start, bounded by the 5-minute wait in stop.ts and the launcher's Stop (≤30 s, then SIGTERM; `launcher/internal/supervisor/server.go:71-99`).

---

### 4. Android

`android/app/src/main/java/pub/serene/app/MainActivity.kt`:
- A native overlay covers the WebView: app icon, indeterminate ProgressBar, and the text "Starting Serene Pub..." (:223-229, :329-352).
- `waitForServerAndLoad` polls `GET http://localhost:3000` every 500 ms for up to 120 s. It counts the server as ready only on 200-399 (:285-326). No read timeout is set.
- When ready it loads the URL and shows the toast "Serene Pub ready!" (:291-298).
- Failure overlay: "Server startup timed out." / "The connection to Serene Pub was lost." / "Server stopped unexpectedly.", each with a **Restart** button that kills and relaunches the whole process (:355-372, :412-419).

Consequences:
- During migrations and the attic, the poll hangs on `appReady`, so "Starting Serene Pub..." stays up with no detail.
- The engine pages (converting, failed) and the unopenable page answer 503, so the WebView never shows them. After 120 s it says "Server startup timed out.", and **Restart** kills a running conversion.
- The foreground notification says "Server running" from launch (`NodeService.kt:256-258`). There is no splash in `styles.xml`.
- The launcher's control routes are not used on Android (no token; AUTO_OPEN_CLIENT=0, HOST=127.0.0.1 at `NodeService.kt:195-212`).
- Open owner question PG13 (`plans/PLAN-programme-2026-11-15.md:690`): the converter's child processes cannot start on Android (`stages.ts` ~109, `spawn(process.execPath)`).

---

### 5. Docs and NOMENCLATURE

**`docs/upgrading-from-0.5.md`:**
- :14 "Wait. The first start does two things before the first page opens: it moves your database to the newer database engine, then converts your 0.5 data. A page says "Serene Pub is moving your pub to a newer database engine." with the step it is on, and refreshes by itself. A big database (tens of thousands of messages) can take a few minutes. Leave it running."
- :22 "the page says "The database engine conversion stopped." with the step and the reason … press **Try again** on that page."
- :23 "**It won't open after the upgrade**: the data conversion stopped partway and was undone … The startup log says why."
- :27-32 "What happens on the first start": engine move, "A backup is taken.", "Your data is converted.", leftover migration records.

**`docs/install.md`:**
- :25 and :60 "…after a few seconds Serene Pub opens in its own window."
- :93 "**The tray icon appeared but nothing opened.** The first start can take a little while. Click the tray icon to open Serene Pub…"
- :94 "**The tray icon says Serene Pub stopped.** Choose **View Logs**…"
- :119 "The first start after an update can also move your database to a newer database engine, and a page with the step it is on shows while it does."

**`docs/updating.md:36`:** "The first start of a new version can take a few minutes when it has to upgrade your data. A backup is always taken before that upgrade begins. Meanwhile the tray icon says **Finishing update…** and offers **Roll back now** if you'd rather not wait."

**`docs/troubleshooting.md`:**
- :13 "**The first start after upgrading from 0.5 takes minutes**: it's converting your data. Leave it running."
- :117 the unopenable page.
- :146 "(Started from its launcher, Serene Pub opens it for you…)"
- :222 "…shows "Serene Pub is moving your pub to a newer database engine." with the step it is on. The page refreshes by itself; on this machine and your local network it also says where the original and the backup are, and anyone else sees only "Service Unavailable" until it finishes."
- :224 the "If it stops" section, with Try again.

**`docs/android.md:15`** and **`docs/install.md:76`:** the first start "takes longer while it unpacks". Nothing about status.

⚠ Docs vs code: upgrading :14 and install :119 promise the progress page. On a launcher start the client is not opened until health is `ready` (supervisor.go:396-406), so the page is only seen if the person opens a client from the tray. Nothing at all is shown for the 0.5 data conversion that follows.

**NOMENCLATURE.md:**
- §19 rows: **data upgrade** :1215, **attic** :1216, **attic restore** :1217, **attic wiring** :1218, **engine conversion** ⏳ :1223 (it names "the **converting** page … _Step N of 8_ … then _Finishing_"), **dev latch** :1224.
- Change ledger :2705: the **launcher**, **control routes** and the tray words, including status lines _Starting…_, _Starting… (preparing your data)_, _Running at <url>_, _Running in recovery mode_.
- :2706: health `failed`, `failedTasks`, `clients`, `failsHealth`.
- :4545 (2026-11-20, lane pg-4a): "Health (`/api/launcher/health`): a stopped conversion answers `ready` (PG8)…"
- **boot markers** :3916.
- No row for "start-up", "start-up task", "recovery page", "recovery mode" or "status page". "tray" at :1178 is the composer **tray item**, not the system tray.

---

### 6. Earlier plans and rulings

- `plans/PLAN-pglite-engine-upgrade-2026-11-18.md:6` (2026-11-18): "There is no attic upgrade page and the attic keeps no flags in `meta.json` (its state is in the database; it runs as a blocking start-up task while requests wait on `appReady`). … A progress page is new work, and `src/hooks.server.ts` needs a check before `await appReady` (~165) or every request hangs silently."
- Same plan :67: "**Pages before the app is ready** … follow ruling 2 of 2026-09-09 (`recoveryAccess.ts`): local peers see paths and names; everyone else gets the bare 503."
- Same plan :84, PG7 (owner, 2026-11-19): "The page has a "Try again" button; nothing retries by itself."
- Same plan :86, **PG8** (owner, 2026-11-19): "Stay on the new version showing the failure page until someone presses Try again". Also `PLAN-programme-2026-11-15.md:471`.
- `plans/briefs/BRIEF-pg-4.md:30`: "Pages (… `launcher/controlRoutes.ts` if the launcher shows start-up state) … **everyone else gets the bare 503** exactly as during any start-up." In code, remote peers hang during an ordinary start-up; there is no 503 then.
- `plans/briefs/BRIEF-pg-4b-w4b.md:32`: "The converting state reports `"starting"` (the conversion is a long start-up; the gate waits)."
- `plans/briefs/BRIEF-pg-5-w1.md:21` and `BRIEF-pg-5-w2.md:39` exclude "A progress page or progress events" from scope. `plans/REPORT-pg-5-2026-11-24.md:19,124`: a `/recovery` restore is one long request with no progress page, and Firefox gives up after 300 s.
- `plans/REPORT-pg-7-2026-11-24.md:116`: "The control routes answer `ready` even when a conversion stopped (PG8) … A launcher update gate would count a stopped conversion as healthy."
- **The request itself**, `plans/PLAN-programme-2026-11-15.md:697` (owner, 2026-11-24): "Also need to open and display a page showing current status. I.E. database upgrades, database migrations, etc in progress. Same in the tray icon menu." Next step recorded there: this inventory, then a brief with ★ proposals.
- `plans/DISCUSS-LATER.md:12-13` (2026-11-15): tray icon alpha and a launcher rebuild. Not about status.
- The desktop CONTRACT (§C1–C13, "plan resilient-exploring-tome") is cited by the launcher README, but it is not in `plans/` or `~/.claude/plans`.

---

### Summary table

| Start-up step | Progress state? | Shown in browser? | Shown in tray? |
|---|---|---|---|
| Lock wait | No (log at end) | No (request hangs) | Generic "Starting… (preparing your data)" |
| Engine conversion (stages 1–8, swap) | **Yes**, stage only, nothing within a stage | **Yes**: local peer gets the converting page, Refresh 5 s; remote gets the bare 503 | Generic "Starting… (preparing your data)" / "Finishing update…"; no client opened |
| Resume-swap / record interrupted attempt | No (synchronous at module scope) | No | No |
| Stopped conversion | Yes (`engine.kind failed`) | Yes, failure page with Try again (local) | "Running at …" (health `ready`) |
| Try-again retry | Yes (converting) | Yes, progress page | **No**, stays "Running at …" |
| Ledger splice / repair (+ its backup) | No | No (hang) | Generic |
| Pre-migration backup | No (log at end) | No (hang) | Generic / "Finishing update…" |
| Migrations + data upgrades (incl. 0095 attic stash) | No (log per anchored upgrade) | No (hang) | Generic / "Finishing update…" |
| Seed sync / widget styles / panels v2 | No | No (hang) | Generic |
| Attic restore (critical) | No | No (hang); on failure presumably a SvelteKit 500 | Generic; failure → "Serene Pub started with errors — see View Logs" |
| Attic wiring (in `pipelines`) | No | No (hang) | Generic |
| Other start-up tasks / boot passes | No (failures list only, filled after the fact) | No (hang) | Generic; failsHealth → "…started with errors…" |
| Unopenable database | Yes (`DatabaseState.error`) | Yes, unopenable page → /recovery (local) | "Running in recovery mode", opens /recovery |
| Android, any of the above | — | Native "Starting Serene Pub..."; 503 pages never shown, timeout after 120 s | n/a ("Server running" notification) |

### Gaps

1. No server-side start-up progress model. Nothing records which phase or task is running: there is no current-step variable, no event, and no record of when it started. Only the engine conversion stage and the after-the-fact `startupFailures` exist.
2. The backup, migrations, data upgrades, attic restore and attic wiring have no hooks. `backupDatabase` is one blob, `runMigrationsWithUpgrades` has no callback, and `restoreFromAttic` is one transaction with no callback. Log lines are written only after each step.
3. There is no gate before `await appReady` except the engine one (`hooks.server.ts:209`). Every request hangs silently through everything else. A remote peer hangs rather than getting the bare 503. After a conversion, the self-refreshing page also ends up hanging.
4. There is no page for migrations, the backup, the 0.5 data conversion, start-up tasks or the lock wait. Only the converting, failed, latch and unopenable pages exist.
5. Health only has `starting` for everything, and the launcher stops polling once the gate ends. The tray cannot follow a Try-again retry. Attach shows "Running" even mid-start. "Starting… (preparing your data)" shows on every start.
6. On a launcher start, the client opens only after `ready`, so nobody sees the progress page the docs promise (upgrading-from-0.5.md:14, install.md:119) unless they click Open in the tray. The second launcher instance, by contrast, opens before ready, into a hanging tab.
7. The tray menu has one disabled status-line item and no way to open a status page. There is no step count or elapsed time.
8. A stopped conversion reports `ready` (PG8). The tray says "Running at …" while the pub serves only a failure page.
9. Pressing Roll back now or Quit during a conversion stops the server mid-start (bounded by the 5-minute wait in stop.ts). Nothing on screen says this will interrupt the conversion.
10. Android treats any 503 as not ready, so it never shows the engine or recovery pages. Its Restart kills a running conversion, and its overlay has no status text beyond "Starting Serene Pub...". PG13 (the converter's child processes on Android) is still open.
11. A boot failure outside a task (migration error, failed backup, unrecognised error) gives health `failed` with `failedTasks: []`, and probably a bare SvelteKit 500 in the browser. Nothing says which step failed.
12. The docs have no single description of what a person sees during the first start. They also never mention migrations or the backup as visible phases, other than the tray's "Finishing update…".
