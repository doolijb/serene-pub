# BRIEF tq-4-w1 — Writing Room, then Whodunit, on the new turn order shape — 2026-11-19

Worker of lane tq-4 (supervisor's brief `plans/briefs/BRIEF-tq-4.md`). You type; the supervisor decides. Return your report as your final message (you cannot save files in `plans/`).

## Goal
Each of the two plugins' own genre registers its turn order as **one option on Turn order asked, marked default**, through the genre's defaults, and declares Auto-advance with its extent, so the build prints neither Auto-advance warning. No removed names remain. Behaviour stays what it was meant to be.

## Files owned (the only files you may edit)
`/home/jody/github/serene-pub-plugin-writing-room/`: `src/specs/turnOrder.ts`, `src/genre.ts`, `src/index.ts`, `test/writingRoom.test.ts`.
`/home/jody/github/serene-pub-plugin-whodunit/`: `src/specs/turnOrder.ts`, `src/genre.ts`, `src/index.ts`.
Build outputs the plugins' own `npm run package` writes under each repo's `dist/` are allowed.

## Files readable
Anything in those two repos; `/home/jody/github/serene-pub-sdk/` (read-only): `core-catalog/src/factories/turnOrder.ts` (the builders), `core-catalog/src/genres/lair/turnOrder.ts` (a narrator option on four causes — Whodunit's model), `core-catalog/src/genres/story/turnOrder.ts`, `cli/templates/plugin/base/src/index.ts.tmpl` and `cli/templates/plugin/genre/src/genre.ts.tmpl` (the starter shape: `withGenreDefaults`, `register`, `AUTO_ADVANCE_FIELD`, `autoAdvanceRuns`).

## The rules your work depends on (quoted)
- INTEGRATING §1e: "A genre registers **one registration per option, never one per event**: `register(coreEvents.turnOrderAsked, doc, { label, when, default: true })`; the `label` names the option, and the option's **causes** are its `when` — `{ on: 'event.asked', in: [...event ids] }`, over the payload's `asked`."
- INTEGRATING §6 (removed): `turnOrderSpec({ swaps, advise, events })` — "Drop `events`: put the ids in the registration's `when`." `TURN_ORDER_EVENTS`, `TURN_ORDER_NARRATOR_EVENTS` removed — "List the ids in the genre's own constant and read them in `when`."
- INTEGRATING §6, Auto-advance: "Declare `AUTO_ADVANCE_FIELD` (a boolean, on by default) and state how far it runs: declare your own `autoAdvanceRuns` field (`next` · `round`), or pin it in the genre's `settings`." Example: `settings: { autoAdvanceRuns: 'round' }, shape: { fields: { autoAdvance: AUTO_ADVANCE_FIELD } }`.
- INTEGRATING §1i: "`GenreDecl.defaults` (stated with `withGenreDefaults`, because pipelines import the genre) holds the genre's registrations and setting values."
- A preset's `bindings` of the turn order spec is refused today ("binds '…:spec/turn-order', which has no inlet lock — a preset binds a spec on the events its lock answers"): the turn order goes in the genre's defaults, not in a preset's bindings.
- Supervisor's decisions (do not revisit): extent **pinned** `autoAdvanceRuns: 'next'` in the genre's `settings` (as core's Chat, Guide, Lair and Dungeon Crawler do); spec ids unchanged; the turn order registration is made in `src/index.ts` and passed to `withGenreDefaults`, and the shipped (with-defaults) genre value is what `genres: [...]` and the preset's `genre` name.

## Build
### 1. Writing Room (finish fully)
- `src/specs/turnOrder.ts`: build with `roundRobinTurnOrder(writingRoomGenre, { id: WRITING_ROOM_TURN_ORDER_SPEC_ID, pool: { characters: 'none', envoys: 'in-turn' } })` (same pool as today). Export a constant `WRITING_ROOM_TURN_ORDER_CAUSES` = the nine event ids, `.map(eventIdOf)`: `messageCompleted, messageEdited, messageDeleted, messageHidden, memberAdded, memberRemoved, castChanged, sessionUpdated, sessionBranched` (exactly the nine the genre's `events` comment lists). Rewrite the file's header comment: one option on Turn order asked, round robin over a pool that seats the in-turn envoy only, the genre's only option and its default; drop the "No `swaps`…" paragraph.
- `src/genre.ts`: import `AUTO_ADVANCE_FIELD` from `@serene-pub/core-catalog`; add `autoAdvance: AUTO_ADVANCE_FIELD` to `shape.fields`; add `settings: { autoAdvanceRuns: 'next' }` to the genre's props. Replace the line comment `// No turn-order swaps: …` with one stating what the Auto-advance field does here (after the author sends, the companion's reply starts by itself; `next`: once per send). Reword the `events` comment that says "a genre that binds its turn-order spec … lists every event it binds it to" so it says these are the causes its turn order option answers (`specs/turnOrder.ts`).
- `src/index.ts`: import `coreEvents`, `register`, `withGenreDefaults` from `@serene-pub/sdk`; after `const turnOrder = …`, build `const writingRoomShipped = withGenreDefaults(writingRoomGenre, { registrations: [register(coreEvents.turnOrderAsked, turnOrder, { label: 'Round robin', when: { on: 'event.asked', in: WRITING_ROOM_TURN_ORDER_CAUSES }, default: true })] })` with a short comment (the genre's one turn order option, its default). `genres: [writingRoomShipped]`; the preset's `genre: writingRoomShipped`; remove `turnOrder` from the preset's `bindings` (keep it in `pipelines`).
- `test/writingRoom.test.ts`: the pinned hash for `showcase.writing-room:spec/turn-order@1.0.0` moves. Run the test, take the new value it prints, replace only that value, and replace the comment lines directly above that entry with one line stating the rule (e.g. `// One option on Turn order asked, built by roundRobinTurnOrder.`) — no dates, no "was …", no "now", "no longer", "used to", "previously". Change no other assertion unless it pins the old turn-order shape; if one does, change only that assertion and name it in your report.
- Run in `/home/jody/github/serene-pub-plugin-writing-room`: `npm run typecheck`; `npm test` (under the lock, below); `npm run check:all`; `npm run package`. Quote every warning `check:all` and `package` print (code and sentence). Say where the built package and the zip land (`serene-pub build` writes `dist/plugin/` and `dist/<slug>-<version>.zip`).

### 2. Whodunit (source only; it cannot be evaluated today)
Known blocker you do **not** fix: Whodunit's `genre()` declares `slots`, `sheets` and `customAttributes`, which the SDK refuses at evaluation ("a genre brings no attributes any more"), so its tests, `check:all` and `package` fail before reaching the turn order. Do not touch `slots`/`sheets`/`customAttributes` or `test/`.
- `src/specs/turnOrder.ts`: `narratorTurnOrder(whodunitGenre, { id: WHODUNIT_TURN_ORDER_SPEC_ID, pool: { characters: 'none', envoys: 'none' } })` (same pool). Export `WHODUNIT_TURN_ORDER_CAUSES` = four ids `.map(eventIdOf)`: `messageCompleted, messageDeleted, messageHidden, sessionBranched` (the four the genre's `events` comment names). Header comment: one option, Narrator replies, the planner decides who reacts inside the turn, so the order is one narrator entry or none; its four causes and why (keep the existing reasoning); drop "No `swaps`…". Remove the `C` import if unused.
- `src/genre.ts`: as Writing Room — `AUTO_ADVANCE_FIELD` in `shape.fields`, `settings: { autoAdvanceRuns: 'next' }`; replace `// No turn-order swaps: …` with a comment on the field (after the detective sends, the narrator's reply starts by itself; `next`: once per send); reword the "turn-order events (§4.5)" comment to the causes its option answers, keeping its reasoning.
- `src/index.ts`: as Writing Room, label **`'Narrator replies'`**, `when: { on: 'event.asked', in: WHODUNIT_TURN_ORDER_CAUSES }`, `default: true`; `whodunitShipped` in `genres` and the preset's `genre`; `turnOrder` out of `bindings`, kept in `pipelines`.
- Run `npm run typecheck` only. Expected: the two `src/specs/turnOrder.ts` errors are gone, and only the pre-existing `test/whodunit.test.ts` `slots`/`sheets` errors (lines ~111, ~127) remain. Report the exact remaining errors. Also run `npm run check:all` once and quote what it prints (expected: the `slots` throw).

## Out of scope (never build)
Porting genre `slots`/`sheets`/`customAttributes`; any test file but `test/writingRoom.test.ts`; READMEs (neither describes its turn order); any other plugin; the SDK; the app.

## Stop and ask (stop that part, say so in the report) when
a name not given here is needed; a check prints a finding about the turn order you cannot clear within these files; a script fails for a missing dependency or a stale SDK build (do not install, do not rebuild the SDK); a file outside **Files owned** would have to change.

## Rules (verbatim; all apply)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs **no** `sdk:build` at all.)
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`. Every change is an exact edit; the supervisor reads your diff.
- **No git command that changes the index or working tree in any repo** (no `checkout`, `restore`, `stash`, `add`, `commit`, `clean`, `reset`). Read-only `git diff` / `git status` are fine.
- **No `npm install` / `npm ci` / `npm update` anywhere.** Only the plugins' own scripts (`typecheck`, `test`, `check:all`, `package`).
- Plugin `npm test` starts engines: run it under the shared lock, logs in the scratchpad, never in a repo:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub-plugin-writing-room && npm test > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-4-w1-<n>.log 2>&1"`
  Another lane may hold the lock for a long time: wait, never bypass. Never pipe a test run into `head`.
- Comments state the rule, never the history (no "no longer", "used to", "previously", "now", dates, "was …"). No other product's name in any file. It is a session, never a chat.
- Never start, stop or signal anything under `/home/jody/Serene Pub/`. Nothing is published or pushed.

## Done means
Writing Room: typecheck exit 0; `npm test` green; `check:all` exit 0 with no `W_AUTO_ADVANCE`; `npm run package` exit 0 with the zip path. Whodunit: the edits made, typecheck errors only the pre-existing test ones.

## Report (final message, under 400 words)
Changed files; per plugin: the option (builder, label, causes) and the Auto-advance declaration; commands run with exit codes and test counts; every warning printed, quoted; build output and zip paths; the hash changed (old → new); anything you could not do and why; any rule you broke.
