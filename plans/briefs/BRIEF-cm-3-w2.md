# BRIEF cm-3-w2 — the `speakerMemory` switch on the two relationship nodes (SDK + bindings) — 2026-11-19

**Edit tool only.** No `sed -i`, no `cat >>`, no `tee`, no python/node scripted rewrites, no `prettier --write`, no heredoc into a repo file. Every change to a repo file is an Edit. The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. Here: run `pgrep -af "vite dev|node build/index.js"`; anything but the owner's installed app under `/home/jody/Serene Pub/` (leave it alone, never signal it) means do not build — report "blocked on your dev server".

Repos `/home/jody/github/serene-pub` (app) and `/home/jody/github/serene-pub-sdk` (SDK). Never `git checkout` / `restore` / `stash` / `add` / `reset` in either repo (most of the SDK is uncommitted). Never `kill -9`. `npm run sdk:build` and `npm run sdk:test` run from the app root only, under the shared lock. Comments state the rule, never history ("no longer", "used to", "previously", "now" as history are forbidden). Another worker (w1) edits `pipelines/runtime/host.ts`, `host.read.lorebookEntries.ts`, `runReads.ts`, `utils/graph*`, `characters/versions.ts` at the same time; lane `tc-1c-fix` edits `pipelines/boot/turnControlsPass*`, `registrySync.ts`, `turnControlsMapping*`: never touch those.

## Rules your work depends on (quoted)

- Lane brief item 2: *"SDK: declare `speakerMemory` on `relationships-known` and `relationships-perspectives` exactly as cm-D declared it on the other reads (same label, a description in the same pattern; no new sentence shape), so the pipeline's one switch covers them (`GANGED_PARAMS`); pass it through `readGraph` (`pipelines/runtime/bindings.ts` ~372). Re-pin the two registry hashes with "(was …)"."*
- cm-D's helper, `contracts/src/queries.ts` ~722: `speakerMemoryParam(description)` (boolean, default `true`, label *Read as the speaker remembers*). The sentence pattern of its descriptions: *"A speaking character with a Memory reads ‹what this read reads› as of its Memory: its line and date, and nothing before its *Nothing before*."* A Memory's *Nothing before* changes no tie (a tie is not an event; the cm-2 test "a Memory with only Nothing before changes no tie"), so the relationship sentences end after "its line and date."
- The registry hash pins carry a dated note with the old value: e.g. `"core:query/world-lore@1": "17dd151ca749b6", // 2026-11-19 cm-1-w4: speakerMemory param added (was "10470d82c74e65"); …`.

## Build

1. **SDK `contracts/src/queries.ts`**: `relationshipsPerspectives` and `relationshipsKnown` declare `speakerMemory` in their params schema, after `maxEntries`, with:
   - perspectives: `speakerMemoryParam('A speaking character with a Memory reads its own views of the others as of its Memory: its line and date.')`
   - known: `speakerMemoryParam('A speaking character with a Memory reads how the others regard it as of its Memory: its line and date.')`
   Both use `relationshipSlots(...)`, and `relationship-search@1` spreads `relationshipSlots('graph relationships').params` and `.params.schema` — **`relationship-search@1`'s declaration and its hash must not change** (key order included). So do not add the param inside `relationshipSlots` unconditionally; give the two nodes the extra key without touching what `relationship-search` receives (e.g. an optional second argument to `relationshipSlots` that adds `speakerMemory` after `maxEntries` only when given). Update the `speakerMemoryParam` doc comment (~713) in one clause: also declared on the two relationship nodes, which carry no `speakerInCast`.
2. **SDK `sdk-tests/speakerMemory.test.ts`**: its rule "declares `speakerMemory` iff it declares `speakerInCast`" gains the two relationship nodes as the stated exception (they declare `speakerMemory`, last, with no `speakerInCast`); assert their label/default/type like the others. Header comment adjusted in one sentence.
3. **SDK `INTEGRATING.md`** ~1701–1711: replace "(`relationships-perspectives@1` and `relationships-known@1` declare no `speakerMemory` and always follow it)" with a statement that they declare it too (off, they read the ties as the session does). **SDK `guides/genres-presets-and-routines.md`** ~520: one clause that the two relationship reads carry it too. No other text.
4. **App `src/lib/server/pipelines/runtime/bindings.ts`**: `relationships-perspectives@1` and `relationships-known@1` bindings declare `params: ["maxEntries", "speakerMemory"]`; `readGraph` (~364) adds `...speakerMemoryQuery(input?.params)` to its `graph_context` query (import `speakerMemoryQuery` from `./bindings.shared` if not already imported in this file). Nothing else in this file.
5. `npm run sdk:build` (app root, lock, pgrep check), then `npm run sdk:test` (lock): only the four standing failures may fail; list them.
6. **App `src/lib/server/pipelines/boot/registryHashes.test.ts`**: run it; re-pin exactly the two changed hashes in the existing style: `// 2026-11-19 cm-3-w2: speakerMemory param added (was "<old>")` prepended to any existing note. Any other hash moving: stop and report (do not re-pin it).
7. Run the panel tests and report whether the ganged *Read as the speaker remembers* control moved its home (it sits on the first read of a pipeline that declares the param, `home: "first"`; if a relationship node now comes first in any shipped pipeline, the home moves — report which pipeline, do not change anything to prevent it).

Commands (always under the lock; never pipe vitest into `head`):

```
L=/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad
cd /home/jody/github/serene-pub && flock $L/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npm run sdk:build > $L/cm-3-w2-sdkbuild.log 2>&1"
cd /home/jody/github/serene-pub && flock $L/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npm run sdk:test > $L/cm-3-w2-sdktest.log 2>&1"
cd /home/jody/github/serene-pub && flock $L/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/pipelines/boot/registryHashes.test.ts src/lib/server/pipelines/config/panel src/lib/server/pipelines/runtime/structuralCompat.test.ts src/lib/server/pipelines/runtime/speakerMemoryQuery.test.ts > $L/cm-3-w2-<n>.log 2>&1"
```

(`$L` is expanded by your shell before `bash -c`; if a permission check refuses a variable, write the path out in full.) Standing failing app tests, left on purpose: `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`. Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > $L/cm-3-w2-tsc.log 2>&1` (report errors in your files only). `npx prettier --check` each file you touched (SDK files from the SDK root with `npx prettier --check <file>`).

## Files owned (edit only these)

SDK: `contracts/src/queries.ts` (the two declarations, `relationshipSlots` if needed, the `speakerMemoryParam` doc comment), `sdk-tests/speakerMemory.test.ts`, `INTEGRATING.md` (the one paragraph), `guides/genres-presets-and-routines.md` (the one paragraph). App: `src/lib/server/pipelines/runtime/bindings.ts` (the two params lists, `readGraph`'s query, one import), `src/lib/server/pipelines/boot/registryHashes.test.ts` (the two pins).

## Stop and report (do not decide) when

Any hash other than the two moves; `relationship-search@1`'s declaration would change; the ganged control's home moves; another file must change; a new name seems needed; a test must be loosened.

## Report (final message, under 300 words)

Changed files (both repos); the two old → new hashes; sdk:build result; sdk:test failures by name; app tests with pass counts and log paths; ganged home moved or not; tsc result for your files; anything noticed and not done; any rule broken.
