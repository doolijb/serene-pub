# BRIEF rg-1f-b-w2 — remove the unreachable `admin:<key>` layering of a preset's routine groups (RGN8, 2026-11-20)

Supervisor: rg-1f-b. App repo `/home/jody/github/serene-pub`. Report back in your final message (under 500 words).

## Ruling (owner, 2026-11-20; quoted — do not reinterpret)
**RGN8** — "Keep the refusal and remove the unreachable code: an administrator duplicates a preset to change its group".

## Goal
Lane rg-1e built an administrator's change to a routine group **at a preset's scope**, stored as a `routine_groups` row keyed `admin:<key>` (`GENRE_CHANGE_PREFIX`, `registrations/rows.ts` ~324), layered after the preset's own declaration. Nothing reachable writes such a row: a shipped preset refuses every save with "Shipped presets stay as shipped — duplicate one to change what it registers." (`src/lib/server/sockets/sessionAdmin.ts` ~1225; the admin page is read-only for it), a pub preset writes plain keys, and the boot fold leaves shipped presets alone. Remove that preset-scope layer and its tests. Keep the refusal sentence and the duplicate path exactly as they are.

## What to remove (verify each against the code before editing)
1. `src/lib/server/pipelines/registrations/resolve.ts` `mergeGroupLayers` (~293–318): the `adminAtPreset` filter and its place in the third argument; every preset row goes to `presetGroupChangesOfRows`. Update its doc comment so it lists the layers that remain (the genre's declarations with its `admin:` changes, the preset's changes then its declarations, then the session's fields). Remove the `GENRE_CHANGE_PREFIX` import only if nothing else in the file uses it.
2. `src/lib/server/pipelines/registrations/presetRows.ts`: `presetOwnGroupRows` (~57–60) exists only to filter `admin:` rows out — read the preset's group rows directly (`groupRowsAt`) and drop the helper if nothing else calls it; update the comments at ~57 and ~162–166 that speak of an administrator's `admin:` change rows at a preset; drop the `GENRE_CHANGE_PREFIX` import if unused.
3. `src/lib/server/pipelines/registrations/groupRows.ts`: **leave `genreLayerGroups` (the genre scope's `admin:` changes) as it is** — RGN8 is about a preset's group. Change only a comment there if it speaks of the preset-scope layer.
4. Tests: `registrations/presetGroups.int.test.ts` test 7 "an administrator's change at a preset" (~219–256) and the header line ~5 that names it; `registrations/resolve.test.ts` the two tests ~144–165 ("an administrator's `admin:` change at a preset layers…", "the `admin:` row is not a declaration of its own"). Delete them with the Edit tool. Keep every other test.
5. Search for anything else that names the preset-scope layer and report it (do not edit outside Files owned): `grep -rn "admin:<key>\|adminAtPreset\|admin.*at a preset\|at that preset" src docs NOMENCLATURE.md --include=*.ts --include=*.md --include=*.svelte`. Known: `NOMENCLATURE.md` *routine group* row says "an administrator's change at a preset's scope is stored under `admin:<key>` and layers after that preset's own declaration (`mergeGroupLayers`; nothing reachable writes one while shipped presets stay as shipped)" — the supervisor edits NOMENCLATURE, not you; list every hit in your report.

## What must still hold (prove with a test)
- A shipped preset refuses a change to its routine group with the sentence above: find the existing test (`grep -rn "Shipped presets stay as shipped" src --include=*.test.ts`); if none covers a **group** change (`groups` / `changeGroups` on `sessionPresets:update` for a shipped preset), add one int test that sends one and expects that refusal and no row written.
- Duplicating a preset copies its routine groups (`copyPresetChanges` / clone in `presetRows.ts` ~187): find the existing test; if none checks groups, add one assertion that the copy carries the source's groups.

## Files owned (edit only these)
`src/lib/server/pipelines/registrations/resolve.ts` (`mergeGroupLayers` and its comment only); `src/lib/server/pipelines/registrations/presetRows.ts`; `src/lib/server/pipelines/registrations/groupRows.ts` (comments only); `src/lib/server/pipelines/registrations/presetGroups.int.test.ts`; `src/lib/server/pipelines/registrations/resolve.test.ts`; one new test file under `src/lib/server/pipelines/registrations/` or `src/lib/server/sockets/` only if no existing file fits the two checks above.

## Out of scope
The genre scope's `admin:` layering (registrations and routine groups); the boot fold (`boot/routineGroupFold.ts`); `sessionAdmin.ts`; the admin preset page; NOMENCLATURE and docs (report the hits).

## Stop and ask (in your report; stop that part) when
Anything reachable does write a preset-scope `admin:` group row (then nothing is removed — report the writer with file:line); a file outside Files owned must change; a test you did not write fails for a reason you cannot tie to your change.

## Done means
Green: `src/lib/server/pipelines/registrations` and `src/lib/server/pipelines/boot/routineGroupFold.int.test.ts` (standing failure elsewhere in boot: `paramsSlotWiring.test.ts`, 2 tests — do not run the whole boot folder); `tsc` 0.

Commands (exact; one heavy command at a time — the lock serialises across lanes):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1f-b-w2-<n>.log 2>&1"` — always at least one path; never pipe vitest into `head`; never `-u`. Read the log with grep/tail afterwards.
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (paste the tail of its output).
Note: the supervisor rebuilds the SDK while you work (the catalogue gains Story's, the Lair's and the Dungeon Crawler's routine group `scene-keeping`). A test that fails only because Story now declares that group is not yours to fix — report it with its name and assertion.

## Rules (quoted from the project's rules; they bind you)
- *"This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."*
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."*
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You run no `sdk:build` at all in this task.)
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no heredoc appends, no python or scripted rewrites, no `prettier --write`. No git command that changes the index or working tree (`add`, `commit`, `checkout`, `restore`, `stash`). No migration. No `npm run build`. Never `kill -9`.
- Comments state the rule, never the history: never "no longer", "used to", "previously", "now" in a comment (a conformance test rejects them). No other product's name in any file. It is a **session**, never a *chat*.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Do what this brief says at the size it says. Anything else you notice goes in your report under **Noticed, not done**.

## Report
Exactly what was removed (file:line before), what replaced it; the two "must still hold" tests (name, file); tests run with log paths and counts; tsc result; every grep hit from step 5; Noticed, not done; any rule you broke.
