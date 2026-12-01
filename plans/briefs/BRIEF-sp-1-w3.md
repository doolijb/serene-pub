# BRIEF sp-1-w3 — app server: a line sent from any of your own seats — 2026-11-18

Worker of lane `sp-1` (supervisor reads your report). App repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Owner ruling (2026-11-18, SP1): "Make the choice by seat, so every character a person holds can be chosen" — "… with the old by-card request still accepted."

Today the send door (`sessionMessages:sendPersonaMessage`, `src/lib/server/sockets/sessions.messages.ts` 270–470) takes a card (`personaId`) or, with none, the caller's **first** card-less seat (`cardlessPlayerSeatOf`, `src/lib/server/sessions/seatName.ts` ~281); the host (`personLineOf`, `src/lib/server/pipelines/runtime/host.ts` 1464–1545) refuses a `player-seat:<n>` speaker unless it is that first card-less seat. So a person holding two card-less seats can only ever write as the first.

The socket param is in place (supervisor edited `src/lib/shared/sockets/types.ts`; do not touch that file): `Sockets.SessionMessages.SendPersonaMessage.Params.seatRef?: string` — "The player seat the line is written from, by its participant reference (`player-seat:<session_personas.id>`) … one of the sender's own seats in play in this session, carded or card-less (`maySpeakAsSeat`). When given it decides the speaker and `personaId` is not read; absent, `personaId` decides as before."

## The rule (ruled; quote it in the helper's doc comment)

**Who may speak is not loosened.** One helper, beside `cardlessPlayerSeatOf` in `seatName.ts`, states the rule once for the door and the host:

```ts
export async function maySpeakAsSeat(
	db: Db,
	q: { sessionId: number; seatRef: string; userId: number }
): Promise<{ ok: true; seatId: number; cardId: number | null } | { ok: false; refusal: string }>
```
1. Only the `player-seat:` form: `parseSeatRef(q.seatRef)?.form === "player-seat"` (`sessions/seats.ts` ~1989), else refuse `notASeat`.
2. Looked up with `seatOf(db, q.sessionId, q.seatRef, { kind: "player" })` (`seats.ts` ~2023); none, or `departed`, → `notHere` (this covers a seat of another session: `seatOf` is scoped to the session).
3. Read that row (`session_personas` by `id` and `session_id`: `personaId`, `userId`, `seatName`, `removedAt`, `isActive`); not `inPlay(row)` (`$lib/shared/sessions/inPlay`) → `benched`.
4. A **carded** seat (`personaId != null`): hand the card to `maySpeakAsCard(db, { sessionId, cardId: row.personaId, userId })` (`seats.ts` ~2810); false → `notYours`.
5. A **card-less** seat: `isOwnPlayerSeat(row, userId)` (`$lib/shared/sessions/playerSeat`, which requires a name — `isCardlessPlayerSeat`); false → `notYours`.
6. ok → `{ ok: true, seatId: row.id, cardId: row.personaId }`.

No third statement of the rule: do not re-implement ownership; do not edit `isCardlessPlayerSeat`, `isOwnPlayerSeat` or `maySpeakAsCard`. Import `seats.ts` dynamically inside the function (`await import("$lib/server/sessions/seats")`), as `seatName.ts` already does, to keep the import graph as it is.

Refusal sentences (provisional copy; export them as one const beside the helper, `WRITE_AS_REFUSALS`):
- `notASeat`: "Choose one of your own seats to write as."
- `notHere`: "That seat is not in this session."
- `benched`: "That seat is on the bench — bring it back to write as it."
- `notYours`: "That seat is someone else's — write as one of your own."

## Files owned (the only files you may edit)

- `src/lib/server/sessions/seatName.ts` — add `WRITE_AS_REFUSALS` and `maySpeakAsSeat` only.
- `src/lib/server/sockets/sessions.messages.ts` — only `sessionMessagesSendPersonaMessageHandler` (270–470).
- `src/lib/server/pipelines/runtime/host.ts` — only `personLineOf` (1464–1545) and its one consumer (~3318–3326).
- Tests: `src/lib/server/sessions/offerMessage.int.test.ts`, new `src/lib/server/sockets/sessions.writeAsSeat.int.test.ts`.

Read-only, owned by lane `sh-1` (building now): `db/schema.ts`, `cast/sharedCardCopy.ts`, `sockets/sessions.update.ts`, `sockets/lorebooks.ts`, `sessions/guestSeats.ts`, `lorebooks/tableRegistry.ts`. Lanes `core-4` / `sdk-5` left uncommitted work in `host.ts`: build on it, never revert it.

## Build

1. `seatName.ts`: the helper and the const, as above.
2. Door (`sessions.messages.ts`): after the access and genre checks, when `typeof params.seatRef === "string"`: `maySpeakAsSeat(db as unknown as Db, { sessionId, seatRef: params.seatRef, userId })`; refused → `return refuse(checked.refusal)` (nothing saved; the composer gives the text back). Accepted → the speaker is written **as today for each seat kind**: a carded seat → `await playerSeatRefOfPersona(db, sessionId, checked.cardId)` (the function at ~2462); a card-less seat → `playerSeatSpeaker(checked.seatId)`. With `seatRef`, skip the `personaId` ownership check and the benched-card fallback (`speakingCard` … `cardlessPlayerSeatOf`) — `personaId` is not read. Without `seatRef`, everything stays exactly as today (the by-card send still accepted). No stored data changes; no migration.
3. Host (`personLineOf`): in the `parsed.kind === "player-seat"` branch, replace the first-card-less-seat test with `maySpeakAsSeat(db, { sessionId, seatRef: storedSpeaker!, userId: scope.userId! })`; refused → `refuseForPeople(checked.refusal)`; ok → `{ personaId: null, cardlessSeatStamp: playerSeatSpeaker(checked.seatId) }`. Rename the return field `seatRef` → **`cardlessSeatStamp`** (return type at 1478, the returns at 1496, 1515, 1528, 1539, and the consumer `personLine.seatRef` at ~3322–3323). Update the doc comment above `personLineOf` (and the one at ~3190 if it still says "their card-less seat" only) to say: any of their own seats in play (`maySpeakAsSeat`). The `character` branch stays as is (a carded seat reaches the host in card form through `cardFormOfStored`, `host.helpers.ts` 489–500, and is judged by `maySpeakAsCard` there).
4. Tests (DB opened inside a test needs a 60 s timeout — keep `vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })` as the templates do):
   - `src/lib/server/sessions/offerMessage.int.test.ts` (read its fixtures first): (a) a person with **two** named card-less seats sends with `seatRef` naming the **second** → accepted, the row's `metadata.speaker` is `player-seat:<second id>` (the host accepted a seat other than the first); (b) a send with `seatRef` naming their carded seat → accepted, the row's `personaId` is the card; (c) a by-card send (`personaId`, no `seatRef`) is still accepted as before; (d) `offerMessage` called directly (bypassing the door) with `speaker: player-seat:<another person's seat>` is refused with `WRITE_AS_REFUSALS.notYours` and writes nothing.
   - New `src/lib/server/sockets/sessions.writeAsSeat.int.test.ts` — the door, one test per refusal, each asserting the `refused` sentence and that no row was written: another person's seat (`notYours`); the caller's benched seat (`benched`); a seat of another session (`notHere`); a non-`player-seat:` ref such as `character:<id>` (`notASeat`); and **a seat whose `user_id` is the caller, on a card neither they nor the session's owner owns → refused** (`notYours`). Template for driving the handler with a fake socket, guests and seats: `src/lib/server/sockets/sessions.ownerCardForGuest.int.test.ts` (copy its mocks and setup; seat rows may be inserted directly into `session_personas` in a test fixture — never at a hardcoded id: use the returned ids).

## Rules you work under (quoted)

- "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently."
- "Never seed a row at a hardcoded id." Migrations: none here; if you think one is needed, stop and ask.
- "Never add a top-level `await` to `src/lib/server/db/index.ts`; await `dbReady`."
- "It is a **session**, never a *chat*." Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now").
- NOMENCLATURE R1/R3; never write "seat key"; `seatRef` is the participant reference `player-seat:<id>`, not the state-owner key `player_seat:<id>`. The only new names you may add: `maySpeakAsSeat`, `WRITE_AS_REFUSALS` (keys `notASeat`, `notHere`, `benched`, `notYours`), `cardlessSeatStamp`, the new test file. Anything else new: stop and ask.
- Never `kill -9` anything.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`." Never `prettier --write`. Never `git checkout` / `restore`.
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build; do not run one.)
- **Every vitest run goes through the shared lock**, from `/home/jody/github/serene-pub`, always with at least one path, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/sp-1-w3-<n>.log 2>&1"`
  then read the log. Typecheck (heavy, once at the end): `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — report only errors in your files.

## Stop and ask when

A name not listed is needed; a file outside **Files owned** must change; a migration seems needed; the rule above cannot be met without editing `isCardlessPlayerSeat` / `isOwnPlayerSeat` / `maySpeakAsCard`. Write it in the report and stop that part.

## Done means

Green, via the lock: `src/lib/server/sessions/offerMessage.int.test.ts`, `src/lib/server/sockets/sessions.writeAsSeat.int.test.ts`, `src/lib/server/sockets/sessions.ownerCardForGuest.int.test.ts`, `src/lib/server/pipelines/runtime/dispatchSpeech.members.int.test.ts`; `tsc` with no error in your files; `npx prettier --check` on each edited file (report pre-existing warnings as such).

## Report

Return in your final message (no report file): changed files, tests run with counts, anything not done, any rule broken.
