# BRIEF cm-1-w4 — cast Memory: the switch, the panel and the SDK (part cm-D)

**Edits: exact-string edits with the Edit tool only. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`.** The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'.

Also before `sdk:build`: `pgrep -af "node build/index.js"` must show nothing but the owner's installed app under `/home/jody/Serene Pub/` (never touch or signal that one); if another `node build/index.js` is up, wait and report. `npm run sdk:build` runs from the app root only, under the shared lock (below). Never `git checkout` / `restore` / `stash` in `../serene-pub-sdk` (most of it is uncommitted). Both repos are staged: run no git command that changes the index or working tree.

Another worker (w5) edits `client/lorebooks/*`, `docs/lorebook-cast.md`, `docs/lorebook-time.md` and `NOMENCLATURE.md` at the same time: never touch those.

## Goal

The owner ruled a cast version's **Memory** (*Remembers as of* a line and date; *Nothing before* a date) changes what that character reads when it is the speaker. The host already honours it in the lore read (`pipelines/runtime/host.read.lorebookEntries.ts`: `q.speakerMemory !== false`; `sessions/speakerMemory.ts`). This brief adds the **switch**: one on-by-default read param `speakerMemory`, declared beside `speakerInCast`, carried from the query that asked to the host, logged as receipts, and gathered by the panel into one switch per pipeline.

Ruled text (lane brief): *"One on-by-default read param, in the manner of `knownToSpeaker` and `speakerInCast` (boolean, default `true`, declared on the same reads that carry `speakerInCast`, placed after it …), read by the host from the query that asked, and gathered by the panel into one switch per pipeline (`pipelines/config/panel/ganged.ts` `GANGED_PARAMS` is a table: add the entry). Off → the speaker reads as the session does. SDK: the param on the contracts, doc comments, the guide, `INTEGRATING.md`; `sdk:build`; registry hashes re-pinned with "(was …)"; param-enumerating tests re-pinned (old → new)."* Refresh: *"One on-by-default read param `speakerMemory` beside `speakerInCast` (`pipelines/config/panel/ganged.ts` ~41; SDK `contracts/src/queries.ts`, `INTEGRATING.md`, `guides/genres-presets-and-routines.md`, new `sdk-tests/speakerMemory.test.ts`, the registry-hash and param-enumerating tests). Additive."* The name `speakerMemory` is given.

## Build

### SDK (`/home/jody/github/serene-pub-sdk`)
- `contracts/src/queries.ts`: a `speakerMemoryParam(description)` helper beside `speakerInCastParam` (~705), same shape: `type: 'boolean'`, `default: true`, `label: { en: 'Read as the speaker remembers' }` (🚧 ★ provisional; mark it so in the doc comment like `speakerInCastParam`'s), and on **every** read that declares `speakerInCast` (grep `speakerInCast:`; ~10 places, including any literal `speakerInCast: {` one), a `speakerMemory` entry placed right after it, each with one sentence of description fitting that read (e.g. for a lore read: "A speaking character with a Memory reads this lore as of its Memory: its line and date, and nothing before its *Nothing before*."; for earlier scenes: "A speaking character with a Memory leaves out the scenes before its *Nothing before*."). One sentence each.
- Doc comment on the helper: what it does, off → the session's reading, Timeline off → no effect, narrator → no effect.
- `INTEGRATING.md` (canonical, in the SDK repo; read it by section — `grep -n speakerInCast`): add `speakerMemory` wherever `speakerInCast` is described as a per-speaker read param, one or two sentences.
- `guides/genres-presets-and-routines.md`: same, where `speakerInCast` is described.
- New `sdk-tests/speakerMemory.test.ts`: on the pattern of the existing speakerInCast SDK test if one exists (grep `sdk-tests` for `speakerInCast`): every read that declares `speakerInCast` declares `speakerMemory` right after it, boolean, default true.
- Registry hashes and param-enumerating tests: find every pinned hash/list that moves (`grep -rn "speakerInCast" sdk-tests/`, and the registry hash pins, e.g. `grep -rn "(was " sdk-tests/ | head`). Re-pin each with "(was <old>)" in the comment as the existing pins do; param lists old → new.
- Build and test: `npm run sdk:build` from the APP root, then `npm run sdk:test` from the app root, both under the lock. **Four SDK failures are known and standing**; any other failure is yours.

### App (`/home/jody/github/serene-pub`, under `src/lib/server/pipelines/` unless said)
- `runtime/bindings.shared.ts`: `speakerMemoryQuery(params)` beside `speakerInCastQuery` (~385), same shape: omitted while on, `{ speakerMemory: false }` when the query that asked says `false`.
- `runtime/bindings.retrieval.ts`: spread `...speakerMemoryQuery(input?.params)` wherever `...speakerInCastQuery(input?.params)` is spread into a lore read (~500, ~764), and add `"speakerMemory"` after `"speakerInCast"` in each `params: [...]` list (~319, ~457, ~822). Log the speaker-Memory receipts to the run log where the history-left-out receipt is logged (`logHistoryLeftOut` or similar): `speakerMemoryReceiptsOf(rows)` from `sessions/speakerMemory.ts` returns `string[]`; `ctx.log("info", line)` for each. Find where the in-cast receipt is logged and follow it exactly.
- `runtime/bindings.relationships.ts`: the same spread at ~145, `"speakerMemory"` after `"speakerInCast"` in its `params` list (~605), and the receipts where `chosenEntryIds` reads lore (follow how that file logs any lore receipt; if it logs none, log none and say so).
- `runtime/bindings.outlets.ts` (earlier scenes, ~280): the *Nothing before* filter there must also honour `input?.params?.speakerMemory === false` (off → no filter). Read the block first (`git diff` shows it).
- `config/panel/ganged.ts` `GANGED_PARAMS`: add `speakerMemory` after `speakerInCast`: `label: "Read as the speaker remembers"`, `description: "A speaking character with a Memory reads lore as of its Memory, on every read of this pipeline."` (both 🚧 ★ provisional, as the table's header comment already says of every entry). Decide `home` by reading how `speakerInCast`'s `home: "first"` is explained and say what you chose and why.
- Param-enumerating app tests: `grep -rln "speakerInCast" src --include=*.test.ts` — any test that lists a read's params or pins a panel's ganged list needs `speakerMemory` added (old → new in your report). Standing failing app tests left on purpose (do not fix): `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`.
- `docs/pipelines.md`: where the two per-speaker switches (*Only what the speaker knows*, *Only scenes the speaker was in*) are described, the third: what it does in one or two sentences, on by default, off → the session's reading; "Memory" is set on a cast member (see `docs/lorebook-cast.md`).

## Rules (quoted)

- P5: "A user-facing declaration without purpose, group and reach gets a validation **warning** and lands under Advanced." Follow exactly what `speakerInCast`'s declaration carries.
- "Removing or renaming a published SDK name is the owner's call." This brief only adds.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). No other product's name. It is a **session**, never a *chat*.
- The owner's standing instruction: optimize as you go; add no reads to a setup that has not enabled the feature. The param adds no statement.

## Files owned

SDK: `contracts/src/queries.ts`, `INTEGRATING.md`, `guides/genres-presets-and-routines.md`, new `sdk-tests/speakerMemory.test.ts`, the sdk-tests that pin hashes or param lists which move. App: `pipelines/runtime/bindings.shared.ts`, `bindings.retrieval.ts`, `bindings.relationships.ts`, `bindings.outlets.ts`, `pipelines/config/panel/ganged.ts`, the app tests that enumerate params or ganged entries, `docs/pipelines.md`. If another file must change (e.g. a registry hash pinned in an app file), list it and stop and ask unless it is a pinned hash or list that only moves because of this param (then re-pin it and report old → new).

## Tests (Done means)

Run under the lock, one at a time, always naming paths (never pipe vitest into `head`):
```
until ! pgrep -f "^node .*vitest" >/dev/null; do sleep 5; done
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > plans/cm-1-w4-<n>.log 2>&1"
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npm run sdk:build > plans/cm-1-w4-sdkbuild.log 2>&1"
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npm run sdk:test > plans/cm-1-w4-sdktest.log 2>&1"
```
- `sdk:test`: only the four standing failures.
- App: `pipelines/config/panel/` tests (ganged), the params-enumerating tests you touched, `pipelines/runtime/speakerMemory.reads.int.test.ts`, `pipelines/runtime/earlierScenesQuery.int.test.ts`, and the four statement baselines with `KN2_SHA_LOG=/home/jody/github/serene-pub/plans/cm-1-w4-shas.txt` set inside the `bash -c`: `pipelines/runtime/unknownEntries.reply.int.test.ts sockets/sessions.lairUnknownEntries.int.test.ts pipelines/runtime/statementFloor.chat.int.test.ts pipelines/runtime/statementFloor.leanGenre.int.test.ts` (paths under `src/lib/server/`). Compare with `plans/cm-1-shas-before.txt`: every sha and count equal (`diff <(sort a) <(sort b)` empty). Any difference: stop and report it. New `pipelines/runtime/speakerMemoryQuery.test.ts` (yours): `speakerMemoryQuery` is omitted while on and `{ speakerMemory: false }` when off.
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in your files only). `npx prettier --check` your changed app files (compare with `git show :<file> | npx prettier --stdin-filepath <file>` to tell your drift from drift already there); SDK files as the SDK's prettier config says.

## Stop and ask when

CLAUDE.md §Decisions applies; a name or sentence beyond those given is needed (the per-read description sentences are yours to write in the given manner; list them all); a file outside Files owned must change; `sdk:build` is blocked.

## Report

Return in your final message (no report file): changed files (both repos); each read that gained the param; every re-pinned hash/list (old → new); the panel entry and `home`; receipts wiring; `sdk:build`/`sdk:test` results (which failures); app tests with counts and log paths; baselines compared; **Noticed, not done**.
