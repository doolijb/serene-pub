# BRIEF tc-1c-w3 — the pass: four fixes, and wiring it into boot — 2026-11-19

**Edit with the Edit tool only** (Write only for a file you create). No `sed -i`, no `cat >>`, no shell redirects into source files, no python/node string replacement on files, no scripted rewrites, no `prettier --write`. The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`.)

Also: never `git checkout` / `restore` / `add`; never `kill -9`. Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" in comments). Inside `db.transaction(async (tx) => …)` use only `tx`. In `bootstrap.ts` another lane may have edits in flight: before each edit run `git diff -- src/lib/server/pipelines/boot/bootstrap.ts` and make only exact-string replacements of the lines named below.

## Context

`src/lib/server/pipelines/boot/turnControlsPass.ts` is a boot pass (read all of it first) that rewrites stored turn-control values from old shapes into new ones so that no existing session behaves differently; its design is `plans/briefs/BRIEF-tc-1c-w1.md` (read it). Its test `turnControlsPass.int.test.ts` passes 23/23. You fix four things in it and wire it into boot in place of `moveSpeakerRebinds`, which it replaces.

## Files owned (edit only these)

- `src/lib/server/pipelines/boot/turnControlsPass.ts`
- `src/lib/server/pipelines/boot/bootstrap.ts` — only the four places named in Part B.
- `src/lib/server/pipelines/boot/seed.ts` — only the removal named in Part B.
- `src/lib/server/pipelines/boot/registrySync.ts` — only Part C.
- `src/lib/server/sessions/turnControlsMapping.ts` — only the header comment (Part D).

## Part A — fixes in `turnControlsPass.ts`

A1. **A session with no genre is Story.** Line ~486 uses the literal `"core:genre/story"` and `scriptedCandidate` compares `i.row.genreId === storyGenre.id` (a null genre id is Story everywhere else: `resolveSessionSettings` uses `session.genreId ?? STANDARD_GENRE_ID`). Import `STANDARD_GENRE_ID` from `$lib/shared/sessions/standardGenre`; use `row.genreId ?? STANDARD_GENRE_ID` for the genre id in both places (keep the resolved genre id on `SessionInfo` if that is simplest), and use it in `scriptedCandidate`.

A2. **A rebind whose session is gone.** `pipeline_node_rebinds.scope_id` has no foreign key to `sessions`, so a deleted session leaves its rebind rows behind. Today such a row keeps the pass's conditional reads running on every boot and is never removed. Rule: a known-task rebind row (from R2) whose session does not exist is deleted (no session reads it: no behaviour), in one transaction of its own, counted in `rebindsDeleted`; an unknown-task (plugin) row is never deleted, as everywhere. A session whose `effectiveRegistrations` returns null is a session that does not exist: treat its rows the same.

A3. **Old rows of another genre's spec.** The values bridge and the readers read only old-key rows of the **scope's own** genre handle; a row at an old key of another handle (e.g. `…→assistant-turn-order` on a Story session or preset) is read by nothing, yet R3 selects it on every boot. Rule: such rows (non-dropped, non-registering, the same origin rules as today: any origin at session scope; `ADMIN_PRESET_ORIGINS` at preset scope, administrator-owned presets only; `admin` at genre scope) are **deleted** with the scope's other old rows, counted in `valueRowsDeleted`. Value copies stay own-handle only. A preset or a genre with no handle at all (a plugin genre) gets its old rows deleted the same way and no copies (today they are skipped and re-read every boot). A session left by rule (`left.sessions`) keeps all its rows, as today. Add an `isOldKeyOfAny(key)` helper rather than widening `isOldKey`.

A4. **Origin of the rows the pass writes.** A boot pass is not a person: the session's and the preset's new value rows and the preset's fold row carry origin `"upgrade"` (the precedent: `attic/finish.ts` ~312, `boot/sessionOverrideFold.ts` ~229; `"upgrade"` is in `ADMIN_PRESET_ORIGINS`, so the preset editor's save owns those rows). The genre's new change rows keep `"admin"` (the genre-scope change convention, `registrations/genreValues.ts` header). Replace `SESSION_ROW_ORIGIN` by one constant `UPGRADE_ORIGIN = "upgrade"` used for both.

## Part B — wiring (replaces `moveSpeakerRebinds`)

B1. `seed.ts`: delete `RebindMoveReport`, `SPEAKER_REBIND_SPECS`, `RETIRED_TURN_ORDER_SPECS` and `moveSpeakerRebinds` with its doc comment (lines ~670–821). Leave everything else in `seed.ts` as it is; afterwards check that no import in `seed.ts` became unused.
B2. `bootstrap.ts`, four exact-string replacements:
  - the import `type RebindMoveReport,` in the `from "$lib/server/pipelines/boot/seed"` import → removed; add `import type { TurnControlsPassReport } from "$lib/server/pipelines/boot/turnControlsPass"` beside it.
  - the report field (~139–144): replace the doc comment and `rebindMove?: RebindMoveReport` with a doc comment stating the rule — what the turn controls stored-data pass rewrote this boot, zero on every boot after the first apart from what it leaves by rule (`turnControlsPass.ts`) — and `turnControls?: TurnControlsPassReport`.
  - the comment line `//   moveSpeakerRebinds — pipeline_node_rebinds (seed.ts:838,844,860);` (~464) → `//   turnControlsPass — sessions, session_presets, registrations, pipeline_node_rebinds, admin_logbook (turnControlsPass.ts);` (none of those is a document table).
  - the block `// Runs after the specs, which is why …` through `report.rebindMove = await moveSpeakerRebinds(db)` (~518–526) → a comment stating the rule (after the projection, the refit and `foldSessionOverrides`, which read values through the bridge, and after the specs its rebind rows point at; idempotent: a second boot reads four statements and writes nothing) and
```ts
	const { turnControlsPass } = await import("$lib/server/pipelines/boot/turnControlsPass")
	report.turnControls = await turnControlsPass(db)
```
B3. Grep `src` for `moveSpeakerRebinds`, `RebindMoveReport`, `rebindMove`: list every remaining hit in your report (comments in other files and `seed.rebindMove.int.test.ts` are expected; do not edit them — the supervisor handles that test file).

## Part C — `registrySync.ts`: a plugin preset's old Auto-advance mapped at projection

The lead's correction (verbatim): "`pipelines/boot/registrySync.ts` (837–848 swaps, ~1062 settings) re-projects a plugin preset's `defaults` from its declaration on every boot, before the pass … old `autoAdvance` strings … in a plugin's declared defaults are mapped **at projection** in `registrySync.ts` (… same one mapping function)."

At ~1062 the projected `settings` are `settingsWithoutHonorMode(...)`. Pass the result, when it is a record, through `autoAdvanceInNewShape(settings, { runsDeclared, pinnedRuns })` from `$lib/server/sessions/turnControlsMapping` (the one mapping), keeping the input when it returns null (an extent the genre pins differently cannot be said: the old string stays and is read as before). `runsDeclared` / `pinnedRuns` come from the preset's genre (`projected.genreId` / `resolveRenamedCoreId(decl.genre)`) through the same in-memory lookups `genreLayerValues` uses (`sessions/exposure.ts` 100–109: `getGenre(genreId)` and `genreDefaultsOf(...)?.settings` from `@serene-pub/sdk`; `"autoAdvanceRuns" in (genre?.shape?.fields ?? {})`; `pinnedRuns` = the `autoAdvanceRuns` value of `genreDefaultsOf(getGenre(id))?.settings` or the genre's `settings`, plain or the wrapper's `value`). An unknown genre: `runsDeclared` false, `pinnedRuns` undefined (so only `off` maps). Rename `settingsWithoutHonorMode` to a name stating both (e.g. `projectedPresetSettings`) and update its doc comment and the inline comment at the call. Do **not** map `turnMode` or turn-order swaps here: their new shape is a default-marked registration row, projected in `registrations/project.ts` (not this lane's file); leave them as declared.

## Part D — `turnControlsMapping.ts` header

Lines 1–15: the header says the readers are ⏳ until "tc-1c's stored-data pass maps and retires the rows, and deletes this module". Rewrite those sentences to state the rule as it stands: the stored-data pass (`pipelines/boot/turnControlsPass.ts`) rewrites every old shape it can into the new ones; the readers below stay ⏳ for what it leaves by rule (a session whose reading the new shapes cannot reproduce, named in its report; a plugin preset's `turnMode` and swaps, which `registrations/project.ts` does not yet map). Keep the rest of the header.

## Out of scope

Any test file; `resolve.ts`, `values.ts`, `settingsForm.ts`, `autoAdvance.ts`; NOMENCLATURE; docs; anything not named above.

## Stop and ask when

A replacement string in `bootstrap.ts` is not found as written (another lane changed it); a fix cannot be made as written; you need another file.

## Done means

`NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — no error in your files (list any others; errors in `bindings.retrieval.ts` / `state/reading.ts` belong to another lane). Then, under the lock, in ONE run:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/pipelines/boot/turnControlsPass.int.test.ts src/lib/server/sessions/settingsWrite.guard.test.ts src/lib/shared/conformance/commentHistory.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1c-w3-1.log 2>&1"` — never pipe vitest into `head`. The comment ratchet may fail on other lanes' files (`bindings.retrieval.ts`, `state/reading.ts:354` are known): report only whether any failure names your files.

## Report

Final message: files changed (one line each), the B3 grep hits, test results with counts, anything you could not do as written.
