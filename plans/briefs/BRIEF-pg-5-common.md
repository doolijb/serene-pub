# Rules and design every pg-5 worker follows (written by the pg-5 supervisor; your own brief names this file and these rules bind you)

You are a `lane-worker` in lane **pg-5** (old-engine backups restore again; the kept original database folder is listed and deletable) of `/home/jody/github/serene-pub`. Another lane, **cpl-F**, is running at the same time in `src/lib/server/pipelines/`, `sessions/`, `scenes/`, `speech/`, `registrations/` and in the sibling SDK repo `../serene-pub-sdk`. You never touch those folders or the SDK. Two files are not ours and must never be touched: `src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts` and its fixture. You edit only the files your own brief owns.

## Safety rules (each has already cost data or hours)
- Never open, read or write `~/.local/share/SerenePub/` or any data folder not created in a temp folder by a test. Vitest leaves `SERENE_PUB_DATA_DIR` unset on the command line (`vitest.setup.ts` gives each file a temp one); spawned children get a temp folder.
- Never start a dev server, `npm run dev`, `npm run build` or `node build/index.js`. Never touch or signal the owner's installed app under `/home/jody/Serene Pub/` (port 3000). Never `kill -9` anything.
- Never `git stash` / `checkout` / `restore` / `add` / `commit`. Edit-tool edits only for existing files (no shell redirects, no `sed -i`, no python rewrites); new files with the Write tool. No `prettier --write` (use `npx prettier --check <file>` if you want).
- No `npm install`, no npm command that changes `node_modules`, no migration, no `db:generate`, no `sdk:build`.
- The old engine only ever opens a working COPY (opening writes to the folder). Any new open of the new engine in product code goes through the helper in `src/lib/server/db/engineConversion/engines.ts`; the guard test `engineConversion/engines.guard.test.ts` stays green (test files may use `new PGlite(` freely).
- No fixture is re-recorded. No new committed fixture above a few hundred KB: build old-format (Postgres 16) folders and archives at test time (`placePg16Small` in `scripts/fixtures/populate-pg16.ts`, or a copy of the committed `src/lib/server/db/fixtures/0.5.3/tiny/serene-pub.db.tgz` via `FIXTURES` from `src/lib/server/attic/testFixture.ts`).
- Comments state the rule, never history: the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses "no longer", "used to", "previously", "now" (as in "this now does"). No other product's name in any repo file. It is a session, never a chat.
- No raw error, id or path to a remote peer. The `/recovery` routes already answer local peers only (`guardRecovery`); keep every new page behind that guard. Views never toast (do not add a `notify`/`toaster` call); one listener per socket event family; `socket.off` always with its handler.
- If a test fails on a missing or half-written `@serene-pub/*` dist module, that is cpl-F rebuilding the SDK under the shared lock: re-run once before treating it as yours.

## Test and typecheck commands (exactly these forms; the lock is shared with the other lane, so a run may wait)
Tests (always at least one path; never `-u`; never pipe vitest into `head`; the log name starts with your worker id, `<k>` a run number):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && env -u SERENE_PUB_DATA_DIR npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-5-w<n>-<k>.log 2>&1"`
Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-5-w<n>-tsc.log 2>&1` (cpl-F is mid-change: errors in its folders are not yours; report errors only in your files).
Svelte check for one component (W2 only): `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx svelte-check --threshold error > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-5-w2-check.log 2>&1` and read only the lines for your files.
Delete only temp dirs your own tests made, by exact name; never a glob over `/tmp/serene-pub-*`.

## Verbatim from `.claude/guides/multi-agent.md`
- *"This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."*
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."*
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You never run `sdk:build` in this lane.)

## Project rules that apply
- Inside `db.transaction(async (tx) => …)` use only `tx`. No top-level `await` in `src/lib/server/db/index.ts` (you do not edit it).
- A test that opens a database or runs a conversion inside an `it` needs a long timeout: `vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 })` at the top of a conversion int file.
- Do what your brief says at the size it says. Anything else you find goes under **Noticed, not done**. Stop and ask (in your report, and stop that part) when: a name or sentence not given here is needed for something a person sees, a migration is needed, or a file outside your **Files owned** must change.

## Owner rulings that bind this lane (quoted)
- PG2 (2026-11-19): "Yes: write a backup in the old format before switching."
- PG3: "Until an administrator deletes it from Data and backups." Nothing deletes `serene-pub.db.pg16-<stamp>` by itself; Data and backups lists it with its size and a delete action.
- PG5: "Through the 0.7 releases." Old-archive restore ships in every 0.6 and 0.7 release.
- PG6: the memory preflight never refuses; the disk preflight refuses.
- Standing (2026-09-09): restore starts only on `/recovery` and in `npm run db:recover` — never in Data and backups (nothing swaps a data folder under a live handle). Nothing on the recovery side deletes anything a person did not name; a failed restore's extraction is kept as `serene-pub.db.restore-failed-<stamp>` (unchanged for new-engine archives). Members never see model plumbing or diagnostics; Data and backups is admin only.

## THE DESIGN (the contract both workers code against; do not rename anything here)

### 1. The seam (`src/lib/server/db/engineConversion/run.ts`)
New exported function `convertWorkFolder(options: WorkFolderConversionOptions): Promise<WorkFolderConversionResult>`, never throws. It runs the stages `export`, `schema`, `restore`, `verify`, `seal` — exactly the code that sits between `copy` and `archive` in today's `convertDirectory` (lines ~207–259), moved, not rewritten — on a work folder whose `source/` is already filled.
```ts
export interface WorkFolderConversionOptions {
	/** Holds `source/`, a Postgres 16 data directory that is a copy (the old engine writes to it). Gains `export/` while this runs. */
	workDir: string
	/** Must not exist; the sealed Postgres 18 directory. */
	target: string
	/** Bytes of `source/`, for the disk recheck once the export is measured. */
	sourceBytes: number
	/** Where an archive is written afterwards, for that recheck; when absent the work folder's drive is used. */
	archiveTo?: string
	onStage?: (stage: EngineConversionStage) => void
	failAt?: EngineConversionOptions["failAt"]
}
export interface WorkFolderConversionSuccess {
	ok: true
	facts: VerificationFacts
	stageMs: Partial<Record<EngineConversionStage, number>>
	peakRssMB: Partial<Record<"export" | "schema" | "restore" | "probe", number>>
	exportTextBytes: number
	/** The largest the work folder (plus the target, when outside it) grew, in bytes. */
	peakWorkingBytes: number
}
export type WorkFolderConversionResult = WorkFolderConversionSuccess | EngineConversionFailure
```
- On failure it logs `[engine conversion] failed at <stage>:` with the raw error (as today), deletes `workDir` and `target`, and returns `{ ok: false, stage, reason }` (the `EngineConversionStop` reason, else `STAGE_FAILED[stage]`).
- On success it leaves `source/` in place (the boot's `archive` stage reads it); `export/` is already gone (the verify stage deletes it).
- `convertDirectory` becomes: preflight + copy + `convertWorkFolder` + archive, with identical observable behaviour: same stage order and `onStage` calls, same `failAt` handling, same result shape and measurements, same cleanup on any failure, same log lines. When the inner call fails, `convertDirectory` returns `{ ...failure, preflight }`. The boot path (`boot.ts`, `db/index.ts`) is not edited and its tests stay green unchanged.

### 2. The restore of an old-engine archive (`src/lib/server/db/recovery.ts`, `restoreBackup`)
Order inside `restoreBackup(name, paths, options)`:
1. Name and file checks exactly as today.
2. **Refusal while a conversion record is unfinished** (before anything is written, no recovery-log line): `restoreBlockedReason(paths)` returns sentence S1 when `meta.json` `engineConversion.stage` is a string other than `"done"` (the same test as `scripts/check-db-lock.js` 135–142 and `unfinishedStage` in `engineConversion/state.ts`, which may be imported: it imports only `fs`, `path`, `record.ts` and a type). `restoreBackup` throws `new Error(S1)`. This covers `/recovery` and `npm run db:recover -- --restore` (the CLI calls `restoreBackup`).
3. `mkdirSync(staging)` as today (`serene-pub.db.restoring-<stamp>`, the collision guard).
4. `inspectArchive`, then `readArchivePgVersion`:
   - `"18"` or unreadable → today's path (`extractAndVerify` into `staging`), unchanged, including the failure path that renames `staging` to `serene-pub.db.restore-failed-<stamp>`.
   - any other number but 16 → today's refusal by direction (pg-4b-fix's sentences), unchanged.
   - **16 → the converting path.** `staging` is the conversion's work folder: `staging/source` (extracted), `staging/export` (the converter's), `staging/target` (the converted database). Steps: (a) take the long lock length (§4); (b) `extractTarGz(archive, path.join(staging, "source"))`, a failure there becomes detail S3; (c) `sourceBytes = directoryBytes(source)`; disk preflight on the extracted folder (§3), refusal detail S5; (d) `const { convertWorkFolder } = await import("./engineConversion/run")` — **dynamic, and only here** (a static import closes a cycle: `run.ts` and `stages.ts` import `../recovery`; and `stages.ts` loads the children with Vite `?raw`); call it with `workDir: staging`, `target: path.join(staging, "target")`, `sourceBytes`, `failAt: options.conversionFailAt`; a failure becomes detail S4; (e) put the lock length back (in a `finally`); (f) delete `staging/source`. The memory measurement is never a refusal (PG6); nothing else is measured.
5. On any failure of the converting path: delete `staging` entirely (the conversion's own work folder; nothing is kept, the archive itself is unchanged and is the evidence), append the failed `restore` line to `recoveryLog` (with no `to`), and throw `Restoring "<name>" failed: <detail>` as today. On a failure of the new-engine path: unchanged (the restore-failed folder is kept).
6. The swap: the folder that goes in is `staging/target` on the converting path and `staging` otherwise. Same two renames as today (live → `serene-pub.db.broken-<stamp>` when there is one; the ready folder → `serene-pub.db`), same put-back when the second rename fails. On the converting path, after the swap (or after a put-back) delete what is left of `staging`.
7. `applyCompanionMeta` and the user-file tier as today. The success `recoveryLog` line's detail gains `; converted from the older database engine first` on the converting path.

`restoreBackup` options gain one test seam: `conversionFailAt?: EngineConversionOptions["failAt"]` (type-only import from `./engineConversion/run`; `import type` is erased, so nothing is loaded).

**The record after a restore.** No restore writes `meta.json` `engineConversion`. A refused restore leaves it as it was; a finished one leaves it as it was, which is either absent or a `done` record describing this data folder's own earlier boot conversion (its `keptAs` and `archive` names are of files that conversion left). A restore's own conversion is recorded only in `recoveryLog`. `applyCompanionMeta` copies only `cryptoSecretKey` and `version` into a readable live `meta.json`; when the live `meta.json` cannot be read it writes the companion whole — that branch must drop the companion's `engineConversion` field before writing (one line; the only behaviour change to `applyCompanionMeta`).

### 3. The disk preflight on a restore
`preflightDisk` (`engineConversion/preflight.ts`, not ours) counts a working copy, the export, the target, an archive and a margin. On a restore the working copy is the extracted folder, already on disk, and no archive is written. Call `preflightDisk({ sourceBytes, workDir: staging, archiveTo: staging })` and refuse when `freeBytes < needBytes - sourceBytes` (the copy term is already spent). The refusal detail S5 is built from `needBytes - sourceBytes` and `freeBytes` with the same words and GB formatting (`(bytes / 1e9).toFixed(1)`) as `preflightDisk`'s own reason. The archive term (0.35× the database) stays in, which is conservative. Inside `convertWorkFolder` the recheck after the export runs as it does for the boot, with `archiveTo` absent (the work folder's drive).

### 4. The lock during a converting restore
The copy and seal stages are synchronous and can stall the heartbeat past the 10 s default lock length. `src/lib/server/db/lock.js` gains a registry of the heartbeats running in this process and one export:
```js
/** Sets the lock length of the heartbeat this process runs for `metaPath`, writing the lock at once. Returns the length it replaced, or null when this process runs no heartbeat for that file (the CLI: its lock is held by the check-db-lock wrapper, another process). */
export function setRunningLockLength(metaPath, ms)
```
`createLockHeartbeat`'s `start()` registers it under `path.resolve(metaPath)`; `stop()` unregisters it only if the registered one is itself. The returned `LockHeartbeat` object and every existing behaviour are unchanged. `restoreBackup`'s converting path calls `setRunningLockLength(paths.metaPath, CONVERSION_LOCK_LENGTH)` (the constant from `engineConversion/boot.ts`, loaded by the same dynamic import as `run.ts`) before the extraction, and in a `finally` puts back the length it returned (when it returned a number).

### 5. The kept original in the set-aside listing (recovery.ts)
- `export const KEPT_ORIGINAL_PREFIX = \`${DB_DIR_NAME}.pg${CONVERSION_FROM_MAJOR}-\`` (the name `engineConversion/boot.ts` gives the kept original; `CONVERSION_FROM_MAJOR` from `engineConversion/record.ts`).
- `BrokenDirEntry.kind` becomes `"broken" | "restore-failed" | "kept-original"`; `brokenDirKind` returns `"kept-original"` for that prefix, so `listBrokenDirs`, `deleteBrokenDir`, `packBrokenDir` (the download) and the `backups:list` `setAside` field all carry it with no second listing.
- `deleteBrokenDir` refuses, with sentence S2, the folder named by `meta.json` `engineConversion.keptAs` while that record's stage is a string other than `"done"` (it can be the only original: `boot.ts` 354 renames it back). Every other kept original deletes like any set-aside folder.
- The socket family `backups:` is unchanged except the `SetAsideRow.kind` union (`src/lib/shared/sockets/types.ts`, the Backups namespace only).

### 6. Helpers the surfaces call (recovery.ts)
- `export function restoreBlockedReason(paths: RecoveryPaths = recoveryPaths()): string | null` — S1 or null; never throws (an unreadable `meta.json` is null).
- `export async function backupNeedsConversion(name: string, paths: RecoveryPaths = recoveryPaths()): Promise<boolean>` — true only when the named backup's `PG_VERSION` (via `readArchivePgVersion`) is `String(CONVERSION_FROM_MAJOR)`; false for anything else, including a bad name or an unreadable file; never throws.

### 7. The CLI under tsx
`npm run db:recover` runs `scripts/db-recover.entry.ts` under `tsx`, which cannot load the converter's `?raw` child sources. Choice: `db-recover.entry.ts` registers, at the top of its body, the same `?raw` load hook `engineConversion/boot.int.test.ts` (lines 167–184) proves under tsx, through `module.register` with a `data:` URL; `stages.ts` stays byte-identical. Every other command keeps working (tested).

## Sentences and labels (★ provisional, awaiting the owner — use them exactly)
- **S1** (restore refused while a conversion is unfinished): `A database engine conversion in this data folder has not finished, so no backup can be restored over it yet. Start Serene Pub so it can finish the conversion or report what stopped it, then try again.`
- **S2** (kept original refused for delete): `"<name>" is the original database of a database engine conversion that has not finished, so it cannot be deleted yet. Start Serene Pub so it can finish the conversion or report what stopped it.`
- **S3** (detail, unpack failed): `the backup could not be unpacked (<message>)`
- **S4** (detail, a stage failed): `converting it to the newer database engine stopped at the <stage> step: <reason>`
- **S5** (detail, disk): `there is not enough free space on this drive: about <X> GB is needed and <Y> GB is free`
- **S6** (`/recovery` confirm step, one sentence, only for an old-engine backup): `This backup was made by the older database engine, so Serene Pub converts it first, which can take several minutes; this page waits until it is done.`
- **S7** (`/recovery` failure page, third paragraph, only for an old-engine backup, in place of the restore-failed sentence): `Nothing was left behind: the converted copy was deleted, and the backup file is unchanged. Try another backup, or start fresh.`
- **S8** (`/recovery` when the restore is blocked; problem page heading and paragraphs): heading `The restore cannot go ahead`, paragraphs [S1, `Nothing was changed.`]
- **S9** (CLI `--restore` confirm line, only for an old-engine backup): `  This backup was made by the older database engine, so it is converted first, which can take several minutes.`
- **L1** (the kept original's label, everywhere a kind is worded: Data tab row, `/recovery` table row, CLI `--list`): `the original database, kept when it moved to a newer database engine`
- **C1** (what deleting a kept original loses; Data tab confirm, `/recovery/delete-broken` confirm, CLI `--delete-aside` confirm): `This is your database as it was before Serene Pub moved it to a newer database engine. Without a backup file, it is the last way back to the older version of Serene Pub.`
- **P1** (Data tab "Databases set aside" card, one sentence appended to its intro): `The original database kept when Serene Pub moved to a newer database engine is listed here too, and stays until you delete it.`
- Recovery-log detail suffix (§2 step 7): `; converted from the older database engine first`
