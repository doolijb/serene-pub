# REPORT walk4-fix2 — 2026-11-18

Saved by the lead from the supervisor's hand-back. Brief: `plans/briefs/BRIEF-walk4-fix2.md`; worker briefs `plans/briefs/BRIEF-walk4-fix2-w{1,2,3}.md`.

**Status:** all 7 items built.

## Checks
- `tsc` 0. `npm run check` 0 errors, 9 warnings, none in this lane's files.
- Grouped run under the lock: 289 files, 3382 of 3383 passed. The one failure: `lineNavigator.dom.test.svelte.ts` "a drawing node selects…", a 1 s `waitFor` on a dynamic import timing out under load; alone, the navigator folder passed 104 of 104. Test not touched.
- Not run: full suite, browser, scope review (git cannot separate this lane's diff).

## Items
1. **PanelSplit.** The detail sat in a different `{#if}` branch per mode. Now one outer element, one detail pane, one `{@render detail()}`; modes differ by classes. New dom test fails on HEAD (mounted twice), passes now. Every caller sits in a `flex h-full min-h-0 flex-col` root. `panelSplitModeMounts.ts` added by the supervisor to fix a `tsc` error (named export from a `.svelte` module).
2. **Dependent row.** The server sends a row whose `showIf` is unmet marked `showIfUnmet: true`, after the reach check. It never enters `located`, so `updateSetting` refuses it with the existing "That is not a setting this session offers you here." `drawnFields` uses the SDK's `isVisible`, else the mark; the Read aloud block follows the same rule. Two server expectations rewritten; refusal, evaluator and dom tests added.
3. **Provided cards in the list.** The brief's premise did not hold: a provided card is a hidden carrier, never a card row; its member row never had Edit or Delete. Change: `CharacterRow.readOnly?: { reason }` (the existing `characters:get` mark) on member rows of a live provided lorebook (one `providedCardProblem` call per marked book); the menu drops Edit, Use as persona and Delete on such a row. Visible effect today: none. Int and dom tests.
4. **"Comes with" line.** `BookData.providedLine` from `primerRowLine` / `providedRowLine`, shown once on the member page above Copy to my characters. Dom test.
5. **Minimap.** Shared table `railTextClass` (rails and minimap) plus `minimapNodeClass`. The minimap's ground is the library's own (`#fff` / `#141414`), not `surface-100-900`; **contrast on that ground not measured**. Unit-tested.
6. **Line picker.** The date area is a `<form>`; Use this date submits it; the field says its sentence once; the hint keeps only "Stands at…". Dom test.
7. **Controls while saving.** Disable-while-busy removed from every control except `SchemaForm` (a push would overwrite typing) and the prompt dialog's pick (holds an old copy of the field). Routine rows and speech/envoy fields draw the value just chosen. Dom tests for number, enum/Reset, routine mode.

Also changed: NOMENCLATURE (settings-form row, ledger line), `docs/sessions.md`, `docs/characters.md`, STYLE-GUIDE §6.6.

## Rules broken
- Worker w2 appended one test block with `cat >>` (reviewed; a "no longer" comment removed).
- w2 edited `SpeechSettingsBlock.dom.test.svelte.ts` outside its list: only the removed `busy` prop.

## Noticed, not done
- **Race:** `sessions:updateSetting` handlers are not serialised; a quick click on the newly shown row can arrive before the switch is stored and be refused.
- `setDefaultPersona` and `setFolder` do not check for a provided card.
- No fixture covers an admin-reach genre field with `showIf`: the "reach before showIf" order is untested.
- Prettier `--check` flags most touched files.

## Lead
- `showIfUnmet` and `SchemaForm` staying disabled while saving: accepted.

## Open
- Minimap contrast on the library's ground: measure in the re-walk.
- The `updateSetting` race.
- Narrow the `{{char:1}}` hide to provided cards (scope review of walk4-fix).
- Browser re-check: pending pick across dock ↔ sheet; Auto-advance quick clicks; number/enum/routine controls while saving; minimap both themes; Use this date with an empty year and Enter in the year; a provided member's page.
