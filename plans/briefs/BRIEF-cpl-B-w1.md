# BRIEF cpl-B-w1 — SDK part: remove `turnSeatChanges` (2026-11-20)

Supervisor: lane cpl-B. You are a `lane-worker`. Edit only the files below, with the Edit tool (Write only for the one test file you rewrite whole). Re-read each file's lines right before editing: another lane finished in this SDK today and its edits are unstaged; keep them.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'.
(You run no `sdk:build` and no tests in this part: the supervisor builds and runs `sdk:test` after you. No git command that changes index or tree; no `git checkout`/`restore`; no `sed -i`, no `prettier --write`; never `kill -9`.)

## Goal
Owner ruling CP7 (2026-11-20), quoted: "Remove the seat-change flag with its cadence; keep the AI-answers-a-form flag as a genre's opt-in". Remove the genre opt-in `shape.turnSeatChanges`, the payload/cause field `turnSeatChanges` and the published type `TurnSeatChange`. **Do not touch `forms.modelAnswers`, `castFromLorebook`, or anything named `seatChanges` (Dungeon Crawler plans, unrelated).**

## Edits (SDK root `/home/jody/github/serene-pub-sdk`; find by name, lines move)
1. `sdk/src/descriptors.ts` ~1059–1067: delete the JSDoc block "🚧 **Seat changes on each turn** …" and the field `turnSeatChanges?: boolean`.
2. `sdk/src/genres.ts` ~1210–1213: delete the comment "🚧 Seat changes on each turn …" and the non-boolean refusal (`if (props.shape?.turnSeatChanges !== undefined && …) throw …`).
3. `sdk/src/genres.ts` `genreWarnings` (~1064): add one warning when the declaration's shape still carries the key (any value, `true`, `false` or anything else — presence is what counts):
   ```ts
   if (decl.shape && Object.prototype.hasOwnProperty.call(decl.shape, 'turnSeatChanges'))
   	out.push(`genre '${decl.id}': \`turnSeatChanges\` has no effect and can be removed.`)
   ```
   (Read the key through a cast such as `decl.shape as Record<string, unknown>` if TS needs it.) Add one sentence to `genreWarnings`' JSDoc stating the rule, e.g. "A shape that still carries `turnSeatChanges` is warned: the key has no effect." Comments state the rule, never history: never "no longer", "used to", "previously", "now", "removed in".
   Never refuse or throw for this key: a stored or plugin-supplied genre that carries it must still build and load.
4. `sdk/src/events.ts` ~1500–1501: delete the field `turnSeatChanges?: TurnSeatChange[]` and its doc line. ~1514–1534: delete the whole `TurnSeatChange` interface and its JSDoc block. Leave everything else in those blocks.
5. `sdk/src/cadences.ts` ~62: delete `type TurnSeatChange,` from the `./events.js` import; ~1496–1497: delete the field `turnSeatChanges?: readonly TurnSeatChange[]` and its doc line on `RoutineCause`.
6. `sdk/src/index.ts`: nothing to change (it re-exports `./events.js` with `export *`); confirm no explicit `TurnSeatChange` remains anywhere: `grep -rn "TurnSeatChange\|turnSeatChanges" sdk/src core-catalog/src cli conformance contracts controls --include=*.ts` must print only your new warning line in `genres.ts`.
7. `INTEGRATING.md` ~1443–1449: delete the paragraph that starts "🚧 A genre that declares `shape.turnSeatChanges: true` gets `turnSeatChanges` …" through "… never loses a turn's list." (seven lines; the paragraph before and "🚧 The scene summaries routine …" after stay). ~1621–1622: the bullet becomes exactly `- **Seat changes.** A bench or bring-back is a \`cast-changed\` event.` (drop "and, for a genre declaring `turnSeatChanges: true`, a `TurnSeatChange` with `change: 'enabled'`").
8. `guides/genres-presets-and-routines.md` ~236–254: delete the whole section `### A pass over the seats that changed`, its paragraph, the `<!-- prelude: … -->` comment and its ```ts fence, up to (not including) `### Allow stacking`. Keep one blank line between the section before and `### Allow stacking`.
9. `sdk-tests/genreSeatChanges.test.ts`: rewrite whole (Write) as the test of the leftover key. Keep its runner style (`node:test`, `node:assert/strict`, the `base(shape)` helper cast `as any`). Header comment: "A genre shape that still carries `turnSeatChanges` builds and loads; `genreWarnings` names the key once (owner CP7 2026-11-20)." Cases:
   - `genre('test.seats:genre/on', base({ turnSeatChanges: true }))`, the same with `false`, and with `'yes'` each build without throwing.
   - For each, `genreWarnings(g)` contains exactly one line equal to ``genre '<id>': `turnSeatChanges` has no effect and can be removed.`` (filter with `.filter((l) => l.includes('turnSeatChanges'))`, assert `deepEqual` to the one string).
   - The same on a raw declaration object (the shape a stored manifest carries): `genreWarnings({ id: 'test.seats:genre/raw', shape: { turnSeatChanges: true } } as any)`.
   - A genre without the key (`base({})`) has no line naming `turnSeatChanges`.
   Import only names that exist: `genre`, `genreWarnings` from `@serene-pub/sdk`. No `TurnSeatChange`, `RoutineCause` or `SessionChangePayload` imports.

## Files owned
The nine sites above, nothing else. If anything else names `turnSeatChanges` / `TurnSeatChange`, stop and report it (do not edit).

## Done means
- The grep in 6 shows only the warning line; `grep -n "turnSeatChanges\|TurnSeatChange" INTEGRATING.md guides/*.md` prints nothing.
- `cd /home/jody/github/serene-pub-sdk/sdk && npx tsc --noEmit -p .` (if `sdk/tsconfig.json` exists; otherwise say so) shows no error in your files — report any error it prints, with file:line.
- `npx prettier --check` on each edited `.ts` file: report the result (do not fix pre-existing formatting outside your lines).

## Report (in your final message, under 300 words)
Each edit with file:line before/after, the grep outputs, the tsc and prettier results, anything you could not do.
