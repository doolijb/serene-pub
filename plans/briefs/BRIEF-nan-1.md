# BRIEF nan-1 — the server refuses a route id that is not a number — 2026-11-26

One `lane-worker`. A CHECK with a test, not a feature. Edit-tool edits only; never `git` anything but `diff`/`status`; never `npm run build`, `npm run sdk:build`, vite; never read or write `~/.local/share/SerenePub`; never `prettier --write`; never `pkill -f`; never `kill -9`.

## Why
Several pages read `Number(params.id)` from the address and send it in a socket event without checking it (found 2026-11-21, report only). A non-numeric address gives `NaN`, which Socket.IO's JSON sends as `null`. Nobody has checked what the server does with `id: null` (or `NaN`, or a string, when a handler is called directly). "Probably harmless" is untested, and one of the events deletes.

Known senders (verify each still exists; add any other `Number(params.…)` reader under `src/routes/**` or `src/lib/client/**` that reaches an emit unguarded):
- `src/routes/document-view/settings/users/[id]/edit/+page.svelte` → `users:delete`, and whatever get/update events it sends
- `src/routes/document-view/sessions/[id]/edit/+page.svelte` → `sessions:get`
- `src/routes/document-view/characters/[id]/edit/+page.svelte`, `…/view/+page.svelte` → `characters:get`
- `src/routes/document-view/connections/[id]/edit/+page.svelte` → its emits
- `src/routes/document-view/sessions/[id]/+page.svelte` → `fireTurn` (unguarded at ~288)
- admin `completion-templates/IdPage.svelte` → `completionTemplates:get`
- admin `context-templates/IdPage.svelte`, `variable-layouts/LayoutPage.svelte` (not examined before: examine)

## Do
1. **List** every event those pages can send with a bad id (event name, the page file:line, the server handler file:line).
2. **For each handler, read it and say** what happens with `id` = `null`, `NaN`, `undefined`, and a non-numeric string: refused with which sentence, or matched nothing, or (the thing we are looking for) acted on some row, wrote anything, deleted anything, or threw an unhandled error that reaches the log as a crash. Pay attention to: Drizzle `eq(col, null)` / `eq(col, undefined)` (does the query builder drop the condition and match EVERY row?), `findFirst` with an undefined filter, `delete … where` with an undefined condition, and any shared dispatch-level validation in `src/lib/server/sockets/` that runs before a handler.
3. **One test file** (new, beside an existing sockets test; name it by the neighbours' pattern) that calls each listed handler with each bad id as an admin and as the owner where that matters, on a test database holding at least two users / sessions / characters, and asserts: the reply is a refusal or an empty/not-found result, and **no row was changed or deleted** (count rows before and after). A handler that fails this is a FINDING: leave its assertion in the test as `it.fails` or `it.todo` with the finding in its title, and report it; do NOT fix server handlers (not asked; the fix is a proposal ★ in your report with the smallest change you would make and where: one shared guard vs per handler).
4. Do not change any page. Do not add client guards.

## Files owned
The one new test file. Nothing else.

## Checks (FOREGROUND; wait; report real output)
- Tests only in this form, never `-u`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <your test file> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nan-1-N.log 2>&1"`
  (another task uses the same lock: a wait of many minutes before your run starts is normal; do not bypass the lock.)
- `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nan-1-tsc.log 2>&1`

## Report (final message; you cannot write report files)
The table (event → sender file:line → handler file:line → what each bad id does → verdict); findings first, each with the proposed smallest fix ★; the test summary and log paths; what was not examined.
