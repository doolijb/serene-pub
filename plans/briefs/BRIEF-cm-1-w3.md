# BRIEF cm-1-w3 — cast Memory: the speaker's read (part cm-C)

**Edits: exact-string edits with the Edit tool only. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`.** The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` in this brief.)

Both repos are staged: run no git command that changes the index or working tree. Never `git checkout` / `restore`. Another worker (w2) edits `sockets/amendments.ts`, `sockets/lorebookStoryTime.ts`, `shared/sockets/types.ts`, `shared/lorebooks/castMemory.ts` and client files at the same time: never touch those (import from `castMemory.ts` freely; it only grows).

App root `/home/jody/github/serene-pub`; paths are under `src/lib/server/` unless they start with `src/`.

## Background (already built)

The owner ruled a cast version's **Memory**: *Remembers as of* (a line of the lorebook + a story date) and *Nothing before* (a story date), both optional, empty by default. Stored on `character_versions` (migration 0174): `remembersAsOfBranchId` (null = main), `remembersAsOfYear/Month/Day` (null year = no Memory), `nothingBeforeYear/Month/Day` (null year = no bar). `src/lib/shared/lorebooks/castMemory.ts`: `CastMemory`, `castMemoryOf(row)`. Memory changes **only what that character reads when it is the speaker of a turn**.

Read first: `pipelines/runtime/host.read.lorebookEntries.ts` whole (the lore read: `readBook` and its per-run memo ~233–870, the union ~872–905, timeline off ~906–936, `knownToSpeaker` ~938–983, `speakerInCast` ~985–1044), `sessions/speakerInCast.ts` (the model for a per-speaker filter: pure core + a loader), `state/reading.ts` `readingOf` (~217) and `sessionReadingOf` / `readingOfSessionRow` (~331–420), `cast/memberAsRead.ts` (`membersAsRead`, `MemberAsRead`), `pipelines/runtime/runReads.ts`.

## The rules (ruled; quoted from the lane brief and its cold-review corrections)

1. *"The version in force is picked at the session's reading (the body). Its Memory swaps only line and moment on the session's reading, for the speaker's lore reads."* Build the speaker's reading as **the session's reading with only the line and moment swapped** (keep `holderBookId`, `sessionCuts`, `timelineOff`, every other field of the session's reading): a new exported helper in `state/reading.ts` (it may cost the line's statement(s), only when a Memory is set). Never re-resolve the cast at the Memory's reading.
2. *"Lore entries, versions, links, history days: … pass the speaker's swapped reading to `readBook`."* *"Inside `readBook` the cast is still resolved at the SESSION's reading (`membersAsRead(db, ids, { reading })`, ~355–358): only entries and overlays swap; names and tags never read as of the Memory moment."* So `readBook` takes the entries' reading and, separately, the cast's reading (default: the same). Its memo key must stay **byte-identical** to today's when the two are the same (the run memo and the prompt baselines depend on it).
3. *"The speaker's own profile and cast (`host.read.sessionCast.ts` 264, 399, `membersAsRead`) stay at the session's reading; `cast/memberAsRead` surfaces the Memory columns so no statement is added."* Add `memory: CastMemory | null` (null when neither value is set) to `MemberAsRead`, taken from the in-force version row that is already selected (add the seven columns to that select if it lists columns; no new statement, no new join).
4. **Where the speaker's Memory comes from, at zero statements when none is set.** The session-reading `readBook` of the attached book already has `memberReads` for the book's members. The speaker is `speaker.member` (a card-less seat) or a card (`speaker.card`): candidates are the members whose `activeCardId` is that card. If no candidate has a Memory, there is no Memory — no statement. Only when a candidate has a Memory, resolve the speaker's member exactly as the speaker-in-cast read does (`loadSpeakerOfRef` through the existing per-run memo key `speaker-in-cast:${sessionId}:${ref}`, so it is shared, not repeated). No speaker ref (a narrator turn, a turn with no single speaker) reads exactly as today.
5. **Nothing before** — ruled CM2: *"Events only: history days, scene summaries and earlier scenes."* *"drops dated events earlier than the bar by `compareDates`: history days, attended-day summaries (same file ~999–1041: filter the `out` rows by date), earlier scenes (`scenes/earlierScenes.ts` ~46, filtered in the binding `pipelines/runtime/bindings.outlets.ts` ~249 by `openedStoryClock`). It never drops undated lore, Perpetual entries, knowledge ties (`lorebooks/entryKnowledge.ts` ~319), presences (`sessions/firsthandFilter.ts` ~359) or the transcript window."* Use `compareDates` (`src/lib/shared/lorebooks/storyDate.ts`), the one ordering key — never a hand-rolled comparison. A stored pair where Nothing before is later than Remembers as of is tolerated: it reads no events (it does not throw).
6. **CM5 (owner 2026-11-18, ruled: "Yes: what the character lived through in this session is theirs").** Verbatim: *"the history entries behind THIS session's scenes (`scenes.history_entry_id`, read at `host.read.lorebookEntries.ts` 1002–1007 through `sessionSceneCastsOf`), taken from the session-reading book read (already memoised) and unioned into the speaker's rows behind one named flag in one place. Other lore this session filed (a room, an item) follows the Memory like any lore."* Remembers as of does not cut them; Nothing before still applies to them. The flag is one named `const` in `sessions/speakerMemory.ts` (so the other answer is a one-line change).
7. **CM3 (ruled): "The session's date: the body is in the present".** *"`currentDate` (`core:var/current-date@1`; `pipelines/prompt/assemble.ts` `currentDateOf` ~344, from `storyTime.now`) stays the session's. Close the hole at `assemble.ts` 373–378: when `now` is null it falls back to the newest allocated history entry, which with a Memory on another line would print the Memory's date — the fallback must use the session's reading, never the speaker's Memory. Test it."* Find the smallest correct closure (e.g. the fallback ignores rows the Memory's read supplied); it must not change any prompt byte when no Memory is set. Also, invariant with a test: *"a Memory never moves write dating (`host.loreWrites.ts` 263–266, 407–410), the clock, or `current-date`."*
8. **Links and relationships** — verbatim: *"Links come from `readGraphEntryLinks(db, sessionId)` (`utils/graphEntryLinks.ts` 85–109) and the relationship reads (`pipelines/runtime/bindings.relationships.ts`: `relationships-known`, `relationship-search`, perspectives), which always take `sessionReadingOf`: thread an optional reading into both and pass the speaker's swapped reading, so a character is never told of a relationship formed after their Memory."* Where they get the speaker's swapped reading: the lore read keeps it on the run (the host's per-run `lorebookReads` map, or `RunReads`) under one key; these reads take it from there (no statement when no Memory). If a relationship read can run before any lore read in a run, say so in your report with the pipeline(s) — do not add a statement to cover it.
9. **Earlier scenes** — verbatim: *"The earlier-scenes binding knows the speaker only where the `firsthandFor` port is wired (`bindings.outlets.ts` 250–262), and no shipped pipeline wires it. Do not wire it. Carry the speaker's Memory on the run scope from the lore read that already holds it (no extra statement when no Memory is set), apply **Nothing before** to earlier scenes where the speaker is known, and report plainly that in the shipped genres that part of CM2 does not take effect until the port is wired."*
10. **The switch.** The host reads it from the query that asked: `q.speakerMemory !== false` (on by default, in the manner of `speakerInCast`, ~998). Off → the speaker reads as the session does. (Carrying the param from a query's params to the lore read, the SDK declaration and the panel are a later brief: your tests call the host read with `speakerMemory: false` directly.)
11. **Timeline off** (`reading.timelineOff`, `timelessNull`): the read ignores the Memory entirely (stored values kept). **No text in any prompt**: Memory adds nothing to a prompt. The session's transcript window is never filtered.
12. **Receipts** go to the run log, one line per read, in the manner of `historyLeftOutReceipt` / the speaker-in-cast receipt (find how those reach `ctx.log`). Provisional copy, marked `🚧 ★` in a comment exactly like `historyLeftOutReceipt`: `Read as ‹name› remembers: ‹line›, ‹date›` and, when events were dropped, `‹n› events before ‹date› left out: ‹name› remembers nothing before it`. Report each sentence you used.
13. **Cost** — the owner's standing instruction: optimize as you go and add no reads to a setup that has not enabled the feature. *"A narrator turn, the param off, and no Memory set are byte-identical to today (both prompt baselines, unchanged statement counts)."* With a Memory set, the honest cost is one extra book read (and the line's statement); say it in the report.

## Build

- New `sessions/speakerMemory.ts`: the pure core (in the manner of `sessions/speakerInCast.ts`): which member is the speaker given candidates; whether a Memory applies (param, timeline, speaker); the bar filter over rows/scenes/summaries by `compareDates`; the CM5 flag and union; the receipt sentences. Plus `sessions/speakerMemory.test.ts` (unit).
- `state/reading.ts`: the swap helper (rule 1).
- `cast/memberAsRead.ts`: `memory` on `MemberAsRead` (rule 3).
- `host.read.lorebookEntries.ts`: rules 2, 4, 5 (history days + attended-day summaries), 6, 8 (keep the swapped reading on the run), 10, 11, 12.
- `bindings.outlets.ts`: rule 9. `utils/graphEntryLinks.ts`, `bindings.relationships.ts`: rule 8. `prompt/assemble.ts`: rule 7.

## Files owned

`state/reading.ts`, `cast/memberAsRead.ts`, `pipelines/runtime/host.read.lorebookEntries.ts`, `pipelines/runtime/bindings.outlets.ts`, `pipelines/prompt/assemble.ts`, `utils/graphEntryLinks.ts`, `pipelines/runtime/bindings.relationships.ts`, new `sessions/speakerMemory.ts` + `speakerMemory.test.ts`, new `pipelines/runtime/speakerMemory.reads.int.test.ts`, `pipelines/runtime/earlierScenesQuery.int.test.ts`. `pipelines/runtime/runReads.ts` only if the run carry needs it (say why).

Out of scope: `bindings.shared.ts`, `bindings.retrieval.ts`, `pipelines/config/panel/*`, the SDK, sockets, client, docs, NOMENCLATURE. If one of them must change, stop and ask.

## Tests (Done means)

- New `pipelines/runtime/speakerMemory.reads.int.test.ts` — a fixture world with two lines and dated entries (find the fixture helpers the existing lore-read int tests use, e.g. those of `speakerInCast` / `knownToSpeaker` / `earlierScenesQuery`, and reuse them): a speaker with a Memory on the other line at an earlier date reads that line's entries as of that date; their name/tags stay at the session's reading; Nothing before drops earlier history days and scene summaries and keeps undated lore and Perpetual entries; ties and presences byte-identical with and without a Memory; CM5: a history day behind this session's scenes is kept though Remembers as of would cut it, and Nothing before still drops it when earlier; links/relationships formed after the Memory are not told; narrator turn, `speakerMemory: false`, and no Memory → output identical to a run with no Memory columns set; timeline off ignores the Memory; `currentDate` and write dating unchanged by a Memory (CM3 + the invariant); the stored inverted pair reads no events.
- `pipelines/runtime/earlierScenesQuery.int.test.ts`: Nothing before applies where `firsthandFor` is wired; unwired unchanged.
- The four statement baselines must keep their shas and counts (no rise): `pipelines/runtime/unknownEntries.reply.int.test.ts`, `sockets/sessions.lairUnknownEntries.int.test.ts`, `pipelines/runtime/statementFloor.chat.int.test.ts`, `pipelines/runtime/statementFloor.leanGenre.int.test.ts`. Run them with `KN2_SHA_LOG=/home/jody/github/serene-pub/plans/cm-1-w3-shas.txt` set inside the `bash -c` and compare line by line with `plans/cm-1-shas-before.txt` (the supervisor's before-run): every sha and every count must be equal. Any difference: stop and report it, with the profile line.
- Existing lore-read tests stay green: grep for int tests of `speakerInCast`, `knownToSpeaker`/`entryKnowledge`, `host.read.lorebookEntries`, `graphEntryLinks`, `bindings.relationships`, `assemble` and run them.

Run tests only like this, one run at a time, always naming paths (never pipe vitest into `head`):
```
until ! pgrep -f "^node .*vitest" >/dev/null; do sleep 5; done
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > plans/cm-1-w3-<n>.log 2>&1"
```
Int tests that open a DB inside an `it` need a 60 s timeout. Typecheck at the end: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report errors in your files only). `npx prettier --check` each changed file (compare with `git show :<file> | npx prettier --stdin-filepath <file>` to tell your drift from drift already there).

## Rules (quoted)

- CLAUDE.md: "Inside `db.transaction(async (tx) => …)` use only `tx`." A transaction abort detector is live in tests.
- "Members never see or touch model plumbing." Comments state the rule, never history (no "no longer", "used to", "previously", "now"). No other product's name. It is a **session**, never a *chat*.
- Owner standing: "comprehension and fidelity first; the model is never told what a character does not know." "With the Timeline off, dates play no part."
- Any new exported name beyond `speakerMemory.ts`'s contents, the swap helper and `MemberAsRead.memory`: name it in your report as decided; a user-visible sentence beyond rule 12's: stop and ask.

## Stop and ask when

CLAUDE.md §Decisions applies; a no-Memory run would cost a statement or move a prompt byte; a file outside Files owned must change; "the version in force for the speaker" is ambiguous on a branch (state the rule the cast read uses and follow it).

## Report

Return in your final message (no report file): changed files; what each value changes and where (file:line); how the speaker's Memory is found and what it costs; CM3 closure; CM5 flag; the run carry for links/relationships/earlier scenes and any gap; receipt sentences; the baselines before/after (paste both files' lines); tests with counts and log paths; **Noticed, not done**.
