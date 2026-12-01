# cpl-F design note (supervisor, 2026-11-24) — written before any worker typed

## F1 read aloud (CF8: an action-kind registration core finds by key)
- Catalogue `shared/speakMessage.ts`: the speak spec contributes a third action, key `read-aloud-on-settle` (`SPEAK_MESSAGE_ACTION_KEYS.readAloudOnSettle`), venue `form`, audience `{ see: [], act: [] }` — the summarize/close-out precedent: no listing offers it, nobody presses it. Label "Read replies aloud" (the card's own words), description one sentence. Same spec version 1.0.0 (doc change, hash pin moves; cpl-D1 precedent).
- `genres/defaults.ts`: `readAloud` registers only the two press actions (read-aloud, say-it-as) for all five genres, as today; new `readAloudOnSettle` registered by Story, Guide, Lair only (the genres that declare `speechReadAloud`). Boot re-projects genre rows; no migration, no boot pass.
- Host `speech/onMessageSettled.ts`: after the existing kind check and settings read (`readAloud === "off"` returns as today), and BEFORE the row read and `markPending`: one `effectiveRegistrations` read; go on only if the effective list holds an action registration whose action key is `read-aloud-on-settle` (mode not off) AND the `READ_ALOUD_ACTION` registration. Else return quietly (no mark, no flicker, no refused log).
  - Statements: a session whose Read aloud is Off (every genre without the field, and every earlier fixture) pays exactly today's reads, none new. With Read aloud on: one resolve, a cache hit in production (0); under Vitest's cache-off ~4.
  - Deviation from "zero statements" for Chat/DC/made-up genre: they keep today's settings read (unchanged); making them pay 0 would move every earlier fixture's totals, which may not be re-recorded.
  - Inline, never moved into settleRest (moving it would queue the speak start behind auto-advance's next reply).
- Settings card: the card stays drawn by the genre's fields (unchanged). New form-level sentence when the field is shown and the registration is absent/off: short for everyone, full for an administrator when a preset dropped it (the SUMMARIZER_OFF pattern). ★ name + sentences.
- Stored data: sessions with readAloud make/play keep speaking (core genres register it); second boot changes nothing (test). No genre version pin exists: every session reads current genre defaults. Plugin genres: none of the five showcase plugins declares speech fields: nothing changes.

## F2 scene hook (CF3, CF7: the group being there)
- `sessions/sceneSettings.ts` `sessionSceneContext`: its `sessionRoutineMode(SCENE_SUMMARIES)` call (= one `effectiveRegistrations`) becomes one direct `effectiveRegistrations` call deriving both `summaryRoutine` and new `sceneKeeping: boolean` — same statement count, cache on or off.
- `sceneKeeping` = any layer (genre defaults, preset-offered, effective) registers a routine on `core:spec/scene-boundaries` or `core:spec/scene-summaries` (Scene keeping's members, found by what they run; a preset or session that drops or switches off both keeps it, because the genre's defaults keep them — Story · Minimal). No new name, no key literal.
- `boundaryWatcher.ts` `watch()` and `followOpenSceneCast()`: return null when `!ctx.sceneKeeping` (after the context read they already make).
- Shipped genres: Story, Lair, DC have it (every preset); Chat and Guide write no scenes (mayPlace false, castRefresh false): the hook already does nothing there. Nothing a person sees changes for any shipped genre or preset.
- Deviation: a session without it still pays the context read (as today); "reads nothing" would move sceneLaneReference's Chat totals.
- End scene here: untouched. Shipped genres: unchanged. An installed plugin genre that writes scenes without Scene keeping (whodunit: writes.scenes true, default mode Suggested): today the newest-line press is offered at the next line; after, the cue stays pending. ★ (hide / bind anyway / leave + upgrade note).

## F3 goals — STOPPED after design (stop rule)
Person-visible differences no design avoids with today's seams:
1. The two sweep duties *Track goals* and *Mark goals reached* are on the sweep routine's card (`duties` node of `core:spec/story-sweep`, contract `core:task/sweep-duties@1` in con:). Leaving con: means leaving that contract; the catalogue declares no node contracts of its own and a spec cannot add switches to its own step: the only general seam left is a genre field (moves the switches to the genre card, boolean not mode). Smallest general addition ★: a duties step whose extra switches the spec declares (published SDK mechanism).
2. Hand tick (CP2 listener): the line and the notifications move after the annex view push (emit has no wait; host.ts annex write order).
3. A line written by a run through create-message fires message-created/completed/settled where insertLegacy fires nothing: it would take a turn (needs the general "not a turn" marker, CF6), run the scene hook, and be read aloud when Read aloud is on (a person hears the goal line). Needs the marker to also mean "not spoken", or a third general seam.
Designed, not built: CF6's two general steps, the announced-so-far field, the duty's move, the guard.
