# BRIEF core-4 — X3, HW1, AP3 (app only) — 2026-11-18

Supervisor lane. Read `.claude/guides/multi-agent.md` and `plans/briefs/BRIEF-r4-common.md` first. Three parts, one worker each; parts B and C may run side by side, A before B (both are small; B owns `host.ts`).
Report: `plans/REPORT-core-4-2026-11-18.md`.

## Part A — X3: no cap on attended-scene summaries
Ruling (owner, 2026-11-18): "No cap: every attended scene's summary, whatever the length" · "That measurement is arbitrary. Limits should be done by token/entry limits defined in pipelines, configurations etc."
- `src/lib/server/sessions/speakerInCast.ts`: delete `REPLACED_DAY_CAP` (178), `fitSummaries` (186–200), the `cut` parameter of `inCastHistoryReceipt` (219–236) and the `cut` field of `InCastHistory` (239–247); header comment 20–23 states the rule.
- `src/lib/server/pipelines/runtime/host.read.lorebookEntries.ts` 1035–1050: the content is every attended summary joined; no `cut` counter.
- `src/lib/server/pipelines/runtime/bindings.retrieval.ts` 528–541: drop the `cut` argument; the receipt never says "cut short".
- `../serene-pub-sdk/contracts/src/queries.ts` ~1255: the comment's "at most twice the day's own text" goes (comment only; no build needed for this lane).
- Tests: `sessions/speakerInCast.test.ts`, `pipelines/runtime/bindings.speakerInCast.int.test.ts` (551–565); new case: a day with many long summaries reads all of them. Doc: `docs/pipelines.md` 372–377.
- Find out and report (do not change): what the ranker does with one entry larger than the lane's token budget (trim or drop whole).
- No new cap, budget or setting of any kind.

## Part B — HW1: eight sentences reworded and shown to everyone
Ruling (2026-11-18): "Reword all eight as proposed and show them to everyone". The technical text stays the halt reason / run-record text an administrator reads; the people sentence rides alongside through the existing `forPeople(x, sentence)` / `meta.peopleSentence` (`pipelines/runtime/host.types.ts`, `haltExplanation.ts`; pattern at `host.ts` ~6138).
| # | Where | People sentence (exact) |
|---|---|---|
| 1 | `pipelines/runtime/loreMatch.ts` 111, 144 | ‹name› is not in this lorebook's cast. Add them to the cast first. |
| 2 | `runtime/capPause.ts` 342 | The session's owner stopped this after it ran too many times in a row. |
| 3 | `runtime/lineage.ts` 156, 166 only (the two listener cycle variants), marked at the consumers `host.ts` ~6343 and `sessionEvents.ts` ~934 | This ran too many times in a row and was paused. The session's owner can let it continue. |
| 4 | `runtime/sessionEvents.ts` 917 | The session's setup changed while this was paused, so it was not continued. |
| 5 | `routines/evaluate.ts` 266 | Skipped: its condition does not hold now. |
| 6 | `runtime/host.ts` ~6268 | ‹name› already answered this. (no name resolvable: "Someone already answered this.") |
| 7 | `runtime/host.ts` ~6263 | This question is for ‹name›. (no name resolvable: "This question is for someone else.") |
| 8 | `attachments/send.ts` 126–135 (`namesPlumbing`), marked at `host.ts` ~3520–3524 | This session can't read ‹kind› right now. Remove them and try again. (‹kind› from `KIND_PLURAL[kind]`) |
- 2, 3, 4: `refusalReceipt` (`sessionEvents.ts` ~1155–1195) gains an optional people sentence that stamps `meta.peopleSentence` if it has none; verify first.
- 3: the form-depth variants (`lineage.ts` 174, 181) are NOT in the ruling; they stay plain. `lineage.ts` itself is not edited unless the consumers cannot tell the variants apart; if so, return a small tagged result, no wording change to the technical text.
- 6, 7: reuse the private `answererName` in `runtime/fireAction.ts` ~1373 (export it, taking a ref); never show a raw ref to a person.
- Files owned: `loreMatch.ts`, `capPause.ts`, `sessionEvents.ts`, `host.ts`, `fireAction.ts`, `routines/evaluate.ts`, `attachments/send.ts`, `attachments/tray.ts`, `lineage.ts` (only as above), and the tests that quote the old wording (`runtime/loreMatch.seatedMember.int.test.ts`, `host.ownBookRoute.int.test.ts`, `host.seatMembers.s3.int.test.ts`, `sessionEvents.emit.int.test.ts`, `fireAction.collects.int.test.ts`, `sockets/sessions.forms.int.test.ts`, `sockets/attachments.int.test.ts`, `attachments/send.int.test.ts`, `attachments/readers.int.test.ts`, `routines/routineLog.peopleSentence.int.test.ts`, `shared/conformance/wiring.test.ts`). New: one case per sentence — a non-administrator reads the ruled sentence, an administrator still reads the technical one.
- Sender-fixable attachment refusals that already keep their own words (`fnd-7`) keep them.
- Docs: the area doc quoting any of these; NOMENCLATURE §25 one line.

## Part C — AP3: a provided lorebook always takes its source's updates
Rulings: AP4 (2026-11-17) "A provided lorebook always takes its source's updates". AP5 (2026-11-18) "There's no plugins published yet that users have. No data fix needed. Starter lorebooks always overwrite on plugin update. A users own custom starter lorebook is their own, unchanged."
- `src/lib/server/plugins/providedBooks.ts`: remove the write-mode gate and `held` (1381–1388); in each loop rewrite a row when the upstream hash differs OR the row differs from the recorded hash, and re-create a row a person deleted — entries (1426–1430), cast (1135–1140, 1236–1243), stat values (1286–1290, 1301–1304), rules (1355–1361: always follow the file). Keep 1145–1148 (a card of the person's own is never rewritten).
- `src/lib/server/plugins/providedPrimers.ts` 280–281: the same for a core starter row's entries. Header comments (`providedBooks.ts` 19–45, `providedPrimers.ts` 15–22) state the rule.
- Marks (`lorebooks.extra_json.provided`): keep writing `id` and `up`; stop writing `held`; `hash` / `keptEdited` may stop being read. Stored JSON is left alone: no migration, no boot pass, no saved copy.
- **Not in this lane (asked of the owner, AP6/AP7):** rows the source dropped and rows a person added earlier stay "left alone" exactly as today (1437); a core starter row's cast, ties, exits, calendar, clock, name and Rules stay undiffed (`providedPrimers.ts` 23–24).
- A lorebook a person owns (a clone, a session's copy made at start, a person's own starter) is never touched: keep / add a test.
- `providedMarks.ts` `providedOutcomes` (~422) and any plugin-page "held" line: remove the held outcome end to end if nothing else produces it; find the client reader first and add it to Files owned only if it is a single component.
- Tests: `plugins/providedBooks.int.test.ts` (re-pin the "person wins", `held`, `keptEdited` cases listed in the planning note: 494, 759, 1055, 1144, 1286, 1504, 1586, 1598, 1648; 537, 846–852, 1518, 1653; 512, 1105, 1181, 1306, 1340, 1392, 1593, 1624; keep 1660), `plugins/providedPrimers.int.test.ts` 601; `lorebooks/foldProvided.int.test.ts` stays green untouched.
- Docs: `docs/plugins.md` 54 onward, `docs/lorebooks.md`; NOMENCLATURE §25.

Done means: the test files named above green under the shared lock; `tsc` 0 errors.

## Cold review corrections (2026-11-18) — these rule over the text above
Part C is the AP4 + AP5 work; call it that in the report, never "AP3" (the owner's AP3 is another ruling).

**Part A (X3)**
- Also retire the cap in: `NOMENCLATURE.md` ~983 (§14 "in the scene's cast" row: "at most twice the day's own text" and the "‹n› cut short" receipt), a new §25 line retiring `REPLACED_DAY_CAP` and `fitSummaries` (the 2026-11-17 entry ~4390 stays as history), `../serene-pub-sdk/INTEGRATING.md` 1597–1599, `../serene-pub-sdk/guides/genres-presets-and-routines.md` ~507 (text only; no build).
- The ranker drops an entry larger than its budget whole and never trims it (`ranking/select.ts` 679–689, 830–840: `excluded_token_limit`, "needs N tokens"). So a replaced day larger than the history share is left out entirely, with that receipt. `docs/pipelines.md` ~372 says so in plain words. Confirm with one test and report it prominently; change nothing about it.

**Part B (HW1)**
- #3: `host.ts` ~6343 is NOT a site (it only returns the form-depth messages). The refusal at `sessionEvents.ts` 973–986 runs only when `parkAtCap` returns null, i.e. the session has no owner (`capPause.ts:228`), where "The session's owner can let it continue." would be untrue: leave that refusal plain. Find where a person actually reads a listener run paused at the cap (the parked state `parkAtCap` writes) and report what they read there today; apply sentence 3 only if that surface shows the technical text to a non-administrator. Otherwise report "#3 has no true site" and build the other seven.
- #1: when no name resolves (`loreMatch.ts` 111, 144 fall back to `cast member ${id}` / `character ${id}`), the people sentence is "This character is not in this lorebook's cast. Add them to the cast first."; a raw id never reaches a person.
- #6, #7: `answererName` returns null on a miss; its other caller (`fireAction.ts:561`) keeps its present words for a miss.
- #8: `attachments/readers.ts` is added to Files owned for one export only (`KIND_PLURAL`, 122); do not duplicate the map.

**Part C (AP4 + AP5)**
- The rule, simplified: when the source file changed (`mark.sha256 !== sha256`, `providedBooks.ts` ~1377), every row the file ships is rewritten from the file, and a row a person deleted is re-created; no comparison with a recorded hash decides anything. Keep writing the marks in the shape they have (`id`, `up`, `hash`), so stored JSON keeps one shape; `held` and `keptEdited` are not written. `providedOutcomes` produces no held outcome: nothing to remove there; "held" lives only on the book mark (`providedMarks.ts:127`).
- A plugin-marked **card** linked from a lorebook a person owns (a duplicate keeps the real `characterId`, `utils/lorebookDuplicate.ts` 14–16): the card is the source's and is overwritten at an update; the person's member stays pinned to its version and is offered Update (`providedBooks.ts` ~1174). Pin both with a test. The "never touched" test checks the person's lorebook's own rows, not the linked card. Report this rule as a ★ for the owner, with one line each way.
- Noticed, not done (report it): the enabling administrator can still edit a plugin's card (`sockets/characters.ts` 992–1001).
