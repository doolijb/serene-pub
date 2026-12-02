# BRIEF pr10-0-w5 — Freeform rewritten in sections (SDK catalogue) — 2026-12-01

You are a `lane-worker` for lane pr10-0 (supervisor: the pr10-0 lane supervisor). SDK repo `/home/jody/github/serene-pub-sdk` (most of it is uncommitted: never `git checkout`, `git restore` or `git stash` there).

## Goal
Freeform (`core:ruleset/freeform@1`) is declared in the shape before sections at `core-catalog/src/registry/rulesets.ts:179-210` (`conventions: { degrees, time }`, `stats: []`, `repertoires: [freeformThings, freeformConditions, freeformExits, freeformNotes]`, `plays: [commonVocabulary]`). Rewrite that one declaration in the seven sections, so that **everything a host reads of it is exactly what it was**. Vis Itineris and Wherewithal were moved the same way: read `core-catalog/src/rulesets/sections.ts` (the builders: `entryTypeOf(repertoire, entryable)`, `outcomesOf(degrees)`, …) and `sdk-tests/catalogueParity.test.ts` (their proof). Use the builders where they fit; a literal is fine where it reads more plainly.

The proof already exists and is the gate: `sdk-tests/freeformSections.test.ts` pins, from the build before the rewrite, Freeform's id, its derived entry types (ids and full declarations), `rulesetEntryable`, `rulesetSections(decl)` (digest `15e6f10aae62f5e6` and literals), its options, `normaliseRuleset(decl).conventions`, `rulesetSelectors`, `rulesetDecides`, `rulesetProvides`, `rulesetContext`, and the editor's document `rulesetInSections(rulesetDocumentOf(decl))` (digest `34369a50fbdf7f3f`). The raw `rulesetDocumentOf(decl)` digest is recorded in a comment only: it is expected to move (the declaration's shape changes), as Vis Itineris's and Wherewithal's did.

## Files owned (the only file you may edit)
- `/home/jody/github/serene-pub-sdk/core-catalog/src/registry/rulesets.ts` — only the `freeformRuleset` declaration and its doc comment (and imports it needs). Keep every exported name in the file (`freeformThings`, `freeformConditions`, `freeformExits`, `freeformNotes`, `freeformRuleset`, …) exported and unchanged.

## Files readable
Anything. You may write throwaway scripts under `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/` named `pr10-0-w5-*`.

## Hard constraints (each is a stop-and-report: do not work around it)
- Never edit `sdk-tests/freeformSections.test.ts` or any other test. **If any pin in it moves, stop: restore nothing by hand-tuning the pin; report the pin, its before and after values, and every caller of the function it pins (`grep` in `sdk/src`, `core-catalog/src`, and the app `/home/jody/github/serene-pub/src`) so the supervisor can judge whether anything a person, session, plugin or stored row sees would change.** If a different but equivalent declaration keeps every pin, prefer it.
- Catalogue hash pins must not move: `sdk-tests/coreCatalog.test.ts` "the canonical document is unchanged", `sdk-tests/writes.test.ts`. If one moves, stop and report.
- The ids must not change: `core:ruleset/freeform@1`, `core:entry/freeform.things@1`, `core:entry/freeform.conditions@1`, the entry type ids `things`, `conditions`, `exits`, `notes`; which of them are entryable (things, conditions) must not change.
- No new or renamed published name; no change in `sdk/src/**`. Comments state the rule, never history (the existing "Was `core:ruleset/story@1`…" line may stay as it is). No other product names.

## Rules (quoted; they bind you)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." For this lane: workers never run `sdk:build` at all; never `npm run build`, never vite, never `npm install`.
- Never `prettier --write`. Never `kill -9`, never `pkill -f`; never touch a process you did not start. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.
- SDK tests only as: `cd /home/jody/github/serene-pub-sdk/sdk-tests && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx tsx --test --test-concurrency=2 <files> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pr10-0-w5-N.log 2>&1"` (another run may hold the lock; waits are normal; never bypass). Foreground `sleep` is blocked; to wait use `read -t N < <(tail -f /dev/null)`.
- No migration, table, setting, socket event.

## Done means
Freeform declared in sections; run green: `freeformSections.test.ts` plus the SDK baseline set listed in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pr10-0-sdk-files.txt` (21 files; baseline before this lane: 347 pass, 0 fail — report your count; `freeformSections.test.ts` adds 10). Also `cd /home/jody/github/serene-pub-sdk/core-catalog && npx tsc --noEmit -p .` (or the package's typecheck script if it has one; say which) clean for this file. Report (your final message): the new declaration (paste it), what each part is built from, the raw document digest after (for the record), test commands with real results and log paths, any pin that moved (with the evidence above), Noticed, not done.
