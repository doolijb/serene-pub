# BRIEF cm-2-w2 — the speaker's Memory, resolved once per run, for every read that needs it — 2026-11-19

**Edit tool only.** No `sed -i`, no `cat >>`, no `tee`, no python/node scripted rewrites, no `prettier --write`, no heredoc into a repo file. Every change to a repo file is an Edit (or Write for a brand-new file). The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`: this brief touches no SDK file.)

Repo `/home/jody/github/serene-pub`. Run no git command that changes the index or the working tree. Never `kill -9`. No migration. Inside `db.transaction` only `tx`. Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" as history). Another worker (w1) edits `characters/*`, `sockets/amendments.ts`, `sockets/narrativeGraph.merge.ts`, `sockets/lorebookStoryTime.ts` at the same time; lane `tc-1c` edits `pipelines/boot/`, `pipelines/registrations/`, `sessions/turnControlsMapping.ts`, `sessions/presetEditor*`, `seed.ts`, `registrySync.ts`: never touch any of those.

## Background (read these first, by range)

A cast version's **Memory** (lane cm-1, built): *Remembers as of* (a line + a story date) and *Nothing before* (a story date). It changes only what that character reads when it is the **speaker** of a turn. Read `src/lib/server/sessions/speakerMemory.ts` (whole, 226 lines), `src/lib/server/pipelines/runtime/host.read.lorebookEntries.ts` 60–260 and 990–1090 and 1180–1300, `pipelines/runtime/runReads.ts`, `pipelines/runtime/bindings.outlets.ts` 230–470, `pipelines/runtime/bindings.relationships.ts` 100–420, `pipelines/runtime/host.ts` 2600–2660 and 2795–3015, `utils/graphContextFormatter.ts` 295–420 and 700–720, 850–870, 995–1015, `utils/graphEntryLinks.ts` 70–115, `pipelines/runtime/loreMatch.ts` 295–360, `pipelines/prompt/assemble.ts` 336–425, `pipelines/runtime/speakerMemory.reads.int.test.ts` (fixture + 377–560), `pipelines/runtime/earlierScenesQuery.int.test.ts` 255–end.

## Rules your work depends on (quoted)

- **Standing owner instruction:** *"a setup that has not set a Memory, or has the switch off, or has no timeline, pays nothing — no extra statement, no changed prompt. The four statement baselines … must be identical after this lane."*
- **Owner CM3 (2026-11-18):** *"The session's date: the body is in the present."*
- **Owner CM2:** Nothing before drops *"Events only: history days, scene summaries and earlier scenes."* Never undated lore, Perpetual entries, knowledge ties, presences or the transcript window. Relationships and links are not events: only *Remembers as of* (the reading) applies to them.
- **Cold review correction 2 (ruled into cm-1):** *"a character is never told of a relationship formed after their Memory."* *"Inside `readBook` the cast is still resolved at the SESSION's reading … only entries and overlays swap; names and tags never read as of the Memory moment."* The same for the graph: edges swap to the speaker's reading; members (`membersAt`) stay at the session's reading.
- **CM5 (ruled):** the History days behind this session's scenes stay the speaker's (`SPEAKER_KEEPS_WHAT_THIS_SESSION_LIVED`) — already built in the lore read; do not change it.
- **Lane brief item 2:** *"`pipelines/prompt/assemble.ts` ~375–378 now drops the allocated-history date fallback for every timeline book with no present. Narrow it: the fallback is skipped … only when the lore read swapped in a speaker's Memory for this run; a run with no Memory in play prints exactly what it printed before cm-1."*
- **Lane brief item 3:** *"`graph_relationships` and `graph_entry_links` (through `pipelines/runtime/host.ts` and `graphContextFormatter.ts`) read at the speaker's Memory when one is in play, independent of read order: resolve the speaker's Memory once per run … from the member row the run already loads, so `relationships-known` running before any lore read gets it too and no read is added when no Memory is set. `entries-named` applies it the same way."*
- **Lane brief item 4:** *"Make it not depend on read order (same per-run resolution as item 3) and check the no-Memory cost first (… consult the carried Memory, which costs nothing, before asking `speaker_in_cast`). Then find out whether the shipped genres can apply Nothing before to earlier scenes **without** turning on the 'Only scenes the speaker was in' behaviour for sessions that have it off, and without changing any prompt or statement count when no Memory is set."*

## The design (the supervisor's; build exactly this)

**A. One resolution per run** — in `host.read.lorebookEntries.ts`, replacing `carriedSpeakerMemoryOf` / `carriedSpeakerMemory`:

```ts
export function speakerMemoryOfRun(
	db, sessionId: number, ref: string,
	reads: Map<string, Promise<any>>,          // the host's lorebookReads (the run's memo; never bypassed)
	runReads: RunReads,
	members: () => Promise<Iterable<MemoryMember>>  // members already read at the session's reading
): Promise<CarriedSpeakerMemory | null>
```

memoised under the existing `speakerMemoryKey(sessionId, ref)` on `reads` (keep `memoPerRun`). Inside, in this order: (1) `memoryCandidates(await members(), ref)`; none → `null` (no statement); (2) the session's reading from `runReads.sessionReadingAndChain(sessionId)`; none, or `timelineOff` → `null`; (3) the speaker's member through the existing `speaker-in-cast:${sessionId}:${ref}` memo of `loadSpeakerOfRef`, then `memoryOfSpeaker`; none → `null`; (4) `speakerMemoryReadingOf` and the line's name as today. The result does not depend on any read's `speakerMemory` param: each caller decides with its own param whether to use it. Doc comment: resolved once per run, whichever read asks first; no statement when no member at the session's reading carries a Memory.

- **The lore read** calls it (when `speakerMemoryApplies` as today) with `members = async () => sessionRead.memberReads.values()` (zero cost) — so the memo also holds a `null` for later readers. `withLinks` uses that result instead of `carriedSpeakerMemory`.
- **`speakerInCastOf`** returns the in-cast judgement only: remove `SpeakerNothingBefore` and the carried lookup from it.
- **The host** (`host.ts`) gets one local helper used by every other caller: the speaker ref is `lorebookSpeakerRef(loreVisibilitySubject(q))`; `q.speakerMemory === false` or no ref → `null`; else `speakerMemoryOfRun(db, sessionId, ref, lorebookReads, runReads, () => sessionCastMembers(sessionId))`. `sessionCastMembers` reads the members off the **`session_cast` memo the host already keeps** (`sessionCastReads`): refactor the `session_cast` case so the memoised raw (pre-`structuredClone`) result can be awaited by the helper (same memo rules: epoch, in-flight bypass), and have `readSessionCast` (`host.read.sessionCast.ts`) record, on the object it returns, the members it read (`memberReads`: `castMemberId`, `activeCardId`, `memory` of each) in a module-level `WeakMap`, exposed by one exported function. **The `session_cast` output itself does not change** (no new key: it reaches templates and is hashed into prompts). A respond run reads `session_cast` anyway, so the helper costs no statement there.

**B. The graph reads (item 3).** `utils/graphContextFormatter.ts`: `collectGraphLayers` params gain `reading?: LineReading` (type from `state/reading`) — the reading the EDGES are read at in place of the session's; `sessionLine(db, sessionId, lorebookId, reading?)` uses it for `onLine` only (when its `lorebookId` matches), while `membersAt` keeps the session's reading. `buildGraphContextData` / `buildGraphRelationshipRows` pass it through (`buildCastRelationshipRows` — nobody speaking — unchanged). In `host.ts`: `graph_context` and `graph_relationships` (speaker branch) pass `reading: carried.reading` when the helper returns a Memory **with** *Remembers as of*; `graph_entry_links` passes `{ reading }` to `readGraphEntryLinks` the same way (it already takes `opts.reading`). `bindings.relationships.ts`: the `graph_relationships` and `graph_entry_links` reads in `relationship-search` add `...speakerMemoryQuery(input?.params)` and the speaker (`currentCharacterId`, and `currentCastMemberId` when present, as `chosenEntryIds` sends them). `relationships-known` / `relationships-perspectives` (`graph_context`) declare no `speakerMemory` param: absent means on, so they follow a Memory whenever one is in play. No receipt is added for the graph reads.

**C. `entries-named` (item 3).** `loreMatch.ts` `entriesNamedIn` opts gain `speakerMemory?: { reading: LineReading | null; nothingBefore: StoryDate | null }`: the book the session's reading is of is read at `reading` when given (else as today), and History rows before `nothingBefore` are left out with `beforeBar` (from `sessions/speakerMemory.ts`). The binding (`bindings.outlets.ts`), after its judgement read, when the scope speaks and `params.speakerMemory !== false`, asks `ctx.read("speaker_memory", { sessionId, currentCharacterId, currentCastMemberId? })` and passes it through; it logs `rememberedAsReceipt` when the reading swapped and `barReceipt` when the bar left any out (reuse cm-1's sentences; no new sentence).

**D. `speaker_memory` host read (items 3, 4).** A new `HostTable` member `"speaker_memory"` (`bindingTypes.ts`, with a 🚧 doc line in the style of `speaker_in_cast`), answered in `host.ts` by the helper: the `CarriedSpeakerMemory` (structuredClone-able) or `null`.

**E. Earlier scenes (item 4).** In `core:query/earlier-scenes@1`: replace the Memory block (the one gated on `"firsthandFor" in input`) with: when `scenes.length`, `input.params?.speakerMemory !== false`, and the scope speaks (`currentCharacterId != null || currentCastMemberId != null`), `ctx.read("speaker_memory", …)`; with a *Nothing before*, `scenesFromBar` + `scenesBarReceipt` as today. It no longer needs `firsthandFor`, a prior lore read, or `speakerInCast`; `speaker_in_cast` is asked only by the *Only scenes the speaker was in* block, as before. Update the comments that say "only where the speaker is known (the `firsthandFor` port wired)".

**F. CM3 narrowed (item 2).** In the lore read's Memory branch, when the Memory has *Remembers as of*, every History row in the speaker's result that came from the speaker's own read (not one of the session-reading rows CM5 adds back) is a new object with `asRemembered: true` (the read caches shared rows: never mutate). `assemble.ts`: `orderMeta` carries `asRemembered: true` into a history allocation's `meta` only when the payload has it (absent otherwise: no byte changes); `currentDateOf` drops the `story?.timeline === true` early return and instead skips the allocated-history fallback when any of the history allocations it was given has `meta.asRemembered === true`. Update its doc comment. A run with no Memory prints exactly what it printed before cm-1.

## Tests

In `pipelines/runtime/speakerMemory.reads.int.test.ts` (extend its fixture world; find a relationship / link fixture in existing graph tests, e.g. `grep -rln "narrativeRelationships" src/lib/server --include=*.test.ts`):
- `graph_relationships`, `graph_context` (`relationships-known`) and `graph_entry_links`: the speaker with *Remembers as of* an earlier date is not told of a relationship / link dated after it, and is told of one before it; members' names stay the session's; with no Memory and with `speakerMemory: false` (relationship-search) the rows are identical to a run with no Memory columns.
- **`relationships-known` first**: a fresh host, the graph read before any lore read, gets the Memory.
- `entries-named`: an entry the Memory's line/date does not have is not named; *Nothing before* leaves out an earlier History row; no Memory: identical rows.
- CM3: re-pin the test at ~535 (a history allocation carrying `asRemembered` → no date) and add *no Memory, timeline on, no present → the newest allocated day prints, as before cm-1*.
- A statement-count test (reuse the existing "no Memory set: no further read" pattern, ~439): with no Memory, the graph reads, `speaker_memory` and earlier scenes add no statement once `session_cast` has been read.

In `pipelines/runtime/earlierScenesQuery.int.test.ts`: the Nothing-before test passes **without** `firsthandFor` and **without** a prior lore read; with `speakerInCast: false` the bar still applies and `speaker_in_cast` is not asked; with no Memory and `speakerInCast: false`, no `speaker_in_cast` and no statement beyond `session_cast`'s.

Run under the shared lock (always at least one path; never pipe vitest into `head`):

```
S=/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad
cd /home/jody/github/serene-pub && flock $S/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/pipelines/runtime/speakerMemory.reads.int.test.ts src/lib/server/pipelines/runtime/earlierScenesQuery.int.test.ts src/lib/server/sessions/speakerMemory.test.ts src/lib/server/sessions/speakerInCast.test.ts > $S/cm-2-w2-<n>.log 2>&1"
```

Then the **four statement baselines**, which must be byte-identical to `plans/cm-1-shas-after.txt`:

```
cd /home/jody/github/serene-pub && rm -f $S/cm-2-w2-shas.txt && flock $S/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "KN2_SHA_LOG=$S/cm-2-w2-shas.txt npx vitest run --maxWorkers=3 src/lib/server/sockets/sessions.lairUnknownEntries.int.test.ts src/lib/server/pipelines/runtime/statementFloor.chat.int.test.ts src/lib/server/pipelines/runtime/unknownEntries.reply.int.test.ts src/lib/server/pipelines/runtime/statementFloor.leanGenre.int.test.ts > $S/cm-2-w2-base.log 2>&1"; diff <(sort plans/cm-1-shas-after.txt) <(sort $S/cm-2-w2-shas.txt) && echo SAME
```

If a baseline moves (sha or count), find which read added the statement and fix it so none is added; if it cannot be done without an extra statement when no Memory is set, **stop and report** which read and why (do not loosen anything). Also run `src/lib/server/pipelines/runtime/relationshipSearch*`, `graphContext*` / `graphEntryLinks*` tests if they exist (`ls`), and any test that imports a symbol you removed (`grep -rln "carriedSpeakerMemory\|SpeakerNothingBefore" src`).

Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > $S/cm-2-w2-tsc.log 2>&1` (report errors in your files). `npx prettier --check` each file you touched.

## Files owned (edit only these)

`src/lib/server/pipelines/runtime/host.read.lorebookEntries.ts`, `host.ts` (the `session_cast`, `speaker_in_cast`, `graph_context`, `graph_relationships`, `graph_entry_links` cases, one helper, the new `speaker_memory` case, imports), `host.read.sessionCast.ts` (the WeakMap note only), `bindingTypes.ts` (`HostTable`), `bindings.relationships.ts`, `bindings.outlets.ts` (earlier-scenes and entries-named only), `loreMatch.ts` (`entriesNamedIn`), `src/lib/server/utils/graphContextFormatter.ts`, `src/lib/server/utils/graphEntryLinks.ts` (only if needed), `src/lib/server/sessions/speakerMemory.ts` (only if needed), `src/lib/server/pipelines/prompt/assemble.ts` (`orderMeta`, `currentDateOf`), and the test files `pipelines/runtime/speakerMemory.reads.int.test.ts`, `pipelines/runtime/earlierScenesQuery.int.test.ts` (+ any test that used a removed symbol).

## Stop and report (do not decide) when

A baseline moves and cannot be held; a name other than `speakerMemoryOfRun`, `speaker_memory`, `asRemembered` and the WeakMap reader seems needed (name the WeakMap reader `sessionCastMemoryMembersOf`); `session_cast`'s output would have to change; an SDK declaration would have to change; another file must change; an existing assertion must be loosened (re-pinning the CM3 test and the firsthandFor-gated earlier-scenes test as described is expected, not loosening).

## Report (final message, under 400 words)

Changed files; what each read does now; baselines (paste the diff result); tests run with pass counts and log paths; tsc for your files; noticed-not-done; rules broken.
