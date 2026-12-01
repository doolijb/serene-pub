# BRIEF cpl-H2-w1 — the fixed reference: prompt bytes, written lines and statements per reply for the four shaping fields (test only) — 2026-11-21

Supervisor: cpl-H2. Report: your final message (the supervisor reads it).

## Goal
Before anyone changes how core reads a genre's prompt-shaping fields, pin TODAY's behaviour in ONE new integration test plus its fixture. It records only with `CPL_H2_RECORD=1` and is never re-recorded: every later run compares against the recorded fixture and must stay green unchanged after the lane. A missing fixture without `CPL_H2_RECORD=1` FAILS (never auto-records).

What it records, per scenario, with a fake model adapter:
- the **exact compiled prompt** every model call of the run received (`withCompiledPrompt`'s argument, serialised), in call order, each labelled with a deterministic kind (classify by stable text in the prompt, as `scenes/sceneSummaryReference.int.test.ts` does);
- the **written line text** of every row the run created or finished (`session_messages.content`), plus `metadata.turnCause` and `metadata.diceWords` when present;
- the **statement count per reply** (the SQL statements `db` sends while one send/press runs to quiescence — copy `statementsOf` / `counts` and the quiescence wait from `scenes/sceneSummaryReference.int.test.ts`; poll with the raw client so polls are never counted).

Scenarios (each value its own fresh session, or reset between, so one value never leaks into another's history):
1. **The Lair (`core:genre/lair`), Show outcomes** — the genre field `showDice` (stored in `sessions.genre_fields`), at `true` and at `false`. Before the measured sends, seed ONE outcome row on `main` exactly as the create-message outlet writes it for a check: `content` with numbers (e.g. "Bram — Stealth: 7 against 12. Failure."), `metadata.diceWords` the numberless reading ("Bram — Stealth: Failure."), and its `blocks` if a direct insert needs them (read `src/lib/server/messages/diceWords.ts` and `host.ts` ~3585–3590 for the stamp; `host.helpers.ts` `withoutDiceNumbers` for the read). Then measure, at each value: (a) a person's send on `main` (the Lair's reply — every model call of it); (b) a send in the Sanctum (the Castellan's reply, which reads the story); (c) one GM action that reads the history (Nudge or Whisper — `castellanAction`) if reachable in reasonable time. The point: with `showDice: false` every prompt holding the outcome row reads the words; with `true` the numbers.
2. **Story (`core:genre/story`), character detail** — the field `characterDetail` at `full`, `brief`, `speaker-only`, with at least two characters seated so a non-speaker's card differs between levels. One send each.
3. **Story, author's note** — the field `authorsNote` set (`{ text: "The storm is close.", depth: 0, interval: 1, role: "system" }`) and empty (`text: ""`). One send each.
4. **Story, narrator's turn** — the field `narratorInterjections` at `off` and `every-round`, over enough sends (or Continues) that `every-round` shows one narrator turn written with its `metadata.turnCause`. Record the written rows' text and `turnCause` and the narrator's prompt.

Write stored genre fields by their keys directly (`sessions.genre_fields` — stored data, unchanged by this lane). Drive sends through the REAL roads the existing int tests use, against the SHIPPED documents the bootstrap publishes. Borrow the harness from: `src/lib/server/scenes/sceneSummaryReference.int.test.ts` (fake adapter, statement counting, quiescence, recording socket server, `vi.mock` of `$lib/server/db`, embeddings and the connection adapter), `src/lib/server/sessions/provisoReference.int.test.ts`, `src/lib/server/sockets/sessions.sanctumSteers.int.test.ts` and `sockets/sessions.lairWalk.int.test.ts` (Lair sends, Sanctum, GM actions), `sockets/sessions.narratorCarryOn.int.test.ts` (narrator turns), `pipelines/prompt/authorsNoteBlock.int.test.ts`. Keep the model's answers fixed per kind so the written lines are deterministic. If a value of a scenario cannot be reached in reasonable time, pin what you can and say exactly what you left out and why.

Determinism: anything that varies run to run (ids, timestamps, run ids, random seeds) is normalised or left out of what is recorded; record and compare a scenario's prompts as strings so a later diff points at the byte that moved.

## Files owned
- NEW `src/lib/server/pipelines/prompt/fieldShapingReference.int.test.ts`
- NEW `src/lib/server/pipelines/prompt/fixtures/fieldShapingReference.json` (written only by the test, with `CPL_H2_RECORD=1`)

## Files readable
Anything under `src/` and `/home/jody/github/serene-pub-sdk/` (read only).

## Out of scope
Any change to non-test code, to other tests, or to the SDK. Fixing a failure you find in today's code: report it instead.

## Rules (quoted from the lane's rules; obey every one)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not run `sdk:build` at all in this task. The SDK source is being edited by another worker right now: its `dist` is untouched until the supervisor builds, so you record against today's code — record as soon as your test is right.)
- Never `prettier --write`, never `git checkout` / `restore`. Never `kill -9`. Edit files with the Edit/Write tools only — never `cat >>`, `sed -i`, heredoc redirects or scripts that write source files.
- Inside `db.transaction(async (tx) => …)` use only `tx`. An int test that opens a DB inside an `it` needs a 60 s timeout (this file: `vi.setConfig({ testTimeout: 300_000, hookTimeout: 180_000 })` as the scene reference does).
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). It is a session, never a chat. No other product's name in any file.
- Run tests ONLY under the shared lock, from `/home/jody/github/serene-pub`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/pipelines/prompt/fieldShapingReference.int.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-H2-w1-<n>.log 2>&1"`
  (recording: prefix the inner command with `CPL_H2_RECORD=1 `), then read the log with the Read tool.
- Never add `-u` to vitest.

## Stop and ask when
A scenario needs a change outside the owned files, a name not given here, or today's behaviour differs from what this brief states (record what IS true and say so — the reference pins reality, not this brief).

## Done means
Recorded once with `CPL_H2_RECORD=1`, then run again WITHOUT it and green (the second run proves it is deterministic — run it twice without the flag if the first comparison is close to timing-sensitive). `npx prettier --check` on the test clean. Report: scenarios and values pinned, model calls per scenario, statement counts per reply, anything skipped and why, any place reality differed from this brief, the log paths and counts.
