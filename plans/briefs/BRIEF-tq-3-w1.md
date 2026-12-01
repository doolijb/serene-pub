# BRIEF tq-3-w1 — the Turn order list's groups, server half — 2026-11-19

Worker of lane tq-3 (supervisor: lane-supervisor tq-3). App repo `/home/jody/github/serene-pub`. Return your report as your final message (you cannot save report files in `plans/`).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
The **Turn order** control in a session's settings (`src/lib/server/sessions/settingsForm.ts`, `turnOrderState` ~261 and `turnOrderField` ~290) lists its options in groups. Owner rulings (2026-11-19, quoted, not to be reinterpreted):
- TQ3: a plugin's option reads in "A separate group in the list headed by the plugin's name"; "Add another list group for local custom ones".
- TQ6: that last group's heading is "Made on this pub".
- TQ7: what counts as local custom: "Both of the above" — turn orders an administrator added through a session preset, and those of a genre the administrator wrote on this pub.
- Standing: no raw id reaches a person; absent, never disabled (a group with no options is not drawn); it is a session, never a chat.

## Build
1. **Who brought each option** — in `src/lib/server/pipelines/registrations/resolve.ts`, export a closed type and one pure function over a resolution's stored rows (`SessionRegistrations.rows`, already read; no statement):
   ```ts
   /** Who brought a turn order option ... (doc: rule, what it is not) */
   export type TurnOrderOptionBringer = { by: "genre" } | { by: "plugin"; pluginId: string } | { by: "pub" }
   export function turnOrderOptionBringerOf(rows: SessionRegistrations["rows"], key: string): TurnOrderOptionBringer
   ```
   Rule, lowest layer first (the layer that first offers the option is where it comes from): the **registering** row (`registers(row)` from `registrations/rows.ts`) with that key in `rows.genre`: origin `package:<id>` → `{ by: "plugin", pluginId: <id> }`; origin `pub` (written by `createPubGenre`, `pipelines/entities/pubGenres.ts` ~486, for a genre an administrator made on this pub) → `{ by: "pub" }`; any other origin → `{ by: "genre" }`. Else the registering row in `rows.preset`: origin in `ADMIN_PRESET_ORIGINS` (`registrations/presetRows.ts` 33; `admin`, `upgrade`) → `{ by: "pub" }`; any other → `{ by: "genre" }`. Else (session rows, or no row found) → `{ by: "genre" }`. Importing `ADMIN_PRESET_ORIGINS` makes a module cycle (`presetRows.ts` imports `resolve.ts`): acceptable only if the constant is read inside the function, never at module top level; say in your report that you checked.
2. **The list** in `settingsForm.ts`:
   - `TurnOrderState` gains the bringer per offered key, computed in `turnOrderState` from the `resolved` it already receives (no new statement).
   - `turnOrderField`'s `members` order: the genre's own (`by: "genre"`) first, no `group`, in registration order (the order `offered` has); then one group per plugin, `group` = the plugin's display name (`schema.plugins.name`, matched on `plugins.plugin_id`), `groupKey` = `plugin-1`, `plugin-2`, … in group order (never the plugin id: nothing on the wire a person might read carries an id); plugin groups ordered by display name (`localeCompare`), tie broken by plugin id; each group's options in registration order; then the options with `by: "pub"` under `group: "Made on this pub"` (one module constant, no `groupKey`). Each option's `label` is unchanged (registration label, else the pipeline's name, else `Turn order N`): no plugin-name suffix.
   - The plugins row read happens **only** when at least one offered option is `by: "plugin"` (one `select … where plugin_id in (…)`); a session with none runs no extra statement. A plugin with no row: heading `A plugin` (report it as provisional copy).
   - `Field.members` already carries optional `group` and `groupKey` (`src/lib/shared/sockets/types.ts` ~5995, written by the supervisor; do not edit types.ts).
   - Unchanged: the field's label, description, `value`, `inherited`, `source`, reach, the write path, Reset, "From the genre's defaults.", the 2+ rule, the one-card rule (`turnOrderState`'s use at ~1439–1466).
3. **Tests** — a new file `src/lib/server/sessions/settingsForm.turnOrderGroups.int.test.ts` (Write it; do not append to `settingsForm.int.test.ts`). Copy the db mock, boot and helpers you need from `settingsForm.int.test.ts` (sessions, owners) and, for a real plugin option, the package fixture from `src/lib/server/plugins/pluginTurnOrderOptions.int.test.ts` (`makePackage`, `installPluginPackage`, switch on, `projectRegistrations`). Pin:
   - a Story session with no plugin and no preset rows: five members, none with `group` or `groupKey`;
   - a plugin option on Story: its member has `group` = the plugin's display name and a `groupKey`, sits after the five, its label alone (no plugin name in it); no member's `label`, `group` or `groupKey` contains the plugin id or a `:`;
   - two plugins: two groups in display-name order; two plugins with the **same** display name are two groups (different `groupKey`, same `group`), in plugin-id order;
   - an administrator's preset that registers a turn order option (write it with `writePresetChanges(db, presetId, { register: [decl] })`, origin `admin`, for a pipeline the genre does not register — e.g. a published copy made with `roundRobinTurnOrder({ ...storyGenre }, { id: "<ns>:spec/turn-order" })` and `saveDocument(db, doc, { publish: true })` from `pipelines/boot/store`): its member is under `Made on this pub`, last;
   - an empty group is absent: with a preset option and no plugin, no plugin group exists; with a plugin and no preset option, no `Made on this pub` member exists;
   - a genre made on this pub: `createPubGenre(db, { ownerSlug: "acme.lab", name: "quest", label: "Quest", from: "core:genre/story", scope: "all" })` (`pipelines/entities/pubGenres.ts`), a session of that genre (no `projectRegistrations` after the create): all five options are under `Made on this pub`, its default included, `inherited` still the default's key;
   - choosing a grouped option (plugin and preset ones) through `updateSetting(…, { kind: "turnOrderOption" }, key)` stores that key in `sessions.turn_order_option`, exactly as an ungrouped one;
   - a unit test of `turnOrderOptionBringerOf` over hand-made rows (genre default, `package:x`, `pub`, preset `admin`, preset `upgrade`, preset `preset`, a key in both genre and preset rows → the genre's word) — put it in a new `src/lib/server/pipelines/registrations/turnOrderOptionBringer.test.ts`.
   An int test that opens a DB inside an `it` needs a 60 s timeout; use `vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })`.

## Files owned (edit only these)
- `src/lib/server/pipelines/registrations/resolve.ts`
- `src/lib/server/sessions/settingsForm.ts`
- new `src/lib/server/sessions/settingsForm.turnOrderGroups.int.test.ts`
- new `src/lib/server/pipelines/registrations/turnOrderOptionBringer.test.ts`

## Files readable
Anything. Not yours, never edit: `src/lib/shared/sockets/types.ts`, anything under `src/lib/server/plugins/`, `pipelines/registrations/project.ts`, `sockets/plugins.ts` (another worker is editing those), every client file, every doc, `NOMENCLATURE.md`.

## Rules (quoted from the lane's rules; each has cost hours or data)
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no heredoc appends, no scripted rewrites, no `prettier --write`. The supervisor checks your diff line by line.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no `sdk:build`: none is allowed in this lane.)
- No git command that changes the index or working tree in either repo; much staged and unstaged work from other lanes is in the tree: leave it. No migration, no new stored fact, setting, socket event or event. No npm install, no app build. Never start, stop or signal any process; the owner's installed app in `/home/jody/Serene Pub/` is not yours.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never the history: the ratchet `src/lib/shared/conformance/commentHistory.test.ts` counts "no longer", "used to", "previously", "now". No other product's name in any file. It is a session, never a chat.
- New names in this brief (`TurnOrderOptionBringer`, `turnOrderOptionBringerOf`, the heading constant) are given; any other exported name you add, list in your report. No option, flag or hook nobody asked for.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-3-w1-<n>.log 2>&1"`
  The lock is shared with other lanes: wait for it, never bypass it. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (also under the lock).
- Standing failing tests, leave alone: `pipelines/boot/paramsSlotWiring.test.ts` (2), `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`, `plugins/pluginVariables.int.test.ts`, `plugins/pluginDefaultConfigName.int.test.ts`.

## Stop and ask (in your report, and stop that part) when
A file outside Files owned must change; a name not given here is needed in a place a person reads; a migration or stored fact seems needed; a rule above conflicts with the code.

## Done means
Green, with counts and log paths: your two new test files; `src/lib/server/sessions/settingsForm.int.test.ts`; `src/lib/server/sessions/turnStandstill.int.test.ts` (the form's statement counts unchanged); `src/lib/server/pipelines/runtime/statementFloor.chat.int.test.ts` and `src/lib/server/pipelines/runtime/unknownEntries.reply.int.test.ts` (Chat 462+309, Story 680+307 unchanged); `src/lib/server/pipelines/registrations`; `src/lib/shared/conformance`. `tsc` 0 errors.

## Report (final message, under 300 words)
Changed files; the bringer rule as built; how the plugin group's name and key are found; statements added and when; tests run with counts and log paths; assumptions; anything noticed and not done; any rule you broke.
