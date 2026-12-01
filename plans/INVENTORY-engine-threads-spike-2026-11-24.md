# INVENTORY: engine conversion stages as child processes or worker threads — measurement (2026-11-24)

For owner question PG13 ("Would it be better to do it in worker threads on all platforms so we have one lane to maintain? Or is there a big performance trade-off?"). Scratch-only; nothing in the tree changed.

**Spike: stage scripts as child processes (A) vs `worker_threads` Workers (B)**

Both paths ran the full export, schema, restore and probe sequence on the 0.5.3 fixture and returned the same facts. Memory and timing are below. Node here is v25.0.0 (the nvm one), not the Android 24.20.

**What was run**
- Stage scripts are read from `src/lib/server/db/engineConversion/children/*.mjs` as text.
- A uses the `BOOTSTRAP` from `stages.ts` copied verbatim.
- B adapts only the bootstrap:
  - Input arrives via `workerData` and the result via `parentPort`.
  - There is no stdin, IPC or `process.exit`.
- Each run extracts the fixture fresh. The restore target is outside `source`.
- Every run reported 0 restore errors and 0 failed statements, 22599 rows, and the probe opened.
- Everything ran under `flock` + `systemd-run MemoryMax=10G`, foreground.

**Left out**
- `compareVerification`.
- `sealTarget` (fsync).
- The archive stage.
- `preflightDisk` and `boot.ts` / `convertDirectory`. Only the stage sequence of `convertWorkFolder` was reproduced.
- `splitSql.ts` was copied to the scratch folder and imported from there. No repo file was touched.

**Table (all values from the logs; ms unless stated)**

| | A runs (3) | B runs (3) |
|---|---|---|
| export | 1082 / 1088 / 1079 | 1072 / 1085 / 1103 |
| schema | 906 / 905 / 908 | 794 / 817 / 836 |
| restore | 6760 / 6790 / 6855 | 6677 / 6690 / 6692 |
| probe (verify) | 494 / 497 / 474 | 225 / 220 / 220 |
| total | 9254 / 9292 / 9328 | 8773 / 8822 / 8857 |
| peak RSS per stage, MB (A: each child's VmHWM) | export 813–816, schema 973–988, restore 1096–1097, probe 815–819 | no per-stage figure; `maxRSS` is process-wide |
| peak RSS of the single process, MB (VmHWM) | n/a | 1209 / 1261 / 1204 |
| parent peak RSS, MB | 86–87 | same process as above |
| parent RSS after run, MB | 86–87 | 459 / 497 / 403 (was 84–85 at start) |
| parent RSS 5 s after finish, MB | 87 / 87 / 87 | 304 / 357 / 278 |
| longest event-loop gap beyond the 100 ms tick | 2 ms | 1 ms |

- **Time:** B was about 5% faster in total. Nearly all of that is probe (about 270 ms of process-spawn and module-load cost saved), plus about 100 ms on schema. Export and restore were the same within noise.
- **Memory:** both paths had a peak of about 1.1–1.3 GB at the heaviest stage, since the stages run one after another. B's peak was 100–160 MB above A's biggest child, because heap from earlier stages was still held.
- **Memory returned:** a finished Worker gave back only part of its memory. It held about 200–270 MB over baseline 5 s later, whereas the A parent never grew. I did not measure how long B's residue lasts.
- **Event loop:** the parent stayed responsive in both. Worker threads did not block it.
- **Both engines in one process:** the 16 and 18 engines ran in different Workers of one process without clashing.
  - In `runs.log`, B ran the 16 engine and then the 18 engine in successive Workers.
  - In `clash.mjs` (`fail.log`), two 16-engine Workers (export and schema) ran at the same time and both finished.
  - A 18-engine restore ran at the same time as a 16-engine export and both finished.
  - I did not read the engine sources for shared globals.
- **Stray output:** an "easywasi" line appeared in B's stdout. I did not trace where it comes from.

**C. Failure isolation**
1. **A, `kill -9` of the restore child about 2.5 s into the stage:** the parent saw `close` with code=null, signal=SIGKILL and no message from the child. Real `runChild` maps this to `ChildFailure("killed")`. The parent was unaffected (88 MB) and was told within 33 ms.
2. **B, restore Worker:**
   - **`worker.terminate()` at 3.5 s:** it resolved to exit code 1 within 19 ms, with no message and no error event. The parent stayed alive, and its RSS stayed at 344 MB for 3 s afterwards. A fresh restore Worker on a clean target then completed normally. I did not check that no WASM memory lingers after a terminate.
   - **`maxOldGenerationSizeMb`:**

     | Limit (MB) | What happened |
     |---|---|
     | 64, 32, 24 | The restore completed normally (about 6.8–7.1 s). The limit never triggered, because WASM memory is outside the V8 heap limit. |
     | 16, 8 | The Worker ended in 75–139 ms with `ERR_WORKER_OUT_OF_MEMORY`. The parent survived. |
     | 4 | Same error, but the exit code was 0. |
     | export at 16 | Same error after 533 ms. Parent alive. |

     The Worker is killed by the heap limit while the script is still loading. It was not killed mid-stage. No limit I tried bounded the restore's real memory use, which is mostly WASM. I never saw the whole process die.
   - **Hard WASM abort:** I did not test it. The `recovery.ts` comment says an abort is a trap that kills the runtime. Whether that stays inside a Worker was not tested.

**C(3). Things in the scripts that assume a separate process**
- `stages.ts:39–46` and `:112–121`: stdin close and `disconnect` are the "parent is gone" signal, and `process.exit(1)` follows. A Worker has no stdin or IPC, and dies with the process anyway.
- `stages.ts:59` and `:61`: `process.send` and `process.exit(0/1)` report the result. A Worker uses `postMessage` instead (as in my adaptation).
- `stages.ts:142–150`: forwards SIGTERM to the child, then re-raises it. Workers do not receive signals.
- `children/common.mjs:19`: `failPoint` calls `process.kill(process.pid, "SIGKILL")`. In a Worker this would kill the whole process. I did not run it.
- `children/common.mjs:25–31`: `exitOnTerm` registers `process.on("SIGTERM")` and calls `process.exit(143)`. In a Worker, signal handlers are not delivered, so it does nothing. `process.exit` there would end only the thread (Node documents both behaviours; I did not test them).
- `children/common.mjs:13`: `peakRssMB()` reads `process.resourceUsage().maxRSS`. In B it is process-wide (probe showed 1209 = the whole process), so per-stage peaks are not meaningful.
- `restore.mjs:46`: `process.stderr.write` works in a Worker but goes through the main thread.
- A grep of `run.ts`, `boot.ts`, `stages.ts` and `children/*.mjs` for `chdir`, `process.env`, `process.on` and `process.exit` found none beyond the lines above. There is no `chdir` and no env use.
- Two engines sharing a global: none observed. See the caveat above.

**Could not measure**
- Android Node 24.20 and its memory limits.
- Windows behaviour.
- A WASM abort inside a Worker.
- Worker residual memory beyond 5 s.
- Real `process.kill(SIGKILL)` from a Worker (it would end the whole process).
- Per-stage peak memory in B.

**What the numbers show and do not show**
- On this machine, with this fixture and Node 25, B matched or slightly beat A on speed, with no event-loop cost.
- B's costs are a higher single-process peak, about 200–270 MB held after the run, and the loss of the OS-level kill-and-reclaim that A has. `terminate()` and the heap-limit error both left the parent running, but neither caps the real memory.
- The numbers say nothing about a crash that does not come from the JS heap.
- They say nothing about low-memory mobile devices, where one process holding about 1.2 GB may behave differently from A's separately reclaimed children.
- They do not show the conversion's full end-to-end behaviour.

**Files**
- Harness: `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/spike-threads/` (`lib.mjs`, `bench.mjs`, `fail.mjs`, `clash.mjs`, `splitSql.ts`).
- Logs there: `runs.log` (B runs 1/3/5 and A runs 2/4; A run 1 was printed to the console only, so its figures here come from the console output), `fail.log`, `fail2.log`, `fail3.log`.
- The extracted work folders are deleted.
- **Repo:** I changed nothing. `git status` shows only pre-existing changes plus untracked `plans/ap-1-*.log` files that were not mine.
