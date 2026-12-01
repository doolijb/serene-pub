# INVENTORY pr-10 — actions — 2026-11-30

Read-only; saved by the lead from the agent's final message (condensed). Brief: `plans/briefs/BRIEF-pr10-inventory-COMMON.md`. Paths: app = `/home/jody/github/serene-pub`, SDK = `/home/jody/github/serene-pub-sdk`. No tests run.

## What exists today: "action" has seven senses

1. **A press (the canonical sense).** NOMENCLATURE.md:535: anything a person or AI-voiced participant invokes, declared as `ActionDecl` (`sdk/src/actions.ts:324`) with venue, audience, quick, slash, `collects`, enabledWhen, presentWhen. Venues `composer · message · extra · widget · session-settings · pipelines · admin · review · form` (`actions.ts:279`). Identity `<spec slug>#<key>`. `docs/session-actions.md:3`: "Every button, menu entry and slash command in a session is an action".
2. **Core's built-ins and turn controls.** `CORE_ACTIONS` (`actions.ts:1213`): stop, edit, branch, retry, and `advance` (Continue), `pick`, `narrate` (slash `/narrator`), `retake`. `TURN_CONTROLS` at `sdk/src/descriptors.ts:477`.
3. **Genre presses** (`core-catalog/src`): Narrate (`genres/story/narrate.ts:227`), Look (`story/look.ts:67`), Side character (`story/narrateCharacter.ts:157`), Time passes… (`shared/timePasses.ts:66`), Rest (`dungeon-crawler/rest.ts:379`), Roll and Nudge (`lair/roll.ts:56`, `nudge.ts:48`).
4. **Plumbing words.** Trigger family `event · action · routine` (`sdk/src/registrations.ts:93`), `ActionHandle`, `register()`; run kind `action` (`sdk/src/status.ts:50`); "action pipeline" (NOMENCLATURE.md:186); `InteractionKind` `action`; card action `core:inlet/card-action@1`; the Actions widget `actions` (`core-catalog/src/registry/widgets.ts:1130`).
5. **Rules action (🚧).** An invokable ruleset function offered as a press (NOMENCLATURE.md:1836): `FunctionInvokable { label, description?, form? }` (`sdk/src/functions.ts:235`); one generic pipeline `core:spec/rules-action` (`core-catalog/src/rulesets/rulesAction.ts:25`), inlet `core:inlet/rules-action@1`. About eleven functions are invokable: Rest, Draw, Reduce, Restore, Set, Mark, Give, Take, Reveal.
6. **The in-fiction action (what the owner's direction is about).** It exists as prose only: `conventions.actions { perTurn, reaction, kinds }` (`sdk/src/rulesets.ts:239`); `core:function/actions-per-turn@1`, header-only (`core-catalog/src/functions/time.ts:236`); the engine only renders "A turn holds 3 actions and a reaction." (`src/lib/server/rulesets/engine.ts:597`); nothing counts or enforces. Costs are per-piece fields: Vis Itineris `actionCost` 1–3 and `activation` (`vis-itineris/repertoires.ts:231-232`), `RulesetCasting { pool, cost }` (`sdk/src/rulesets.ts:277`). A `consume` verb is named at `sdk/src/fit.ts:293` (declaration not traced).
7. **Speech.** The cue voice `action`: text between asterisks (`contracts/src/tasks.ts:5407`).

**The `actions` port of `core:task/ruleset-resolve@1` is overloaded three ways** (`contracts/src/tasks.ts:5082`): free text per owner key, tokenised to pick pieces and events (`rulesets/resolve.ts:344`, `engine.ts:763-800`; events are the hardcoded words `hit use rest equip turn traverse`, :779); the rules-action invoke payload (`resolve.ts:463`); a `{ replyShape: true }` flag (`resolve.ts:624`, used at `core-catalog/src/genres/story/respond.ts:1289`). No shipped genre passes actual turn actions to it.

**Published names carrying the word: 86 exported declarations** (sdk 44, core-catalog 40, contracts 2), plus `contributes.actions[]`, `spec.actions.<key>`, widget id `actions`, socket events `sessions:actions`, `sessions:fireAction`, `sessions:actionsSeen`.

## Storage and undo today

- Two message tables: `session_messages` is authoritative (`db/schema.ts:3015`); `messages` + `message_parts(step, revision, ordinal, type, data)` is the mirror (:3386, :3576). A swipe is a revision of step 0.
- Per-swipe data today is parallel arrays in `metadata.swipes`: `history`, `reasoningHistory`, `spriteHistory` (schema.ts:3094), `sectionsHistory` (`messages/projectLegacy.ts:59`), mirrored into parts.
- Native parts own step-0 ordinals ≥ 10, written at the active revision (`messages/store.ts:752`, `appendParts` :891); composer attachments already ride a sent line this way (`attachments/send.ts:152`).
- State is anchored per message, not per swipe: `retractStateAnchoredTo(db, id, "replaced" | "leaves")` (`state/write.ts:879`). Regenerate and a new swipe both call it with "replaced" (`sockets/sessions.messages.ts:1092, 1750`). Swiping back restores text only (:1500-1510): the earlier version's state changes are not put back.
- Back soft-holds rows and saves `RetractedState` JSON for Forward (schema.ts:3231, `write.ts:1106`). Branch copies legacy rows with metadata, but of native parts only attachment types (`sessions/branch.ts:711-725`). `session_imprints` is the existing anchored-row ledger (schema.ts:3528). No session or transcript export found (not exhaustively verified).
- Widgets (`core-catalog/src/registry/widgets.ts`): messages :58, turn-line :338, composer :376, stats :809, turn-order :1070, actions :1130, annex :1200. `MessageV1` serves parts to widgets (`sdk/src/widgets.ts:417`). Declaration-to-UI precedents: `ActionDecl.collects`, `FunctionInvokable.form`, the Stats widget.

## What the direction would change

A ruleset declares actions as data (key, label, cost: which stat or pool and how much, or which piece is consumed; a per-turn or per-round budget; an optional count needed), replacing the prose-only `conventions.actions` and the per-piece `actionCost`. A turn carries a structured list of actions taken, per version of the reply, which the handler reads in place of tokenised prose. The `actions` port is split. Sense 1 gets a new word, or a new UI label.

## Stored data and SDK names affected

A 0.6 pub holds: `included_actions` (schema.ts:6284, :8455), `seen_actions.action_key` (:6373), `pipeline_runs.trigger_family = 'action'`, registration subjects `<spec>#<key>`, slash names, layouts that place widget `actions`. A new action record is additive (rows need a migration; JSON in metadata needs none). Plugin authors use `contributes.actions`, `ActionDecl`, `spec.actions.x`, `register(…)`, `WidgetAction`, `actionIdentity`.

## Options

**A. Where the turn's actions live.**

| | (1) `metadata.swipes.actionsHistory` + `metadata.actions` | (2) native `message_parts` row, type `core:actions`, at (step 0, revision r, ordinal ≥ 10) | (3) new table keyed (message, swipe) |
|---|---|---|---|
| Per swipe | by index | by revision, already built | to build |
| Regenerate | overwritten at the index | new part on the revision | to build |
| Back / Forward | rides the held row | rides the held row (FK) | via FK |
| Delete | with the row | cascade | cascade |
| Branch | free (metadata is copied) | one edit: widen the part-type list at `branch.ts:723` | new copy code plus id remap |
| Widgets | needs `MessageMetadataV1` widened | already served as `MessagePartV1` | new section |
| Queryable | no | by type | yes |

Recommended: **(2)**. Rows per swipe, but the rows are `message_parts`: the table, per-revision addressing, widget delivery, cascade and the Back hold already exist, so no migration. Trade-offs: a person's unsent turn has no row yet (composer-added actions ride the send as attachments do); an edit to a version's actions is written at that revision explicitly; the record holds only what was declared (who, action key, target, count), and costs stay in the value ledger, anchored by message, so the one undo rule takes them back unchanged.

**B. The swipe-back gap becomes visible.** With costs, swiping back to version 1 shows its actions without its costs. Either accept (already true of every stat change) or re-run the calculated node from the recorded actions on swipe-select (the owner's "node across unprocessed messages"; needs a `processed` marker per revision).

**C. Unopinionated widgets (P5).** The ruleset declares the action list, each action's form (reuse the `FunctionInvokable.form` schema), cost and budget; a node setting says who fills it (pulled from prose by a node, added by the person, or both). Core derives a composer tray of chips with remaining budget, an actions strip on the message row with an owner edit, and spent/remaining on the turn line or turn-order widget. Core never parses prose.

**D. Renaming sense 1**, judged against NOMENCLATURE §1 and §24: *command* is fairly clean (0 term rows, 2 SDK exports; "slash command" is already docs prose; generic); *press* is a gesture; *control*, *verb*, *cue*, *move* are taken; bare *trigger* is retired; *invocation* collides. Recommended: label-only for 0.6 (§24 rule 6 permits it): keep `ActionDecl`, ids, tables and socket events; give the new concept a qualified, distinctive internal word. A true rename touches 86 exports, about 68 SDK guide files, 27 app docs (about 270 uses), 32 client files, three socket events, two columns and a table.

**Hazard:** the existing 🚧 "rules action" (a press that runs a function) sits one word from a new "ruleset action"; under R1 one of them renames in the same change.

## Questions for the owner (the agent's picks)

1. Home of the record: (a) `message_parts` row per version, (b) JSON array in metadata, (c) new table. Pick (a).
2. Which sense keeps "action" in the UI: (a) in-fiction keeps it and presses become "Commands", label-only; (b) presses keep it and in-fiction becomes "Moves"; (c) full SDK rename. Pick (a).
3. Does an invokable function (Rest, Draw) fold into the declared ruleset action? (a) merge and retire "rules action"; (b) keep both. Pick (a).
4. Does core enforce the budget and cost, or only show it? (a) show and warn, the genre's node decides; (b) core refuses. Pick (a).
5. Swipe back to an earlier version: (a) leave state as today; (b) re-apply from the recorded actions. Pick (b), once the processing node exists.
6. Who may edit a character's recorded actions: the message-ownership rule as is (pick), or owner only.

## Size and doubts

Record, part type, branch copy, widget view: 8–10 app files, 3 SDK files, 500–700 lines, 4–5 integration tests. Ruleset declaration, findings, handler reading structured actions, port split: about 6 SDK and 4 app files, 600–900 lines, plus a Vis Itineris `actionCost` conversion. Three widget surfaces: about 6 client files, 500+ lines. Label-only rename: about 30 client and doc files.

Least sure: whether a session export exists; where `consume` is declared and whether anything decrements counts; whether a swipe-history shrink can orphan a native part on a dropped revision; the 86 count is from source, not the built `.d.ts`.
