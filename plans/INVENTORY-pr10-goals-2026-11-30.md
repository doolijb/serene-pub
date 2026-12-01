# INVENTORY pr-10 — goals leave core and the SDK — 2026-11-30

Read-only; saved by the lead from the agent's final message (condensed). Brief: `plans/briefs/BRIEF-pr10-inventory-COMMON.md`. Nothing was edited or run.

## What exists today

Two things are called "goal". Only **Story's goals checklist** is in scope: a text note of `- [ ]` / `- [x]` lines at `annex.core['story-goals']`. The Dungeon Crawler's goal (`core-catalog/src/genres/dungeon-crawler/goal.ts`, `core:slot/goal-mode@1`, `progress.goalReached`) is already catalogue code and core names none of it; a grep for `goalReached` hits both.

Already Story's catalogue code (no move): `STORY_GOALS_KEY` and its annex field (`core-catalog/src/shared/annexField.ts:209, 272-282`); Track goals in the sweep (`core-catalog/src/genres/story/reckon.ts:130-133, 155-157, 170, 188, 231, 600-610`); the sweep prompt (`core-catalog/src/seed/prompts.ts:1176`); the hand tick `core:annex#story-goals` (a generic mechanism).

Core pieces that name goals:

| # | Piece | Where |
|---|---|---|
| C1 | `noteGoalsReached`, `reachedGoals`, `newlyReached`, a second `STORY_GOALS_KEY`, "Goal reached: …", `sayOnMain` via `insertLegacy` with `metadata.goalReached` | `src/lib/server/sessions/goalsReached.ts:24-120` |
| C2 | The inline call on every `core` annex write, after `annex-changed`, before `pushAnnexViews` | `src/lib/server/pipelines/runtime/host.ts:1159-1167` |
| C3 | "Not a turn" rule naming `goalReached`, in JS and SQL | `src/lib/server/pipelines/routines/moments.ts:68, 106` |
| C4 | Notification kind `core:notification/goal-reached@1` and `regardingFor.goal` | `src/lib/shared/notifications/kinds.ts:288-295, 330` |
| C5 | Binding param list naming `goals`, `goalReached` | `src/lib/server/pipelines/runtime/bindings.summarize.ts:597` |
| C6 | 0108 upgrade mapping of retired tasks `goals`, `goal-reached` | `src/lib/server/pipelines/registrations/legacyTasks.ts:48, 52, 81-82` |
| C7 | Comments | `sessionRoutines.ts:10, 173`; `coreAnnex.ts:6` |

SDK/contracts: **S1** `core:task/sweep-duties@1` params `goals` ("Track goals") and `goalReached` ("Mark goals reached") (`contracts/src/tasks.ts:5269-5300`); **S2** its generated API doc. The `sdk` package names no Story goals (`sdk/src/events.ts:1075-1104` is the deadline rule's "goal", a value's target). No goals event, socket or widget exists: the note is drawn by the generic Annex widget. Docs: `docs/genre-story.md:60`, `docs/getting-around.md:78`. NOMENCLATURE rows 3169, 3174. Tests: 10 app files and 3 fixtures (chiefly `replyEndReference.int.test.ts:539-605`, keys `goals.handTick`, `goals.tickedAgain`, `goals.sweepTick`), 2 SDK test files.

## What the direction changes

| Piece | General seam that replaces it | Exists today? |
|---|---|---|
| C1 + C2 | A Story spec registered on `core:event/annex-changed@1` that reads the note, diffs ticks and announces | Event and `onEvent` exist; the payload carries only `owner` (`sdk/src/events.ts:1549-1557`): needs "changed keys" |
| "Said once" memory | An "announced so far" annex field of Story's | Annex fields exist; writing it re-fires `annex-changed` |
| The line | `create-message` with `narration` | Ports exist; missing: "takes no turn" and "is not read aloud" |
| C3 | A general announcement-line marker (`isGreeting` is the precedent) | Must be added; a line from a run with `trigger_family = 'routine'` already takes no turn (`moments.ts:107-112`) |
| C4 | A general "tell the session's members" outlet with caller-supplied title and detail | Must be added |
| S1 + C5 | Switches the spec declares on its own duties step | Must be added (a new published mechanism); the alternative is a genre field |
| C6 | Stays as a frozen upgrade | n/a |

Three person-visible differences (from the cpl-F design, still true): the two switches leave the sweep's card unless spec-declared switches exist; a hand tick's line and notification land after the annex view push, with a run receipt per tick; a run-written line fires message-created/completed/settled (scene hook, read aloud).

## Stored data and published names

A 0.6 pub holds: `sessions.annex.core['story-goals']`; `registrations.values` for the Story sweep's `duties` node (params `goals`, `goalReached`) on sessions and presets (stored key form not verified); `session_messages.metadata.goalReached = true` on announced lines (the turn count depends on it); notification rows of kind `core:notification/goal-reached@1`; a person's Annex panel copy keyed to the field.

Migration by choice: duty params stay → none; they move → a data upgrade on the `dataUpgrades/nodeKeyMove.ts` precedent; the turn marker is renamed → a boot pass stamping the general marker, or the rule keeps reading the old key; the notification kind id changes → the old kind stays registered by the catalogue, or rows are rewritten. Published names a plugin author could hold: `sweepDuties` params `goals` / `goalReached`.

## Options

- **A. Full move with four general seams** (changed keys on `annex-changed`, a notify-members outlet, an announcement-line marker, spec-declared duty switches).
- **B. Fewer seams** (switches become Story genre fields; the line is a `tableLine`): switches visibly move, Story has no table channel.
- **C. Stage it**: changed keys and the notify outlet first; move C1, C2, C4; leave S1 and C3 for the ruleset work.

**Recommended: A, sequenced as C.** The move needs neither ruleset actions nor the per-turn/per-round node. It overlaps the overhaul in two seams: the "not a turn" marker (with the turn/round definition) and spec-declared switches (which the per-turn/per-round node will want too). Order: (1) changed keys + notify outlet; (2) turn/round design fixes the marker; (3) the node design fixes the switches; (4) goals move, with upgrade and tests.

## Questions for the owner (the agent's picks)

1. Do the two switches stay on the "Look back over the story" card? Pick: stay (needs spec-declared switches).
2. May a hand tick's announcement arrive just after the note updates, with a run receipt per tick? Pick: accept.
3. Is the announcement line spoken by read aloud and seen by the scene hook? Pick: never, as today.
4. Notification kind: one generic kind, or kinds a catalogue or plugin declares? Pick: declared kinds.
5. Remove `goals` / `goalReached` from the published `sweep-duties@1`, or deprecate for a release? Pick: remove with the move.
6. Old `metadata.goalReached` rows: boot pass to the general marker, or keep reading the old key? Pick: boot pass.

## Size and doubts

Core: delete `goalsReached.ts` (121 lines) and its test, about 25 other lines. New seams: about 4 contracts/SDK additions, 300–500 lines. Catalogue: one small Story spec (about 150 lines). Data: one upgrade and one boot pass. Tests: the three `replyEndReference` goal keys change frames and statement totals (the owner's re-record rule applies).

Least sure: whether a run started by an `onEvent` registration counts as `trigger_family = 'routine'`; the stored key form of duty params; whether any released preset ships a goal duty on; the statement and frame cost of the listener design.
