# BRIEF core-4-w1 — Part A (X3): no cap on attended-scene summaries — 2026-11-18

Worker brief from the `core-4` supervisor. Repo: `/home/jody/github/serene-pub` (app), SDK sibling `/home/jody/github/serene-pub-sdk`.
Report path: `plans/REPORT-core-4-w1-2026-11-18.md`.

## Rules you work under (quoted; they bind you)

- *"This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."*
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`. Never `git checkout` / `restore` in either repo.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* — This part needs **no** `sdk:build`: the SDK edits are a comment and guide text only. Do not run it.
- **One heavy command at a time, across lanes.** Another lane (`sdk-5`) is building at the same time. Every vitest run goes through the shared lock, from the app root:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && ls -d /tmp/serene-pub-vitest-* 2>/dev/null | sort > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/core-4-w1-before.txt; npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/core-4-w1-<n>.log 2>&1; ls -d /tmp/serene-pub-vitest-* 2>/dev/null | sort > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/core-4-w1-after.txt"`
  Always at least one path; never pipe vitest into `head`. Afterwards `comm -13 before after` lists the dirs your run left; remove those by exact name only (`rm -rf /tmp/serene-pub-vitest-abc123`), never a glob.
- Typecheck, once at the end, under the same lock: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (output to a log in the scratchpad). Another lane is editing other files; report only errors in your files, and list others under Noticed.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name in any repo file. It is a session, never a chat.
- NOMENCLATURE (`NOMENCLATURE.md`) §1 R6: 🚧 marks provisional vocabulary. When you add, rename or **retire** a term, record it in **§25 Change ledger** (the list at the very end of the file) in the same change. §23: never reintroduce a retired word.
- CLAUDE.md §Decisions: *"Do what was asked, at the size asked. Findings along the way go under **Noticed, not done**, never fixed in passing. Nothing 'for later': no option, hook or extension point nobody asked for."*
- Match the surrounding code style; do not reformat lines you don't change.
- Never `kill -9` anything.

## Goal

Owner ruling (2026-11-18): *"No cap: every attended scene's summary, whatever the length"* · *"That measurement is arbitrary. Limits should be done by token/entry limits defined in pipelines, configurations etc."*

When a History day is replaced by the summaries of the scenes the speaker was in, the content becomes **every** kept summary, in story order, joined by a blank line (`\n\n`) — no character cap, no "cut short" counter, no receipt clause. **No new cap, budget or setting of any kind.**

## Files owned (edit only these)

1. `src/lib/server/sessions/speakerInCast.ts` — delete `REPLACED_DAY_CAP` (~178) and `fitSummaries` (~186–200); remove the `cut` parameter of `inCastHistoryReceipt` (~219–236) and the `cut` field of `InCastHistory` (~239–247). Rewrite header rule 3 (lines ~20–23) to state the rule: some scenes left out → the day's text is replaced by the summaries of the kept scenes, in story order from the start, all of them. Also fix the header line ~42 that lists `fitSummaries` among the module's contents.
2. `src/lib/server/pipelines/runtime/host.read.lorebookEntries.ts` ~1020–1050 (and the import at ~36–37): content is `day.summaries.join("\n\n")`; no `cut` counter; `inCastHistory` has no `cut`.
3. `src/lib/server/pipelines/runtime/bindings.retrieval.ts` ~528–541: drop the `cut` argument; the receipt never says "cut short".
4. `../serene-pub-sdk/contracts/src/queries.ts` ~1255: delete "at most twice the day's own text" from the comment (comment only — no build).
5. `../serene-pub-sdk/INTEGRATING.md` ~1597–1599: the cap sentence and *cut short* go; state that every attended summary is kept, and that the ranker drops a day larger than its share whole (see "Find out" below).
6. `../serene-pub-sdk/guides/genres-presets-and-routines.md` ~507: same, text only.
7. `docs/pipelines.md` ~372–377: the cap sentence goes; the Notes example *"History for Mira: 2 days shown as the scenes Mira was in, 1 cut short, 1 left out"* loses "1 cut short". Add, in plain words: a replaced day whose summaries are too long for the history part of the prompt is left out whole, never shortened, and the step's notes say why (match the ranker's real receipt wording — check it).
8. `NOMENCLATURE.md` — (a) §14 row **in the scene's cast** (~983): remove "★ at most twice the day's own text, kept from the start and dropped from the end, the first scene's summary always whole" and the receipt note's ", ‹n› cut short"; (b) a new §25 line at the end of the file, dated 2026-11-18, lane `core-4` (X3), quoting the ruling, that retires `REPLACED_DAY_CAP` and `fitSummaries`, says `inCastHistoryReceipt` loses `cut` and `InCastHistory` loses `cut`, and that the *cut short* receipt clause is gone; no migration. The 2026-11-17 ledger entries (~4389–4390) stay untouched as history. **Another worker in this lane is also appending to §25 at the same time:** Read the last ~20 lines right before your Edit and anchor on the current final line; if the Edit fails because the file changed, re-read and retry. Never rewrite another line.
9. Tests: `src/lib/server/sessions/speakerInCast.test.ts` (drop the `fitSummaries` describe; receipt cases without `cut`), `src/lib/server/pipelines/runtime/bindings.speakerInCast.int.test.ts` (rewrite the case at ~551–575 "the cut keeps the start…": now every summary is read; add a new case: a day with many long summaries — together far longer than the day's own text — reads all of them, in story order, and the receipt has no "cut short"), and `src/lib/server/pipelines/ranking/select.test.ts` (one new case only, see below).

## Find out and report (do not change)

The ranker drops a candidate larger than its budget whole and never trims it: `src/lib/server/pipelines/ranking/select.ts` ~679–689 and ~830–840 (`excluded_token_limit`, why "needs N tokens …"). Confirm this with **one** test in `select.test.ts`: a history candidate whose tokens exceed the history share is excluded with `excluded_token_limit`, and its content is not shortened (an existing case at ~182 may already pin most of this — if so, add one case that is specifically a large history row and say so). Report the exact receipt wording. Change nothing in `select.ts`.

## Files readable

Anything. `src/lib/server/pipelines/runtime/builtins.int.test.ts:943` mentions "cut short" for an unrelated stopped reply — leave it.

## Out of scope

Any new cap, budget or setting; anything in the ranker; any other doc than those listed (grep the repo and the SDK for "twice the day", "cut short", `fitSummaries`, `REPLACED_DAY_CAP` and report any other hit under Noticed rather than editing it, except the files above).

## Stop and ask when

A name not given here is needed, a file outside Files owned must change, or a migration is needed. Stop that part and say so in your report.

## Done means

Green under the shared lock: `src/lib/server/sessions/speakerInCast.test.ts`, `src/lib/server/pipelines/runtime/bindings.speakerInCast.int.test.ts`, `src/lib/server/pipelines/ranking/select.test.ts`, plus `src/lib/shared/conformance/commentHistory.test.ts`. `tsc` shows no error in your files.

## Report

`plans/REPORT-core-4-w1-2026-11-18.md`: changed files, tests run with pass/fail counts, the ranker finding (with file:line and receipt words), assumptions made, Noticed not done.
