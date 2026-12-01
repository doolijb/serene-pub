# BRIEF tq-2-w2 — plugin turn order options: the canon and the SDK contract — 2026-11-19

Worker of lane tq-2. Documents only: two files, exact text given below. You apply it; you do not reword it beyond fitting the surrounding table syntax.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no build of any kind in this task.)

## Files you may edit (nothing else)
1. `/home/jody/github/serene-pub/NOMENCLATURE.md` — one new row in §9, one new ledger bullet at the end of the file.
2. `/home/jody/github/serene-pub-sdk/INTEGRATING.md` — §1e (line ~1064) and §1i (line ~1382) only.

## Edit rules
Changes with the Edit tool only — no `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`. No git command that changes the index or working tree in either repo (no add, checkout, restore, stash, commit); never `git checkout`/`restore` in `../serene-pub-sdk` (most of it is uncommitted). Both files hold other lanes' uncommitted work: touch only the lines named here. Read by line range (`offset`/`limit`), never the whole file (NOMENCLATURE is ~4,500 lines). No other product's name. Comments and canon state the rule, never the history.

## 1. NOMENCLATURE §9 — new row
Insert a new table row **directly after** the row that starts `| **turn order option builders** (` (line ~480), same table, same column syntax (`| name | text |`):

```
| **plugin turn order option** (`ExtensionDecl.turnOrderOptions`; a `registrations` row at genre scope, origin `package:<pluginId>`) 🚧 | **Built 2026-11-19 (lanes tq-1, tq-2; owner TQ1 "Build it: a plugin can add a turn order option to a genre it names", TQ2, TQ4, TQ5, TQ8).** A **turn order option** a plugin adds to a genre it does not own: one registration on **Turn order asked**, labelled, never marked default. Why: a plugin may offer another way to take turns in a genre without shipping the genre. Owns: its offer in the named genre — one genre-scope row per option, written only by the projection (`projectPluginTurnOrderOptions`, `plugins/turnOrderOptions.ts`) while the plugin is installed and enabled. The install door refuses what `turnOrderOptionFindings` refuses, in its sentences; a named genre that is not installed lets the install succeed with a warning to the administrator, and the option is offered once that genre arrives. Uninstalling or disabling the plugin clears every session's choice of one of its options through `setTurnOrderOption` (the session runs the genre's default; an owner who is online is told) and removes the rows; with the plugin subsystem off a disable takes effect at the next boot. Re-enabling or reinstalling restores no choice. Does not own: the genre's default (core > genre > preset > config: a plugin adds an offer and sets no rule), the session's choice (**turn order option**), an administrator's preset rows that name it (they stay and fall back to the default), its words in the _Turn order_ list (`sessions/settingsForm.ts`). A step that uses a connection runs only core's **turn advise**, and degrades as core's own model option does. ⚠ Not a genre's own option (its defaults), not a swap. |
```

## 2. NOMENCLATURE — ledger bullet
Append one bullet **after the last line of the file** (the last bullets are dated `- **2026-11-19 (lane …` entries; match their form):

```
- **2026-11-19 (lane tq-2 — the app half of plugin turn order options; owner TQ1, TQ4 "Install, warn the administrator, and offer the option once that genre arrives", TQ5 "Clear the choice at uninstall: the session is simply on the default", TQ8 "Same as uninstall: clear the choice"; no migration, no setting, event or socket event).** *new* 🚧 §9 row **plugin turn order option**. *new (app)* `plugins/turnOrderOptions.ts`: `pluginTurnOrderOptionsOf`, `installedGenreIds`, `turnOrderOptionInstallFindings`, `projectPluginTurnOrderOptions`, `pluginTurnOrderOptionKeys`, `clearPluginTurnOrderChoices`; `RegistrationProjectionReport.turnOrderOptions`; `cullPluginProjection`'s `turnOrderOptions` count; `sockets/sessionSettings.ts` `tellSettingChanged` (the one tell-the-owner path after a setting's write, shared by `sessions:updateSetting` and the system clear) and `inSessionWriteOrder`, exported. 🚧 Provisional administrator copy: *"‹Plugin›" offers the turn order "‹label›" for the genre "‹genre›", which is not installed; it will be offered once that genre is.* SDK `INTEGRATING.md` §1e, §1i: the host's half lands (🚧 lifted).
```

## 3. INTEGRATING §1e (line ~1064, the paragraph starting `🚧 **A plugin's option on a genre it names**`)
- Replace the opening `🚧 **A plugin's option on a genre it names** (TQ1, TQ2, TQ4, owner 2026-11-19; the instance's half is lane tq-2, so this paragraph is the contract until it lands).` with `**A plugin's option on a genre it names** (TQ1, TQ2, TQ4, TQ5, TQ8, owner 2026-11-19; host: lane tq-2).`
- Replace the sentence starting `What the host does (🚧 until tq-2):` up to (not including) ` Conformance C42;` with:
  `What the host does (\`plugins/turnOrderOptions.ts\`): both install doors judge the stored options with \`turnOrderOptionFindings\` before anything is written and refuse on its errors; the projection writes one \`registrations\` row per option at genre scope, origin \`package:<pluginId>\`, never default, while the plugin is installed and enabled, in a genre that is installed (core's, a package's, or one made on the pub); a named genre that is not installed lets the install succeed, warns the administrator, and offers the option once that genre arrives. Uninstalling or disabling the plugin sets each session's \`sessions.turn_order_option\` that holds one of its options to null through the column's one writer (\`setTurnOrderOption\`), tells an owner who is online (\`session-updated\` with the cause \`system\`, the settings form, the turn line), and removes the rows; the session runs the genre's default. With the plugin subsystem off, a disable takes effect at the next boot's projection. Re-enabling or reinstalling restores no choice; an administrator's preset rows that name the option stay and fall back to the default. 🚧 (lane tq-3) The Turn order list shows a plugin's options in a group headed by its display name.`

## 4. INTEGRATING §1i (line ~1382)
Replace
```
  🚧 A plugin's turn order options (`ExtensionDecl.turnOrderOptions`, §1e) are genre-scope rows
  of origin `package:<pluginId>` on a genre the plugin names, judged by the one door
  (`registrationFindings`) inside `turnOrderOptionFindings`.
```
with
```
  A plugin's turn order options (`ExtensionDecl.turnOrderOptions`, §1e) are genre-scope rows
  of origin `package:<pluginId>` on a genre the plugin names, judged by the one door
  (`registrationFindings`) inside `turnOrderOptionFindings` and projected while the plugin is
  enabled (`plugins/turnOrderOptions.ts`).
```

## Check before you report
- `git -C /home/jody/github/serene-pub diff -- NOMENCLATURE.md` and `git -C /home/jody/github/serene-pub-sdk diff -- INTEGRATING.md`: only your hunks were added by you (other lanes' hunks were already there; compare against what you saw before editing).
- `grep -n "no longer\|used to\|previously" ` over the lines you added: none.
- Run nothing else: no tests, no build, no server.

## Stop and ask (in your report) when
an anchor line is not where the brief says or reads differently; say what you found and do not improvise the placement.

## Report (your final message)
The two files, the line numbers of each change, the anchors you matched, anything that did not fit.
