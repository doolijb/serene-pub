# BRIEF cm-3-w1 — the speaker's Memory pays nothing in any read order; the memo follows the run-memo rules — 2026-11-19

**Edit tool only.** No `sed -i`, no `cat >>`, no `tee`, no python/node scripted rewrites, no `prettier --write`, no heredoc into a repo file. Every change to a repo file is an Edit (or Write for a brand-new file). The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build`.)

Repo `/home/jody/github/serene-pub`. Run no git command that changes the index or the working tree (no `git add`, `checkout`, `restore`, `stash`, `reset`). Never `kill -9`. No migration. Inside `db.transaction(async (tx) => …)` use only `tx`. Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts` forbids "no longer", "used to", "previously", "now" as history). Another lane (`tc-1c-fix`) edits `pipelines/boot/turnControlsPass*`, `registrySync.ts`, `turnControlsMapping*`; an SDK worker edits `/home/jody/github/serene-pub-sdk` and `pipelines/boot/registryHashes.test.ts`: never touch those.

## Rules your work depends on (quoted)

- Owner, standing: *"a setup with no Memory set, or the switch off, or no timeline, pays nothing — no statement, no changed prompt — **in any read order**."*
- Lane brief item 1: *"`speakerMemoryOf` (`pipelines/runtime/host.ts` ~2045) resolves the speaker's Memory by reading `session_cast` when none is memoised or a host write is in flight; so `graph_context`, `graph_relationships`, `graph_entry_links` and the `speaker_memory` read add a full cast read on runs that never read the cast, with no Memory, and even with the timeline off (`host.read.lorebookEntries.ts` ~156: `memoryCandidates(await members(), …)` runs before the `timelineOff` check ~159). Fix in this order of preference: (a) check the timeline … and the `speakerMemory` switch before anything that can issue a statement; (b) find out, at no cost beyond what such a run already pays, whether any Memory exists for this session's cast at all … If no free signal exists, the smallest acceptable cost is one indexed existence check per run memoised in the run …, and it must not be paid by Chat, the lean genre or a run with the timeline off. … The four existing baselines stay identical."*
- Lane brief item 3: *"The `speaker_memory` host read returns a `structuredClone`; the per-run Memory memo is cleared or keyed on the `castWrite` epoch exactly as `runReads.ts` does for cast reads."* `runReads.ts`'s header rule: *"Every entry is neither read nor written while a `host.call` / `host.commit` is in flight on this host or a `castWrite` is in flight: each read then goes to the database. A failed read is not remembered. A hit is a `structuredClone` … an entry stored before a `castWrite` began or ended is dropped."*
- CLAUDE.md: *"Code decides what code can"*; P2 *"A module owns its data"* — `character_versions` belongs to `characters/versions.ts`.

## What the supervisor decided (build exactly this)

The graph reads already pay the session's reading (`sessionReadingOf`, inside `graphContextFormatter.ts` `sessionLine` and `graphEntryLinks.ts` `readGraphEntryLinks`), so the timeline is known there for free once the Memory is asked **after** that reading. No free "a Memory exists" signal exists on data every run holds, so the fallback is one existence check, memoised per run, asked only when the switch is on, a speaker is named, the timeline is on and no `session_cast` read is memoised.

1. **`characters/versions.ts`** — add, near the other Memory code:
   `castMemoryHeldFor(db: Db, sessionId: number): Promise<boolean>` — one statement: whether any `character_versions` row whose `lorebook_id` is one of the books a session's cast is read from (the session's `lorebook_id`, the session's own notes book `lorebooks.session_id = sessionId`, and each ancestor's own notes book from `sessions.branch_ancestry` (`[{ sessionId, … }]` jsonb), the same chain `state/reading.ts` `readingAndChainRow` builds) has `remembers_as_of_year IS NOT NULL OR nothing_before_year IS NOT NULL`. Retired or not, any line: it answers "may exist", a superset. `select exists(…)` or `select 1 … limit 1`; it rides `character_versions_book_idx` (lorebook_id). One-line doc comment stating that rule. Read only.
2. **`pipelines/runtime/runReads.ts`** — `RunReads` gains `bypassed(): boolean` — *"Whether the run's memos are bypassed now: a host write or a `castWrite` in flight."* (returns the existing `bypassed()`). Header comment unchanged otherwise.
3. **`host.read.lorebookEntries.ts` `speakerMemoryOfRun`** — signature gains a last optional param `sessionReading?: LineReading | null` (the caller's already-read session reading; `undefined` = ask `runReads.sessionReadingAndChain`). New order inside the load:
   1. the session reading (the argument when not `undefined`, else `runReads`); none, or `timelineOff === true` → `null` — **before `members()`**;
   2. then `memoryCandidates(await members(), ref)`; none → `null`;
   3. the rest unchanged.
   The memo: key `speaker-memory:${sessionId}:${ref}:${castWriteEpoch()}` (import from `./sessionCastWrites`); when `runReads.bypassed()` the memo is neither read nor written (the load runs directly). Every return is `structuredClone(value)` (null stays null). Update the doc comment to state the order and the memo rule in two or three sentences.
   The lore read's own call (~1006) passes `readingOrNone` as `sessionReading`.
4. **`host.ts` `speakerMemoryOf(sessionId, node, q, sessionReading?)`** — passes `sessionReading` through. Its `members` callback: when the run's `session_cast` memo holds an entry for this session that would be served (`hostInFlight === 0 && castWritesInFlight() === 0 && sessionCastEpoch === castWriteEpoch() && sessionCastReads.has(sessionId)`), the members off it (`sessionCastMemoryMembersOf(await sessionCastRawOf(…))`, a memo hit, no statement). Otherwise, the existence check memoised per run (`lorebookReads` key `memory-held:${sessionId}:${castWriteEpoch()}`, not read or written while `runReads.bypassed()`): `false` → `[]`; `true` → `sessionCastMemoryMembersOf(await sessionCastRawOf(sessionId, node, { sessionId }))` as today. Update its doc comment.
5. **The graph reads ask after their own reading.**
   - `utils/graphContextFormatter.ts`: replace the `reading?: LineReading` param of `collectGraphLayers` (and `buildGraphContextData` / `buildGraphRelationshipRows` where they pass it) and `sessionLine`'s `edgeReading?` with `edgeReadingOf?: (sessionReading: LineReading | null) => Promise<LineReading | undefined>`, called once in `sessionLine` right after `found = await sessionReadingOf(…)`, with `found`; its answer is the edge reading under today's rule (used only when its `lorebookId` is the graph book). Keep the doc comments' rule; say the resolver is asked after the session's reading.
   - `utils/graphEntryLinks.ts` `readGraphEntryLinks`: `opts.reading` becomes `opts.edgeReadingOf` with the same type. The first site computes `const own = await sessionReadingOf(db, sessionId)` then `const memoryAt = await opts.edgeReadingOf?.(own)` and reads at `memoryAt ?? own ?? { lorebookId, ...MAIN_HEAD }`; the second site (~124) uses `memoryAt ?? (await sessionReadingOf(…)) ?? …` exactly as today otherwise. **A no-Memory run must issue exactly the statements it issues today** (do not merge the two `sessionReadingOf` calls; the baselines must stay identical).
   - `host.ts` `graph_context`, `graph_relationships` (speaker branch), `graph_entry_links`: pass `edgeReadingOf: async (sr) => { const m = await speakerMemoryOf(sessionId, node, q, sr); return m?.memory.remembersAsOf ? m.reading : undefined }` in place of today's pre-read `memory`.
   - `host.read.lorebookEntries.ts` ~1260 (the lore read's link hop): `{ edgeReadingOf: async () => carriedMemory.reading }` in place of `{ reading: carriedMemory.reading }`.
6. **`speaker_memory` case** (`host.ts` ~2708): unchanged call (`speakerMemoryOfRun` already clones); no `sessionReading` (it asks `runReads`).
7. Fix every other caller/test that passed `reading:` to these builders (`grep -rn "buildGraphRelationshipRows\|buildGraphContextData\|readGraphEntryLinks" src`; only `host.ts` and `host.read.lorebookEntries.ts` pass a reading today).

## Tests (add to `src/lib/server/pipelines/runtime/speakerMemory.reads.int.test.ts`, reuse its `world`, `withTies`, `setMemory`, `statementsOf` pattern)

New `describe("no Memory set: pays nothing in any read order", …)`, each on a **fresh host with no `session_cast` read first**:
1. `graph_context`, `graph_relationships`, `graph_entry_links` each read first, no Memory: statements with the switch on = statements with `speakerMemory: false` **+ 1** (the existence check); a second graph read on the same host = its param-off count (the check is memoised).
2. The same three with the lorebook's Timeline off (find how the existing "with the Timeline off" test switches it): on = param-off, exactly.
3. `entries-named` first through the binding (as the existing `named` helper does), fresh host, no Memory: statements on = statements with `speakerMemory: false`.
4. A Memory set only on another cast member (not the speaker): graph read first → rows identical to the param-off rows.
5. Memo rules: two `speaker_memory` reads on one host with a Memory return equal but not identical objects (mutating the first does not change the second); a `setMemory` wrapped in `castWrite(…)` (`pipelines/runtime/sessionCastWrites`) between two reads on one host makes the second read see the new Memory.
The existing tests in the file must stay green unchanged (the existing "speaker_memory adds none; the graph reads add none over the param off" test must still pass as is).

Run, one command each time, under the shared lock (always at least one path; never pipe vitest into `head`):

```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/pipelines/runtime/speakerMemory.reads.int.test.ts src/lib/server/pipelines/runtime/earlierScenesQuery.int.test.ts src/lib/server/pipelines/runtime/lorebookEntries.withLinks.int.test.ts src/lib/server/utils src/lib/server/pipelines/runtime/loreReading.int.test.ts src/lib/server/pipelines/runtime/promptAtReading.int.test.ts src/lib/server/characters > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w1-<n>.log 2>&1"
```

Then the **four statement baselines**, which must be byte-identical to `plans/cm-1-shas-after.txt` (shas and counts):

```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "KN2_SHA_LOG=/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w1-shas-<n>.txt npx vitest run --maxWorkers=3 src/lib/server/sockets/sessions.lairUnknownEntries.int.test.ts src/lib/server/pipelines/runtime/statementFloor.chat.int.test.ts src/lib/server/pipelines/runtime/unknownEntries.reply.int.test.ts src/lib/server/pipelines/runtime/statementFloor.leanGenre.int.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w1-base-<n>.log 2>&1"; diff <(sort plans/cm-1-shas-after.txt) <(sort /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w1-shas-<n>.txt) && echo SAME
```

(use a new `<n>` each run so the sha file starts empty). If a baseline moves (sha or count, up **or down**), find which read changed and report it with the profile line; do not loosen anything.

Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w1-tsc.log 2>&1` (report errors in your files only). `npx prettier --check` each file you touched.

## Files owned (edit only these)

`src/lib/server/characters/versions.ts` (the one new read only), `src/lib/server/pipelines/runtime/runReads.ts`, `src/lib/server/pipelines/runtime/host.read.lorebookEntries.ts`, `src/lib/server/pipelines/runtime/host.ts` (`speakerMemoryOf` and the `graph_context`, `graph_relationships`, `graph_entry_links`, `speaker_memory` cases only), `src/lib/server/utils/graphContextFormatter.ts`, `src/lib/server/utils/graphEntryLinks.ts`, `src/lib/server/pipelines/runtime/speakerMemory.reads.int.test.ts`, and any test file that must change only because a builder's `reading` param was renamed.

## Stop and report (do not decide) when

A name other than `castMemoryHeldFor`, `bypassed`, `edgeReadingOf`, `memory-held:` seems needed; another file must change; a migration or index seems needed; an existing test must be loosened; a baseline moves; the no-Memory graph-first cost cannot be held to exactly +1 (timeline on) and +0 (timeline off).

## Report (final message, under 350 words)

Changed files; signatures added or changed; the statement numbers for each new test case (on vs off); tests run with pass counts and log paths; baselines SAME or the diff; tsc result for your files; anything noticed and not done; any rule broken.
