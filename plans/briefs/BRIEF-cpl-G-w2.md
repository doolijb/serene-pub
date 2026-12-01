# BRIEF cpl-G-w2 — lane membership from the register only (Build 3) — 2026-11-21

Supervisor: cpl-G. Return your report as your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do NOT run `sdk:build` in this brief.)

Also: never `git checkout` / `restore` in either repo; edit only with the Edit/Write tools (never sed/python rewrites, never `prettier --write`); never `kill -9`. Another lane (vis-2) edits the app at the same time — if an Edit fails because a file changed, re-read that region and edit again; never overwrite a whole existing file with Write.

## The ruling you implement

Owner, 2026-11-21 (CG1): **"No migration: remove the old reading and the special rule".** Lane membership is read from the session's lane register (`channel_lanes`, via `laneOwner` / the lane view) and nowhere else. The genre's annex map (`sessions.annex.core["dungeon-crawler-lanes"]`, `"user:<id>" → "parley:<n>"`) is no longer read for anything. Consequence (stated, intended): in a session from the untagged builds of 14–20 October, whose lanes are only in that map, a guest gets a fresh lane on their next message and can no longer act on lines of the old one; the owner still reads everything. Never an error.

The ruled behaviour this restores (owner 2026-10-15): a guest may **rerun** (swipe, retry, extend) an envoy's line (`metadata.speaker = "envoy:<slug>"`, e.g. the Dungeon Crawler's Planner) in **their own personal lane**, and only there; the owner's lane and `main` stay the owner's; the change verbs (edit, hide, delete) stay the owner's everywhere. Today this is broken in every register-era session because the server and client ask only the annex map, which the Dungeon Crawler no longer writes.

## Files owned (the only files you edit)

- `/home/jody/github/serene-pub/src/lib/server/messages/permissions.ts`
- `/home/jody/github/serene-pub/src/lib/client/components/sessionPage/sessionPageProjections.ts` — ONLY `canControlMessageAs` (~240–339), `viewerLanesIn` (~341–368), the destructure line `annex,` (~871) and the key line ~951–952. Leave every other region alone (vis-2 may edit near ~750).
- `/home/jody/github/serene-pub/src/lib/client/components/sessionPage/sessionPageData.svelte.ts` — ONLY the call at ~709 and its doc comment ~703–706.
- `/home/jody/github/serene-pub/src/lib/server/sockets/sessionMessages.laneEnvoySwipe.int.test.ts`
- new `/home/jody/github/serene-pub/src/lib/client/components/sessionPage/sessionPageProjections.envoyLane.test.ts`

## Files readable

`src/lib/server/channels/lanes.ts` (`laneFor` ~222, `laneOwner` ~265, `laneViewFor` ~311, `laneViewAllows` ~353), `src/lib/client/sessionLayout/channelClaims.ts` ~100–130 (how `SessionV1.channels[].mine` is read), `@serene-pub/sdk` `SessionChannelV1` (`{ slug, lanes: 'shared' | 'personal', mine?: string, waitingOnYou?, unseen? }`), the other `sessionPageProjections.*.test.ts` files for test style, `channels/visibility.int.test.ts` (fixture patterns; do not edit).

## Build

1. **`permissions.ts`**
   - `canActOnMessage`'s visibility gate (~208–217): a non-owner may act only on a row their lane view allows — `laneViewAllows(await laneViewFor(...), message.channel)` alone; drop the `laneMemberOf` exception and its comment clause.
   - The envoy branch (~256–265): `if (access.isOwner) return true; return verb === "rerun" && (await laneOwner(db, message.sessionId, message.channel ?? DEFAULT_CHANNEL)) === userId` (import `laneOwner` dynamically from `$lib/server/channels/lanes` as the gate does). `laneOwner` answers null for `main`, a shared channel and a lane with no register row.
   - `laneMemberOf` STAYS EXPORTED for now (another lane may call it), but rewritten thin: same signature, answers from the register only — false for `main` / an empty channel, else `(await laneOwner(db, sessionId, formatChannel(parseChannel(channel)))) === userId`. Its doc: one or two sentences, the rule only (whether `channel` is the person's own personal lane, by the lane register). Delete the annex-shape reading entirely (no `declaredAnnexFields` import left). `canActOnMessage` does NOT call it.
   - The file header (~23–31): the rerun widening reads the lane from the session's lane register (`laneOwner`), not the annex; edit/hide/delete stay the owner's; `main` is never anyone's lane. Remove "Core stores no lane membership; it is read off the genre's annex, by shape".
   - Remove imports left unused.
2. **`sessionPageProjections.ts`**
   - `viewerLanesIn(channels: unknown): Array<{ slug: string; lane: number }>` — reads the session's channel list (`SessionV1.channels`): for each entry that is an object with `lanes === "personal"` and a non-empty string `mine`, `parseChannel(mine)`; skip a `warning`, `main`, or a `mine` whose slug differs from the entry's `slug`. Doc: the viewer's own personal lanes as the host said (`SessionV1.channels[].mine`), the client half of the server's lane register read (`laneOwner` in `canActOnMessage`); `mine` is only as fresh as the last `sessions:get` / channels patch (`channelClaims.ts`), so a lane opened since may show no rerun until then — an affordance only, the server's answer is what counts.
   - `canControlMessageAs`: remove the `annex` parameter; the envoy rerun reads `viewerLanesIn((session as { channels?: unknown } | null | undefined)?.channels)`. Update its header comment (~250–252) to match.
   - ~871: drop `annex,` from the destructure if nothing else in that function uses it (check). ~951–952: the key reads `JSON.stringify(viewerLanesIn((session as { channels?: unknown } | null | undefined)?.channels))` with its comment.
3. **`sessionPageData.svelte.ts` ~709**: `canControlMessageAs(userCtx, isGuest, session, msg, "rerun")`. Keep `annexView` (other readers use it). Adjust the doc ~703–706 if it names the annex.
4. **Turn `sockets/sessionMessages.laneEnvoySwipe.int.test.ts`** (keep its mocks/boot; header comment states the rule, not history — no "no longer", "used to", "previously", "now"):
   - Test A (register): a Dungeon Crawler session (`genreId: "core:genre/dungeon-crawler"`, NO annex), owner + guest (guest in `sessionGuests`). Open the lanes as real play does: `laneFor(testDb, session.id, "parley", owner.id)` then guest (assert the guest's channel, expected `parley:2`; use whatever `laneFor` returns for the rows). Planner rows (`metadata.speaker: "envoy:planner"`, with the existing `swipes` metadata) on the guest's lane and the owner's lane, a narrator row on `main`. Assert: the guest's swipe on their own lane succeeds (content `"a"`); on the owner's lane and on `main` refused (`/permission/i`); `canActOnMessage(…, guestLane, guest)` (change) false, `"rerun"` true; delete handler errors.
   - Test B (old shape, replaces "the map alone"): a session WITH the annex map (`{ core: { "dungeon-crawler-lanes": { "user:<owner>": "parley", "user:<guest>": "parley:2" } } }`) and NO register row; rows on `parley:2`: a Planner line and the guest's own user line (`role: "user"`, `userId: guest.id`); a Planner line on `parley`. Assert: no `channel_lanes` row for the session; the guest may not act on any of them (`change` and `"rerun"` false, including their own user line); the owner may (`canActOnMessage` true for the owner on the Planner line); then `laneFor(testDb, session.id, "parley", guest.id)` resolves (never throws) to `{ channel: "parley:3", lane: 3, opened: true }` — a quiet fresh lane numbered past the highest lane any row was written on; and afterwards the guest's lane view (`laneViewFor` + `laneViewAllows`) allows `parley:3` and not `parley:2`.
   - Also assert `laneMemberOf` (thin) agrees: true for the guest on their register lane in A, false on the owner's lane and `main`, false for the map-only lane in B.
5. **New client test `sessionPageProjections.envoyLane.test.ts`** (vitest, plain objects as the sibling tests do): a session with `channels: [{ slug: "main", lanes: "shared" }, { slug: "parley", lanes: "personal", mine: "parley:2" }]`; an envoy line (find how `messageEnvoySlug` recognises one and build the row accordingly) on `parley:2`: guest rerun true, guest change false; on `parley` (lane 1, someone else's) false; on `main` false; with no `channels`, or `mine` absent, false; the owner (`isGuest` false) true for both verbs. Plus `viewerLanesIn` unit cases (personal + mine → one lane; shared entry ignored; `mine: "main"` ignored; mismatched slug ignored; non-array → `[]`).

## Out of scope

`client/sessionLayout/channelClaims.ts` (`laneAskOf`, `channelLaneFrom`, `LaneContext.annex`: stored layouts — leave them), `channels/lanes.ts`, `media/access.ts`, `channels/lanePush.ts`, the annex declaration in the SDK, any filing/boot pass, docs, NOMENCLATURE.

## Stop and ask (in your report, and stop that part) when

A name not given here is needed; a file outside Files owned must change; a test outside your files fails because of your change (report it with the failing assertion; do not edit it).

## Tests (run under the shared lock, memory-capped; always at least one path; never pipe vitest into `head`)

```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cplG-w2-<n>.log 2>&1"
```

Paths for Done: `src/lib/server/sockets/sessionMessages.laneEnvoySwipe.int.test.ts src/lib/server/messages/permissions.cardless.int.test.ts src/lib/server/messages/permissions.failedReply.int.test.ts src/lib/server/messages/permissions.ownKind.int.test.ts src/lib/server/channels src/lib/server/utils/envoyRoad.int.test.ts src/lib/server/sessions/actingRights.int.test.ts src/lib/server/sockets/sessions.channelLanes.int.test.ts src/lib/server/sockets/sessions.channelLanes.castMember.int.test.ts src/lib/client/components/sessionPage/sessionPageProjections` (the last is a name filter for the projection tests). Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report errors in your files; report others without fixing). `npx prettier --check` on each touched file.

## Report (final message)

Each change with file:line; tests run with pass/fail counts and the log names; tsc and prettier results; any test outside your files that failed; anything noticed and not done.
