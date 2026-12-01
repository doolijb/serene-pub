# BRIEF ro1-tq9 — two ruled wordings — 2026-11-20

One worker. App repo. Read `plans/briefs/BRIEF-r4-common.md`. Rulings (owner, 2026-11-20; quote, do not reinterpret):

- **RO1:** one neutral sentence for both causes: "This session is read-only: its genre is not available (not installed, or switched off). Messages are safe to read; new turns resume when the genre is available again."
- **TQ9:** "No heading: they are the genre's own turn orders, like any genre's. "Made on this pub" is only for pipelines made here". (A full copy of a genre also shows no heading, since they are that genre's own.)

## RO1
`src/lib/server/pipelines/entities/sessionGenres.ts` ~720: the `reason` string becomes the ruled sentence exactly. Find every other place the old sentence or its halves ("its genre is not installed", "when the genre is installed again") appear — `src`, `docs/`, NOMENCLATURE, tests — and bring each to the ruled words (docs keep their own surrounding prose). Tests assert the ruled sentence. No SDK change.

## TQ9
`src/lib/server/pipelines/registrations/resolve.ts` ~120–129 (`turnOrderOptionBringerOf`): a turn order option that comes from the session's genre is brought `by: "genre"` whatever that genre's origin, a genre made on this pub included; `by: "pub"` stays only for an administrator's preset rows (`ADMIN_PRESET_ORIGINS`). `src/lib/server/sessions/settingsForm.ts` ~262: the heading constant's comment states the rule (an administrator's preset rows only). Update the tests that pin the old grouping (find them: `turnOrderOptionBringerOf`, "Made on this pub" under `src/lib/server`), add one: a session on a genre made on this pub (copied with the create pipeline only) lists its turn orders with no heading. `docs/sessions.md` / `docs/genres.md` and the NOMENCLATURE row that state the heading rule: bring to the ruling; one §25 line. Do not touch `src/lib/client/admin/sections/rulesets/IdPage.svelte` (a different "Made on this pub").

## Rules
Edit tool only for existing files (no `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`); no git that changes index or tree; no build, no npm install, no migration. Comments state the rule, never the history (no "no longer", "used to", "now"). Anything outside these files and the docs named: stop and report. Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/pipelines/entities src/lib/server/pipelines/registrations src/lib/server/sessions src/lib/shared/conformance --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ro1-tq9.log 2>&1"`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — run it for real and paste the output.

Standing failures in those paths (not yours): none expected; if a test fails that your change cannot explain, re-run it alone once and report.

Done: tsc 0, that run green. Report under 250 words: every place changed (file:line), totals with the log path, anything found and not changed.
