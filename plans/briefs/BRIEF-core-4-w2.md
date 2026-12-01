# BRIEF core-4-w2 — Part B (HW1): eight sentences reworded and shown to everyone — 2026-11-18

Worker brief from the `core-4` supervisor. Repo: `/home/jody/github/serene-pub`.
Report path: `plans/REPORT-core-4-w2-2026-11-18.md` (if the Write tool refuses a report file, put the full report in your final message instead).

## Rules you work under (quoted; they bind you)

- *"This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."*
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`. Never `git checkout` / `restore` in either repo.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* — This part needs no `sdk:build`; do not run it.
- **One heavy command at a time, across lanes.** Another lane (`sdk-5`) is building at the same time. Every vitest run goes through the shared lock, from the app root:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && ls -d /tmp/serene-pub-vitest-* 2>/dev/null | sort > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/core-4-w2-before.txt; npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/core-4-w2-<n>.log 2>&1; ls -d /tmp/serene-pub-vitest-* 2>/dev/null | sort > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/core-4-w2-after.txt"`
  Always at least one path; never pipe vitest into `head`. Afterwards `comm -13 before after` lists the dirs your run left; remove those by exact name only, never a glob. An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- Typecheck, once at the end, under the same lock: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (output to a scratchpad log). Report only errors in your files; others go under Noticed.
- Inside `db.transaction(async (tx) => …)` use only `tx`. Never `kill -9` anything.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name in any repo file. It is a session, never a chat. Views never toast. Members never see model plumbing.
- NOMENCLATURE (`NOMENCLATURE.md`): any new or changed internal name or sentence is recorded in **§25 Change ledger** (the list at the very end of the file) in the same change: one line, dated 2026-11-18, lane `core-4` (HW1), quoting the ruling, listing the eight sentences (or seven, see #3), any internal name you add or export (e.g. `answererName` exported), and "no migration". Read the last ~20 lines right before your Edit and anchor on the current final line.
- CLAUDE.md §Decisions: *"Do what was asked, at the size asked. Findings along the way go under **Noticed, not done**, never fixed in passing. Nothing 'for later'."* An internal field or parameter needed to carry a sentence (e.g. on `TrayRefusal`, on `refusalReceipt`'s options) is yours to name plainly; list each in your report and in the §25 line. Any user-visible word beyond the sentences below is not yours: stop and ask.
- Match surrounding code style; do not reformat lines you don't change.

## The ruling and the mechanism

Owner (2026-11-18): *"Reword all eight as proposed and show them to everyone."*

The technical text **stays** the halt reason / run-record text an administrator reads. The people sentence rides alongside through the existing mechanism: `forPeople(x, sentence)` / `peopleSentenceOf` (`src/lib/server/pipelines/runtime/host.types.ts` ~397–420) and the receipt stamp `meta.peopleSentence`, read by `receiptPeopleSentence` / `receiptHaltFor` (`pipelines/runtime/haltExplanation.ts` ~140–175: the stamped sentence for every reader; else `said` for an administrator; else the surface's plain sentence). Pattern: `host.ts` ~6138 (`return forPeople({ halt: … }, …)`) and `throw forPeople(new HostScopeError(…), sentence)` throughout `host.ts`. Paths below are under `src/lib/server/`.

| # | Where | People sentence (exact, including the full stop) |
|---|---|---|
| 1 | `pipelines/runtime/loreMatch.ts` ~111, ~144 | ‹name› is not in this lorebook's cast. Add them to the cast first. — when no name resolves (the code falls back to `cast member ${id}` / `character ${id}`): "This character is not in this lorebook's cast. Add them to the cast first." A raw id never reaches a person. |
| 2 | `pipelines/runtime/capPause.ts` ~342 (Stop at the cap, `refusalReceipt` with `outcome: "cancelled"`) | The session's owner stopped this after it ran too many times in a row. |
| 3 | see below | This ran too many times in a row and was paused. The session's owner can let it continue. |
| 4 | `pipelines/runtime/sessionEvents.ts` ~917 (`expectSpec` changed while parked) | The session's setup changed while this was paused, so it was not continued. |
| 5 | `pipelines/routines/evaluate.ts` ~266 (`when` does not hold) | Skipped: its condition does not hold now. |
| 6 | `pipelines/runtime/host.ts` ~6268 (form already answered) | ‹name› already answered this. — no name resolvable: "Someone already answered this." |
| 7 | `pipelines/runtime/host.ts` ~6263 (form addressed to someone else) | This question is for ‹name›. — no name resolvable: "This question is for someone else." |
| 8 | `attachments/send.ts` ~126–135 (the `namesPlumbing` refusal), consumed at `host.ts` ~3520–3524 | This session can't read ‹kind› right now. Remove them and try again. — ‹kind› is `KIND_PLURAL[kind]` from `attachments/readers.ts` ~122 (export that map; never duplicate it). |

Details:
- **2, 4:** `refusalReceipt` (`sessionEvents.ts` ~1155–1200) gains an optional people sentence that stamps `meta.peopleSentence` on the receipt it builds when given (verify first that nothing else sets `meta` there). The technical `reason` stays `haltReason`.
- **3:** NOT a site: `host.ts` ~6343 (it returns the form-depth messages only) and the refusal at `sessionEvents.ts` ~973–986 (it runs only when `parkAtCap` returns null, i.e. the session has no owner, `capPause.ts` ~228, where "The session's owner can let it continue." would be untrue: leave that refusal plain). The form-depth variants (`lineage.ts` ~174, ~181) are NOT in the ruling and stay plain. **Find out** where a person actually reads a listener run paused at the cap (the parked state `parkAtCap` writes — its view, socket event, and the client that shows it) and report what a non-administrator reads there today. Apply sentence 3 only if that surface shows the technical cap text to a non-administrator and the fix lies inside your Files owned; otherwise report "#3 has no true site" (or the exact file you would need) and build the other seven. `lineage.ts` is not edited unless consumers cannot tell the variants apart; if so, return a small tagged result, with no change to the technical text.
- **5:** `routineLine` lives in `pipelines/routines/run.ts`, which is **not** in your Files owned. Its `forPeople?: boolean` stamps the reason itself as the sentence, which would replace the technical text. If #5 cannot be built inside your files without changing the technical text, **do not build it**: report the exact change `run.ts` needs (e.g. a `peopleSentence?: string` option stamping `meta.peopleSentence`) and the one-line call in `evaluate.ts`, and leave `evaluate.ts` as it is.
- **6, 7:** reuse the private `answererName` in `pipelines/runtime/fireAction.ts` ~1373: export it, taking a ref (string) rather than the `FormAnswered` object, and returning `null` on a miss (where it returns the raw ref today). Its other caller (`fireAction.ts` ~561) keeps its present words for a miss (`?? the raw ref`, exactly as it reads today). Never show a raw ref to a person. #7's name is the addressee's.
- **8:** sender-fixable attachment refusals that already keep their own words (`fnd-7`: the two verdicts `NO_READING_CALLS(kind)` / `KIND_NOT_READ(kind)`, and the other plain `TrayRefusal`s) keep them unchanged. Only the `namesPlumbing` refusal gains the people sentence; host.ts passes it where it passes `undefined` today.

## Files owned (edit only these)

`pipelines/runtime/loreMatch.ts`, `pipelines/runtime/capPause.ts`, `pipelines/runtime/sessionEvents.ts`, `pipelines/runtime/host.ts`, `pipelines/runtime/fireAction.ts`, `pipelines/routines/evaluate.ts` (only if #5 is buildable, see above), `attachments/send.ts`, `attachments/tray.ts`, `attachments/readers.ts` (only `export` on `KIND_PLURAL`), `pipelines/runtime/lineage.ts` (only as in #3).
Tests that quote the old wording: `pipelines/runtime/loreMatch.seatedMember.int.test.ts`, `pipelines/runtime/host.ownBookRoute.int.test.ts`, `pipelines/runtime/host.seatMembers.s3.int.test.ts`, `pipelines/runtime/sessionEvents.emit.int.test.ts`, `pipelines/runtime/fireAction.collects.int.test.ts`, `sockets/sessions.forms.int.test.ts`, `sockets/attachments.int.test.ts`, `attachments/send.int.test.ts`, `attachments/readers.int.test.ts`, `pipelines/routines/routineLog.peopleSentence.int.test.ts`, `src/lib/shared/conformance/wiring.test.ts`. Also `sockets/sessions.lairWhisperRoom.int.test.ts`, only to re-pin an assertion your change breaks (say so in the report).
Docs: the `docs/*.md` that quotes any of these eight texts (grep; `docs/session-actions.md` ~92 says "naming who already answered" — check it still reads true); `NOMENCLATURE.md` §25 one line (and the **people sentence** row only if it lists sites and these join it).

**New tests:** one case per sentence you build — a non-administrator reads the ruled sentence; an administrator still reads the technical text where it is shown (run record / halt reason). Put each in the listed test file closest to its site.

## Files readable

Anything. Especially `pipelines/runtime/haltExplanation.ts`, `pipelines/runtime/host.types.ts`, `pipelines/routines/run.ts`, `sockets/sessions.ts` (read only — another lane may own it).

## Out of scope

Any other halt sentence; the form-depth variants; the owner-less cap refusal; `run.ts`; any client file; any change to the technical texts themselves.

## Stop and ask when

A name not given here is needed for something a user sees, a file outside Files owned must change, or a migration seems needed. Stop that part and say so in your report.

## Done means

Green under the shared lock: every test file listed above, plus `src/lib/shared/conformance/commentHistory.test.ts`. `tsc` shows no error in your files.

## Report

Changed files; tests run with pass/fail counts; per sentence: built or not, where, and the test that pins it; the #3 finding (what a person reads at the parked state today, file:line); the #5 queued change if not built; internal names added or exported; assumptions; Noticed not done.
