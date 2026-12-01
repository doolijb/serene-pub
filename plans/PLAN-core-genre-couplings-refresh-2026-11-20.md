# PLAN — Phase 3 refresh: core stops special-casing genres (read-only pass, 2026-11-20; nothing built by it)

Refreshes `PLAN-core-genre-couplings-2026-11-17.md` against today's code and rulings G3A–G3E. Where the two differ, this file wins. 3.6 and 3.8 are built (`cpl-A`); 3.1–3.5 and 3.7 are not. Nine lanes remain, five of them in the SDK.

Paths: app = `src/lib/server/`, `sdk:` = `../serene-pub-sdk/sdk/src/`, `cat:` = `../serene-pub-sdk/core-catalog/src/`. Checked by grep and line reads; nothing run. Every brief re-verifies its lines.

## Rulings (programme 327–357, owner, quoted)
- **G3A** (2026-11-18): "Several story channels, each with its own scenes and rounds" — "The turn order dictates the order of when cast/envoys respond to user messages. The genre/pipelines handle where they pull messages from. Events and routines can bypass turn order by design and even pull in benched users if designed to, I.e. a city living on in the background."
- **G3B** (2026-11-18): "One round, stated by the genre's turn-order pipeline".
- **G3C** (2026-11-18): "Read aloud, the scene hook and goals become registrations a genre or preset can drop; vectorization and the form re-check stay in core" — "Yep, they should registered to the event at the end of a reply. Vectorization remains managed by core for now. We have several retrieval options so a lack of vectors shouldn't break anything, only degrade unless a custom node queries only for vectors etc."
- **G3D** (2026-11-18): "Got it. Yes, something like honor mode would be a genre setting that it's pipelines can reference, etc."
- **G3E** (2026-11-18): "Remove the two that nothing declares; keep the one in use".

## 1. State per item
**3.1 Not built.** No story-channel helper; `channelLoreRole` is read only by `sessions/turnYield.ts` and `pipelines/runtime/loreSources.ts`. `main` is fixed at: scenes — `scenes/boundaryWatcher.ts` 387, 503, 800, 1028, 1358; `scenes/sceneSummaryDue.ts` 94; `scenes/earlierScenes.ts` 61; `sockets/scenes.ts` 2884–2928; `cat:shared/sceneBoundaries.ts` 79. Settle, close out, summaries — `sessions/settle.ts` 173; `sessions/closeOut.ts` 36, 52; `sockets/summarize.ts` 150; `pipelines/runtime/host.read.summarize.ts` 239; `sessions/tableLine.ts` 48. Turns and rounds — `pipelines/routines/turnTally.ts` 42, 190; `moments.ts` 56–61, 115, 407 (only `STORY_LANE` gets seats, so only it has rounds); `evaluate.ts` 510; `sessions/rewind.ts` 90, 154, 180, 363, 915–927.

**3.2 Not built.** `rulesets/rounds.ts` 20–37 counts one assistant row on the default channel; read at `rulesets/resolve.ts` 591 and `rulesets/engine.ts` 2380, 2423 (`startedAt.turn`). `turnTally.ts` 29–31 flags the collision.

**3.3 Not built.** Core reads by name: `characterDetail` (`pipelines/runtime/host.read.sessionCast.ts` 666); `showDice` (`messages/diceWords.ts` 27, 144; `host.ts` 811, 2371); `authorsNote` (`pipelines/prompt/templateContext.ts` 206); `narratorInterjections` (`host.ts` 3577); `keepEveryTurn` (`messages/verbs.ts` 663, 790; `sessions/settings.ts` 375); sheet and item latitude (`state/handEdits.ts` 133–138, 201–202); `tools` plus family `assistant` (`pipelines/runtime/tools/webTools.ts` 230–232; `writeTools.ts` 176). `autoAdvance` and `turnMode` are confined to the turn-control files.

**3.4 Not built.** In `pipelines/runtime/sessionEvents.ts`: form re-check 296–307 (stays, G3C), scene hook 317–335, read aloud 341–350 (gate `speech/onMessageSettled.ts` 197). Goals fire at `host.ts` 1160–1167 on any `core` annex write, not at the end of a reply. Vectorization `host.helpers.ts` 56–72 (stays). `sdk:registrations.ts` has routine groups (203, 318) and no listener form.

**3.5 Not built.** `sessions/goalsReached.ts` 24, 58 (`story-goals`); `sessions/tableLine.ts` 20 (`table`; the slug is catalogue-only, `cat:shared/ui/conversation/tableChannel.ts`); `messages/permissions.ts` 137–165 finds lane membership by annex shape while `channels/lanes.ts` 265 `laneOwner` exists.

**3.6 Built** (`cpl-A`): `src/lib/shared/sessions/standardGenre.ts` 2; host sites read it (`host.ts` 919, 1840, 4387, 6488; `runTurn.ts` 1672). Remainder: a stale comment at `pipelines/entities/sessionGenres.ts` 5. Unverified: whether `client/admin/sections/session-genres/NewPage.svelte` 38 (`CHAT`) is a fallback or a template.

**3.7 Not built** (ruled, G3E). `turnSeatChanges`: `sdk:descriptors.ts` 1067; `sdk:genres.ts` 1212; `sdk:events.ts` 1501; `sdk:cadences.ts` 1497; `routines/moments.ts` 137–142, 413–427; `evaluate.ts` 217–218. `forms.modelAnswers`: `sdk:descriptors.ts` 1002; `runtime/fireAction.ts` 722, 1411; `runTurn.ts` 1626–1636. `castFromLorebook` stays (a genre in a sibling package declares it).

**3.8 Built** (`cpl-A`): `pipelines/registrations/summaryRegistration.ts`. `GenreDecl.summarize.scene` remains as the fallback (`sdk:genres.ts` 490; `scenes/liveScenes.ts` 2549–2575).

## 2. Where the 11-17 plan is stale
- Its ★3.1-A (one story channel, an SDK refusal of a second) is overturned by G3A. The SDK already accepts several `lore: 'story'` channels (`sdk:descriptors.ts` 1680 only refuses `main` being anything else): no SDK rule changes; the helper returns a list.
- Rounds per story channel: the tally document is keyed by lane and open scenes are unique per session and channel (`db/schema.ts` 5052); what is missing is seats for lanes other than `main`.
- `cpl-A` is done. Turn controls `tc-1a…k` and routine groups `rg-1a…f-a` are built; `rg-1f-b` is held on RGN6.
- 3.4's "listener handles" does not match G3C (registered on the end-of-reply event).
- Its ★3.3 and ★3.7 are ruled (G3D, G3E).
- No shipped channel declares `lore` by literal; all five genres resolve to `main` alone.

## 3. Remaining lanes, in build order
| Lane | Changes | Owned | Size | After | Data / SDK | Shipped identical |
|---|---|---|---|---|---|---|
| `cpl-B` | 3.7: remove `turnSeatChanges` and `forms.modelAnswers` | the 3.7 sites, their tests, INTEGRATING §6 | small | — | Removes two published names (ruled G3E). No stored data. An installed genre row still carrying them is ignored with a warning, never refused | yes |
| `cpl-C` | 3.1 turns and rounds: `storyChannelsOf(shape)`; seats and rounds per story lane; `round-ended` names its lane; Back | new `channels/storyChannels.ts`, `routines/moments.ts`, `turnTally.ts`, `evaluate.ts`, `sessions/rewind.ts` | medium | B | `turn_tally` gains rounds on more lanes (additive; second-boot test). Payload gains a field | yes |
| `cpl-D1` | 3.1 scene boundaries: watcher, cue default, scenes routine per story channel | `scenes/boundaryWatcher.ts`, `host.ts` ~4685/4755, `cat:shared/sceneBoundaries.ts` | medium | C | New spec version; hash moves; SDK lane | yes |
| `cpl-D2` | 3.1 summaries, earlier scenes, settle, close out, Summarize all | `sceneSummaryDue.ts`, `earlierScenes.ts`, `settle.ts`, `closeOut.ts`, `sockets/scenes.ts` 2872–2930, `sockets/summarize.ts`, `host.read.summarize.ts`, `tableLine.ts` 48 | medium | D1 | none stored | yes |
| `cpl-E` | 3.2: delete `rulesets/rounds.ts`; rulesets read the tally's round on their lane | `rulesets/rounds.ts`, `resolve.ts`, `engine.ts` | medium | C | Stored `startedAt.turn` in attribute values: read both forms, no rewrite; test that old pieces expire as before | **no**: group sessions with rulesets change (ruled, G3B) |
| `cpl-F` | 3.4 with 3.5's goals: read aloud, scene hook, goals as catalogue registrations with host outlets; goals key becomes a param | `sdk:registrations.ts`, `cat:genres/defaults.ts`, `sessionEvents.ts` 317–350, `host.ts` 1160, `speech/onMessageSettled.ts`, `goalsReached.ts` | large: split SDK+catalogue / host | `rg-1f-b`, D1 | New published specs; genre rows re-project at boot | yes, pending CP2, CP3 |
| `cpl-G` | 3.5 rest: table slug into the SDK; `laneMemberOf` reads `laneOwner` | `tableLine.ts`, `messages/permissions.ts`, new boot pass, `sdk:` export | small–medium | F | Boot pass files old map lanes into `channel_lanes`; second-boot test. New SDK name | yes |
| `cpl-H1` | 3.3 play rules (G3D): shape properties naming the genre's fields | `verbs.ts`, `settings.ts`, `handEdits.ts`, `webTools.ts`, `writeTools.ts`, `sdk:descriptors.ts`, `cat:registry/genres.ts` | medium | G | New published shape properties; `genre_fields` keys unchanged | yes |
| `cpl-H2` | 3.3 prompt and turn shaping: step params wired from the genre's fields | `host.read.sessionCast.ts`, `diceWords.ts`, `templateContext.ts`, `host.ts` 811/3577, genre specs | large: per genre | H1 | Spec versions bump; no stored data | prompts must stay byte-identical |

SDK lanes run one at a time: B, D1, F, G, H1. A full run every two or three lanes. Each lane: cold review first; NOMENCLATURE §25 in the same change.

## 4. Open with the owner (questions page, group Phase 3)
- **CP1** — which round `session.round` reports when a genre has several story channels.
- **CP2** — goals announce on a hand tick today; G3C puts goals on the end-of-reply event.
- **CP3** — a plugin genre that registers none of read aloud, the scene hook or goals.
- **CP4** — Back with several story channels.
- **CP5** — close out and settle with several story channels.
- **CP6** — carried from `cpl-A`: retire `GenreDecl.summarize.scene`; a switched-off summarize registration and a pressed Summarize.
CP1, CP4 gate `cpl-C`; CP5 gates `cpl-D2`; CP2, CP3 gate `cpl-F`; CP6 gates nothing yet. `cpl-B` needs none.

## 5. Risks
**Data in users' hands (0.6 is released):** `cpl-E` changes how long a running timed effect lasts in group sessions (old `startedAt.turn` values keep their reply count until they expire). `cpl-G` moves lane membership (a lane missed by the boot pass locks a player out of editing their own lines). `cpl-C`: a wrong replay rewrites `turn_tally`, shifting routine cadences and Back's unit. `cpl-D1` moves a spec hash (sessions holding per-session changes to the scenes routine need a carry-over test).
**Plugin authors:** `cpl-B` removes two published names (unverified whether an installed row carrying them is refused or ignored at load: it must be ignored with a warning). `cpl-F` could silently drop read aloud and scenes for installed plugin genres (CP3). `cpl-H1` changes where play rules are read (warn at SDK build and at install).
