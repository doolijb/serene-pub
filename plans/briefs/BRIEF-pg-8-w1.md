# BRIEF pg-8-w1 — the conversion's stages run in worker_threads Workers — 2026-11-24

You are a `lane-worker` in lane **pg-8** of `/home/jody/github/serene-pub`. Your supervisor wrote this brief; it is your whole contract. Another lane (st-1) and a second pg-8 worker (w2) edit other files at the same time: touch nothing outside **Files owned**.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

The engine conversion's four stage scripts (`children/{export,schema,restore,probe}.mjs`, and the archive, which runs `schema.mjs` in mode `archive`) run today as child processes (`spawn(process.execPath, ["-e", BOOTSTRAP])`, job on stdin, result over IPC). Android runs Node in-process and has no Node executable, so that cannot start there. Owner ruling PG13 (2026-11-24), quoted: "Worker threads on every platform, one path". ONE path: no platform switch, no fallback to child processes; the child-process launcher is **removed**, not kept beside it.

**Measured by the supervisor before this brief (scratch, not in the tree):** a hard engine abort inside a Worker (old engine: `RuntimeError: unreachable` on a corrupted `pg_control`, `Aborted()` on corrupted WAL, `memory access out of bounds`; new engine: `Aborted()`, out-of-bounds trap, `WebAssembly.Memory.grow(): Maximum memory size exceeded`) surfaces INSIDE the Worker as a catchable error; the Worker posts its `failed` message and exits code 0; the main thread's `process.exitCode` stays unchanged; the main event loop keeps ticking; a fresh Worker afterwards works. A Worker that sets `process.exitCode = 75` exits with code 75 but does not change the main thread's exitCode. `process.exit(3)` inside a Worker ends only that Worker (exit code 3). An uncaught throw outside the stage's promise → `error` event, exit 1. `worker.terminate()` → exit code 1, no message, no error event. The Worker's eval'd code can `require("node:worker_threads")` and `await import("data:text/javascript;base64,…")`, and a data: module can import `node:` builtins and the `file://` URL of the engine's `index.cjs`.

## Files owned (edit only these)

- `src/lib/server/db/engineConversion/stages.ts`
- `src/lib/server/db/engineConversion/run.ts`
- `src/lib/server/db/engineConversion/engines.ts` (comments only)
- `src/lib/server/db/engineConversion/children/common.mjs`, `export.mjs`, `schema.mjs`, `restore.mjs`, `probe.mjs` (keep the folder name `children/`)
- `src/lib/server/db/engineConversion/convert.int.test.ts`
- `src/lib/server/db/engineConversion/boot.int.test.ts`

## Files readable

`plans/briefs/BRIEF-pg-8.md` (the lane brief; corrections block at its top), `plans/INVENTORY-engine-threads-spike-2026-11-24.md` (list C(3)), `engineConversion/boot.ts`, `record.ts`, `verify.ts`, `engines.guard.test.ts` (it scans `stages.ts` and the children: keep it green; do NOT edit it, w2 owns it), `src/lib/server/db/index.ts` 330–340 (read only), `src/lib/server/launcher/stop.ts` 85–110.

## What to build

### 1. `stages.ts`: a Worker per stage

- Replace `BOOTSTRAP` and `runChild` with a Worker runner. The bootstrap is eval'd CommonJS text:
  ```js
  const { workerData, parentPort } = require("node:worker_threads")
  const b64 = (s) => "data:text/javascript;base64," + Buffer.from(s).toString("base64")
  ;(async () => {
  	try {
  		const common = await import(b64(workerData.common))
  		const script = await import(b64(workerData.script))
  		const result = await script.default(workerData.job, common)
  		parentPort.postMessage({ type: "done", result })
  	} catch (e) {
  		parentPort.postMessage({ type: "failed", message: String(e?.stack ?? e) })
  	}
  })()
  ```
  Start it with `new Worker(BOOTSTRAP, { eval: true, workerData: { common: commonSource, script: SCRIPTS[name], job }, stdout: true, stderr: true, execArgv: [] })`. Keep the `?raw` imports exactly as they are (the built server and `tsx` both load them in the parent). Keep the 4 KiB output tail from the Worker's `stdout`/`stderr` streams, logged only on failure, as today. No stdin, IPC, `process.send` or `process.exit` in the bootstrap.
- On the `done` message: keep the result and call `void worker.terminate()` (the engine may leave handles that would keep the Worker alive). Settle on the Worker's `exit` event: a kept result resolves, whatever the exit code (an engine's quit path can set the Worker's own `process.exitCode`).
- A `new Worker(...)` that throws synchronously, or an `error` event (start failure, uncaught throw), is a failure with no result.
- **Names (implementation names, replacing names from the 2026-11-19 ledger; use exactly these):** `runChild` → `runStageWorker`; `ChildFailure` → `StageWorkerFailure` with `kind: "failed" | "exited" | "stopped"` (`killed` is removed: a Worker is never killed by a signal); `ChildName` → `StageScript`; the per-stage `onSpawn?: (c: ChildProcess) => void` test seam → `onStart?: (worker: Worker) => void`. `runStageWorker` returns `Promise<unknown>` and calls `onStart(worker)` once the Worker exists.
- **SIGTERM (lane correction 2):** while a stage Worker runs, a SIGTERM listener on `process` marks that the parent itself is stopping the Worker and calls `worker.terminate()`. Keep today's re-raise rule exactly: when that listener was the only SIGTERM listener, once the Worker has exited, `setImmediate(() => process.kill(process.pid, "SIGTERM"))`, so a host with no handler of its own still terminates. Remove the listener on settle. A Worker the parent terminated on SIGTERM fails with kind `stopped`. A Worker ended any other way (posted `failed`, uncaught error, exited without a result, terminated by anyone else such as a test) keeps today's reasons.
- **Reasons (what `runStageChild`, renamed `runStageInWorker` or kept, turns a `StageWorkerFailure` into):** kind `stopped` → `EngineConversionStop("Serene Pub was stopped while this step was running.")` (★ copy, provisional: use exactly this sentence). Kinds `failed` and `exited` → `FAILED_REASON[label]`, unchanged. Remove `KILLED_LABEL` and the "process was killed" reasons. The internal message strings of `StageWorkerFailure` (server log only) name the stage, e.g. `the export stage reported an error`, `the export stage ended without a result (code 1)`, `the export stage was stopped`.
- **Memory (lane correction 5):** remove every per-stage `peakRssMB`: from `ExportStageResult`, `schemaStage`'s return (it returns `Promise<void>`), `RestoreStageResult` (delete the type; `restoreStage` returns `Promise<RestoreReport>`), `verifyStage` (returns `Promise<void>`; delete `probePeakRssMB`), `archiveStage` (returns `{ companion }`). A Worker shares the process's memory, so a per-stage peak cannot be measured.
- Comments state the rule, not the history (see Rules). Rewrite the doc comments of the runner, `BOOTSTRAP` and `verifyStage` to say what is so.

### 2. `run.ts`

- Replace the `peakRssMB` maps in `EngineConversionSuccess.measurements` and `WorkFolderConversionSuccess` by ONE number `processPeakRssMB: number`, taken by the parent at the end of the run as `Math.round(process.resourceUsage().maxRSS / 1024)`, with a doc comment that says exactly what it is: the largest resident memory the whole process reached up to the end of the conversion, which includes everything the process did before it. `convertDirectory` takes its own reading after the archive stage (do not copy `convertWorkFolder`'s).
- Rename the private type `ChildPoint` → `StagePoint`; update the `failAt` doc comment ("a point inside a stage: the stage's Worker ends itself").

### 3. `children/*.mjs`

- `common.mjs`: delete `peakRssMB`, `exitOnTerm` and `yieldNow` (it existed so a child noticed a closed stdin; `terminate()` interrupts a Worker without it). `failPoint`: when `job.failAt` names the point, end the **Worker**, never the process: `import { isMainThread } from "node:worker_threads"` at the top; if `isMainThread`, throw `new Error("failPoint runs only inside a stage Worker")`; else `process.exit(1)` (ends only the Worker thread) then `await new Promise(() => {})`. Update the header comment: the parent passes the file's source to every stage Worker as text, so it imports nothing but `node:` builtins. Update the doc comment of `failPoint` (the parent sees a Worker that ended without a result).
- `export.mjs`, `schema.mjs`, `restore.mjs`, `probe.mjs`: drop the uses of `peakRssMB`, `exitOnTerm`, `yieldNow` (remove the `await yieldNow()` lines; nothing else in the loops changes); drop `peakRssMB` from every returned object; header comments say "stage" / "Worker", not "child". Change nothing else a stage does (same inputs, same results otherwise, same `failPoint` names and places). Keep `job.openOptions` in `new PGlite(job.target, job.openOptions)` exactly (the guard test reads it).

### 4. `engines.ts` (comments only)

`resolveEngineEntry`'s doc comment: the URL a stage Worker imports an entry from; resolved by the parent, which is inside the app's module graph; a stage Worker runs eval'd text with no file of its own to resolve from. `engine18OpenOptions`: "a parent can hand it to a stage Worker". Change no code: the Worker must keep loading the same `index.cjs` / `pg_dump.cjs` files the parent resolves with `createRequire().resolve` (the bundle's prune list depends on it).

### 5. `convert.int.test.ts`

- **Retire** the two child-only tests "rule 3: closing the export child's stdin…" and "rule 3: a SIGTERM to the export child ends it with code 143…" (lane correction 2 allows it). Replace them with these tests (same file, same style, each with a timeout like its neighbours):
  - **A Worker terminated mid-stage by anyone but the parent's SIGTERM**: `exportStage({ workDir, onStart: (w) => (worker = w) })` on a filled work folder; wait for the first `.copy` file in `export/data` (as the retired test did); `await worker.terminate()`; the stage rejects with an `EngineConversionStop` whose `reason` is `"the old database engine could not read the copy"`; no `manifest.json`.
  - **SIGTERM while a stage runs ends the conversion as a failure with the true reason**: add a no-op `process.on("SIGTERM", noop)` listener first (so the runner's listener is not the only one and nothing re-raises a real signal in the test process; remove it in `finally`); start `convertDirectory` on a fresh case with `onStage`; once the stage is `export` and the first `.copy` file exists under `workDir/export/data`, `process.emit("SIGTERM")`; expect `ok: false`, `stage: "export"`, `reason: "Serene Pub was stopped while this step was running."`, every path of the case gone (as the failure table checks), the original's `dirHash` unchanged, `process.listenerCount("SIGTERM")` back to what it was before the test, and `process.exitCode` unchanged.
  - **A hard engine abort inside the stage Worker (the lane's abort test, made permanent)**: copy the small fixture to a work folder's `source/`, overwrite the first 64 KiB of every file in `source/pg_wal/` (not sub-folders) with a constant byte, run `convertWorkFolder` (or `exportStage` and catch); expect a failure at `export` with reason `"the old database engine could not read the copy"`, `process.exitCode` the same before and after, and the test's own `setInterval(…, 50)` ticked during the run (the main thread kept running). If on the first run the engine does not abort but opens (WAL replay may not be needed), report what it did instead and keep the assertion on a plain failure; do not invent another corruption without saying so.
- **Event loop (lane item 3d)**: in the `convertDirectory` success `beforeAll`, run a `setInterval(…, 50)` and record the longest gap between ticks during the conversion; add an assertion in the first `it` that it is under 2000 ms, and log the measured value in the existing `console.log` JSON. Assert `success.measurements.processPeakRssMB > 0`.
- Leave every other assertion as it is (never weaken one). The failure table (`failAt` per stage and per point) must stay green with the Worker fail points.

### 6. `boot.int.test.ts`

- Comments: line ~167 "the converter's child scripts" → "the converter's stage scripts"; line ~267 → "The test's own child process (the conversion's stages run in Workers inside it), killed as a group." Keep the test and its `groupAlive` check exactly (it is lane item 3(b)).
- Add one test beside the `failAt` table: `convertAtBoot` on a fresh case with a no-op SIGTERM listener installed (removed in `finally`) and `process.emit("SIGTERM")` once the `onStage` callback has seen `export` and the first `.copy` file exists in the working folder's `export/data` (find the working folder with the file's existing helpers). Expect `out.ok === false`, the record's `failure.stage === "export"`, `failure.reason === "Serene Pub was stopped while this step was running."`, `out.reason` equal to it, the original's hashes unchanged, no working folder, empty `backups/`. If `convertAtBoot` takes no `onStage`, poll the work folder instead; do not edit `boot.ts` (not yours; stop and report if it cannot be tested without).

## Rules (quoted; they bind you)

- **Safety (lane, verbatim):** never open or write a data folder not made in a temp folder by a test; the old engine only ever opens a working COPY and every open goes through `engines.ts`; never start a server; never `kill -9` anything but a process a test itself started; no fixture re-recorded. Never open or write `~/.local/share/SerenePub/`. The process under `/home/jody/Serene Pub/` is the owner's installed app: never touch or signal it.
- Never run `npm install`, `npm run dev`, `npm run build`, `npm run sdk:build`, `db:migrate`, `db:generate`. No migration.
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`; never `git checkout` / `restore`.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You never run `sdk:build` in this lane.)
- Edit with the Edit tool (new files with Write); no shell redirects into source files.
- Comments state the rule, never history: the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses "no longer", "used to", "previously", "now" (as in "this now does"). No other product's name in any repo file. It is a session, never a chat.
- A reason shown to a person is plain words: no stack, no path, no newline (the failure table asserts it).
- Do what this brief says at the size it says. Anything else you find goes under **Noticed, not done**. Stop and ask (in your report, and stop that part) when: a name not given here is needed, a file outside **Files owned** must change, or a stage cannot run in a Worker without changing what it does.

## Tests (foreground only; you cannot wait on background work)

Always through the shared lock and memory cap, at least one path, never piped into `head`, never `-u`:

`env -u SERENE_PUB_DATA_DIR flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-8-w1-<k>.log 2>&1"`

(Use a Bash timeout of 600000 ms.) Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-8-w1-tsc.log 2>&1` (errors in files you do not own that w2 or st-1 are editing: list them, do not fix them).

**Done means:** `src/lib/server/db/engineConversion/convert.int.test.ts`, `src/lib/server/db/engineConversion/boot.int.test.ts`, `src/lib/server/db/engineConversion/engines.guard.test.ts`, `src/lib/shared/conformance/commentHistory.test.ts` green; `tsc` 0 errors in your files; `npx prettier --check` on every file you changed.

## Report (your final message)

Changed files with what changed (file:line for each item); tests run with exact counts, durations and every failure's output; `tsc` result; the measured longest event-loop gap and `processPeakRssMB` of the small-fixture run; what the WAL-corruption test observed; any rule you broke; names you introduced; **Noticed, not done**.
