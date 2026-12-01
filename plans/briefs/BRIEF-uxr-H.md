# BRIEF uxr-H — Home and onboarding (UX1, UX2, UX8) — 2026-11-30

One lane-worker. Go: owner's answers of 2026-11-30 (`plans/RULINGS-ux-2026-11-30.md`). Rules: `plans/briefs/BRIEF-uxr-RULES.md` (part of this brief; read it whole first).

## Goal
Plan `plans/PLAN-ux-rulings-2026-11-30.md`, lane uxr-H, as amended by its Challenger round (point 4 and the UX8 note):
- **UX1. Remove the starter character** (owner: "Remove the shipped character"). The offer card and all its state go from `src/routes/+page.svelte` (28-31, 200-202, 446-450, 1275-1290, 1638, 3166-3228, and the `characterOffers.includes("starter")` check near 3273); the `"starter"` member of `CharacterStepOffer` and its logic in `src/lib/client/wizard/wizardPicks.ts` (15-20, 72-102) and its test (5, 9, 88, 134-137); delete `src/lib/shared/characters/starterCharacter.ts` and `starterCharacter.test.ts` (delete only these two files, by name). No stored data is touched: a copy a person already made is their own character. The Pick a character step must still be passable on a fresh install (Create one, Import, Browse the library, Talk to an AI): verify in code and tests, and describe in the report exactly what a person with no characters now sees on that step, with every sentence on it. Sentences elsewhere in onboarding or Home that promise a ready-made character: fix those inside your files, list others. Docs: `docs/getting-started.md:82-84` rewritten to what the step now offers; `docs/lorebooks.md:334` rewritten (it gives "she is offered as a character" as the reason the Ninth Mile has no cast: the lorebook stays, the reason goes); SDK comment `../serene-pub-sdk/core-catalog/src/primers/ninth-mile.ts:5-9` rewritten as a rule (comment only; the primer's entries that name Nell stay, they are that world's text). Do not regenerate `src/lib/generated/docs/**` (the build does).
- **UX2.** `src/routes/+page.svelte:3141`: "a plain chat with the model" → ★ "a plain conversation with the model". The genre named "Chat" keeps its name.
- **UX8.** The onboarding model list preselects the model marked **Recommended** when one is marked; the list opens scrolled to it; the reason line describes the selected row. The mark depends on hardware facts that arrive after the list (`src/lib/client/components/**/DetectedModelPicker.svelte:50`, `+page.svelte` ~2499, ~2626): the preselect waits for the mark and never replaces a pick the person made themselves. With no mark, the first stays preselected. P1: same inputs, same result. If the picker is used outside onboarding, the preselect applies only where the first-row preselect applies today; report where.

## Files owned
`src/routes/+page.svelte`, `src/lib/client/wizard/**`, `src/lib/shared/characters/starterCharacter.ts` and its test (delete), `DetectedModelPicker.svelte` and tests beside these, `docs/getting-started.md`, the one paragraph of `docs/lorebooks.md`, the one comment in `ninth-mile.ts`.

## Out of scope
NOMENCLATURE.md (the lead retires the term). The Ninth Mile lorebook's content. Any replacement character or art. SDK components under `components/shared/messages` (lane uxr-M, running now).

## Done means
`src/lib/client/wizard/wizardPicks.test.ts` and any test of the picker and of Home you touched green; `grep -rn "starterCharacter\|STARTER_CHARACTER\|Haverly" src docs` shows only what you list and justify; tsc clean in your files. Report as the rules say.
