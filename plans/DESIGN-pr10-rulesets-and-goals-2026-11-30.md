# DESIGN pr-10 — rulesets overhaul and goals out of core — proposal, 2026-11-30

**Status: a proposal for the owner. Nothing is built. No lane starts until the questions below are ruled** (questions page, group "pr-10", ids PT1–PT20).

Opened by the owner on 2026-11-30 ("go ahead and start working on the pr-10 queue"). Direction given 2026-11-23 and 2026-11-24, quoted in `plans/briefs/BRIEF-pr10-inventory-COMMON.md`. Facts: four read-only inventories of the code as it is today:
- `plans/INVENTORY-pr10-ruleset-surface-2026-11-30.md`
- `plans/INVENTORY-pr10-turns-effects-2026-11-30.md`
- `plans/INVENTORY-pr10-actions-2026-11-30.md`
- `plans/INVENTORY-pr10-goals-2026-11-30.md`

The inventories are from reading code; nothing was run. Each lists what it did not verify.

## What is wrong today, in five sentences

1. About 491 SDK names touch rulesets from outside a ruleset definition, about 130 of them used by nothing, and the engine still runs an older shape that every newer declaration is converted back to.
2. "Turn" and "round" have five meanings; core has one sound definition of each (stored per story channel), and the rules engine, a ruleset's time section and the Dungeon Crawler each keep another.
3. Timed effects count down only when a rules moment happens to write something, only for the characters it names, never at Words only (Story's default), never for round-long effects in Story and the Lair, and never for scene-long or rest-long ones.
4. "Action" has seven senses; the in-fiction action (what a character does on a turn) exists only as a prompt sentence, and nothing records, counts or charges for it.
5. Core names Story's goals in six places and the SDK in one, though most of goals is already Story's own code.

## The proposal

### A. The ruleset is a shell with five interfaces
Outside a ruleset definition, exactly these remain:
1. **Define**: one way to declare a ruleset (sections), with the document as its data form for plugins and Admin.
2. **Ask**: the one door a pipeline hands actions or changes to and gets blocks, facts or changes back.
3. **Values**: read and write values, and the wire rows widgets draw.
4. **Genre statement**: which rulesets a genre allows or recommends, and how strict it offers.
5. **A read-only view** of the ruleset's sections as plain data (the "not a complete black box" part), so genre scripts and widgets can label and branch.

The engine reads sections only; Freeform is rewritten in sections; the names the engine knows today (`hp`, the spell-points pool, the 480-minute long rest, six-second rounds) become things a ruleset declares; the Dungeon Crawler's reading of a ruleset stops being laid on every genre's inlet by core. Stored rulesets, sessions and values do not change shape.

### B. Core defines turn and round; one shipped node runs the rules
- Core's turn and round (the turn tally's) are the only ones. The engine's own reply count and the ruleset's "a round is N seconds" retire; story time per round stays the genre's round worth.
- One shipped node, placed by a genre: "run the rules over the lines since my mark, per turn or per round", with two switches (narrative changes, calculated changes). It keeps a stored mark, which Back winds back. It always hands the rules the turns and rounds passed and every holder, so an effect's countdown no longer depends on the model reporting a change.
- Effects count core rounds by default and end early on a named condition: a rest taken, a scene closed, the holder's turn ended, or something consumed (the potion). Scene-long and rest-long effects get an ending.
- Effects a 0.6 session already holds are converted once at start-up.

### C. Actions are declared by the ruleset and recorded on the turn
- A ruleset declares its actions as data: key, label, what it costs or consumes, how many a turn or round allows, how many are needed.
- A turn carries the actions taken, recorded per version of the reply as a row beside the message (the existing message-parts table: no migration; Back, delete and swipe already follow it; branch copy needs one line).
- Core widgets are derived from the declaration (P5): chips in the composer with the remaining budget, an actions strip on the message with an edit, spent and remaining on the turn line. A genre's node setting says who fills the record: pulled from the prose by a node, added by the person, or both. Core never parses prose.
- Today's "actions" (buttons, menu entries, slash commands such as Narrator) take another word in the UI; code names stay.

### D. Goals leave core through four general seams
None is goal-shaped: which keys changed, on the annex-changed event; a general "tell the session's members" outlet; a general marker for a line that takes no turn and is not read aloud; switches a pipeline declares on its own step. Then Story's catalogue owns announcing; core deletes its goals function. The note, its ticks, both switches and old announcement lines keep working.

## Proposed order (question PT20)

1. **Goals seams 1 and 2, then the goals move as far as it goes** (small; independent).
2. **Turn, round, the node, effects** (medium-large; app 600–900 lines, SDK 500–800). Fixes the no-turn marker and the declared switches that finish the goals move.
3. **Actions: record, declaration, widgets, the word** (large; three parts of 500–900 lines each).
4. **One shape and the narrowed surface** (largest, mostly invisible: an engine port across about 6,000 lines and 38 test files, 1,500–2,500 lines of legacy view removed).

Step 4 is the one your aim ("complexity for the codebase and modders") is most about, and the riskiest to do while steps 2 and 3 change what the engine does. Doing it last means it ports the new behaviour once.

## Assumptions made (say if wrong)

- Minute, hour and day durations stay, ending on the story clock as they do today.
- The 16 functions the engine implements natively stay native in pr-10.
- Attributes without a ruleset (`definePluginAttributeSlot`, used by three plugins) stay as a small separate interface.
- The showcase games (Twenty Questions, Whodunit, Battleship, Writing Room) are not moved onto rulesets.
- No published name that any plugin in the workspace uses is removed without a question.

## Not yet known (to verify before briefing lanes)

- Whether the Dungeon Crawler's story turn closes a core round each time.
- Which table holds the list values that carry timed pieces (the size of the start-up conversion).
- Whether stored script bodies on pubs depend on old-shape names.
- Whether a run started by an event registration already counts as a routine's (then the announcement line already takes no turn).
- The statement cost of the goals listener and of the node (the reply-end reference fixtures will move; the re-record rule applies).

## Challenger round — 2026-12-01 (one round; all five accepted). Where this section and the text above differ, this section wins.

1. **Stored data (accept).** "Stored rulesets, sessions and values do not change shape" (section A) is wrong as written. The plan needs a stored-data list, each item with its upgrade or read-time reading, the step it ships in and a second-boot-changes-nothing test (owner 2026-10-05: "Any change to stored data or ids ships with a forward migration or boot pass, plus a test that a second boot changes nothing"):
   - stored ruleset documents (`rulesets.draft` / `published`, `ruleset_versions`) carrying `time.unit`, `roundSeconds`, `time.turns`, `PieceDuration` units and expiries, and Vis Itineris's `actionCost` / `activation`;
   - held timed pieces in session values (`duration.startedAt`, `spent`);
   - goals: notification rows of kind `core:notification/goal-reached@1`, the Story sweep's duty values `goals` / `goalReached` in `registrations.values`, `metadata.goalReached` on old lines;
   - a behaviour change on upgrade, to be said in the release notes: existing Story and Lair sessions start ending effects that never ended before.
2. **The node's mark on every undo path (accept).** Back alone is not enough. The mark follows the tally's rule on each path: re-counted from rows on Back, Forward (`sessions/rewind.ts:916-923`) and branch (`sessions/branch.ts:637-640`; a branch copies no registration rows), and wound back to before a replaced line on regenerate and a new version (`sockets/sessions.messages.ts:1092, 1750`), or the countdown is anchored to the round, not the line. The mark has one owner (P2): not the routines module's `{cadence, at}` state row (`pipelines/routines/state.ts:2-31`), unless that module writes it.
3. **Goals order (accept).** A run started by an event registration records `trigger_family` "event" (`pipelines/runtime/sessionEvents.ts:1176-1180, 1274`), so a line written by a Story listener would take a turn, could close a round (waking Story's after-each-round reckoning, a model call) and would be read aloud. The no-turn marker therefore ships **with** the announcing, not after it; it is one metadata key on the `isGreeting` pattern (`moments.ts:68`, SQL :105-106) and does not depend on the turn and round design. Until then core keeps its goals function. "Not yet known" item 4 is answered: no.
4. **Actions (accept).** (a) The new concept gets a qualified internal name in the same change as the UI word, and the provisional "rules action" (NOMENCLATURE.md:1836) is settled with it (§24.3 "Never ship a second meaning"; §24.6 labels "must not contradict" internal names). (b) Stepping back to an earlier version restores no state today (`swipe-message`, `pipelines/runtime/host.ts:6117+`), so an earlier version would show its actions without their costs: question PT14, stated in the plan. (c) The branch copy is "one line" only if the record names no ids; branch remaps seats and entries (`branch.ts:479, 660-690`) but copies parts as they are (:713-735), so the record gets a remap.
5. **Order (accept).** The engine reads only the old shape (`src/lib/server/rulesets/types.ts:11-25`; sections reach it through `sectionsConventions` and `sectionsLegacyView`, `sdk/src/rulesetSections.ts:1202, 1339`). Doing the port last would make steps 2 and 3 mirror every new declaration into old-shape types, then delete them. **Revised order:** (0) port the engine to sections, changing no behaviour and removing no names, gated by the existing 38 test files; Freeform rewritten in sections with a test that its derived `core:entry/freeform.*` ids survive; (1) goals; (2) turn, round, the node, effects; (3) actions; (4) remove the names nothing uses, after the owner's call (PT3).

Also from the challenger: CE1 (owner 2026-11-21, "Three turns as the turn order counts them…", note "Should offer both options, turn and round") was not superseded (CE3 was) and is quoted beside the 2026-11-23 direction in PT4. The legacy-view functions are in `sdk/src/rulesetSections.ts` (`sectionsConventions` :1202, `sectionsSettings` :1242, `_entryTypeAsRepertoire` :1297, `sectionsLegacyView` :1339), not `rulesets.ts` as the surface inventory says. The engine's own reply count reads the mirror table `schema.messages`, and the goal line (role assistant on main) is counted by it today. No plugin in the workspace uses a ruleset, duration, `sweepDuties` or `ruleset-resolve` name.

### What can be built without presuming any answer
- The engine port to sections with no behaviour change and no name removed (step 0).
- Freeform rewritten in sections, with the id-survival test.
- The "changed keys" field on the annex-changed event (goals out of core is ruled: CF4 2026-11-23, CF9 2026-11-24); its name is a ★.

### What waits, and on which question
Notify-members outlet: PT18. No-turn marker: PT17 (and its name). Declared switches and removing the two settings from the sweep step: PT16, PT19. Deleting core's goals function: the marker and the outlet. Retiring the engine's own count: PT4, PT8. The node: PT5, PT6, and the mark rules above. Scene and rest endings: PT7. Named fallbacks made declared, the genre summary leaving core, the read-only view: PT2. Unused names: PT3. The action record: PT10. Widgets: PT13, PT15. The word: PT11. Folding "rules action": PT12. Stepping back a version: PT14. The Crawler's round: PT9. Reach: PT1. Order: PT20.

## Verified 2026-12-01 (read-only; the seven open facts)

1. **The Dungeon Crawler's round is not core's round** (inferred from code; no test plays the Crawler against the tally). Solo: one core round closes per Narrator reply. With two or more heroes core closes more rounds than the Crawler plays: the Crawler seats nobody (`core-catalog/src/genres/dungeon-crawler/turnOrder.ts:27`), its script writes an empty order until every live seat has declared (`roundScript.ts:144-151`), and core closes a round when every member of seated ∪ persons-who-spoke has a turn (`turnTally.ts:136-147`), so a hero who is not the last to declare closes a core round by their own line. Counting effects in core rounds would end them faster in multiplayer Crawler sessions: PT9 is a real design item, not a rename. Also: `advance` runs only on turns whose plan moves minutes (`story.ts:949, 1455`), not every story turn.
2. **Timed pieces are stored in `attribute_values.value`** (jsonb `{ "v": [pieces] }`, keyed by owner kind, owner id, slot id; `db/schema.ts:10831-10846`), versioned per write, per session and per lorebook line. Four shapes (`engine.ts:2324-2356`): nested `duration`, flat on the piece, a reference's `overrides.duration`, a reference's flat `overrides.startedAt` / `spent`. They are also inside Back's record (`session_messages.rewind_taken`, `schema.ts:3233-3248`) and proposals (`state_proposals.payload`, `schema.ts:10986-10993`), and possibly `zone_contents.entries[].fields` (the engine does not time those). **The start-up conversion spans three stores**, every branch and session layer. Precedents: `db/dataUpgrades/0119_rulesets_functions.ts:128-170`, `0126_genre_slots_retire.ts:148-194`; neither rewrites pieces in place across all rows.
3. **A stored script body never sees the ruleset document** (`ruleset` is the id string). It depends on envelope fields the host derives from the old view: `degrees` (from `normaliseRuleset(...).conventions.degrees`, `rulesets/functionRun.ts:745`), and for legacy bodies (`pipeline_scripts` rows by `seedKey`) `values` keyed by selector, `pieces` keyed by repertoire id, `check.method { key, kind, options }` (`rulesets/scripts.ts:33-45, 182-197, 401`). **The port must keep every envelope field identical.**
4. **A run started by an event registration records `trigger_family = 'event'`** (`sessionEvents.ts:1176-1180`; only `routines/run.ts:306` writes `'routine'`): its line takes a turn, fires message-completed and message-settled (read aloud and the scene watcher listen there). Today's goal line avoids all of it (`insertLegacy` plus a broadcast, `sessions/goalsReached.ts:104-120`).
5. **`consume` is implemented**: declared at `sdk/src/repertoires.ts:122, 131, 281`; `pieceUsed` → `spendPiece` takes one off `uses`, else `count`, else removes the piece (`rulesets/engine.ts:1762, 1810, 1851-1878`); a `spend` op at :2217-2232. The actions inventory's "nothing counts" is wrong for consumables.
6. **No session or transcript export exists.** A per-version record must ride branch copies and Back's `rewind_taken`.
7. **Nothing shipped turns either goals duty on** (contract defaults false, `contracts/src/tasks.ts:5294-5299`; Story registers the sweep with no values, `core-catalog/src/genres/defaults.ts:282`). Stored form: `registrations.values = { "duties": { "params": { "goals": …, "goalReached": … } } }`, a value bare or `{ value, lock?, askAtStart? }` (`registrations/values.ts:158-163`); leftover rows in `pipeline_node_overrides` are also read (`routines/sessionRoutines.ts:101-114`).

Also found: three round counts exist, not two: the engine's own (`rulesets/rounds.ts:20-37`, assistant rows on main, including greeting and "Goal reached" lines) is what `startedAt.turn` stamps, so existing marks do not map one to one onto core rounds.
