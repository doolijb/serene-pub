# BRIEF tc-1e-w2 — app runtime: Auto-advance reads the switch and its extent; an old Manual session runs the default option with Auto-advance off — 2026-11-18

Worker of lane `tc-1e` (the supervisor wrote this). Repo: `/home/jody/github/serene-pub`. Report back in your final message (no report file). A second worker (`w3`) runs at the same time on `sessions/settingsForm.ts` and the importers; never touch its files (listed under Out of scope).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Background (what already exists — read, don't redo)

- The SDK is built. Every core genre now declares `autoAdvance` as a **boolean** field (default `true`). Story declares a second field `autoAdvanceRuns` (`next` · `round`, default `round`, `showIf: { field: 'autoAdvance', equals: true }`); Chat, the Guide, the Lair and Dungeon Crawler pin `settings: { autoAdvanceRuns: "next" }` (a pinned key with no field: the cascade still yields it in `doc.fields`). `TURN_MODE_FIELD` and Story's `turnMode` field are gone. See `../serene-pub-sdk/core-catalog/src/registry/genres.ts`.
- Stored data is still the old shape until a later lane: `genre_fields.autoAdvance` / preset settings may hold `off` · `next` · `round`; `genre_fields.turnMode` may hold `model`; an old Manual session has a session-scope rebind to `core:task/turn-manual@1` or `turn-none@1`.
- The supervisor added to `src/lib/server/sessions/turnControlsMapping.ts` (read it whole): `autoAdvanceOf(value, runs, { manual })` (the ONE reading of Auto-advance in either shape: old `next`/`round` → on with that extent, over any `autoAdvanceRuns`; `true` → on, extent from `autoAdvanceRuns`; anything else → off; `manual` forces off), `AutoAdvanceRuns`, `AutoAdvanceSetting`, `oldManualOf(db, { sessionId, genreId, pipelines })` (no statement unless the settings document's session rebinds name Manual), and `oldTurnOrderShapeOf` reads a stored `turnMode` through a stand-in declaration `OLD_TURN_MODE_FIELD` (the field is gone from Story, so the cascade would otherwise drop the session's value). You may fix a bug you find in those functions; say so in the report.

**The hard requirement: no existing session auto-advances differently after this lane.** Before the change, `autoAdvance.ts` read `doc.fields.autoAdvance` and accepted only `off`/`next`/`round`, else fell back to `next`. Story declared the enum (default `round`); the other four declared nothing, so they always ran `next`. After the change every value below must give the same answer it gave before:

| genre | stored (session / preset) | before | after must be |
|---|---|---|---|
| Story | unset | round | round (switch `true` default, extent `round` default) |
| Story | `off` | off | off |
| Story | `next` | next | next |
| Story | `round` | round | round |
| Chat, Guide, Lair, Dungeon Crawler | unset | next | next (switch `true`, pinned extent `next`) |
| Story, old Manual rebind (`turn-manual` / `turn-none`), any stored string or unset | nothing fired (empty order) | nothing fires by itself (switch reads off) |

If a test shows any row moving, stop that part and report it; never adjust an expectation to hide a change.

## Goal

1. **`src/lib/server/sessions/autoAdvance.ts`** (`decideAndFire`, ~196–210): replace the mode read. Keep the `mayFire` cause check before the settings read (it saves the read on causes that never fire). Then:
   - `const doc = await resolveSessionSettings(db, sessionId)`; `const manual = doc ? await oldManualOf(db, { sessionId, genreId: doc.genreId, pipelines: doc.pipelines }) : false`; `const { on, runs } = autoAdvanceOf(doc?.fields?.autoAdvance, doc?.fields?.autoAdvanceRuns, { manual })`.
   - **Core supplies no default.** If the read throws: warn and fire nothing (`{ fired: false, mode: "off", reason: "settings" }`). If `!on`: `{ fired: false, mode: "off", reason: "off" }` (this covers a genre that does not declare the switch). If `on` and `runs === null` (a genre that declares the switch but states no extent): fire nothing, `{ fired: false, mode: "off", reason: "no-extent" }`, and `console.warn` the sentence **"Auto-advance is on, but this genre does not say how far it runs."** prefixed `[autoAdvance] session <id>: `. (There is no Turn-line sentence mechanism yet; the supervisor raises that with the owner. Do not add a socket field or client code.)
   - Else `mode = runs` and continue exactly as today (`next` fires only on the person's cause or a planned head; `round` continues; cap; planned heads under the lock).
   - Update the file's header comment table and the `reason` doc (`cause · empty · person · cap · off · no-extent · settings`) to state the rule: the switch (`autoAdvance`, a boolean; ⏳ an old `off`/`next`/`round` read through `autoAdvanceOf`), how far (`autoAdvanceRuns`); a genre that does not declare the switch never auto-advances; an old Manual session reads off. Comments state the rule, never history.
2. **`src/lib/server/pipelines/registrations/resolve.ts`** (these four, nothing else):
   - (a) **An old Manual / `turn-none` session runs the genre's DEFAULT option.** In `storedChoiceOf` (~614) remove `if (mapped.manual) return { stored: null, off: true }` so Manual falls to `{ stored: mapped.option }` (null → the default). Its voices, write and composer gate then run as for any session; its Auto-advance reads off through `autoAdvanceOf` (item 1). Update the doc comment above `storedChoiceOf` (~562–570: "Manual runs no option" → Manual runs the default option and its Auto-advance reads off).
   - (b) **"Which would run" when no payload is given.** In `registrationsOn`, on an event where one registration runs (`runsOne`), when `opts.payload === undefined`, return the chosen registration in `run` WITHOUT judging its `when` (`run = chosen ? [chosen] : []`); with a payload, judge as today. Reason: `pipelines/entities/eventMap.ts` ~241 asks `resolveSessionEventSpec(db, g, event, { sessionId })` with no payload, so `event.asked` is undefined, the option's `when` declines, and the session's turn-order spec is spliced out of the event map. **Before changing it, list every caller of `registrationsOn` and `resolveSessionEventSpec` (grep) and confirm that the host's real dispatch of Turn order asked passes the payload**; if any runtime dispatch path reaches Turn order asked with no payload (so it would now run the option on a cause it gates out), stop that part and report the path instead. Update `registrationsOn`'s doc comment to state the rule.
   - (c) **The administrator's genre-scope layer is bridged too.** `droppedOldTurnOrder` (~604) is checked over `[ctx.resolved.rows.session, ctx.resolved.rows.preset]`: add the genre layer's CHANGE rows (those that do not register: `!registers(r)`, keyed by `baseKeyOf(r.key)` as `mergeLayers` does ~266) as a third layer.
   - (d) **Comment** ~257 "A registration row has no column for `default`, so the mark comes from the genre's declaration." is false since migration 0173 (`registrations.is_default`): restate it as the rule (read `rows.ts` / `defaultKeys` to say where the mark comes from: the declaration and the row).
3. **`src/lib/server/pipelines/registrations/values.ts`** (~88–97): the ⏳ bridge reads old per-event values for `preset` and `session` only. Do the same for the genre layer: when no genre CHANGE row (non-registering) exists at `reg.key`, merge `oldTurnOrderValues(<the genre layer's change rows, keyed by baseKeyOf>, from)` OVER the genre layer's registering values (a change row overrides the declaration, as the loop above does). Keep the statement count unchanged (all in memory).
4. **`src/lib/server/sessions/turnControlsOldShapes.int.test.ts`** (~366–378, the Manual / `turn-none` cases): assert instead: the default option runs (the order is not empty: the Turn line shows who is next — the one ruled visible difference); unprompted voices and the composer gate behave as for a round-robin session (compare against the same session with no rebind); nothing fires by itself (`onTurnOrderChanged` on a person's cause → `fired: false`, `reason: "off"`); pressing Continue (`fireTurnEntry` / the existing fire path used elsewhere in the file) fires the next seat. Add: (c) one test each — an administrator's genre-scope change row's pool value at an old per-event key is still read for the option; a genre-scope `dropped` change row at the old key of one cause still runs no option for that cause.
5. **`src/lib/server/pipelines/entities/eventMap.int.test.ts`**: add one session-scope test: the session's event map shows its turn order option's spec on Turn order asked (it was spliced out before (b)). Edit `eventMap.ts` itself only if the test cannot pass from (b) alone; say why.
6. **`src/lib/server/sessions/autoAdvance.int.test.ts`**: rewrite for the new reader. Keep every existing pin (next fires once on a send only; round continues and stops at an empty order and at a person's entry; off never fires; the 12 cap; the narrator head; planned heads under next and round). Express each mode through the stored values a session really carries, and add:
   - the table above, one case per row, each through a real session of that genre with the stored value written on `genre_fields` (and one through a Story preset's `settings.autoAdvance` old string, e.g. `next` → next);
   - the new shape: `{ autoAdvance: true, autoAdvanceRuns: "next" }` → next; `… "round"` → round; `{ autoAdvance: false }` → off;
   - a genre that does not declare the switch fires nothing (`reason: "off"`): stub `resolveSessionSettings` for that case (or use `src/lib/server/utils/leanGenreFixture.ts` if it declares no fields) — say which;
   - a declared switch with no extent fires nothing, `reason: "no-extent"`, and warns the sentence (spy on `console.warn`);
   - an old Manual Story session (rebind `core:task/turn-manual@1`, stored `round`) fires nothing on a person's send; the same session after its own row stores `autoAdvance: true` fires (the session's own switch wins over the old Manual).
   Update the header comment (it says the chat genre declares `autoAdvance` default `round`; state what is pinned now).
7. **`src/lib/server/sessions/turnControlsMapping.test.ts`**: unit cases for `autoAdvanceOf` (each old string, booleans, unset, garbage, an old string over a conflicting `autoAdvanceRuns`, `manual` forcing off, extent null when `autoAdvanceRuns` is missing or invalid).
8. Run `pipelines/runtime/turnAdvise.int.test.ts` (it stores `turnMode: "model"` and `autoAdvance: "next"`): it must pass unchanged; if it needs an edit, make the smallest one and say why.

## Files owned (edit only these)

`src/lib/server/sessions/autoAdvance.ts`, `src/lib/server/sessions/autoAdvance.int.test.ts`, `src/lib/server/sessions/turnControlsMapping.ts` (bug fixes only), `src/lib/server/sessions/turnControlsMapping.test.ts`, `src/lib/server/pipelines/registrations/resolve.ts` (items 2a–2d only), `src/lib/server/pipelines/registrations/values.ts` (item 3 only), `src/lib/server/pipelines/entities/eventMap.ts` (only if item 5 needs it), `src/lib/server/pipelines/entities/eventMap.int.test.ts`, `src/lib/server/sessions/turnControlsOldShapes.int.test.ts`, `src/lib/server/pipelines/runtime/turnAdvise.int.test.ts` (only if item 8 needs it).

## Files readable

Anything. Useful: `sessions/settings.ts` (`resolveSessionSettings`: `doc.pipelines[slug].rebinds` is the session's rebinds by spec slug; read only, another lane edits it), `pipelines/entities/sessionGenres.ts` (`cascadeFields`), `pipelines/registrations/rows.ts`, `core-catalog/src/factories/turnOrder.ts` ~317–345 (voices, write, composer gate), `sessions/fireTurn.ts`, `utils/leanGenreFixture.ts`.

## Out of scope (never touch)

`sessions/settingsForm.ts` and its test, `utils/sillyTavernParsers.ts`, `sockets/import.ts`, `attic/finish.ts`, `attic/upgrade.int.test.ts`, `sockets/sessions.create.ts`, any new test file w3 makes (w3's); every `p6-12` file listed below; the SDK; NOMENCLATURE, INTEGRATING, docs; the client; any migration; any statement ceiling.

## Statements

Run once, at the end, the four statement-baseline tests (read only, never edit them or a ceiling): `src/lib/server/pipelines/runtime/unknownEntries.reply.int.test.ts`, `src/lib/server/sockets/sessions.lairUnknownEntries.int.test.ts`, `src/lib/server/pipelines/runtime/statementFloor.chat.int.test.ts`, `src/lib/server/pipelines/runtime/statementFloor.leanGenre.int.test.ts`. Report each one's result and, if it prints statements per reply, the numbers. Another lane is lowering those ceilings right now: a failure by a small margin may be its in-flight work; report it, don't chase it. A rise caused by your change is a stop: report it.

## Tests to run (each through the lock)

`src/lib/server/sessions/autoAdvance.int.test.ts src/lib/server/sessions/turnControlsMapping.test.ts src/lib/server/sessions/turnControlsOldShapes.int.test.ts src/lib/server/pipelines/entities/eventMap.int.test.ts src/lib/server/pipelines/runtime/turnAdvise.int.test.ts src/lib/server/sessions/turnOrderAsked.int.test.ts src/lib/server/sessions/turnOrderOption.int.test.ts src/lib/server/sessions/sessions.turnOrder.int.test.ts src/lib/server/sessions/fireTurn.int.test.ts` (use the real paths; find the last three with `ls`), plus every test file that imports `registrations/resolve` or `registrations/values` (find them with grep; run them in batches of at most ~15 files), then the four baseline tests, then `tsc`.

## Rules (quoted by the supervisor; follow them exactly)

- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never `prettier --write`, never pipe prettier output into a file." Both halves: check with `npx prettier --check <file>` only; never write with prettier.
- **Exact-string edits only (the Edit tool), never `sed -i` or a scripted rewrite** (no Python / node / perl script that rewrites a source file either).
- "Never `git checkout` / `restore` in either repo." Other lanes' uncommitted work is in both repos: build on it, never revert it.
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." You run no `sdk:build` and no `sdk:test`.
- **Every vitest run goes through the shared lock**, one at a time, always with at least one path, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1e-w2-<n>.log 2>&1"`
  then read the log. Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (also under the lock).
- Another lane (`p6-12`) is editing `pipelines/runtime/host.ts`, `host.read.sessionCast.ts`, `host.read.lorebookEntries.ts`, `runTurn.ts`, `cast/memberAsRead.ts`, `state/reading.ts`, `state/storyTime.ts`, `pipelines/boot/store.ts`, `pipelines/config/*`, `sessions/settings.ts`, `utils/runReply.ts` and the four statement-baseline tests: never edit those; if `tsc` or a baseline is red only because of those files, say so and carry on.
- Standing failing app tests, left on purpose: `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`.
- An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- No migration. "Inside `db.transaction(async (tx) => …)` use only `tx`" — the outer `db` deadlocks PGlite. "Never `kill -9` anything."
- "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." "No other product's name in any repo file. It is a session, never a chat."
- New names: none beyond what this brief gives (the outcome reasons `no-extent` and `settings`, and the warning sentence above). A new exported function, type, key, column, event, socket field or UI sentence: stop and say so. Anything else you find goes under **Noticed, not done**.

## Done means

All the listed tests pass (or a failure is shown to be pre-existing / another lane's, named), `tsc` 0 errors outside `p6-12`'s files, prettier `--check` result per edited file. Report: changed files + `git diff --stat` for them; the table above with the test name proving each row; the callers you checked for 2(b) and what they pass; baseline results and statements per reply; any rule you broke; Noticed not done.
