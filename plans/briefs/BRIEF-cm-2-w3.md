# BRIEF cm-2-w3 — "From the beginning" can hold a Memory — 2026-11-19

**Edit tool only.** No `sed -i`, no `cat >>`, no `tee`, no python/node scripted rewrites, no `prettier --write`, no heredoc into a repo file. Every change to a repo file is an Edit (or Write for a brand-new file). The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`.)

Repo `/home/jody/github/serene-pub`. Run no git command that changes the index or the working tree. Never `kill -9`. No migration; the check constraint `character_versions_memory_check` is not changed. Inside `db.transaction` only `tx`. Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" as history). Views never toast. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `$state(new Set())` is not reactive: use `SvelteSet`/`SvelteMap`. Lane `tc-1c` edits `pipelines/boot/`, `pipelines/registrations/`, `seed.ts`, `registrySync.ts`, `sessions/presetEditor*`: never touch those.

## What "From the beginning" is (checked by the supervisor)

The rail's first entry (`client/lorebooks/cast/castVersions.ts` 76–90, `kind: "beginning"`, `versionId = storedRow.baseVersionId`) is the member's **base cast version**: a `character_versions` row with `cast_member_id` set, undated, main, no life point, no source session (`isBaseVersion`, `characters/versions.ts`). It is not a card version, so the check constraint (no Memory on a card version) allows a Memory on it. The read already applies it: `membersAsRead` takes the Memory of the version in force, which is the base when no dated version is. Merge undo already restores a base's Memory.

## The rule (lane brief item 5)

*"Accept a Memory-only save of the base version in `amendments:update` (nothing else about a base version becomes writable), send the base's Memory on the members reply, and show the fold on it."* No new user-visible sentence: the fold's existing labels, help sentences and refusals are reused as they are.

## Build

1. **Server, `sockets/amendments.ts`.** `castChangeInBook(h, id, lorebookId)` refuses a base version (`isBaseVersion(row)` → *"That amendment is not in this lorebook."*). Give it an option that lets the base through, and pass it from `updateAmendment` (~1910) **only** when the request is Memory-only: `params.memory` present, `params.fields === undefined`, and `params.year`, `params.month`, `params.day` all `undefined`. Every other call (the delete at ~2165, any non-Memory update) refuses the base exactly as today. `editCastVersion` already refuses a re-date of the base and accepts a Memory-only edit; `checkedMemory` validates as today. After a successful save **on the base version**, also call `relistBindings(socket, params.lorebookId, emitToUser)` (exported by `sockets/lorebooks.ts`) so the members reply carries the new base Memory; a save on any other version emits exactly what it emits today.
2. **Members reply, `sockets/lorebooks.ts` `castMemberRowsOf`** (~1569–1730, both the `!shown` branch and the main branch): each row gains `baseMemory: castMemoryOf(base)` when the member has a base, else `null` (import `castMemoryOf` from `$lib/shared/lorebooks/castMemory`; the base row is already loaded — no statement is added). `shared/sockets/types.ts` `CastRowVersion` gains `baseMemory?: CastMemory | null` with a 🚧 doc line in the style of its neighbours (*"The member's base version's Memory (empty by default): what From the beginning's Memory fold shows. Null when the member has none."*). Add the same optional field to the client type in `client/lorebooks/castPool.ts` beside `baseVersionId`.
3. **The fold, `client/lorebooks/CastWorkspace.svelte`** (~2637–2662): show `CastMemory` also when the version shown is From the beginning with a base (`castSelected.kind === "beginning" && castSelected.versionId != null`), with `memory={storedRow.baseMemory ?? EMPTY_MEMORY}`, the same `inForce`, `readOnly`, `lines`, `presentOf`, `calendar`, and `onSave` sending `id: castSelected.versionId` (the base id). Every other condition on the fold stays (advanced controls on; the timeline-off and provided-lorebook rules are unchanged). Keep it one `<CastMemory>` element if that stays readable (compute the memory and the show-condition in `$derived`s), rather than a second copy of the block.
4. **Fixture**: `client/lorebooks/CastWorkspaceFixture.svelte` gives the member a `baseMemory` where the tests need one.

## Tests

- `client/lorebooks/time/castMemory.dom.test.svelte.ts`: replace *"absent on From the beginning, which has no Memory to save"* with: on From the beginning, the fold shows the base's Memory, and Save sends `amendments:update` with the **base id** and only `memory`; a member with no base (`baseVersionId: null`) shows no fold there. Keep every other test.
- `sockets/amendments.castMemory.int.test.ts`: a Memory-only save on the base version is stored (and `membersAsRead` at a reading with no dated version carries it); the same request with `fields`, or with a `year`, on the base is refused with *"That amendment is not in this lorebook."*; the members reply (`lorebooks:bindingList` / `buildLorebookBindingList`) carries `baseMemory`; a Memory on a card version is still refused by the constraint path as today (no change).

Run under the shared lock (always at least one path; never pipe vitest into `head`):

```
S=/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad
cd /home/jody/github/serene-pub && flock $S/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/sockets/amendments.castMemory.int.test.ts src/lib/client/lorebooks src/lib/server/sockets/lorebooks.roundTrip.int.test.ts > $S/cm-2-w3-<n>.log 2>&1"
```

Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > $S/cm-2-w3-tsc.log 2>&1`, and `NODE_OPTIONS=--max-old-space-size=10240 npm run check > $S/cm-2-w3-check.log 2>&1` (report errors in your files). `npx prettier --check` each file you touched.

## Files owned (edit only these)

`src/lib/server/sockets/amendments.ts` (`castChangeInBook`, `updateAmendment`'s cast branch only), `src/lib/server/sockets/lorebooks.ts` (`castMemberRowsOf` only, plus an import), `src/lib/shared/sockets/types.ts` (`CastRowVersion` only), `src/lib/client/lorebooks/castPool.ts`, `src/lib/client/lorebooks/CastWorkspace.svelte` (the Memory fold block and the `$derived`s it needs), `src/lib/client/lorebooks/CastWorkspaceFixture.svelte`, `src/lib/client/lorebooks/time/castMemory.dom.test.svelte.ts`, `src/lib/server/sockets/amendments.castMemory.int.test.ts`.

## Stop and report (do not decide) when

A name other than `baseMemory` (and the `castChangeInBook` option, which you name) seems needed; a new user-visible sentence seems needed; the members reply would need another statement; another file must change; the check constraint or a migration seems involved; an existing assertion must be loosened (the one test this brief replaces is expected).

## Report (final message, under 300 words)

Changed files; what each does; tests run with counts and log paths; tsc / check for your files; noticed-not-done; rules broken.
