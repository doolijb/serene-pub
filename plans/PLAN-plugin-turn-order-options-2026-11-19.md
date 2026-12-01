# PLAN — a plugin adds a turn order option to a genre it names (TQ1) — 2026-11-19

Owner ruling TQ1 (2026-11-19): "Build it: a plugin can add a turn order option to a genre it names". Drafted by a planning agent (read-only, no tests run), saved by the lead. **Not go until TQ2–TQ5 are answered and a cold review has passed.**

Storage and the resolver already accept this; the declaration, the install check and the removal do not exist. No migration.

## 1. What exists today
- **Own genres:** a plugin registers through its genre's `defaults.registrations` or its presets' changes. `genreOwnershipFindings` refuses declaring another package's genre (SDK `sdk/src/declarations.ts:240-247`). Preset rows are projected with origin `package:<pluginId>` (`registrations/project.ts:198-243`).
- **Swaps:** `ExtensionDecl.swaps: [{ spec, node, definition }]` (`sdk/src/extension.ts:620-626`) still exists; only turn order's swappable node went. Build checks `declarations.ts:174-205`, `extension.ts:887-900`; install check `swapContributionProblems` (`plugins/swaps.ts:27-125`) refuses before anything is written (`plugins/install.ts:779-786`); stored in the manifest only.
- **`project.ts`:** genre rows are replaced for origin `genre` only (`:97-107`); other origins at genre scope are left alone (`write.ts:61-70`).
- **`resolve.ts`:** `mergeLayers` merges every registering genre-scope row whatever its origin (`:258-263`). `oneToRun` (`:552-560`) falls back to the default and reports `missing`; today that reaches only the receipt (`sessionEvents.ts:1160-1165`).
- **`door.ts`:** `registrationDoor` judges fit, the genre's envoys and the default law over the list; no install path calls it.
- **Not a case of an existing general mechanism.** Only storage and merge are general; this plan adds a turn-order-only declaration.

## 2. Declaration (★TQ2 the field's name)
`ExtensionDecl.turnOrderOptions?: { genre: GenreDecl | string; option: RegistrationDecl }[]`, stored in the manifest as `{ genre: id, option }`. Reuses `register()`.

```ts
const natural = turnOrderSpec({ id: 'showcase.twenty-questions:spec/natural-turn-order',
  genre: <the named genre's turn-order genre>, strategy: turnNaturalDefinition })
extension({ …, pipelines: [ …, natural ],
  turnOrderOptions: [{ genre: <genre>,
    option: register(coreEvents.turnOrderAsked, natural, { label: 'Natural hand-off' }) }] })
```
The owner reads **"Natural hand-off (Twenty Questions)"** (★TQ3): the host appends the plugin's display name from the row's origin.

## 3. Validation
**SDK build, re-run at install (refuse):** registered on another event; marked default; no label; runs a spec the package does not ship; names the package's own genre; a duplicate.
**Instance (new `plugins/turnOrderOptions.ts`):** `registrationDoor` errors refuse, judged with the genre's id and the manifest's documents as `DoorOptions.docs`, before anything is written. **Genre not installed (★TQ4):** recommended degrade — install succeeds with a warning, no row, each projection retries; an unknown `core:` genre is refused.

## 4. Storage and removal
- One existing `registrations` row per option: `scope_kind 'genre'`, `scope_ref` the genre id, the derived key, `is_default false`, `origin 'package:<pluginId>'`.
- Writer: one step in `projectRegistrations` for enabled plugins, `replaceRows(…, [origin])` per named genre; idempotent; clears genres no longer named.
- Uninstall: `cullPluginProjection` deletes genre-scope rows of that origin (needed because `syncDeclarations` is skipped with the sandbox off, `sockets/plugins.ts:810-874`). Disable: the projection drops the rows. Update: the key is `turn-order-asked→<ns>:<spec name>` with no version, so stored choices survive.
- `sessions.turn_order_option` is never rewritten (★TQ5). After uninstall the genre's default runs and the picker says so; reinstalling resumes the choice.

## 5. Conformance and tests
- SDK: C42 (the shape laws); `sdk-tests/turnOrderOptions.test.ts`; the surface golden.
- App: new `plugins/pluginTurnOrderOptions.int.test.ts`: install writes the row; a session with a null column runs as before (P1); `setTurnOrderOption` accepts the key; a second projection writes nothing; update keeps the key; uninstall removes the rows with the sandbox on and off, keeps the column, the default runs with `missing`; reinstall resumes; refusal sentences; the absent-genre warning.
- The two red tests (`pluginVariables.int`, `pluginDefaultConfigName.int`) install the built Twenty Questions package: green only once it is rebuilt.
- Plugins: Twenty Questions — its own genre's order becomes one `default: true` option (it still imports the removed `TURN_ORDER_EVENTS`, `src/specs/turnOrder.ts:19-32`); the swap becomes `turnOrderOptions`. Whodunit and Writing Room — own-genre migration only; golden hashes move.

## 6. Lanes
1. **tq-1 SDK (`sdk:build`), additive.** `sdk/src/extension.ts`, `declarations.ts`, `index.ts`, `cli/src/compiler.ts`, `conformance/src/index.ts`, the golden, the new test, INTEGRATING §1e and §1i. Carries TA1's modder warning too (same files: build and door findings).
2. **tq-2 app.** New `plugins/turnOrderOptions.ts`, `plugins/install.ts`, `registrations/project.ts`, the new test, the NOMENCLATURE row. After tc-1c (shares `registrations/`).
3. **tq-3 picker words.** Inside or after tc-1g: `sessions/settingsForm.ts` (label suffix, the missing-choice sentence).
4. **tq-4 plugins.** The three plugin repos, then `npm run package`; the two red tests go green.
5. **tq-5 docs.** `docs/plugins.md`, `docs/genres.md`, SDK `guides/extending.md`, `your-first-plugin.md`.

## 7. Lead's decisions and open ★
- **Decided (lead):** the showcase names **Story** (the code targeted Chat through `chatTurnOrder`; D94 and the report say Story; Chat seats one speaker, so a turn order choice there shows nothing).
- **★TQ2** field name `turnOrderOptions`. **★TQ3** label "Label (Plugin name)". **★TQ4** absent genre: warn and wait; refuse an unknown `core:` genre. **★TQ5** after uninstall: keep the stored choice, the default runs, and the picker says "The turn order this session picked is no longer installed. <Default label> is running until you pick again."

## 8. Risks and unverified
- Why the two tests fail was not observed (inferred: the stale swap or the removed names).
- `soleRegisteringGenres` (`resolve.ts:699`) reads genre rows of every origin: a plugin spec registered on one core genre may change its answer.
- An effective registration from a genre row reports origin `genre`: the picker must read the plugin from `rows.genre`.
- Not checked: whether disabling a plugin unpublishes its specs; whether `chatTurnOrder` is still exported; `announce()` builder parity; Battleship.

## Owner's answers TQ2–TQ5 (2026-11-19) — these rule over the text above

- **TQ2** the field is `turnOrderOptions`.
- **TQ3** "A separate group in the list headed by the plugin's name" + "Add another list group for local custom ones". The Turn order list reads: the genre's own options first under no heading; then one group per plugin, headed by the plugin's display name, its options named by their label alone (no "(Plugin name)" suffix: §2's label rule is withdrawn); then one group for options made on this pub by an administrator (registrations of local origin on the turn-order event), under a heading the owner is choosing (TQ6; ★ "Custom" until ruled). A group with no options is not drawn. tq-3 owns this and replaces "label suffix".
- **TQ4** "Install, warn the administrator, and offer the option once that genre arrives". As §3 recommended.
- **TQ5** "Clear the choice at uninstall: the session is simply on the default". §4's "never rewritten" and "reinstalling resumes the choice" are withdrawn: uninstalling a plugin sets `sessions.turn_order_option` to null on every session whose stored choice is one of that plugin's options, in the uninstall's own transaction, through the one writer of that column; no "missing choice" sentence is needed and tq-3 drops it. Disabling a plugin (not uninstalling) is not ruled: the lane proposes (★) that a disabled plugin's option is not offered and a session that chose it runs the default while the stored choice is kept, since disabling is reversible.
- Since this plan was drafted: tc-1g built the Turn order control (`{kind:"turnOrderOption"}` in `sessions/settingsForm.ts`, an enum field), TC3 (only the chosen option's settings card) and TCP1 (bridges removed) are lane `tc-1i`; TA1's modder warning stays in tq-1; the CLI template line proposed in `REPORT-tc-1h-2026-11-19.md` goes in tq-4/tq-5 with a scaffold test.

**Status: answered; cold review next; then tq-1 (after `tc-1i`).**

## Cold review corrections (2026-11-19) — these rule over everything above

1. **Uninstall clears the choice, told to open sessions (TQ5; tq-2).** `pluginsUninstall` (`sockets/plugins.ts` 806–873) has no transaction today and `cullPluginProjection` deletes the rows that hold the option keys. So: read the plugin's option keys **before** the cull (from the manifest's `turnOrderOptions`, else rows of origin `package:<id>`); for each session whose stored choice is one of them call `setTurnOrderOption(…, null)` inside `inSessionWriteOrder` (`sockets/sessionSettings.ts` 64), then emit `session-updated` (`changed: ["turnOrderOption"]`, `cause: { kind: "system" }`), re-push `sessions:settingsForm` and call `sendOwnerTurnStandstill`, as `updateOneSetting` does (101–126). "The uninstall's own transaction" is withdrawn: the clears are per session, ordered, each atomic. An administrator's preset rows that mark a plugin option default or hold its values stay (they are the administrator's: `registrations/project.ts` 21–22) and fall back through `oneToRun` (`resolve.ts` 552–560). Test: an open session's owner receives the push and the picker shows the default.
2. **TQ3's groups (tq-3).** Files: `shared/sockets/types.ts` (`Field.members` gains an optional `group`), `SessionSettingField.svelte` (passes it to `Select`, which already draws groups: `inputs/Select.svelte` 14, 184–201), `sessions/settingsForm.ts`, the NOMENCLATURE row for the heading. **"Local custom" has two readings and is with the owner (TQ7):** (a) options registered on the event by an administrator's preset (rows of origin in `ADMIN_PRESET_ORIGINS`, read from `rows.preset`); (b) options of a genre the administrator wrote on this pub (they project as origin `genre` today and would sit unheaded with the genre's own). The merged list keeps no row origin (`resolve.ts` 268): tq-3 carries the origin through whichever reading is ruled. Until ruled, tq-3 builds the plugin groups only.
3. **A disabled plugin (TQ8, with the owner).** Not built until ruled. Facts for the ruling: with the sandbox off, disabling does not re-project until the next boot (`plugins.ts` 259, 684), as plugin presets already behave.
4. **CLI template line and scaffold test are tq-1's** (SDK repo: `cli/templates/plugin/genre/src/genre.ts.tmpl`, `sdk-tests/scaffoldPlugin.test.ts`); the scaffolded package needs the core-catalog dependency for `AUTO_ADVANCE_FIELD` and `roundRobinTurnOrder`.
5. **A plugin option that needs a model** (lead's decision): it may use core's `core:oracle/turn-advise` only (a plugin's own oracle is already refused, R53: `sdk/src/descriptors.ts` 2586–2594) and degrades exactly as core's own model option does when no model is set (name that path in tq-2 and pin it with one int test). A member never sets a connection for it.
6. tq-4 first runs the two red plugin tests against today's built package and records why they fail, before changing the plugin.

**Status: GO for tq-1 and tq-2 as corrected; tq-3 builds plugin groups and waits on TQ6, TQ7; the disabled case waits on TQ8.**

## Owner's answers TQ6–TQ8 (2026-11-19, evening) — these rule over the text above

- **TQ6** the last group's heading is "Made on this pub".
- **TQ7** "Both of the above": the group holds options an administrator added through a session preset (rows of origin in `ADMIN_PRESET_ORIGINS`) **and** the options of a genre written on this pub. tq-3 first establishes, from the code, what distinguishes a genre written on this pub from an installed one (how such a genre is stored and projected; correction 2 says its rows read as origin `genre` today) and carries that origin to the list; if no stored fact distinguishes them, tq-3 stops that half and reports what would have to be recorded (a new stored fact is a migration and the owner's call).
- **TQ8** "Same as uninstall: clear the choice": disabling a plugin clears `sessions.turn_order_option` on the sessions that chose one of its options, exactly as correction 1 describes for uninstall, at the moment the disable takes effect (with the sandbox off that is the next boot's re-projection: the clear runs there, in the same pass that drops the option). Re-enabling restores nothing. Correction 3 is closed.
