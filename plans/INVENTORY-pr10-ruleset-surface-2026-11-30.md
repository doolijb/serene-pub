# INVENTORY pr-10 — the ruleset's surface — 2026-11-30

Read-only; saved by the lead from the agent's final message (condensed). Brief: `plans/briefs/BRIEF-pr10-inventory-COMMON.md`. Paths: app = `/home/jody/github/serene-pub/src/lib`, SDK = `/home/jody/github/serene-pub-sdk`. Counts are greps over non-test source; per-consumer name counts are word matches, so approximate.

## What exists today

Eight groups touch a ruleset from outside its definition.

| # | Group | Size | Who uses it |
|---|---|---|---|
| 1 | SDK exports, 19 modules under `sdk/src` (`rulesets` 67, `rulesetSections` 53, `attributes` 76, `functions` 58, `repertoires` 35, `vocabularies` 23, `checkMethods` 21, `ties` 21, `primers` 20, `sheets` 17, `fit` 16, `dowry` 16, `sheetLatitude` 14, `rulesetDocument` 13, `rulesetTemplates` 13, `statShapes` 11, `provisos` 8, `bridges` 6, `conversions` 3), re-exported at `sdk/src/index.ts:72-114` | about 491 names | Server about 220, client about 60, core-catalog about 100. Plugins: `definePluginAttributeSlot`, `AttributeSlotDecl`, `slot`, plus `choiceStatShape`, `numberStatShape`, `locationSlot`. About 130 names have no user outside their own module. |
| 2 | Pipeline contracts (`contracts/src`) | 6 ruleset-specific, 6 for values | below |
| 3 | The inlet `ruleset` object | 1 object, 4 sources | Lair, Dungeon Crawler and Story scripts |
| 4 | Genre declarations | 4 fields | three core genres; no plugin genre |
| 5 | Server engine `server/rulesets/` | 35 files, 14,768 lines, 38 test files | 33 files outside the folder import 25 of its modules; `getRuleset(` is called in 17 files outside it |
| 6 | Sockets | 13 ruleset events, about 16 `state:*` | Admin editor, session forms, lorebook forms |
| 7 | Client | editor 29 files / 7,833 lines; 5 session-form files | 17 editor files and 3 lorebook files import declaration types |
| 8 | What a plugin can ship | 1 manifest field | no plugin uses it |

- **Contracts.** Ruleset-specific: `core:task/ruleset-resolve@1` (`tasks.ts:5031`; modes `resolve`, `apply`, `advance`, `propose`; nine in-ports), `core:inlet/rules-action@1` (`inlets.ts:1112`), `core:outlet/convert-ruleset@1` (`outlets.ts:1100`), `set-stat-config@1` (`outlets.ts:965`), `reply-duties` / `reckoning-duties` (`tasks.ts:5186`, `5236`). Values: `set-state`, `session-state`, `resolve-state-changes`, `stat-trail`, `item-supply`, `lorebook-state`. `ruleset-resolve` appears in 19 catalog files (Dungeon Crawler 11, Lair 3, Story 2, shared 3) and no plugin; `set-state` and `session-state` are in 5 plugin files each; `convertRuleset`, `statTrail`, `lorebookState` have no catalog or plugin caller.
- **The inlet object.** `sessionRulesetInput` (`server/pipelines/runtime/runTurn.ts:1753-1783`) puts `{ id, rigour, settings }` plus `rulesetRolls`, `rulesetInletSections` and a gist on every inlet. The gist comes from core importing core-catalog's `rulesetGistOf` (`runTurn.ts:1789`): the Dungeon Crawler's reading (`core-catalog/src/genres/dungeon-crawler/fromRuleset.ts:1-30`) laid on every genre's inlet.
- **Genres.** `rulesets: { only } | { recommended, default }` with `autoConvert`, `rigour: { options, default }`, `uses`, `shape.provisos` (`sdk/src/genres.ts:252, 422, 438`; `provisos.ts:36-41`); declared at `core-catalog/src/registry/genres.ts:548-564, 1196-1228, 1576-1618`.
- **Sockets.** `rulesets:{list,detail,create,saveDraft,publish,retire,delete,tryOut,askModel,scriptKey}`, `sessions:setRulesetSettings`, `sessions:convertRuleset`, `lorebooks:rulesChoices`.
- **Widgets** already draw from a wire shape with no declaration: `SessionStateV1` and its rows (`sdk/src/widgets.ts:703-1134`). One leak: `core-catalog/src/shared/ui/session-state/pieces.ts:154-155` calls `getRuleset` and `rulesetSelectors` for labels.
- **Shipping.** `rulesets?: RulesetDocument[]` on the manifest (`sdk/src/extension.ts:733`), registered by `registerPluginRulesets` (`server/rulesets/pubRulesets.ts:1259`); also as code (`defineRuleset`) and as rows authored in Admin (`defineStoredRuleset`).

### Where core knows a ruleset or attribute by name
- No engine branch keys on a ruleset id; the only literal is the `core:ruleset/freeform@1` fallback (`db/schema.ts:1433, 2876`; `sockets/sessions.create.ts:688`; `runTurn.ts:1766`; `shared/rulesets/rulesOffer.ts:16`).
- `hp`: a trap's damage lands on the stat whose selector is `"hp"` (`server/rulesets/engine.ts:1511`).
- Spell points: the pool refill falls back to `"spell-points-max"`, `spellPoints`, `"spell-points"` (`engine.ts:2027-2029`).
- Rests: `LONG_REST_MINUTES = 480` and the id `"long"` (`engine.ts:1910, 1976-1978`).
- Six-second rounds: `minutesPer(unit, roundSeconds = 6)` (`server/rulesets/common.ts:109`; `engine.ts:2399`; `resolve.ts:421-437`).
- Tags `condition` and `casting` (`engine.ts:1551, 1955, 2406`).
- Slots: `core:slot/location@1` (`functionRun.ts:307`), `core:slot/asleep@1` (`rulesets/resolve.ts:681`), `INVENTORY_SLOT_ID` (`state/inventory.ts:19`; read in `expressions.ts:254`, `placeStats.ts:161`, `bindings.state.ts:550, 817`).
- 16 reserved function ids the engine implements natively (`sdk/src/functions.ts:339`; stand-ins at `pubRulesets.ts:312-383`).
- Same kind, outside this scope: `sessions/dcCairns.ts:93`, `sessions/dcCrawlClock.ts:73`.

### Two shapes
- The SDK accepts both (`RulesetProps extends RulesetSections`, `rulesets.ts:482`). A sections declaration is converted back at define time (`sectionsLegacyView`, `sectionsConventions`, `sectionsSettings`, `_entryTypeAsRepertoire`: `rulesets.ts:1151, 1347, 1803, 1865`; `rulesetSections.ts:1202-1354`).
- The engine reads only the old shape (`server/rulesets/types.ts:11-25`); old-shape reads sit in 6 server files for conventions, 12 for repertoires, 3 for selectors.
- Freeform is still written in the old shape (`core-catalog/src/registry/rulesets.ts:179-210`). Vis Itineris and Wherewithal are in sections but built from old-shape constants through `core-catalog/src/rulesets/sections.ts`. All seven templates are native sections. Stored documents were moved to sections by data upgrade 0119 and are read through `rulesetInSections` (`pubRulesets.ts:895`).

## What the direction would change
The engine reads sections only; the legacy view, the old-shape fields and the `repertoires` / `checkMethods` types leave the public surface. `rulesetGistOf` leaves core. The named fallbacks become declared facts of the ruleset (which attribute a trap harms, the pool's maximum, the rest length). Most of the 491 names become internal to "defining a ruleset".

## Stored data and published names
- A 0.6 pub holds: `rulesets.draft` / `published` and `ruleset_versions` (whole documents, already sections); `sessions.primary_ruleset`, `ruleset_version`, `rigour`, `ruleset_settings`, `ruleset_decks`; `lorebooks.primary_ruleset`, `ruleset_version`; zones keyed by `ruleset_id`; values keyed by slot id. Narrowing the SDK changes none of these. Not verified: that Freeform's derived entry type ids (`core:entry/freeform.<repertoire>@1`) survive a rewrite in sections.
- Plugin authors use today: `definePluginAttributeSlot`, `AttributeSlotDecl`, `slot`, sheets on a genre, the stat shapes, `set-state@1`, `session-state@1`, `resolve-state-changes@1`. None uses a ruleset export, `ruleset-resolve`, or the manifest's `rulesets`.

## Recommended surface: five interfaces outside definitions
1. **Define.** `defineRuleset` in sections only, with `RulesetDocument` as its data form for plugins and Admin.
2. **Ask.** `ruleset-resolve@1` stays the one door (resolve gives blocks and facts, apply gives changes); `rules-action` stays as its invoke form. A genre's gist becomes a request on `facts`, or a genre-side pure function over the read-only view, never a core import.
3. **Values.** `set-state`, `session-state`, `resolve-state-changes` and the `SessionStateV1` wire rows.
4. **Genre statement.** `rulesets` (only or recommended) and `rigour`; `uses` and fit become advisory picker data computed by the host.
5. **A read-only view** (the "not a complete black box" part): the sections as plain JSON, already close to `rulesetInletSections` and to what the editor renders.

Trade-off: the sections view's field names become a published contract; in exchange genre scripts and widgets can label and branch without new host endpoints. Alternative: keep the helper functions public (cheaper now; keeps about 60 names and the old-shape types alive).

## Questions for the owner (the agent's picks)
1. What "not a black box" exposes: (a) the sections view as JSON; (b) only ids, labels and kinds; (c) nothing. Pick: (a).
2. Attributes without a ruleset (three plugins declare slots on a genre): (a) keep `definePluginAttributeSlot` as a small separate interface; (b) require a ruleset. Pick: (a).
3. Unused published names (about 130, plus the old-shape types): (a) remove in pr-10; (b) mark internal now, remove later. Pick: (a) for names with no user in any repo.
4. Rigour: stays a session column the genre offers, or becomes a genre node setting? Pick: stays in pr-10.
5. Native reserved functions (16 ids): keep native, or move the bodies to core-catalog? Pick: keep native; only remove the named fallbacks.

## Size and doubts
SDK: about 7,200 lines in the 11 ruleset modules, the legacy view and old-shape types perhaps 1,500–2,500 of them. Engine port to sections: `engine.ts`, `read.ts`, `resolve.ts`, `types.ts`, `common.ts`, `methods.ts`, `settings.ts`, `zones.ts`, about 6,000 lines read, 38 test files. Catalog: rewrite Freeform (about 60 lines); reduce `sections.ts` and the old-shape constants (about 1,200 lines). Named fallbacks: about 10 sites. Gist: `runTurn.ts` and `fromRuleset.ts` (231 lines).

Least sure: the per-consumer counts; whether any stored `published` document still relies on `rulesetInSections` aliasing at read; how much of `server/state/` (17,000 lines) reads declaration shapes; whether stored script bodies depend on old-shape names.
