# BRIEF pgn-3-w1 — the pub's owner slug: the server half — 2026-11-19

Worker brief (lane pgn-3, supervisor reads your report). Repository: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

The pub's **owner slug** (the namespace every id an administrator makes in the app starts with) becomes one stored setting on `system_settings`. One shared validator decides whether a string is a usable owner slug; one server function writes the setting; the five paths that mint a new id under an owner slug (genre copy, ruleset, pipeline fork, composite step, variable layout reference) take it from the setting once set, and store it the first time while it is unset. Administrators read it through a new admin-only event; members never receive it.

## Owner rulings (quote, never reinterpret)

- PGN2 (2026-11-19): "One setting under Admin, General: the pub's owner slug. Asked the first time something is copied, stored, then used by every form". Its description: "Matches "picks once". Forms stop asking and show it read-only. Changing it later affects only new items; existing ids stay. One new column."
- PGN3 (2026-11-19): "Ids only: a copy never sits under a plugin's owner slug. Display names may still mention where it came from".
- Owner slug (2026-10-12): "the namespace an admin picks once when first copying or creating in-app content … ids under it are final from the first save and export rewrites nothing."
- P1: no boot pass stores anything (nothing automatic). P2: one writer per thing. Members never see this (administrators only). 0.6 is in users' hands: a second boot changes nothing.

## Files owned (the only files you may edit or create)

- `src/lib/server/db/schema.ts` (one column on `systemSettings`, nothing else)
- the ONE generated migration `drizzle/0175_*.sql`, `drizzle/meta/0175_snapshot.json`, `drizzle/meta/_journal.json` (written by `db:generate` only)
- NEW `src/lib/shared/ownerSlug.ts`
- NEW `src/lib/server/admin/ownerSlug.ts`
- `src/lib/server/pipelines/entities/pubGenres.ts`
- `src/lib/server/rulesets/pubRulesets.ts`
- `src/lib/server/sockets/pipelineDrafts.ts`
- `src/lib/server/sockets/pipelineComposites.ts`
- `src/lib/server/pipelines/entities/variableTemplates.ts`
- `src/lib/server/pipelines/config/leftoverPicks.ts`
- `src/lib/server/sockets/pipelines.ts` (only: OwnerSlugRefusal recognised in `libraryRefusal`; owner plumbing if needed)
- `src/lib/server/sockets/systemSettings.ts`
- `src/lib/server/sockets/sessionAdmin.ts`, `src/lib/server/sockets/rulesets.ts` (only if the refusal does not already reach the reply)
- `src/lib/shared/sockets/types.ts` (wire types only: `ownerSlug` optional where the server can take it from the setting; two new `SystemSettings` namespaces)
- `src/lib/shared/sockets/interest.ts` (list the two new events beside the other `systemSettings:` ones, line ~1232)
- `src/lib/client/sockets/typedSocket.ts` (typed entries for the two new events, beside `systemSettings:updateStepTimeLimitsOff` ~3771)
- `src/lib/server/adminLogbook/events.ts` (one row: `"systemSettings:updateOwnerSlug": systemSetting()`, beside ~344)
- `src/lib/server/plugins/install.ts` (item 8 only)
- server test files: the existing ones that assert a sentence that goes, and new int tests next to the code (names below).

Readable: anything. Not yours: every `.svelte` file, every client file except `typedSocket.ts`, `variableLayoutWords.ts` (client worker), docs, NOMENCLATURE (supervisor), the SDK.

## Build

### 1. Column and migration
`systemSettings.ownerSlug: text("owner_slug")` — nullable, **no default** (unset until first asked). Put a doc comment on it stating the rule (what it is, written only by `writeOwnerSlug` in `server/admin/ownerSlug.ts`, read by the five mint paths and the admin-only event, never sent by `systemSettings:get`). Then run exactly once, from the app root:
`npm run db:generate -- --name system_settings_owner_slug`
(if the extra `--name` does not pass through `scripts/check-db-lock.js`, run `npm run db:generate` and report the generated name). The new index must be `0175` (it must exceed 0174). It must contain one `ALTER TABLE "system_settings" ADD COLUMN "owner_slug" text;` and nothing else — if it contains anything else, or generate prompts interactively, STOP and report. Never hand-write or edit a migration or snapshot. Never seed a row at a hardcoded id (the existing `system_settings` row id 1 is read/updated as every other setting does: `eq(schema.systemSettings.id, 1)`).

### 2. The validator (one, shared)
`src/lib/shared/ownerSlug.ts` — pure, no db, no node builtins (the client imports it):
- `export const OWNER_SLUG = /^[a-z0-9]+([.-][a-z0-9]+)*$/` (moved here; delete the copies in `pubGenres.ts:60` and `pipelineDrafts.ts:36`; `pubRulesets.ts:83–85` imports from here. Leave the client copy in `draft.svelte.ts` to the client worker).
- `export function ownerSlugProblem(owner: string): string | null` — trims, then in this order, exactly these sentences (the genre form's wording):
  - empty → `An owner slug is needed — every id you make lives under it.`
  - `core` → `'core' is Serene Pub's own name — choose an owner name of your own.`
  - not `OWNER_SLUG` → `The owner name takes lowercase letters and digits, joined by single dots or hyphens.`
  - `authored` or starting `authored.` (use `AUTHORED_OWNER_LABEL` from `$lib/shared/widgets/authoredOwner`) → `'authored' is reserved for authored components — choose another owner name.`
  (The name `ownerSlugProblem` exists today in the client's `variableLayoutWords.ts`; the client worker deletes that copy and imports this one. Do not touch the client file.)

`src/lib/server/admin/ownerSlug.ts`:
- `export class OwnerSlugRefusal extends Error {}`
- `export async function ownerSlugRefusal(conn: Db, owner: string, made: string): Promise<string | null>` — `ownerSlugProblem(owner)` first; then an installed plugin's id (every `plugins.plugin_id`, as `pubGenres.ts` `pluginIds` reads) or `isReservedAttributeOwner(owner)` (from `@serene-pub/sdk`, as `pubRulesets.ts:959` uses today) → `` `'${owner}' is an installed plugin's name — ${made} made here needs an owner name no plugin uses.` `` where `made` is the noun phrase: `"a genre"`, `"a ruleset"`, `"a pipeline"`, `"a composite step"`, `"a variable layout"`, and `"anything"` for the setting's own write. This replaces `pluginOwnerSlugRefusal` (delete it; it is exported from `pubGenres.ts:320` — move every caller).
- `export async function readOwnerSlug(conn: Db): Promise<string | null>` — one select of the one column.
- `export async function writeOwnerSlug(conn: Db, ownerSlug: string, mode: "first" | "change"): Promise<string>` — **the one writer; nothing else in the codebase writes the column.** Always runs `ownerSlugRefusal(conn, slug, "anything")` first and throws `OwnerSlugRefusal` with the sentence. `"change"`: `UPDATE system_settings SET owner_slug = $1 WHERE id = 1`. `"first"`: `UPDATE … SET owner_slug = $1 WHERE id = 1 AND owner_slug IS NULL RETURNING owner_slug`; when no row came back, read it: equal to the slug → fine; another slug → throw `OwnerSlugRefusal(storedSentence(stored))`. Returns the stored slug.
- the stored-slug sentence (★ provisional wording, keep it exactly, a module-private helper): `` `This pub's owner slug is '${stored}': everything made here is named under it. Reopen this form to use it.` ``
- `export async function ownerSlugForNewItem(conn: Db, sent: string | null | undefined, made: string): Promise<{ ownerSlug: string; firstStore: boolean } | null>` — read-only, never writes:
  - setting set: `sent` empty/absent or equal → `{ ownerSlug: stored, firstStore: false }`; different → throw `OwnerSlugRefusal(storedSentence(stored))`. **Refused in words, never silently overridden.**
  - setting unset: `sent` empty → `null` (the caller refuses in its own words, below); otherwise `ownerSlugRefusal(conn, sent, made)` → throw on a sentence; else `{ ownerSlug: sent.trim(), firstStore: true }`.
- `export async function ownerSlugSuggestion(conn: Db): Promise<string | null>` — the prefill for an unset pub (correction 7). Distinct owner segments of rows a person made, per kind: rulesets `rulesets.owner_slug`; pipelines the slug prefix before `:` where `source_plugin_id IS NULL` (as `plugins/install.ts:756–762`) — check what core's own spec rows carry there and exclude `core`; pub genres the genre id prefix (find how pub genres are stored/listed in `pubGenres.ts`; if every pub genre's id prefix is already covered by its pipelines, say so and skip the extra query); composites `pipeline_composites.slug` prefix; variable layouts the `reference` prefix before `/` on rows a person made (`seed_key IS NULL AND owner_plugin_id IS NULL AND NOT is_immutable`, `variableTemplates.ts:387–389`). Union, drop any for which `ownerSlugRefusal(conn, o, "anything")` returns a sentence, exactly one left → it; else null. Prefer few statements (one `UNION` query is fine). Never called at boot; only by the admin-only read event when the setting is unset.

Comments state the rule, never history (a ratchet test refuses "no longer", "used to", "previously", "now"). Inside `db.transaction(async (tx) => …)` use only `tx`.

### 3. The five mint paths
Rule for each (correction 2): the setting applies **only when a person makes a new item and a new id is minted for it**. Existing ids keep their owner; derived ids take their parent's owner (a genre copy's pipelines, a ruleset's script seed keys — unchanged); rows seeded by boot or a plugin never touch the setting or this validator.

Order in each path (correction 3): `ownerSlugForNewItem` first (owner refusals come before other refusals, as today) → the path's other validations → when `firstStore`, `writeOwnerSlug(conn, ownerSlug, "first")` **immediately before the item's own write** → the item's write. If the item's write then fails, the stored slug stays (it was the administrator's stated choice). Where the path already runs inside a `db.transaction` (the leftover move), the first store runs inside it with `tx` and rolls back with it — report which paths are which.
When `ownerSlugForNewItem` returns `null` (unset, nothing sent): refuse with `ownerSlugProblem("")`'s sentence, except the leftover move (below).

1. **Genre copy** — `createPubGenre` (`pubGenres.ts` ~446–470): replace the four owner checks with the above (`made` `"a genre"`). `CreatePubGenreParams.ownerSlug` becomes optional. Throw the refusal so `sessionGenres:create` (`sessionAdmin.ts:257`) replies `{ error }` with the sentence (its catch takes `e.message`; check).
2. **Ruleset** — `createPubRuleset` (`pubRulesets.ts` ~945–1015): same (`"a ruleset"`); the duplicate core/shape/plugin checks go. Gains the `authored` refusal (the shared validator has it). `rulesets:create` (`sockets/rulesets.ts:68`) must carry the sentence (`message()` takes any `Error`).
3. **Pipeline fork** — `pipelines:fork` (`pipelineDrafts.ts` ~508–600): same (`"a pipeline"`); lines 518–531 go. The fork refused only `core` plus a plugin id; it gains `authored`. First store right before `saveDocument`.
4. **Composite step** — `pipelines:composite:save` (`pipelineComposites.ts` ~121–175). The full id still travels in `slug` (`<owner>:composite/<name>`, `COMPOSITE_SLUG` test first, its sentence unchanged). Then: a row with that slug already exists → it is a re-save (the save is an upsert): keep the slug, no owner check. Otherwise it is new: `ownerSlugForNewItem(db, ownerSegment, "a composite step")` (set → the segment must equal the setting or be refused with the stored-slug sentence; unset → validated, first-stored before the insert). The core sentence `The 'core' owner belongs to Serene Pub; pick an owner of your own.` goes (the validator's core sentence replaces it). A composite on a plugin's pipeline can no longer be saved under the plugin's owner (PGN3).
5. **Variable layout reference** (`variableTemplates.ts`). The owner travels in `reference.ownerSlug` (`LayoutReferenceInput`; make `ownerSlug` optional there and in the wire type). Only a person's row (`isPersonsRow`, or `!input.seedKey && !input.isImmutable` at create) consults the setting:
   - `createVariableTemplate` with `input.reference` on a person's row → resolve (`"a variable layout"`), first store before the insert, then `referenceOf` with the resolved owner.
   - `updateVariableTemplate`: only when the row has **no** reference yet and `patch.reference` is given (a mint) → resolve as above. When the row already has a reference, the setting is never consulted: an empty owner in the patch means the row's own owner, and the existing "fixed once" refusal stays.
   - `stampReference(conn, templateId, ownerSlug)` on a person's row → resolve with `conn` (it is called with `tx` from the leftover move).
   - `referenceOf`'s own core sentence `core is Serene Pub's own. Use an owner slug of your own.` goes (the validator ran before it on a person's row); its malformed-reference sentence stays for the name part. Seeded/plugin rows (`personsRow=false`, `variableTemplates.ts:431–435`) keep today's behaviour with no setting read.
   - **Leftover move** (`leftoverPicks.ts` ~765–780, inside `db.transaction`): when a picked layout has no reference, `opts.ownerSlug` empty **and** the setting unset → today's refusal with code `"needs-owner-slug"` unchanged; otherwise `stampReference(tx, …, opts.ownerSlug ?? "")`, which resolves.
   - `pipelines.ts` `libraryRefusal` (~1552) must return an `OwnerSlugRefusal`'s message (so the create/update/stamp/leftover replies carry the sentence, not "could not be saved").

### 4. Members never receive it; administrators read and change it
- `buildSystemSettingsGet` (`systemSettings.ts:45–58`): add `ownerSlug: false` to the excluded columns with a comment; omit it from the `Get.Response` type (`types.ts` ~15203, the `Omit<…>` list).
- NEW event `systemSettings:getOwnerSlug` (admin only; non-admin → `{ error: "Only an administrator can read the pub's owner slug." }` on `:error`): `{ ownerSlug: string | null; suggested: string | null }` — `suggested` is `ownerSlugSuggestion(db)` only while `ownerSlug` is null, else null.
- NEW event `systemSettings:updateOwnerSlug` (admin only; params `{ ownerSlug: string }`): `writeOwnerSlug(db, params.ownerSlug, "change")`; reply `{ success: true, ownerSlug }`, a refusal `{ error: <sentence> }` on `:error` (follow `systemSettingsUpdateStepTimeLimitsOff` and its `refusable` wrapper, ~270). After success emit `systemSettings:getOwnerSlug` to the user (`emitToUser`). Non-admin → `Only an administrator can change the pub's owner slug.` Register both in `registerSystemSettingsHandlers`; list both in `interest.ts` (~1232) and `typedSocket.ts` (~3771); log the update in `adminLogbook/events.ts` with `systemSetting()`.
- Wire namespaces: `Sockets.SystemSettings.GetOwnerSlug` and `Sockets.SystemSettings.UpdateOwnerSlug` (Params/Response, as the others).

### 5. Wire types (`types.ts`)
Make the sent owner optional where the server can now take it from the setting: genre create params (`SessionAdmin.CreateGenre.Params`), `Rulesets.Create.Params`, `Pipelines.Fork.Params`, the variable layout `reference.ownerSlug` (~12699–12899), `MoveLeftoversIntoTemplate.Params.ownerSlug` (already optional?), `StampVariableTemplateReference.Params.ownerSlug`. No new names beyond the two namespaces.

### 6. Boot writes nothing
Add no boot code. Pin it with a test (below).

### 7. (none)

### 8. Plugin install whose id equals the stored owner slug
`plugins/install.ts` ~749–771 refuses a package id that pipelines made on this pub already use. It misses a stored owner slug not yet used by any row. Add, inside that block, after the existing query: when `readOwnerSlug(db) === pluginId` → throw `` `'${pluginId}' is this pub's owner slug: everything made here is named under it. A package cannot install under it; change the pub's owner slug in Admin › General first.` `` (★ provisional). Do not widen the existing pipelines-only query (list that under Noticed).

## Tests (int tests at the socket where the brief says so; follow the harness in `src/lib/server/sockets/pipelineDrafts.int.test.ts` and `systemSettings.stepTimeLimitsOff.int.test.ts`; a test that opens a DB inside an `it` needs a 60 s timeout)

New file `src/lib/server/sockets/systemSettings.ownerSlug.int.test.ts` (and/or one per path next to the existing tests; your choice, say which):
- Unset pub: the first genre copy stores the slug (`sessionGenres:create`); separately the first ruleset (`rulesets:create`), the first pipeline fork, the first composite step, the first variable layout reference each store it (one test each at the socket); then a second item of another kind is made with **no slug sent** and lands under the stored one.
- Set pub: a client-sent different slug is refused with the stored-slug sentence on each of the five paths; an equal one is accepted.
- The validator: `core`, `authored`, an installed plugin's id, a malformed string, empty — each its one sentence (pure tests for `ownerSlugProblem` in `src/lib/shared/ownerSlug.test.ts`); every path refuses a plugin id with the same template.
- General: `systemSettings:updateOwnerSlug` changes it (refuses a plugin id / `core`); an existing item's id is unchanged; the next item takes the new slug. A member's update is refused.
- A member's `systemSettings:get` does not carry `ownerSlug` (extend `systemSettings.payloadSecrets.int.test.ts` or the new file); a member's `systemSettings:getOwnerSlug` is refused.
- Existing pub with one owner in use (e.g. a ruleset row under `acme`): `getOwnerSlug` answers `suggested: "acme"` and the column stays null; with two different owners in use: `suggested: null`.
- Composite re-save of an existing slug under another owner keeps that slug with the setting set to something else.
- Seeded/plugin layout rows: `createVariableTemplate` with a `seedKey` and a reference never reads or writes the setting.
- Two boots write nothing to `system_settings`: snapshot the row (minus `boot_markers` if the first boot writes markers; the second must not change even those) after boot one and boot two; equal, `owner_slug` null. Find how existing tests boot twice (`src/lib/server/db/devBootPass.int.test.ts`, `castMemory0174.int.test.ts`) and say which harness you used.
- Plugin install refusal when the id equals the stored slug (in the plugin install tests' harness).
- Migration: say which existing test applies the full chain and checks a second migrate is a no-op (look in `src/lib/server/db/*.test.ts`); run it.
- Update every existing server test that asserts a sentence that went (grep the old sentences under `src/lib/server`).

## Test commands (shared lock, paths first, never `-u`, never pipe into `head`)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pgn-3-w1-<n>.log 2>&1"`
Run, green except the standing failures: `src/lib/server/pipelines/entities src/lib/server/rulesets src/lib/server/sockets/pipelineDrafts src/lib/server/sockets/rulesets src/lib/server/sockets/pipelines src/lib/server/sockets/presetEditor src/lib/server/sockets/pipelineComposites src/lib/server/sockets/systemSettings src/lib/server/sockets/sessionAdmin src/lib/server/db src/lib/server/plugins src/lib/server/pipelines/config src/lib/server/adminLogbook src/lib/shared/conformance src/lib/shared/ownerSlug.test.ts src/lib/server/pipelines/runtime/statementFloor` (several runs is fine; one at a time). Standing failing app tests, left on purpose: `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`; `src/lib/server/plugins` has two standing red files — name them. The statement floor baselines (Chat 462+309, Story 680+307) must be unchanged.
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` → 0 errors (client `.svelte` errors from the optional wire fields are the client worker's: list them, do not fix them).

## Rules
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`. Never pipe prettier output into a file.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs **no** `sdk:build`, no `npm run build`, no npm install, no `vite dev`; never touch `build/`; a browser walk is running on port 5235 — signal no process you did not start; never `kill -9`.)
- No git command that changes the index or working tree (no add, checkout, restore, stash), in either repo.
- Exactly one generated migration. Inside `db.transaction(async (tx) => …)` only `tx`. Comments state the rule, never history. No other product's name in any file. It is a session, never a chat. Views never toast.
- Stop and report (do not improvise) when: a file outside **Files owned** must change; a name not given in this brief is needed (helper functions private to a module are fine — list them); `db:generate` produces anything but the one column or prompts; a test outside your paths breaks.

## Report (return in your final message; do not write a report file)
Changed/created files; the migration file name and its SQL; every exported name you added, moved or deleted; the old sentences that went (file:line) and which sentence replaced each; which paths first-store outside vs inside a transaction; tests run with pass/fail counts and log paths; the migration-chain test you named; tsc result (and any client errors left for the client worker); assumptions; Noticed, not done.
