# BRIEF pg-8-w2 — the restore's open-and-probe check runs in a Worker — 2026-11-24

You are a `lane-worker` in lane **pg-8** of `/home/jody/github/serene-pub`. Your supervisor wrote this brief; it is your whole contract. Another lane (st-1) and a second pg-8 worker (w1, who owns `engineConversion/stages.ts`, `run.ts`, `children/**`, `engines.ts`, `convert.int.test.ts`, `boot.int.test.ts`) edit other files at the same time: touch nothing outside **Files owned**.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

`extractAndVerify` in `src/lib/server/db/recovery.ts` (~1264–1355) opens every ordinary backup being restored in a separate `node` process (`spawn(process.execPath, ["--input-type=module", "-e", script, …])`). Android runs Node in-process and has no Node executable, so that cannot start there. Owner ruling PG13 (2026-11-24), quoted: "Worker threads on every platform, one path". The lead decided (lane correction 1) that, because the abort test passed, `extractAndVerify` moves to a `worker_threads` Worker too; its comment is rewritten to the rule; its tests are kept.

**Measured by the supervisor (scratch):** a hard engine abort inside a Worker (`RuntimeError: unreachable`, `Aborted()`, `memory access out of bounds`, `WebAssembly.Memory.grow(): Maximum memory size exceeded`; and the new engine's `Error: PGlite failed to initialize properly` on a broken `pg_control`) surfaces inside the Worker as a catchable error; the main thread's `process.exitCode` is unchanged and its event loop keeps running; a fresh Worker afterwards works. `process.exit(n)` inside a Worker ends only the Worker. `worker.terminate()` → exit code 1, no message. Eval'd Worker code can `require("node:…")` and `await import(<file:// URL of the engine's index.cjs>)`.

## Files owned (edit only these, only where stated)

- `src/lib/server/db/recovery.ts`: ONLY (a) the import lines at the top (add `import { Worker } from "node:worker_threads"`; remove `import { spawn } from "node:child_process"` if nothing else uses it — check), (b) the header paragraph **"Why a child process."** (~17–25), (c) `extractAndVerify` and its doc comment (~1264–1355), (d) the doc comment of `resolvePgliteEntry` (~1362–1370; comment words only, no code). Nothing else in that file: `convertOldArchive`, `restoreBackup`, `lastLine` and every other function stay as they are.
- `src/lib/server/db/engineConversion/engines.guard.test.ts` (the recovery rule only, see 2).
- `scripts/db-recover.entry.ts` (comment words only, see 3).
- `scripts/prune-dist.js` (comment words only, see 4).

## Files readable

`src/lib/server/db/recovery.int.test.ts` (its restore tests exercise `extractAndVerify`, e.g. ~417–445 "a backup whose lorebook entries cannot be read is refused" asserts `/lorebook_entries table cannot be read/`), `src/lib/server/db/engineConversion/engines.ts`, `scripts/prune-dist.test.ts`, `plans/briefs/BRIEF-pg-8.md`.

## What to build

### 1. `extractAndVerify` in a Worker

- Same check, same inputs, same outcomes: the Worker does `PGlite.create({ ...openOptions, dataDir: target, loadDataDir: new Blob([fs.readFileSync(archive)]) })`, `waitReady`, `select current_setting('server_version') as v` (no rows → failure "the restored database answered nothing"), then for each of `RESTORE_PROBE_TABLES` present (`to_regclass`), `select count(*) from <table>`, then `close()`.
- Eval'd CommonJS text, started with `new Worker(script, { eval: true, workerData: { entry, archive, target, openOptions: engine18OpenOptions() }, stdout: true, stderr: true, execArgv: [] })`. `entry` stays `resolvePgliteEntry()` (the parent resolves it; do not change how). Pass `openOptions` as the object `engine18OpenOptions()` returns, written literally as `openOptions: engine18OpenOptions()` in the `workerData` object (the guard test in 2 looks for that text). `RESTORE_PROBE_TABLES` may stay interpolated into the text with `JSON.stringify` as today, or go in `workerData`.
- Results by `parentPort.postMessage`: `{ ok: <server_version> }`; for an unreadable table `{ unreadable: "its <table> table cannot be read: <first line of the error message>" }` and stop; for any other thrown error `{ failed: <String(e?.message ?? e)> }`. No `process.exit` in the Worker script. In the parent: on the first message keep it and `void worker.terminate()`; settle on the `exit` event; a `new Worker` that throws, or an `error` event, rejects.
- Rejection messages (they reach the recovery log and the restore's failure text; keep them as close to today's as the Worker allows, and list each exact string in your report — the supervisor marks the changed ones ★):
  - unreadable table → `the restored database did not open: its <table> table cannot be read: <message>` (the test regex `/lorebook_entries table cannot be read/` must still match);
  - thrown error → `the restored database did not open: <lastLine(message)>` (use the existing `lastLine` helper);
  - exit with no message → `the restored database did not open (the check ended with code <code>)`.
  Keep the Worker's stdout/stderr tail (4 KiB is enough) and, on a failure, append its `lastLine` only when no message carried a reason.
- Rewrite the doc comment of `extractAndVerify` and the header paragraph "Why a child process." to the rule, e.g. heading **"Why a Worker."**: a restore is verified by opening the extracted directory with PGlite; a directory the engine cannot start on can end in a WASM abort; the open runs in a `worker_threads` Worker of its own, where an abort ends that Worker with an error the parent reads, and the engine's heap and in-memory filesystem go with the Worker, never staying in the process that serves the page explaining the failure. Rules for comments: state the rule, never history (no "no longer", "used to", "previously", "now", "was"). Keep the "Why the archive is validated as well as opened." paragraph unchanged.
- `resolvePgliteEntry` doc comment: "Where the restore's Worker imports PGlite from … a Worker runs eval'd text with no file of its own to resolve from" (words only).

### 2. `engines.guard.test.ts`

In `scanEngineOpens`, the recovery exemption today is `isRecovery && args.includes("...openOptions") && text.includes("JSON.stringify(engine18OpenOptions(")`. Change the last condition to `text.includes("openOptions: engine18OpenOptions(")`. Update its unit test if one feeds recovery text (search the file for `JSON.stringify(engine18OpenOptions` and keep one passing and one failing example). Change nothing else in the guard.

### 3. `scripts/db-recover.entry.ts`

Line ~41: "The converter's child scripts are `?raw` imports" → "The converter's stage scripts are `?raw` imports". Words only.

### 4. `scripts/prune-dist.js` (comment words only, no code, the list `PGLITE_ALIAS_LOADED` unchanged)

~412–417 "What a child process loads" → "What a stage Worker of the engine conversion loads"; ~448 "the converter's children and the old-archive restore" → "the engine conversion's stage Workers (also used by the old-archive restore)"; ~458 "`require` (the children)" → "`require` (the stage Workers and the restore's Worker)"; ~459 "a child resolves them" → "the parent resolves them for a stage Worker"; ~780 "for the converter's children and old-archive restore" → "for the engine conversion and the old-archive restore". Keep each sentence otherwise as it is. Line ~621 ("removing only the children") is about something else: leave it.

## Rules (quoted; they bind you)

- **Safety (lane, verbatim):** never open or write a data folder not made in a temp folder by a test; the old engine only ever opens a working COPY and every open goes through `engines.ts` (`engines.guard.test.ts` stays green); never start a server; never `kill -9` anything but a process a test itself started; no fixture re-recorded. Never open or write `~/.local/share/SerenePub/`. The process under `/home/jody/Serene Pub/` is the owner's installed app: never touch or signal it.
- Never run `npm install`, `npm run dev`, `npm run build`, `npm run sdk:build`, `db:migrate`, `db:generate`, `db:recover`. No migration.
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`; never `git checkout` / `restore`.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You never run `sdk:build` in this lane.)
- Edit with the Edit tool; no shell redirects into source files.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`). No other product's name in any repo file.
- Do what this brief says at the size it says. Anything else you find goes under **Noticed, not done**. Stop and ask (in your report, and stop that part) when: a name not given here is needed, a line of `recovery.ts` outside (a)–(d) must change, or the check cannot run in a Worker without changing what it does.

## Tests (foreground only; you cannot wait on background work)

Always through the shared lock and memory cap, at least one path, never piped into `head`, never `-u`:

`env -u SERENE_PUB_DATA_DIR flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-8-w2-<k>.log 2>&1"`

(Use a Bash timeout of 600000 ms.) Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-8-w2-tsc.log 2>&1` (errors in files you do not own, which w1 or st-1 may be editing: list them, do not fix them).

**Done means:** `src/lib/server/db/recovery.int.test.ts`, `src/lib/server/db/engineConversion/engines.guard.test.ts`, `scripts/prune-dist.test.ts`, `src/lib/shared/conformance/commentHistory.test.ts` green; `tsc` 0 errors in your files; `npx prettier --check` on every file you changed (prettier may not cover `.js` under scripts the same way: report what it says).

## Report (your final message)

Changed files with what changed (file:line for each item); every rejection message's exact text before and after; tests run with exact counts, durations and every failure's output; `tsc` result; any rule you broke; names you introduced; **Noticed, not done**.
