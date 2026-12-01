/**
 * The session page's projections: what the envelope and the page's own
 * controls read off the loaded session, the viewer and the page's stores —
 * plain functions with no state of their own. Each is called inside a
 * `$derived` or a handler of the page's, so whatever it reads is tracked
 * there, exactly where it is read.
 */
import { avatarSrc } from "$lib/client/utils/media"
import { composerClosuresFor, DEFAULT_CHANNEL, parseChannel } from "@serene-pub/sdk"
import {
	castFaceOf,
	castNameOf,
	seatCardAsShown
} from "./projections/characters"
import {
	castEntryOf,
	messageRefOf,
	seatOfCastMember,
	seatOfRef,
	seatRefOf,
	type SeatsPayload
} from "./projections/seatIdentity"
import { sessionBookOf } from "$lib/client/sessions/store/derive"
import {
	resolveSprite,
	shownSpriteOf,
	spriteSrc,
	currentSpriteIn,
	currentSpriteOf
} from "$lib/client/utils/sprites"
import {
	EMBEDDING_CAPABILITY,
	embeddingsStarred
} from "$lib/shared/constants/embeddings"
import {
	messageEnvoySlug,
	messageSpeaker,
	personLineName,
	seatNameOf,
	seatPortraitOf,
	withPortrait
} from "$lib/client/utils/messageSpeaker"
import { resolveCharacterName } from "$lib/shared/utils/resolveCharacterName"
import { describeProposal } from "$lib/shared/state/ledgerLines"
import { readSpeechSessionSettings } from "$lib/shared/sessions/speechSettings"

/** The server-stamped speech availability on the session record (a boolean + a sentence), when present. */
const speechOf = (session: unknown) =>
	(session as { speech?: { canSpeak: boolean; reason?: string } } | null | undefined)?.speech
import { t } from "$lib/client/i18n/state.svelte"
import type {
	ConversationDossierV1,
	ConversationLineV1,
	ConversationProposalV1
} from "$lib/shared/widgets/conversation"
import type { SessionStateHandle } from "$lib/client/state/sessionState.svelte"
import type { RemoteFaces } from "$lib/client/components/sessionPage/remoteFace"
import type { SessionPageData } from "$lib/client/components/sessionPage/sessionPageData.svelte"
import type { ActionList } from "$lib/client/components/sessionPage/actionList.svelte"
import type { TurnFlow } from "$lib/client/components/sessionPage/turnFlow.svelte"
import type { MessageControls } from "$lib/client/components/sessionPage/messageControls.svelte"
import type { ComposerFlow } from "$lib/client/components/sessionPage/composerFlow.svelte"
import type { ScenesFlow } from "$lib/client/components/sessionPage/scenesFlow.svelte"
import {
	conversationSceneOf,
	sceneBoundariesFor,
	type LiveSceneRow,
	type SceneCastFaces
} from "$lib/client/components/sessionPage/liveSceneProjection"
import {
	effectiveLoreWriteMode,
	loreWriteLimit,
	type LoreWriteMode
} from "$lib/shared/lorebooks/loreWriteMode"
import { composerWritingAs } from "$lib/shared/sessions/playerSeat"
import {
	HIDDEN_RUN_WORDS,
	REPLY_RUN_NAME,
	SESSION_BUSY_SENTENCE,
	runHoldsReruns,
	waitForRunSentence
} from "$lib/shared/sessions/runsInProgress"
import type { RunInProgressV1 } from "@serene-pub/sdk"
import type { SessionRunRecord } from "$lib/client/sessions/store/records"
import { statusText } from "$lib/client/i18n/state.svelte"
import { roundWaitingFor } from "$lib/client/components/sessionPage/roundWaiting"
import type { DraftWrite } from "$lib/client/components/sessionPage/collects"

type LoadedSession = Sockets.Sessions.Get.Response["session"] | undefined

/** The server's stamp of the session's Read aloud as it applies, when it carries one. */
export function stampedReadAloud(session: unknown): "off" | "make" | "play" | null {
	const v = (session as { speech?: { readAloud?: unknown } } | null)?.speech?.readAloud
	return v === "off" || v === "make" || v === "play" ? v : null
}

/** The seats a ref is read against: structural, so the page's session and a fixture both fit. */
type SeatRefSession = SeatsPayload

/**
 * 🚧 The card id a participant ref names in this session: the card of the seat
 * the ref names — looked up (`seatOfRef`, never parsed), whether by the seat's
 * own ref, its `player-seat:<id>`, or the `seated-member:<memberId>` of the
 * member it holds. Which seat wins when several answer is `seatOfRef`'s order
 * (`projections/seatIdentity.ts`, the server's `seatOf`). That seat's card id
 * is returned, null when it has none; any other ref is null. ⏳ A
 * `character:<id>` that names no seat here is that id — a card-form payload
 * (a host before the seat flip) and the pickers that still name a card,
 * until S5 drops the card form.
 */
export function seatCardIdOfRef(
	session: SeatRefSession | null | undefined,
	ref: string | null | undefined
): number | null {
	const found = seatOfRef(session, ref)
	if (found)
		return (found.form === "character" ? found.seat.characterId : found.seat.personaId) ?? null
	const card = /^character:(\d+)$/.exec(ref ?? "")
	return card ? Number(card[1]) : null
}

/**
 * A face for a turn ref, from the loaded cast (`character:<id>`, or the
 * 🚧 `seated-member:<memberId>` of a seat): a character seat's card as its
 * cast member shows it, a persona seat's likewise (s27 S2c).
 */
export function characterForRefIn(
	session: LoadedSession,
	ref: string | null | undefined
): SelectCharacter | undefined {
	// The seat the ref names, and that seat's own card — never a seat found
	// again by card id, where two seats could share one. A `character:<id>`
	// no seat holds names no card, as `seatCardIdOfRef` keeps it.
	const found = seatOfRef(session, ref)
	if (!found) return undefined
	const row = found.seat as {
		character?: SelectCharacter | null
		persona?: SelectCharacter | null
	}
	const card = found.form === "character" ? row.character : row.persona
	return card
		? (seatCardAsShown(session as any, card) as SelectCharacter)
		: undefined
}

/**
 * 🚧 The name and face `sp-avatar` and the turn line draw for a participant
 * ref, found by the seat the ref names (`seatOfRef` — never by card id, where
 * a card in two seats would answer for both). A character seat with a card:
 * the cast's name and face, as `castNameOf` / `castFaceOf` give them. A
 * player seat on a card: the header's name and the card as its member shows
 * it. A card-less player seat (★S3W-1): its seat name and its seat portrait.
 * No seat: ⏳ what `characterForRefIn` finds (null when nothing).
 */
export function participantForRefIn(
	session: LoadedSession,
	ref: string | null | undefined
): { name: string; avatarUrl: string | null } | null {
	const found = seatOfRef(session, ref)
	if (found?.form === "character") {
		const seat = found.seat as {
			characterId?: number | null
			character?: SelectCharacter | null
		}
		if (seat.character && seat.characterId != null) {
			const who = seatCardAsShown(
				session as any,
				seat.character
			) as SelectCharacter
			return {
				name: castNameOf(
					session as any,
					seat.characterId,
					who,
					who.name ?? ""
				),
				avatarUrl:
					castFaceOf(session as any, seat.characterId, {}) ??
					avatarSrc(who) ??
					null
			}
		}
	}
	if (found?.form === "character") {
		const seat = found.seat as {
			character?: SelectCharacter | null
			castMemberId?: number | null
		}
		// A card-less character seat: its member as `cardlessSeatShown` has it.
		if (!seat.character && seat.castMemberId != null) {
			const who = messageSpeaker(session as any, {
				castMemberId: seat.castMemberId,
				metadata: { speaker: ref }
			})
			if (who)
				return {
					name: resolveCharacterName(who, who.name ?? ""),
					avatarUrl: avatarSrc(who) ?? null
				}
		}
	}
	if (found?.form === "player") {
		const seat = found.seat as {
			persona?: SelectCharacter | null
			seatName?: string | null
			portraitMediaId?: number | null
			castMemberId?: number | null
		}
		if (seat.persona)
			return {
				name: personaSeatNameOf(session, {
					persona: seat.persona,
					seatName: seat.seatName
				}),
				avatarUrl:
					avatarSrc(seatCardAsShown(session as any, seat.persona)) ??
					null
			}
		const name = seat.seatName?.trim()
		if (name)
			return {
				name,
				avatarUrl:
					avatarSrc(withPortrait({}, seat.portraitMediaId)) ?? null
			}
		// No seat name: the seat's member as `cardlessSeatShown` has it.
		if (seat.castMemberId != null) {
			const who = messageSpeaker(session as any, {
				castMemberId: seat.castMemberId,
				metadata: { speaker: ref }
			})
			if (who)
				return {
					name: resolveCharacterName(who, who.name ?? ""),
					avatarUrl: avatarSrc(who) ?? null
				}
		}
	}
	const who = characterForRefIn(session, ref)
	return who
		? {
				name: resolveCharacterName(who, who.name ?? ""),
				avatarUrl: avatarSrc(who) ?? null
			}
		: null
}

// Check if current user can edit/control a specific message — mirrors
// `canActOnMessage` (`server/messages/permissions.ts`) branch for branch:
// - Persona messages: only that persona's own owner, never the session
//   owner (a persona is another participant's own self-representation).
// - Character messages: the session owner, or whoever owns that character
//   (so a guest who brought their own character in can control it).
// - An envoy's line and narration: the session owner's.
// - A user line with no persona: its author's, by `userId`.
// - An orphaned row (its character/persona deleted globally, its author
//   gone — the rows that render as "Unknown"): the session owner's.
// - 🚧 For the rerun verbs (swipe, retry, extend) only: an envoy's line in a
//   personal lane the viewer owns (ruled 2026-10-15) — see `viewerLanesIn`.
// An affordance only — the server refuses regardless.
export function canControlMessageAs(
	userCtx: UserCtx,
	isGuest: boolean,
	session: LoadedSession,
	msg: SelectSessionMessage,
	verb: "change" | "rerun" = "change"
): boolean {
	if (!userCtx.user?.id) return false

	// The seats a line was spoken from (`seatOfMessage`'s rule, every seat
	// kept): those holding the line's cast member when it names one and a
	// seat of that form holds it, else those on the line's card.
	const castMemberId = (msg as { castMemberId?: number | null }).castMemberId
	if (msg.personaId) {
		const players = session?.sessionPersonas ?? []
		const held =
			castMemberId != null
				? players.filter((cp) => cp.castMemberId === castMemberId)
				: []
		return (
			(held.length
				? held
				: players.filter((cp) => cp.personaId === msg.personaId)
			).some((cp) => (cp.userId ?? cp.persona?.userId) === userCtx.user?.id)
		)
	}

	if (msg.characterId) {
		if (!isGuest) return true
		const characters = session?.sessionCharacters ?? []
		const held =
			castMemberId != null
				? characters.filter(
						(cc) => cc.castMemberId === castMemberId && !cc.envoySlug
					)
				: []
		return (
			(held.length
				? held
				: characters.filter((cc) => cc.characterId === msg.characterId)
			).some((cc) => cc.character?.userId === userCtx.user?.id)
		)
	}

	// 🚧 A card-less character seat's line (`seated-member:<id>`): the owner's,
	// else the person who seated it (`seatedByUserId`) — the server's rule.
	// A card-less PLAYER line (`player-seat:<id>`) is not this.
	const speaker = (msg.metadata as { speaker?: unknown } | null | undefined)?.speaker
	if (typeof speaker === "string" && speaker.startsWith("seated-member:") && !msg.isNarratorResponse) {
		if (!isGuest) return true
		const memberId = Number(speaker.slice("seated-member:".length))
		return (session?.sessionCharacters ?? []).some(
			(cc) =>
				cc.castMemberId === memberId &&
				!cc.characterId &&
				!cc.envoySlug &&
				cc.seatedByUserId === userCtx.user?.id
		)
	}

	// An envoy's line (U5g): no character row behind it, the reference
	// on the row is its identity, and it is the session owner's to act
	// on, as narration is.
	if (messageEnvoySlug(msg)) {
		if (!isGuest) return true
		if (verb !== "rerun") return false
		const ref = parseChannel(msg.channel)
		return viewerLanesIn((session as { channels?: unknown } | null | undefined)?.channels).some(
			(l) => l.slug === ref.slug && l.lane === ref.lane
		)
	}

	// Narrator response messages aren't owned by any persona/character —
	// only the session owner controls them, mirroring
	// canActOnMessage server-side.
	if (msg.isNarratorResponse) return !isGuest

	// A person's own line with no persona voicing it: the author's —
	// nobody else's, not even the owner's, on a persona line's terms.
	if (msg.role === "user" && msg.userId != null)
		return msg.userId === userCtx.user?.id

	// Nothing on the row names anyone: the session owner's, as narration.
	return !isGuest
}

/**
 * The viewer's own personal lanes as the host said them
 * (`SessionV1.channels[].mine`) — the client half of the server's lane
 * register read (`laneOwner` in `canActOnMessage`). `mine` is only as fresh as
 * the last `sessions:get` / channels patch (`channelClaims.ts`), so a lane
 * opened since may show no rerun until then — an affordance only, the
 * server's answer is what counts.
 */
export function viewerLanesIn(channels: unknown): Array<{ slug: string; lane: number }> {
	if (!Array.isArray(channels)) return []
	const out: Array<{ slug: string; lane: number }> = []
	for (const c of channels) {
		if (!c || typeof c !== "object") continue
		const { slug, lanes, mine } = c as { slug?: unknown; lanes?: unknown; mine?: unknown }
		if (lanes !== "personal" || typeof mine !== "string" || !mine.trim()) continue
		const ref = parseChannel(mine)
		if (ref.warning || ref.slug === DEFAULT_CHANNEL || ref.slug !== slug) continue
		out.push({ slug: ref.slug, lane: ref.lane })
	}
	return out
}

/**
 * A person speaking as themselves — no persona, as a genre with
 * `personas: { min: 0 }` allows (the Guide, the Lair). Named by the genre's
 * `playerLabel` when it declares one (R4), with the member beside it on a
 * shared session; else by the member the row belongs to: the viewer's own
 * display name, a guest's off the member list.
 */
export function personLineOf(
	userCtx: UserCtx,
	session: LoadedSession,
	sessionPlayerLabel: string | null | undefined,
	msg: SelectSessionMessage
): { name: string; member?: string } | undefined {
	const me = userCtx.user
	const owner = (session as { user?: { id: number; username: string; displayName?: string | null } | null } | undefined)?.user
	const member =
		me && msg.userId === me.id
			? me
			: msg.userId != null && owner?.id === msg.userId
				? owner
				: session?.sessionGuests?.find((g) => g.userId === msg.userId)?.user
	return personLineName({
		seatName: seatNameOf(session, msg),
		playerLabel: sessionPlayerLabel,
		memberName: member
			? member.displayName?.trim() || member.username
			: null,
		memberCount: 1 + (session?.sessionGuests?.length ?? 0)
	})
}

/**
 * Who spoke a line. The resolution itself is in `messageSpeaker` so it can
 * be tested without a page; a person's own line with no persona is named by
 * `personLine`.
 */
export function messageCharacterOf(
	session: LoadedSession,
	sessionFrames: Sockets.Sessions.View.Response | null,
	msg: SelectSessionMessage,
	personLine: (msg: SelectSessionMessage) => { name: string } | undefined
): SelectCharacter | undefined {
	// The envoys ride the view payload, not the session row (U5g).
	const speaker = messageSpeaker(
		session ? { ...session, envoys: sessionFrames?.envoys } : session,
		msg
	)
	if (speaker || msg.role !== "user" || msg.personaId != null) return speaker
	const own = personLine(msg)
	// The character shape, so the row renders as any other — with the
	// seat's portrait as its face when it has one (PLAN-sheet §12).
	return own
		? withPortrait({ name: own.name } as unknown as SelectCharacter, seatPortraitOf(session, msg))
		: undefined
}

/**
 * The session header's cast stack: the session's characters, then the
 * personas people speak as. Names come from `resolveCharacterName`, the same
 * helper the message log labels a speaker with, so a face and its lines
 * carry one name. The header renders under `<main>` as a sibling of this
 * page, so `openSessionCtx` is what carries the faces up to it.
 *
 * Built from the streamed `session`, so the build re-runs per chunk; kept
 * as a STRING, which a `$derived` compares by value, so the header's cast — and
 * the header that reads it — moves only when a face, a name or the next
 * speaker does.
 */
/**
 * A seated character's face for the header disc: the CURRENT sprite when the
 * card has one for the line, else the face the cast retells (`castFaces`,
 * plan cast-retold-fields), else the card's avatar — the same order
 * `projectCharacters` gives widgets, so the header and the widgets never
 * disagree about who someone looks like.
 */
function headerFaceOf(
	character: NonNullable<Parameters<typeof spriteSrc>[0]> & { id: number },
	wanted: ReturnType<typeof currentSpriteIn>
): string | undefined {
	// `character` is the card as its cast member shows it (`seatCardAsShown`):
	// its own sprite sets, and its retold face as the avatar.
	if (resolveSprite(character as any, wanted))
		return spriteSrc(character as any, wanted)
	return avatarSrc(character, {})
}

/**
 * A player seat's shown name in the header and in `participantForRefIn`: the
 * seat's own name when its cast member has a name too (the seat's name wins
 * over it), else the member's name over the card's (s27 S2c).
 */
function personaSeatNameOf(
	session: LoadedSession,
	cp: { persona: SelectCharacter; seatName?: string | null }
): string {
	return (
		(session?.castNames?.[cp.persona.id] && cp.seatName?.trim()) ||
		castNameOf(session as any, cp.persona.id, cp.persona, cp.persona.name)
	)
}

/**
 * The header's cast stack as a string. `nextRef` is the ref of the head of
 * the turn order (null when no next block shows): a character row is next
 * when its key — its seat's ref — is that ref, so a player seat on a card
 * that also sits in a character seat never lights the character's row.
 */
export function headerCastKeyOf(
	session: LoadedSession,
	nextRef: string | null
): string {
	// Who is in the session now: live seats only (a removed seat is kept for
	// its old lines, never listed), one entry per card or card-less member, a
	// character seat before a player seat on the same card.
	const seenCards = new Set<number>()
	const seenMembers = new Set<number>()
	const out: Array<{
		key: string
		name: string
		avatarSrc: string | null
		isPersona: boolean
		isNext: boolean
	}> = []
	const cardless = (
		seat: { castMemberId?: number | null; seatName?: string | null; portraitMediaId?: number | null },
		ref: string | null,
		isPersona: boolean
	) => {
		const member = seat.castMemberId
		if (member == null || seenMembers.has(member)) return
		const who = messageSpeaker(session as any, {
			castMemberId: member,
			metadata: { speaker: ref }
		} as any)
		const seatName = isPersona ? seat.seatName?.trim() : ""
		if (!who && !seatName) return
		seenMembers.add(member)
		out.push({
			key: ref ?? `member:${member}`,
			name: seatName || resolveCharacterName(who as any, (who as any)?.name ?? ""),
			avatarSrc:
				avatarSrc(
					seatName && seat.portraitMediaId != null
						? withPortrait({}, seat.portraitMediaId)
						: (who as any)
				) ?? null,
			isPersona,
			isNext: !isPersona && nextRef != null && ref === nextRef
		})
	}
	for (const cc of session?.sessionCharacters ?? []) {
		if ((cc as any).removedAt) continue
		if (!cc.character) {
			cardless(cc as any, seatRefOf(cc as any, "character"), false)
			continue
		}
		if (seenCards.has(cc.character.id)) continue
		seenCards.add(cc.character.id)
		// The seat's own ref (host-filled), else ⏳ today's card form.
		const key = seatRefOf(cc, "character") ?? `character:${cc.character.id}`
		// The card as its cast member shows it: its own sprite sets and
		// face over the card's (s27 S2), so one rule draws the disc.
		const shown = seatCardAsShown(session as any, cc.character)
		out.push({
			key,
			name: castNameOf(
				session as any,
				cc.character.id,
				cc.character,
				cc.character.name
			),
			// The CURRENT sprite (DESIGN-sprites §7): the face on this
			// character's newest line, else its avatar. Derived from the
			// loaded messages, never stored.
			avatarSrc:
				headerFaceOf(
					shown,
					currentSpriteIn(
						currentSpriteOf(
							cc.character.id,
							(session?.sessionMessages ?? []) as any[]
						),
						(session as any)?.spriteSetOverrides?.[cc.character.id]
					)
				) ?? null,
			isPersona: false,
			isNext: nextRef != null && key === nextRef
		})
	}
	for (const cp of session?.sessionPersonas ?? []) {
		if ((cp as any).removedAt) continue
		if (!cp.persona) {
			cardless(cp as any, seatRefOf(cp as any, "player"), true)
			continue
		}
		if (seenCards.has(cp.persona.id)) continue
		seenCards.add(cp.persona.id)
		out.push({
			key: `persona:${cp.persona.id}`,
			// The seat's cast member's own name, as a character seat's
			// (s27 S2c); the seat's own name wins over it.
			name: personaSeatNameOf(session, cp as any),
			avatarSrc:
				avatarSrc(seatCardAsShown(session as any, cp.persona)) ?? null,
			isPersona: true,
			isNext: false
		})
	}
	return JSON.stringify(out)
}

/** A state proposal row as the conversation draws it (C0b). */
export function describeProposalRowWith(
	stateStore: SessionStateHandle,
	row: Sockets.State.ProposalRow,
	viewerId?: number | null
): ConversationProposalV1 {
	const payload = (row.payload ?? {}) as Record<string, unknown>
	// 🚧 A player's offer (Give to…, ★4; PLAN-dc-after-walk3 R1-2): its two
	// names as the offer was made, and whether the viewer made it — the
	// giver's own offer is theirs to withdraw, never to accept.
	const offer =
		payload.offer && typeof payload.offer === "object"
			? (payload.offer as { by?: unknown; fromLabel?: unknown; toLabel?: unknown })
			: null
	const moved =
		row.status !== "superseded"
			? null
			: typeof payload.slotId === "string"
				? (stateStore.slotLabelFor(payload.slotId) ?? payload.slotId)
				: t("a value")
	return {
		id: row.id,
		status: row.status,
		messageId: (row as { messageId?: number | null }).messageId ?? null,
		text: describeProposal(row, {
			ownerLabel: (owner) => stateStore.ownerLabelFor(owner),
			slotLabel: (slotId) => stateStore.slotLabelFor(slotId),
			itemName: (entryId) => stateStore.itemNameFor(entryId)
		}),
		proposedBy: (row as { proposedBy?: string | null }).proposedBy ?? null,
		moved,
		...(offer
			? {
					offer: {
						from: typeof offer.fromLabel === "string" ? offer.fromLabel : "",
						to: typeof offer.toLabel === "string" ? offer.toLabel : "",
						yours: viewerId != null && offer.by === viewerId
					}
				}
			: {})
	}
}

/**
 * A line's vectors against the active embedding model (the old EmbeddingStatusIcon's rule).
 * `state` is what the server worked out for a reader who is not an administrator
 * (their row carries no model id); it is used when present, the id otherwise.
 */
export function embeddingStatusIn(
	systemSettingsCtx: SystemSettingsCtx,
	model: string | null | undefined,
	state?: "current" | "stale" | "none" | null
): ConversationLineV1["embedding"] {
	const active = systemSettingsCtx?.settings?.activeEmbeddingModel ?? null
	const on =
		embeddingsStarred(systemSettingsCtx?.capabilityDefaults) ||
		!!systemSettingsCtx?.capabilitiesReady?.includes(EMBEDDING_CAPABILITY)
	if (!on) return "hidden"
	if (state) return state
	if (!active) return "hidden"
	if (model === active) return "current"
	return model ? "stale" : "none"
}

/** Each line's facts, and what they were built from (a plain map: a cache, not state). */
export type DossierLineCache = Map<
	number,
	{ key: string; line: ConversationLineV1 }
>

/**
 * The dossier last handed out per line cache (one cache per page), returned
 * again when a rerun builds the same content. A memo no reader tracks.
 */
const lastDossier = new WeakMap<DossierLineCache, ConversationDossierV1>()

/** Structural equality for JSON-shaped data; a missing key and an `undefined` one differ. */
function samePlainData(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
			return false
		for (let i = 0; i < a.length; i++)
			if (!samePlainData(a[i], b[i])) return false
		return true
	}
	const plain = (x: unknown): x is Record<string, unknown> => {
		if (typeof x !== "object" || x === null) return false
		const proto = Object.getPrototypeOf(x)
		return proto === Object.prototype || proto === null
	}
	if (!plain(a) || !plain(b)) return false
	const keys = Object.keys(a)
	if (keys.length !== Object.keys(b).length) return false
	for (const k of keys) {
		if (!Object.hasOwn(b, k) || !samePlainData(a[k], b[k])) return false
	}
	return true
}

/**
 * 🚧 The session's summaries under way, as background runs for the turn line:
 * a scene's (one of this session's scenes) and the session's own. `id` is the
 * activity id; `mayStop` is the viewer's own activity, or any for an admin.
 */
export function summaryRunsOf(input: {
	sessionId: number | null
	sceneActivities: readonly {
		activityId: string
		userId: number
		sceneId: number
		sceneName?: string
		status: string
		startedAt: string
	}[]
	sessionActivities: readonly {
		activityId: string
		userId: number
		sessionId: number
		status: string
		startedAt: string
	}[]
	scenes: readonly { id: number; name?: string | null }[]
	viewer: { id: number | null; isAdmin: boolean }
}): RunInProgressV1[] {
	const may = (userId: number) => input.viewer.isAdmin || userId === input.viewer.id
	const since = (startedAt: string) => {
		const at = Date.parse(startedAt)
		return Number.isFinite(at) ? { since: at } : {}
	}
	const out: RunInProgressV1[] = []
	const sceneName = new Map(input.scenes.map((s) => [s.id, s.name]))
	for (const a of input.sceneActivities) {
		if (a.status !== "running" || !sceneName.has(a.sceneId)) continue
		const name = (a.sceneName ?? sceneName.get(a.sceneId) ?? "").trim()
		out.push({
			id: a.activityId,
			kind: "summary",
			name: name ? `Summarizing ${name}` : "Summarizing a scene",
			...since(a.startedAt),
			mayStop: may(a.userId)
		})
	}
	for (const a of input.sessionActivities) {
		if (a.status !== "running" || a.sessionId !== input.sessionId) continue
		out.push({
			id: a.activityId,
			kind: "summary",
			name: "Summarizing the session",
			...since(a.startedAt),
			mayStop: may(a.userId)
		})
	}
	return out
}

/**
 * 🚧 The background runs in progress, from the store's runs: an action or a
 * routine, not bound to one line, registered (`since` set) or a routine's own
 * frame. `readsReplyOf` names the speaker of the line that caused the run, when
 * the page holds that line (`speakerOf` answers undefined otherwise).
 */
export function runsInProgressOf(
	runs: readonly SessionRunRecord[],
	words: {
		statusOf(status: SessionRunRecord["status"]): string
		speakerOf(messageId: number): string | undefined
	},
	summaries: readonly RunInProgressV1[]
): RunInProgressV1[] {
	const out: RunInProgressV1[] = []
	for (const r of runs) {
		if (r.kind !== "action" && r.kind !== "routine") continue
		if (r.lineBound) continue
		if (r.since === undefined && !r.routine) continue
		const name = (r.name ?? r.routine?.name)?.trim()
		if (!name) continue
		const status = words.statusOf(r.status).trim()
		const speaker =
			r.readsMessageId !== undefined ? words.speakerOf(r.readsMessageId) : undefined
		out.push({
			id: r.runId,
			kind: r.kind,
			name,
			...(status && status !== name ? { status } : {}),
			...(r.since !== undefined ? { since: r.since } : {}),
			...(speaker ? { readsReplyOf: speaker } : {}),
			...(r.parked ? { parked: true as const } : {}),
			mayStop: r.mayStop === true
		})
	}
	return [...out, ...summaries]
}

/**
 * 🚧 The sentence swipe, regenerate, delete, Back and Regenerate the last turn
 * grey with: the first run that holds re-runs (`runHoldsReruns`), by name.
 * Undefined when none does.
 */
export function rerunWaitsForOf(runs: readonly SessionRunRecord[]): string | undefined {
	const held = runs.find((r) => runHoldsReruns(r))
	if (!held) return undefined
	if (held.name === HIDDEN_RUN_WORDS) return SESSION_BUSY_SENTENCE
	return waitForRunSentence(
		held.kind === "reply" ? REPLY_RUN_NAME : (held.name ?? held.routine?.name ?? "a run")
	)
}

/** What the conversation's dossier is built from: the page's stores and contexts, read as the build reads them. */
export interface DossierSources {
	data: SessionPageData
	actions: ActionList
	turns: TurnFlow
	controls: MessageControls
	composer: ComposerFlow
	scenes: ScenesFlow
	/** 🚧 The session's scene cues (live scenes §4, `sceneCuesFlow`); absent, none are drawn. */
	sceneCues?: {
		readonly cues: readonly Sockets.Scenes.SceneCue[]
		readonly settings?: { readonly summary: "onClose" | "onRequest" | "never" }
	}
	stateStore: SessionStateHandle
	remoteFaces: RemoteFaces
	userCtx: UserCtx
	systemSettingsCtx: SystemSettingsCtx
	userSettingsCtx: UserSettingsCtx
	/** The page's last write to core's composer draft (C0b, D1). */
	composerDraft(): DraftWrite
	/** `$state.snapshot`, from the page: a plain copy of what a store holds. */
	snapshot<T>(value: T): T
}

/**
 * The id of the newest loaded row the viewing user wrote, on any channel: a
 * `user` row carrying their `userId` (an assistant row can carry the owner's
 * `userId` too, so the role decides). Null when there is none or no viewer.
 */
export function ownNewestMessageIdOf(
	messages: readonly { id: number; role?: string | null; userId?: number | null }[] | null | undefined,
	viewerUserId: number | null | undefined
): number | null {
	if (viewerUserId == null) return null
	let newest: number | null = null
	for (const m of messages ?? [])
		if (m.role === "user" && m.userId === viewerUserId && (newest === null || m.id > newest))
			newest = m.id
	return newest
}

/**
 * What core's conversation widget is told about this session (C0b,
 * `session_full.v1`): the page's answers — who the viewer controls, who
 * spoke each line, where the scenes fall — so the widget judges nothing
 * it would need the page for. Null until a session is loaded.
 */
export function projectConversationDossier(
	src: DossierSources,
	lineCache: DossierLineCache
): ConversationDossierV1 | null {
	const session = src.data.session
	if (!session) return null
	const {
		userCtx,
		systemSettingsCtx,
		userSettingsCtx,
		remoteFaces,
		stateStore,
		snapshot
	} = src
	const {
		isGuest,
		lastMessage,
		lastAuthorMessage,
		sessionFrames,
		sessionPlayerLabel,
		ownVoice,
		pagination,
		loadingOlderMessages,
		extendRefusal,
		userPersonasInSession,
		currentUserPersona,
		ownCardlessSeat,
		showAddPersonaCTA,
		showTakeSeatCTA,
		composerHidden,
		sessionChannels,
		modeMissing,
		getMessageCharacter,
		canControlMessage,
		canRerunMessage,
		rerunRefusals,
		personLine,
		offersWrite
	} = src.data
	// Absent from a data double built before seat choice: no seats, none current.
	const ownSeats = src.data.ownSeats ?? []
	const currentSeat = src.data.currentSeat ?? null
	const {
		canRegenerateLastMessage,
		sessionActions,
		composerMenuActions,
		paletteActions,
		newestItem
	} = src.actions
	// 🚧 A kept turn's rows lose Delete (owner ruling ★9). Absent from an
	// action list built before it (a test double): every row keeps it.
	const deleteRefused = (row: { id: number; channel?: string | null }) =>
		src.actions.deleteRefused?.(row) ?? false
	const { showSwipeControls, canSwipeRight } = src.controls
	const {
		turnOrder,
		shouldShowNextCharacterBlock,
		canChooseDifferentCharacter
	} = src.turns
	// Absent from a data double built before it: nothing stands still.
	const standstill = src.turns.standstill ?? null
	const { draftCompiledPrompt, composerTray } = src.composer
	const { sceneList, capturedMessageIds, selectForSummary, summaryEnded } =
		src.scenes
	const composerDraft = src.composerDraft()
	// Whom the viewer writes as with no persona (`composerWritingAs`).
	const writingAs = composerWritingAs({
		ownSeat: ownCardlessSeat,
		playerLabel: sessionPlayerLabel
	})
	const describeProposalRow = (row: Sockets.State.ProposalRow) =>
		describeProposalRowWith(stateStore, row, userCtx.user?.id ?? null)
	const embeddingStatusOf = (
		model: string | null | undefined,
		state?: "current" | "stale" | "none" | null
	) => embeddingStatusIn(systemSettingsCtx, model, state)
	const lines: ConversationDossierV1["lines"] = {}
	// A line's facts are rebuilt only when something they read changed —
	// a streamed token rewrites one row's text, not who spoke every line.
	const castKey = [
		userCtx.user?.id,
		// `promptDetails` reads the viewer (`isGuest`, administrator) and
		// context debugging.
		isGuest,
		userCtx.user?.isAdmin,
		systemSettingsCtx.settings?.contextDebuggingEnabled,
		// A face drawn for the box landed: the lines waiting on it rebuild.
		remoteFaces.landed,
		lastMessage?.id,
		lastAuthorMessage?.id,
		canRegenerateLastMessage,
		systemSettingsCtx.settings?.activeEmbeddingModel,
		systemSettingsCtx.capabilitiesReady?.join(","),
		...(session.sessionCharacters ?? []).map(
			(cc) =>
				`${(cc as { ref?: string | null }).ref ?? ""}:${cc.castMemberId ?? ""}:${cc.characterId}:${cc.character?.name}:${cc.character?.avatarMediaId}:${(session as any)?.castFaces?.[cc.characterId ?? -1] ?? ""}:${JSON.stringify((session as any)?.castNames?.[cc.characterId ?? -1] ?? null)}:${JSON.stringify((session as any)?.castSpriteSets?.[cc.characterId ?? -1] ?? null)}`
		),
		...(session.sessionPersonas ?? []).map(
			(cp) =>
				`${(cp as { ref?: string | null }).ref ?? ""}:${cp.castMemberId ?? ""}:${cp.personaId}:${cp.persona?.name}:${cp.persona?.userId}:${(session as any)?.castFaces?.[cp.personaId ?? -1] ?? ""}:${JSON.stringify((session as any)?.castNames?.[cp.personaId ?? -1] ?? null)}:${JSON.stringify((session as any)?.castSpriteSets?.[cp.personaId ?? -1] ?? null)}`
		),
		// An envoy's line takes its name and face off the view's list (U5g).
		// A data: image by its length (it rides every line's key), a URL whole.
		...(sessionFrames?.envoys ?? []).map(
			(e) =>
				`${e.slug}:${e.name}:${e.image?.startsWith("data:") ? e.image.length : e.image}`
		),
		// A person's own line: the label and the members that name it (R4).
		sessionPlayerLabel,
		// A line nobody claims: the own voice's name (R5).
		ownVoice,
		`${(session as { user?: { displayName?: string | null; username?: string } }).user?.displayName}:${(session as { user?: { username?: string } }).user?.username}`,
		...(session.sessionGuests ?? []).map(
			(g) => `${g.userId}:${g.user?.displayName}:${g.user?.username}`
		),
		// The viewer's own personal lanes: an envoy's line there reruns.
		JSON.stringify(viewerLanesIn((session as { channels?: unknown } | null | undefined)?.channels)),
		// 🚧 A row the server refused a rerun of loses its rerun controls.
		rerunRefusals?.key ?? "",
		// 🚧 Where Delete is refused moves with each turn (★9).
		src.actions.deleteRefusedKey ?? ""
	].join("|")
	for (const m of session.sessionMessages) {
		const key = JSON.stringify([
			castKey,
			m.characterId,
			m.personaId,
			// The speaker's seat member: a re-stamped line re-projects.
			(m as { castMemberId?: number | null }).castMemberId,
			m.userId,
			m.role,
			m.isGenerating,
			m.isNarratorResponse,
			m.metadata?.narratorName,
			// Who the row names (U5g); a fallback stamped at the write.
			(m.metadata as { speaker?: unknown } | undefined)?.speaker,
			(m.metadata as any)?.sprite,
			m.metadata?.isGreeting,
			m.metadata?.swipes?.currentIdx,
			m.metadata?.swipes?.history?.length,
			// A greeting that asks is not rerunnable (`rowAsks`).
			(m as { parts?: unknown[] }).parts?.length,
			(m as { embeddingModel?: string | null }).embeddingModel,
			(m as { embeddingState?: string | null }).embeddingState,
			!!(m as { debugMeta?: unknown }).debugMeta
		])
		const held = lineCache.get(m.id)
		if (held?.key === key) {
			lines[m.id] = held.line
			continue
		}
		const who = getMessageCharacter(m)
		const ref = messageRefOf(session, m)
		const greeting = !!m.metadata?.isGreeting
		const line: ConversationLineV1 = {
			// 🚧 Two verdicts (ruled 2026-10-15): edit, hide and delete read
			// `controllable` (`canActOnMessage`'s rule); swipe, retry and
			// extend read `rerunnable` — wider for an envoy's line in a lane
			// the viewer is the member of.
			controllable: canControlMessage(m),
			rerunnable: canRerunMessage(m),
			// 🚧 Hidden, not refused, on a kept turn's row (owner ruling ★9).
			...(deleteRefused(m as { id: number; channel?: string | null }) ? { deletable: false } : {}),
			speaker: {
				name: m.isNarratorResponse
					? m.metadata?.narratorName || "Narrator"
					: m.characterId
						? castNameOf(session as any, m.characterId, who, ownVoice)
						: resolveCharacterName(who, ownVoice),
				ref,
				// The cast's retold face over the card's (plan cast-retold-fields);
				// a persona line's speaker (`messageSpeaker`) already carries its
				// member's face, or its seat portrait, as the avatar.
				face: remoteFaces.face(
					(m.characterId
						? castFaceOf(session as any, m.characterId, {})
						: null) ?? avatarSrc(who)
				),
				sprite: remoteFaces.face(
					spriteSrc(who as any, shownSpriteOf(m), {
						variantKey: m.id
					})
				),
				// Whose "Dungeon Master" line it is, on a shared session (R4).
				...(m.role === "user" &&
				m.personaId == null &&
				!m.characterId &&
				!m.isNarratorResponse
					? (() => {
							const member = personLine(m)?.member
							return member ? { member } : {}
						})()
					: {})
			},
			swipes: {
				// 🚧 No rerun, no swipe row (2026-10-16): the arrows are a
				// rerun affordance, gone rather than dead.
				show: showSwipeControls(m, greeting) && canRerunMessage(m),
				right: canSwipeRight(m, greeting)
			},
			embedding: embeddingStatusOf(
				(m as { embeddingModel?: string | null }).embeddingModel,
				(m as { embeddingState?: "current" | "stale" | "none" | null })
					.embeddingState
			),
			// Whether a prompt is on record — the prompt itself stays on the
			// page (`prompt-details`); rows reach the widget without it. An
			// administrator's alone (DG1, 2026-11-17).
			promptDetails:
				!!userCtx.user?.isAdmin &&
				!!systemSettingsCtx.settings?.contextDebuggingEnabled &&
				!!(m as { debugMeta?: unknown }).debugMeta
		}
		lineCache.set(m.id, { key, line })
		lines[m.id] = line
	}
	// 🚧 A scene's cast, named and drawn for its divider's faces (lane E):
	// the book's members (the owner's list), a card's face as its lines
	// show it. A guest's page holds no member list: its dividers keep their
	// speakers.
	const members = new Map(
		(src.scenes.lorebookBindingList ?? []).map((b) => [b.id, b])
	)
	const castOf: SceneCastFaces | undefined = members.size
		? (ids) => {
				// One face per person: a member named twice, or two members
				// the same seat answers to, show once.
				const shown = new Set<string>()
				return ids.flatMap((id) => {
					const b = members.get(id)
					if (!b || shown.has(`b:${id}`)) return []
					shown.add(`b:${id}`)
					const cid = b.characterId
					// The seat holding this member names its ref; ⏳ with no
					// seat, the member's linked card's (card-form payload, S5).
					const held = seatOfCastMember(session, b.id)
					const ref =
						(held ? seatRefOf(held.seat, held.form) : null) ??
						(cid != null ? `character:${cid}` : null)
					// The seat's face, a card-less player seat's portrait too
					// (★S3W-1), as the turn line draws it.
					const face = ref
						? remoteFaces.face(
								participantForRefIn(session, ref)?.avatarUrl
							)
						: null
					if (ref) {
						if (shown.has(ref)) return []
						shown.add(ref)
					}
					return [
						{
							ref,
							name: b.name,
							face: face ?? null
						}
					]
				})
			}
		: undefined
	// 🚧 ★ Each further story channel's settle line (CP10): the entries that are a number or null.
	const settledByRaw = (session as { settledLineBy?: unknown }).settledLineBy
	const settledBy =
		settledByRaw && typeof settledByRaw === "object" && !Array.isArray(settledByRaw)
			? Object.fromEntries(
					Object.entries(settledByRaw).filter(([, v]) => v === null || typeof v === "number")
				) as Record<string, number | null>
			: null
	const next: ConversationDossierV1 = {
		sessionId: session.id,
		lines,
		// 🚧 Live scenes (§14 C): each row with its lane, boundaries, clocks
		// and summary state; `scened` adds the lines inside a live range.
		scenes: (sceneList as unknown as LiveSceneRow[]).map((row) =>
			conversationSceneOf(row, castOf, { storyDates: src.data.storyTimeline })
		),
		scened: capturedMessageIds,
		hasOlder: !!pagination?.hasMore,
		loadingOlder: loadingOlderMessages,
		// 🚧 Which channels hold older lines (★7): each copy scrolls back through its own.
		...(Array.isArray(pagination?.olderIn) ? { olderIn: [...pagination!.olderIn] } : {}),
		extendRefusal,
		// 🚧 Back · Forward (RF fix 5): the server's state off the session; the
		// strip adds the owner rule and a reply being written.
		...(src.data.rewind
			? {
					rewind: {
						ahead: src.data.rewind.ahead,
						back: src.data.rewind.back,
						forward: src.data.rewind.forward,
						...(src.data.rewind.step ? { step: src.data.rewind.step } : {})
					}
				}
			: {}),
		// 🚧 pr-6s2 (I §I-1): the settle line — the conversation marks the newest settled line it shows.
		settledThrough: typeof (session as { settledLine?: unknown }).settledLine === "number" ? (session as { settledLine: number }).settledLine : null,
		...(settledBy ? { settledThroughBy: settledBy } : {}),
		isOwner: !isGuest,
		cast: {
			sessionPersonas: (session.sessionPersonas ?? []).map((cp) => ({
				personaId: cp.personaId ?? null,
				persona: cp.persona
					? // The seat's person; the card's owner only when the seat names nobody.
						{ userId: cp.userId ?? cp.persona.userId ?? null }
					: null
			})),
			sessionCharacters: (session.sessionCharacters ?? []).map((cc) => ({
				characterId: cc.characterId ?? null
			}))
		},
		writes: { scenes: offersWrite("scenes"), lore: offersWrite("lore") },
		// 🚧 Scene boundaries (§7): the server's refusals, mirrored.
		sceneBoundaries: sceneBoundariesFor({
			isOwner: !isGuest,
			// 🚧 Every session has a book (own or shared): the server's openScene falls back to the own book.
			readsLorebook: sessionBookOf(session) != null,
			opensScenes: offersWrite("scenes"),
			// Off at either level (Personal > Lorebook > Session, 2026-10-21):
			// the owner's own setting, or the book's (on the joined row).
			loreWritesOff:
				loreWriteLimit({
					personal: effectiveLoreWriteMode(
						userSettingsCtx.settings?.loreWriteMode,
						systemSettingsCtx.settings?.loreWriteModeDefault
					),
					book: (session as { lorebook?: { loreWriteMode?: string } | null })
						.lorebook?.loreWriteMode as LoreWriteMode | undefined
				}).mode === "off"
		}),
		// 🚧 Suggested mode's *New scene?* chips (live scenes §4, lane D):
		// the owner's alone — deciding one is a boundary write.
		...(src.sceneCues && !isGuest
			? {
					sceneCues: src.sceneCues.cues.map((c) => ({
						id: c.id,
						channel: c.channel,
						messageId: c.messageId,
						triggers: [...c.triggers],
						reason: c.reason
					}))
				}
			: {}),
		// The session's summary mode: under Never no Summarize is offered (§5).
		...(src.sceneCues?.settings
			? { sceneSummaryMode: src.sceneCues.settings.summary }
			: {}),
		// 🚧 The book's calendar (§15 G9): the conversation spells its
		// dates — dividers, day marks, history markers — through it.
		storyCalendar: src.data.storyCalendar ?? null,
		// 🚧 Read aloud (speech S7): the conversation autoplays the newest
		// line under `play`. The server's stamp is the session's Read aloud as
		// it applies — its own value, else its preset's, else its genre's, and
		// `off` where the read-aloud registration is absent — refreshed with
		// every session push; without a stamp the session's stored genre
		// field decides.
		readAloud: stampedReadAloud(session) ?? readSpeechSessionSettings(
			(session as { genreFields?: unknown }).genreFields
		).readAloud,
		// How spoken lines play for THIS viewer (their setting); playback only.
		spokenPlayback: userSettingsCtx.settings?.spokenPlayback ?? "auto",
		// The newest loaded line this viewer wrote (a Dialogue box's "your line").
		ownNewestMessageId: ownNewestMessageIdOf(
			session.sessionMessages,
			userCtx.user?.id
		),
		// 🚧 The runs in flight (the `sessions:runStatus` pushes the page hears):
		// a spoken line whose pending run is here reads Speaking… (A4).
		liveRunIds: src.data.liveRunIds,
		// 🚧 The routine runs showing as running — names only, for the turn line.
		runningRoutineNames: src.data.runningRoutineNames,
		// 🚧 The background runs the turn line lists, and the sentence the re-run
		// buttons grey with while a run holds them (absent when none does).
		runsInProgress: runsInProgressOf(
			src.data.runs ?? [],
			{
				statusOf: (status) => statusText(status),
				// The speaker of a line this page holds; none when it is not loaded.
				speakerOf: (id) => lines[id]?.speaker.name
			},
			src.data.summaryRuns ?? []
		),
		...(src.data.rerunWaitsFor ? { rerunWaitsFor: src.data.rerunWaitsFor } : {}),
		// 🚧 The pub's step time limits are off (Admin › Diagnostics): administrators only, as `debugPrompts` (lane dbg-1).
		...(userCtx.user?.isAdmin && systemSettingsCtx.settings?.stepTimeLimitsOff
			? { stepTimeLimitsOff: true as const }
			: {}),
		// 🚧 Whether this pub can speak at all (server-read boolean + reason): the
		// speak icons grey with the reason when it cannot. Read aloud Off is NOT
		// a reason; on-demand still works.
		...(speechOf(session) ? { speech: speechOf(session)! } : {}),
		debugPrompts:
			!!userCtx.user?.isAdmin &&
			!!systemSettingsCtx.settings?.contextDebuggingEnabled,
		selectForSummary,
		summaryEnded,
		composer: {
			draft: composerDraft,
			personas: userPersonasInSession
				.filter((cp) => cp.persona && cp.personaId != null)
				.map((cp) => ({
					personaId: cp.personaId!,
					name: cp.persona!.name
				})),
			seats: ownSeats.flatMap((s) => {
				const seatRef = seatRefOf(s, "player")
				if (!seatRef) return []
				const name =
					participantForRefIn(session, seatRef)?.name ||
					s.seatName?.trim() ||
					s.persona?.name ||
					""
				return [{ seatRef, name }]
			}),
			seatRef: currentSeat ? seatRefOf(currentSeat, "player") : null,
			personaId: currentUserPersona?.personaId ?? null,
			addPersona: showAddPersonaCTA,
			// 🚧 A guest's seat, offered on the story (Lair rewrite D5).
			...(showTakeSeatCTA ? { takeSeat: true } : {}),
			// "Write as Ann…" from the viewer's own card-less seat, else
			// "Write as the Dungeon Master…" (R4's label; S2).
			...(writingAs ? { playerLabel: writingAs } : {}),
			hidden: composerHidden,
			// 🚧 The lanes the genre closed this viewer's composer on, with
			// what each waits on (`set-composer-state@1`, owner ruling
			// 2026-10-15); absent when every composer is open.
			...(() => {
				const closed = composerClosuresFor(
					(session as { composerStates?: unknown }).composerStates,
					userCtx.user?.id ?? null
				)
				return Object.keys(closed).length ? { closed } : {}
			})(),
			channels: sessionChannels,
			// What each channel is called (S1): the strip and a pinned
			// copy's head read the Lair's `sanctum` as _Sanctum_.
			...(sessionFrames?.channelLabels
				? { channelLabels: sessionFrames.channelLabels }
				: {}),
			// What each channel IS (B3, 2026-10-11): a `folio` channel's copy
			// reads as prose unless its `presentation` setting says otherwise.
			...(sessionFrames?.channelRoles
				? { channelRoles: sessionFrames.channelRoles }
				: {}),
			usage: draftCompiledPrompt?.meta?.tokenCounts
				? {
						total: draftCompiledPrompt.meta.tokenCounts.total,
						limit: draftCompiledPrompt.meta.tokenCounts.limit
					}
				: null,
			// A member has the turn controls too (round 2, 2026-10-15): the
			// server's listing and its door decide what is in them; the
			// owner's own tools (Lore, Statistics) stay the owner's.
			tabs: isGuest
				? [
						{
							view: "session-controls",
							title: "Turn controls",
							icon: "message-square"
						}
					]
				: [
						{
							view: "session-controls",
							title: "Turn controls",
							icon: "message-square"
						},
						...(session.lorebookId
							? [
									{
										view: "session-workflow",
										title: "Lore",
										icon: "book-open"
									}
								]
							: []),
						// ⏳ "Pinned images" ("scene-images") is gone (W6):
						// Scene Portraits chooses its own images.
						...(systemSettingsCtx.settings?.contextDebuggingEnabled
							? [
									{
										view: "session-statistics",
										title: "Statistics",
										icon: "bar-chart-2"
									}
								]
							: [])
					],
			actions: sessionActions.length > 0,
			notice: embeddingsStarred(systemSettingsCtx.capabilityDefaults),
			overflow: snapshot(composerMenuActions) as unknown[],
			palette: snapshot(paletteActions) as unknown[],
			newest: newestItem ? snapshot(newestItem) : null,
			sendTonal: shouldShowNextCharacterBlock,
			tray: composerTray.view,
			attachments: composerTray.readers
		},
		turn: {
			order: snapshot(
				turnOrder?.order ?? []
			) as ConversationDossierV1["turn"]["order"],
			candidates: snapshot(
				turnOrder?.candidates ?? []
			) as ConversationDossierV1["turn"]["candidates"],
			// 🚧 pr-6 (R-k): an archived session offers no next turn — its
			// composer is closed by the server, and the turn line goes with it.
			show: shouldShowNextCharacterBlock && !(session as { archivedAt?: unknown }).archivedAt,
			canChoose: canChooseDifferentCharacter,
			ownVoiceName: ownVoice,
			// Why nothing starts by itself: the server sends it to the owner only.
			...(standstill ? { standstill } : {}),
			// 🚧 Who the round waits on once the viewer has had their say
			// (PLAN-dc-after-walk2 Q3-3): "Waiting for Maren Holt".
			...(() => {
				const states = (session as { composerStates?: unknown }).composerStates
				const cast = (stateStore.state?.cast ?? {}) as Record<string, unknown>
				const byId = (cast.byId ?? {}) as Record<string, Record<string, unknown> | undefined>
				const waitingFor = roundWaitingFor({
					// A carded seat is named as its cast member shows it (s27 S2c);
					// its own seat name still wins, in `roundWaitingFor`.
					seats: (session.sessionPersonas ?? []).map((cp) =>
						cp.persona && (session as any).castNames?.[cp.persona.id]
							? {
									...cp,
									persona: {
										...cp.persona,
										name: castNameOf(
											session as any,
											cp.persona.id,
											cp.persona,
											cp.persona.name
										)
									}
								}
							: cp
					) as never,
					rows: session.sessionMessages as never,
					viewerUserId: userCtx.user?.id ?? null,
					preparedOnStory: (turnOrder?.order ?? []).filter(
						(e) => ((e as { channel?: unknown }).channel ?? "main") === "main"
					).length,
					fateOf: (ref) => {
						const bag = castEntryOf(byId, ref)
						const fate = bag?.["core.fate"] ?? bag?.fate
						return typeof fate === "string" ? fate : null
					},
					storyClosedFor: (uid) => Object.hasOwn(composerClosuresFor(states, uid), "main")
				})
				return waitingFor.length ? { waitingFor } : {}
			})()
		},
		readOnly: modeMissing
			? { genreId: ((session as any)?.genreId as string | null) ?? null }
			: null,
		state: {
			ledgers: Object.fromEntries(
				session.sessionMessages
					.map((m) => [m.id, stateStore.ledgerFor(m.id)] as const)
					.filter(([, groups]) => groups.length)
			) as ConversationDossierV1["state"]["ledgers"],
			// 🚧 The ledger head (§15 G13): clock moves made before any line.
			head: stateStore.ledgerHead() as NonNullable<ConversationDossierV1["state"]["head"]>,
			pending: Object.fromEntries(
				session.sessionMessages
					.map(
						(m) =>
							[
								m.id,
								stateStore
									.pendingFor(m.id)
									.map(describeProposalRow)
							] as const
					)
					.filter(([, rows]) => rows.length)
			),
			waiting: stateStore.pending.map(describeProposalRow)
		},
		appBackground: !!userSettingsCtx.settings?.backgroundImagePath
	}
	// A streamed reasoning delta replaces the generating row's `metadata`, so
	// this reruns every frame and builds an equal object; the widget wire skips
	// a section by reference, so hand back the held one. The same object comes
	// back only when its content is equal, so a widget misses nothing; one
	// embedded by reference and mutated in place would be missed (the page's
	// owners replace `sessionFrames`, `storyCalendar`, `lorebookAnnexView`).
	const prev = lastDossier.get(lineCache)
	if (prev && samePlainData(prev, next)) return prev
	lastDossier.set(lineCache, next)
	return next
}
