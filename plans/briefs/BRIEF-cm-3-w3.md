# BRIEF cm-3-w3 — Memory-write guard blind spots; one dead field — 2026-11-19

**Edit tool only.** No `sed -i`, no `cat >>`, no `tee`, no python/node scripted rewrites, no `prettier --write`, no heredoc into a repo file. Every change to a repo file is an Edit. The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build`.)

Repo `/home/jody/github/serene-pub`. Run no git command that changes the index or the working tree (no `git add`, `checkout`, `restore`, `stash`, `reset`). Never `kill -9`. No migration. Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts` forbids "no longer", "used to", "previously", "now" as history). Another worker (w4) edits `pipelines/runtime/*`, `utils/graphContextFormatter.ts`, `docs/pipelines.md` at the same time; lane `tc-1c-fix` edits `pipelines/boot/turnControlsPass*`, `registrySync.ts`, `turnControlsMapping*`: never touch those.

## Rules your work depends on (quoted)

- CLAUDE.md P2: *"A module owns its data and every write to it … Two writers of one thing is a bug."* Every write of the seven Memory columns of `character_versions` goes through `src/lib/server/characters/versions.ts`; `versionsWriter.guard.test.ts` fails on any other (its ALLOWED list is empty).
- Lane brief item 4: *"Guard blind spots (`characters/guardScan.ts`, `versionsWriter.guard.test.ts`): raw SQL text containing `UPDATE character_versions` that sets a Memory column; a computed key in `.set({ [x]: v })` on that table is treated as opaque (fails unless allowed); an update chain held in a variable resolves its table or is treated as opaque. A positive control for each (a fixture string the scanner must flag). No production file should need an allow-list entry; if one does, stop and report it."*
- Lane brief item 5: *"Remove the dead `StoryTimeReading.timeline?` (`pipelines/prompt/assemble.ts` ~259) and whatever only fed it."* The producer, `session_cast`'s `storyTime.timeline`, has other readers (`sessions/sessionSettings.timeline.int.test.ts`, `host.sessionCast.storyTime.int.test.ts`, session settings) — it stays; only the type field and its doc line go.

## Build

1. **`characters/guardScan.ts`** (keep every existing field and behaviour; `frozenColumns.guard.test.ts` must stay green):
   a. **Raw SQL updates.** `ScanResult` gains `sqlUpdates: (ScanHit & { columns: string[] })[]`: a string literal, no-substitution template, or a whole template expression (tagged `sql\`…\`` included — scan its full text, head + spans, so `UPDATE` and `SET` in different template parts are seen) containing `UPDATE [public.]character_versions` (or another guarded table, same regex style as the `insert into` one); `columns` lists every snake identifier in that text that matches `[a-z_]+` after `set` up to `where`/end — or simply every snake word of the text; keep it simple and say which in the field's doc comment. The test maps snake names to the Memory keys with the existing `snake()` helper.
   b. **Computed keys.** In the `.set(arg)` branch, an object literal with any computed property name (`{ [x]: v }`), method, or accessor is an `opaqueSets` hit too (the field's doc comment gains the clause).
   c. **Update chain held in a variable.** `chainTable` follows a receiver that is an identifier bound by a local `const`/`let` declaration (pass 2's `decls`) to that declaration's initializer and keeps walking (bounded, cycle-safe). If the walk then finds `.update(<guarded table ref>)`, that is the table (writes and opaque rules apply as for a direct chain). If it finds `.update(<x>)` whose `x` resolves to no table the scan knows (not a guarded ref, not `ns.<other>` on a schema namespace, not a named schema import), record an `opaqueSets` hit with table `characterVersions` (a table the scan cannot see could be this one). A `.set()` whose receiver identifier has no such declaration (a parameter, a store) is ignored as today.
2. **`characters/versionsWriter.guard.test.ts`**: the Memory-columns test also fails on (a) a `sqlUpdates` hit on `characterVersions` whose columns include a Memory column (snake of a `MEMORY_COLUMN_KEYS` key) outside `versions.ts`; (b) and (c) arrive as `opaqueSets` / `columns` hits the test already reads. Positive controls in the existing style (fixture strings through `scanSource`): `db.execute(sql\`UPDATE character_versions SET remembers_as_of_year = ${y} WHERE id = ${id}\`)` is found; `"update character_versions set nothing_before_day = 1"` is found; `tx.update(schema.characterVersions).set({ [k]: v })` is found; `const q = tx.update(schema.characterVersions); await q.set({ remembersAsOfYear: 1 })` is found as a Memory column write; `const q = tx.update(tableOf(x)); await q.set({ a: 1 })` is found as opaque; and negatives: `UPDATE character_versions SET name = 'x'` is not a Memory hit, `map.set(k, v)` / `store.set(v)` with no update chain are not hits. The ALLOWED list stays empty; header comment gains one sentence naming the three cases.
   Run the guard over the real tree: if any production file is found, **stop and report it** (file:line), do not allow-list it.
3. **`pipelines/prompt/assemble.ts`**: remove `timeline?: boolean` and its doc line from `StoryTimeReading`. Nothing else.

## Tests

```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/characters src/lib/server/pipelines/prompt src/lib/shared/conformance > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w3-<n>.log 2>&1"
```

(always at least one path; never pipe vitest into `head`). Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cm-3-w3-tsc.log 2>&1` (report errors in your files only). `npx prettier --check` each file you touched, and say whether each was already failing before your edit (check with `git show :<path> | npx prettier --check --stdin-filepath <path>`).

## Files owned (edit only these)

`src/lib/server/characters/guardScan.ts`, `src/lib/server/characters/versionsWriter.guard.test.ts`, `src/lib/server/pipelines/prompt/assemble.ts` (the one field).

## Stop and report (do not decide) when

A production file is found by the extended guard; a name other than `sqlUpdates` seems needed; another file must change; an existing test must be loosened.

## Report (final message, under 300 words)

Changed files; fields added; the positive and negative controls; tests with pass counts and log paths; tsc for your files; prettier before/after; anything noticed and not done; any rule broken.
