# BRIEF core-4-w3 — Part C (AP4 + AP5): a provided lorebook always takes its source's updates — 2026-11-18

Worker brief from the `core-4` supervisor. Repo: `/home/jody/github/serene-pub`.
Report path: `plans/REPORT-core-4-w3-2026-11-18.md`. Call this work "AP4 + AP5" everywhere (never "AP3").

## Rules you work under (quoted; they bind you)

- *"This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."*
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`. Never `git checkout` / `restore` in either repo.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* — This part needs no `sdk:build`; do not run it.
- **One heavy command at a time, across lanes.** Another lane (`sdk-5`) is building at the same time. Every vitest run goes through the shared lock, from the app root:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && ls -d /tmp/serene-pub-vitest-* 2>/dev/null | sort > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/core-4-w3-before.txt; npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/core-4-w3-<n>.log 2>&1; ls -d /tmp/serene-pub-vitest-* 2>/dev/null | sort > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/core-4-w3-after.txt"`
  Always at least one path; never pipe vitest into `head`. Afterwards `comm -13 before after` lists the dirs your run left; remove those by exact name only, never a glob. An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- Typecheck, once at the end, under the same lock: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (output to a scratchpad log). Report only errors in your files; others go under Noticed.
- Migrations: none in this part. *"Stored JSON is left alone: no migration, no boot pass, no saved copy."* Inside `db.transaction(async (tx) => …)` use only `tx` (the outer `db` deadlocks PGlite).
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name in any repo file. It is a session, never a chat.
- NOMENCLATURE (`NOMENCLATURE.md`): when you change or retire a term or a stated rule, record it in **§25 Change ledger** (the list at the very end of the file) in the same change. **Another worker in this lane is also appending to §25 at the same time:** Read the last ~20 lines right before your Edit and anchor on the current final line; if the Edit fails because the file changed, re-read and retry. Never rewrite another worker's line.
- CLAUDE.md §Decisions: *"Do what was asked, at the size asked. Findings along the way go under **Noticed, not done**, never fixed in passing. Nothing 'for later'."* CLAUDE.md P2: a module owns its data and every write to it.
- Match surrounding code style; do not reformat lines you don't change. Never `kill -9` anything.

## The rulings

- AP4 (owner, 2026-11-17): *"A provided lorebook always takes its source's updates."*
- AP5 (owner, 2026-11-18): *"There's no plugins published yet that users have. No data fix needed. Starter lorebooks always overwrite on plugin update. A users own custom starter lorebook is their own, unchanged."*

## The rule to build (rules over any older line)

When the source file changed (`mark.sha256 !== sha256`, `providedBooks.ts` ~1377), **every row the file ships is rewritten from the file, and a row a person deleted is re-created**; no comparison with a recorded hash decides whether a person's edit is kept. The book's write mode no longer gates anything. Keep writing the marks in the shape they have (`id`, `up`, `hash`), so stored JSON keeps one shape; `held` and `keptEdited` are not written. (An equality skip is allowed only when the live row is exactly what the same file item wrote — `rowHashOf(current) === known.hash && known.up === fe.up` — so an unchanged row is not touched; name it in your report if you use it.)

## Files owned (edit only these)

1. `src/lib/server/plugins/providedBooks.ts`
   - `upgrade()` ~1367–1388: remove the write-mode gate (`bookLoreWriteMode`, `mode !== "full"`) and the `held` write / `report.held.push`.
   - Entries loop ~1420–1440: a deleted row (`!current`) is re-created (append at the end of its type, as the "new upstream" branch does); an edited row is rewritten from the file.
   - Cast ~1131–1140 and ~1236–1243, stat values ~1286–1290 and ~1301–1304, rules ~1355–1361 (rules always follow the file when it names them; a file naming none changes none): same rule. A cast member a person removed is re-created from the file.
   - **Keep** ~1145–1148: a card of the person's own (not this plugin's mark) is never rewritten.
   - Report: remove `held` from `ProvidedSyncReport` and `emptyReport` if nothing else produces it. Keep `keptEdited` only if the card-of-their-own case (~1147) still counts it; update its doc comment to say exactly what it counts. Remove dead imports.
   - Header comment ~19–45 states the new rule (no "person wins", no "held", no write-mode diff); keep the "Disabled, never deleted" section.
   - `held: undefined` writes (~1379, ~1475): drop them together with the `held` field if you remove it from the mark type (below).
2. `src/lib/server/plugins/providedMarks.ts` — only the `held` field of `ProvidedBookMark` and its parse (~127), and only if, after your change, nothing reads or writes `held` (grep first). `providedOutcomes` (~422) produces no held outcome: leave it.
3. `src/lib/server/plugins/providedPrimers.ts` ~278–281: the same for a core starter row's **entries** (rewrite an edited one, re-create a deleted one). Header comment ~15–22 states the rule. Leave ~23–24 ("Not diffed on an upgrade: the cast, ties, exits, calendar, clock, the row's name, description and Rules") exactly as it is.
4. `src/lib/server/plugins/providedBooks.int.test.ts` — re-pin the cases that pin "person wins", `held` or `keptEdited`: 494, 759, 1055, 1144, 1286, 1504, 1586, 1598, 1648; 537, 846–852, 1518, 1653; 512, 1105, 1181, 1306, 1340, 1392, 1593, 1624 (line numbers at brief time; read around them). Keep the case at 1660 as it is. Rename a test's title when its behaviour changed (e.g. "under Review a changed file writes …" becomes a case that the change lands under Review too).
   New cases:
   - a person-deleted entry and a person-removed cast member come back at an update;
   - **a lorebook a person owns is never touched**: a clone / a duplicate of a provided book (`utils/lorebookDuplicate.ts`), edited by its owner, keeps its own rows (entries, members, stat values, rules) through an update of the provided book. This test checks the person's lorebook's **own rows**, not the linked card;
   - **a plugin-marked card linked from a person's lorebook** (a duplicate keeps the real `characterId`, `utils/lorebookDuplicate.ts` ~14–16): at an update the card is overwritten (it is the source's), and the person's member stays pinned to its version and is offered Update (`providedBooks.ts` ~1174; see the existing case at ~1311 for how "pinned" and the Update offer are read). Pin both halves.
5. `src/lib/server/plugins/providedPrimers.int.test.ts` ~601: re-pin to the new rule (an edited starter entry is rewritten, a deleted one re-created).
6. `docs/plugins.md` (the provided-lorebook paragraph from ~54 onward) and `docs/lorebooks.md` (wherever it describes how a provided or starter book takes updates — grep "provided", "starter", "update"): state the rule in plain words — a lorebook a plugin provides always takes the plugin's updates: changed rows are rewritten and deleted ones come back; a copy you make, or a starter of your own, is yours and never changes. Remove any "held" / "the person's edits are kept" wording.
7. `NOMENCLATURE.md` — any row that states the old provided-book update rule (grep "provided", "held", "person wins" near provided books) is updated; plus one §25 line dated 2026-11-18, lane `core-4` (AP4 + AP5), quoting both rulings, naming what changed (`held` not written, `keptEdited` meaning, write-mode gate removed, deleted rows re-created) and "no migration, stored marks left alone".

## Files readable

Anything; especially `utils/lorebookDuplicate.ts`, `lorebooks/foldProvided*`, `sockets/characters.ts` 992–1001.

## Out of scope (asked of the owner as AP6/AP7 — do not build)

- Rows the source **dropped** and rows a person **added** stay "left alone" exactly as today (~1437 `goneUpstream`).
- A core starter row's cast, ties, exits, calendar, clock, name and Rules stay undiffed (`providedPrimers.ts` ~23–24).
- `lorebooks/foldProvided.int.test.ts` stays green **untouched**.
- The enabling administrator can still edit a plugin's card (`sockets/characters.ts` 992–1001): do not change; it is reported by the supervisor.

## Stop and ask when

A name not given here is needed, a file outside Files owned must change (including any client component), or a migration seems needed. Stop that part and say so in your report.

## Done means

Green under the shared lock: `src/lib/server/plugins/providedBooks.int.test.ts`, `src/lib/server/plugins/providedPrimers.int.test.ts`, `src/lib/server/lorebooks/foldProvided.int.test.ts` (untouched), `src/lib/shared/conformance/commentHistory.test.ts`. `tsc` shows no error in your files.

## Report

`plans/REPORT-core-4-w3-2026-11-18.md`: changed files, tests run with pass/fail counts, each re-pinned case (old line → what it pins now), whether `held` / `keptEdited` were removed from the types and why, assumptions made, Noticed not done.
