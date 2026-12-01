# PLAN (proposal, not go): a start-up status page, and the same in the tray — 2026-11-24

Owner, 2026-11-24: "Also need to open and display a page showing current status. I.E. database upgrades, database migrations, etc in progress. Same in the tray icon menu."

Inventory: `plans/INVENTORY-startup-status-2026-11-24.md`. Everything marked ★ is a proposal waiting for the owner. Nothing here is built.

## What is true today (from the inventory)

- Only the engine conversion can be seen while it runs (its stage, a page that refreshes, for local peers).
- During the lock wait, the pre-upgrade backup, migrations and data upgrades, the 0.5 data conversion (attic) and every start-up task, **every request hangs with no page**; nothing on the server records which step is running.
- The tray has one status line. It says "Starting… (preparing your data)" on every start, stops asking the server once the start ends, and says "Running at …" when a conversion stopped (health answers `ready`, PG8).
- Started from the launcher, the window opens only after `ready`, so the conversion page the docs promise is seen only if the person clicks Open in the tray.
- Android shows "Starting Serene Pub..." and treats the status pages (503) as not ready; after 120 s it says "Server startup timed out." and its Restart would interrupt a running conversion.

## Proposal

### 1. One start-up progress record on the server
A small module owned by start-up (`startup/progress.ts`, name ★): the ordered list of **start-up steps** for this start, each `pending | running | done | failed | skipped`, with when it started. Writers: `db/index.ts` and `startup/index.ts` at the step boundaries that already exist; the engine conversion's stage is read from where it lives today (one owner each, P2). No step gains finer progress than it has: a step is "running" with elapsed time; only the engine conversion has sub-steps (its 8 stages). No table, no setting, no migration; the record lives in memory and dies with the process.

Steps a person is shown (★ words; internal task names are never shown):

| Step | Shown when | Words ★ |
|---|---|---|
| lock | another Serene Pub still holds the data folder | Waiting for another Serene Pub to finish with this data folder |
| engine | a Postgres 16 folder | Moving your pub to a newer database engine (Step N of 8: …, as today) |
| backup | a version change with migrations pending | Taking a backup before updating |
| update | migrations or data upgrades pending | Updating the database for this version |
| old-data | a 0.5.3 database | Converting your 0.5 data |
| finish | always | Getting things ready (N of M) |

A start with nothing to do shows only the last step, for the second or two it takes.

### 2. One status page before the app is ready
`hooks.server.ts` answers before `await appReady` for every start-up step, not only the engine conversion: a **local peer** gets the status page (the list above with done / running / waiting, elapsed time on the running step, "This page refreshes by itself", then the app when ready); **everyone else** gets the bare 503, as ruled on 2026-09-09. The engine conversion page becomes that step's detail on the same page, with its sentences unchanged. A step that fails names the step in words and says what to do (the existing failure, unopenable and recovery pages stay as they are). Nothing hangs any more.

### 3. Health says the step; the tray shows it
`GET /api/launcher/health` gains the running step (key, words, N of M, started). `state` values are unchanged, so the update gate and PG8 behave as today. The launcher keeps asking while `starting`, and after a Try again. Tray, ★:
- status line: "Starting: updating the database" / "Starting: moving to a newer database engine (step 3 of 8)" instead of "Starting… (preparing your data)"; plain "Starting…" when only the last step runs;
- a new item **Show progress**, enabled while starting, opening the status page;
- a stopped conversion: "Needs attention: the database move stopped" with Open leading to the failure page (health stays `ready`; question ST3).

### 4. When the page opens by itself (question ST1)
★ Recommended: the launcher opens the window on the status page as soon as a long step starts (engine, backup, update, old-data, or a lock wait over a few seconds). An ordinary start opens the window when ready, as today, so nobody sees a status page flash by on every launch.

### 5. Android (question ST2)
The shell shows the status page instead of its own "Starting…" overlay once the server answers, and its 120 s timeout does not fire while a step is running; Restart during a running step warns first. This is Kotlin in `android/`, needs a device or emulator run by the owner, and depends on PG13 (on Android the conversion cannot start at all today).

### 6. Docs and names
`docs/install.md`, `docs/updating.md`, `docs/upgrading-from-0.5.md`, `docs/troubleshooting.md`: one description of what a person sees at a first start. NOMENCLATURE rows: **start-up step**, **status page** (★ names), the health field; §25 line.

## Size and order
Server record + page + health: one lane (app only). Launcher (Go, `launcher/`): one lane after it; the launcher must be rebuilt and released with the app for the tray part to reach anyone. Android: separate, after PG13.

## Principles check
P1: nothing new is automatic except opening the window on a long start (ST1), which shows its cause on the page itself. P2: start-up owns the record; the engine conversion keeps its own stage. P3: no setting. P6: charter rows in NOMENCLATURE with the lane.

## Open with the owner
ST1 (when the page opens by itself), ST2 (scope for pr-9: desktop now, Android after PG13?), ST3 (the tray line for a stopped conversion), and every ★ sentence above.
