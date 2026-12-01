# BRIEF tc-1a — turn controls: the SDK declarations (additive) — 2026-11-18

Supervisor lane; the only lane editing the SDK (`../serene-pub-sdk`) while it runs. Read `.claude/guides/multi-agent.md`, `plans/briefs/BRIEF-r4-common.md`, then `plans/PLAN-turn-controls-2026-11-18.md` whole (its final "Cold review corrections" section rules over the text above it), NOMENCLATURE §1, §24 and the turn rows, `../serene-pub-sdk/INTEGRATING.md` §1e and §6. Report: `plans/REPORT-tc-1a-2026-11-18.md` (if the Write tool refuses that path, return the full report in your final message).

Rulings (owner): programme row 2.3; TC1, TC2 (2026-11-18); TN1 "Use these names"; TN4 "Remove them in this work" (the removals happen in tc-1d / tc-1e, NOT here).

## Goal (plan §1a, §2, §3 "tc-1a")
Everything additive, nothing removed or renamed, nothing in core-catalog or the app changed:
- The core event `core:event/turn-order-asked@1` (`coreEvents.turnOrderAsked`, shown name "Turn order asked") declared with `defineEvent` in `CORE_EVENTS`; its payload carries the causing event and its `EventCause`.
- `EventDef.runsOne: true` — an event on which exactly one registration runs.
- `RegistrationDecl.default?: true` — the registration that runs when the session chose none; a registration's `label` names the entry.
- `FieldDecl.presentWhen?: ConditionDecl` — a field shown only while a condition holds (same sense as an action's `presentWhen`).
- `registrationFindings` (and the door) gain findings for an event with `runsOne`: no registration marked default (warn), two marked default (refuse), and a genre with no registration on `turnOrderAsked` (warn, never refuse: "genres expect, never lock").
- Conformance (the file holding C35–C37) and `index.ts` exports; docblocks state purpose, what each owns and what it is not (P6).
- Tests: `sdk-tests/turnOrder.test.ts` stays green untouched in meaning; new `sdk-tests/turnOrderAsked.test.ts` (declaration, merge through `effectiveRegistrations` across genre and preset layers, the three findings, `presentWhen` validation).

## Files owned (SDK only)
`sdk/src/events.ts`, `sdk/src/registrations.ts`, `sdk/src/settings.ts`, `sdk/src/genres.ts`, the conformance file with C35–C37, `sdk/src/index.ts`, `sdk-tests/turnOrder.test.ts`, new `sdk-tests/turnOrderAsked.test.ts`; the census / surface tests only where a new export must be listed; `INTEGRATING.md` §1e / §6 (a short "declared, not yet run by core" note); app `NOMENCLATURE.md` rows for the new names (§25 line; mark them 🚧 "declared; core runs them from tc-1b").

## Out of scope
core-catalog; the app's runtime; the ready-made builders (`roundRobinTurnOrder` …: tc-1d); `autoAdvance` / `autoAdvanceRuns` (tc-1e); removing any old name.

## Stop and ask when
A name not in the plan's §2 is needed as a published export; an existing published shape would have to change; the SDK already has a field with one of these names and another meaning.

## Done means
The two SDK test files green; `npm run sdk:build` clean (from the app root, under the shared lock; check no vite dev server first); `npm run sdk:test` shows only the four known failures; app `tsc` 0 errors after the build. Uncommitted work from today's lanes is in both repos: build on it, never revert it.
