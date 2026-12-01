# BRIEF cpl-H2-w4 — host side, second half: the dist is built; run, fix, move the Lair's pins — 2026-11-21

Supervisor: cpl-H2. Report: your final message.

**Your contract is `plans/briefs/BRIEF-cpl-H2-w3.md`** (read it whole: goal, Files owned, rules, Done means — all apply to you verbatim). Worker w3 wrote its items 1–6 and stopped "waiting on the build". **The SDK dist is now built** (the supervisor ran `npm run sdk:build`; you still never run it). Re-verify w3's work from disk, do not trust a summary:

- `git -C /home/jody/github/serene-pub diff -- src/lib/server/pipelines/runtime/bindings.ts src/lib/server/pipelines/runtime/host.ts src/lib/server/pipelines/runtime/host.read.sessionCast.ts src/lib/server/messages/diceWords.ts src/lib/server/pipelines/entities/genreProvisos.guard.test.ts` and read the new `src/lib/server/pipelines/runtime/outcomeNumbers.int.test.ts`.
- w3's notes to check on the first run: (d) `saveDocument` may refuse the frozen copy if the unused `showOutcomes` step stays — then delete the step and its edges; the wire in a compiled document is both a `config.outcomeNumbers` data reference and an edge `toPort: "outcomeNumbers"` — strip both; (c) the "genre without `showDice`" case assumes `genreFieldsFor` drops stored keys the genre does not declare — if it keeps them, make the case's stored fields hold no `showDice` at all and say so.

Order:
1. **First, the reference, unchanged:** run `src/lib/server/pipelines/prompt/fieldShapingReference.int.test.ts` (never set `CPL_H2_RECORD`, never edit it or its fixture). Report its result verbatim: which assertions fail, and for a statement-count difference the recorded and the measured numbers per window. Do not try to make it pass by changing anything in it; if it fails, finish the rest and report.
2. `npx tsc --noEmit -p .` (with `NODE_OPTIONS=--max-old-space-size=10240`, under the lock as a heavy command) — fix type errors in Files owned only.
3. Run and fix: `outcomeNumbers.int.test.ts`, `genreProvisos.guard.test.ts`, `messages/diceWords.test.ts`, `pipelines/boot/declaredReads.test.ts`, `src/lib/shared/conformance/commentHistory.test.ts`.
4. w3's item 7: `pipelines/boot/specHashes.test.ts` — move only the Lair's pins (and the golden digest if the file pins one), in the file's style `// Moved 2026-11-21 (cpl-H2): the Lair's history reads wire outcomeNumbers from its Show outcomes field. (was "<old>")`. Any non-Lair pin that moves: STOP and report it, do not move it.

## Done means
w3's Done means, all green under the lock, plus the reference result reported as in step 1. Report: per test file the counts and log path; pins moved old → new; every fix you made (file:line, why); anything left failing and why.
