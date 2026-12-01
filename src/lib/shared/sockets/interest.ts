/**
 * Socket interest — the shared contract between the client's interest
 * registry and the server's interest gate.
 *
 * **Interest** is a client's declared wish to receive one kind of event.
 * The client keeps ONE registry of it (`client/sockets/interest.svelte.ts`),
 * tells the server its full key list (`interest:sync`), and the server keeps
 * a per-socket **interest set**. Reply helpers consult that set — the
 * **interest gate** — before running a query or emitting a **gated event**.
 *
 * It is not a *lease*: that word means a model permission (NOMENCLATURE §10).
 * Interest never expires from silence; it ends when the socket disconnects.
 *
 * Every constant here is read by both sides, which is why it lives under
 * `shared/`.
 */

/** `event` or `event#scope`, e.g. `sessions:streamChunk#42`. */
export type InterestKey = string

/** Separator between the event name and an optional scope id. */
export const INTEREST_SCOPE_SEPARATOR = "#"

export function interestKey(
	event: string,
	scope?: string | number | null
): InterestKey {
	return scope == null || scope === ""
		? event
		: `${event}${INTEREST_SCOPE_SEPARATOR}${scope}`
}

export function parseInterestKey(key: InterestKey): {
	event: string
	scope: string | null
} {
	const at = key.indexOf(INTEREST_SCOPE_SEPARATOR)
	return at === -1
		? { event: key, scope: null }
		: { event: key.slice(0, at), scope: key.slice(at + 1) }
}

/** Where one scoped event keeps its scope. `null`/`undefined` means "not this one". */
export type InterestScopeExtractor = (
	payload: any
) => string | number | null | undefined

/**
 * 🚧 The scope of a gallery or sprite reply: the card's `characterId`, or
 * `member:<castMemberId>` when the reply is a cast member's.
 */
const ownerScope: InterestScopeExtractor = (payload) =>
	payload?.characterId ??
	(payload?.castMemberId != null ? `member:${payload.castMemberId}` : null)

/**
 * Where each scoped event's **interest scope** lives in its payload.
 *
 * This is the ONE extractor both sides use: the client fans a payload out to
 * `event#scope` subscribers with it, and the server reads the same field to
 * decide who wants the push. That is the whole point of the table — a client
 * that guesses a scope the server does not extract (or a server that extracts
 * one no client spells the same way) receives nothing at all, with no error
 * anywhere to say so. One table, read by both, is what makes that mismatch
 * impossible to introduce in one half.
 *
 * An event NOT listed here has no scope: every client declaring it gets every
 * payload, exactly as before scopes existed. Adding an entry is therefore safe
 * on its own — a bare declaration still matches every scope (see
 * `GATED_EVENTS` below) — and only a consumer that starts declaring
 * `event#id` narrows anything.
 *
 * ⚠ Each entry must name the field the SERVER actually broadcasts, not the one
 * the event is named after. `sessions:get` is the example: its payload carries
 * the session on `session.id`, so an extractor reading only `payload.sessionId`
 * here would return null for every successful reply and a `sessions:get#42` key
 * would match nothing. It reads BOTH, because the one reply with no session in
 * it carries the requested id beside the null instead.
 */
export const SCOPED_EVENTS: ReadonlyMap<string, InterestScopeExtractor> =
	new Map<string, InterestScopeExtractor>([
		// The streaming push: one row per chunk, broadcast to the session's
		// users. The scope is the row's own session, which every caller passes
		// a full `sessionMessages` row for.
		["sessionMessage", (payload) => payload?.sessionMessage?.sessionId],

		// `{ sessionId, id, content, reasoning }` — a mid-stream frame of one row.
		["sessionMessageDelta", (payload) => payload?.sessionId],

		// `{ sessionId }` and nothing else — the signal to re-read state.
		["state:changed", (payload) => payload?.sessionId],

		// `{ conversationId, message, change }` — a private conversation's
		// message arrived, changed or was removed (PLAN-private-messages). The
		// open conversation may declare its scope; the list declares it bare.
		["conversations:message", (payload) => payload?.conversationId],

		// `{ conversationId, messages, hasEarlier }` — a page of one
		// conversation, every reply carrying the id it answers.
		["conversations:open", (payload) => payload?.conversationId],

		// The session itself, so the id is normally on the row rather than
		// beside it. A NOT-FOUND reply has no session to read an id off, so the
		// server puts the requested id on `sessionId` for exactly that case
		// (`Sockets.Sessions.Get.Response`) and this falls through to it —
		// otherwise a view would have to hold a bare `sessions:get` to hear
		// "not found", and a bare key matches every other session's reply too.
		[
			"sessions:get",
			(payload) => payload?.session?.id ?? payload?.sessionId
		],

		// 🚧 pr-6: the member push, split from `sessions:get` so a push never
		// takes a page's reply branch. The same payload, so the same field:
		// the session's own id, else `sessionId` beside a null.
		[
			"sessions:refresh",
			(payload) => payload?.session?.id ?? payload?.sessionId
		],

		// `{ sessionId, personaId, personaName }`.
		// 🚧 pr-6 (B §B-2): `{ sessionId, genre }` — the one-genre read.
		["sessions:genreOf", (payload) => payload?.sessionId],
		// The played-dates read's reply: `{ sessionId, dates, total, undated, error? }`.
		["sessions:playedDates", (payload) => payload?.sessionId],

		["sessions:userTyping", (payload) => payload?.sessionId],

		// `{ sessionId, runId, status }` — a run's status changed or ended
		// (R-19). The sessions sidebar declares it BARE (every session it
		// lists); a session page may declare its own scope.
		["sessions:runStatus", (payload) => payload?.sessionId],
		// 🚧 M2a a6: `{ sessionId, runId, outcome, reason? }` — the run a press
		// started has ended; the session page relays it to its frames
		// (`run:ended`). Scoped to the session.
		["sessions:runEnded", (payload) => payload?.sessionId],

		// `{ sessionId, messageCount, lastMessage, updatedAt }` — the session's
		// list row moved. The sessions sidebar and the home page both declare
		// it BARE (every session they list); a session page may declare its
		// own scope.
		["sessions:rowChanged", (payload) => payload?.sessionId],

		// `{ sessionId, people }` — who of the session's people has it open
		// (W10). Only the session page declares it, scoped — and its holding
		// `sessions:attendance#<id>` is what "has it open" means to the push
		// (`server/sessions/attendance.ts`).
		["sessions:attendance", (payload) => payload?.sessionId],
		// 🚧 `{ sessionId, visible, acted }` — client → server only: a tab's
		// report on whether its person is playing the session (RGN11). The
		// server reads the session off it here (`server/sessions/attendance.ts`).
		["sessions:playing", (payload) => payload?.sessionId],

		// `{ sessionId, annex }` — the viewer's own annex view (R57).
		["sessions:annex", (payload) => payload?.sessionId],
		// 🚧 M0 (L9): `{ sessionId, annex }` — the viewer's lorebook-annex view.
		["sessions:lorebookAnnex", (payload) => payload?.sessionId],

		// 🚧 `{ sessionId, backdropMediaId }` — the session's backdrop moved
		// (a pipeline's `set-backdrop` or a person's `sessions:setBackdrop`).
		["sessions:backdropChanged", (payload) => payload?.sessionId],

		// `{ sessionId, groups, legacy }` — the session data panel's read
		// (the session's owner only, G6). Only the panel declares it, scoped.
		["sessions:annexInspect", (payload) => payload?.sessionId],

		// 🚧 `{ sessionId, members }` — the session's cast to take (G3, G4):
		// any member of the session. Only Edit session declares it, scoped.
		["sessions:castToTake", (payload) => payload?.sessionId],

		// `{ sessionId, event, payload, at }` — a package's event recorded in
		// the session (R56). Only the session page declares it, scoped.
		["sessions:recordedEvent", (payload) => payload?.sessionId],

		// `{ sessionId }` — a turn ranked the session's lore and the rollup
		// was written (R81). Only the session page declares it, scoped.
		["sessions:loreRanked", (payload) => payload?.sessionId],

		// A summarize run's frames and result (`sessions/summarize.ts`), each
		// carrying the run's `sessionId` top-level. Two tabs on two sessions
		// never cross-feed: the modal declares its own session's scope.
		// (`sessions:summarize:error` is a refusal, sent to the asking tab
		// alone and never gated.)
		["sessions:summarize:progress", (payload) => payload?.sessionId],
		["sessions:summarize:complete", (payload) => payload?.sessionId],

		// `{ sessionId, startedFromLayoutPresetId, startedFromUpdated, … }` —
		// a layout this session started from moved (brief 6b of the layout
		// plan). Pushed per person by `sessions/startedFromPush.ts`, and the
		// reply when a page asks; the session page declares its own scope,
		// so nothing is built for a tab on another session.
		[
			"sessions:panelLayout:startedFromUpdated",
			(payload) => payload?.sessionId
		],

		// `{ sessionId, channel, venues }` — the session's action list (U5e):
		// the reply to `sessions:actions` and the push every finished run
		// makes (`pushSessionActions`). A session page declares its own
		// scope, so a tab on another session is neither sent this one's list
		// nor has one built for it.
		["sessions:actions", (payload) => payload?.sessionId],
		// 🚧 Stage B (sense-b2): the "This session only" card's two lists. A
		// pressed or automatic Apply and a take-back re-send both to every
		// member of the session, each with that member's `mayApply`; the
		// payload's `sessionId` is the scope.
		["sessions:overlayItems", (payload) => payload?.sessionId],
		["sessions:appliedBatches", (payload) => payload?.sessionId],

		// The run's progress card, pushed from three places — the reply path
		// (`server/utils/runReply.ts`: one `runStarted`, then a
		// `progress` per step) and the triggered-function path
		// (`server/sockets/sessions.ts`: `runStarted`, the throttled
		// `onProgress` sink, and the terminal `{ done: true }` in its `finally`,
		// which carries `sessionId` exactly like the others). Every emit builds
		// its payload around a top-level `sessionId` beside the `runId`, so a
		// tab reading another session is not shown this one's card.
		["pipelines:runStarted", (payload) => payload?.sessionId],
		["pipelines:progress", (payload) => payload?.sessionId],

		// Cast (slice 4). The entity rides the reply; a NOT-FOUND reply carries
		// the requested id beside its null, the `sessions:get` treatment.
		[
			"characters:get",
			(payload) => payload?.character?.id ?? payload?.characterId
		],
		// Gallery replies and cascades carry the owner id top-level: the card's `characterId`, or a cast
		// member's `castMemberId` (scoped as `member:<id>`).
		["characters:listGallery", ownerScope],
		["characters:uploadGalleryImage", ownerScope],
		["characters:deleteGalleryImage", ownerScope],
		// Sprites: every reply and cascade carries the owner id top-level (card or
		// member, as above).
		["characters:listSprites", ownerScope],
		["characters:createSpriteSet", ownerScope],
		["characters:updateSpriteSet", ownerScope],
		["characters:deleteSpriteSet", ownerScope],
		["characters:uploadSprite", ownerScope],
		["characters:addStandardSprites", ownerScope],
		["characters:updateSprite", ownerScope],
		["characters:deleteSprite", ownerScope],
		["characters:reorderSprites", ownerScope],
		["characters:testSprite", ownerScope],
		// 🚧 Fill empty sprites (I5): the form preview, the start ack and
		// the run's progress pushes all carry the card's id top-level.
		["characters:previewSpriteFill", (payload) => payload?.characterId],
		["characters:fillSprites", (payload) => payload?.characterId],
		["characters:spriteFill", (payload) => payload?.characterId],
		// 🚧 Re-express from neutral (§6.3): the whole list, like every write.
		["characters:expressSprite", (payload) => payload?.characterId],
		// 🚧 Generate portrait (I8): the preview, the start ack, the run's
		// progress pushes and the likeness pick carry the card's id top-level.
		["characters:previewPortrait", (payload) => payload?.characterId],
		["characters:generatePortrait", (payload) => payload?.characterId],
		["characters:portrait", (payload) => payload?.characterId],
		["characters:setLikenessImage", (payload) => payload?.characterId],
		// 🚧 Describe from image (D1): the probe and the run's answer.
		["characters:describeLikeness", (payload) => payload?.characterId],
		// `characters:setFolder` answers with the character it moved, so a
		// panel open on one character hears about that one and no other. The
		// id is top-level beside the ack, the not-found treatment.
		["characters:setFolder", (payload) => payload?.characterId],

		// Content (slice 5). A book's replies and cascades carry `lorebookId`
		// top-level; an entry row carries its book on `entry.lorebookId`; a
		// NOT-FOUND `lorebooks:get` echoes the requested id beside its null.
		["lorebooks:bindingList", (payload) => payload?.lorebookId],
		[
			"lorebooks:get",
			(payload) => payload?.lorebook?.id ?? payload?.lorebookId
		],
		["entries:list", (payload) => payload?.lorebookId],
		// Story time (DESIGN-story-time P5): every reply is the whole book's
		// calendar and clocks, `lorebookId` top-level.
		["lorebooks:storyTime", (payload) => payload?.lorebookId],
		["lorebooks:checkCalendar", (payload) => payload?.lorebookId],
		["lorebooks:setCalendar", (payload) => payload?.lorebookId],
		["lorebooks:setClock", (payload) => payload?.lorebookId],
		// The book's lines alone (plan B6): `lorebookId` top-level.
		["lorebooks:lines", (payload) => payload?.lorebookId],
		// The lines' dated points and the asker's sessions on them: `lorebookId` top-level.
		["lorebooks:lineSpans", (payload) => payload?.lorebookId],
		// Amendments (2026-09-23). Every verb — create, update, delete, fork,
		// rename/delete a branch, place, unplace — answers with the SAME
		// whole-book `amendments:list` (see `server/sockets/amendments.ts`),
		// never under its own name, so `list` is the one event to scope. (The
		// eight verbs sat here and in `GATED_EVENTS` until 2026-09-28: names
		// nothing emits.)
		["amendments:list", (payload) => payload?.lorebookId],
		["amendments:moveDownTheTree", (payload) => payload?.lorebookId],
		// 🚧 Update ‹member› to card ‹label› (lane cv-member2): `lorebookId` top-level.
		[
			"lorebooks:updateMemberToCardVersion",
			(payload) => payload?.lorebookId
		],
		["entries:counts", (payload) => payload?.lorebookId],
		// 🚧 A book's rules lists and its rules library (PLAN-lorebook-kinds
		// §C): `lorebookId` top-level on every reply.
		["entries:types", (payload) => payload?.lorebookId],
		["lorebooks:library", (payload) => payload?.lorebookId],
		["entries:copyFromLibrary", (payload) => payload?.entry?.lorebookId],
		["entries:recentDecisions", (payload) => payload?.lorebookId],
		["entries:delete", (payload) => payload?.lorebookId],
		["entries:create", (payload) => payload?.entry?.lorebookId],
		["entries:update", (payload) => payload?.entry?.lorebookId],
		// 🚧 Whether a run in progress may update an entry: `lorebookId` top-level.
		["entries:earmark", (payload) => payload?.lorebookId],
		// 🚧 The Edit history's four replies: `lorebookId` top-level.
		["entries:redlines", (payload) => payload?.lorebookId],
		["entries:restoreRedline", (payload) => payload?.lorebookId],
		["entries:clearRedlines", (payload) => payload?.lorebookId],
		["entries:redlineCount", (payload) => payload?.lorebookId],
		// 🚧 A card version's or a cast version's Edit history: `characterVersionId` top-level.
		["characterVersions:redlines", (payload) => payload?.characterVersionId],
		["characterVersions:restoreRedline", (payload) => payload?.characterVersionId],
		["characterVersions:clearRedlines", (payload) => payload?.characterVersionId],
		// 🚧 A scene's Edit history: `lorebookId` top-level.
		["scenes:redlines", (p) => p?.lorebookId],
		["scenes:restoreRedline", (p) => p?.lorebookId],
		["entries:iterateNext", (payload) => payload?.entry?.lorebookId],
		// `{ success, lorebookId, typeId }` — the reorder reply (E-6). The
		// entry channel declares its book's scope and filters on the type.
		["entries:updatePositions", (payload) => payload?.lorebookId],
		["bindingSuggestions:list", (payload) => payload?.lorebookId],
		// 🚧 A lorebook's own stats (plan places-graph L4): the place editor's
		// Stats section. Both replies are the place's whole read, `lorebookId`
		// top-level; the refusals carry it too, and stay ungated.
		["lorebookState:get", (payload) => payload?.lorebookId],
		["lorebookState:set", (payload) => payload?.lorebookId],
		// 🚧 Who knows which entry (`entryKnowledge:*`): `lorebookId`
		// top-level on every reply; the refusals carry it too, and stay ungated.
		["entryKnowledge:list", (payload) => payload?.lorebookId],
		["entryKnowledge:setCommonKnowledge", (payload) => payload?.lorebookId],
		["entryKnowledge:setTie", (payload) => payload?.lorebookId],
		// 🚧 A card's own stats (card dowry §B.4): the character form's Stats
		// tab. The three replies are the card's whole read and the push is
		// `{ characterId }` — `characterId` top-level on every one; the
		// refusals carry it too, and stay ungated.
		["cardState:get", (payload) => payload?.characterId],
		["cardState:set", (payload) => payload?.characterId],
		["cardState:setSheets", (payload) => payload?.characterId],
		["cardState:changed", (payload) => payload?.characterId],
		// `{ lorebookId, sessionId, orphanedBindings }`.
		["bindingCheck:result", (payload) => payload?.sessionId],

		// Session-adjacent (slice 6): declared by the lorebook workspaces and
		// the session page. Every producer puts the scope on the payload —
		// `scenes:list` / `scenes:scenedMessageIds` their `sessionId`,
		// `scenes:listByLorebook` its `lorebookId` (missing until 2026-09-28,
		// which silenced every lorebook-side scene list), the compile frames
		// their `historyEntryId`. A reply without it resolves to null and a
		// scoped subscriber hears nothing.
		["scenes:listByLorebook", (payload) => payload?.lorebookId],
		["scenes:list", (payload) => payload?.sessionId],
		["scenes:scenedMessageIds", (payload) => payload?.sessionId],
		["scenes:process:progress", (payload) => payload?.sceneId],
		["scenes:process:complete", (payload) => payload?.sceneId],
		["scenes:process:error", (payload) => payload?.sceneId],
		// 🚧 Live scenes (PROPOSAL-live-scenes §14): a boundary write answers
		// with the scene and its `sessionId` (`LiveSceneReply`), so only a
		// tab reading that session hears it — the session page's widget asks
		// (`sessionPage/pageAsks.ts`) declare `event#<sessionId>`.
		["scenes:open", (payload) => payload?.sessionId],
		["scenes:close", (payload) => payload?.sessionId],
		["scenes:moveBoundary", (payload) => payload?.sessionId],
		// 🚧 Lane E: a merge answers the same way.
		["scenes:merge", (payload) => payload?.sessionId],
		// 🚧 Live scenes, lane D: the cues and the settings a session's page
		// holds, and the Chronicle's open-scene read and summary asks — each
		// answered with the session's `sessionId`.
		["scenes:cues", (payload) => payload?.sessionId],
		["scenes:decideCue", (payload) => payload?.sessionId],
		["scenes:processAll", (payload) => payload?.sessionId],
		["scenes:openScenes", (payload) => payload?.sessionId],
		["scenes:compile:progress", (payload) => payload?.historyEntryId],
		["scenes:compile:complete", (payload) => payload?.historyEntryId],
		["narrativeGraph:list", (payload) => payload?.lorebookId],
		[
			"narrativeGraph:duplicateCandidates",
			(payload) => payload?.lorebookId
		],
		["narrativeGraph:listMergeLogs", (payload) => payload?.lorebookId],
		["vectorization:itemUpdated", (payload) => payload?.lorebookId],
		// The indexing notice's status (`RagNotice.svelte`): `sessionId`
		// top-level on every arm, so one session's reply never settles the
		// notice of another (playtest item 8).
		["vectorization:checkRagStatus", (payload) => payload?.sessionId],
		// `{ id, uuid, rev, frame }` — the media row that changed.
		["media:changed", (payload) => payload?.id],
		// The admin plugins page opens one plugin's panel at a time.
		["plugins:permissions", (payload) => payload?.pluginId],
		["plugins:getSettings", (payload) => payload?.pluginId],
		// `{ id, ownerId, src }` — an authored component changed (C6, P4).
		// Scoped by its OWNER id (`authored.<id>`), the half of a panel's
		// widget id a session page already holds; a bare key hears every one.
		["components:changed", (payload) => payload?.ownerId],

		// Connections (slice 8). The document-view edit page opens one
		// endpoint; the success reply carries it on `connection.id`. Not-found
		// is an `error` throw in this handler rather than a null reply, so
		// there is no id to echo beside a null — the `sessions:get` fallback
		// is kept for the day one is added.
		[
			"connections:get",
			(payload) => payload?.connection?.id ?? payload?.connectionId
		]
	])

/** Does this event carry a scope the two sides can agree on? */
export function isScopedEvent(event: string): boolean {
	return SCOPED_EVENTS.has(event)
}

/**
 * The interest scope this payload is about, as a string, or null.
 *
 * Always a string when there is one, because an interest key is text: a scope
 * extracted as the number 42 and a scope declared as the string "42" have to be
 * the same key or the gate closes on a client that is listening.
 */
export function scopeOfPayload(event: string, payload: unknown): string | null {
	const extract = SCOPED_EVENTS.get(event)
	if (!extract) return null
	const raw = extract(payload)
	if (typeof raw === "number")
		return Number.isFinite(raw) ? String(raw) : null
	if (typeof raw === "string") return raw === "" ? null : raw
	return null
}

/**
 * The authored-component verbs (C6, P4, `sockets/components.ts`) — every one
 * admin-only and behind `SP_PLUGINS_ENABLED`. Their replies are gated and
 * their keys restricted; their `:error`s are neither (rule 1 below).
 */
export const COMPONENT_ADMIN_EVENTS: readonly string[] = [
	"components:coreList",
	"components:coreSource",
	"components:list",
	"components:get",
	"components:clone",
	"components:create",
	"components:save",
	"components:revertDraft",
	"components:preview",
	"components:setEnabled",
	"components:reviewScopes",
	"components:delete",
	"components:export",
	"components:importPreview",
	"components:import"
]

/**
 * Event namespaces whose handlers are admin-only, every one of them.
 * A key under one of these is **restricted interest**: the client registry
 * refuses to declare it for a non-admin, and the server drops it from a
 * non-admin socket's sync. Defence in depth — the handlers' own admin checks
 * remain the boundary.
 *
 * Only whole families belong here. A family with even one non-admin reader
 * (e.g. `connections:` — reads are for everyone, writes are admin) must NOT
 * be listed, or non-admins go dark on it.
 *
 * ⚠ A family listed here takes its `{event}:error` events with it, since they
 * carry the same prefix. That is the intended reading — a non-admin who cannot
 * hold the key has no surface that emits the request either (ruling 6b) — but
 * it is why the bar for listing one is EVERY handler, not most of them.
 *
 * ## Verified 2026-09-14, handler by handler
 *
 * Kept — every handler in the namespace refuses a non-admin:
 *   - `backups:`      `sockets/backups.ts`, 3 handlers, all `requireAdmin`.
 *   - `tunnels:`      `sockets/tunnels.ts`, 4 handlers, all `isAdmin`.
 *   - `allowedHosts:` `sockets/allowedHosts.ts`, 1 handler, `isAdmin`. There is
 *                     no write handler at all — see that file on why.
 *   - `invites:`      `sockets/invites.ts`, 3 handlers, all `isAdmin`.
 *
 * Added — same check, same result:
 *   - `koboldcpp:`    `sockets/koboldcpp.ts`, 34 handlers, all `isAdmin`; the
 *                     three progress/status emitters are registered only when
 *                     `socket.user?.isAdmin`. (Its two `systemSettings:update…`
 *                     handlers live in that file but are not in this family.)
 *   - `ollama:`       `sockets/ollama.ts`, 13 handlers, all `isAdmin`.
 *   - `ner:`          `sockets/ner.ts`, 1 handler (`ner:status`), `isAdmin`.
 *   - `plugins:`      `sockets/plugins.ts`, 17 handlers, all `requireAdmin`;
 *                     `sockets/pluginPackages.ts`, 2 more, admin as well.
 *   - `sessionGenres:` `sockets/sessionAdmin.ts`, 6 handlers, all `adminOnly`.
 *
 * Removed:
 *   - `sessionAdmin:` matched NOTHING. No event in the application is spelled
 *     that way; `sockets/sessionAdmin.ts` registers `sessionGenres:*`,
 *     `sessionPresets:*` and `sessions:adminList`. Replaced by
 *     `sessionGenres:`, the part of it that is wholly admin-only.
 *   - `activity:` is every user's OWN activity stream —
 *     `activityStore.getFor(userId, isAdmin)`, and dismiss/cancel accept the
 *     owner. Restricting it would blind every non-admin to their own cards.
 *
 * Rejected, with the handler that disqualifies each:
 *   - `systemSettings:`  `systemSettings:get` has no role check; every client
 *                        reads it.
 *   - `vectorization:`   `vectorization:checkRagStatus` and
 *                        `…:setSessionRagIgnored` have no role check.
 *   - `users:`           `users:current`, `users:setTheme`, `users:current:*`
 *                        are self-service.
 *   - `totp:`            everything but `totp:adminClear` is self-service.
 *   - `sessionPresets:`  `sessionPresets:list` deliberately serves a non-admin
 *                        the filtered picker list.
 *   - `pipelines:` — mixed by design.
 *   - `connections:`  every one of its 19 handlers refuses a non-admin today
 *                     (11 inline, 3 via `connectionScriptsGate`, 5 via
 *                     `modelGate`), so it would pass the handler test — but
 *                     it is kept OFF the list by ruling (the connections
 *                     handover, 2026-09-15): session-side surfaces such as
 *                     `EditSessionForm` hold `connections:list` under their
 *                     own admin guard, and a family that a non-admin view can
 *                     legitimately ask about must not be one the registry
 *                     refuses outright. Revisit only with a ruling.
 */
export const RESTRICTED_INTEREST_PREFIXES: readonly string[] = [
	"backups:",
	"tunnels:",
	"allowedHosts:",
	"invites:",
	"audiocpp:",
	"koboldcpp:",
	"ollama:",
	"ner:",
	"plugins:",
	"sessionGenres:",
	// Slice 6/7 (2026-09-15), every handler verified admin-only. `images:` is
	// NOT here: `profileSchema` needs only a login and `cancel` only ownership.
	"import:",
	"taskQueue:",
	"completionTemplates:",
	"samplingConfigs:",
	// 🚧 `sockets/workflows.ts` (DESIGN-image-generation §4.12): every
	// handler `requireAdmin`.
	"workflows:",
	// Slice 8 (2026-09-15): `sockets/connectionDefaults.ts`, 2 handlers, both
	// `requireAdmin`; no read-shaped surface exists for anyone else.
	"connectionDefaults:",
	// I12 (2026-10-12): `sockets/loadouts.ts` — every `loadouts:` handler and
	// the matting pair (`localModels:`) are `requireAdmin`.
	"loadouts:",
	"localModels:",
	// The admin overhaul (2026-09-27): `sockets/adminOverview.ts`, one
	// handler, admin-only. Read by `client/admin/adminHealth.svelte.ts`.
	"admin:",
	// Admin › Updates (2026-10-01): `sockets/updates.ts`, 5 handlers, all
	// `requireAdmin`; the `updates:progress` push goes to admin sockets only.
	"updates:",
	// C6 P4 (2026-09-26): `sockets/components.ts`, every VERB admin-only — but
	// NOT the `components:` prefix: `components:changed` is the push every
	// session page (any user's) hears when a widget it draws was rebuilt.
	...COMPONENT_ADMIN_EVENTS
]

export function isRestrictedInterest(key: InterestKey): boolean {
	return RESTRICTED_INTEREST_PREFIXES.some((p) => key.startsWith(p))
}

/**
 * 🚧 (M2b/M2c) The **applet API**'s answers — the person-facing doors behind an
 * applet's `user-annex` and library requests (`sockets/userAnnex.ts`,
 * `appletLibrary.ts`, `appletSessions.ts`). Any signed-in person asks them:
 * each handler resolves the person from the socket and narrows by the plugin's
 * grant and `personMay`. So the family is NOT under a restricted prefix — the
 * way `pluginActions:` / `pluginCatalogs:` / `pluginUserSettings:` sit outside
 * the admin-only `plugins:` (they were `plugins:*` until E's M2c gate found a
 * non-admin's frame never heard its answer). Their `:error` siblings likewise.
 * ⚠ Not the `applet:<what>:<level>` permission keys (a manifest's grants).
 */
export const APPLET_API_EVENTS = Object.freeze([
	"appletApi:userAnnex",
	"appletApi:libraryCharacters",
	"appletApi:updateCharacter",
	"appletApi:libraryLorebooks",
	"appletApi:librarySessions",
	"appletApi:updateSession"
] as const)

/**
 * Events the interest gate applies to. Everything NOT listed keeps the room
 * emit it has today, so the migration has no dark period.
 *
 * ## The three rules for adding one
 *
 * 1. **Never gate an `:error` event.** `client/components/Layout.svelte`'s
 *    `socket.onAny(handleAnyEvent)` toasts every otherwise-unhandled
 *    `*:error`, and a catch-all declares interest in nothing. A gated error
 *    event would therefore reach a client that has no specific listener as
 *    silence — the one failure a request cannot recover from (plan ruling 2:
 *    gate outputs, never failures). Only SUCCESS events belong here.
 * 2. **Only when the LAST consumer is on the registry.** A consumer still on
 *    `socket.on` declares nothing, so gating its event makes it go dark.
 *    Every entry below names the file(s) that consume it; adding an entry
 *    means having grepped `on("<family>:` across `src/lib/client` and
 *    `src/routes` first.
 * 3. **Grouped by family, with its consumers on one line.** The group is the
 *    unit a later slice extends and the unit a reviewer checks.
 * 4. **A scoped event is gated per scope.** A client wanting one session
 *    declares `event#id`; a bare declaration means every scope. The scope comes
 *    from `SCOPED_EVENTS` above on both sides, so an event listed there is
 *    gated for the scope its payload names — and an event with no entry is
 *    gated for all of them, which is what every event added before phase 3 is.
 *
 * ## Phase 2, slice 1 (2026-09-14)
 *
 * `state:configure` flows through the same `settled()` helper as the four
 * state writes below and its consumer is on the registry too, but nothing in
 * the application sends it yet — left ungated until it has a caller.
 */
export const GATED_EVENTS: ReadonlySet<string> = new Set<string>([
	// language: — consumers: client/i18n/state.svelte.ts (the UI translation
	// runtime; the shells' `registerLanguageSocket` is the same module).
	"language:catalog",

	// widgetStyles: — consumers: client/stores/widgetStyles.svelte.ts.
	// `:update` and `:delete` have no listener at all — the store reads the
	// re-sent `:list` instead — so gating them skips a reply nobody ever read.
	"widgetStyles:list",
	"widgetStyles:create",
	"widgetStyles:update",
	"widgetStyles:delete",
	"widgetStyles:clone",

	// state: — consumers: client/state/sessionState.svelte.ts.
	// `state:changed` is SCOPED (see `SCOPED_EVENTS`): the store declares
	// `state:changed#<sessionId>` for the session it has open, so a tab looking
	// at another session is not asked to re-read this one's state — and the
	// two roster reads behind the broadcast are skipped when no tab anywhere
	// has that session open.
	"state:get",
	"state:ledger",
	"state:attributes",
	"state:setAttributePicks",
	"state:setCarry",
	"state:proposals",
	"state:changed",
	"state:set",
	"state:decide",

	// backups: — consumers:
	// client/components/settingsTabs/DataSettingsTab.svelte (Settings → Data).
	// Restricted interest as well (see RESTRICTED_INTEREST_PREFIXES), so a
	// non-admin holds no key here and the tab sends no request either.
	"backups:list",
	"backups:create",
	"backups:delete",

	// updates: — consumers: client/admin/sections/updates/Page.svelte (on the
	// registry). Restricted interest too. `updates:progress` is pushed with
	// `emitToInterested` while a download runs, to admin sockets only.
	"updates:get",
	"updates:download",
	"updates:cancel",
	"updates:discard",
	"updates:apply",
	"updates:progress",

	// sessions: — slice 2 (2026-09-14). Consumers, all on the registry:
	// routes/sessions/[id]/+page.svelte, routes/+page.svelte, the four
	// routes/document-view/sessions/** pages, routes/admin/{sessions,pipelines,
	// pipelines/[slug]}/+page.svelte, client/components/sidebars/
	// SessionsSidebar.svelte, client/components/sessionForms/{EditSessionForm,
	// SessionViewPanel}.svelte, client/lorebooks/LorebooksWorkspace.svelte,
	// client/components/lorebookForms/EntryFireTest.svelte,
	// client/components/modals/SummarizeLoreModal.svelte.
	// `sessions:get` and `sessions:userTyping` are SCOPED (see SCOPED_EVENTS);
	// a page declares `sessions:get#<id>` and, because a not-found reply carries
	// the requested id beside its null session, holds no bare key at all.
	// Every success event of the family is listed — including the ones with no
	// listener anywhere (`functionCandidates`, `bindFunction`, `panelLayout:set`,
	// `surfaceIntent`): gating a reply nobody reads is the point, and an emitter
	// that later gains a consumer gains it through the registry. NOT listed:
	// `sessions:removedAsGuest`, which sessions.ts sends with a raw room emit
	// that never passes the gate — listing it here would claim a gate it has not.
	// Every `sessions:*:error` stays out, like every other error event.
	"sessions:accountVisibility",
	// The viewer's annex view (R57, V1c) — consumer: the session page,
	// SCOPED, which hands it to its widgets as `annex.v1`.
	"sessions:annex",
	// 🚧 M0 (L9) — consumer: the session page, SCOPED, which hands it to its
	// widgets as `lore.v1.annex`.
	"sessions:lorebookAnnex",
	// The session data panel's read — consumer: client/components/
	// sessionForms/SessionAnnexPanel.svelte, SCOPED. Its `:error` twin is
	// never gated.
	"sessions:annexInspect",
	// 🚧 The session's cast to take (G3, G4) — consumer: client/components/
	// sessionForms/EditSessionForm.svelte, SCOPED.
	"sessions:castToTake",
	// Who of the session's people has it open (W10) — consumer: the session
	// page, SCOPED, which hands it to its widgets as `attendance.v1`. Its
	// key is also the push's own signal of who is here.
	"sessions:attendance",
	// 🚧 The session's backdrop moved — consumer: the session page, SCOPED,
	// which hands it to its widgets on the `session` section.
	"sessions:backdropChanged",
	"sessions:actions",
	"sessions:actionsSeen",
	"sessions:addGuest",
	"sessions:addPersona",
	"sessions:adminList",
	"sessions:bindFunction",
	"sessions:branch",
	"sessions:create",
	// 🚧 The overlay review (§26) — consumer: SessionViewPanel's changes card.
	"sessions:overlayItems",
	"sessions:applyOverlay",
	// 🚧 Stage B (sense-b2): what was applied from this session, and taking
	// one Apply back — consumer: SessionViewPanel's changes card.
	// `sessions:appliedBatches` is SCOPED (see SCOPED_EVENTS).
	"sessions:appliedBatches",
	"sessions:takeBackApply",
	// 🚧 pr-6 (B §B-4): Share as a lorebook (replaces createLorebookFromPhantom)
	// and Merge ‹book› into these notes — consumers: the Session notes row's ⋯,
	// SessionViewPanel's ⋯, EditSessionForm's notes button. Bare, not scoped.
	"sessions:shareAsLorebook",
	"sessions:foldInParent",
	// 🚧 pr-6 (B §B-5, §B-6): Archive / Unarchive / Close out — consumer:
	// SessionViewPanel's ⋯; Close out also the session page's catch-up notice.
	// Bare, not scoped.
	"sessions:archive",
	"sessions:unarchive",
	"sessions:closeOut",
	// 🚧 On revision's sentence for the delete confirmation (§28) —
	// consumer: the session page's message controls, through its inbox.
	"sessions:revisionNotice",
	"sessions:delete",
	"sessions:functionCandidates",
	"sessions:functions",
	"sessions:genres",
	// 🚧 pr-6 (B §B-2): the one-genre read — consumer: the session page,
	// SCOPED (`sessions:genreOf#<id>`).
	"sessions:genreOf",
	"sessions:get",
	// 🚧 pr-6: the member push (`pushSessionToParticipants`) — consumer: the
	// session page's inbox, SCOPED (`sessionPageData.svelte.ts`).
	"sessions:refresh",
	"sessions:getNarratorName",
	"sessions:setFavorite",
	// The L4 verbs (brief 6a: make a copy, share, save changes to, the
	// new-session layout) — consumer: the session page's layout editor,
	// which adopts each answer's refreshed list.
	"sessions:layoutPreset:clone",
	"sessions:layoutPreset:delete",
	"sessions:layoutPreset:rename",
	"sessions:layoutPreset:save",
	"sessions:layoutPreset:setNewSessionLayout",
	"sessions:layoutPreset:share",
	"sessions:layoutPreset:update",
	"sessions:layoutPreset:usage",
	"sessions:list",
	// The lore-ranked push (R81) — consumer: the session page, SCOPED, which
	// hands it to its widgets as `lore:ranked`.
	"sessions:loreRanked",
	// One widget's page of lines (`messages` request, D7 ruling A) — consumer: the session page, matched by requestId.
	// The channel lanes under a channel (`channel-lanes` request) — consumer: the session page, matched by requestId.
	"sessions:channelLanes",
	// 🚧 Read to here on a channel lane (2026-10-17) — consumer: the session page, which adopts the channels view.
	"sessions:laneRead",
	"sessions:messagesPage",
	// The played dates (order the session played its story dates in) — consumer: lorebooks/navigator/LinePickerDialog.svelte.
	"sessions:playedDates",
	"sessions:panelLayout:get",
	"sessions:panelLayout:set",
	// The copy model's one replace verb (Start from · Start again from ·
	// Reset to genre default layout · Start from scratch) — consumer: the
	// session page, which re-seeds its layout from the answer.
	"sessions:panelLayout:startFrom",
	// **Updated**, live (brief 6b) — consumer: the session page, SCOPED,
	// which relabels its editor from it. Pushed, and answered when asked.
	"sessions:panelLayout:startedFromUpdated",
	"sessions:pipelines",
	"sessions:presetStatus",
	"sessions:promptTokenCount",
	"sessions:reassignRemovedParticipant",
	// A package's recorded event (R56, E1d) — consumer: the session page,
	// SCOPED, which hands it to its widgets as `event:recorded`.
	"sessions:recordedEvent",
	"sessions:removeGuest",
	// The list-row push — consumers: client/components/sidebars/
	// SessionsSidebar.svelte and routes/+page.svelte, both on the patch store
	// (client/sessions/sessionRowPatches.svelte.ts).
	"sessions:rowChanged",
	// The run status push (R-19, 2026-09-16) — consumers:
	// client/components/sidebars/SessionsSidebar.svelte, on the registry, and
	// the session page's inbox, SCOPED (its waiting row, `pendingReply.ts`).
	"sessions:runStatus",
	// 🚧 M2a a6 — the end of a press's run, with its outcome: the session page relays it to frames as `run:ended` (U's client half).
	"sessions:runEnded",
	"sessions:saveDraft",
	"sessions:setCastSeatEnabled",
	"sessions:setEnvoySeat",
	"sessions:setFunction",
	"sessions:sideCharacterOptions",
	"sessions:summarize",
	"sessions:summarize:complete",
	"sessions:summarize:progress",
	"sessions:surfaceIntent",
	"sessions:fireAction",
	"sessions:fireNarratorResponse",
	"sessions:typing",
	"sessions:update",
	"sessions:upgradeGenre",
	"sessions:userTyping",
	"sessions:view",

	// pipelines: — slice 3 (2026-09-14). A MIXED family (26 admin-only, 28 open
	// handlers), so it is NOT a restricted prefix. Consumers, all on the registry:
	// client/components/pipelines/** (RunProgressCard, PipelineReviewModal,
	// inspector/RunInspector, workspace/*, PipelineConfigOptions),
	// client/components/media/MediaManagerTab.svelte,
	// client/components/lorebookForms/EntryFireTest.svelte,
	// client/lorebooks/editor/retrievalReadout.svelte.ts,
	// client/components/admin/{TemplateChangeForm,TemplateChangelist}.svelte,
	// routes/sessions/[id]/+page.svelte, routes/pipelines/library/+page.svelte,
	// routes/admin/{pipelines,pipelines/[slug],pipelines/events,configurations,session-presets/[id],
	// prompts,prompts/[id],scripts,scripts/new,scripts/[id]}/+page.svelte.
	// `runStarted` and `progress` are SCOPED on sessionId (see SCOPED_EVENTS);
	// `reviewRequested`/`reviewClosed` and `capPauseRequested`/`capPauseClosed`
	// travel through the review transport in sockets/pipelines.ts, which
	// honours this set like broadcastHelpers does.
	// The write handlers answer ONLY through the cascaded `pipelines:get`, so a
	// view that can write must hold that key — every converted one does. Every
	// success event of the family is listed, including the ones no client reads
	// (`validateTemplate`, the `cancelRun`/`resolveReview` acks).
	"pipelines:artifactRuns",
	"pipelines:cancelRun",
	"pipelines:capPauseClosed",
	"pipelines:capPauseRequested",
	"pipelines:capPauses",
	"pipelines:catalogue",
	"pipelines:clearLeftoverPick",
	"pipelines:clearOption",
	"pipelines:cloneContextTemplate",
	"pipelines:clonePrompt",
	"pipelines:cloneScript",
	"pipelines:composite:delete",
	"pipelines:composite:save",
	"pipelines:createContextTemplate",
	"pipelines:createPrompt",
	"pipelines:createScript",
	"pipelines:deleteContextTemplate",
	"pipelines:deletePrompt",
	"pipelines:deleteScript",
	"pipelines:detail",
	"pipelines:document",
	"pipelines:draft:get",
	"pipelines:draft:put",
	"pipelines:draft:discard",
	"pipelines:draft:preview",
	"pipelines:draft:publish",
	"pipelines:eventMap",
	"pipelines:exportScripts",
	"pipelines:fork",
	"pipelines:get",
	"pipelines:importScripts",
	"pipelines:leftoverPicks",
	"pipelines:library",
	"pipelines:libraryClonePrompt",
	"pipelines:libraryCloneTemplate",
	"pipelines:libraryCreateTemplate",
	"pipelines:libraryDeletePrompt",
	"pipelines:libraryDeleteTemplate",
	"pipelines:librarySetPubLayout",
	"pipelines:libraryUpdatePrompt",
	"pipelines:libraryUpdateTemplate",
	"pipelines:libraryUseEverywhereCounts",
	"pipelines:libraryVariable",
	"pipelines:libraryVariables",
	"pipelines:list",
	"pipelines:messageExplain",
	"pipelines:moveLeftoversIntoTemplate",
	"pipelines:presetVariableLayouts",
	"pipelines:previewRetrieval",
	"pipelines:previewTemplate",
	"pipelines:progress",
	"pipelines:promptWording",
	"pipelines:resolveCapPause",
	"pipelines:resolveReview",
	"pipelines:reviewClosed",
	"pipelines:reviewRequested",
	"pipelines:reviews",
	"pipelines:run",
	"pipelines:runExplain",
	"pipelines:runStarted",
	"pipelines:runs",
	"pipelines:scripts",
	"pipelines:sessionEntryUsage",
	"pipelines:setOption",
	"pipelines:setOptions",
	"pipelines:setPresetVariableLayout",
	"pipelines:stampVariableTemplateReference",
	"pipelines:templateVariableLayouts",
	"pipelines:updateContextTemplate",
	"pipelines:updatePrompt",
	"pipelines:updateScript",
	"pipelines:validateTemplate",

	// characters: / characterFolders: / tags: / cardSources: — slice 4
	// (2026-09-15). All four families are open to every user (cardSources has
	// three admin-only CharaVault handlers beside two open readers), so none is
	// a restricted prefix. Consumers, all on the registry:
	// client/components/{characterForms,gallery,modals,sessionForms,
	// sessionMessages,settingsTabs,sidebars}/**,
	// client/lorebooks/CastWorkspace.svelte, routes/+page.svelte,
	// routes/sessions/[id]/+page.svelte, routes/library/**,
	// routes/document-view/{characters,sessions,settings/system}/**.
	// `characters:get`, the three gallery events and `characters:setFolder` are
	// SCOPED (see SCOPED_EVENTS). `reorderGallery`, `setDefaultPersona` and the
	// three `characterFolders:` mutators have no reader: gating drops the ack,
	// the cascaded list is what the client reads.
	"cardSources:capabilities",
	"cardSources:cardDetail",
	"cardSources:charaVault:connect",
	"cardSources:charaVault:disconnect",
	"cardSources:charaVault:status",
	"characterFolders:create",
	"characterFolders:delete",
	"characterFolders:list",
	"characterFolders:update",
	// characters:page — consumers: none yet (the Characters view, plan §34.4 wave 6, on the client registry). Answered to the asking socket only (sockets/characterRows.ts replyToAsker).
	"characters:page",
	"characters:create",
	"characters:delete",
	"characters:deleteGalleryImage",
	"characters:exportCard",
	"characters:get",
	"characters:importCard",
	"characters:importFromLibrary",
	"characters:importResolve",
	"characters:list",
	"characters:listGallery",
	"characters:listSprites",
	"characters:reorderGallery",
	"characters:searchLibrary",
	"characters:setAvatar",
	"characters:setDefaultPersona",
	"characters:setFolder",
	"characters:update",
	"characters:uploadGalleryImage",
	"characters:createSpriteSet",
	"characters:updateSpriteSet",
	"characters:deleteSpriteSet",
	"characters:uploadSprite",
	"characters:addStandardSprites",
	"characters:updateSprite",
	"characters:deleteSprite",
	"characters:reorderSprites",
	"characters:testSprite",
	// 🚧 Fill empty sprites (I5) — consumer: client/components/sprites/
	// SpritesTab.svelte, on the registry; all three SCOPED on characterId.
	"characters:previewSpriteFill",
	"characters:fillSprites",
	"characters:spriteFill",
	// 🚧 Re-express from neutral — consumer: SpritesTab.svelte; SCOPED.
	"characters:expressSprite",
	// 🚧 Generate portrait (I8) — consumer: client/components/gallery/
	// GeneratePortraitDialog.svelte and EntityGalleryTab.svelte, on the
	// registry; all four SCOPED on characterId.
	"characters:previewPortrait",
	"characters:generatePortrait",
	"characters:portrait",
	"characters:setLikenessImage",
	// 🚧 Describe from image (D1) — consumer: client/components/
	// characterForms/LikenessTab.svelte, on the registry; SCOPED.
	"characters:describeLikeness",
	"tags:create",
	"tags:delete",
	"tags:getRelatedData",
	"tags:list",
	"tags:update",

	// lorebooks: / entries: / bindingSuggestions: / bindingCheck: — slice 5
	// (2026-09-15). Ownership-scoped families with no admin handler — never a
	// restricted prefix. Consumers, all on the registry: client/lorebooks/**,
	// client/components/{lorebookForms,modals,sessionForms,sessionMessages,
	// sidebars,surfaces/panels,characterForms}/**, client/utils/
	// createLorebookBinding.ts, routes/+page.svelte, routes/sessions/[id]/
	// +page.svelte. Every book-bound reply is SCOPED on lorebookId (see
	// SCOPED_EVENTS). Only names a server actually emits are listed: the
	// amendment verbs and the three bindingSuggestions mutators answer only
	// through their family's cascaded list, and `lorebooks:export` answers
	// only with its `:error` while export is paused — none of them emits
	// under its own name, so none is here (removed 2026-09-28).
	// (`entries:testRetrieval` was retired 2026-09-28; previewRetrieval
	// serves that surface.)
	"amendments:list",
	"amendments:moveDownTheTree",
	"bindingCheck:result",
	"bindingSuggestions:list",
	"entries:copyFromLibrary",
	"entries:counts",
	"entries:create",
	"entries:delete",
	// 🚧 Consumer: client/lorebooks/EntryWorkspace.svelte and CastWorkspace.svelte (through `awaitReply`).
	"entries:earmark",
	// 🚧 Consumer: client/lorebooks/ (the entry's Edit history panel, through `awaitReply`).
	"entries:redlines",
	"entries:restoreRedline",
	"entries:clearRedlines",
	"entries:redlineCount",
	// 🚧 Consumer: client/ (the version's Edit history panel, through `awaitReply`).
	"characterVersions:redlines",
	"characterVersions:restoreRedline",
	"characterVersions:clearRedlines",
	// 🚧 Consumer: client/lorebooks/ (the scene's Edit history, through `awaitReply`).
	"scenes:redlines",
	"scenes:restoreRedline",
	"entries:iterateNext",
	"entries:list",
	"entries:recentDecisions",
	"entries:sessionEntries",
	"entries:setMarks",
	"entries:types",
	"entries:update",
	"entries:updatePositions",
	"lorebooks:bindingList",
	"lorebooks:bindingsForCharacter",
	"lorebooks:checkCalendar",
	"lorebooks:create",
	"lorebooks:createBinding",
	"lorebooks:delete",
	"lorebooks:duplicate",
	// 🚧 RF fix 4 — consumer: client/lorebooks/sections/KeptImprintNote.svelte
	// (through `awaitReply`). Its refusal stays ungated (rule 1).
	"lorebooks:settleImprint",
	"lorebooks:get",
	"lorebooks:import",
	"lorebooks:importResolve",
	"lorebooks:library",
	"lorebooks:lines",
	"lorebooks:lineSpans",
	"lorebooks:list",
	"lorebooks:listMemberFaces",
	// 🚧 pr-6 (B §B-3, R-f): the asker's own books — consumer: the Lorebooks
	// view's "Session notes" group (LorebooksWorkspace). Bare, not scoped.
	"lorebooks:sessionNotes",
	"lorebooks:resolveOrCreateBindingByName",
	"lorebooks:rulesChoices",
	"lorebooks:setCalendar",
	"lorebooks:setClock",
	"lorebooks:storyTime",
	"lorebooks:update",
	"lorebooks:updateBinding",
	// 🚧 lane cv-member2 — consumers: client/lorebooks/CastWorkspace.svelte
	// (the member page's Update offer) and client/components/characterForms/
	// CastLine.svelte, through `awaitReply`.
	"lorebooks:updateMemberToCardVersion",
	"lorebooks:uploadMemberFace",
	// 🚧 Starter lorebooks (PLAN-lorebook-kinds §B) — consumers: the New lorebook
	// kit picker, the session start form, Admin › Starter lorebooks (lane K2).
	"starterKits:clone",
	"starterKits:delete",
	"starterKits:list",
	"starterKits:saveFromBook",

	// Session-adjacent — slice 6 (2026-09-15): scenes, sessionGenres (restricted),
	// sessionPresets, narrativeGraph, media, vectorization (part), taskQueue
	// (restricted), activity, import (part, restricted), world/scene summarize
	// configs (retired 2026-09-27 with the Legacy panel). Consumers:
	// client/lorebooks/**, client/components/
	// {modals,sessionMessages,media,sidebars,settingsTabs}/**, Layout.svelte,
	// routes/sessions/[id]/+page.svelte, routes/document-view/sessions/[id]/
	// +page.svelte, settingsTabs/ImportSettingsTab.svelte, routes/admin/session-{presets,
	// genres}/**. DEFERRED with the model-column work, so NOT listed: the
	// vectorization queue/model events read by components/connections/
	// EmbeddingQueuePanel.svelte, `ner:status` (NerLanePanel, ConnectionsSidebar),
	// every `images:*` (connectionForms/ImageConnectionForm.svelte), and
	// `import:sillytavern:startSession|stageFiles` (utils/sillyTavernFolderImport.ts keeps a raw
	// one-shot listener until its test drives the app socket). The taskQueue and
	// activity pushes leave through per-socket closures that consult this set.
	"activity:update",
	"import:sillytavern:execute",
	"import:sillytavern:scan",
	"media:changed",
	"media:cleanupPreview",
	"media:cullDerived",
	"media:cullOriginals",
	"media:delete",
	"media:list",
	"media:regenerateThumbnail",
	"media:setCachePolicy",
	// Lane E's admin Media panel folded row + session media; born gated 2026-10-28.
	"media:setKeepSpokenAudio",
	"media:setFrame",
	"media:setVisibility",
	"media:clearSpoken",
	"media:spokenSummary",
	"narrativeGraph:applyProposal",
	"narrativeGraph:buildLog",
	"narrativeGraph:checkNodeMergeReferences",
	"narrativeGraph:createRelationship",
	"narrativeGraph:deleteNode",
	"narrativeGraph:deleteRelationship",
	"narrativeGraph:duplicateCandidates",
	"narrativeGraph:list",
	"narrativeGraph:listMergeLogs",
	"narrativeGraph:mergeNode",
	// 🚧 Ties on the graph (T1–T4), lane T2: the edit panel's tie sides
	// block (client/lorebooks/graphs/TieSidesBlock.svelte) asks for a
	// rule-fed row's sides and files Set… — both answered to the asker.
	"narrativeGraph:setTieSide",
	"narrativeGraph:tieSides",
	"narrativeGraph:undoMerge",
	"narrativeGraph:updateRelationship",
	"scenes:compile:complete",
	"scenes:compile:progress",
	"scenes:create",
	"scenes:list",
	"scenes:listByLorebook",
	"scenes:process:complete",
	"scenes:process:progress",
	"scenes:scenedMessageIds",
	"scenes:update",
	// 🚧 Live scenes' boundary writes, SCOPED by `sessionId`. Consumer:
	// client/components/sessionPage/pageAsks.ts (the conversation's
	// `scene-open` / `scene-close` / `scene-move` asks, on the registry
	// through `awaitReply`). Their refusals stay ungated (rule 1).
	"scenes:open",
	"scenes:close",
	"scenes:moveBoundary",
	// 🚧 Lane E: `scenes:merge` (a divider's *Remove boundary* into the scene
	// before it), the same consumer and the same scope.
	"scenes:merge",
	// 🚧 Live scenes, lane D, SCOPED by `sessionId`. Consumers:
	// client/components/sessionPage/sceneCuesFlow.svelte.ts (`scenes:cues`,
	// the page's standing interest: the cues the conversation's chip draws and
	// the settings Chronicle reads) and sessionPage/pageAsks.ts (the
	// `decide-scene-cue`, `summarize-scenes` and Chronicle open-scene asks,
	// through `awaitReply`). Their refusals stay ungated (rule 1).
	"scenes:cues",
	"scenes:decideCue",
	"scenes:processAll",
	"scenes:openScenes",
	// 🚧 Admin › Rulesets (PLAN-ruleset-editor §5). Consumer:
	// client/admin/sections/rulesets/*. Their refusals stay ungated (rule 1).
	"rulesets:askModel",
	"rulesets:create",
	"rulesets:delete",
	"rulesets:detail",
	"rulesets:list",
	"rulesets:publish",
	"rulesets:retire",
	"rulesets:saveDraft",
	"rulesets:scriptKey",
	"rulesets:tryOut",
	"sessionGenres:create",
	"sessionGenres:detail",
	"sessionGenres:list",
	"sessionGenres:setPresetsEnabled",
	"sessionGenres:setSwapEnabled",
	"sessionGenres:update",
	"sessionPresets:create",
	"sessionPresets:delete",
	"sessionPresets:list",
	"sessionPresets:update",
	"taskQueue:update",
	"vectorization:addToQueue",
	"vectorization:checkRagStatus",
	"vectorization:itemUpdated",
	"vectorization:progress",
	"vectorization:reindexCost",
	"vectorization:setSessionRagIgnored",

	// Admin/config — slice 7 (2026-09-15): users, userSettings, systemSettings,
	// plugins (restricted), totp, completionTemplates/samplingConfigs (both
	// restricted), customThemes, tunnels/invites/allowedHosts (restricted),
	// setup, account. Consumers: both shells (Layout.svelte, AccessibleShell.
	// svelte — two subscribers on one key), client/components/{auth,backgrounds,
	// settingsTabs,sidebars,userForms,modals}/**, CustomTheme{Editor,Manager}.
	// svelte, stores/completionTemplateOptions.svelte.ts, routes/+layout.svelte,
	// routes/+page.svelte, routes/admin/**, routes/document-view/settings/**.
	// `users:current` is a cascade target of seven other families and now leaves
	// through emitToUser like everything else. `systemSettings:update{Ollama,
	// KoboldCpp}ManagerEnabled` are emitted by the deferred ollama/koboldcpp
	// handlers but consumed by converted settings views, so they are listed.
	"account:setPassword",
	"account:setupState",
	"allowedHosts:get",
	"completionTemplates:clone",
	"completionTemplates:create",
	"completionTemplates:delete",
	"completionTemplates:get",
	"completionTemplates:list",
	"completionTemplates:options",
	"completionTemplates:update",
	"customThemes:delete",
	"customThemes:getCss",
	"customThemes:list",
	"customThemes:save",
	"customThemes:setPubTheme",
	"invites:create",
	"invites:list",
	"invites:revoke",
	"plugins:abort",
	"plugins:disableProvidedBook",
	"plugins:enableProvidedBook",
	"plugins:active",
	"plugins:exportPackage",
	"plugins:getSettings",
	"plugins:install",
	"plugins:installLocal",
	"plugins:kill",
	"plugins:list",
	"plugins:logs",
	"plugins:permissions",
	"plugins:reviewPermissions",
	"plugins:setBackend",
	"plugins:setEnabled",
	"plugins:setPermission",
	"plugins:setSequential",
	"plugins:setSettings",
	"plugins:setStorageQuota",
	"plugins:uninstall",
	"plugins:unload",
	// Per-user plugin settings (2026-09-26): NOT under the restricted
	// `plugins:` prefix — every signed-in person reads and writes their own.
	// Consumer: client/components/settingsTabs/PluginUserSettingsCard.svelte.
	"pluginUserSettings:list",
	// 🚧 M0 (SHAPES L12 Seams, L5): plugin actions and catalogs — NOT
	// under the restricted `plugins:` prefix; any signed-in person. Gated so a
	// handler's answer (a file's bytes) reaches only the tab awaiting it.
	// Consumers: client/components/frames/pluginActions.ts (`awaitReply`),
	// client/components/frames/pluginCatalogs.svelte.ts. Refusals stay ungated (rule 1).
	"pluginActions:invoke",
	"pluginCatalogs:get",
	"samplingConfigs:create",
	"samplingConfigs:delete",
	"samplingConfigs:get",
	"samplingConfigs:list",
	"samplingConfigs:setDefaultFor",
	"samplingConfigs:update",
	"samplingConfigs:usedBy",
	"setup:get",
	"setup:markComplete",
	"systemSettings:get",
	"systemSettings:getOwnerSlug",
	"systemSettings:updateAccountsEnabled",
	"systemSettings:updateAutoTranslate",
	"systemSettings:updateBackupSettings",
	"systemSettings:updateContextDebuggingEnabled",
	"systemSettings:updateDefaultLanguage",
	"systemSettings:updateKoboldCppManagerEnabled",
	"systemSettings:updateLoreWriteModeDefault",
	"systemSettings:updateMessagingEnabled",
	"systemSettings:updateOwnerSlug",
	"systemSettings:updateOllamaManagerEnabled",
	"systemSettings:updateRequireTwoFactor",
	"systemSettings:updateScriptsEnabled",
	"systemSettings:updateStepTimeLimitsOff",
	"totp:adminClear",
	"totp:disable",
	"totp:enroll:begin",
	"totp:enroll:confirm",
	"totp:regenerateCodes",
	"totp:status",
	"totp:verify",
	"tunnels:disable",
	"tunnels:enable",
	"tunnels:get",
	"tunnels:updateConfig",
	"userSettings:deleteBackground",
	"userSettings:get",
	"userSettings:listBackgrounds",
	"userSettings:updateBackground",
	"userSettings:updateCharaVaultIncludeNsfw",
	"userSettings:updateDarkMode",
	"userSettings:updateEasyCharacterCreation",
	"userSettings:updateLanguage",
	"userSettings:updateLoreWriteMode",
	"userSettings:updateShowAdvancedControls",
	"userSettings:updateShowAllCharacterFields",
	"userSettings:updateShowHomePageBanner",
	"userSettings:updateSpokenPlayback",
	"userSettings:updateTheme",
	"userSettings:uploadBackground",
	"users:create",
	"users:current",
	"users:current:changePassphrase",
	"users:current:hasPassphrase",
	"users:current:logout",
	"users:current:setPassphrase",
	"users:current:updateAvatar",
	"users:current:updateDisplayName",
	"users:delete",
	"users:get",
	"users:list",
	"users:setTheme",
	"users:update",

	// sessionMessage — the streaming push, one broadcast per chunk. Consumers:
	// routes/sessions/[id]/+page.svelte, routes/document-view/sessions/[id]/
	// +page.svelte, client/lorebooks/LorebooksWorkspace.svelte — all three
	// declare the SCOPED key, so a tab reading another session is not sent
	// this one's chunks. No family prefix and no `:error` sibling in here:
	// `sessionMessage:error` stays ungated like every other error event.
	//
	// sessionMessageDelta — a mid-stream frame of one row, `{ sessionId, id,
	// content, reasoning }`; the settled row still arrives as `sessionMessage`.
	// One consumer: the session page's inbox (client/components/sessionPage/
	// sessionPageInbox.svelte.ts, handler in sessionPageData.svelte.ts). Gated
	// AND scoped: a gated event no client subscribes to receives nothing at all,
	// and ungated it would go to every socket of every session user.
	//
	// It is also the one gated event whose cost is a broadcast rather than a
	// reply: `broadcastToSessionUsers` reads the owner and the guest roster —
	// two queries — for every chunk, so the gate is applied BEFORE them.
	"models:presence",
	"models:machineHardware",
	"models:refreshSpeech",
	// shelf-B 2026-11-08: one consumer, `ModelFinderView.svelte` (the finder
	// model page), on the registry from its first line.
	"models:hubCard",
	"sessionMessage",
	"sessionMessageDelta",

	// Slice 8 (2026-09-15): the connections group, deferred until the
	// model-column work settled. Every consumer below is on the registry.
	//
	// `connections:` — client/components/connections/** (ConnectionCapabilities,
	// useConnectionModels, EmbeddingQueuePanel, NerLanePanel),
	// client/connectionForms/*.svelte, client/stores/connectionWireMode.svelte.ts,
	// sidebars/ConnectionsSidebar, sessionForms/EditSessionForm,
	// connections/ManagedModelsTab,
	// routes/+page.svelte, routes/admin/connections, routes/document-view/connections/**,
	// client/contexts/connections.svelte.ts (the LLM lane widths).
	// `connections:get` is scoped (above); the rest are bare.
	"connections:addHubModel",
	"connections:attachScript",
	"connections:cancelModelDownload",
	"connections:capabilities",
	"connections:create",
	"connections:createModel",
	"connections:delete",
	"connections:deleteModel",
	"connections:discoverLocal",
	"connections:detachScript",
	"connections:downloadModel",
	"connections:get",
	"connections:importModels",
	"connections:list",
	"connections:llmLanes",
	"connections:modelDownloadProgress",
	"connections:models",
	"connections:refreshModels",
	"connections:removeModelFiles",
	"connections:scripts",
	"connections:setCapability",
	"connections:setDefault",
	"connections:setLlmLaneWidth",
	"connections:syncModels",
	"connections:test",
	"connections:update",
	"connections:updateModel",
	// `connectionDefaults:` — routes/admin/defaults, routes/+page.svelte (the
	// wizard's pair registration). Restricted prefix: both handlers admin-only.
	"connectionDefaults:list",
	"connectionDefaults:set",
	// `admin:` — client/admin/adminHealth.svelte.ts (the Overview page and
	// the Admin view read it). Restricted prefix; the handler is admin-only.
	// `admin:supportReport` — admin/sections/diagnostics/SupportReportCard.
	"admin:overview",
	// The push that says the Overview above is out of date (server:
	// admin/overviewStale.ts, to every connected admin). Consumer:
	// client/admin/adminHealth.svelte.ts, which asks `admin:overview` again.
	"admin:overviewStale",
	// client/admin/sections/history — Admin → History. Restricted prefix;
	// the handler is admin-only.
	"admin:logbook",
	"admin:supportReport",
	// 🚧 lane cv-member2 — client/admin/sections/data (the upgrade's lifted
	// cast members). Restricted prefix; both handlers admin-only.
	"admin:castLiftNotes",
	"admin:castLiftFollowGreetings",
	// 🚧 Admin → Data (the edit history's size and clear). Restricted prefix; both handlers admin-only.
	"admin:redlineSummary",
	"admin:clearRedlines",
	// `audiocpp:` — 🚧 audio.cpp, run by Serene Pub; every handler admin-only.
	// The three pushes (`binaryDownloadProgress`, `packageDownloadProgress`,
	// `subprocessStatus`) leave through per-user closures that call the gated
	// `emitToUser`, like the `koboldcpp:` ones.
	"audiocpp:binaryDownloadProgress",
	"audiocpp:cancelBinaryDownload",
	"audiocpp:cancelPackageDownload",
	"audiocpp:confirmFamily",
	"audiocpp:downloadBinary",
	"audiocpp:downloadPackage",
	"audiocpp:getSettings",
	"audiocpp:getStatus",
	"audiocpp:installState",
	"audiocpp:listBinaryVariants",
	"audiocpp:listPackages",
	"audiocpp:listReleaseVersions",
	"audiocpp:packageDownloadProgress",
	"audiocpp:removePackage",
	"audiocpp:restart",
	"audiocpp:setPackageEnabled",
	"audiocpp:start",
	"audiocpp:stop",
	"audiocpp:subprocessStatus",
	"audiocpp:updateSettings",
	// `koboldcpp:` — client/components/koboldcppManager/**,
	// connections/ManagedConnectionView (the managed connection's view since
	// the 2026-09-17 fold), routes/document-view/settings/system
	// (`setBaseUrl`), routes/document-view/koboldcpp, routes/+page.svelte.
	// The three pushes (`downloadProgress`, `binaryDownloadProgress`,
	// `subprocessStatus`) leave through per-user closures that call the gated
	// `emitToUser`, so they are gated per socket like everything else.
	"koboldcpp:binaryDownloadProgress",
	"koboldcpp:cancelBinaryDownload",
	"koboldcpp:cancelDownload",
	"koboldcpp:checkManagedBinaryUpdate",
	"koboldcpp:clearDownloadHistory",
	"koboldcpp:connectEmbeddingModel",
	"koboldcpp:connectImageModel",
	"koboldcpp:connectModel",
	"koboldcpp:deleteModel",
	"koboldcpp:downloadBinary",
	"koboldcpp:downloadModel",
	"koboldcpp:downloadProgress",
	"koboldcpp:getBinaryDownloadProgress",
	"koboldcpp:getDownloadProgress",
	"koboldcpp:getLoadedConfig",
	"koboldcpp:getSubprocessStatus",
	"koboldcpp:isUpdateAvailable",
	"koboldcpp:listBinaryVariants",
	"koboldcpp:listModels",
	"koboldcpp:listReleaseVersions",
	"koboldcpp:loadModel",
	"koboldcpp:perf",
	"koboldcpp:recommendedModels",
	"koboldcpp:searchModels",
	"koboldcpp:setBaseUrl",
	"koboldcpp:setManagedAdminPassword",
	"koboldcpp:setManagedBinaryDir",
	"koboldcpp:setManagedMode",
	"koboldcpp:setManagedPort",
	"koboldcpp:setModelKind",
	"koboldcpp:setModelsDir",
	"koboldcpp:setModelTtl",
	"koboldcpp:setSubprocessTimeout",
	"koboldcpp:startSubprocess",
	"koboldcpp:stopSubprocess",
	"koboldcpp:subprocessStatus",
	"koboldcpp:unloadModel",
	"koboldcpp:version",
	// `ollama:` — client/components/ollamaManager/**,
	// connections/ManagedConnectionView (the managed connection's view since
	// the 2026-09-17 fold), routes/document-view/ollama, routes/+page.svelte. `ollama:pullProgress`
	// is the per-chunk push from inside `ollama:pullModel` (was the bare
	// `ollamaPullProgress`).
	"ollama:cancelPull",
	"ollama:clearDownloadHistory",
	"ollama:connectModel",
	"ollama:deleteModel",
	"ollama:getDownloadProgress",
	"ollama:isUpdateAvailable",
	"ollama:listRunningModels",
	"ollama:modelsList",
	"ollama:pullModel",
	"ollama:pullProgress",
	"ollama:recommendedModels",
	"ollama:searchAvailableModels",
	"ollama:setBaseUrl",
	"ollama:version",
	// Left ungated by slices 6–7 because their last consumer sat in the files
	// above: the embedding-model lane and queue —
	// client/components/connections/EmbeddingQueuePanel (+ routes/+page.svelte
	// for `listModels`) …
	"vectorization:getQueue",
	"vectorization:listModels",
	"vectorization:loadModel",
	"vectorization:modelDownloadProgress",
	"vectorization:moveQueueGroup",
	"vectorization:removeFromQueue",
	"vectorization:startQueue",
	"vectorization:status",
	"vectorization:stopQueue",
	"vectorization:unloadModel",
	// … the NER lane — client/components/connections/NerLanePanel,
	// sidebars/ConnectionsSidebar (restricted prefix) …
	"ner:status",
	"ner:unloadModel",
	// … the image-connection form's test render —
	// client/connectionForms/ImageConnectionForm (`images:cancel` has no
	// listener anywhere; gated so nobody pays for it) …
	"images:cancel",
	"images:generate",
	"images:profileSchema",
	"images:progress",
	// … and the sampling form's drawing-sheet read, which greys the knobs the
	// Image default's pair drops — sidebars/SamplingSidebar. Admin only, in
	// the handler (the prefix is shared with member-reachable events).
	"images:drawingSheet",

	// components: (C6, P4) — consumers: the admin components pages (P6) and,
	// for `components:changed`, the session page (P5); both are on the
	// registry by construction (the typed socket has no `on`). The verbs'
	// replies go to the asking admin's sockets that declared them;
	// `components:changed` to every socket that declared it
	// (`emitToInterested`), any user's.
	...COMPONENT_ADMIN_EVENTS,
	"components:changed",

	// `jump:` — the shell's universal search overlay (Ctrl K), added with the
	// family (2026-09-15). One event, and the ONLY consumer is that overlay,
	// which is on the interest registry by construction: phase 4 retired
	// `on`/`off` from the typed socket, so the registry is the one listener
	// path a client has. NOT a restricted prefix — every user may jump; the
	// handler simply omits the two admin-only kinds (`connection`, `user`) for
	// everyone else rather than refusing the request.
	//
	// Bare, not scoped: a jump is a per-socket request/reply, and its reply
	// echoes the `query` it answers so a client can tell a superseded answer
	// from its own. `jump:search:error` stays out, like every other error event.
	"jump:search",

	// `notifications:` — the per-user notification list (2026-09-28), born
	// gated. Consumers: the shell's notifications store, declared at init
	// scope in BOTH shells (Layout.svelte and AccessibleShell.svelte), so every
	// signed-in tab hears it. NOT a restricted prefix — every user has a list.
	// Bare, not scoped: the user room already scopes it. Pushed from anywhere
	// through `utils/userPush.ts`, which honours this gate.
	"notifications:list",
	"notifications:changed",

	// `conversations:` — private messages between people (PLAN-private-
	// messages-2026-10-12), born gated. Consumer: the client's conversations
	// domain context (its one registered listener). NOT a restricted prefix —
	// every user with accounts and messaging on has conversations; the store
	// scopes every read by membership. `conversations:message` and
	// `conversations:open` are SCOPED by `conversationId` (see SCOPED_EVENTS):
	// the open conversation may declare its own scope, the list declares them
	// bare. Pushed through `utils/userPush.ts`, which honours this gate.
	"conversations:list",
	"conversations:open",
	"conversations:create",
	"conversations:send",
	"conversations:edit",
	"conversations:remove",
	"conversations:read",
	"conversations:rename",
	"conversations:addMembers",
	"conversations:removeMember",
	"conversations:leave",
	"conversations:mute",
	"conversations:people",
	"conversations:attachable",
	"conversations:person",
	"conversations:message",
	"conversations:changed",

	// `lorebookState:` — a lorebook's own stats, read and written with no
	// session (plan places-graph L4, 2026-09-29), born gated and SCOPED by
	// `lorebookId`. Consumer: client/lorebooks/places/placeStatsApi.ts (the
	// place editor's Stats section), on the registry through `awaitReply`.
	// The book's sessions hear a write as `state:changed`.
	"lorebookState:get",
	"lorebookState:set",

	// `entryKnowledge:` — who knows which entry: the not-common-knowledge mark
	// and the hand knowledge ties (programme 1.4, 2026-11-16), born gated and
	// SCOPED by `lorebookId`. The lorebook row's owner only. Consumer:
	// client/lorebooks/knowledge/bookKnowledge.svelte.ts (one store per open
	// entry workspace), on the registry.
	"entryKnowledge:list",
	"entryKnowledge:setCommonKnowledge",
	"entryKnowledge:setTie",

	// `cardState:` — a character card's own stats (card dowry §B.4,
	// 2026-10-11), born gated. `get`/`set`/`setSheets`/`changed` are SCOPED by
	// `characterId`; the four declaration verbs are bare (they name no card).
	// Consumer: the character form's Stats tab (S6b), on the registry. The
	// character's sessions hear a write as `state:changed`.
	"cardState:get",
	"cardState:set",
	"cardState:setSheets",
	"cardState:changed",
	"cardState:declareSlot",
	"cardState:updateSlot",
	"cardState:declareSheet",
	"cardState:updateSheet",

	// voicebank — born gated 2026-10-28; consumers: lane E's admin Voices panel
	// and the card's Voice picker, on the registry.
	"voicebank:list",
	"voicebank:create",
	"voicebank:update",
	"voicebank:delete",
	"voicebank:pickable",
	// the voice try-out (2026-10-29): the card's Speech tab and the voicebank form
	"voicebank:preview"
])

export function isGatedEvent(event: string): boolean {
	return GATED_EVENTS.has(event)
}

/** The event the client sends its full key list on. */
export const INTEREST_SYNC_EVENT = "interest:sync"

/** Periodic full-set sync. Self-healing only — the server never expires on silence. */
export const INTEREST_SYNC_INTERVAL_MS = 30_000

export interface InterestSyncParams {
	keys: InterestKey[]
}
