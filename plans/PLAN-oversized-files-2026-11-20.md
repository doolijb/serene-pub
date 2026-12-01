# PLAN — oversized files (H2) and rules written more than once (H3) — 2026-11-20 (read-only pass; NEXT SPRINT; nothing built)

Owner, 2026-11-20: "I agree, all 3 need to be addressed"; then "features solid for pr-9" first and "don't stop making an inventory for the next sprint". This file is that inventory for H2 and H3. Figures from `wc -l` and grep on the working tree of 2026-11-20; nothing was run. "Unverified" marks anything not read directly.

## Part 1 — oversized files

### 1. Measurement
76 app files and 20 SDK files exceed 1,500 lines. Columns: lines / lines starting `export` / importing files (`~` = matched on basename, overcounts).

| File (`src/lib/…`) | Lines | Exp | Imp |
|---|---|---|---|
| `shared/sockets/types.ts` | 19,786 | 1 (`export {}`) | 0 imports; 643 files use `Sockets.` |
| `server/db/schema.ts` | 12,283 | 217 | ~1,700 |
| `server/pipelines/runtime/host.ts` | 7,999 | 4 | 180 (177 tests) |
| `server/sockets/lorebooks.ts` | 6,233 | 47 | ~68 |
| `server/sockets/pipelines.ts` | 6,217 | 55 | ~32 |
| `client/sockets/typedSocket.ts` | 5,795 | 5 | ~150 |
| `client/components/sessionForms/EditSessionForm.svelte` | 3,976 | 0 | ~20 |
| `client/components/Layout.svelte` | 3,959 | 0 | ~2 |
| `client/components/sessionForms/StartSessionForm.svelte` | 3,851 | 0 | ~12 |
| `routes/+page.svelte` | 3,803 | 0 | 0 |
| `server/state/write.ts` | 3,794 | 59 | ~151 |
| `server/lorebooks/ownBook.ts` | 3,593 | 40 | ~177 |
| `client/lorebooks/EntryWorkspace.svelte` | 3,540 | 0 | ~3 |
| `client/lorebooks/LorebooksWorkspace.svelte` | 3,507 | 0 | ~11 |
| `server/sockets/scenes.ts` | 3,466 | 28 | 47 (41 tests) |
| `server/sockets/sessions.messages.ts` | 2,664 | 15 | 2 (0 tests) |
| `server/plugins/providedBooks.ts` | 2,409 | 15 | 11 (8 tests) |
| `server/scenes/boundaryWatcher.ts` | 1,792 | 22 | 26 (14 tests) |

Other app files over 1,500 (lines): `sockets/characters` 3,166; `CastWorkspace.svelte` 3,120; `scenes/liveScenes` 2,983; `sockets/amendments` 2,911; `sessions/seats` 2,870; `PipelineConfigOptions.svelte` 2,767; `sockets/entries` 2,754; `sockets/connections` 2,680; `sockets/koboldcpp` 2,641; `rulesets/engine` 2,636; `characters/versions` 2,622; `state/resolve` 2,595; `rulesets/ties` 2,509; `CharactersSidebar.svelte` 2,427; `CharacterForm.svelte` 2,358; `ConnectionsSidebar.svelte` 2,338; `bindings.retrieval` 2,302; `session-presets/IdPage.svelte` 2,296; `vectorizationQueue` 2,240; `sockets/state` 2,230; `sockets/sessions` 2,127; `runTurn` 2,121; `bindings.prompt` 2,088; `ModelFinderView.svelte` 2,015; `bindings` 2,014; `GraphsWorkspace.svelte` 2,002; `foldInParent` 1,976; `CastMemberForm.svelte` 1,965; `settingsForm` 1,929; `sessionGenres` 1,904; `narrativeGraph.apply` 1,875; `config/named` 1,856; `graphBuilder` 1,848; `narrativeGraph.merge` 1,842; `db/layoutPresets` 1,842; `sessions.update` 1,771; `variableLayouts` 1,766; `seatKeys` 1,764; `sockets/import` 1,757; `bindings.summarize` 1,751; `dispatch` 1,703; `BaseConnectionAdapter` 1,696; `sessions.shared` 1,685; `MobileLayoutEditor.svelte` 1,682; `connections/finder` 1,668; `config/world` 1,665; `SpritesTab.svelte` 1,664; `registrySync` 1,615; `shared/sockets/interest` 1,607; `ManagedConnectionView.svelte` 1,600; `sessions.pipelines` 1,594; `prompt/assemble` 1,579; `LayoutEditorToolbar.svelte` 1,563; `sockets/plugins` 1,561; `sessionPageData.svelte.ts` 1,549; `db/recovery` 1,537.

Under the bar: `sessions/rewind.ts` 1,280; `state/storyTime.ts` 1,239; `routines/run.ts` 718; `sessions/settle.ts` 354; `sessions/closeOut.ts` 93; `db/index.ts` 903; `startup/index.ts` 868; `hooks.server.ts` 290.

SDK (lines): `contracts/src/tasks.ts` 5,475; `contracts/src/queries.ts` 4,566; `sdk/src/descriptors.ts` 3,654; `widgets.ts` 3,629; `executor.ts` 2,969; `contracts/src/outlets.ts` 2,480; `sessionLayout.ts` 2,014; `attributes.ts` 1,999; `contracts/src/oracles.ts` 1,967; `builder.ts` 1,962; `rulesets.ts` 1,956; `core-catalog/src/registry/widgets.ts` 1,792; `registry/genres.ts` 1,768; `events.ts` 1,754; `genres/dungeon-crawler/story.ts` 1,754; `validate.ts` 1,745; `genres.ts` 1,697; `rulesetSections.ts` 1,630; `registrations.ts` 1,587; `cadences.ts` 1,503. Not planned here (published surface; SDK lanes run one at a time).

Top test files (context): `lorebooks.roundTrip.int` 3,072; `sessions.forms.int` 3,017; `sessions.actions.int` 2,578; `settingsForm.int` 2,380; `registryHashes` 2,322.

### 2–3. Structure, blockers, splits (every new file name ★)
**`shared/sockets/types.ts`.** One `declare global { namespace Sockets { … } }` (41–19,784): 67 sub-namespaces, 10 top-level types; ambient (nobody imports it). Largest: `Sessions` 3,774; `Pipelines` 2,801; `Lorebooks` 953; `Characters` 896; `State` 798; `Connections` 780; `NarrativeGraph` 753. Split: `shared/sockets/types.<family>.ts`, each `declare global { namespace Sockets { namespace X {…} } }` with its own imports and `export {}`; `types.ts` keeps the 10 top-level types and the small families; no barrel needed. Declaration merging across module files is ordinary (the file already merges `Characters` twice); not confirmed by a `tsc` run: first task = move one small family (`Language`, 26 lines) and run `tsc`. Blockers: `conformance/commentHistory.ratchet.json:221` is keyed by path and `wiring.test.ts:1297` names the path: split the ratchet counts in the same change.

**`host.ts`.** One closure `createHost` (207–7,998); `read` a 41-case switch (2,125–3,270); `commit` a 40-case outlet switch (3,274–7,945). Already out, as free functions with explicit arguments: `host.read.{lorebookEntries,retrieval,sessionCast,summarize}.ts`, `host.loreWrites.ts`, `host.call.ts`, `host.helpers.ts`, `host.types.ts`. Blocker: per-run closure state (`liveChannel`/`liveRowId`/`turnMessageId` 215–228; memos 806–931; `enterHostWrite`/`leaveHostWrite` 886–893; `announce`/`record`/`emit` 938–1,446). Step 0 (the only non-move edit; reviewed by hand): gather those into one `HostRun` object in `host.types.ts`. Then one case per task, leaf first: reads → `host.read.annex.ts` (2,471–2,650), `host.read.graph.ts` (2,886–3,183), `host.read.sessionMessages.ts` (2,129–2,419); commits → `host.sceneWrites.ts` (4,667–4,780), `host.annexWrites.ts` (4,532–4,617, 5,064–5,266, helpers 993–1,328), `host.seatWrites.ts` (4,780–4,978), `host.mediaWrites.ts` (5,665–5,985, 6,548–6,734), `host.messageWrites.ts` (create 3,278–3,996, update, delete, edit, swipe), lore cases 6,741–7,846 into `host.loreWrites.ts`. `host.ts` keeps both switches and its four exports. Guard tests that read it by path (`storyTimeRead.guard.test.ts`, `loreWriteDate.guard.test.ts`) are widened to `host*.ts` first.

**`sockets/scenes.ts`.** Handler objects + `registerSceneHandlers` (3,441). Seams: list (100–335, 1,120–1,250); create and save summary (335–1,050); compile (1,248–1,960); process (1,960–2,690); open/close/merge/file (2,691–3,055); cues and routine summaries (3,007–3,300). Split in the `sessions.*.ts` style: `scenes.shared.ts`, `scenes.list.ts`, `scenes.compile.ts`, `scenes.process.ts`, `scenes.close.ts`, `scenes.cues.ts`; `scenes.ts` keeps the register function and re-exports all 28 names. Unverified: module-level state; an import cycle with `scenes/liveScenes.ts`.

**`sessions.messages.ts`.** Fifteen self-contained handlers → `sessions.messages.send.ts`, `.retake.ts` (971–2,029), `.count.ts` (2,122–2,529). No test imports it directly; `frozenColumns.guard.test.ts` names its path.

**`providedBooks.ts`.** Module state `running` (738), `serial` (741) stay. File readers and hashes (168–680) → `providedBooks.file.ts`; `upgradeCastAndStats`, `removeWhatTheFileDropped` (1,191–1,845) → `providedBooks.upgrade.ts`; the disabled ledger (2,324–2,409) → `providedBooks.disabled.ts`.

**`boundaryWatcher.ts`.** Seams: triggers and walk (142–700), watch and routine (795–1,124), cues (1,124–1,332), judged cue (1,332–1,777). After cpl-D1: `sceneCues.ts`, `judgedSceneCue.ts`.

**Svelte components** (blocker for all: one shared `$state` graph; move state into a class first, markup second):
| File | Script | State | Split |
|---|---|---|---|
| `LorebooksWorkspace.svelte` | to 2,774 | 48 `$state`, 85 `$derived`, 18 `$effect`, 55 functions | Loose-ends cluster (1,205 on) → `looseEnds.svelte.ts`; library list (3,192–3,460) → `LibraryList.svelte`; the parent keeps route, book load, dialogs |
| `EditSessionForm.svelte` | to 2,834; eleven modals 3,832–3,971 | 72 `$state` | "Played by" cluster (620 on) → `sessionSeats.svelte.ts`; modal block → `EditSessionDialogs.svelte`; the parent keeps save and dirty state |
| `StartSessionForm.svelte` | to 1,830 | 40 `$state`, 82 `$derived` | `confirmOnly` branch (1,887 on) → a child |

**Dialog open state.** `linesOpen` is `$bindable` in `BookSettings.svelte:113`, `MomentBar.svelte:88`, `BranchChip.svelte:61`, with duplicated `linesMounted` (`BookSettings:166`, `BranchChip:80`); the parent holds `chipLinesOpen`, `settingsLinesOpen` (and, since nav-1f-fix, `memoryLinesOpen`). Replace with one `dialogOpens.svelte.ts` beside `bookOpens.svelte.ts`: a keyed open-and-mounted store.

**Invariant for every split.** No socket event, SDK name or spec changes; public paths are `@serene-pub/sdk` and the package exports only; every existing `src` path keeps exporting the same names; spec hashes and statement budgets do not move.

### 4. Mechanism for agents
One cluster per task; the brief names exact line ranges and the target file. Proof of "only moved": before and after, concatenate source and targets, strip import/export lines and whitespace, sort, diff: empty (apart from the `run.` prefixes after Step 0); plus `git diff --color-moved=dimmed-zebra --stat`; then `tsc` and the named tests. Before each move grep for `vi.mock` / spies on the source file. Coverage: `host.ts` 30+ `host.*.int.test.ts`; `sockets/scenes.ts` 25 `scenes.*.int.test.ts`; `boundaryWatcher.ts` five int tests; `providedBooks.ts` three; `sessions.messages.ts` indirect only (characterisation test per handler family first); `EditSessionForm.svelte` no mounting test found (dom characterisation first); `LorebooksWorkspace.svelte` four dom tests (add a loose-ends test); `types.ts` `tsc` only.

### 5. Lanes (next sprint; step zero is a commit checkpoint: moves cannot be proved on a tree with thousands of dirty paths)
| Lane | Work | Size | When |
|---|---|---|---|
| `of-1` | `types.ts` families | small, ~8 tasks | A window when no lane adds payload fields |
| `of-2` | `host.ts` Step 0, then `host.sceneWrites.ts` | medium | Ideally before cpl-D1 (edits ~4,685/4,755) |
| `of-3` | `scenes.close.ts`, `scenes.cues.ts` | small | After D1, before D2 |
| `of-4` | The rest of `sockets/scenes.ts` | medium | After D2 |
| `of-5` | `host.ts` annex, goals, message writes | large | Annex before cpl-F; the rest between F and H2; never while a lane owns `host.ts` |
| `of-6` | `boundaryWatcher.ts` | small | After D1 |
| `of-7` | `providedBooks.ts`, `sessions.messages.ts` | medium each | Any time; no Phase 3 overlap |
| `of-8` | The Svelte trio and `dialogOpens` | large; checked in a browser | Any time; client only |
The database-engine lane's files are all under 1,000 lines: no split, no conflict.

## Part 2 — rules written more than once
| # | Rule | Definitions | Agree? / guard | Home and lane |
|---|---|---|---|---|
| 1 | `laneOf` | `sessions/rewind.ts:103` (canonical); `routines/moments.ts:54` (trim) | Differ on non-canonical input; no parity test | `channels/storyChannels.ts`; cpl-C-fix (this sprint) |
| 2 | `STORY_LANES` = `main`, `main:1` | `rewind.ts:100`; `moments.ts:51`; `shared/sessions/rewind.ts:146` | Agree; no guard; client and server copies | `shared/sessions`; with cpl-C-fix or next |
| 3 | "Which channel is the story" | 79 `?? "main"` / `\|\| "main"` and 11 `=== "main"` in `src` (all uses); the couplings plan §1 | n/a | `storyChannelsOf`; cpl-D1, cpl-D2 |
| 4 | Channel base by slug split | `sessionLayoutModel.svelte.ts:694`; `actionList.svelte.ts:390`; `retake.ts:134`; `SessionHostViews.svelte:437`, `:473`; `requests/messages.ts:42` vs `messages/channels.ts:145` `canonicalChannel` and the SDK's `parseChannel` | Differ on blank or padded input (unverified) | SDK `parseChannel`; `dup-1` |
| 5 | Leap year | `sdk/src/storyTime.ts`; `core-catalog/src/genres/dungeon-crawler/storyScripts.ts` | Parity test covers one, two, three and five levels (cal-1) | Keep both (ES5 constraint) |
| 6 | Rail geometry | `CastMemoryOverlay.svelte:30`; `PlayedOrderOverlay.svelte:20` | Only the second adds `RAIL_INSET` (unverified whether intended) | `navigator/railGeometry.ts`; `dup-2` |
| 7 | Lines dialog open | `BookSettings.svelte`, `BranchChip.svelte`, `MomentBar.svelte`, the workspace | Agree | `dialogOpens.svelte.ts`; `of-8` |
| 8 | Routine-kind words | `inspector/receiptView.ts:465–478`; SDK `routineLog.ts:78` `outcomeOf`; `admin/sections/pipelines/Page.svelte:103–106` | No guard across the package line | SDK export; rg-1g (this sprint, partly) |
| 9 | `displayName \|\| username` | 26 sites; four local `personName` (`groupMessages.ts:58`, `EditSessionForm.svelte:713`, `sockets/pipelines.ts:3124`, `redlines.ts:119`) | Mixed `\|\|` and `??`: an empty display name differs | `shared/users/personName.ts`; with the visibility plan |
| 10 | Liquid limits | `state/expressions.ts:51–55`; `shared/utils/contextLiquid.ts:73–76`; `templateCheckOptions.ts:75` | Agree; no guard | The shared file; `dup-1` |
| 11 | Widget style caps | `plugins/pluginWidgetStyles.ts:33–34`; `sockets/widgetStyles.ts:51–53` | Agree | The plugins module; `dup-1` |
| 12 | Applet page sizes | `sockets/appletLibrary.ts:50–51`; `appletSessions.ts:28–29` | Agree | `dup-1` |
| 13 | Humanize a key | eight sites (`sessionSettingsForm.ts:198`, `PipelineConfigOptions.svelte:780`, `PipelineMap.svelte:247`, `flow/layout.ts:55`, `adminLogbook/diff.ts:116`, `eventRegistry.ts:47`, `eventMap.ts:88`, `settingsForm.ts:148`) | Unverified | `dup-2` |
| 14 | `capitalized` | `sockets/lorebookState.ts:139`; `cardState.ts:95`; `logbookView.ts:18` | Agree | `dup-2` |
| 15 | Standard / fallback genre | `shared/sessions/standardGenre.ts`; one literal at `session-genres/NewPage.svelte:38` (`core:genre/chat`) | One literal outside the home | cpl-H1 |

Not searched thoroughly: access checks reimplemented inline; refusal sentences built twice.

**Top ten by risk:** 1 `laneOf`; 3 `main` literals; 4 client slug split vs canonical channel; 2 `STORY_LANES`; 9 the name fallback; 8 routine words; 5 leap year; 6 rail geometry; 10 Liquid limits; 11 widget style caps.
