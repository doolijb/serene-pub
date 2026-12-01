# REPORT nav-1e — Played order in the line navigator, NV4, NV5 (2026-11-20)

Supervisor's report, saved by the lead. Built; `tsc` 0; lane tests green (273 files, 3,487 tests). Not seen in a browser.

## Built
1. **Data.** No existing read covered it: new request `sessions:playedDates` `{ sessionId }` → `{ sessionId, dates, total, undated, error? }`. Handler `sessionsPlayedDatesHandler` at the end of `server/sockets/sessions.messages.ts` (~2517); registered in `sessions.ts`, `shared/sockets/types.ts` (`Sockets.Sessions.PlayedDates`), `interest.ts` (`SCOPED_EVENTS` by `sessionId`, `GATED_EVENTS`), `typedSocket.ts`. Gate is the session detail's own: `checkSessionAccess`, `liveMessageWhere(m.rewindOrdinal)`, `laneViewWhere(laneViewFor(...))` (also hides `audience: 'owner'` and `{participants}` channels). Only channels whose `channelLoreRole` is `story`. Ordered by place in play (`metadata ->> 'copyOf'`, else id); `content` is not selected. A played date's scene is the session's scene on the same channel holding its first message. Empty when the session's timeline is off. Every reply carries `sessionId`.
2. **`shared/lorebooks/playedOrder.ts`**: `playedOrder(items, cap)`, pure, on the server. Consecutive messages on one day collapse into one played date; a return to an earlier day is a new one; undated messages are skipped and counted; `PLAYED_DATES_CAP` = 200 keeps the newest, each with its true `n`. One line per session, drawn on the line it reads now (NV2).
3. **`lineColumns.ts`**: fifth parameter `extraDates`; played dates join the axis as ticks while Played order is on; they never place or extend a line.
4. **`PlayedOrderOverlay.svelte`**: `part="drawing"` numbered marks (placed with `cursorAt`, a path; `aria-hidden`, clickable) and `part="list"` the same dates in words; a repeated date's mark is offset across the rail. `LineDrawing` hosts it in a `ViewportPortal target="front"`.
5. **Where it shows.** `LineNavigator`: a **Played order** toggle (`aria-pressed`, off at every open, never remembered), only when `wide` and there is at least one played date; the list sits under the drawing, before Undated. `LinePickerDialog` asks for the dates only while `open && drawing && !inWorkspace && timeline && sessionId != null`. `sessionId` is passed by `SessionLorebookReading` and `EditSessionForm`'s two mounts; the start form passes none.
6. **NV4.** `time/BranchChip.svelte` `remove()` switches to `survivingLineOf(id, branches, …)` (the only place that reset the line); the server's reply does not name the parent; nothing new added.
7. **NV5.** In `LinePickerDialog` the lone button reads **Close** beside **In use**, in both places (the timeline-off session side and the workspace).
8. **Docs.** `docs/sessions.md` (~580), `docs/lorebook-time.md:292`, STYLE-GUIDE §6.6, NOMENCLATURE §8 new row **Played order** · **played date** 🚧, the line picker row, §25.

## ★ Open (provisional)
1. The event `sessions:playedDates`; the terms **played date** / **Played order**.
2. The toggle **Played order** with the `Route` icon, in the direction row.
3. *Every date this session played, in the order it played them, drawn on the line it reads now: ‹line›.*
4. *Every date this session played, in the order it played them. The line it reads now, ‹line›, has nothing dated, so they are listed here only.*
5. *The newest ‹N› of ‹M› played dates.*
6. *1 message has no story date and is left out.* / *‹k› messages have no story date and are left out.*
7. Each row: *‹n› · ‹date› · ‹scene› · ‹count› messages*.
8. The cap of 200 keeps the newest, not the first.
9. The list sits under the drawing, not in the side column.
10. NV5 applied in both places.

## Tests (logs in the session scratchpad)
`nav-1e-final-1.log`: 273 files, 3,487 passed. `nav-1e-final-2.log`: 3 files, 77 passed. `nav-1e-tsc.log`: 0 errors. New: `playedOrder.test.ts` (9), `sessions.playedDates.int.test.ts` (6), `playedOrder.dom.test.svelte.ts` (12), five `lineColumns` cases, NV4/NV5 tests in `lineHosts` and `linePicker`.

## Assumptions
"The line it reads now" is the dialog's committed `branchId` prop (the form's current value, even before Save). Hidden messages count. Marks are not drawn when the session's line is undated; the list says so.

## Rules broken
A worker appended the handler to `sessions.messages.ts` with `cat >>`; the supervisor checked the diff.

## Outside the brief's file list
`sessions.ts` (registration lines), `BranchChip.svelte` and its tests (NV4), `docs/lorebook-time.md` (NV4).

## Noticed, not done
- No int test for another member's personal lane being excluded.
- If a peer deletes the line the workspace is reading, the workspace keeps the dead id (NV4 covers only your own Delete).
- `state_proxy_equality_mismatch` warnings in the dom tests (older, shared mount path).

## Scope review (2026-11-20): inside the brief; findings → `BRIEF-nav-1e-fix.md`
1. **(High) Scene names from another member's lane leak through `sceneName`.** `sceneNameOf` (end of `server/sockets/sessions.messages.ts`) matches a scene to a message by channel slug only, and the scene query has no lane filter; scenes are kept per canonical lane (`scenes/liveScenes.ts:1204-1226`). A visible message on `phone:3` can pick up the name of a scene on another member's `phone:2`. Dates and counts are fine (`laneViewWhere`).
2. **(Medium) The cap does not bound the read**: every live row of the session on every channel is selected, filtered and sorted in JS, and scenes are resolved as messages × scenes; `PLAYED_DATES_CAP` trims only the output.
3. **(Low) "line" used for messages** in `shared/sockets/types.ts` (`PlayedDates`) and the handler's comments (R1: here a line is a lorebook line).
4. **(Low, noticed) NV4**: correct for a fork of a fork; the switch happens before the server replies (as before this lane), so a refused Delete still moves the reader; a peer-deleted parent still listed gives a dead id.
Checked, no objection: NV1 reach, NV2 sentence and nothing automatic, NV5 text only, the gate equals `messagesPage`'s, every reply carries `sessionId`, the `cat >>` append left nothing broken.

## nav-1e-fix (2026-11-20): done
1. Scenes are read through `laneViewWhere(scenes.channel, laneView)` (the view that filters the messages) and matched on `canonicalChannel` (`sessions.messages.ts` ~2614–2637). Three int tests: another member's personal lane, a `main` message against a `main:2` scene, an owner-only channel's scene. Not run against the old code; the lead read the handler and the assertions: the lane filter and the canonical match are in place.
2. Story channels go into the SQL WHERE (`channelPrefixWhere` + `laneViewWhere`); ordered in SQL by the place key; only id, place, channel and clock columns; scenes resolved per lane by binary search. Still grows with length: every live story-channel message the asker may read is fetched (the cap trims the output); the scene walk is worst-case O(scenes) per message when many early scenes stay open.
3. "messages", not "lines", in the handler's and `PlayedDates`' comments.
- 30 files, 521 tests green (`nav-1e-fix-1.log`); `tsc` clean.
