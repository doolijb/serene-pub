# BRIEF pl-1-w1 — the package upload, the size shown, and the plugin page's saved snapshot — 2026-11-19

Worker of lane pl-1 (supervisor: pl-1). App repo `/home/jody/github/serene-pub`. Return your report as your final message (you cannot save report files in `plans/`).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs no `sdk:build` at all.)

## Goal

Three causes are already established by the supervisor; you type the fixes and their tests.

### A. The upload ("That piece is empty." for every package)

**Cause.** SvelteKit's Node request bridge drops the body of any request that carries no `Content-Type`: `node_modules/@sveltejs/kit/src/exports/node/index.js` `get_raw_body()` starts with `if (!h['content-type']) return null;`. The client sends each piece as `body: file.slice(offset, end)` (`src/lib/client/admin/sections/plugins/packageUploadClient.ts:76`) — a `Blob` with an empty type, so the browser sends no `Content-Type` — and the route then reads `await event.request.arrayBuffer()` as 0 bytes (`src/lib/server/plugins/packageUpload.ts:437-440`). Under adapter-node the raw Node request is still unread and is handed to the route as `event.platform.req` (`node_modules/@sveltejs/adapter-node/files/handler.js:112`, `platform: { req }`); under `vite dev` there is no `platform`.

**Fix, both ends:**
1. Client (`packageUploadClient.ts`): every PUT states `content-type: application/octet-stream` in its headers. Nothing else in that file changes.
2. Server (`packageUpload.ts`, `handlePackagePiece`): when the request has no `content-type` header and `arrayBuffer()` gave 0 bytes, read the piece from `event.platform?.req` if it is there (an async-iterable Node stream), stopping with the existing 413 "A piece of the upload was too large." as soon as more than `pieceBytes()` bytes arrive. Type it locally (e.g. `(event.platform as { req?: AsyncIterable<Uint8Array> } | undefined)?.req`); do **not** touch `src/app.d.ts`. A piece with a type (`application/octet-stream`, `application/zip`, anything) keeps reading through `arrayBuffer()` exactly as today. Put the raw read in one small non-exported helper in the same file.
3. **`.part` cleanup.** `handlePackagePiece` returns three refusals without discarding the upload, so its `.part` file stays until the hour sweep at the next start: the declared-too-large 413 (line ~436), the read-too-large 413 (~439) and the empty 400 (~440). Each of those must `await discard(id)` before it answers, like the 409 and the over-cap 413 already do.

Tests:
- `src/lib/server/plugins/packageUpload.int.test.ts` (extend; follow its existing helpers): a piece PUT with `application/octet-stream`, one with `application/zip`, and one with **no** `Content-Type` in the framework's shape (a `Request` with a null body, no content-type, and `platform: { req: Readable.from([bytes]) }` on the event) — each answered 200 with `received` equal to the bytes sent. An empty piece answers 400 **and** a following PUT to the same upload answers 404 (the upload was discarded) **and** no `.part` file is left in `<dataDir>/plugin-uploads/`. A too-large piece the same (413, then 404, no `.part`).
- `src/lib/client/admin/sections/plugins/packageUploadClient.test.ts` (extend): every PUT carries `content-type: application/octet-stream`; the start and finish POSTs are unchanged.

### B. The size shown for a package ("1 MB" for a 181 KB zip)

**Cause.** `src/lib/client/admin/sections/plugins/Page.svelte:300` shows `megabytes(pendingPackage.size)`; `megabytes` (`src/lib/shared/imports/fileCaps.ts:27`) is the caps' formatter — it rounds **up** with a floor of 1 MB, so any file under 1 MB reads "1 MB".

**Fix.** On that line only, use the existing `formatBytes` from `$lib/client/components/sessionPage/mediaLightbox` ("177 KB", "1.2 MB"; it imports only a type). Keep the `megabytes` import if anything else in `Page.svelte` still uses it; remove it if nothing does. Do not add a new formatter.

Test: in `src/lib/client/admin/sections/plugins/installPackage.dom.test.svelte.ts` (or `pluginInstallHold.dom.test.svelte.ts`, whichever already shows the held file), assert the held file's size text for a small file reads in KB, not "1 MB".

### C. "Unsaved changes" after Save on a plugin's page

**Cause.** `src/lib/client/admin/sections/plugins/IdPage.svelte`: the consent draft carries `approve` ("Approve the ticked permissions"), which is a one-shot request, never a saved value — `consentOf()` (line ~117) always builds the saved snapshot with `approve: false`. After a Save that approved, the permissions push calls `adoptConsent` → `consentEdits.adoptSaved(next, …)` (`src/lib/client/forms/unsavedEdits.svelte.ts`): because the form is dirty (approve ticked), it keeps the draft and only moves the snapshot, so `consent.approve` stays `true` forever, `dirty` stays true, the page says "Unsaved changes", and leaving raises the leave prompt — after every further Save too.

**Fix**, the way `src/lib/client/admin/sections/prompts/NewPage.svelte` was fixed (its rule: "the state the page is left in after a successful save" is the baseline): once the approval step has been answered successfully, the approval is spent — set `consent.approve` back to `false` (e.g. inside the approval step's `run`, after its `awaitReply` resolves, or after `saveInSequence` when that step is not among the refused/skipped). Nothing else in the save flow changes. If the approval step is refused, the tick stays (it is still an unsaved request).

Test: a new mounting test `src/lib/client/admin/sections/plugins/pluginSaveSnapshot.dom.test.svelte.ts`, modelled on `providedBooks.dom.test.svelte.ts` (it mounts `IdPage.svelte` with a fake socket): a plugin with one pending permission; tick Enabled and the approval, Save; the fake socket answers `plugins:setEnabled` with a list showing it enabled and `plugins:reviewPermissions` with permissions none pending; after the save settles the page shows no "Unsaved changes" and the dirty flag passed to the admin shell is false. Also: a refused approval leaves the tick and the page dirty.

## Files owned (the only files you may edit or create)

- `src/lib/client/admin/sections/plugins/packageUploadClient.ts`, `packageUploadClient.test.ts`
- `src/lib/server/plugins/packageUpload.ts`, `packageUpload.int.test.ts`
- `src/lib/client/admin/sections/plugins/Page.svelte` (the size line and its import only)
- `src/lib/client/admin/sections/plugins/IdPage.svelte` (the approval reset only)
- `src/lib/client/admin/sections/plugins/installPackage.dom.test.svelte.ts` or `pluginInstallHold.dom.test.svelte.ts` (the size assertion)
- new: `src/lib/client/admin/sections/plugins/pluginSaveSnapshot.dom.test.svelte.ts`

## Files readable

Anything in the app repo; the SvelteKit / adapter-node sources under `node_modules/@sveltejs/`. The SDK repo and every `serene-pub-plugin-*` folder are read-only.

## Out of scope (never build)

The uninstall dialog, the install result counts, anything in `src/lib/server/sockets/`, `src/app.d.ts`, `hooks.server.ts`, any new sentence a person reads, any refactor of the upload flow, other formatters, other pages. Anything else you notice goes under **Noticed, not done**.

## Rules (quoted from the lane's rules; each has cost hours or data)

- New files with Write; changes to existing files with the Edit tool only. **No `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`.** The supervisor diffs every file you touch.
- No git command that changes the index or working tree (no add, checkout, restore, stash, commit). Read-only `git diff`, `git log`, `git show` are fine. Much staged work from other lanes is in the tree: leave it.
- No dev server, no `node build/index.js`, no app build, no npm install, no `sdk:build`. The owner's installed app under `/home/jody/Serene Pub/` is never started, stopped or signalled. Never `kill -9`.
- Comments state the rule, never the history: a conformance ratchet (`src/lib/shared/conformance/commentHistory.test.ts`) counts phrases such as "no longer", "used to", "previously", "now". No other product's name in any file. Views never toast. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- `$state(new Set())` / `new Map()` is not reactive on mutation: use `SvelteSet` / `SvelteMap`. `socket.off(event)` with no handler removes every listener app-wide: always pass the handler.
- No new exported name, setting, event or sentence. If one seems needed, stop that part and say so in your report.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pl-1-w1-<n>.log 2>&1"`
  An int test that opens a DB inside an `it` needs a 60 s timeout.
- Typecheck before you report: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report the error count; errors in files you did not touch are not yours, but name them).

## Done means

Green: `src/lib/server/plugins/packageUpload.int.test.ts`, `src/lib/server/plugins/packageUpload.test.ts`, `src/lib/client/admin/sections/plugins/` (all its test files). `tsc` reports no error in a file you touched. `npx prettier --check` on each touched file (report, don't rewrite).

## Report (final message, under 400 words)

Per part A/B/C: what changed (file:line), the test names added; tests run with pass/fail counts and log paths; tsc count; every file touched; any rule you broke; Noticed, not done.
