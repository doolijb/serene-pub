# BRIEF ap-5-w7 — the plugin's page shows what an update removed; docs and the vocabulary row say the new rule — 2026-11-20

Supervisor: lane ap-5 (`plans/briefs/BRIEF-ap-5.md`). App repo only: `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (why) — owner rulings, quoted
- AP6 (2026-11-18): "Remove both: the lorebook becomes exactly what the source ships".
- AP8 (2026-11-18): "Before deleting, copy each row a session points at into that session's notes".
- Standing: branches, presences and scenes captured from play are never deleted or replaced by an update; a session's notes have no name.

Built (read, don't edit): `src/lib/server/plugins/providedBooks.ts` — at a plugin update of a changed file, entries and cast members the file no longer ships (and ones added by hand) are removed; before that, for each session that names one (a seat, a held change, a pack item or place, a notes link, a notes scene's cast, an overlay, a redline…), exactly those rows are copied into that session's notes (`lorebooks/copyNamedRows.ts`) and everything it holds points at the copies; a seat on a removed member stays in play from the notes, card-less; a row a session's play inside the plugin's lorebook hangs on (a captured scene, its cast line, a presence, a tie, an amendment, a version or a stat value on a session's line) is kept and listed in the sync's problems; an entry play wrote (with a source message) is left. `providedBooksOf` fills `Sockets.Plugins.ProvidedBook.removed?: string` (`src/lib/shared/sockets/types.ts`, already added) with the sentence built by `removedSentence` in `providedBooks.ts`, e.g. *This update removed 3 entries and 1 cast member the plugin no longer ships. 4 of them were in use, so they were copied into the notes of 2 sessions.*

## Files owned
- `src/lib/client/admin/sections/plugins/IdPage.svelte` — show `b.removed` for each provided book.
- `src/lib/client/admin/sections/plugins/providedBooks.dom.test.svelte.ts` — a case: a provided book with `removed` shows the sentence; one without shows none.
- `src/lib/server/sockets/plugins.ts` — only if the page's data does not already carry `removed` through `providedBooksOf` (check ~186–190; if it does, leave the file alone and say so).
- `docs/plugins.md` (the provided-lorebooks paragraph ~54), `docs/lorebooks.md` (~356: replace "entries and cast members the copy dropped are left alone" with the new rule), `docs/sessions.md` (one short paragraph where it fits best — a session that reads a plugin's lorebook: what happens to its seats and notes at an update; find the right section, e.g. near "Catching up on an older session" or "Session data").
- `NOMENCLATURE.md` — **only** the **provided lorebook** row (~432): replace the sentence "Entries and cast members the file dropped, ties, exits and scenes are still left alone (★ open: deleting them would cascade into sessions' notes)." with the built rule (one or two sentences: removed, copied first into each naming session's notes via `copyNamedRows` (`namesOf`, `sessionsNaming`), seat moves to the card-less copy, play's rows inside it keep what they hang on, play-written entries left, `ProvidedSyncReport.removed` / `.copied`, `plugins.provided.removed`, `ProvidedBook.removed`); and **one new line at the end of §25 Change ledger** (lane ap-5, 2026-11-20, owner AP6 + AP8; *new* `copyNamedRows` · `namesOf` · `sessionsNaming` · `CopyOptions.only` · `moveSessionLoreRefs` · `repointHeldAmendments` · `repointRedlines` · `FoldContext.subset`; *changed* `ProvidedSyncReport` (`goneUpstream` → `removed`, `copied`), `ProvidedBook.removed`, `plugins.provided.removed`; the sentence; no migration; 🚧 copy provisional). Another lane edits other rows of NOMENCLATURE and docs at the same time: **exact Edit-tool edits to these places only**; re-read the lines right before each edit.

## Rules you need (quoted)
- NOMENCLATURE §1 / §24: one word, one meaning; qualify, never the bare noun; mark 🚧 provisional vocabulary. Read §24 before writing the row. It is a **session**, never a *chat*; a session's **notes** have no name (never call them "the session's lorebook" in user-facing docs).
- STYLE-GUIDE: read the copy and a11y rules (grep `STYLE-GUIDE.md` for "copy" / "Copy" headings) and follow the page's existing pattern for `b.why` (`text-surface-600-400 text-xs`); the sentence is information, not an error; no toast (views never toast). Absent, never disabled: no sentence when `removed` is absent.
- Docs describe behaviour for a person (administrator / session owner), plainly; mark new behaviour 🚧 as the neighbouring sentences do. No other product's name.

## Out of scope
Every other file and every other row/section. The server logic. Anything else: **Noticed, not done**.

## Stop and ask (in the report, and stop that part) when
a new word a person reads beyond the given sentence is needed in the UI, or a file outside Files owned must change.

## Rules (verbatim from the lane; each has cost data or hours)
- Edit tool only for existing files (exact string replacements). No scripted rewrites (no sed -i, python, node scripts, `cat >>`), no `prettier --write`, never pipe prettier output into a file. Check format with `npx prettier --check <file>`.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)
- No git command that changes the index or the tree. No build, no npm install, no migration.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now" in code comments (the docs' prose may say "no longer ships" — it is the sentence). Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w7-<n>.log 2>&1"`
- svelte-check: `cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npm run check > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w7-check.log 2>&1"` — report errors in your files; others belong to other lanes.

## Done means
`providedBooks.dom.test.svelte.ts` green; `npm run check` 0 errors in your files; docs and the row edited.

## Report (your final message, under 400 words)
Changed files; every sentence a person reads that you wrote (docs sentences in short; UI); tests with log paths and counts; check result; Noticed, not done; any rule you broke.
