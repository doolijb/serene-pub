# BRIEF rg-1f-a-fix — four findings from the rg-1f-a scope review — 2026-11-20

One worker. SDK repo (`/home/jody/github/serene-pub-sdk`) and app repo. Read `plans/briefs/BRIEF-r4-common.md`, `plans/REPORT-rg-1f-a-2026-11-20.md` (Scope review).

1. **A note always shows.** `core-catalog/components/shared/routine-log/routineLog.ts` ~97–100: with Show skipped off the list keeps ran, failed, stopped **and remarked** lines; the comment states the rule (skipped and paused lines follow Show skipped; a note always shows). `sdk-tests/coreRoutineLog.test.ts`: the `quiet` assertion expects the note present with Show skipped off.
2. **INTEGRATING.md §1i** (~1477): remove the bold lead-in "**State a step applies itself is not ordered.**"; the RGN5 sentence stays as it is.
3. **The chip:** `src/lib/client/components/pipelines/inspector/RunInspector.svelte` ~312–316: the chip reads `routine note` (as its neighbours "routine skipped", "routine paused"); update its test if one pins "Note". The shipped component's fallback word **Note** (a note with no sentence) stays.
4. **NOMENCLATURE.md:** the line ~4505 that says `remarked` awaits the owner states the ruling instead (owner RGN3, 2026-11-20: the third kind of `RoutineLogEntryV1.kind`, a note); the *routine log* row gains the kind in one clause (a note: its sentence, always shown, never a run or a refusal) and the inspector chip `routine note`; one §25 line dated 2026-11-20.

Then, because item 1 is in the SDK: check `pgrep -af vite` and any `node build/index.js`, and each hit's `readlink /proc/<pid>/cwd` — a process whose cwd is `/home/jody/github/serene-pub` blocks (stop and report "blocked on the dev server"); a process outside the repo does not block and is never touched. Then under the lock, from the app root: `npm run sdk:build`, then `npm run sdk:test` (standing failures: three — derive-don't-spell ×2, the `your-first-plugin.md` vocabulary check), then `npx vitest run src/lib/client/components/pipelines src/lib/shared/conformance --maxWorkers=3`. The lock form for each command:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "<command> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1f-a-fix-<n>.log 2>&1"`.

Rules: Edit tool only for existing files (no `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`); no git that changes index or tree in either repo (never `checkout`/`restore`/`stash`); never npm at the SDK root; no app build; no migration. Comments state the rule, never the history (no "no longer", "used to", "now"). Anything else: stop and report.

Report under 200 words: each change (file:line), the three run totals with log paths.
