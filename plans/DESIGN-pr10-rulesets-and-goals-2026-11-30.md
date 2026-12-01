# DESIGN pr-10 — rulesets overhaul and goals out of core — proposal, 2026-11-30

**Status: a proposal for the owner. Nothing is built. No lane starts until the questions below are ruled** (questions page, group "pr-10", ids P1–P20).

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

## Proposed order (question P20)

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
