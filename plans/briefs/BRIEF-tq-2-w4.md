# BRIEF tq-2-w4 — the disable path tells the owner after the option is gone — 2026-11-19

Worker of lane tq-2. One function in one file, then rerun one test file. App repo `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` in this task.)

## The failure
`src/lib/server/plugins/pluginTurnOrderOptions.int.test.ts` case **8b** fails: on a disable, the settings form pushed to the session's owner still lists the withdrawn plugin option. Cause: `projectPluginTurnOrderOptions` (`src/lib/server/plugins/turnOrderOptions.ts`, the loop over `byOrigin` at ~152–165) calls `clearPluginTurnOrderChoices` (which clears the column **and** pushes the form) and only then drops the rows. The uninstall path drops the rows first (`cullPluginProjection`) and then clears, which is why case 6 passes.

## Rule (owner TQ8, 2026-11-19: a disabled plugin — "Same as uninstall: clear the choice"; a second boot changes nothing)
The owner is told after the option is gone, so the pushed form lacks it. A pass cut short between the drop and the clear must still be finished by the next pass.

## The change — `src/lib/server/plugins/turnOrderOptions.ts` only, Edit tool only
In `projectPluginTurnOrderOptions`, for every origin that is not an enabled plugin's:
1. The keys to clear are the union of that origin's existing genre-scope rows' keys **and**, when the origin belongs to a plugin row that is disabled, the option keys its manifest declares (`pluginTurnOrderOptionsOf(p.manifest)` → `option.key`). A disabled plugin with declared options is visited every pass even when it has no rows left (so a pass cut short after the drop is finished by the next).
2. Drop the rows first (`replaceRows(db, { kind: "genre", genreId }, [], [origin])` per genre, as today), **then** clear (`clearPluginTurnOrderChoices(db, keys, io)`, io read from `pluginPushIo()` only when a session holds one of the keys, as today).
3. A pass with nothing to drop and no session holding a key writes nothing (`changed` false, `cleared` []). A pub where no plugin declares options and no `package:` genre row exists still issues exactly the one read it issues today.
Update the function's doc comment and the module header line that says "clear, then drop" to state the rule: drop, then clear, so the owner is told after the option is gone; a disabled plugin's manifest still names its keys, so a pass cut short between is finished by the next. Comments state the rule, never the history (no "no longer", "used to", "previously", "now" as history). Touch nothing else in the file; no other file.

## Edit rules
Edit tool only — no `sed -i`, no scripted rewrites, no `prettier --write`. No git command that changes the index or working tree. Other lanes' uncommitted work is in the tree: leave it.

## Check
- `git diff -- src/lib/server/plugins/turnOrderOptions.ts` — this file is new and untracked, so instead show the changed function in your report.
- Under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/server/plugins/pluginTurnOrderOptions.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-2-w4-1.log 2>&1"`
  All 14 tests in that file must pass (8b included; 9's second boot must still report `{ changed: false, cleared: [] }`). Do not edit the test file; if a case fails, report it with the reason.
- Never start, stop, signal or rebuild any server; no `npm` scripts; never `kill -9`.

## Report (your final message)
The new function body, the test count with the log path, anything you could not do and why.
