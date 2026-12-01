# BRIEF cm-3-w4 — the graph reads say what a Memory did; the days this session lived stay the speaker's (entries-named, ties) — 2026-11-19

**Edit tool only.** No `sed -i`, no `cat >>`, no `tee`, no python/node scripted rewrites, no `prettier --write`, no heredoc into a repo file. Every change to a repo file is an Edit. The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build`; the SDK dist is already built with the two relationship nodes declaring `speakerMemory`.)

Repo `/home/jody/github/serene-pub`. Run no git command that changes the index or the working tree (no `git add`, `checkout`, `restore`, `stash`, `reset`). Never `kill -9`. No migration. Inside `db.transaction(async (tx) => …)` use only `tx`. Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts` forbids "no longer", "used to", "previously", "now" as history). It is a session, never a chat. Lane `tc-1c-fix` edits `pipelines/boot/turnControlsPass*`, `registrySync.ts`, `turnControlsMapping*`: never touch those. No SDK file.

## Rules your work depends on (quoted)

- Owner, standing: *"a setup with no Memory set, or the switch off, or no timeline, pays nothing — no statement, no changed prompt — in any read order."* Everything below runs **only when a Memory with *Remembers as of* applies**; a no-Memory run must issue exactly the statements it issues today (the four baselines and the "pays nothing in any read order" tests in `speakerMemory.reads.int.test.ts` stay green unchanged).
- P1: *"every automatic action shows its cause"*. Lane brief item 2: *"A receipt in the run log when a Memory narrowed the edges a graph read returned, in cm-1's receipt form ("Read as ‹name› remembers: ‹line›, ‹date›" — reuse the same builder in `sessions/speakerMemory.ts`; if a count line is needed, follow the existing "‹n› … left out" pattern and list it in your report for the owner's copy list)."* The supervisor's reading: the receipt is logged when the edges were read at the Memory's *Remembers as of* (the same condition the lore read logs it on); no count line, no new sentence.
- CM5 (owner): *"the days this session itself lived are kept."* `sessions/speakerMemory.ts` rule 4: *"the History days behind this session's scenes are read for the speaker as the session reads them, whatever *Remembers as of* cuts. *Nothing before* still applies to them."* Lane brief item 6: *"`entries-named` applies CM5 … the same way the lore read does; and a relationship dated by a History day this session lived is kept under the same rule. If either needs a read that a no-Memory run would pay, stop that part and report."*
- The lore read's CM5 today (`host.read.lorebookEntries.ts` ~1030–1050): `behindIds` = `(await sessionSceneCastsOf(db, sessionId, lorebookReads)).scenes.filter(sc => sc.historyEntryId !== null).map(sc => sc.historyEntryId)`, only when `memory.remembersAsOf`; `speakerMemoryRows` adds those History rows from the session-reading read.

## Build

1. **`CarriedSpeakerMemory` gains `lived: number[]`** (`host.read.lorebookEntries.ts`): the History entry ids behind this session's scenes, read in `speakerMemoryOfRun`'s load (`sessionSceneCastsOf(db, sessionId, reads)`, memoised per run) **only when `memory.remembersAsOf` is set**; `[]` otherwise. Doc line on the field. The lore read's own CM5 is left as it is.
2. **Graph receipts.**
   - `host.ts` `graph_context`, `graph_relationships` (speaker branch), `graph_entry_links`: the `edgeReadingOf` closure keeps the carried Memory it applied (only when `remembersAsOf` was set and its reading returned); after the builder returns a non-null object, `noteSpeakerMemory(result, { name, asOf: { line, date: remembersAsOf.date }, bar: null })` (`sessions/speakerMemory.ts`). Nothing noted when no Memory applied.
   - `bindings.ts` `readGraph`: after the `graph_context` read, `for (const line of speakerMemoryReceiptsOf(summary)) ctx.log("info", line)`.
   - `bindings.relationships.ts` (`relationship-search@1`): after `rows`/`links` are read, log `speakerMemoryReceiptsOf(rows)` (or of `links` when `rows` gave none). The node logs each distinct line once: pass the lines already logged into `chosenEntryIds` so its lore receipt is not repeated (a local `Set<string>`; no new export).
3. **CM5 for ties** (`utils/graphContextFormatter.ts`): `EdgeReadingOf` answers `{ reading: LineReading; lived: readonly number[] } | undefined` (host passes `m.lived`). In `sessionLine`, when the edge reading applies (its `lorebookId` is the graph book) and `lived` is not empty and the session's reading is on this book, `onLine(rows)` = the rows on the edge reading (`nearestTieVersions(await rowsOnReading(db, rows, edge), edge.line)`) plus, from the rows on the session's reading (same two steps with the session's reading), those whose `historyEntryId` is in `lived` and that are not already among them (by `id`), in the input order. Otherwise exactly today's code path (no extra statement). Doc comment: one sentence stating the rule. `graphEntryLinks.ts` keeps its own type and is not changed (links: report under Noticed).
4. **CM5 for `entries-named`**: `bindings.outlets.ts` passes `lived: carried.lived` inside `speakerMemory` to `entriesNamedIn`; `loreMatch.ts` `entriesNamedIn`: `speakerMemory.lived?: readonly number[]`. When `speakerMemory.reading` is set and `lived` is not empty, for the book the session's reading is of: also list that book at the session's reading (`entriesAsRead(db, bookId, reading, "session", opts.typeIds)`), and add each History entry (`HISTORY_TYPE_ID`) whose id is in `lived` and that the Memory's listing lacks, in entry order; such an entry's overlays and `entryAt` use the session's reading, the others the Memory's (fetch overlays per reading for its own ids). *Nothing before* still applies to all (the existing bar check). Doc comment on `speakerMemory`: one clause.
5. **`docs/pipelines.md`** ~397: the two relationship steps carry the switch too (Off: they read the ties as the session does) and their **Notes** say what the Memory did; a tie dated by a History day this session lived stays told, as lore does. Remove "carry no switch of their own and always follow a Memory" and "the relationship steps add no note". No other text.
6. **`pipelines/config/panel/ganged.int.test.ts`**: the `speakerMemory` row's `nodes` list adds `"gather.relationshipsPerspectives.read"`, `"gather.relationshipsKnown.read"` (Story's reply declares the param there now); its `home` stays `"gather.earlierScenes.read"`.

## Tests (add to `pipelines/runtime/speakerMemory.reads.int.test.ts`, reuse its helpers)

- `relationships-known@1` and `relationships-perspectives@1` through `coreBindings()` (as the `named` helper calls `entries-named`): with a *Remembers as of* Memory the log has `Read as Mira Vale remembers: …` and the ties formed later are not told; with `speakerMemory: false` the rows are the session's and no receipt; with no Memory, rows and log identical to `speakerMemory: false`.
- `relationship-search@1` logs the receipt once (with links present so its lore hop runs too).
- CM5 ties: a tie dated by a History day behind this session's scenes (`w.scene(...)` as the CM5 lore test does), later than *Remembers as of*, stays told; one dated by another later day does not.
- CM5 entries-named: a History day behind this session's scenes, later than *Remembers as of*, is named; *Nothing before* later than it still drops it.

Run (under the lock; always at least one path; never pipe vitest into `head`):

```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/pipelines/runtime/speakerMemory.reads.int.test.ts src/lib/server/pipelines/runtime/earlierScenesQuery.int.test.ts src/lib/server/pipelines/runtime/lorebookEntries.withLinks.int.test.ts src/lib/server/utils src/lib/server/pipelines/runtime/loreReading.int.test.ts src/lib/server/pipelines/runtime/promptAtReading.int.test.ts src/lib/server/pipelines/config/panel src/lib/server/sessions > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w4-<n>.log 2>&1"
```

Also run any test file matching `ls src/lib/server/pipelines/runtime | grep -i "relationship\|loreMatch\|entriesNamed\|bindings.relationships"` in the same way. Standing failing, left on purpose: `pipelines/config/panel/groups.int.test.ts`.

Then the four statement baselines, byte-identical to `plans/cm-1-shas-after.txt`:

```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "KN2_SHA_LOG=/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w4-shas-<n>.txt npx vitest run --maxWorkers=3 src/lib/server/sockets/sessions.lairUnknownEntries.int.test.ts src/lib/server/pipelines/runtime/statementFloor.chat.int.test.ts src/lib/server/pipelines/runtime/unknownEntries.reply.int.test.ts src/lib/server/pipelines/runtime/statementFloor.leanGenre.int.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w4-base-<n>.log 2>&1"; diff <(sort plans/cm-1-shas-after.txt) <(sort /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w4-shas-<n>.txt) && echo SAME
```

(new `<n>` each run). Known: the lair line's *first* world split `1320+171` has been seen once as `1491+0` (same total, same sha) under load; if only that split differs, run the lair file alone once more and report both.

Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w4-tsc.log 2>&1` (report errors in your files only). `npx prettier --check` each file you touched, and say whether each was failing before your edit (`git show :<path> | npx prettier --check --stdin-filepath <path>`).

## Files owned (edit only these)

`src/lib/server/pipelines/runtime/host.read.lorebookEntries.ts` (`CarriedSpeakerMemory`, `speakerMemoryOfRun`), `src/lib/server/pipelines/runtime/host.ts` (the three graph cases only), `src/lib/server/pipelines/runtime/bindings.ts` (`readGraph` only, one import), `src/lib/server/pipelines/runtime/bindings.relationships.ts`, `src/lib/server/pipelines/runtime/bindings.outlets.ts` (entries-named only), `src/lib/server/pipelines/runtime/loreMatch.ts` (`entriesNamedIn` only), `src/lib/server/utils/graphContextFormatter.ts`, `docs/pipelines.md` (the one paragraph), `src/lib/server/pipelines/config/panel/ganged.int.test.ts` (the one list), `src/lib/server/pipelines/runtime/speakerMemory.reads.int.test.ts`.

## Stop and report (do not decide) when

A no-Memory run would issue any new statement; a new sentence (not the existing receipt builders) seems needed; a name other than `lived` seems needed; another file must change; an existing test must be loosened; a baseline moves beyond the known lair split.

## Report (final message, under 350 words)

Changed files; what each item does in one line; tests with pass counts and log paths; baselines SAME or the diff; tsc for your files; prettier before/after; anything noticed and not done; any rule broken.
