# REPORT uxr-H — Home and onboarding (UX1, UX2, UX8) — 2026-11-30

Saved by the lead from the worker's final message (condensed; nothing of substance dropped). Brief: `plans/briefs/BRIEF-uxr-H.md`.

**Built:** UX1, UX2, UX8. Targeted tests green, tsc clean.

## Changed files
- `src/routes/+page.svelte`, `src/lib/client/wizard/wizardPicks.ts`, `wizardPicks.test.ts`, `src/lib/client/wizard/DetectedModelPicker.svelte`, `detectedModelPicker.dom.test.svelte.ts`
- `docs/getting-started.md`, `docs/lorebooks.md`
- SDK `core-catalog/src/primers/ninth-mile.ts` (comment only)
- Deleted (`git rm`, staged): `src/lib/shared/characters/starterCharacter.ts`, `starterCharacter.test.ts`

## UX1 — starter character removed
- `+page.svelte`: the import, the state (`starterCharacterPending`, `starterCharacterRefusal`), the create-reply branch in `handleCharacterCreated`, `pickStarterCharacter`, `handleStarterCharacterRefused`, the `characters:create:error` listener (it existed only for this card) and the card block are gone. "Or add one" shows only when "Choose a character" is offered.
- `wizardPicks.ts`: the `"starter"` offer, `ownStarterCharacter`, `StarterRow` gone; `characterStepOffers` takes `PickRow`. Tests: starter tests removed; three added (empty library offers create, library, import; a library with characters offers choose first; personas and the persona played as are not counted).
- Remaining mentions of Nell: `docs/release-notes/0.6.0-pr-7.md:18` (history, left) and the primer's own entry text (`ninth-mile.ts:49`).

### What a person with no characters sees on Pick a character
- Heading "Pick a character"; intro "The AI plays this character. Pick one, or add your own."
- Cards: "Create one" ("A name, a picture and a personality."), "Browse the library" ("Ready-made characters from the community."), "Import a card" (dropzone). Administrators off Android also see "Coming from SillyTavern?" / "Import your characters and personas".
- Footer: Back; Next is disabled until a character is chosen. "Talk to an AI" is on the first step, reached with Back.
- Offline: Browse the library needs the internet; Create one and Import work.

## UX2
`+page.svelte` ~3092. `docs/getting-started.md:78` ("a plain Chat with the model") names the genre and is unchanged.

## UX8
- `DetectedModelPicker.svelte` is used only by onboarding (`+page.svelte` ~2895). The page still sets the first row (~1178, ~1406); the picker replaces that default once a mark exists, while the person has not picked (`picked`, set by the radios' `onchange`). It follows the mark if it moves; never overrides a person's pick. The list scrolls (its own `scrollTop`) to the marked row once per marked model.
- The reason line shows only while the selected row is the marked one.
- Tests: preselect; no mark keeps the first row; own pick kept; reason line follows selection; mark arriving later (weak: the mocked hardware hook is not reactive, so the test remounts; not seen live).

## Tests
- `src/lib/client/wizard`: 6 files, 64 pass (`uxrH-1.log`); picker DOM test 12/12 (`uxrH-2.log`); tsc 0 errors (`uxrH-tsc.log`). No svelte-check run.
- `prettier --check` fails on `docs/getting-started.md` and the DOM test file (not known whether already so).

## ★ sentences
- "…a plain chat with the model…" → "…a plain conversation with the model…".
- `docs/getting-started.md` Pick a character → "The AI plays the character you pick here. On a first run you have none yet, so the step offers three ways to add one, below. Whichever you use, the new character is chosen here, with **Change** beside it to pick another. To try Serene Pub without a character first, go back and press **Talk to an AI**."
- `docs/lorebooks.md:334` → "It has no cast of its own: the household is written into its entries, and the characters who play in it are yours to add."
- Removed: "Comes with Serene Pub" (starter chip), "Adding…", the starter's name and summary, the inline refusal.

## Open ★
- The reason line is hidden when a person picks a row that is not the Recommended one. A neutral line for that case would be a new sentence.

## Noticed, not done
- `docs/release-notes/0.6.0-pr-7.md:18` promises the Nell card (history).

## Scope review and lead's fixes — 2026-11-30
Scope review: no scope objection; five findings. (1) Medium: the "mark arrives later" test remounted and the pick-before-mark order was untested. (2) Low: a press on the row already selected fired no `change`, so it did not count as a pick. (3) Low: the marked radio kept `aria-describedby` after the reason line left. (4) NOMENCLATURE.md:434 still gave the starter character as the Ninth Mile's reason for no cast. (5) the `0.6.0-pr-9` line in `docs/getting-started.md` is the lead's version bump (UX3), not the lane.

Fixed by the lead: `DetectedModelPicker.svelte` records the pick on `click` (so pressing the default counts) and describes the marked radio by the reason only while it is drawn; the test's hardware mock is a rune, "the mark arriving later selects it" no longer remounts, and "a pick made before the mark arrives is kept, the first row included" is new; NOMENCLATURE.md:434 reworded. Picker test 13/13 (`uxrH-fix.log`).

Noticed (pre-existing): the "Just call me …" persona create (`src/routes/+page.svelte:1251-1256`) has no refusal handling; a refusal leaves `awaitingQuickPersona` true and tells nobody.
