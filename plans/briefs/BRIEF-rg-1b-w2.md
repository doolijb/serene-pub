# BRIEF rg-1b-w2 — routine groups at the app's door, the boot refit, and the routine log's new line kind — 2026-11-20

Worker for lane rg-1b (supervisor: rg-1b). You type; the supervisor decided the shape below. Where this brief does not say, choose the smallest change that fits the existing code's patterns and name the choice in your report. Anything that needs a name, field, finding or sentence not given here: stop that part and report it.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

The SDK (lane rg-1a) offers `routineGroupFindings(decls, groups, ctx)`, the whole-list check for routine groups. The app's registration door calls it when its caller hands it routine groups; the boot's fit re-check hands it each genre's routine groups for that genre's own registrations; and `routineLine` (the routine log's writer) learns one new kind of line for a later boot pass. With no routine group anywhere (every pub today), nothing runs that did not run before and no statement is added.

## Files owned (the only files you may edit)

- `src/lib/server/pipelines/registrations/door.ts`
- `src/lib/server/pipelines/registrations/door.int.test.ts`
- `src/lib/server/pipelines/registrations/fit.ts`
- `src/lib/server/pipelines/routines/run.ts` — `routineLine` only, see 3

Another worker edits `schema.ts`, `rows.ts`, `write.ts`, `project.ts`, new `groupRows.ts` at the same time; a later worker edits `resolve.ts`, `bootstrap.ts`. Never touch those, nor `routines/log.ts`, `shared/sockets/types.ts`, or anything in the SDK.

## Files readable

Anything. Start with: `door.ts` (whole), `door.int.test.ts` (whole), `fit.ts` (whole), `routines/run.ts` 245–320; SDK `../serene-pub-sdk/sdk/src/registrations.ts` 1076–1225 (`routineGroupFindings`: the ten laws and what triggers each), 186–215 (`RegistrationDecl.group`, `RoutineGroupDecl`), `routineGroup()` ~318–350; `../serene-pub-sdk/INTEGRATING.md` 1477–1499 (the routine groups bullet); `routines/log.ts` 95–110 (how a halted routine line is read).

## Rulings and rules you depend on (quoted)

- INTEGRATING §1i (2026-11-20): "The host's obligations: call `routineGroupFindings(effective registrations, effective routine groups, ctx)` in its whole-list pass beside `registrationFindings` (which stays per registration). It emits ten laws: the five routine group laws (`routine group`, `routine group duplicate`, `routine group member`, `routine group unknown`, `routine group empty`) and, for a group's own fields, the reused `cadence options`, `cadence clock`, `registration caps`, `registration when` and `registration label`; a host that filters findings by law must admit all ten."
- Lane brief, cold review 5: "`DoorOptions` gains an optional `groups`; the boot's whole-list check (`fit.ts`) judges each scope's registrations against that scope's effective groups … Callers that pass a single registration (`sessions/settingsForm.ts:1285`, `entities/sessionGenres.ts:1699`) pass no groups, so `routine group empty` is never raised about the groups a lone registration is not in."
- P1: a pub with no declared group pays nothing and behaves exactly as today.
- Comments state the rule, never the history (no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat.

## 1. The door (`door.ts`)

- `DoorOptions` gains `groups?: readonly RoutineGroupDecl[]` — doc: the effective routine groups the registrations stand under (`effectiveRoutineGroups`), handed in by a caller that judges a whole layer; absent for a lone registration.
- In the whole-list pass, after the existing `registrationFindings(decls, ctx)` loop: when `opts.groups` is given AND non-empty, `for (const f of routineGroupFindings(decls, opts.groups, ctx)) add(f)` — every finding it returns, unfiltered (that admits all ten laws). Absent or empty: not called at all.
- Update the header comment's list of what the door wraps by one line (routine groups, RG1–RG2).

## 2. The boot refit (`fit.ts`)

- `refitRegistrations(db, names?, docs?, genreGroups?)`: a fourth optional parameter `genreGroups?: ReadonlyMap<string, readonly RoutineGroupDecl[]>` — each genre's effective genre-scope routine groups (genre id → groups), handed in by the boot from rows it already read (a later worker wires it). Runtime callers (install, update, publish) pass none, and then nothing here changes.
- For each genre in `byGenre` whose `genreGroups.get(genreId)` is non-empty: one more `registrationDoor` call over ONLY that genre's genre-scope registering rows (`row.scopeKind === "genre"`), with `groups` set and the same `docs`; the main per-genre call stays exactly as it is (its verdicts, `perDecl`, `BREAKING_LAWS`, untouched). Of the extra call's findings, keep those not already in the main call's (same `law` + `message`), and both log each (`console.warn("[registrations] <message> — <fix>")`) and collect them on `RefitReport` as `groupFindings: Finding[]` (always present, `[]` by default). Routine group findings never make a registration broken.
- Preset and session scopes are not judged against routine groups here: say so in one comment line (their routine groups are judged where they are written).
- A genre with no routine group: no extra call, no statement.

## 3. The routine log's new line kind (`run.ts`, `routineLine` only)

`opts.kind` becomes `"skipped" | "paused" | "remarked"`. A `remarked` line is a sentence about a routine that is neither a skip nor a failure (a boot pass says what it changed). It is written exactly as the other two (one halted receipt, `meta.routine.remarked = true`). Update the doc comment by one clause. Nothing else in `run.ts` changes. (The reader in `log.ts` is out of this worker's scope.)

## Tests — additions to `door.int.test.ts` only

1. With `groups` absent, and with `groups: []`, `routineGroupFindings` is not called (spy on the SDK module export with `vi.spyOn` or `vi.mock` of `@serene-pub/sdk` keeping the actual module) and the verdict equals today's.
2. Each of the ten laws reaches `verdict.findings` when `groups` are given — one small case per law: a group that is not a routine group shape (`routine group`), two with one key (`routine group duplicate`), a member on an undeclared key (`routine group unknown`), a member restating `when` (`routine group member`), a group no routine names (`routine group empty`, warning), bad cadence options (`cadence options`), a story-clock cadence with `sessionId` of a session with no lorebook (`cadence clock`), bad caps (`registration caps`), a bad `when` (`registration when`), a bad label (`registration label`). Use `routineGroup()` / `register()` from the SDK where a valid object is needed and hand-built objects where an invalid one is.
3. A refit with `genreGroups` for a test genre whose genre-scope rows hold a member restating `when`: `report.groupFindings` holds the `routine group member` finding, the registration is not broken; a refit without `genreGroups` gives `groupFindings: []`.

## Commands

- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1b-w2-<n>.log 2>&1"`
- Run: `src/lib/server/pipelines/registrations/door.int.test.ts`, `src/lib/server/pipelines/routines`.
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — 0 errors in your files (another worker edits other files at the same time; report errors outside your files without fixing them).

## Rules

- Changes to existing files with the Edit tool only — no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (This task needs no `sdk:build`: never run it.) No SDK edit, no app build, no npm install. No git command that changes the index or working tree. Never `kill -9`.

## Report (your final message, under 400 words)

Changed files; tests run with counts and log paths; tsc result; every choice you made that this brief did not state; anything you stopped on.
