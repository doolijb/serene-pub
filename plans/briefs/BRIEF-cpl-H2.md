# BRIEF cpl-H2 — Phase 3.3 prompt and turn shaping: core stops reading a genre's fields by spelling — 2026-11-20

> **NARROWED after cold review (2026-11-20). This block overrides anything below that disagrees.**
> - **Scope is two fields only: `showDice` (the Lair) and `characterDetail` (Story).** Both are option (a): a step param wired by the genre's spec with a path binding on `$.input.fields` (mechanism: `sdk:sessionSettings.ts` ~1–20; examples `cat:genres/chat/respond.ts` ~288–291, `cat:genres/story/respond.ts` ~1129 — not an INTEGRATING section). `showDice`'s only read is `diceHidden` (`messages/diceWords.ts` ~143, called at `host.ts` ~816 inside the `session-history` port ~2372); it does not change what is written into rows (`outcomeWordsOf` stamps `metadata.diceWords` regardless, `host.ts` ~3587). `characterDetail`: `host.read.sessionCast.ts` ~666 and ~679–681.
> - **`authorsNote` stays (c): a core feature and a documented contract.** A widget (`cat:registry/widgets.ts` ~1635), a socket and a writer (`sessions/authorsNote.ts` ~74, ~136, ~166) own the field by key, and `{{#with ../authorsNote}}` is the context-template contract (`docs/context-templates.md` ~320–329; administrators' stored templates use it). Change nothing; record it in the NOMENCLATURE row as core's.
> - **`narratorInterjections` stays (c).** Whether the narrator speaks is already the catalogue's decision (`cat:factories/turnOrder.ts` ~46–64); core's read only stamps `turnCause`, which is the host's by ruling ★T-1/T2 (2026-11-04, NOMENCLATURE ~4317: "never from a payload"). Fix the stale comment only. Other readers to leave: `sessions/settingsForm.ts` ~448, `shared/sessions/narratorCadence.ts` ~7.
> - **Published name:** `SessionCastV1.characterDetail` (`sdk:participants.ts` ~512) is NOT removed or renamed; if the param makes it redundant mark it ⏳ and list under ★. The comment at `sessionCast.ts` ~646–652 records why it was not a separate wire ("a wire on each of them for a fact none of them varies"): the design note must answer that reasoning or keep the field on the cast and report (c) for it too.
> - **Fallback is per run, not per genre** (owner PC3, 2026-11-18: "a copy is the administrator's own and stays frozen"): when the run's spec did not wire the param — an installed plugin genre OR an administrator's frozen copy of a core spec — the host reads the core spelling as today. Test on a copied spec. The literals therefore stay in one fallback module, marked ⏳ to retire with 0.7; the guard allows that module and the stored-data mappers (`sockets/import.ts` ~1339, ~1496; `attic/etl/sessions.ts` ~100; `registrations/legacyTasks.ts` ~100) by name.
> - Also in scope: the shared constants whose comments say "a key core reads" (`SHOW_OUTCOMES_FIELD` `cat:registry/genres.ts` ~451–455, `CHARACTER_DETAIL_FIELD`, deprecated `HONOR_MODE_FIELD`): the owner's 2026-11-15 ruling (a genre-specific setting is a node, never a helper option; no shared field constant that is "a key core reads") is the second ruling this lane answers; cite it with G3D.
> - Wiring a param moves the spec hash and the golden digest only; prompt bytes must not move (the reference proves it).

One supervisor, at most 2 workers. Probably an SDK lane (catalogue specs change): SDK and catalogue first, one `npm run sdk:build` from the app root, then the host. Runs after cpl-H1 (landed: read `plans/REPORT-cpl-H1-2026-11-20.md` and `plans/briefs/BRIEF-cpl-H1-design.md` first). From a read-only pass: re-verify every line, find symbols by name. Return the full report in your final message.
Paths: app = `src/lib/server/`; `sdk:` = `../serene-pub-sdk/sdk/src/`; `cat:` = `../serene-pub-sdk/core-catalog/src/`; `con:` = `../serene-pub-sdk/contracts/src/`.

**Read first:** `.claude/guides/multi-agent.md`; `plans/briefs/BRIEF-r4-common.md`; `plans/PLAN-core-genre-couplings-refresh-2026-11-20.md` §1 (3.3), §3; INTEGRATING (how a step param is wired from a session's genre field: the settings cascade and `$fields` / param binding, by section); NOMENCLATURE §1, §24, rows *genre field*, *proviso*, *author's note*, *character detail*; `docs/genres.md`, `docs/context-templates.md`, `docs/genre-dungeon-crawler.md` (dice).

**Rulings (owner, quoted):** G3D (2026-11-18): "Got it. Yes, something like honor mode would be a genre setting that it's pipelines can reference, etc." Standing: a genre-specific setting is a node, never a helper option, and no teleported settings (2026-11-15); no magic in core for pipeline data; comprehension and fidelity first: **the prompts of shipped genres stay byte-identical**; no @2 bumps before 0.7; 0.6 is in users' hands; removing a published SDK name is the owner's call.

## The problem
cpl-H1 covered the rules core ENFORCES (provisos). Four more genre fields are read by core by literal key to SHAPE a prompt or a turn — these are not rules to enforce but data a genre's own pipeline should receive as a step param:
- `characterDetail` — `pipelines/runtime/host.read.sessionCast.ts` ~666.
- `showDice` — `messages/diceWords.ts` ~27, ~144; `pipelines/runtime/host.ts` ~811, ~2371 (and `SHOW_OUTCOMES_FIELD`, whose comment still says "a key core reads").
- `authorsNote` — `pipelines/prompt/templateContext.ts` ~206.
- `narratorInterjections` — `pipelines/runtime/host.ts` ~3577.
- Also named by cpl-H1's report: the deprecated `HONOR_MODE_FIELD` comment.

## What to build
1. **Inventory and design note first (supervisor; in the report, before a worker types).** For each of the four (and any other literal genre-field read you find outside cpl-H1's guard: grep the field keys every core genre declares against `src/lib/server`, `src/lib/shared`, `src/lib/client`): who reads it (a host port serving a catalogue node? core's own prompt assembly? a message writer?), which genres declare it, what the value changes (prompt bytes, a line's text, whether a turn happens). Then per field choose ONE of, and say why:
   - (a) **step param**: the catalogue node that needs it takes a param, the genre's spec wires that param from its field (the existing cascade), and the host port receives the value as an argument — core no longer knows the key;
   - (b) **proviso**: it is in truth a rule core enforces → add it to cpl-H1's `provisos` (new published key: ★);
   - (c) **stays**: it is read by core-owned machinery no genre pipeline runs (say which) — list under ★ with the reason; change only the stale comment.
   No new mechanism: if none of (a)–(c) fits a field, build nothing for it and report.
2. **The fixed reference first (before any edit).** New `pipelines/prompt/fieldShapingReference.int.test.ts` + fixture (records only with `CPL_H2_RECORD=1`, never re-recorded): for each core genre that declares one of the fields, with a fake model, the rendered prompt bytes and the written line text with the field at each of its values (character detail levels; dice shown and hidden with a rolled outcome; an author's note set and empty; narrator interjections on and off over enough turns to show one), plus statement counts per reply. Every existing reference fixture stays green unchanged.
3. **Build per the design note**, one field at a time, the reference green after each. Spec versions bump as the brief's plan row says (hash pins move: record old → new); no stored data changes; `genre_fields` keys unchanged.
4. **Installed plugin genres.** A stored plugin genre whose spec predates this and relied on core reading the key: state per field what it gets after upgrade. The default to build mirrors cpl-H1's: where a spec does not wire the param, the host falls back to the core spelling at read time and `genreWarnings` says so; nothing is written; two boots write nothing (test). If the fallback would keep the literal in core forever, say when it retires (⏳, with the 0.7 line) rather than removing it now.
5. **Guard.** Extend cpl-H1's guard test: no literal of these keys in core outside the catalogue, the fallback module, and named stored-data mappers.
6. **Docs, same change:** `docs/genres.md`, `docs/context-templates.md` if the author's note moves, the plugin guide, INTEGRATING, NOMENCLATURE rows and §25.

## Not this lane
What the fields do, their labels, defaults or UI; the provisos built in cpl-H1 (except adding a key under 1b with a ★); `autoAdvance`, `turnMode`; registrations at the end of a reply (cpl-F, held).

## Tests
The reference unchanged after every step; per field a made-up genre whose field has another key gets the behaviour by wiring; a genre that wires nothing and has the core spelling gets the fallback and the warning; the guard. `npm run sdk:test` (three standing failures), touched app folders, under the lock; tsc. Run a `scope-reviewer` on the finished lane.

## Report
The inventory table and design note; per field file:line; moved pins old → new; ★ list (every new param name, any new proviso key, every warning sentence, every "stays" with its reason, the fallback's retirement); deviations; Noticed, not done; open.
