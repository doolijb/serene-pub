# pr-10 read-only inventories — common part (2026-11-30)

**Why.** The owner opened the pr-10 queue on 2026-11-30 ("go ahead and start working on the pr-10 queue"). Its two items: the **rulesets overhaul** and **goals out of core and the SDK**. Nothing is designed yet: the owner said on 2026-11-23 "We will hash out the details for the rulesets overhaul after pr-9 ships." These inventories give the lead the facts for a design proposal and the questions to ask. **Read-only: no edits, no builds, no npm; at most one targeted test file if it settles a hypothesis, run as CLAUDE.md's guides say.**

**The owner's direction, 2026-11-23, in the owner's words (not yet a go):**
- "rulesets should be shell with the narrowest number of interfaces SDK side outside of ruleset definitions"; "I'm not sure if we should make them a complete black box though". Aim: "Mostly complexity for the codebase and modders".
- "The genre should decide to run narrative and or calculated changes per turn or per round. We can likely ship a node that does this across unprocessed messages and use it where needed."
- "Effects should likely be measured per round unless a condition is met, I.e. taking a potion".
- "Actions can be defined in rulesets too, with optional numbers and limits on how many actions are needed and what the costs are, or consume."
- "Pipeline specific actions like narrate may be best moved to a different term."
- "explicit actions in unopinionated core widgets rather than rely purely on prose"; one genre may pull actions out of prose, another expect the person to add them to their turn or edit a character's turn.
- "The ruleset can stop dictating what a turn or round means"; "track actions as a separate row or json per message/swipe/regenerate".
- 2026-11-23/24 on goals: "I don't think core/sdk should own goals at all, though we can provide a genre specific widget for it."; "Goals shouldn't be built into core/sdk, 100% genre."; "Move it to pr-10 and design it with the rulesets overhaul".
- Earlier rulings that still bind: rulesets are stateless (values live on the session and the lorebook); PGlite stays; 0.6 is in users' hands (a change to stored data or ids ships with a forward migration or boot pass); removing or renaming a published SDK name is the owner's call; a genre-specific setting is a node, never a helper option; no magic in core for pipeline data; members never see model plumbing.

**Background to read first (short):** CLAUDE.md Principles P1–P6; the 2026-11-22 assessment's findings as recorded in `plans/PLAN-programme-2026-11-15.md` around lines 600–690 (CE1–CE3, CF1–CF9); `plans/REPORT-fx-1-2026-11-26.md`; `plans/DESIGN-cpl-F-2026-11-24.md`; `NOMENCLATURE.md` only by grep for the terms you meet (never whole); `docs/rulesets.md`, `docs/stats-and-states.md`, `docs/session-actions.md`. The SDK is at `/home/jody/github/serene-pub-sdk` (packages `sdk`, `contracts`, `core-catalog`). The archex index is corrupt: use grep.

**Report format (your final message is the report; under about 1,500 words; no file dumps):**
What exists today (each fact with file:line, and "not verified" where you inferred) → What the owner's direction would change, concretely → Stored data and published SDK names affected (what a 0.6 pub holds; what a plugin author uses) → Options where there is a real choice, with one recommendation and its trade-off → Questions only the owner can answer (★, each with the options and your pick) → Rough size (files, lines, tests) → What you are least sure of.
