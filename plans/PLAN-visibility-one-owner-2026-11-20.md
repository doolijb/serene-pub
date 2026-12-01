# PLAN — "who may see this" has one owner (H1) — 2026-11-20 (read-only pass; nothing built)

Owner, 2026-11-20: "I agree, all 3 need to be addressed"; "features solid for pr-9". The confirmed leaks in the released app are fixed in this sprint (lane `vis-pr9`, `plans/briefs/BRIEF-vis-pr9.md`); the module and the migration are next sprint. Greps and reads of the working tree; nothing run. The session family and its pushes were read; lorebooks, characters and plugins were only sampled. Paths under `src/lib/server/` unless they start with `src/routes`.

## Part A — inventory

### 1. Primitives today
| Helper | Question | Callers |
|---|---|---|
| `checkSessionAccess` `utils/sessionAccess.ts:14` (alias `sessionAccessFor` `messages/permissions.ts:111`) | owner, guest or neither; 2 statements | almost every session handler |
| `laneViewFor` / `visibleChannelsFor` `channels/lanes.ts:311,322` | readable channels, hidden slugs, own lanes | `sockets/sessions.ts:984`, `sessions.shared.ts:663,1301`, `sessions.messages.ts:109,175,258,2076,2562`, `sessions.turns.ts:136`, `sessions/offerMessage.ts:132`, `lanePush.ts:92` |
| `laneViewWhere` / `laneViewAllows` / `filterRowsForView` `lanes.ts:367,353,379` | the SQL or row filter for a view | the same message reads; `channels/attention.ts:100,116` |
| `audienceHiddenSlugsFor` `lanes.ts:106` | slugs a viewer may not read | `lanes.ts`, `sockets/sessions.ts:569` |
| `laneReadersOf` `lanes.ts:390` | who may read one channel | `lanePush.ts:49,69,81` only |
| `laneScopedRecipients` `channels/lanePush.ts:37` | narrow one push | `broadcastHelpers.ts:287`, `sockets/sessions.ts:921`, `sessions/turnOrderPush.ts:153` |
| `broadcastToSessionUsers` `sockets/utils/broadcastHelpers.ts:220` | roster, lane cut, prompt / scene-text / model-id shaping, interest gate | about 60 push sites |
| `promptReaders` / `withoutDebugMeta` `messages/debugMeta.ts:26,121`; `withoutSceneText` `scenes/sceneListShape.ts:25` | who reads prompts; owner-only scene text | `broadcastHelpers`, `sessions:view`, `scenes.ts:308` |
| `redactConnections` `connections/visibility.ts:276`; `RESTRICTED_INTEREST_PREFIXES` `src/lib/shared/sockets/interest.ts:516` | plumbing is administrators only | every emit exit; `interest.ts:313` |
| `SCOPED_EVENTS` / `GATED_EVENTS` `shared/sockets/interest.ts:80,610` | does a socket want this event and scope (not an access check) | `emitToUser`, broadcast helpers |
| `callerHearing` / `callerView` (`sockets/state.ts`), `annexViewFor` (`sessions/annexViews.ts`), `declaredAudiences` `sessions/annexFields.ts:174` | which stats and annex fields a person reads | `state:*`, `sessions:annex` |
| `canViewMedia` `media/access.ts:49` | may this person fetch a file | `src/routes/media/[id]/+server.ts`, `/info` |
| `assertReadableBook` / `lorebookAccessFor` `utils/ownedBook.ts:157,104`; `providedBooksReadableBy` `plugins/providedMarks.ts:273`; `ownBookAccessFor` `lorebooks/ownBook.ts:627`; `relayToBookReaders` `sockets/utils/bookReaders.ts:24`; `canViewCharacter` | book and card reach | lorebook and character sockets (not audited per handler) |
| `forPeople` `pipelines/runtime/host.types.ts:405` | marks a halt sentence as fit for members | run halts |

### 2. Exits
| Exit | Handler | Sensitive content | Primitive | Verdict |
|---|---|---|---|---|
| `sessions:view` / `get` reply | `sockets/sessions.ts:508,984–1073` | rows, channels, prompts | lane view + `readsPrompt` | correct for rows |
| `sessions:refresh` push | `sessions.shared.ts:1397` | whole dossier built once, every lane | `lanePush.ts:84–120` cuts two row arrays only | partly |
| `sessions:messagesPage`, `channelLanes`, `laneRead`, `sessionMessage`, `playedDates` | `sessions.messages.ts:82,158,243,2033,2533` | rows, scene names | lane view | correct |
| `sessionMessage` / `sessionMessageDelta` push | `pipelines/runtime/liveRow.ts:298,310` + ~15 sites | row | `lanePush.ts:46` | correct |
| message verbs by id (update, delete, regenerate, extend, swipe, cancel) | `sessions.messages.ts:562–1853` | row text; refusal words | acting rights; no lane check seen | unverified |
| `sessions:turnOrder` reply and push | `sockets/sessions.ts:921`, `turnOrderPush.ts:178` | entries per channel | `lanePush.ts:58` | correct for `order[]`; other fields unverified |
| `sessions:runStatus` | `pipelines/runtime/runStatus.ts:405,434`, `runsInProgress.ts:269–289`, `pipelines/routines/run.ts:171` | `reply.channel`, "‹speaker› is typing", `readsMessageId` | none (`lanePush.ts:80` reads only a top-level `channel`) | **not narrowed** |
| `sessions:runEnded` | `sessions.pipelines.ts:844` | outcome, plain reason | plain words only | n/a |
| `sessions:actions` reply and push | `sessions.pipelines.ts:1326,1423` | venues per caller; `rewind` shared | audiences per caller; `sharedRead` | venues correct; rewind: cpl-C-fix |
| `scenes:list`, `cues`, `scenedMessageIds` | `sockets/scenes.ts:221–329,1120–1158,3166–3231`, `scenes/boundaryWatcher.ts:1320` | scene names, ranges | membership; text for owner | **not narrowed** (released) |
| `scenes:openScenes` | `sockets/scenes.ts:3366–3432` | name, channel, cast names, evidence words of every open scene | membership only | **not narrowed** (released) |
| scene verbs by id | `sockets/scenes.ts:339–3268` | scene by id | membership or owner | unverified per channel |
| `scenes:listByLorebook` | `sockets/scenes.ts:1168` | scenes of a book | `assertReadableBook` | by book, not channel; unverified |
| `sessions:rowChanged`, `sessions:list` | `sessions/rowPush.ts:114`, `rowProjection.ts:101` | last line | `main` only by SQL | correct |
| `sessions:attendance` | `sessions/attendance.ts:161,206` | who has it open | `mayOpen` | fixed today |
| `sessions:userTyping` | `sockets/sessions.ts:243–267` | name of typist | membership | channel field unverified |
| `state:get`, `ledger`, `changed`; `sessions:statTrail`; `sessions:annex` | `sockets/state.ts:1333,1477`, `state/announce.ts`, `statTrail.ts:72`, `sockets/sessions.ts:1108` | stats, annex fields | hearing and annex audiences per caller | correct by their own rule; not by channel (unverified) |
| `sessions:routineLog`, `sessions:places` | `sockets/routines.ts:75`, `sessionPlaces.ts:319` | routine reasons; places | membership; reasons shaped for the reader | plumbing correct |
| `sessions:recordedEvent` | `sessions/recordedEventPush.ts:44` | a package's own payload | none | not narrowed; rule unclear (VS4) |
| `/media/[id]`, `/media/[id]/info`, `/session-assets/[id]` | `media/access.ts:71–74` | any file of the session | membership | **not narrowed by channel** (VS2) |
| private messages | `conversations/store.ts`; `media/access.ts:66` | conversation rows, files | conversation membership | sampled only |
| task queue, activity | `sockets/taskQueue.ts:23`, `activity.ts:60–67` | runs, connections | administrator; own rows | correct |
| `sessions:promptTokenCount`, `sessionPresets:*`, `sessions:functions`, `settingsForm` | `sessions.messages.ts:2126`, `sessionAdmin.ts`, `sessions.pipelines.ts:1514`, `sessionSettings.ts:23` | plumbing | administrator checks present | sampled |
| lorebooks, cast Memory, lines, characters, plugin frames, `/plugin-data`, exports | — | — | table 1 | **not audited in this pass** |

### 3. Leaks not already fixed, by severity
1. **Run status names a hidden channel and its speaker — released** (the frame shape is in `v0.6.0-pr-8`). `runStatus.ts:405,434` sends `reply: { channel }` and the filled status to every member; `lanePush.ts:80` narrows only on a top-level `channel`. A guest learns an owner-only channel's slug and that its character is answering. Confirmed by reading; needs a test that the owner-only reply road sets `reply.channel`.
2. **`scenes:openScenes` — released.** `scenes.ts:3366–3432`: any member, a guest included, gets every open scene's name, channel, cast names and evidence words. Confirmed by reading. With `scenes:list`, `cues`, `scenedMessageIds` (same class).
3. **Session files by id — released.** `media/access.ts:71–74` lets any member fetch any file whose `sessionId` is theirs, whatever channel or lane its row is on. Likely; needs a test (do attachments on a hidden channel carry `sessionId`; are ids guessable). Rule: VS2.
4. **Dossier fields beyond rows.** `sessions:refresh` is built once for one viewer (`sessions.shared.ts:1298,1397`); `composerStates` (keyed by lane, with a person) and `settledLine` reach every member uncut. Likely; needs a test.
5. **Package events** (`recordedEventPush.ts:44`): a package's payload from a run on a hidden channel goes to all. Depends on VS4.
6. Message and scene verbs by id acting on rows of a channel the caller cannot read. Unverified.

### 4. Structural patterns
- `lanePush.ts` recognises payloads by shape (`sessionMessage`, `turnOrder.order[]`, top-level `channel`, two row arrays); any other shape passes through whole (`lanePush.ts:122`).
- `sharedRead` (`sessions.pipelines.ts:1302`): one read for every member. `buildSessionRefresh(sessionId, userId, false)`: one member's dossier sent to all. `buildSceneCuesReply(sessionId)` takes no viewer (`scenes.ts:2734,2997,3207,3268`).
- Reply handlers do the two-statement access check and then read by session id; only message reads add a lane view.

## Part B — the plan (next sprint)

### 5. One owner ★
`sessions/purview.ts`, type `SessionPurview`, `purviewFor(db, sessionId, user)` ("purview" is unused in `src`, the SDK and NOMENCLATURE; "audience", "lane view", "hearing" stay as the parts it is built from). One object: `role` (owner, guest, none), `isAdministrator`, `channels` (the existing `LaneView`), `reads(channel)`, `where(column)`, `readsPrompts`, `seesPlumbing`, `conversationIds` (lazy). It wraps today's helpers. Cost: today a guarded read pays 2 statements (access) + 1–3 (lane view); the purview is one statement plus the lane register read only when the genre has personal lanes and the portrayals read only for participants channels; kept per socket per session, dropped on guest add/remove, lane opened, seat change, genre change. For pushes `purviewsOfRoster(sessionId)`: the roster and every member's lanes in 2 statements per push.
Rule: every session-scoped reply and push states a **treatment** in one table: `same` (provably identical for all), `readers(channelOf)` (drop non-readers), `cut(fn)` (pure per-recipient cut of a payload built once), `own` (built per caller). `broadcastToSessionUsers` refuses an event with no treatment. Shared payloads: build once, tag each part with its channel, cut per person (no statement per recipient).

### 6. Enforcement
Exists: `shared/sockets/gatedEvents.test.ts`, `scopedReplies.test.ts` (lorebook families only), `channels/audience.int.test.ts`, `lanes.int.test.ts`, the rewind shared-read tests, `*.interestGate` tests. Missing: a treatment table, an enumeration of session events, a canary run. Add: (a) a conformance test that registers every handler against a recording socket and fails for any session-scoped event absent from the treatment table (and a source scan of every event passed to `broadcastToSessionUsers`); (b) a canary test: one fixture session with an owner-only channel, a participants channel, two personal lanes, a private message, a rewound turn, a benched seat and a branch, each holding a unique string and known ids; drive every reply and push as owner, lane member, guest and stranger; no payload to a person contains a forbidden string or id.

### 7. Lanes
| Lane | Work | Size | Sprint |
|---|---|---|---|
| `vis-pr9` | run status narrowed by `reply.channel`; `scenes:list` / `cues` / `scenedMessageIds` / `openScenes` narrowed per recipient; tests for leaks 3, 4, 6 (find, fix only what is confirmed and needs no ruling) | one supervisor | **this sprint (pr-9)** |
| cpl-C-fix | the rewind state | worker | this sprint |
| `vis-2` | files follow their row's channel | worker | after VS2 |
| `vis-3` | `sessions/purview.ts`, the treatment table, the canary fixture in report mode | supervisor | next |
| `vis-4a–e` | migrate one family each: messages; scenes and cues; runs and turn order; dossier, actions, rewind; state, annex, routine log | worker each | next |
| `vis-5` | lorebooks, characters, plugins: audit and migration | supervisor | next |
| `vis-6` | conformance and canary made strict | worker | next |

### 8. Decisions for the owner (questions page VS1–VS4)
VS1 a run on a channel someone cannot read: do they learn the session is busy? VS2 files on a hidden channel or another member's lane. VS3 an administrator who is a guest. VS4 package events from a hidden channel's run.
