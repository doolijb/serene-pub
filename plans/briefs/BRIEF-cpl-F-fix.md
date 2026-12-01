# BRIEF cpl-F-fix — an include list must not switch automatic read aloud off — 2026-11-24

One `lane-worker`. App repo only unless the cause is in the SDK (then say so and stop before editing the SDK). Edit-tool edits only. Never start a server; never `git` anything but `diff`/`status`; no `prettier --write`; no fixture is re-recorded or edited. Read `plans/briefs/BRIEF-r4-common.md` (test form, the lock) and `plans/REPORT-cpl-F-2026-11-24.md` (F1) first.

## What full run 37 showed
`src/lib/server/db/dataUpgrades/0108_layering_registrations.int.test.ts` ~192: an administrator's preset with an include list now also gets a dropped row for `speak-message#read-aloud-on-settle→speak-message`, the registration cpl-F added for automatic read aloud. No include list could ever name it, and before cpl-F such a preset read lines aloud by itself. So the lane changed behaviour for (a) data upgraded through 0108 and (b) possibly live presets, wherever `presetChangesOf` (or whatever computes "every action the include list does not name is dropped") runs.

## Do
1. Find every place that turns an include list into dropped registrations (`presetChangesOf` and its callers; the session path at 0108 ~309–315; the live preset save path; the resolver that reads an include list at run time, if one exists). Report which of them drop `read-aloud-on-settle` today.
2. Make the rule: **the automatic read-aloud registration is not an action a person switches on in a list, so an include list never drops it.** It is dropped only by a preset or genre that leaves it out on purpose (the way cpl-F F1 built). Do it at the one place the rule belongs (one predicate, named by the NOMENCLATURE rules, reused by every caller found in 1); do not special-case by string in several places. Do NOT change how `read-aloud` and `say-it-as` behave: that is open with the owner (plans/DISCUSS-LATER.md D23) and stays pinned as it is.
3. Tests: the 0108 test passes with its expected list unchanged (14 entries) and a comment stating the rule; a live preset with an include list still resolves the automatic read-aloud registration (a test at the level where the rule sits); a preset that leaves the registration out on purpose still has it absent (cpl-F's existing test stays green).
4. If the rule cannot be made without a new published SDK name, or it would change any existing stored row on boot, stop and report instead.

Tests under the lock, one run: the 0108 test, `src/lib/server/pipelines/registrations`, the files of any caller you touch. `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` 0. `replyEndReference.int.test.ts` is red before and after on statement totals (known): say whether anything else in it moved.

Report (final message): what dropped it and where (file:line); the predicate and its callers; test counts; Noticed, not done.
