# BRIEF nav-1g-a-w4 — test fallout of "a new fork on a dated lorebook always has a date" — 2026-11-20

Worker for lane nav-1g-a (supervisor reviews every diff). App repo `/home/jody/github/serene-pub` only. Line numbers are approximate: find symbols by name. Re-read a file right before each Edit.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane never runs `sdk:build` nor any build.)

## Context
Owner ruling (2026-11-20): "Forks on a dated lorebook should always have a start date, and enforce safety". Built (do not change): a lorebook keeps a timeline by default (`lorebooks.timeline_enabled` default true), and on such a book
- `amendments:fork` without a fork date is refused: *This lorebook keeps a timeline, so a new line needs the date it starts. Choose a date and fork again.*;
- a branch session's first write (`ensureSessionLine`, `src/lib/server/lorebooks/sessionLine.ts`) forks at `sessionForkDateFor` (`state/storyTime.ts`): the session's clock, else the line's stored clock, else the later of the line's present (its newest history day) and the latest dated row it reads; with none of these it is refused (`StateRefusal`, sentence *‹session› can't start its own line: …*) and nothing forks. Host lore writes may refuse earlier with a `HostScopeError` carrying the same sentence.
A test that forks without a date, or makes a branch session write on a timeline book where nothing is dated, now fails. That is the intended behaviour. Your job: make those tests pass again WITHOUT changing what they test.

## Files owned
Only test files (`*.test.ts`) from this list, and only where they fail because of the rule above:
- Fork socket callers: `src/lib/server/sockets/scopedReplies.lorebooks.int.test.ts` (~407), `src/lib/server/sockets/entries.redateLines.int.test.ts`, `src/lib/server/sockets/amendments.deleteBranch.int.test.ts`, `src/lib/server/sockets/amendments.castMemory.int.test.ts`, `src/lib/server/sockets/entries.historyDateBounds.int.test.ts`, `src/lib/server/plugins/primerRowReadOnly.int.test.ts`, `src/lib/server/sockets/lorebookLines.int.test.ts`, `src/lib/shared/sockets/gatedEvents.test.ts`.
- First-write callers: `src/lib/server/db/characterVersions0146.int.test.ts`, `src/lib/server/sockets/sessions.creationModes.int.test.ts`, `src/lib/server/characters/versions.write.int.test.ts`, `src/lib/server/rulesets/ties.int.test.ts`, `src/lib/server/lorebooks/autoApply.int.test.ts`, `src/lib/server/lorebooks/foldInParent.int.test.ts`, `src/lib/server/sessions/branch.ancestry.int.test.ts`, `src/lib/server/pipelines/runtime/host.ownBookFull.int.test.ts`, `host.runReads.int.test.ts`, `host.noteEntryKnowledge.int.test.ts`, `host.fullDirect.int.test.ts`, `noteEntryKnowledge.recipes.int.test.ts`, `host.heldEntryChange.int.test.ts` (all in `src/lib/server/pipelines/runtime/`).
- Branching tests: `src/lib/server/state/valueStamp.int.test.ts`, `src/lib/server/sockets/scenes.compileLine.int.test.ts`, `src/lib/server/rulesets/memberForm.int.test.ts`, `src/lib/server/lorebooks/ownBook.branchNotes.int.test.ts`, `src/lib/server/lorebooks/ownBook.int.test.ts`, `src/lib/server/lorebooks/applyTakeBack.int.test.ts`, `src/lib/server/lorebooks/keptOwnBooks.int.test.ts`, `src/lib/server/sessions/branch.seatMembers.int.test.ts`, `branch.revision.int.test.ts`, `branch.state.int.test.ts`, `branch.cardlessSeats.int.test.ts`, `seatSites.int.test.ts`, `rewind.int.test.ts`, `turnOrderOption.int.test.ts` (in `src/lib/server/sessions/`), `src/lib/server/sockets/sessions.dungeonCrawlerWalk2.int.test.ts`.
NOT yours (another worker, w2, edits them now): `host.forkTiming`, `scenes.compileForksRiding`, `entries.firstWriteFork`, `applyForksLine`, `host.historyWrites`, `host.notesMeet`, `sessionLine*`, `amendments.int`, `forkDateFor`. Never edit a non-test file. If a failure needs one, stop and report it.

## How to fix
Run the list first (in batches of ~8 files). For each failure, read the error. Only if it is the new refusal:
- A dateless socket fork in a case that is not about dates → give the fork a date (e.g. `forkYear: 3`, within any calendar the test declares). A case that is ABOUT a fork with no date (it asserts the fork follows its parent, or `forkYear` null) → make that test's book keep no timeline (`timelineEnabled: false` on the lorebook row) so the case still tests what it says, and say so.
- A branch session first write on an empty dated book → give the setup a date the test does not otherwise depend on: preferably the session's own clock (`storyClockYear` on the session row) or main's story clock on the book row. If the test asserts the fork stores no date, make its book keep no timeline instead.
Never change an assertion's expected value, never delete or skip a case, never use `-u`. A failure that is NOT the new refusal (other lanes' work, a known standing failure: `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`) → leave it and list it with its first error line. If a failure looks like a compile error in `host.ts`, `host.loreWrites.ts`, `scenes.ts`, `entries.ts` or `ownBook.ts`, w2 is mid-edit: wait a few minutes and re-run that file.
Edit tool only; no `sed -i`, scripts or `prettier --write`.

## Command (one run at a time, from the app root)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1g-a-w4-<n>.log 2>&1"`
Never pipe vitest into `head`.

## Rules
It is a session, never a chat. Comments state the rule, never history. Never `git add/commit/checkout/restore/stash`; never `kill -9`; never a build.

## Done means
Every listed file green or its remaining failure named as not caused by this rule. Report in your final message (no report file): per file — passed untouched / fixed (what, file:line, why) / still failing (first error, why not ours); commands with log paths and totals.
