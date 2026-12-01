# BRIEF tc-1i-w3 — WK8A: an error toast on a phone lasts as long as a success toast — 2026-11-19

Worker of lane tc-1i (supervisor writes the report). App repo `/home/jody/github/serene-pub`. Return your report as your final message (you cannot save files in `plans/`).

## Goal

Owner ruling **WK8A** (2026-11-19, quote, do not reinterpret): *"On a phone, an error toast lasts as long as a success toast (about 3 seconds)".* The lane's correction rules the number: the rule is **"as long as a success toast"**, and success is 4000 ms today (`TOAST_DURATION_MS.success` in `src/lib/client/utils/toaster.ts`). So: at phone width an error toast's default duration is `TOAST_DURATION_MS.success`; at desk width it stays `TOAST_DURATION_MS.error` (8000 ms). Warning, success and info are unchanged at every width. A caller that names its own `duration` keeps it.

**Phone** means `!desktop.matches` from `src/lib/client/utils/breakpoint.svelte.ts` (the shell's one breakpoint answer, Tailwind `lg`, 64rem). Do not invent a second number or a second `matchMedia`. Read it **when the toast is made** (inside `timed`, or wherever the default is picked), not once at import of `toaster.ts`.

## What to build
1. `toaster.ts`: the error default reads `desktop.matches` when the toast is made: `TOAST_DURATION_MS.success` when it is false, `TOAST_DURATION_MS.error` when true. Applies to `toaster.error(...)` and to `toaster.create({ type: "error", ... })` alike (both go through `timed`). No new exported name unless unavoidable (stop and ask if one is needed). Update the module's doc comment so it states the rule (present tense, no history): errors and warnings 8s at desk width, an error on a phone as long as a success, success and info 4s.
2. `src/lib/client/utils/notify.ts`: its header bullet **Durations** (lines ~10–11) states the same rule in one line. Comment only.
3. `STYLE-GUIDE.md` §6.21 (~line 2342: "errors and warnings leave after 8s, success and info after 4s (`TOAST_DURATION_MS` in `toaster.ts`, …)"): state the two durations as a rule — at desk width errors and warnings leave after 8s, success and info after 4s; at phone width (below the shell's `lg` breakpoint) an error leaves as soon as a success does (4s). One sentence edit, nothing else in the section.
4. Test: a new file `src/lib/client/utils/toaster.test.ts`. Mock `@skeletonlabs/skeleton-svelte`'s `createToaster` the way `src/lib/client/utils/notify.test.ts` does (record what `create` receives). `breakpoint.svelte.ts` resolves `matchMedia` **at import** and answers `true` (desk) without `matchMedia`, so stub `window` / `window.matchMedia` (`vi.stubGlobal`) **before** importing, and use `vi.resetModules()` + dynamic `await import("./toaster")` per width. Cases: phone width (`matches: false`): `toaster.error` → 4000, `toaster.create({ type: "error" })` → 4000, `toaster.warning` → 8000, `toaster.success` → 4000, an explicit `duration` on an error is kept; desk width (`matches: true`): `toaster.error` → 8000. `vi.unstubAllGlobals()` after each.
   `notify.test.ts`'s existing "toaster defaults" test (desk: no `window` in the test environment) must pass unchanged.

Run (under the shared lock, paths first, never `-u`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/client/utils --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1i-w3-<n>.log 2>&1"`
Then typecheck once: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (under the same lock and scope; log to the scratchpad). If a test fails on a missing module right after another lane's `npm install`, wait a few minutes and rerun once before diagnosing.

## Files owned
- `src/lib/client/utils/toaster.ts`
- `src/lib/client/utils/toaster.test.ts` (new)
- `src/lib/client/utils/notify.ts` — the header's Durations bullet only
- `STYLE-GUIDE.md` — the one §6.21 sentence about durations only

## Files readable
`src/lib/client/utils/breakpoint.svelte.ts`, `src/lib/client/utils/notify.test.ts`, `vite.config.*` / `vitest` config.

## Out of scope (never build)
Changing warning, success or info durations; a per-view duration; a setting; any view calling the toaster; changing `breakpoint.svelte.ts`.

## Stop and ask (stop that part, say why in your report) when
A file outside **Files owned** must change; importing `breakpoint.svelte.ts` from `toaster.ts` breaks a test or SSR import elsewhere (say which); a new exported name is needed.

## Rules (quoted from CLAUDE.md, the lane's common rules and the guide)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore` in either repo. No git command that changes the index or working tree (no add, checkout, restore, stash, commit).
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (No `sdk:build` is needed in this task: do not run one. No npm, no app build.)
- **The Edit tool only** for changes to existing files: no `sed -i`, no `cat >>`, no python/node replace scripts, no whole-file rewrites of an existing file with Write. A new file may be created with Write.
- Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. Views never toast; the toaster stays the one place durations are decided.
- Never `kill -9` anything. Never pipe vitest into `head`.
- Comments state the rule, never the history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" in the narrative sense).
- Report: changed files, tests run with counts and log paths, any assumption, Noticed-not-done, any rule you broke.
