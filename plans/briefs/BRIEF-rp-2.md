# BRIEF rp-2 — drop the wasteful actions-listing reload; correct statement totals by hand — 2026-11-24

One `lane-worker`. App repo only; the SDK is not touched; no migration. Edit-tool edits only. Never start a server; never `git` anything but `diff`/`status`; no `prettier --write`; never `vitest -u`. Read `plans/briefs/BRIEF-r4-common.md` (test form, the lock) and `plans/REPORT-cpl-F-2026-11-24.md` lines ~75–145 first.

## Rulings (owner, 2026-11-24, quoted)
- RP2: "Yes, as a standing rule: statement totals only, cause shown, edited by hand."
- RP3: "Accept the new order and re-record those two cases." (the two Lair read-aloud cases of the reply-end reference: the guest's `sessions:actions` frame now arrives after the guest's spoken `sessionMessage`.)
What this allows: in a reference fixture or a statement ceiling, change a statement total (a number counting database statements) by hand. For RP3 only: in `replyEndReference.json`, keys `readAloud.lair.make` and `readAloud.lair.play`, move that one frame to its new place by hand (do not run the recorder: `CPL_F_RECORD` rewrites every key). NOTHING else in any fixture may change: no line, prompt, run input, speech input, frame content, or any other order. If a check differs in anything else, leave that fixture untouched and report the difference.

## Part 1 — the fix
`listSessionFunctions` (`src/lib/server/pipelines/entities/sessionGenres.ts` ~1432–1438) reloads, at 2 statements each (one `pipeline_specs`, one `pipeline_spec_versions` select), every in-force action the genre's list left out, although `listGenreActions` has already judged those identities. Skip the reload for identities already judged. The listing's result must be identical for every caller: same entries, same order, same fields. Prove it with a test that compares the listing before/after shape for Story, Guide, Lair and a plain session (with and without the summarizer and read-aloud registrations in force), and one that counts the statements of a listing. If the reload turns out to be needed for some case, keep it for exactly that case and say which.

## Part 2 — correct the totals (after Part 1, never before)
Run each check, read the difference, and where ONLY statement totals differ, edit them by hand:
1. `src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts` + `fixtures/storyLaneReplay.json` (the test already calls `forgetLaneShapes()` before each counted turn; three Story totals were already corrected to 2148 / 2711 / 2504 and may now move again with Part 1; the three plain-session totals read 1126 / 1138 / 1138 in the fixture and measured 1129 / 1141 / 1141 before Part 1).
2. `src/lib/server/pipelines/registrations/replyEndReference.int.test.ts` + `fixtures/replyEndReference.json` (statement totals in 14 keys; plus the RP3 frame move in the two Lair keys). Known causes: +1 per settled reply with Read aloud on (the registration lookup); −10 per speak because the attach now runs inside one transaction that this counter does not see; whatever Part 1 removes.
3. `src/lib/server/pipelines/prompt/fieldShapingReference.int.test.ts` (`lair.showDice.true` total read 763, measured 765 before Part 1).
4. `src/lib/server/sockets/sessions.lairUnknownEntries.int.test.ts` (DURING ceiling 1289, measured 1293 before Part 1): the ceilings are "the measured values"; set each to what is measured now, lower or higher, and say why in the comment as the file's rule asks.
5. Every other reference or ceiling Part 1 lowers. Find them: run `src/lib/server/pipelines src/lib/server/sockets src/lib/server/sessions src/lib/server/speech src/lib/server/scenes` in one capped run after Part 1 and read every failure. (The lead runs the full suite afterwards for the rest.)
Standing failures that are NOT yours and stay as they are: `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`, `plugins/pluginVariables.int.test.ts`, `plugins/pluginDefaultConfigName.int.test.ts`.

Run each corrected check twice to show the number is stable. A total that differs between two runs is not corrected: report it.

## Done means
The four named checks green twice; the Part 1 tests green; `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` 0.

## Report (final message)
Part 1: file:line, what is skipped, the proof. Part 2: a table — file, key, old number, new number, cause — for EVERY number changed, and the before/after frame lists of the two Lair keys. Anything that differed in more than totals and was left alone. Test counts. Noticed, not done.

## Part 2 hand-over (2026-11-24, second worker)
Part 1 is DONE (do not redo or change it): `judgeGenreActions` and the `!judged.has(identity)` guard in `pipelines/entities/sessionGenres.ts`; new `sessionFunctions.listing.int.test.ts` + `fixtures/sessionFunctionsListing.json`. You do Part 2 only, plus `tsc`.
The wide run after Part 1 is `<scratchpad>/rp-2-wide-1.log` (8 files failed of 1118). Read each failure's diff there first; do not rerun the wide run. Beyond the four named checks it shows:
- `src/lib/server/pipelines/speech/spokenFilesReference.int.test.ts` (7 failures): the spoken-files lane's own reference. Correct its statement totals (including its `transactionStatements` key, which is a statement total) only if nothing else differs.
- `src/lib/server/sockets/sessions.seatMove.int.test.ts` (1 failure): find out whether it is a statement ceiling/total moved by Part 1 (then correct it by the rule), a failure that passes when run alone (then report it as load-dependent, with the assertion), or something else (report, do not touch).
`replyEndReference` shows 20 failures: expected to be statement totals in every key plus the two Lair frame moves; verify key by key.
You cannot wait on background work: run every test in the FOREGROUND under the lock (`flock <lock> systemd-run … bash -c "npx vitest run <files> --maxWorkers=3 > <log> 2>&1"`, with a 10-minute command timeout; another worker's runs may hold the lock for a few minutes, so run few, targeted files per command). Never start a background run and return.
