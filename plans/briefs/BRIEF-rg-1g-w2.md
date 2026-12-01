# BRIEF rg-1g-w2 — app: the Runs widget's read stops leaving out routine lines and maps their kind; `runsOnly` removed; a guest's rerun verdict pinned (2026-11-20)

Worker brief from the rg-1g supervisor. App repo: `/home/jody/github/serene-pub`. The SDK side is built (`SessionRunV1.routineKind?: 'skipped' | 'paused' | 'remarked'`, published from `@serene-pub/sdk`).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Owner ruling RGN9 (2026-11-20): "Show them in the widget, named (skipped, paused, note), by adding one field to the published shape". The admin-only Runs widget lists a routine's skip, pause and note again (named by the widget); `runsOnly` (the filter that hid them, one caller) is removed everywhere.

## Build (exactly this)
1. `src/lib/client/components/sessionPage/requests/sessionRuns.ts`:
   - `answerSessionRuns` (~102): `deps.read({ sessionId: deps.sessionId, limit })` — no `runsOnly`.
   - `sessionRunOf` (~34): map the server row's `routineKind` (type `SdkRoutineLogEntryV1["kind"] | null | undefined`: `ran` · `skipped` · `paused` · `failed` · `stopped` · `remarked`): `skipped`, `paused`, `remarked` → the returned object carries `routineKind` with that value; anything else (`ran`, `failed`, `stopped`, null, absent) → the key is ABSENT (conditional spread, never `routineKind: undefined`). Put it after `haltReason`. A small local helper is fine; type its result as `SessionRunV1["routineKind"]`.
   - Update the file's header comment only if it mentions leaving routine lines out (it does not today; then leave it).
2. `src/lib/client/components/sessionPage/requests/sessionRuns.test.ts`: the three `toHaveBeenLastCalledWith` (~58–62) expect `{ sessionId: 3, limit: N }` with no `runsOnly`. Add one test in the `sessionRunOf` area: `skipped`/`paused`/`remarked` rows → `routineKind` equal to the kind; `ran`/`failed`/`stopped`/`null`/absent → `"routineKind" in out` is false.
3. `src/lib/shared/sockets/types.ts` — `Sockets.Pipelines.Runs.Params` (grep `runsOnly`; ~13735 today, the file is being edited by other lanes so re-read right before you edit): delete the `runsOnly?: boolean` line and its doc comment line. Touch nothing else in this file.
4. `src/lib/server/sockets/pipelines.ts` (~3302–3311): delete the `if (params.runsOnly === true) …` block and the 3-line comment above it. Keep the `routine:` column (~3336) and its guard exactly as they are. Touch nothing else in this file.
5. `src/lib/server/sockets/pipelines.runsColumns.int.test.ts`:
   - test `"a routine line carries its kind; runsOnly leaves out a pause and a note"` (~102): rename to `"a routine line carries its kind, and every line is listed"`; delete the second call with `runsOnly: true` and its assertions; instead assert on `all` that its ids contain all five (`kind-ran`, `kind-paused`, `kind-note`, `kind-skip`, `kind-plain`).
   - test `"a routine run that did not halt has its receipt left unread"` (~160): keep the 200k receipt row; the handler call drops `runsOnly: true` (`{ sessionId, limit: 100 }`); the comment says what it asserts: the `routine` column reads the receipt only on a halted routine row, so this row's `paused` flag is never read and its kind comes from the outcome (`"ran"`). Keep `expect(row).toBeDefined()` and `expect(row.routineKind).toBe("ran")`. Do not delete the test.
6. NEW test file `src/lib/client/components/sessionPage/sessionPageProjections.rerunGuest.test.ts` (Write allowed for this new file only). Read `sessionPageProjections.ownKind.test.ts` and `sessionPageProjections.seatMember.test.ts` first and copy their fixture style. It tests `canControlMessageAs(userCtx, isGuest, session, msg, "rerun")` (`sessionPageProjections.ts` ~254) — the verdict the page sends as each line's `rerunnable` (~996):
   - a guest (`isGuest: true`, user id 2) on the owner's (user 1) narration row (`isNarratorResponse: true`, `role: "assistant"`, an `error` on it) → false;
   - the same guest on the owner's character's failed reply (`characterId` of a card the owner owns, seated in `sessionCharacters` with `character.userId: 1`, an `error`) → false;
   - the owner (`isGuest: false`, user 1) on both rows → true.
   Header comment, one sentence: the rerun verdict the page sends as a line's `rerunnable`: a guest may not rerun the owner's narration or failed reply; the server refuses them too (`canActOnMessage(…, "rerun")`).

## Rules (quoted from the supervisor's rules; follow exactly)
- Edit tool only for existing files; Write only for the one new test file in step 6. No `cat >>`, no `sed -i`, no heredoc into a repo file.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now").
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." — you run NO `sdk:build`.
- Run NO tests and no typecheck yourself: the supervisor runs them under a shared lock. Never `git checkout/restore/stash/add`; never `prettier --write`; never `kill -9`; no migration.
- Other lanes edit nearby files right now (`src/lib/server/sessions/{heldOpen,attendance}.ts`, `src/lib/server/pipelines/routines/{interaction,run}.ts`, `sessionForms/**`, `src/lib/client/lorebooks/**`, the admin Pipelines page): never touch them. In `types.ts` and `pipelines.ts` change ONLY the `runsOnly` lines.
- No raw id or raw error to a person. It is a session, never a chat.

## Files owned (only these)
`src/lib/client/components/sessionPage/requests/sessionRuns.ts`, `…/requests/sessionRuns.test.ts`, `src/lib/shared/sockets/types.ts` (the `runsOnly` lines only), `src/lib/server/sockets/pipelines.ts` (the `runsOnly` block only), `src/lib/server/sockets/pipelines.runsColumns.int.test.ts`, `src/lib/client/components/sessionPage/sessionPageProjections.rerunGuest.test.ts` (new).

## Stop and ask when
Anything does not fit the code as it stands, another file must change, `runsOnly` turns out to have another caller (`grep -rn runsOnly src`), or a new name seems needed: stop that part and say so.

## Done means
Edits made; `grep -rn runsOnly src` prints nothing; report lists each change as file:line and the test names added/renamed. Final message under 300 words.
