# BRIEF cpl-D2 — Phase 3.1: summaries, earlier scenes, settle, close out per story channel; CP6 — 2026-11-20

One supervisor, at most 2 workers. SDK part first, one `npm run sdk:build` from the app root, then the host. Runs AFTER cpl-D1 (both read `SessionSceneContext.storyLanes`; read `plans/REPORT-cpl-D1-*.md` first). From a read-only pass: re-verify every line, find symbols by name. Return the full report in your final message.
Paths: app = `src/lib/server/`, `sdk:`, `cat:`, `con:` as in `BRIEF-cpl-D1.md`.

**Read first:** `.claude/guides/multi-agent.md`; `plans/briefs/BRIEF-r4-common.md`; the refresh plan §1; `plans/REPORT-cpl-C-2026-11-20.md`; `plans/REPORT-cpl-A*` (3.8 and its scope-review fix); INTEGRATING §1n; `docs/summarization.md` (~56–90); `docs/sessions.md` (Close out); NOMENCLATURE rows *scene summary*, *close out*, *settle*, *settle line*.

**Rulings (owner, quoted):** G3A. CP5 (2026-11-20) "Each story channel's open scene is closed and summarized by itself; the session settles once". CP6 (2026-11-20) "Keep reading the older name for one more release, then retire it; a switched-off summarizer refuses a pressed Summarize, in words" (the older name = `GenreDecl.summarize.scene`; nothing is removed now). CP8 (as read in `BRIEF-cpl-D1.md`): nothing about a story channel reaches a member who cannot read it; a summary of one story channel never enters another channel's prompt. CP9: untouched here. Shipped genres byte-for-byte, except item 8 (ruled).

## Facts
- `scenes/sceneSummaryDue.ts` ~94 fixes `main` (rounds ~114); the "one being written" check (~46–56) is already session-wide.
- `scenes/earlierScenes.ts` ~61 fixes `main`. `core:query/earlier-scenes@1` has no channel port (`con:queries.ts` ~1595; binding `pipelines/runtime/bindings.outlets.ts` ~237–253). The turn inlet has one (`con:inlets.ts` ~294).
- `sessions/settle.ts` ~173 (`historyEntryAt`) fixes `main`. `settledLineOf` (~67–96) already counts every channel's applied summary: one settle line per session.
- `sessions/closeOut.ts` ~36, ~52 (one stretch on `main`); `sockets/sessionArchive.ts` ~21–70; `fileClosingScenes` in `sockets/scenes.ts` ~2924–2990 (`main` at ~2942, ~2957, ~2966, ~2986).
- `sockets/summarize.ts` ~150: "all" means `main`'s lanes. `sessions/tableLine.ts` ~48: the anchor is `main`'s newest line.
- Not a fix: `host.read.summarize.ts` ~239 (a scene id brings its own channel, ~231); *Summarize all* (`scenes.ts` ~3318–3355) reads every scene of the session.
- Shared reads: summary text is the owner's only (`scenes.ts` ~308); the earlier-scenes block enters the reply's prompt.
- CP6 presses: `sessions:summarize` (`summarize.ts` ~189–194), `scenes:process` (`scenes.ts` ~2238–2244 → `scenes/liveScenes.ts` ~2514–2527), `scenes:processAll` (~3318), Close out (`closeOut.ts` ~17–22, refuses `notRegistered`).
- CP6 detection today (read from code, not run: VERIFY FIRST with a test): `summaryRegistrationIn` keeps a summarize registration whatever its mode and no caller reads the mode; a session's switch-off stores a `dropped` row (`entities/sessionGenres.ts` ~1670), which leaves `effective` but stays in `offered` (`registrations/resolve.ts` ~440–459); the scene path then falls through to `GenreDecl.summarize.scene` and runs.
- Four shipped genres declare the older name (`cat:registry/genres.ts` ~689, ~996, ~1477, ~1764). `genreWarnings`: `sdk:genres.ts` ~1086; surfaces in `plugins/install.ts`.

## The fixed reference first (before any edit)
New `scenes/sceneSummaryReference.int.test.ts` + fixture (records only with `CPL_D_RECORD=1`). Story · Living with a fake model: the summary-due answer per round, summaries written, the earlier-scenes query output and the rendered prompt block bytes, the *Summarize all* queue, the close-out result (scene ids, ranges), the settle line before and after with the entry filed under, the table line's anchor, statement counts. A Chat close out. Never re-record; cpl-C's and cpl-D1's fixtures stay green unchanged.

## Build
1. **SDK.** An optional `channel` in-port on `earlier-scenes@1` (★ *The story channel whose earlier scenes are read; absent: main.*; precedent: `propose-scene-cue`'s `trigger`). INTEGRATING. The registry pin moves; shipped spec hashes do not.
2. `earlierScenesOf(db, sessionId, lane = main)`: `side`'s summaries never enter `main`'s block, nor the reverse; Story's block byte-equal.
3. `sceneSummaryDueOf`: candidates on any story lane, oldest close first, depth counted in the scene's own lane's rounds; only lanes holding a candidate are replayed. Test: a `side` scene is due by `side`'s rounds.
4. **Close out (CP5):** one stretch per story lane, each closed and filed on its own lane, summaries in one queue; `nothing` only when no lane has a stretch. Test: two lanes give two scenes, two summaries; a person who cannot read `side` (owner-only variant) receives nothing of its scene or summary in any shared reply.
5. **Settle:** `historyEntryAt` reads the scene on the line's own story lane; the genre id folded into an existing select (no added statement). The session keeps ONE settle line, moved as today by each applied summary. In a several-channel session a summary applied on one lane can settle another lane's older lines: do not change it; state it precisely in the report (★ for the owner, with what a later close out then skips).
6. `sessions:summarize` takes `channel?` (a story lane of this session the caller may read, else `main`). Test, including a member naming a channel they cannot read → `main`.
7. Table line: the anchor is the newest line of any story lane the reader may read. Test.
8. **CP6.** One reader in `registrations/summaryRegistration.ts` answering *found*, *switched off*, or *none* (switched off = mode `off`, or present in `offered`/`defaults` and not in `effective`). The presses (`sessions:summarize`, `scenes:process`, `scenes:processAll`, Close out's summarize step) refuse a switched-off summarizer in words (★ scene: *This session's scene summaries are switched off. Switch "Summarize scene" back on in the session's settings to summarize.*; world / character: *This session's world summary is switched off.* / *This session's character summary is switched off.* — name the control by the label it has on screen: check it); the older name is read only when the genre registers none. A member never reads a sentence telling them to change a setting they cannot reach: who may press each, and which sentence each reader gets (owner vs others), stated in the report. Author warning (★): *genre '‹id›': summarize.scene is read for one more release, then retired — register your pipeline on the summarize-scene action instead.*, only for a genre that registers no summarize-scene action (the four shipped genres register one and get no warning: verify). Routine and On-close summaries with a switched-off summarizer: establish what happens today and REPORT; change nothing.
9. NOMENCLATURE + §25; `docs/summarization.md`, `docs/sessions.md`.

## Test genre
cpl-D1's fixture genre.

## Stored data
None changes; no migration. Second-boot test: `scenes`, `sessions.settled_message_id`, `registrations` identical.

## Files owned
`scenes/sceneSummaryDue.ts`, `scenes/earlierScenes.ts`, `sessions/settle.ts` (`historyEntryAt`, `settleThrough`'s select), `sessions/closeOut.ts`, `sockets/sessionArchive.ts`, `sockets/scenes.ts` (`fileClosingScenes`, process, processAll), `sockets/summarize.ts`, `sessions/tableLine.ts`, `registrations/summaryRegistration.ts`, `scenes/liveScenes.ts` ~2514–2590, `pipelines/runtime/bindings.outlets.ts` ~237–253, `src/lib/shared/sessions/archive.ts`, `src/lib/shared/sockets/types.ts` (the one param), `con:queries.ts` (earlier-scenes), `sdk:genres.ts` (the warning), tests, docs, NOMENCLATURE. Anything else: stop and report.

## Not in this lane
Boundaries and the scene list narrowing (cpl-D1). Removing `summarize.scene`. The round tick. A second settle line.

## Rules
As `BRIEF-cpl-D1.md`.

## Done
The three fixtures green and unchanged; `tsc` 0; `sdk:test` three standing. Report under 800 words: built per item (file:line); CP6's two stored forms as verified; who reads which refusal; the settle point of item 5; every ★; moved pins; tests with log paths; noticed, not done.

## Also in this lane's SDK part (small leftovers of rg-1g; `plans/REPORT-rg-1g-2026-11-20.md`, "rg-1g-fix")
- `sdk/src/hostElements.ts`: declare the optional attribute `'trigger-label'` on `sp-combobox` (the app's `SpCombobox.svelte` already reads it as the trigger's accessible name); `core-catalog/components/shared/chronicle/ChronicleWidget.svelte`'s Month combobox sets it to *Choose a month* (★). SDK test; NOMENCLATURE §25 line for `trigger-label`.
- `core-catalog/src/shared/ui/session-runs/index.ts` (~180 `sessionRunRows`): a row with `routineKind` has an empty `duration`, and `SessionRunsWidget.svelte` draws no duration part for it (a routine line is not a run and has no elapsed time; today it shows "0 ms"). SDK test.
- (rg-1g scope review) **No new published import path.** Remove `./routine-log` from `core-catalog/package.json` exports and from `sdk/src/componentImports.ts` `COMPONENT_IMPORTS` (and restore the two tests that pin that list): the routine-log component imports `routineLogOutcomeWords` through the EXISTING `@serene-pub/core-catalog/session-runs` path, which re-exports it from `src/shared/ui/routine-log/index.ts`. Nothing has shipped with the new path. If the component cannot reach it that way, stop and report.
- (rg-1g scope review) `core-catalog/components/shared/messages/MessageBlocksView.svelte` ~437 passes `label={key}` to `sp-combobox` while the visible label is `fieldLabel(key, d)`: pass `label={fieldLabel(key, d)}` so a screen reader never hears a raw key. SDK test.
