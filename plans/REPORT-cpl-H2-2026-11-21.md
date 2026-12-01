# REPORT cpl-H2 — prompt and turn shaping — 2026-11-21

Supervisor's report, saved by the lead. **Not staged: the fixed reference fails on statement counts (Open 1) and two ★ are asked on the questions page (CH2, CH3).** Not seen in a browser.

## Outcome
- `showDice` (the Lair): built as a wired value. `core:query/session-history@1` gains the in-port `outcomeNumbers`; the Lair wires every history read of every spec it registers through one `core:script/read-path` step `showOutcomes` per pipeline. Unwired (an installed plugin genre, an administrator's frozen copy): ⏳ the host reads `showDice` as before (`messages/diceWords.ts`), to retire with 0.7.
- `characterDetail` (Story): **stays core's key.** It is consumed once by the card compiler all six context builders share, and `session.v1.cast` (settings document, widget envelope) resolves the same read with no pipeline at all, so no spec could wire it there and the literal could never retire. `SessionCastV1.characterDetail` untouched, no ⏳.
- `authorsNote`, `narratorInterjections`: stay core's, comments and NOMENCLATURE only.
- No migration, no stored value change, no spec version bump, no published name removed.

## Built (file:line)
- SDK/contracts: `contracts/src/queries.ts` 362–371 (`outcomeNumbers`); `sdk/src/declarations.ts` 1219 `outcomeNumbersWarnings` (in `declarationFindings().warnings` ~1310).
- Catalogue: `genres/lair/names.ts` 37 `LAIR_SHOW_OUTCOMES_KEY` (internal); step `showOutcomes` in `reply.ts` 1020, `roomAnswer.ts` 179, `castellanAction.ts` 65, `buildRoom.ts` 79, `fileRoom.ts` 129, `fileCurrentRoom.ts` 58, `scratchpad.ts` 44, with the wires beside each history read; factory option `outcomeNumbersFrom` at `factories/answerForm.ts` 129, `factories/turnOrder.ts` 207, `shared/reckoning.ts` 919; comments in `registry/genres.ts`.
- Host: `pipelines/runtime/bindings.ts` 681–692, 764; `host.ts` 2374–2378, 810; `messages/diceWords.ts` 8–20, 29, 145 (the ⏳ fallback module); comments `host.ts` ~3565, `host.read.sessionCast.ts` 654.
- Guard: `pipelines/entities/genreProvisos.guard.test.ts` (no literal `showDice` outside `messages/diceWords.ts`).
- Tests: `pipelines/prompt/fieldShapingReference.int.test.ts` + fixture (recorded before any edit); `pipelines/runtime/outcomeNumbers.int.test.ts` (made-up genre, wire beats spelling, unwired fallback, frozen copy, two boots write nothing); `sdk-tests/outcomeNumbers.test.ts`.
- Docs: `docs/genres.md` § *Settings a genre's pipelines read*; SDK guide `guides/genres-presets-and-routines.md`; INTEGRATING §1r; NOMENCLATURE §9 **outcome numbers**, rows **character detail**, **author's note**, §25.

## Moved pins
Eleven Lair spec hashes (reply, keeper, scratchpad, file-current-room, build-room, room-answer, file-room, trap, reveal, answer-form, turn-order; old → new in `pipelines/boot/specHashes.test.ts` and `sdk-tests/lair.test.ts`); no other genre's. Golden digest f37d4a6ac2772560 → 413380777bd336cd. Contract pin `session-history@1` 88becba316579 → 190e422628e33d (additive in-port). `deriveDontSpell` allowance `jsonPart`/`textPart` 181 → 191.

## Tests
- Reference: prompt bytes and written rows identical in all 15 windows. **Statements moved in the six Lair windows only:** send on main 2506 → 2515; send in Sanctum 1729 → 1738; reveal 757 → 763 (sessions selects fall 1–3; each read-path step adds 3–4 script-machinery statements per run). Fixture NOT re-recorded.
- Other references 52/52; touched folders 3928 pass (standing `guideGrounding`, `paramsSlotWiring`; the reference on statements); `sdk:test` 5068/5072 with the three standing; tsc 0.

## ★
1. **Two rulings in tension (CH2):** `outcomeNumbersFrom` on the answer-form, turn-order and reckoning factories is a helper option. G3D (2026-11-18): "something like honor mode would be a genre setting that it's pipelines can reference". 2026-11-15: a genre-specific setting is an explicitly written node, never a helper option. Built: keep the option. Alternatives: drop it (three factory-built Lair specs stay on the fallback and draw the Lair's own warning); the Lair writes those three documents itself.
2. **Statement cost (CH3):** accept +6 to +9 per Lair reply and re-record statements only; or a script-free path reader (a new core task).
3. Names: in-port `outcomeNumbers`, option `outcomeNumbersFrom`; internal `LAIR_SHOW_OUTCOMES_KEY`, step `showOutcomes` (*Show outcomes*), `outcomeNumbersWarnings`.
4. Warning sentence: "genre '‹id›': pipeline '‹id›' reads the session history without wiring outcomeNumbers, so core keeps outcome numbers out of that read's prompt by the field's spelling 'showDice' until 0.7. Wire session-history's outcomeNumbers from the field."
5. Each "stays" (above); `CHARACTER_DETAIL_FIELD`, `AUTHORS_NOTE_FIELD`, `NARRATOR_INTERJECTIONS_FIELD` remain keys core reads, by decision.
6. Fallback retires at 0.7: a frozen copy then shows numbers unless re-copied.
7. Copy in `docs/genres.md` and the guide.

## Deviations
- The warning is in `declarationFindings` (plugin build and announce), not `genreWarnings` (which sees no pipelines): not shown at install of an already-built plugin, never for a frozen copy.
- Unre-indented `jsonPart(` wraps in `castellanAction.ts`, `roomAnswer.ts`, `fileRoom.ts` (prettier --write is banned).

## Noticed, not done
`roundWorth` read by key (`runtime/roundWorth.ts` 29); speech fields core-read; `deriveDontSpell` already over its ruling from other lanes; install prints only `genreWarnings`; whether summaries ever hid numbers not checked; the reference's keeper window never ran.

## Open
1. The reference fails on statements until CH3 is ruled. 2. CH2. 3. Grouped verification after the rulings.
