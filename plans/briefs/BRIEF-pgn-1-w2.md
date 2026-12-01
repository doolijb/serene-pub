# BRIEF pgn-1-w2 — words, docs, the canon row and the lorebook-duplicate finding — 2026-11-19

Worker brief. Supervisor: lane pgn-1. App repo `/home/jody/github/serene-pub`. Return your report as your final message (you cannot save files in `plans/`).

## Goal

Four small, exact edits around a server change another worker is making in parallel (a genre copied on this pub gets one set of registrations; copies made with "the create pipeline only" keep using the source genre's pipelines for everything else). Do not touch any server code.

## Owner ruling (quote, do not reinterpret)
PGN1 (2026-11-19): "The copy's own pipelines are the truth; anything not copied keeps using the source's pipeline".

## Build — the texts are fixed by the supervisor; type them exactly

### A. The copy form's second choice — `src/lib/client/admin/sections/session-genres/NewPage.svelte` ~295
Replace the sub-line `Every other event is yours to bind.` with:
`Everything else keeps using {fromName}'s pipelines.`
(`fromName` is the variable the first choice already uses at ~280.) Nothing else in the file changes. This copy is ★ provisional (awaiting the owner).

### B. `docs/genres.md` — section "Making a genre of your own" (~79)
In the paragraph that begins `**Admin › Genres › Add genre** makes a genre in the app.`, replace its last sentence

`The copy publishes the pipelines under your slug with the genre rewritten, registers them in the new genre's defaults with a default preset, carries the genre's layout across, and the genre is playable at once.`

with

`The copy publishes the pipelines it copies under your slug with the genre rewritten, gives the new genre a default preset, carries the genre's layout across, and the genre is playable at once.`

and insert this new paragraph directly after that paragraph (blank line before and after):

`What a copy runs is decided when it is made, one pipeline for each job. With **Everything**, it runs its own copies of every pipeline the source genre runs: editing one of them changes your genre and nothing else. With **The create pipeline only**, it runs its own create pipeline and keeps using the source genre's pipelines for everything else (its reply, answer form, turn orders, routines and actions), so a change to one of those pipelines reaches both genres. Either way, what a plugin adds to the source genre, such as a plugin's turn order, is not part of the copy.`

Nothing else in the file changes.

### C. `NOMENCLATURE.md`
1. The **pub genre** row (the table row at ~2980 that starts `| _(new)_ — a genre existed only as code; nothing in the app could make one | **pub genre** 🚧`). In its middle cell, directly after the sentence ending `a registry entry re-made at boot from \`derived_from_spec_version_id\`.`, insert:

` **Registrations** (lane pgn-1, owner PGN1 2026-11-19): one set, origin \`pub\` at the genre's scope, written by \`createPubGenre\` when the genre is made — each registration the source genre holds, on the copy of its pipeline where one was copied and on the source's pipeline where not; a plugin's \`package:\` rows on the source are not copied. The registrations projection writes no row of origin \`genre\` for it: \`isPubGenre\` (the registry of pub genres) is the one place that says a genre is pub-made. A copy made before 2026-11-19 is settled once at boot by \`registerPubGenres\` (boot marker **\`pub-genre-registrations\`**). Owns those rows; does not own an administrator's genre-scope value changes (\`admin:\` rows, \`genreValues.ts\`) nor its presets' or sessions' rows.`

(Keep the backticks as code spans in the file — the backslashes above are only this brief's escaping.)

2. Append one line at the very end of the file (after the last `- **2026-11-19 (lane tq-3 …` bullet, line ~4494), as its own bullet in the same style as the bullets above it:

`- **2026-11-19 (lane pgn-1 — a genre copied on this pub has one set of registrations; owner PGN1 "The copy's own pipelines are the truth; anything not copied keeps using the source's pipeline"; no migration, no setting, event or socket event).** *new* \`isPubGenre\` (\`pipelines/entities/pubGenres.ts\`: the registry of pub genres, which the registrations projection reads so it writes no \`genre\`-origin row for one); the boot marker key **\`pub-genre-registrations\`** (the one-time settling of a pub genre's registrations in \`registerPubGenres\`); \`pluginOwnerSlugRefusal\` (one owner-slug refusal for a genre copy and a pipeline fork: *'‹owner›' is an installed plugin's name — a pipeline made here needs an owner name no plugin uses.*). *changed* the **pub genre** row states its registrations. 🚧 the copy form's second choice reads *The create pipeline only — Everything else keeps using ‹source›'s pipelines.* (provisional copy). Nothing renamed or retired.`

Before writing, grep `src`, `../serene-pub-sdk` and `src/lib/server/db/schema.ts` for `isPubGenre`, `pub-genre-registrations` and `pluginOwnerSlugRefusal`: the only hits allowed are in `src/lib/server/pipelines/entities/pubGenres.ts`, `src/lib/server/pipelines/registrations/project.ts`, `src/lib/server/sockets/pipelineDrafts.ts` and their tests (the other worker is adding them). Any other hit: stop and report it.

### D. The lorebook-duplicate finding — a new test, no code change
The supervisor found: `duplicateLorebookRows` (`src/lib/server/utils/lorebookDuplicate.ts` ~72–101) copies `extraJson` whole (stripping only the timeline mark), so a provided lorebook's `extraJson.provided` mark travels onto the copy — but the copy gets a fresh `uuid`, and every reader of the mark (`markedBook` and `liveProvidedBookSql` in `src/lib/server/plugins/providedMarks.ts` ~103 and ~328) requires `mark.uuid === row.uuid`. So a copy never reads as provided. Pin that in a new test file `src/lib/server/utils/lorebookDuplicate.providedMark.int.test.ts`:
- a lorebook whose `extraJson.provided = { plugin: "core", slug: <x>, version: "1", uuid: <the row's own uuid> }` reads as live provided (`liveProvidedBookSql()` selected for that row is true);
- `duplicateLorebookRows(tx, sourceId, userId, name)` inside `db.transaction(async (tx) => …)` (only `tx` inside);
- the copy's uuid differs, `liveProvidedBookSql()` is false for it and `markedBook(copy.extraJson, copy.uuid)` is null; the source still reads as provided.
Copy the DB/test harness from an existing int test that calls `duplicateLorebookRows` (e.g. `src/lib/server/lorebooks/timelinePass.int.test.ts` or `src/lib/server/plugins/providedBooks.int.test.ts`); use the smallest one that works. Header comment: what the test claims, as a rule.

## Files owned (the only files you may edit or create)
- `src/lib/client/admin/sections/session-genres/NewPage.svelte` (one line)
- `docs/genres.md`
- `NOMENCLATURE.md` (the two edits above only)
- `src/lib/server/utils/lorebookDuplicate.providedMark.int.test.ts` (new)

## Out of scope
Every other file. No server code change. `lorebookDuplicate.ts` is NOT changed.

## Tests
Run, under the lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/utils/lorebookDuplicate.providedMark.int.test.ts src/lib/client/admin/sections/session-genres --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pgn-1-w2-<n>.log 2>&1"`
Also `npx prettier --check` on the Svelte file and the new test file (never `--write`).

## Stop and ask (in your report) when
A text above cannot be placed exactly; a grep finds a collision; a file outside Files owned must change.

## Rules (quoted from the lane's rules)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs no `sdk:build` at all.)
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`. No git command that changes the index or working tree. Much staged work from other lanes is in the tree: leave it.
- No app build, no npm; never start, stop or signal any server. Never `kill -9`.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). No other product's name in any file. It is a session, never a chat.
- Read NOMENCLATURE by line range only (it is large); never load it whole.
- Never pipe vitest into `head`. Logs go in the scratchpad directory, never in the repo.

## Report (final message)
Changed files with the exact lines changed; grep results; tests run with counts and log path; anything you could not place; Noticed, not done.
