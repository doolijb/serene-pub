# REPORT uxr-P — passphrase and Admin › Overview (UX9, UX10) — 2026-11-30

Saved by the lead from the worker's final message (condensed; nothing of substance dropped). Brief: `plans/briefs/BRIEF-uxr-P.md`.

**Built:** UX10, UX9. Targeted tests green, tsc clean.

## Changed files
- `src/lib/shared/validation/passphrase.ts`: `PASSPHRASE_MIN_LENGTH` 12; the three class regexes removed; `PASSPHRASE_RULE_HINT` reworded.
- `src/lib/client/components/admin/pub/AccountsCard.svelte`: the per-rule checklist (~351-364) is one `<p>{PASSPHRASE_RULE_HINT}</p>`. `UserChangeForm.svelte:366`, `UserForm.svelte:496`, `UserSettingsTab.svelte:981` already render the hint (no edit).
- `docs/users-and-accounts.md:28, 77`, `docs/environment-variables.md:163`. `.env.example` unchanged.
- `src/lib/shared/sockets/types.ts`: `Admin.Overview.Params` gains `recheck?: boolean` (a param on the existing event; not in the brief's file list, the typed map reads this type).
- `src/lib/client/admin/adminHealth.svelte.ts`: `refresh(opts: { recheck?: boolean } = {})`; `connect`, the stale-push re-ask, `AdminView` (section change, minute tick) and the rail call it plainly.
- `src/lib/client/admin/sections/overview/Page.svelte`: the page's own open calls `adminHealth.refresh({ recheck: true })`; the `if (!adminHealth.loading)` guard is dropped so the re-check is not lost when `connect` already has a read in flight (one extra plain read).
- `src/lib/server/sockets/connections.ts` (~2535-2640): `broadcastModelSync` (the old broadcast body), `forcedModelSyncAndBroadcast(userId, emitToUser, run)` (the per-user budget, same key; null over budget), `recheckLoadoutConnections(userId, emitToUser, ids)`; `connectionsSyncModels` calls them, behaviour unchanged.
- `src/lib/server/sockets/adminOverview.ts`: answers and emits first; with `recheck === true` starts a fire-and-forget task over the distinct `connectionId`s of `capabilityDefaults(db)` → `recheckLoadoutConnections`; errors logged, no `:error` emit; the handler writes nothing.
- `docs/connections.md` (~155), `docs/system-settings.md:11`.

## UX9 checks
- No loop: the stale push calls plain `refresh()`.
- A connection that does not answer is a sync result, never thrown; no toast possible.

## Tests (`uxrP-1.log`, `uxrP-2.log`)
- New `passphrase.test.ts` (12 lowercase with spaces accepted, 11 refused; length alone decides; sign-in validation never imports the schema: a source-text check).
- New `adminHealth.recheck.test.ts`; new `adminOverview.recheck.int.test.ts` (3 pass; the over-budget case is weak: it does not prove the skip).
- Updated `users.adminPassphraseRule.int.test.ts`; `usersAdmin.test.ts` passes. The set was not re-run together after the mock fix. Other passphrase callers' tests not run.
- `prettier --check` flags `adminOverview.recheck.int.test.ts`, `adminOverview.ts`, `connections.ts`, `adminHealth.svelte.ts` (not known whether already so).

## ★ sentences, old → new
- Hint: "At least 10 characters, with an uppercase letter, a lowercase letter and a special character." → "At least 12 characters. A few words in a row make a strong one."
- `AccountsCard` checklist → the hint line.
- `docs/users-and-accounts.md:28` → "It needs at least 12 characters; a few words in a row make a strong one."
- `docs/users-and-accounts.md:77` → "…at least 12 characters, and nothing else is required. Passphrases set before this rule, of any length, keep working to sign in."
- `docs/environment-variables.md:163` → "(at least 12 characters)".
- `docs/connections.md:155` added: "Opening **Admin › Overview** re-checks the connections your default loadouts run on, so the list is fresh when you look; nothing re-checks in the background, and a connection that doesn't answer is just shown as failing."
- `docs/system-settings.md:11` added: "Opening **Overview** re-checks the connections your default loadouts run on, so its **Needs you** list is current; no other page does, and nothing re-checks in the background."

## Open ★ (P1)
Nothing on Overview says a check ran. Recommended, on the Models card: "Checked just now, when you opened this page." Needs the sync result (or `modelsSyncedAt`) in the payload. Not added.

## Noticed, not done
- The invite page shows no passphrase hint (`src/routes/invite/+page.svelte:108-130`).
- The `SERENE_PUB_ADMIN_PASSWORD` boot path was not checked for the schema.

## Scope review and lead's fixes — 2026-11-30
Scope review: in scope, no objection needing a fix by the lane. Findings: (1) Medium, from the brief itself: the re-check spent the Connections forced-sync budget (5 a minute), so a few Overview opens could make a connection's save or Refresh answer "Rate limited". (2) `forcedModelSyncAndBroadcast` exported with no outside caller; `recheck` and `recheckLoadoutConnections` not in the ledger. (3) `src/lib/shared/sockets/types.ts` edit justified (ratified). (4) The hint's second sentence is new copy for the owner. (5) Weak tests (a 13-character "12-character" phrase; the over-budget test).

Fixed by the lead: the re-check has its own per-user budget (`<userId>:admin:overviewRecheck`); `forcedModelSyncAndBroadcast` takes the budget key and is module-private; the passphrase test uses a 12-character phrase; the over-budget test now proves that asks past the budget add no sync and still answer. 3 files, 10 tests pass (`uxrP-fix.log`). A consequence of the ruling, noted: a 10–11 character `SERENE_PUB_ADMIN_PASSWORD` or `SERENE_PUB_RECOVERY_PASSWORD` is now refused and logged.
