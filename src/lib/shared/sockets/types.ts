// Global Socket Types
// This file contains all the type definitions for socket communications
// Moved from app.d.ts to be shared between client and server

import type { ListResponse } from "ollama"
import type {
	LibraryCatalogItem,
	CardSourceId,
	CardSourceSort
} from "$lib/shared/library/types"
import type { ComboRow } from "$lib/shared/capabilities/combos"
import type {
	EntryTypeId,
	LorebookEntry,
	LorebookEntryPatch,
	NewLorebookEntry
} from "$lib/shared/entries/types"
import type { MediaFrame } from "$lib/shared/media/frame"
import type { ModelFacts } from "$lib/shared/connections/modelFacts"
import type { MachineHardware as MachineHardwareShape } from "$lib/shared/connections/machineHardware"
import type {
	I18n as SdkI18n,
	RoutineLogEntryV1 as SdkRoutineLogEntryV1,
	StoryCalendar as SdkStoryCalendar,
	Stroke as SdkStroke,
	TemplateScope as SdkTemplateScope
} from "@serene-pub/sdk"
import type { SpriteSetView } from "$lib/shared/sprites"
import type { CharacterLikenessInput } from "$lib/shared/characters/likeness"
import type { CharacterCreatorNotes } from "$lib/shared/characters/profile"
import type { LoreWriteMode } from "$lib/shared/lorebooks/loreWriteMode"
import type { EntryTimeWire } from "$lib/shared/lorebooks/amendments"
import type { CastMemory } from "$lib/shared/lorebooks/castMemory"
import type {
	GenreRulesOffer,
	RulesChoice
} from "$lib/shared/rulesets/rulesOffer"
import type { RetoldField } from "$lib/shared/lorebooks/retold"
import type { ConversationPerson } from "$lib/shared/sockets/conversations"

declare global {
	namespace Sockets {
		// Error types
		interface ErrorResponse {
			error: string
			description?: string
		}

		/**
		 * 🚧 One row of an **Edit history** (an entry's, a card version's, a
		 * cast version's or a scene's), worded for the asker (`entries:redlines`,
		 * `characterVersions:redlines`, `scenes:redlines`). `who` names a session only to someone
		 * who may open it; never a run id, model or connection.
		 */
		interface RedlineView {
			id: number
			/** The dated change edited; null for the entry itself. */
			amendmentId: number | null
			/** "the change from ‹date›" for a dated change; null for the entry. */
			version: string | null
			cause:
				| "save"
				| "routine"
				| "apply"
				| "revert"
				| "take-back"
				| "restore"
				| "scene-compiler"
			who: string
			/** The asker wrote it. */
			mine: boolean
			/** ISO. */
			at: string
			changes: {
				key: string
				label: string
				before: unknown
				after: unknown
				wasAbsent: boolean
				nowAbsent: boolean
				/** A cast version's key read its card's value before / after (`before` / `after` are null then). */
				beforeFollows?: boolean
				afterFollows?: boolean
				/** A picture's key: only that it changed is shown (`before` / `after` are null). */
				noPreview?: boolean
			}[]
		}

		/**
		 * 🚧 A card version's or a cast version's **Edit history** on the wire
		 * (`lore_redlines.character_version_id`). Every reply is scoped on
		 * `characterVersionId`, which names a card version or a cast version
		 * alike; never pushed.
		 */
		namespace CharacterVersions {
			/**
			 * `characterVersions:redlines`: one version's Edit history, newest
			 * first. A card version: its card's owner. A cast version: whoever
			 * may open its lorebook. `canRestore` and `canClear` say what this
			 * asker may do with it.
			 */
			namespace Redlines {
				interface Params {
					characterVersionId: number
				}
				interface Response {
					characterVersionId: number
					/** The card, for a card version; null for a cast version. */
					cardId: number | null
					/** The lorebook, for a cast version; null for a card version. */
					lorebookId: number | null
					canRestore: boolean
					canClear: boolean
					redlines: RedlineView[]
				}
				interface ErrorResponse {
					characterVersionId?: number
					error: string
				}
			}
			/**
			 * `characterVersions:restoreRedline`: put what one row changed back,
			 * through that version's own save (recorded, cause `restore`). The
			 * list is sent again as `characterVersions:redlines`.
			 */
			namespace RestoreRedline {
				interface Params {
					redlineId: number
				}
				interface Response {
					redlineId: number
					characterVersionId: number
				}
				interface ErrorResponse {
					redlineId?: number
					error: string
				}
			}
			/**
			 * `characterVersions:clearRedlines`: delete one version's Edit
			 * history. A card version: its card's owner; a cast version: its
			 * lorebook's owner.
			 */
			namespace ClearRedlines {
				interface Params {
					characterVersionId: number
				}
				interface Response {
					characterVersionId: number
					cleared: number
				}
				interface ErrorResponse {
					characterVersionId?: number
					error: string
				}
			}
		}

		/**
		 * The revision-bearing address of an entity's avatar, joined alongside
		 * `avatarMediaId` by every payload builder that ships one.
		 *
		 * A character or persona row holds an id and nothing else, and
		 * `/media/{id}?v=thumb` is ONE URL string for every revision of that
		 * file — so a browser that cached those pixels keeps serving them when
		 * the row changes in place (a re-cut thumbnail, a moved display
		 * pointer). `/media/{uuid}?v=thumb&r={rev}` changes when the bytes do,
		 * which is what dislodges them.
		 *
		 * Null when the entity wears no avatar; absent when the builder did not
		 * join, which the client reads as "fall back to the by-id redirect".
		 */
		interface AvatarMedia {
			uuid: string
			rev: number
			/** The stored crop, so "adjust crop" opens on what is stored rather
			 *  than on the default rule. Null when nothing was cropped. */
			frame?: MediaFrame | null
		}

		/** A character or persona on the wire, with its avatar's real address
		 *  joined on. Additive: every consumer of the bare row still type-checks. */
		type WithAvatarMedia<T> = T & { avatarMedia?: AvatarMedia | null }

		/** Shape of the `*:searchLibrary:error` events (characters and personas both emit this). */
		interface SearchLibraryErrorResponse {
			error: string
			unreachable?: boolean
			rateLimited?: boolean
			retryAfterMs?: number
			requestId?: string
		}

		/**
		 * One row of `connection_defaults`, on the wire.
		 *
		 * Named once here rather than spelled inline at each of the three places
		 * that send it — `systemSettings:get`, `connectionDefaults:list`, and
		 * `SystemSettingsCtx`. It was inline in all three, which is how one of
		 * them ends up nullable and the other two not.
		 *
		 * Both halves are independently nullable and that asymmetry is the
		 * contract: a null `connectionId` is fatal to a run, a null
		 * `samplingConfigId` is not — `resolveSampling(null)` means "send
		 * nothing and let the backend use its own defaults", which is a
		 * perfectly good answer.
		 */
		interface CapabilityDefault {
			connectionId: number | null
			/**
			 * WHICH MODEL on that endpoint (0114).
			 *
			 * NULL beside a stated `connectionId` means the registration is
			 * INCOMPLETE, and it resolves as unconfigured — a connection has no
			 * default model to fall back to, so "the endpoint, whichever model"
			 * names nothing a run can dispatch to. Every registration the
			 * backfill left behind, and every one the `ON DELETE SET NULL` on
			 * `connection_models` releases, reads this way. See
			 * `docs/connections.md`, "Choosing a pair".
			 *
			 * ⚠ Half of a PAIR. It travels with `connectionId` and is cleared
			 * whenever that changes — a `connection_models` row belongs to one
			 * endpoint, so a model surviving an endpoint change would name a
			 * model of some other connection.
			 */
			connectionModelId: number | null
			samplingConfigId: number | null
		}

		// Authentication namespace
		namespace Auth {
			namespace Login {
				interface Params {
					username: string
					password: string
				}
				interface Response {
					user: {
						id: number
						username: string
						isAdmin: boolean
					}
					token: string
				}
			}
			namespace LoginError {
				interface Params {}
				interface Response {
					error: string
				}
			}
			namespace LoginSuccess {
				interface Params {}
				interface Response {
					user: {
						id: number
						username: string
						isAdmin: boolean
					}
					token: string
				}
			}
			namespace Logout {
				interface Params {}
				interface Response {}
			}
			namespace LogoutError {
				interface Params {}
				interface Response {
					error: string
				}
			}
			namespace LogoutSuccess {
				interface Params {}
				interface Response {}
			}
		}

		// Characters namespace - using Params/Ack pattern
		namespace Characters {
			/** A card version as the version picker lists it. */
			interface CardVersionSummary {
				id: number
				number: number
				label: string | null
			}
			/**
			 * 🚧 A cast member that stays on an older card version after a Save
			 * as new version.
			 */
			interface StayingMember {
				castMemberId: number
				lorebookId: number
				name: string
				cardVersionId: number
				label: string | null
			}
			namespace List {
				interface Params {}
				interface Response {
					/**
					 * `isPersona` / `isDefaultPersona` / `folderId` ride the
					 * row: the persona picker and the folder-grouped library
					 * are both reads of THIS list, not of a second family.
					 */
					characterList: (WithAvatarMedia<Partial<SelectCharacter>> & {
						/**
						 * A character another person **shared** with the asker
						 * (PLAN-private-messages §6.7): read and copy only. Absent
						 * on the asker's own rows.
						 */
						isSharedWithMe?: boolean
						/** The sharer's display name (else username). Shared rows only. */
						ownerName?: string | null
					})[]
				}
			}
			namespace Get {
				interface Params {
					id: number
					/** The card version to show; absent: the current one. */
					cardVersionId?: number
				}
				interface Response {
					/** The card version shown. */
					cardVersionId?: number
					/** The card's current card version: the highest number. */
					currentCardVersionId?: number
					/** Every card version, by number ascending. */
					cardVersions?: CardVersionSummary[]
					/**
					 * Present for a provided card (the card of a plugin's or the
					 * pub's lorebook): nobody changes it, so the client offers no
					 * edit controls and shows `reason` once beside its copy action.
					 */
					readOnly?: { reason: string }
					// The vector and its bookkeeping are deliberately
					// excluded — see the `columns` restriction in
					// charactersGet (characters.ts) — unlike Create/Update
					// below, which return the full row.
					character:
						| (WithAvatarMedia<
								Omit<
									SelectCharacter,
									| "embedding"
									| "embeddingModel"
									| "embeddingSourceHash"
									| "embedTextHash"
									| "vectorizedAt"
								>
						  > & {
								isOwner: boolean
								ownerName: string | null
								tags: string[]
								/** The people the owner shared it with. Owner only. */
								sharedWith?: ConversationPerson[]
								/** True when the asker reads it through a share. */
								isSharedWithMe?: boolean
						  })
						| null
					/**
					 * The requested character id — present on a not-found reply so
					 * the interest scope can still be derived.
					 *
					 * A reply with `character: null` has no `character.id` for
					 * `SCOPED_EVENTS` to read, so without this the payload would
					 * carry no scope and only a bare `characters:get` key — one that
					 * matches every other character's reply as well — could receive
					 * it. Absent on a successful reply, where the id is on the
					 * character. Same treatment as `Sessions.Get.Response`.
					 */
					characterId?: number
				}
			}
			namespace Create {
				interface Params {
					// "characters:create" always derives userId from the
					// authenticated socket (see charactersCreate in
					// characters.ts) — the client never supplies it.
					character: Omit<InsertCharacter, "userId">
					avatarFile?: Buffer
					/**
					 * 🚧 The card's likeness (DESIGN-image-generation §5), stored
					 * in `extensions.serenepub.likeness`. Absent: untouched;
					 * `null`: removed.
					 */
					likeness?: CharacterLikenessInput | null
				}
				interface Response {
					character: WithAvatarMedia<SelectCharacter>
				}
			}
			namespace Update {
				interface Params {
					character: UpdateCharacter
					avatarFile?: Buffer | null
					/** 🚧 As on `Create.Params`. Absent: untouched; `null`: removed. */
					likeness?: CharacterLikenessInput | null
					/** The card version to write; absent: the current one. */
					cardVersionId?: number
					/** Write a new card version instead; `label` absent: the suggested one. */
					saveAsNewVersion?: { label?: string | null }
				}
				interface Response {
					character: WithAvatarMedia<SelectCharacter>
					/** The card version shown (or written). */
					cardVersionId: number
					/** The card's current card version: the highest number. */
					currentCardVersionId: number
					/** Every card version, by number ascending. */
					cardVersions: CardVersionSummary[]
					/** 🚧 Cast members that stay on an older card version. */
					staying?: StayingMember[]
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				/**
				 * Emitted to every view of the person's (bare — not in
				 * `SCOPED_EVENTS`), so each listener filters on the book or the
				 * session it shows.
				 */
				interface Response {
					/** The `requestId` the delete was sent with, when it had one. */
					requestId?: string
					success?: string
					error?: string
					/** The scene that went. */
					id?: number
					/** The book it was in. */
					lorebookId?: number
					/** The session it captured, if any. */
					sessionId?: number | null
				}
			}
			/**
			 * Token counts for a card's strokes, as the form shows them
			 * (DESIGN-card-strokes §A.5) — counted against the default text
			 * connection's tokenizer, stored nowhere. `model` is `null` when the
			 * rough estimate counted; to a non-admin it names the tokenizer,
			 * never a connection.
			 */
			namespace CountStrokeTokens {
				interface Params {
					/** At most `STROKE_LIMITS.maxStrokes`. */
					strokes: SdkStroke[]
					/** Echoed, so the form that asked can claim its reply. */
					requestId?: string
				}
				interface Response {
					/** One per stroke, in order — the stroke as it compiles (`Label: text`). */
					perStroke: number[]
					/** Each kind's whole compile, separators included. */
					perKind: { description: number; personality: number }
					model: string | null
					requestId?: string
				}
			}
			/**
			 * A card's embedded lorebook, HELD on the server (a **held
			 * import**, NOMENCLATURE §16) for the "Import the lorebook?"
			 * dialog, which imports it by `lorebooks:import`'s
			 * `heldImportId`. The book itself never crosses the wire back.
			 */
			interface HeldCardBook {
				heldImportId: string
				/** The book's own name, for the dialog to offer. */
				name: string
			}
			namespace ImportCard {
				interface Params {
					file: string // base64 encoded file (JSON or PNG)
				}
				interface Response {
					status: "created" | "unchanged" | "conflict"
					character: SelectCharacter | null
					/** Only on "created"; null when the card carries no book. */
					book: HeldCardBook | null
					conflict?: {
						existingCharacter: SelectCharacter
						/**
						 * The **held import** (NOMENCLATURE §16): the file stays
						 * on the server and the choice names it in
						 * ImportResolve.Params — never the file itself, which
						 * would cross the wire twice more and reach every tab.
						 * Only this person can settle it, once.
						 */
						heldImportId: string
						/** The card's current card version. */
						currentVersion: CardVersionSummary
						/** The label the file's card version is offered under. */
						suggestedLabel: string | null
					}
					/**
					 * Non-fatal problems during an otherwise successful
					 * import — e.g. the card's image exceeded the size limit
					 * and was skipped. The character IS imported; these are
					 * shown as a warning rather than an error, because
					 * reporting them as a failure for a character that
					 * actually exists is what made this flow confusing.
					 */
					warnings?: string[]
					/**
					 * What the import decided, one line each — not problems:
					 * whether the card's book became keyword strokes or is
					 * offered as a lorebook, what became of its stats (the
					 * card dowry: added, re-owned, renamed, left out), extension
					 * data too large to keep (DESIGN-card-strokes §A.6, §B.6).
					 * Absent when there is nothing to say.
					 */
					summary?: string[]
				}
			}
			namespace ImportResolve {
				interface Params {
					/** ⏳ `overwrite` is read as `addVersion` until the client says it. */
					action: "addVersion" | "createNew" | "overwrite"
					/** The new card version's label; absent: the suggested one. */
					label?: string | null
					/** From ImportCard.Response.conflict. */
					heldImportId: string
					existingId: number
				}
				interface Response {
					character: SelectCharacter
					/** The card version the file was added as. Only on `addVersion`. */
					cardVersionId?: number
					book: HeldCardBook | null
					/** See ImportCard.Response.warnings. */
					warnings?: string[]
					/** See ImportCard.Response.summary. */
					summary?: string[]
				}
			}
			namespace ExportCard {
				interface Params {
					id: number
					/** `charx` is the one format that carries sprites (DESIGN-sprites §4). */
					format?: "json" | "png" | "charx"
					/** Optional — embeds the whole shared lorebook (must be bound to this character) into the export. */
					lorebookId?: number | null
				}
				interface Response {
					blob: Buffer
					filename: string
				}
			}
			namespace SearchLibrary {
				interface Params {
					searchTerm?: string
					source?: CardSourceId
					category?: string
					sort?: CardSourceSort
					/** Only CharaVault honors this (its ?has_book= param) — ignored by other sources. */
					hasBook?: boolean
					/** Only CharaVault honors this (its ?creator= param) — ignored by other sources. */
					creatorFilter?: string
					/**
					 * Which of the source's CATALOGUES to browse — the word
					 * describes the remote library, not our table. A card
					 * source still publishes characters and personas
					 * separately (`supportsPersonas`), and a persona-catalogue
					 * card lands here flagged `isPersona`. Defaults to
					 * `"characters"`.
					 */
					catalog?: "characters" | "personas"
					cursor?: { limit: number; offset: number }
					/**
					 * Client-generated, echoed back verbatim on the response —
					 * lets the client tell which in-flight request a given
					 * response belongs to and discard stale ones, without
					 * blocking new searches from being sent while an older one
					 * is still pending (which previously made a slow CharaVault
					 * response feel like it froze the whole page).
					 */
					requestId?: string
				}
				interface Response {
					characters: LibraryCatalogItem[]
					hasMore: boolean
					/** Raw upstream offset for the next page's cursor — see CardSourceSearchResult.nextOffset. */
					nextOffset?: number
					requestId?: string
				}
			}
			namespace ImportFromLibrary {
				interface Params {
					source: CardSourceId
					ref: unknown
					/** See SearchLibrary.Params.catalog. */
					catalog?: "characters" | "personas"
				}
				interface Response {
					character: SelectCharacter
					book: HeldCardBook | null
					/** See ImportCard.Response.summary. */
					summary?: string[]
				}
			}
			namespace ListGallery {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
				}
				interface Response {
					images: Media[]
					/** The card whose it is; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; absent for a card's. */
					castMemberId?: number
				}
			}
			namespace UploadGalleryImage {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					imageFile: Buffer | Uint8Array
					mimeType: string
				}
				interface Response {
					success: boolean
					media: Media
					/** The card whose it is; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; absent for a card's. */
					castMemberId?: number
				}
			}
			namespace DeleteGalleryImage {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					mediaId: number
				}
				interface Response {
					success: boolean
					/** The card whose it was; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose it was; absent for a card's. */
					castMemberId?: number
				}
			}
			namespace SetAvatar {
				interface Params {
					characterId: number
					mediaId: number
				}
				interface Response {
					character: any
				}
			}
			namespace ReorderGallery {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					/** Full gallery in the desired new order (ids as returned by ListGallery). */
					mediaIds: number[]
				}
				/** The gallery as it now stands, keyed as `ListGallery` is. */
				type Response = ListGallery.Response
			}
			/*
			 * Sprites (DESIGN-sprites §7). Every reply and cascade carries
			 * `characterId` top-level — errors included — because the family is
			 * SCOPED on it (`SCOPED_EVENTS`). Every mutation answers with the
			 * character's whole sprite list, so one handler shape serves them all.
			 */
			namespace ListSprites {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
				}
				interface Response {
					/** The card whose it is; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; absent for a card's. */
					castMemberId?: number
					/** Default set first. */
					sets: SpriteSetView[]
					/** 🚧 A cast member's card's sets, sent while the card draws the member — the member has no sprites with pictures of its own; read-only here. */
					fromCard?: { characterId: number; sets: SpriteSetView[] }
				}
			}
			namespace CreateSpriteSet {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					name: string
				}
				type Response = ListSprites.Response
			}
			namespace UpdateSpriteSet {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					setId: number
					/** A new name. ⚠ Strands cast amendments naming the old one. */
					name?: string
					/** Make this the character's default set. */
					makeDefault?: boolean
				}
				type Response = ListSprites.Response
			}
			namespace DeleteSpriteSet {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					setId: number
				}
				type Response = ListSprites.Response
			}
			namespace UploadSprite {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					/** Omitted = the default set (created when missing). */
					setId?: number
					label: string
					imageFile: Buffer | Uint8Array
					filename?: string
				}
				type Response = ListSprites.Response
			}
			namespace AddStandardSprites {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					setId?: number
				}
				type Response = ListSprites.Response & { added: number }
			}
			namespace UpdateSprite {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					spriteId: number
					/** Move to another sprite label. */
					label?: string
					/** Move to another set of the same character. */
					setId?: number
				}
				type Response = ListSprites.Response
			}
			namespace DeleteSprite {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					spriteId: number
				}
				type Response = ListSprites.Response
			}
			/**
			 * The Sprites tab's test box: which sprite the default picker would
			 * choose for a line, in one set, with its score and runner-up.
			 * `reason` says why there is no pick (no embedding model, no sprites).
			 */
			namespace TestSprite {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					setId?: number
					text: string
				}
				interface Response {
					/** The card whose it is; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; absent for a card's. */
					castMemberId?: number
					text: string
					pick: {
						set: string
						label: string
						score: number
						runnerUp?: { label: string; score: number }
					} | null
					reason?: string
				}
			}
			/*
			 * 🚧 Fill empty sprites (DESIGN-image-generation §6.3; I5). The
			 * card's owner or an admin; for a cast member's own sets
			 * (`castMemberId`), whoever may edit its lorebook. `previewSpriteFill` answers the form:
			 * the labels it would draw (empty sprites by default), the cost
			 * line and the notices the picture step raises before a run.
			 * `fillSprites` starts the run and acks at once; the run reports
			 * on `characters:spriteFill` until a `done` or `failed` phase.
			 */
			namespace PreviewSpriteFill {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					setId?: number
					/** Omitted or empty = every empty sprite in the set. */
					labels?: string[]
				}
				interface Response {
					/** The card whose it is; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; absent for a card's. */
					castMemberId?: number
					setId: number | null
					setName: string
					labels: string[]
					emptyLabels: string[]
					allLabels: string[]
					pictures: number
					calls: number | null
					/** *28 pictures · 3 calls* — the pair and price for an admin only. */
					line: string
					notices: string[]
					refusal?: string
					error?: string
				}
			}
			/**
			 * 🚧 **Re-express from neutral** (DESIGN-image-generation §6.3):
			 * redraw the set's neutral sprite as `label` with the Sprites
			 * loadout's pair — only when its sheet says `expressions`. The
			 * card's owner or an admin (a cast member: whoever may edit its
			 * lorebook). Answers with the whole sprite list,
			 * like every sprite write.
			 */
			namespace ExpressSprite {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					/** Omitted = the default set. */
					setId?: number
					label: string
				}
				interface Response extends ListSprites.Response {
					/** The sprite the new picture landed in. */
					spriteId?: number
					label?: string
					error?: string
				}
			}
			namespace FillSprites {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					setId?: number
					/** Omitted or empty = every empty sprite in the set. */
					labels?: string[]
					/** The client's id for the run — what Stop sends back. */
					runId?: string
				}
				interface Response {
					/** The card whose it is; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; absent for a card's. */
					castMemberId?: number
					runId: string
					error?: string
				}
			}
			namespace SpriteFill {
				interface Progress {
					/** The card whose it is; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; absent for a card's. */
					castMemberId?: number
					runId: string
					phase: "drawing" | "cutting" | "attaching" | "done" | "failed"
					labels: string[]
					setId: number | null
					status?: unknown
					/** The backend's own line when it has one — *In the Horde's queue at position 3* — plain text, shown when no `status` is. */
					message?: string
					percent?: number
					drawn?: Array<{ label: string; uuid: string }>
					attached?: Array<{ label: string; spriteId: number }>
					missing?: string[]
					error?: string
				}
			}
			/*
			 * 🚧 Generate portrait (DESIGN-image-generation §6.2; I8). The
			 * card's owner or an admin; for a cast member's own gallery
			 * (`castMemberId`), whoever may edit its lorebook. `previewPortrait` answers the dialog:
			 * the cost line and the notices the picture step raises before a
			 * run. `generatePortrait` starts the run and acks at once; the run
			 * reports on `characters:portrait` until `done` or `failed`, and
			 * its pictures land in the card's gallery. `setLikenessImage`
			 * (owner only) makes a gallery picture the likeness image.
			 */
			namespace PreviewPortrait {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					/** 1–4; default 2. */
					count?: number
					/** Which prompt row: tag line or sentence. Default tags. */
					style?: "tags" | "prose"
				}
				interface Response {
					/** The card whose it is; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; absent for a card's. */
					castMemberId?: number
					count: number
					style: "tags" | "prose"
					pictures: number
					calls: number | null
					/** *2 pictures · 1 call* — the pair and price for an admin only. */
					line: string
					notices: string[]
					refusal?: string
					/** Whether the run stops to show the prompt first. */
					review: boolean
					error?: string
				}
			}
			namespace GeneratePortrait {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					count?: number
					style?: "tags" | "prose"
					/** The client's id for the run — what Stop sends back. */
					runId?: string
				}
				interface Response {
					/** The card whose it is; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; absent for a card's. */
					castMemberId?: number
					runId: string
					error?: string
				}
			}
			namespace Portrait {
				interface Progress {
					/** The card whose it is; absent for a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; absent for a card's. */
					castMemberId?: number
					runId: string
					phase: "drawing" | "offering" | "done" | "failed"
					count: number
					status?: unknown
					/** The backend's own line when it has one — *In the Horde's queue at position 3* — plain text, shown when no `status` is. */
					message?: string
					percent?: number
					/** Pictures placed in the gallery, with the key each was drawn for. */
					offered?: Array<{ mediaId: number; key: string | null }>
					missing?: string[]
					error?: string
				}
			}
			namespace SetLikenessImage {
				interface Params {
					characterId: number
					mediaId: number
				}
				interface Response {
					characterId: number
					imageMediaId: number
					error?: string
				}
			}
			/*
			 * 🚧 Describe from image (DESIGN-image-generation §5; D1). The
			 * card's owner or an admin. `probe` asks only whether a model
			 * that reads pictures is set up; otherwise the likeness image is
			 * described and the tag line returned — nothing is saved.
			 */
			namespace DescribeLikeness {
				interface Params {
					characterId: number
					/** Answer `available` only; run nothing. */
					probe?: boolean
					/** The form's unsaved likeness image; `null` = the avatar. */
					imageMediaId?: number | null
					/** The client's id for the run — what Stop sends back. */
					runId?: string
				}
				interface Response {
					characterId: number
					/** A model that reads pictures is set up. */
					available: boolean
					/** The cleaned tag line, on a run. */
					prompt?: string
					runId?: string
					error?: string
				}
			}
			namespace ReorderSprites {
				interface Params {
					/** The card whose it is; absent when `castMemberId` names a cast member's own. */
					characterId?: number
					/** 🚧 The cast member whose own it is; name this or `characterId`, never both. */
					castMemberId?: number
					setId: number
					label: string
					/** That label's variants in the new order. */
					spriteIds: number[]
				}
				type Response = ListSprites.Response
			}
			/**
			 * Make this the persona a new session starts with.
			 *
			 * One transaction: the caller's previous default is cleared and
			 * this one set, so `characters_default_persona_unique` never sees
			 * two. Sets `isPersona` too — a default you cannot play is not a
			 * state worth having.
			 */
			namespace SetDefaultPersona {
				interface Params {
					characterId: number
				}
				interface Response {
					success: boolean
				}
			}
			/** File a character under a folder, or `null` for the top level. */
			namespace SetFolder {
				interface Params {
					characterId: number
					folderId: number | null
				}
				interface Response {
					success?: boolean
					error?: string
					characterId?: number
				}
			}
		}

		/**
		 * A file as a client is allowed to see it (28 §7, resplit by 0182).
		 *
		 * Note what is NOT here: `path`. `toClientMedia` is the only thing that
		 * builds one, its return type has no path field, and since 0182 a path
		 * only exists on a `variants` row that no payload builder ever loads —
		 * so leaking the on-disk location stays a type error rather than a
		 * review catch.
		 *
		 * `mime`/`bytes` describe the DISPLAY variant. They come off the file
		 * row (denormalised there on purpose) so that building this needs one
		 * query and no variant lookup.
		 */
		interface Media {
			/** `files.id`. What `avatarMediaId` and friends point at. */
			id: number
			/** The public address, shared by every variant of this file. */
			uuid: string
			/** Cache token. Every URL below carries it; it changes when the
			 *  bytes behind that URL do, which is what lets the response be
			 *  immutable for a year. */
			rev: number
			kind: string
			/** The display variant's mime. */
			mime: string
			/** The display variant's byte length. */
			bytes: number
			width: number | null
			height: number | null
			/** Milliseconds, when the source has a time dimension. */
			durationMs: number | null
			/** The region a thumbnail is cut from, in source pixels of the
			 *  original. Null means the default rule applies — see
			 *  `$lib/shared/media/frame`. */
			frame: MediaFrame | null
			filename: string | null
			visibility: string
			position: number
			/** `/media/{uuid}?r={rev}` — the display form. ALREADY HAS A QUERY
			 *  STRING: anything appending to it must use `&`. */
			url: string
			/** `/media/{uuid}?v=thumb&r={rev}`. Derived on first request, so the
			 *  first fetch of a fresh upload pays for the encode. */
			thumbUrl: string
			/** `/media/{uuid}?v=original&r={rev}`. The bytes as uploaded — for a
			 *  download or a card export, never for routine rendering. */
			originalUrl: string
			characterId: number | null
			sessionId: number | null
			messageId: number | null
		}

		/** One stored representation, for the management panel only. */
		interface MediaVariantRow {
			variant: string
			mime: string
			bytes: number
			isOriginal: boolean
			cache: boolean
			fidelity: string
			/** True when `files.display_variant_id` names this row — i.e. this
			 *  is what a bare `/media/{uuid}` serves. */
			isDisplay: boolean
		}

		/** A file plus the extras the management panel needs. */
		interface ManagedMedia extends Media {
			createdAt: string
			/** Bytes on disk across EVERY representation. `bytes` above is only
			 *  what showing this file costs; this is what storing it costs, and
			 *  they are different questions once one file has three rows. */
			storedBytes: number
			/** What is held right now. A freshly uploaded file that has never
			 *  been viewed has exactly one entry — that is healthy, not a
			 *  missing thumbnail. */
			variants: MediaVariantRow[]
			/** What the file is grouped under. `name` is null when the parent
			 *  no longer exists — which is exactly how an orphan becomes
			 *  visible, since 28 keeps the id rather than nulling it. */
			attachedTo: {
				type: "character" | "session"
				id: number
				name: string | null
			} | null
			/**
			 * The parent id is stale: this file names a character or a
			 * session that has been deleted, so nothing can reach it any more.
			 *
			 * Server-computed, because "no name came back" and "there is no
			 * parent to name" are different states and only the server can tell
			 * them apart. A file with `attachedTo: null` is a user-level upload
			 * with no parent BY DESIGN — not an orphan, and never reclaimable
			 * on that basis.
			 */
			orphaned: boolean
			/**
			 * How many DISTINCT messages render this file — a `core:image` /
			 * `core:file` part, or an `image` block inside a block tree.
			 *
			 * Deleting a file does NOT remove these parts (28 §2 tolerates the
			 * dangling reference on purpose), so this is the count of chat
			 * transcripts that would show a broken image afterwards. Non-zero
			 * makes `media:delete` require `confirmMessageRefs`.
			 */
			messageRefs: number
		}

		namespace Media {
			namespace List {
				interface Params {
					sort?: "newest" | "oldest" | "largest" | "smallest" | "name"
					kind?: string
					/** Spoken-audio rows (`meta.spoken`) are excluded unless asked
					 *  for (speech S8). Default false. */
					includeSpoken?: boolean
				}
				interface Response {
					media: ManagedMedia[]
					totalBytes: number
				}
			}
			namespace RegenerateThumbnail {
				interface Params {
					mediaId: number
				}
				interface Response {
					mediaId: number
					regenerated: boolean
				}
			}
			namespace SetVisibility {
				interface Params {
					mediaId: number
					visibility: string
				}
				interface Response {
					mediaId: number
					visibility: string
				}
			}
			/**
			 * Re-cut what a thumbnail shows, without touching the bytes.
			 *
			 * `frame` is in source pixels of the ORIGINAL, and NULL clears it so
			 * the default rule applies again — it is never the rule's current
			 * output written down. The existing thumbnail is removed and `rev`
			 * bumped, so every open view re-addresses the new crop.
			 */
			namespace SetFrame {
				interface Params {
					mediaId: number
					frame: MediaFrame | null
				}
				interface Response {
					media: Media
				}
			}
			namespace Delete {
				interface Params {
					mediaId: number
					/**
					 * Acknowledges that messages render this file and will show
					 * a broken image once it is gone.
					 *
					 * The handler REFUSES a referenced file without it, and
					 * re-counts rather than trusting a number from the client —
					 * a panel left open while a session generated another image
					 * is holding a stale count, and the point of the gate is
					 * that nobody deletes chat history's images unaware.
					 */
					confirmMessageRefs?: boolean
				}
				interface Response {
					mediaId: number
					/** Messages left showing a broken image by this delete —
					 *  what the caller confirmed, echoed back. */
					messageRefs: number
				}
			}
			/** What the cleanup actions would do, priced before anyone commits. */
			namespace CleanupPreview {
				interface Params {}
				interface Response {
					/** Freely re-derivable rows (`cache: true`). The safe
					 *  action. */
					derived: { files: number; variants: number; bytes: number }
					/**
					 * Originals that can be culled because a full-fidelity
					 * representation already exists that is NOT LARGER.
					 *
					 * A JPEG photograph never qualifies, and that is correct:
					 * its lossless WebP would be bigger, so culling would free
					 * the small file and keep the big one — the opposite of what
					 * an admin means by "reclaim space".
					 */
					originals: { files: number; bytes: number }
					/** Counted, not culled, with the reason — so "why did it
					 *  skip 400 of my photos" is answerable. */
					skipped: { files: number; reason: string }[]
					derivedCacheEnabled: boolean
				}
			}
			namespace CullDerived {
				interface Params {}
				interface Response {
					variants: number
					bytes: number
					/** Spoken-audio files reclaimed with the derived forms. */
					spokenFiles?: number
				}
			}
			/** Spoken lines folded row (speech S8). No `sessionId`: pub-wide, admin
			 *  only; with one: that session's owner or an admin. */
			namespace SpokenSummary {
				interface Params {
					sessionId?: number
				}
				interface Response {
					count: number
					bytes: number
					keep: "forever" | "archived" | number
					sessionId: number | null
				}
			}
			namespace ClearSpoken {
				interface Params {
					sessionId?: number
				}
				interface Response {
					cleared: number
					bytes: number
					sessionId: number | null
				}
			}
			/** Admin only: the pub setting `speech.keepSpokenAudio`. */
			namespace SetKeepSpokenAudio {
				interface Params {
					keep: "forever" | "archived" | number
				}
				interface Response {
					keep: "forever" | "archived" | number
				}
			}
			namespace CullOriginals {
				/** `confirm` must be the exact string the UI showed. Typing it
				 *  is the gate; this is irreversible. */
				interface Params {
					confirm: string
				}
				interface Response {
					files: number
					freedBytes: number
					/** Bytes written to derive a display form first, where one
					 *  did not exist. Reported because "reclaimed 4GB" is a lie
					 *  if 1GB went straight back. */
					addedBytes: number
					skipped: { files: number; reason: string }[]
				}
			}
			namespace SetCachePolicy {
				interface Params {
					derivedCacheEnabled: boolean
				}
				interface Response {
					derivedCacheEnabled: boolean
				}
			}
			/**
			 * A file's bytes changed while its id stayed put — a re-cut
			 * thumbnail, or a display pointer moved by a cull.
			 *
			 * Server-initiated, so `Params` is empty: nothing asks for this. It
			 * exists because a bump writes NOTHING to the character or persona
			 * wearing the file, so no `characters:update` would fire and every
			 * open view would keep its stale `<img src>` until a reload.
			 * Carrying the uuid as well as the token lets a view that never
			 * joined the media row build the bustable URL from this alone.
			 */
			namespace Changed {
				interface Params {}
				interface Response {
					id: number
					uuid: string
					rev: number
					/** The crop as it now stands. Re-framing is one of the
					 *  reasons the bytes changed, so a view holding an old frame
					 *  learns the new one from the same announcement. */
					frame: MediaFrame | null
				}
			}
		}

		// Connections namespace
		namespace Plugins {
			/** A row of the installed-plugins list, as the admin panel renders it. */
			interface PluginRow {
				pluginId: string
				name: string
				version: string
				bundleHash: string
				backends: ("quickjs" | "ses")[]
				backend: "quickjs" | "ses"
				sequential: boolean
				enabled: boolean
				/** Whether the manifest declares a settings schema (12 §6). */
				hasSettings: boolean
				/**
				 * A declared permission no admin has decided about yet. Until
				 * one does it is refused, so this is both "waiting for you" and
				 * the explanation for a plugin that runs but reaches nothing.
				 */
				needsReview?: boolean
				/**
				 * Components this host will not mount (F1): each was built for
				 * a widget protocol it does not speak or a host-element
				 * vocabulary major it lacks (its manifest entry's
				 * `builtAgainst`), so none is offered to a session. `reason`
				 * is the sentence ("built for widget protocol 3; this host
				 * speaks 2"). Absent when every component mounts.
				 */
				componentRefusals?: Array<{ slug: string; reason: string }>
				/**
				 * Whether the runtime holds a loaded copy right now (warm) —
				 * runtime truth from the live manager, never stored. Absent or
				 * false when the runtime gate is off: nothing is ever loaded.
				 */
				warm?: boolean
				/**
				 * Its swap contributions (R66), read-only here: the switches
				 * live on the genre hub `genreId` names.
				 */
				swaps?: { total: number; off: number; genreId: string | null }
				/** 🚧 (M2c) The lorebooks it provides (`provides.lorebooks`), each with where it stands. Absent when it provides none. */
				providedBooks?: ProvidedBook[]
			}
			/** 🚧 (M2c) One provided book on the plugin page. */
			interface ProvidedBook {
				slug: string
				/** The book's name once imported, else its slug. */
				name: string
				/** The version the book is at (the plugin's, while it waits). */
				version: string
				/** Null until imported. */
				lorebookId: number | null
				/** 🚧 (M2e) An administrator switched it off: hidden from lists, pickers and attach menus, the rows kept. A disabled book not yet imported reads `pending` + `disabled`. */
				disabled: boolean
				/** `imported` · `pending` (will import at the next sync) · `waiting` (not switched on, or not approved) · 🚧 `failed` (the last import or upgrade failed; `why` says how). */
				state: "imported" | "pending" | "waiting" | "failed"
				/** The sentence that says why it is not simply imported. */
				why?: string
				/** 🚧 What the last update removed, as one or two sentences; absent when it removed nothing. */
				removed?: string
			}
			/**
			 * A plugin's settings surface (12 §6): the manifest's schema, the
			 * stored values with every secret reduced to `{$secretSet}` —
			 * plaintext never reaches a client — and whether the plugin is
			 * ready or waiting on configuration.
			 */
			interface SettingsView {
				/** The manifest-declared `SettingsSchema`, verbatim. */
				schema: Record<string, any>
				values: Record<string, unknown>
				state:
					| { state: "ready" }
					| {
							state: "needs-configuration"
							missing: string[]
							message: string
					  }
				/** Stored fields the current schema no longer declares. */
				orphaned: string[]
			}
			namespace GetSettings {
				interface Params {
					pluginId: string
				}
				interface Response {
					pluginId: string
					/** Null: not installed, or declares no settings. */
					settings: SettingsView | null
					error?: string
				}
			}
			/**
			 * Drop a plugin's loaded copy — and a SES plugin's dedicated
			 * worker — while keeping it installed and enabled; the next hook
			 * call faults it back in cold. The manager defers the release
			 * while calls are in flight. Distinct from disable (hooks stop
			 * firing) and uninstall (the plugin is forgotten).
			 */
			namespace Unload {
				interface Params {
					pluginId: string
				}
				interface Response {
					plugins: PluginRow[]
					error?: string
				}
			}
			namespace SetSettings {
				interface Params {
					pluginId: string
					/**
					 * Declared fields only. A secret is written as plaintext
					 * (encrypted at the server's one write path), cleared
					 * with null/"", and left unchanged by omission.
					 */
					values: Record<string, unknown>
				}
				interface Response {
					pluginId: string
					settings?: SettingsView | null
					error?: string
				}
			}
			/** One in-flight sandbox call, for the live sandbox monitor. */
			interface ActiveRow {
				callId: number
				pluginId: string
				pluginName: string
				hookName: string
				backend: "quickjs" | "ses"
				user?: string
				lifecycle: boolean
				startedAt: number
			}
			/** One hook-invocation log entry. */
			interface LogRow {
				id: number
				pluginId: string
				pluginName: string
				hookName: string
				backend: string
				mode: string
				triggeredBy: string | null
				runId: string | null
				durationMs: number
				ok: boolean
				outcome: string
				reason: string | null
				finishedAt: string | Date
			}
			namespace List {
				interface Params {}
				interface Response {
					plugins: PluginRow[]
					/** Whether the sandbox is actually on (SP_PLUGINS_ENABLED). */
					sandboxEnabled: boolean
					/** Whether SP_PLUGINS_ENABLED on this server decided `sandboxEnabled`. */
					sandboxFromEnv: boolean
				}
			}
			namespace Install {
				interface Params {
					pluginId: string
					name: string
					version?: string
					bundleSource: string
					backends: ("quickjs" | "ses")[]
					sequential?: boolean
					manifest?: Record<string, unknown>
					/**
					 * The plugin's client-side files (20 §12) — frame
					 * documents and assets, base64. Replaced wholesale on
					 * install like the bundle; unsafe paths are refused by
					 * name in the response.
					 */
					files?: Array<{ path: string; mime: string; data: string }>
				}
				interface Response {
					plugins: PluginRow[]
				}
			}
			/**
			 * The dev install (D-6): a folder on the server's own disk, read
			 * as `serene-pub build` wrote it. Never a URL — see the handler.
			 */
			namespace InstallLocal {
				interface Params {
					/** The package root — the folder holding `dist/plugin/`. */
					dir: string
				}
				interface Response {
					pluginId: string
					/** Spec slugs saved, owned by the plugin. */
					specs: string[]
					/** Config seed keys written. */
					configs: string[]
					/** Genre ids whose declaration this install supplied. */
					genres: string[]
					/** Client files stored. */
					files: number
					/** Anything refused or worth saying, one sentence each. */
					warnings: string[]
					plugins: PluginRow[]
				}
			}
			/**
			 * Export a genre authored or installed on this pub as a
			 * content-only plugin package — a zip in the folder layout
			 * `installLocal` reads. Admin, `SP_PLUGINS_ENABLED`.
			 */
			namespace ExportPackage {
				interface Params {
					/** The genre id, `<owner>:genre/<name>`; the owner is the package slug. */
					genreId: string
					/** The package semver; defaults to the create spec's version. */
					version?: string
					/** The package display name; defaults to the genre's label. */
					name?: string
					/**
					 * With source: also write the authoring half (`src/`,
					 * `package.json`, …) so the zip unpacks into a package
					 * `serene-pub build` rebuilds (`exportScaffold.ts`).
					 */
					scaffold?: boolean
				}
				interface Response {
					/** The zip bytes. */
					blob: Uint8Array
					/** `<slug>-<version>.zip`. */
					filename: string
					/** What the package could not carry, one sentence each. */
					warnings: string[]
				}
			}
			namespace SetEnabled {
				interface Params {
					pluginId: string
					enabled: boolean
				}
				interface Response {
					plugins: PluginRow[]
				}
			}
			/** 🚧 (M2e) `plugins:disableProvidedBook` / `plugins:enableProvidedBook` (admin only; `pluginId: "core"` names core's primers). */
			namespace SetProvidedBookDisabled {
				interface Params {
					pluginId: string
					slug: string
				}
				interface Response {
					pluginId: string
					slug: string
					disabled: boolean
					lorebookId: number | null
				}
				/** 🚧 (M2e) The refusal names the book it was about, so the admin page ties it to its row. */
				interface ErrorResponse {
					error: string
					pluginId?: string
					slug?: string
				}
			}
			namespace SetBackend {
				interface Params {
					pluginId: string
					backend: "quickjs" | "ses"
				}
				interface Response {
					plugins: PluginRow[]
				}
			}
			namespace SetSequential {
				interface Params {
					pluginId: string
					sequential: boolean
				}
				interface Response {
					plugins: PluginRow[]
				}
			}
			namespace Uninstall {
				interface Params {
					pluginId: string
					/** 🚧 (M2b) What to do with each person's own files; absent = keep. */
					userFiles?: "keep" | "delete"
					/** 🚧 (M2b) What to do with each person's saved data (the user annex); absent = keep. */
					userAnnex?: "keep" | "delete"
					/** 🚧 (M2c) What to do with the books (and their cards) the plugin provided; absent = keep. */
					providedBooks?: "keep" | "delete"
				}
				interface Response {
					plugins: PluginRow[]
					/** 🚧 Names of provided lorebooks kept because a session plays on them (`providedBooks: 'delete'`). */
					keptBooks: string[]
				}
			}
			namespace Active {
				interface Params {}
				interface Response {
					active: ActiveRow[]
				}
			}
			/**
			 * Ask one in-flight hook to stop itself — its `ctx.signal` fires
			 * and it winds down in its own frame. The cooperative half of
			 * `Kill`, and the one to reach for first: a hook that wakes returns
			 * an ordinary result, having released whatever it was holding.
			 *
			 * `aborted` says only that there was a call in flight to signal,
			 * never that the hook acted on it — that is observable exactly one
			 * way, by the call leaving the monitor.
			 */
			namespace Abort {
				interface Params {
					callId: number
				}
				interface Response {
					aborted: boolean
					active: ActiveRow[]
				}
			}
			namespace Kill {
				interface Params {
					callId: number
				}
				interface Response {
					killed: boolean
					active: ActiveRow[]
				}
			}
			namespace Logs {
				interface Params {
					pluginId?: string
					limit?: number
				}
				interface Response {
					logs: LogRow[]
				}
			}
			/** One declared permission and whether an admin has granted it. */
			interface PermState {
				key: string
				kind: "system" | "resource" | "event"
				label: string
				accountAffecting: boolean
				/** In force right now — reviewed *and* not denied. */
				granted: boolean
				/** Declared, but awaiting an admin's first decision. Refused meanwhile. */
				pending: boolean
			}
			/** The storage-quota picture for a plugin, for the admin override control. */
			interface StorageQuota {
				/** Storage is declared and not admin-denied. */
				granted: boolean
				/** Bytes the runtime enforces right now (override ?? declared). */
				effectiveBytes: number | null
				/** The manifest-declared quota (author-band-clamped), if any. */
				declaredBytes: number | null
				/** The admin override in force (bytes), or null for none. */
				overrideBytes: number | null
				/** The admin override band the value is clamped into. */
				minBytes: number
				maxBytes: number
			}
			namespace Permissions {
				interface Params {
					pluginId: string
				}
				interface Response {
					pluginId: string
					permissions: PermState[]
					/** Present when the plugin declares storage — drives the override control. */
					storage?: StorageQuota
				}
			}
			namespace SetPermission {
				interface Params {
					pluginId: string
					key: string
					granted: boolean
				}
				interface Response {
					pluginId: string
					permissions: PermState[]
					storage?: StorageQuota
				}
			}
			/**
			 * Record that an admin has reviewed this plugin's requested
			 * permissions — the consent act. Everything still granted goes into
			 * force; anything they denied first stays denied.
			 */
			namespace ReviewPermissions {
				interface Params {
					pluginId: string
				}
				interface Response {
					pluginId: string
					permissions: PermState[]
					storage?: StorageQuota
				}
			}
			namespace SetStorageQuota {
				interface Params {
					pluginId: string
					/** New override in bytes, or null to clear it (revert to the manifest quota). */
					bytes: number | null
				}
				interface Response {
					pluginId: string
					permissions: PermState[]
					storage?: StorageQuota
				}
			}
		}
		/**
		 * A person's own values for plugin settings declared `scope: 'user'`.
		 * Not admin-only, and never addressed by user id: every call reads
		 * and writes the signed-in person's own values.
		 */
		namespace PluginUserSettings {
			interface PluginUserSettingsView extends Plugins.SettingsView {
				/** The fields this person set themselves; the rest show the instance's value. */
				own: string[]
			}
			namespace List {
				interface Params {}
				interface Response {
					/** Enabled plugins declaring at least one user-scoped field. */
					plugins: Array<{
						pluginId: string
						name: string
						settings: PluginUserSettingsView
					}>
					error?: string
				}
			}
			namespace Set {
				interface Params {
					pluginId: string
					/**
					 * User-scoped fields only; an instance field is refused.
					 * null (or "" for a secret) clears the person's own value.
					 */
					values: Record<string, unknown>
				}
				interface Response {
					pluginId: string
					settings?: PluginUserSettingsView | null
					error?: string
				}
			}
		}
		/**
		 * 🚧 Plugin actions (M0, SHAPES L12 Seams): a package's
		 * `pluginActions`, run OUTSIDE a session for whoever is signed in —
		 * `ctx.invoke(name, payload)` from a plugin page or frame, and the
		 * host half of `file-pick` / `file-save`. Not under the restricted
		 * `plugins:` prefix. ⚠ Not a session **action**.
		 */
		namespace PluginActions {
			namespace Invoke {
				interface Params {
					pluginId: string
					/** A key of the package's `pluginActions`. */
					action: string
					/**
					 * What the handler receives: the invoke's payload, or
					 * `{ name, mime, bytes }` for a picked file (`bytes` base64).
					 */
					input?: Record<string, unknown>
					/** The asker's correlation id (`askerOf`), echoed on the reply and the refusal. */
					requestId?: string
					/**
					 * 🚧 (M2e) Sent by an applet mount: the launcher (no `sessionId`) or an
					 * applet genre's session view (its `sessionId`). The server never takes
					 * it as the cause: it names which mount to check, and the server checks
					 * that mount against its own data. Absent (a widget, a plugin page, file
					 * pick/save): no frame-origin cause.
					 */
					fromApplet?: { pluginId: string; sessionId?: number }
				}
				interface Response {
					pluginId: string
					action: string
					/** The handler's `out.main` — JSON, the shape the pipeline runtime reads. */
					result: unknown
					requestId?: string
				}
			}
		}
		/**
		 * 🚧 (M2c) `appletApi:librarySessions` / `appletApi:updateSession`: the doors behind
		 * an applet frame's `library-sessions` and `update-session` requests. The
		 * person is the socket's; the sessions are those of the extension's OWN
		 * genres that the person owns.
		 */
		namespace PluginSessions {
			type ListRequest = import("@serene-pub/sdk").WidgetRequests["library-sessions"]["params"]
			type ListResult = import("@serene-pub/sdk").WidgetRequests["library-sessions"]["result"]
			type ListParams = ListRequest & { pluginId: string; requestId?: string }
			interface ListResponse {
				pluginId: string
				result: ListResult
				requestId?: string
			}
			type UpdateRequest = import("@serene-pub/sdk").WidgetRequests["update-session"]["params"]
			type UpdateResult = import("@serene-pub/sdk").WidgetRequests["update-session"]["result"]
			type UpdateParams = UpdateRequest & { pluginId: string; requestId?: string }
			interface UpdateResponse {
				pluginId: string
				result: UpdateResult
				requestId?: string
			}
		}
		/**
		 * 🚧 (M2b) `appletApi:userAnnex`: the door behind an applet frame's
		 * `user-annex` request. The person is the socket's signed-in user, never a
		 * param. The request is the SDK's `user-annex` request params.
		 */
		namespace PluginUserAnnex {
			type Request = import("@serene-pub/sdk").WidgetRequests["user-annex"]["params"]
			type Result = import("@serene-pub/sdk").WidgetRequests["user-annex"]["result"]
			type Params = Request & {
				pluginId: string
				/** The asker's correlation id (`askerOf`), echoed on the reply and the refusal. */
				requestId?: string
			}
			interface Response {
				pluginId: string
				result: Result
				requestId?: string
			}
		}
		/**
		 * 🚧 (M2b) The applet library doors (`sockets/appletLibrary.ts`): the
		 * server halves of `library-characters`, `update-character` and
		 * `library-lorebooks`. The person is the socket's, never a param.
		 */
		namespace AppletLibrary {
			type Req<K extends keyof import("@serene-pub/sdk").WidgetRequests> =
				import("@serene-pub/sdk").WidgetRequests[K]
			type Asker = {
				pluginId: string
				/** The asker's correlation id, echoed on the reply and the refusal. */
				requestId?: string
			}
			namespace Characters {
				type Params = Req<"library-characters">["params"] & Asker
				interface Response {
					pluginId: string
					result: Req<"library-characters">["result"]
					requestId?: string
				}
			}
			namespace UpdateCharacter {
				type Params = Req<"update-character">["params"] & Asker
				interface Response {
					pluginId: string
					result: Req<"update-character">["result"]
					requestId?: string
				}
			}
			namespace Lorebooks {
				type Params = Req<"library-lorebooks">["params"] & Asker
				interface Response {
					pluginId: string
					result: Req<"library-lorebooks">["result"]
					requestId?: string
				}
			}
		}
		/**
		 * 🚧 A plugin's string catalog for one language (M0, SHAPES L5):
		 * the package's `lang/<locale>.json`, best match for `language`, so a
		 * frame or component's `ctx.t` reads the plugin's own words first.
		 */
		namespace PluginCatalogs {
			namespace Get {
				interface Params {
					pluginId: string
					/** The viewer's language (`en`, `pt`, `pt-br`). */
					language: string
				}
				interface Response {
					pluginId: string
					language: string
					/** The catalog file that answered (`pt-br`), or null when none did. */
					locale: string | null
					/** English source text → translation. Empty when no catalog matches. */
					entries: Record<string, string>
				}
			}
		}
		/**
		 * Authored components (C6, P4): components an admin writes or clones
		 * in the app — every verb admin-only and behind `SP_PLUGINS_ENABLED`
		 * (`sockets/components.ts`). Each reply is `components:<verb>`; a
		 * refusal is `components:<verb>:error` with a sentence.
		 */
		namespace Components {
			type Framework = "svelte" | "vanilla"
			/** A string or a locale map (R-20). */
			type I18nText = SdkI18n
			interface BasedOn {
				component: string
				version: string
				sourceHash?: string
			}
			/** The widget half an admin authors (`AuthoredWidgetShape`). */
			interface Widget {
				title: I18nText
				icon?: string
				scopes?: string[]
				reads?: string[]
				channels?: string[]
				settings?: Record<string, unknown>
				defaultActive?: boolean
			}
			/** Where a compile error sits: line 1-based, column 0-based; line 0 when it has no place. */
			interface CompileError {
				file: string
				line: number
				column: number
				text: string
			}
			interface CompileOutcome {
				errors: CompileError[]
				warnings: string[]
				/** The same warnings, each placed as an error is (line 0 when it has no place) — what Problems lists. */
				warningsAt: CompileError[]
				/** The artifact hash when it compiled cleanly, else null. */
				artifactHash: string | null
				fingerprint: string
			}
			/** A row of the authored list — never its source. */
			interface Summary {
				/** The authored id (ten of [a-z0-9]). */
				id: string
				/** `authored.<id>` — the owner it runs under. */
				ownerId: string
				/** `authored.<id>:<slug>` — the widget id a layout names. */
				widgetId: string
				slug: string
				label: I18nText
				framework: Framework
				entry: string
				basedOn: BasedOn | null
				sourceHash: string
				artifactHash: string | null
				fingerprint: string | null
				lastError: string | null
				enabled: boolean
				/** A requested scope no admin has decided about yet (refused meanwhile). */
				needsReview: boolean
				/** The artifact URL it is offered under now, or null when not offered. */
				src: string | null
				/**
				 * Why this host will not mount its artifact (F1) — built for a
				 * widget protocol it does not speak or a host-element
				 * vocabulary major it lacks — or null. Not offered meanwhile.
				 */
				refusal: string | null
				/** A save that did not compile is waiting beside the saved version (`Detail.componentDraft`). */
				hasComponentDraft: boolean
				/** The optimistic-concurrency token: send it back as `expectedUpdatedAt`. */
				updatedAt: string
				createdAt: string
			}
			/**
			 * The **component draft**: the latest saved source that did NOT
			 * compile, kept beside the saved version (`Detail.files` / `entry`
			 * / `framework` — the last source that compiled, what sessions run
			 * and export ships). Discarded by `components:revertDraft`,
			 * replaced by the next save that compiles.
			 */
			interface ComponentDraft {
				files: Record<string, string>
				entry: string
				framework: Framework
				errors: CompileError[]
				updatedAt: string
			}
			/** One component in full: its source, declaration and scope picture. */
			interface Detail extends Summary {
				/** The SAVED version's source. */
				files: Record<string, string>
				widget: Widget
				scopes: Plugins.PermState[]
				/** Null when there is none; the editor opens it when there is. */
				componentDraft: ComponentDraft | null
			}
			namespace CoreList {
				interface Params {}
				interface Response {
					components: {
						slug: string
						title: string
						framework: string
						cloneable: boolean
						sourceHash: string
					}[]
				}
			}
			namespace CoreSource {
				interface Params {
					slug: string
				}
				interface Response {
					slug: string
					framework: string
					entry: string
					files: Record<string, string>
					sourceHash: string
					catalogVersion: string
					cloneable: boolean
				}
			}
			namespace List {
				interface Params {}
				interface Response {
					components: Summary[]
					/** Whether this instance can compile (false on Android). */
					compiler: { available: boolean; reason?: string }
				}
			}
			namespace Get {
				interface Params {
					id: string
				}
				interface Response {
					component: Detail
				}
			}
			namespace Clone {
				interface Params {
					/** The CORE component's slug. */
					slug: string
					label?: I18nText
				}
				interface Response {
					component: Detail
					compile: CompileOutcome
				}
			}
			namespace Create {
				interface Params {
					framework: Framework
					slug?: string
					label?: I18nText
				}
				interface Response {
					component: Detail
					compile: CompileOutcome
				}
			}
			namespace Save {
				interface Params {
					id: string
					expectedUpdatedAt: string
					files?: Record<string, string>
					entry?: string
					framework?: Framework
					label?: I18nText
					widget?: Widget
				}
				interface Response {
					component: Detail
					compile: CompileOutcome
					/**
					 * Where the source went: `saved-version` — it compiled (or
					 * the component has never compiled, so there was no saved
					 * version to keep), and it is what sessions run now;
					 * `component-draft` — it did not compile, so it was kept as
					 * the component draft and sessions keep the last save.
					 */
					stored: "saved-version" | "component-draft"
				}
			}
			namespace RevertDraft {
				interface Params {
					id: string
					expectedUpdatedAt: string
				}
				interface Response {
					component: Detail
				}
			}
			namespace Preview {
				interface Params {
					files: Record<string, string>
					entry: string
					framework: Framework
				}
				interface Response {
					compile: CompileOutcome
					/** `/component-preview/<token>` — this admin's only, for ten minutes. Absent when it did not compile. */
					url?: string
					expiresAt?: string
				}
			}
			namespace SetEnabled {
				interface Params {
					id: string
					enabled: boolean
				}
				interface Response {
					component: Detail
				}
			}
			namespace ReviewScopes {
				interface Params {
					id: string
					/** Scopes to deny (`session:state` or `widget:session:state`); every other requested scope is granted. */
					denied: string[]
				}
				interface Response {
					component: Detail
				}
			}
			namespace Delete {
				interface Params {
					id: string
					expectedUpdatedAt: string
				}
				interface Response {
					id: string
				}
			}
			/** The `component@1` share file (`components/share.ts`). */
			interface ShareFile {
				serenePub: "component@1"
				component: {
					slug: string
					label: I18nText
					framework: Framework
					entry: string
					basedOn?: BasedOn
				}
				widget: Widget
				files: Record<string, string>
				artifact?: { code: string; hash: string; fingerprint: string }
			}
			namespace Export {
				interface Params {
					id: string
				}
				interface Response {
					envelope: ShareFile
					/** `<slug>.component.json`, sanitized. */
					filename: string
					/** The file holds the saved version; true when a component draft exists and was left out. */
					componentDraftLeftOut: boolean
				}
			}
			/** What an import is given: the envelope, or a file's text and name. */
			interface ImportParams {
				envelope?: unknown
				text?: string
				filename?: string
			}
			interface ImportSummary {
				slug: string
				/** The slug it will be stored under — a copy's when `slug` is taken. */
				importAs: string
				label: I18nText
				framework: Framework
				entry: string
				basedOn: BasedOn | null
				files: { path: string; bytes: number }[]
				widget: Widget
				/** The scopes its widget asks for — all unreviewed on import. */
				requestedScopes: string[]
				singleFile: boolean
				artifact: {
					carried: boolean
					verifies: boolean
					fingerprint: string | null
				}
				/** How it will be built: recompiled here, the carried module, or not at all. */
				runs: "recompiled" | "carried-artifact" | "refused"
				/** The compile of its source here; null with no compiler. */
				compile: CompileOutcome | null
			}
			namespace ImportPreview {
				type Params = ImportParams
				interface Response {
					summary: ImportSummary
				}
			}
			namespace Import {
				type Params = ImportParams
				interface Response {
					component: Detail
					compile: CompileOutcome | null
					/** Set when the slug was taken and it was stored as a copy. */
					renamedFrom?: string
				}
			}
			/**
			 * Pushed after a save, enable, disable, scope review, delete or
			 * import to every socket that declared it (any user's): the
			 * component's owner and the URL it is offered under now (`null`:
			 * no longer offered). Never its source.
			 */
			namespace Changed {
				interface Params {}
				interface Response {
					id: string
					ownerId: string
					src: string | null
					/**
					 * The scopes its widget holds now, bare (`session:state`,
					 * `session:state:write`), after an admin's review — so a page
					 * drawing it re-posts them and withdraws a revoked section
					 * without a reload. Absent when the component is gone.
					 */
					grants?: string[]
				}
			}
		}
		namespace Connections {
			namespace List {
				interface Params {}
				/**
				 * One endpoint in the list, WITH its models.
				 *
				 * The models ride on the list rather than being fetched per
				 * card: the index is one screen of every endpoint and every
				 * model, searchable across both, and a card that has to ask
				 * for its rows before search can see them is a card search
				 * gets wrong until it loads. One query on the server, one
				 * message on the wire, one render.
				 *
				 * `modelsSync` is when the endpoint's listing was last
				 * reconciled and what went wrong if it could not be — the
				 * "checked 3 minutes ago" / "couldn't reach the host" line
				 * under the endpoint's name.
				 */
				interface Row extends Partial<SelectConnection> {
					models: Models.ModelRow[]
					modelsSync: ModelsSync
					/**
					 * Whether a credential is stored — never the credential.
					 *
					 * The one bit that lets the index say "needs a key" (gold,
					 * unfinished) instead of "couldn't list models" (red,
					 * broken) for a connection nobody has finished. The
					 * encrypted envelope stays in `extra_json`, which this
					 * projection deliberately omits. See
					 * `$lib/shared/connections/credentials.ts`.
					 */
					hasCredential?: boolean
				}
				interface Response {
					connectionsList: Row[]
				}
			}
			/** When an endpoint's models were last reconciled, and how it went. */
			interface ModelsSync {
				/** ISO time of the last attempt, or null if nothing has ever checked. */
				at: string | null
				/** The last attempt's failure, or null after a successful one. */
				error: string | null
				/**
				 * 🚧 Something the person must fix on the server, said in its own
				 * words — a ComfyUI workflow naming nodes or a checkpoint the
				 * server lacks (*Missing nodes: …*). The row reads `unfinished`.
				 */
				problem?: string | null
				/**
				 * 🚧 OpenRouter only: the key's account has never bought credit
				 * (`is_free_tier` on `GET /api/v1/key`), so only free (`:free`)
				 * models answer, about 50 requests a day. Present only when true;
				 * the endpoint's models are then listed free first. Read on a passing
				 * test and on every sync of a saved OpenRouter connection
				 * (`server/connections/openRouterKey.ts`).
				 */
				freeTier?: boolean
			}
			namespace Get {
				interface Params {
					id: number
				}
				interface Response {
					connection: SelectConnection | null
				}
			}
			namespace Create {
				interface Params {
					connection: InsertConnection
				}
				interface Response {
					connection: SelectConnection
				}
			}
			namespace Update {
				interface Params {
					connection: UpdateConnection
				}
				interface Response {
					connection: SelectConnection
					/**
					 * What the save quietly changed on its way in, where it
					 * changed something the payload asserted.
					 *
					 * Today that is exactly one thing: a `preset` the server
					 * refused to store — not a slug, not a slug this build
					 * knows, or a slug belonging to a different API than the
					 * type the row now has. The handler normalizes it to NULL
					 * ("custom") rather than refusing the whole update, so
					 * without this the connection would come back saved and a
					 * preset the user had chosen would simply be gone.
					 *
					 * Not an `error`: the save SUCCEEDED and `connection` is the
					 * real, written row. A client shows it as a warning
					 * alongside the success, never instead of it.
					 */
					notice?: string
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				interface Response {
					id: number
				}
			}
			/**
			 * Register this connection as the instance default for ONE
			 * capability. Formerly `SetUserActive`, and the rename is the point.
			 *
			 * "Active" described a single starred connection the app then used
			 * for whatever it happened to need. There is no such thing: a
			 * default belongs to a capability, and one KoboldCPP row does chat,
			 * vision, image generation, speech and transcription from one
			 * process — so starring it says nothing about which of the five was
			 * meant.
			 *
			 * ⚠ `capability` is a REQUIRED param and cannot be derived from the
			 * connection. Deriving it would have to guess among everything the
			 * row can do, and the guess most likely to be written is "the first
			 * one", which is how an image-capable connection ends up as the chat
			 * default. `id: null` clears that one capability's default and
			 * leaves the others alone.
			 */
			namespace SetDefault {
				interface Params {
					/** A `CapabilityId` — in practice always a transform id. */
					capability: string
					id: number | null
					/**
					 * WHICH MODEL on that endpoint (0114). Absent or null means
					 * its default model, which is what the one-click paths
					 * (`koboldcpp:connectModel`, `ollama:connectModel`) mean —
					 * they have just made the model they are connecting the
					 * endpoint's default.
					 */
					modelId?: number | null
				}
				interface Response {
					ok: boolean
					capability: string
					id?: number | null
					modelId?: number | null
					/**
					 * An image pair only: what happened to the loadout's sampling
					 * preset — set from the model file, or left with a word on
					 * where to switch it. The Use toast's second line.
					 */
					samplingNote?: string
				}
			}
			/**
			 * The connection's stop guards (18 §4b): stop scripts riding the
			 * endpoint, inherited by every pipeline that runs against it.
			 * `available` is every stop script on the instance — only
			 * `text/stop` may attach; the server refuses the rest.
			 */
			namespace Scripts {
				interface Params {
					id: number
				}
				interface ScriptRow {
					id: number
					name: string
					enabled: boolean
				}
				interface Response {
					connectionId?: number
					attached?: ScriptRow[]
					available?: ScriptRow[]
					error?: string
				}
			}
			namespace ScriptWrite {
				interface Params {
					id: number
					scriptId: number
				}
				type Response = Scripts.Response
			}
			namespace Test {
				interface Params {
					connection: any // Connection data to test
				}
				interface Response {
					ok: boolean
					error: string | null
					models: any[]
					// Echoes params.connection?.id — undefined for a
					// not-yet-created connection being tested before its
					// first save. Lets a listener discard a broadcast for a
					// different connection than the one it's currently
					// showing (this response is emitToUser, i.e. every open
					// tab, not just the requester).
					connectionId?: number
					// Anything else the test learned that a form can use —
					// An image backend returns its sampler list here. A test is the moment
					// the connection is known to be reachable, so it is the
					// cheapest place to fetch what a form cannot guess; a
					// dedicated round trip per backend-specific list would be
					// one more endpoint per backend.
					extra?: Record<string, unknown>
					// What the connection turned out to be able to do, with
					// this test's own probe folded in (0175). Present only for
					// a passing test — a failed one learned nothing — and the
					// form shows it without having to re-read the row, which
					// for an unsaved connection does not exist yet.
					capabilities?: import("@serene-pub/sdk").CapabilitySet
				}
			}
			/**
			 * 🚧 `models:refreshSpeech` — re-run speech discovery for a saved
			 * connection's speaking models (admin only). One model when `model`
			 * is given, else every "tts" model.
			 */
			namespace RefreshSpeech {
				interface Params {
					connectionId: number
					model?: string
				}
				interface Response {
					connectionId: number
					results: {
						model: string
						connectionModelId: number
						speech: import("$lib/shared/connectionAdapters/speechFacts").SpeechFacts | null
						error?: string
					}[]
					error?: string
				}
			}
			namespace RefreshModels {
				interface Params {
					connection: any // Connection data
				}
				interface Response {
					models: any[]
					error: string | null
					connectionId?: number
				}
			}
			/**
			 * Reading a connection's capabilities for the toggle panel (0175).
			 *
			 * Its own event rather than a field on the row, because
			 * `capabilities` is server-owned: connectionsUpdate strips the column
			 * off the payload so a stale client copy can never land back on top of
			 * a probe (the comment there records the bug that caused). A panel
			 * that read the column out of the editor's `connection` — or wrote it
			 * back through `connections:update` — would walk into the same one.
			 * So the panel is handed a `connectionId` and fetches for itself.
			 */
			namespace Capabilities {
				interface Params {
					id: number
				}

				/**
				 * The shape of the `connections.capabilities` json column.
				 *
				 * The same shape as `StoredCapabilities`
				 * (server/connections/resolve.ts) on purpose: wire, server and row
				 * model are one definition rather than three that happen to agree
				 * today.
				 */
				interface Stored {
					/**
					 * The effective set everything reads. A CACHE of the other two
					 * plus the static manifest — derived, never the source.
					 */
					resolved?: import("@serene-pub/sdk").CapabilitySet
					/**
					 * What a person switched by hand. THE DURABLE INTENT.
					 *
					 * Three states, not two. A key may be ABSENT (auto — nobody has
					 * stated an intent, so preset and probe decide), a tier (on), or
					 * `false` (off, explicitly). Clearing an override DELETES the
					 * key; writing `false` to mean "stop overriding" would blind the
					 * row to whatever its backend reports from then on.
					 */
					overrides?: import("@serene-pub/sdk").CapabilityOverrides
					/**
					 * The last successful test, and when it answered — the honest
					 * owner of "what does this backend actually do". `at` is load
					 * bearing for the panel: an untested connection has to say so
					 * rather than look authoritative.
					 */
					probe?: {
						found: import("@serene-pub/sdk").CapabilitySet
						at?: string
					}
				}

				interface Response {
					connectionId: number
					/**
					 * From the SAVED row, never the editor's form state: the key
					 * space belongs to the persisted type, and Document View's edit
					 * page can change `type` in local state long before a save.
					 */
					type?: string
					preset?: string | null
					capabilities?: Stored
					error?: string
				}
			}
			/**
			 * Switching ONE capability. Singular by design: a bulk `overrides`
			 * payload lets a stale client blow away an override it never rendered,
			 * which is the same clobber class connectionsUpdate already guards.
			 */
			namespace SetCapability {
				interface Params {
					id: number
					capability: import("@serene-pub/sdk").CapabilityId
					/**
					 * THREE STATES ON THE WIRE, matching the three the column holds:
					 *
					 * - `null` — clear the override. The handler DELETES the key, so
					 *   authority goes back to the probe. Reachable again after any
					 *   toggle; a two-state control would destroy it with no way
					 *   back.
					 * - `"native"` — on. The only value the UI sends for on, because
					 *   resolution clamps an override down to what the adapter can
					 *   actually do; offering a grade on write would be a promise the
					 *   key space may refuse.
					 * - `"emulated"` — accepted, reserved for a future
					 *   force-emulated control.
					 * - `false` — off, explicitly.
					 *
					 * `null` rather than `undefined`: undefined does not survive
					 * JSON, so "clear" would arrive as an absent key —
					 * indistinguishable from a malformed payload. The wire has to be
					 * able to SAY it.
					 *
					 * ⚠ A BAND NAME, while the column stores a GRADE. `"native"` means
					 * "this capability's top band", which is a different number per
					 * capability — 2 for `tools`, 1 for `text->image` — so a numeric
					 * wire would force the client to know every capability's scale
					 * just to say "on". The handler converts, at the same place it
					 * gates the key space.
					 */
					value: import("@serene-pub/sdk").Band | false | null
				}
				/**
				 * Identical to the read's, so one client handler serves both and the
				 * two can never disagree — the same reason ScriptWrite reuses
				 * Scripts.Response.
				 */
				type Response = Capabilities.Response
			}

			/** 🚧 Admin → Connections' requests-at-once card: every host the LLM queue sends to (perf-I). Admin only. */
			namespace LlmLanes {
				interface Params {}
				interface Host {
					/** The host's address: the URL origin `scheme://host[:port]` its LLM lane is keyed by. */
					laneKey: string
					/** The derived width: 1 for a local or managed host, 4 for a known cloud host. */
					defaultWidth: number
					/** The admin's override, or null when the default applies. */
					width: number | null
					managed: boolean
					cloud: boolean
					/** The connections that reach this host; empty for an override whose host has no connection. */
					connections: { id: number; name: string }[]
				}
				interface Response {
					hosts: Host[]
				}
			}
			/** 🚧 Set or clear (`width: null`) one host's override (perf-I). Admin only. */
			namespace SetLlmLaneWidth {
				interface Params {
					laneKey: string
					width: number | null
				}
				interface Response {
					laneKey: string
					width: number | null
					error?: string
				}
			}

			/**
			 * The MODELS on this endpoint (0114) — the second half of the pair.
			 *
			 * ## Under `Connections` and not its own namespace
			 *
			 * `ConnectionDefaults` earned its own because its subject is the
			 * CAPABILITY; a model's subject is the connection it hangs off. It
			 * has no identity apart from one, every handler is addressed by
			 * `{ id }` the way `Scripts` is, and the editor that renders it is a
			 * section of the connection form. Same file, same admin gate, same
			 * `connections:` prefix — which is this file's convention for
			 * "something a connection HAS".
			 *
			 * ## All five answer with the same refreshed view
			 *
			 * The `Scripts` pattern exactly, for the reason given there: a write
			 * changes more than the row it names — creating the first model
			 * stars it, deleting the starred one promotes another, and both move
			 * the endpoint's legacy mirror — so two fetches that could disagree
			 * are one fetch that cannot.
			 */
			namespace Models {
				interface Params {
					/** The CONNECTION. A model is always addressed through its endpoint. */
					id: number
				}
				/**
				 * One model row, as a client sees it.
				 *
				 * ⚠ No `extraJson`. The column exists and is merged onto the pair
				 * for an adapter to read, and nothing writes it yet — putting it
				 * on the wire before there is a control for it would make the
				 * only way to set it a hand-crafted socket call, and the
				 * encrypted `apiKey` the crypto path walks lives on the ENDPOINT.
				 * The handlers refuse the field rather than trusting that.
				 */
				interface ModelRow {
					id: number
					connectionId: number
					/** What the adapter sends. */
					model: string
					/** What a person sees. Defaults to `model`. */
					name: string
					enabled: boolean
					/**
					 * ISO time since which the service has stopped listing
					 * this model, or null while it still does. A missing model
					 * is unavailable everywhere: refused at dispatch, refused
					 * by the star, greyed in every picker with this as the
					 * reason. See the column comment in schema.ts.
					 */
					missingSince: string | null
					/** NULL means "the sampling config decides". */
					contextWindow: number | null
					/**
					 * What the HOST said about this model on the last successful
					 * listing — context window, price per million tokens,
					 * parameter size, quantisation, size on disk. Sparse; an
					 * absent field means unknown and renders as `—`.
					 *
					 * ⚠ Never `contextWindow` above, which is the admin's
					 * override and the one the resolver reads. These two agree
					 * only by coincidence and the UI shows the override when one
					 * is set. See `$lib/shared/connections/modelFacts.ts`.
					 */
					facts?: ModelFacts
					/**
					 * What the model is FOR (`text-gen`, `embeddings`,
					 * `image-gen`): as the host said, else as a person set it
					 * (**What it's for**), else null ("Not sure", offered for
					 * every job). `satisfiableCapabilities` honours it, and a
					 * managed runtime's Models tab lists the model under every
					 * job that answer names.
					 */
					modality: string | null
					/**
					 * 🚧 What the model reads and writes (O3, 0109): kind
					 * words, null where not stated. The **What it's for**
					 * choices read them (`modelKinds.ts`).
					 */
					reads: string[] | null
					writes: string[] | null
					/** NULL means "the endpoint's". A `completion_templates.key`. */
					promptFormat: string | null
					/** NULL means "the endpoint's". */
					tokenCounter: string | null
					sortOrder: number
					/**
					 * This MODEL's capability layer, in the same shape the
					 * endpoint's column holds. Layered OVER the endpoint's at
					 * resolution; on its own it says only what a person set for
					 * this checkpoint and what a probe of it answered.
					 */
					capabilities?: Capabilities.Stored
					/**
					 * The transform ids this (endpoint, model) pair may be
					 * registered as the default for, judged server-side as the
					 * merged pair. Empty for a switched-off model. Drives the
					 * per-model default dropdown — the client offers exactly
					 * these, never more.
					 */
					satisfiableCapabilities?: string[]
					/**
					 * Present only on a LOCAL ONNX endpoint's rows (embeddings,
					 * entities): the state of the model's files on this machine
					 * and what the recommended list knows about it. Absent on
					 * every other endpoint — a remote host's models have no disk
					 * state here. See `LocalModelState`.
					 */
					local?: LocalModelState
					/**
					 * Present only on the managed KoboldCPP's rows: the vision
					 * projector (`mmproj`) file loaded beside this model, or
					 * null for none. A file name in the models folder. Setting
					 * one turns Vision on for the model (the host-declared
					 * capability layer). See `koboldcpp/visionProjector.ts`.
					 */
					visionProjector?: string | null
									/** Voices and controls a speaking model declares (lane B, S1); absent when none stored. */
					speech?: import("$lib/shared/connectionAdapters/speechFacts").SpeechFacts
}
				interface Response {
					connectionId?: number
					models?: ModelRow[]
					/** The endpoint's `type`, for the capability panel's key space. */
					type?: string
					preset?: string | null
					/** When the endpoint's listing was last reconciled. */
					modelsSync?: ModelsSync
					error?: string
				}
			}
			/**
			 * Reconcile an endpoint's models against what its service lists —
			 * or every endpoint's, when no id is given.
			 *
			 * Automatic syncs (no `force`) skip endpoints whose listing is
			 * fresh, so the sidebar can ask on every open without hitting a
			 * cloud API each time; a forced sync is the Refresh button. Each
			 * synced endpoint is also broadcast as `connections:models` and the
			 * whole list as `connections:list`, so every open view updates
			 * without asking again.
			 */
			namespace SyncModels {
				interface Params {
					/** One endpoint, or every endpoint when absent. */
					id?: number
					/** Re-ask the host even when the last listing is fresh. */
					force?: boolean
				}
				interface Result {
					connectionId: number
					added: number
					restored: number
					missing: number
					listed: number
					error: string | null
					syncedAt: string
				}
				interface Response {
					/** One entry per endpoint that was actually synced. */
					results: Result[]
					error?: string
					/** The endpoint a refusal was about (absent for a sweep). */
					connectionId?: number
				}
			}
			/**
			 * Model servers running on this machine (Ollama, LM Studio,
			 * llama.cpp, KoboldCPP) and the chat models each lists. Admin.
			 */
			namespace DiscoverLocal {
				interface Params {}
				interface Provider {
					/** The connection type a connection to it is created as. */
					type: string
					label: string
					/** What that connection's `baseUrl` is saved as. */
					baseUrl: string
					/** Chat models it lists, each with the facts the server gave; empty when none is loaded. */
					models: { model: string; name: string; facts?: ModelFacts }[]
					/** It answered, but listing its models failed. */
					error: string | null
					/** The connection already pointing at it, if any. */
					connectionId: number | null
				}
				interface Response {
					providers: Provider[]
				}
			}
			/** Add one model by hand. `name` defaults to `model`. */
			namespace CreateModel {
				interface Params {
					id: number
					model: {
						model: string
						name?: string | null
						enabled?: boolean
						contextWindow?: number | null
						promptFormat?: string | null
						tokenCounter?: string | null
						sortOrder?: number
					}
				}
				type Response = Models.Response
			}
			/**
			 * Edit one model. A PARTIAL payload: an absent key is "leave it
			 * alone", which is what lets the row editor save a rename without
			 * restating every override.
			 */
			namespace UpdateModel {
				interface Params {
					id: number
					modelId: number
					model: Partial<
						Omit<CreateModel.Params["model"], "model">
					> & {
						model?: string
						/**
						 * The managed KoboldCPP only: a bare `.gguf` name in the
						 * models folder, or null / blank to clear it. Refused on
						 * any other endpoint.
						 */
						visionProjector?: string | null
						/**
						 * What the model is FOR (**What it's for**): one of
						 * `modelModalityChoices(type)`, or null / blank for "Not
						 * sure". A listing that reports a modality replaces it on
						 * the next sync.
						 */
						modality?: string | null
						/**
						 * 🚧 What it reads / writes (O3): kind words, or null
						 * for "not stated". Only the half a choice touched is
						 * sent (`toggledPurpose`).
						 */
						reads?: string[] | null
						writes?: string[] | null
					}
				}
				type Response = Models.Response
			}
			namespace DeleteModel {
				interface Params {
					id: number
					modelId: number
				}
				type Response = Models.Response
			}
			/**
			 * Add models a probe listed, all at once.
			 *
			 * ⚠ The probed list is NEVER auto-persisted; this runs on an explicit
			 * press. `listModels` on a large OpenAI-compatible host returns a
			 * hundred ids including embeddings and transcription endpoints, and
			 * writing those as rows would fill every picker on the instance with
			 * things nobody can chat to.
			 */
			namespace ImportModels {
				interface Params {
					id: number
					models: { model: string; name?: string | null }[]
				}
				interface Response extends Models.Response {
					/** How many rows it created, and how many were already there. */
					added?: number
					skipped?: number
				}
			}

			/**
			 * A local ONNX model's files on this machine, and what the
			 * recommended list says about it. Rides on `ModelRow.local` for the
			 * two local ONNX endpoint types only.
			 *
			 * `state` is a fact about the disk, re-checked on every sync — never
			 * durable state — and it is independent of whether the model is the
			 * capability default ("active"): a default that is `not_downloaded`
			 * is exactly what a person needs to see before the first job stalls.
			 */
			interface LocalModelState {
				state: "not_downloaded" | "downloading" | "on_disk" | "error"
				/** Bytes on disk once `on_disk`; the list's size until then. */
				sizeBytes: number | null
				/** 0–100 while `downloading`. */
				percent?: number
				downloadedBytes?: number
				totalBytes?: number
				/** The Hub's own sentence when `error`. */
				error?: string | null
				/** Resident in the lane right now (only the active model can be). */
				loaded: boolean
				/** True for a row a person added by Hub id — the one removable kind. */
				addedByUser: boolean
				/** From the recommended list (or the Hub's config for an added row). */
				catalog?: {
					tier?: "fast" | "balanced" | "best"
					/** MB the list says the download is. */
					sizeMb?: number
					/** transformers.js DataType the download requests (q8, fp32, …). */
					dtype?: string
					/** Variants the list publishes (a subset of fp32 | fp16 | q8 | q4); more than one opens the picker. */
					dtypes?: string[]
					dimensions?: number
					maxInputTokens?: number
					pooling?: "mean" | "cls" | "last_token"
					prefixes?: { query?: string; document?: string }
					labels?: string[]
					languages?: string
					tags?: string[]
					license?: string
					released?: string
					parameterSize?: string
					description?: string
				}
			}
			/** Warm the transformers cache for one local ONNX model. Admin; local ONNX types only. */
			namespace DownloadModel {
				interface Params {
					/** The CONNECTION. */
					id: number
					modelId: number
					/**
					 * Precision to fetch (fp32 | fp16 | q8 | q4). Accepted only when
					 * the entry lists it in `catalog.dtypes` or it is the entry's
					 * default; absent = the entry's default.
					 */
					dtype?: string
				}
				interface Response {
					connectionId: number
					modelId: number
					local: LocalModelState
					error?: string
				}
			}
			/**
			 * Stop a download. The current file finishes or fails first, then the
			 * partial cache directory is removed — the row says so meanwhile.
			 */
			namespace CancelModelDownload {
				interface Params {
					id: number
					modelId: number
				}
				interface Response extends DownloadModel.Response {}
			}
			/** Delete the model's cache directory and registry row. Refused for the active model. */
			namespace RemoveModelFiles {
				interface Params {
					id: number
					modelId: number
				}
				interface Response extends DownloadModel.Response {}
			}
			/**
			 * Add a Hugging Face model that is not on the recommended list, as a
			 * `not_downloaded` row. Validated against the Hub before a row exists:
			 * config.json fetchable, an onnx/ export present, and — for
			 * embeddings — a readable hidden size; for entities — an id2label.
			 */
			namespace AddHubModel {
				interface Params {
					id: number
					/** `org/name`. */
					hubId: string
					/** fp32 | fp16 | q8 | q4 (`ONNX_DTYPES`); unset = the export's default. */
					dtype?: string | null
				}
				interface Response extends Models.Response {
					created?: Models.ModelRow
				}
			}
			/**
			 * Pushed while a local ONNX download runs, and once when it settles.
			 * One event moves the index row, the model view and the lane panel.
			 */
			namespace ModelDownloadProgress {
				interface Params {}
				interface Response {
					connectionId: number
					modelId: number
					local: LocalModelState
				}
			}
		}

		/**
		 * The admin Overview (the admin overhaul, 2026-09-27): one read that
		 * gathers what the other admin sections already know, plus the
		 * **Needs you** list derived from it. Nothing here is stored — every
		 * field is re-read on request. Admin-only; restricted interest key.
		 */
		namespace Admin {
			namespace Overview {
				interface Params {
					/**
					 * Only the Overview page's own open sets this: re-check the
					 * connections that fill a loadout, after the answer. Every
					 * other asker (rail, sidebar, tick, stale push) leaves it off.
					 */
					recheck?: boolean
				}
				type AttentionLevel = "error" | "attention"
				/** One thing an admin should act on, with the button that fixes it. */
				interface AttentionItem {
					/** Stable per kind of problem, e.g. `models:missing:text->text`. */
					id: string
					level: AttentionLevel
					title: string
					detail: string
					/** The admin section it belongs to, an `adminNav` href. */
					section: string
					action: { label: string; href: string }
				}
				interface Response {
					app: {
						/** `appVersionDisplay`. */
						version: string
						accountsEnabled: boolean
						uptimeSeconds: number
					}
					people: { userCount: number; sessionCount: number }
					models: {
						/** Capabilities the Defaults screen lists. */
						jobsTotal: number
						/** Of those, how many have a connection registered. */
						jobsSet: number
						/**
						 * Needed on this pub (`admin/jobUse.ts`) and registered
						 * to nothing. One Needs you item each.
						 */
						missing: Array<{
							capability: string
							requiredBy: string[]
							neededBecause: Sockets.ConnectionDefaults.List.NeededBecause
						}>
						/**
						 * Connections whose last model sync failed
						 * (`models_sync_error`), each with the capabilities it
						 * is the registered default for. Needs you lists only
						 * the defaults: an endpoint nothing relies on may be
						 * off on purpose.
						 */
						syncErrors: Array<{
							connectionId: number
							name: string
							error: string
							/** The capabilities it is the default for; empty for none. */
							capabilities: string[]
						}>
						/**
						 * When the connections that fill a loadout were last
						 * checked (the oldest `models_synced_at` among them,
						 * ISO-8601); null when none fills a loadout or one has
						 * never been synced.
						 */
						checkedAt: string | null
						/**
						 * Capability defaults whose registered pair cannot
						 * do its job (`readRefusedDefaults`): the model's
						 * modality or the connection's capabilities changed
						 * after it was chosen, and every run it names is refused.
						 */
						refusedDefaults: Array<{
							capability: string
							connectionId: number
							connectionName: string
							connectionModelId: number
							modelName: string
							refusal: string
						}>
					}
					network: {
						/** False on Android (no tunnels there at all). */
						tunnelAvailable: boolean
						tunnelConfigured: boolean
						tunnelRunning: boolean
						tunnelHostname: string | null
						/** The tunnel row's `status` (`TunnelStatuses`), null with no row. */
						tunnelStatus: string | null
						/** The tunnel row's `last_error`, null when none is recorded. */
						tunnelLastError: string | null
						allowedHostCount: number
						/** `*` is in effect: every host is allowed. */
						wildcard: boolean
					}
					data: {
						/** ISO 8601 of the newest backup, null when there is none. */
						lastBackupAt: string | null
						backupCount: number
						dailyBackups: boolean
						/**
						 * The last daily backup attempt, when it failed and no
						 * backup has been taken since. In memory: a restart
						 * forgets it, and the next attempt decides again.
						 */
						lastBackupFailure: {
							at: string
							message: string
						} | null
						/**
						 * 🚧 Cast members whose upgrade lift left a note
						 * (`LiftNoteV1` on their base): they read differently
						 * since the upgrade, or their greetings became their own
						 * list. The same count `admin:castLiftNotes` answers.
						 */
						castLiftCount: number
					}
					pipelines: {
						published: number
						enabled: number
						/** Non-preview runs started in the last 24 hours. */
						runs24h: { ok: number; failed: number; total: number }
						/** 🚧 The diagnostic switch *Turn off step time limits* is on (lane dbg-1). */
						stepTimeLimitsOff: boolean
					}
					extensions: {
						/** `SP_PLUGINS_ENABLED`. */
						sandboxEnabled: boolean
						pluginCount: number
						scriptCount: number
						componentCount: number
						/**
						 * Names of plugins waiting on an admin: a changed
						 * bundle that arrived disabled (`update_from_version`
						 * set, not yet re-enabled), or declared permissions
						 * nobody has reviewed (`needsReview`).
						 */
						awaitingReview: string[]
					}
					attention: AttentionItem[]
				}
			}

			/**
			 * Server push: something the Overview derives from has just
			 * changed (a tunnel failed, a daily backup failed or recovered,
			 * a connection's model sync failed or recovered, a plugin update
			 * arrived or was reviewed). No payload — the client asks
			 * `admin:overview` again. Admin-only; restricted interest key.
			 */
			namespace OverviewStale {
				interface Params {}
				interface Response {}
			}

			/**
			 * 🚧 `admin:castLiftNotes` — the cast members the character-versions
			 * upgrade lifted with a note (`LiftNoteV1` on the base,
			 * `written_by = 'lift'`), for Admin › Data and backups. Admin only;
			 * restricted interest key.
			 */
			namespace CastLiftNotes {
				interface Params {}
				/** One place a lifted member reads differently from the old cast changes (`LiftDifference`). */
				interface Difference {
					/** The line; null is main. */
					branchId: number | null
					/** The line's name at lift time. */
					line: string
					at:
						| {
								kind: "date"
								date: {
									year: number
									month: number | null
									day: number | null
								}
						  }
						| { kind: "before-first-change" }
					/** The life point it reads at; null is every appearance. */
					appearance: number | null
					/** Character profile field names. */
					fields: string[]
				}
				interface Member {
					castMemberId: number
					lorebookId: number
					lorebookName: string
					/** The member's shown name as main reads it now. */
					memberName: string
					note: {
						v: 1
						differences: Difference[]
						/** One half of the greetings was retold, so the member got its own list. */
						mixedGreetings?: true
					}
				}
				interface Response {
					/** `members.length`; the Overview's `data.castLiftCount`. */
					count: number
					members: Member[]
				}
			}

			/**
			 * 🚧 `admin:castLiftFollowGreetings` — **Follow the card's greetings**
			 * for a member the upgrade gave its own greetings list (ruled
			 * 2026-11-05, "Own list, noted"): the member's lift-written versions
			 * that hold that list follow the card's greetings again, and the
			 * note drops its greetings line. Answers with the refreshed list
			 * (also emitted as `admin:castLiftNotes`). Admin only.
			 */
			namespace CastLiftFollowGreetings {
				interface Params {
					castMemberId: number
				}
				type Response = CastLiftNotes.Response
			}

			/**
			 * Admin → History: the admin logbook, newest first. Filters are
			 * applied on the server; `before` pages by cursor (the last id
			 * held). `objectId: ""` asks for a singleton's records (no id).
			 */
			namespace Logbook {
				interface Params {
					/** One record by id — History's change view (`/admin/history/:id`). */
					recordId?: number | null
					objectType?: string | null
					objectId?: string | null
					actorUserId?: number | null
					action?:
						| import("$lib/shared/adminLogbook").LogbookAction
						| null
					since?: string | null
					until?: string | null
					text?: string | null
					before?: number | null
					limit?: number | null
					/** Echoed back, to match a reply to its request. */
					requestId?: string | null
				}
				interface Response {
					records: import("$lib/shared/adminLogbook").LogbookRecordView[]
					hasMore: boolean
					/** Everyone with a record — the actor filter's options. */
					actors: Array<{ id: number | null; name: string }>
					requestId: string | null
				}
			}

			/**
			 * 🚧 `admin:redlineSummary`: how many edit-history rows the pub keeps
			 * and the bytes they hold (Admin → Data). Admin only.
			 */
			namespace RedlineSummary {
				type Params = Record<string, never>
				interface Response {
					count: number
					bytes: number
				}
			}

			/** 🚧 `admin:clearRedlines`: delete every edit-history row on the pub (Admin → Data). Admin only. */
			namespace ClearRedlines {
				type Params = Record<string, never>
				interface Response {
					cleared: number
				}
			}

			/**
			 * The **support report** (Admin → Diagnostics): one redacted
			 * Markdown document describing this install, for a bug report or
			 * an AI assistant. Built on request and never stored. Not a
			 * *support bundle* — **bundle** is a plugin's code (§12).
			 */
			namespace SupportReport {
				/** What only the browser knows; each optional, each redacted like the rest. */
				interface Params {
					userAgent?: string
					language?: string
					timeZone?: string
					/** `innerWidth×innerHeight`. */
					viewport?: string
				}
				interface Response {
					/** The whole report: Markdown with a closing `json` block. */
					markdown: string
					/** ISO 8601. */
					generatedAt: string
					/** UTF-8 size of `markdown`. */
					bytes: number
				}
			}
		}

		/**
		 * The admin Defaults screen (Admin → Defaults): which connection and
		 * sampling config this instance uses for each capability.
		 *
		 * Its own namespace rather than more events on `Connections`, because
		 * the subject is the CAPABILITY, not a connection — the screen is a list
		 * of capabilities that happens to name connections, and it is now the
		 * definition of "does this instance have this capability at all".
		 *
		 * Registering a default here is the ONLY way a connection becomes usable
		 * by a run. Nothing picks one because it exists, because it is the only
		 * one, or because it is capable: the resolution chain is
		 * `capability default → pipeline config → session override`, and if no
		 * tier set one the run fails with a sentence naming this screen.
		 */
		namespace ConnectionDefaults {
			namespace List {
				interface Params {}
				interface Response {
					/**
					 * Every capability this build can serve or core demands.
					 * Aggregated, never a hardcoded list — see `combos.ts`.
					 */
					combos: ComboRow[]
					/** What is registered today, keyed by capability. `{}` if nothing is. */
					defaults: Record<string, CapabilityDefault>
					/**
					 * The connections offerable per capability, already judged.
					 *
					 * Sent rather than derived client-side, and never filtered
					 * down to the eligible ones: a row the user cannot pick is
					 * DISABLED with a reason, because "why isn't mine in the
					 * list" has no answer anywhere if the row is simply absent.
					 * A connection with no capabilities recorded at all is
					 * undetermined, not incapable.
					 */
					connectionOptions: Record<string, ConnectionOption[]>
					samplingOptions: Record<string, SamplingOption[]>
					/**
					 * The registered pairs that cannot do their job,
					 * keyed by capability (`readRefusedDefaults`). Each names
					 * the pair it judged, so a row whose default has since
					 * moved is not marked by a verdict about the old one.
					 */
					refused: Record<string, RefusedPair>
					/**
					 * The jobs this pub needs a model for, and why
					 * (`admin/jobUse.ts`). A job absent here and not set is
					 * Off: nothing on this pub has asked for it. Never
					 * `demanded` alone, which is true of image generation on
					 * every pub because the Chat genre ships an Image action.
					 */
					needed: Record<string, NeededBecause>
					/** Where the pipeline library places each job's steps (`readJobUse`). */
					usedBy: Record<string, JobUse>
				}
				/**
				 * Why a job is needed: `replies`, chat, which every session
				 * reply runs on; `failedRun`, a step requiring it failed in a
				 * real run in the last seven days.
				 */
				type NeededBecause = "replies" | "failedRun"
				/** A job's place in the pipeline library. */
				interface JobUse {
					/** Steps asking for it (required or preferred), across active pipelines. */
					steps: number
					/** The pipelines placing those steps, by name. */
					pipelines: string[]
					/** The actions those pipelines offer, by label (`Image`). */
					actions: string[]
				}
				interface RefusedPair {
					connectionId: number
					connectionModelId: number
					/** `capabilityRefusal`'s sentence for the pair. */
					refusal: string
				}
				interface ConnectionOption {
					id: number
					name: string
					/**
					 * The connection's type (`CONNECTION_TYPE`). A fact, not a
					 * verdict: the screen greys a local ONNX row with the
					 * machine's reason where the runtime didn't load
					 * (`connectionTypeDisabledReason`), beside what `eligible`
					 * already says.
					 */
					type: string
					/** False disables the row; `reason` says why, in words. */
					eligible: boolean
					reason?: string
					/**
					 * The user's own note about this connection, shown beside
					 * the row so the reminder arrives at the moment of choosing.
					 *
					 * ⚠ Display-only free text, and absent when there is none.
					 * Nothing parses it and no eligibility follows from it —
					 * `eligible` and `reason` are where a verdict about this
					 * connection lives, precisely so this field never has to be
					 * one. See the `connections.notes` column comment.
					 */
					notes?: string
					/**
					 * The MODELS on this endpoint (0114), so the card can offer
					 * the second half of the pair.
					 *
					 * Absent where the endpoint has none — a picker showing
					 * "Default model" over an empty list is the honest rendering
					 * of a connection nobody has finished setting up.
					 */
					models?: ModelOption[]
				}
				/**
				 * One model, for the pair picker. Disabled models are INCLUDED
				 * and marked: a registration made before somebody switched one
				 * off has to still be shown as what it is, or the card renders
				 * empty and "why is mine not in the list" has no answer.
				 */
				interface ModelOption {
					id: number
					/** What a person sees. */
					name: string
					/** What the adapter sends — the subtitle, when the two differ. */
					model: string
					enabled: boolean
					/**
					 * Set while the service has stopped listing this model. Shown
					 * greyed with the reason, never dropped — a registration made
					 * before the model vanished has to still show as what it is.
					 */
					missingSince: string | null
				}
				interface SamplingOption {
					id: number
					name: string
				}
			}
			/**
			 * Write one half of one capability's default.
			 *
			 * `half` rather than a whole row, because the two are independently
			 * meaningful and independently clearable: clearing the sampling
			 * config means "let the backend use its own defaults" and must not
			 * disturb the connection beside it.
			 */
			namespace Set {
				interface Params {
					capability: string
					half: "connection" | "sampling"
					id: number | null
					/**
					 * The MODEL, when the half is `connection` (0114). Absent or
					 * null means "that endpoint's default model".
					 *
					 * On the same event rather than a sixth one, because the
					 * connection and the model are ONE choice made in one
					 * control: sending them separately would make a moment in
					 * which the registration names an endpoint and a model
					 * belonging to the previous one.
					 */
					modelId?: number | null
				}
				interface Response {
					capability: string
					defaults: Record<string, CapabilityDefault>
				}
			}
		}

		/**
		 * **Loadouts** (I12): what each kind of work runs on — the pair, a
		 * sampling config by reference, and (template-payload image pairs) a
		 * workflow. Admin-only, every handler; members never see a loadout.
		 */
		namespace Loadouts {
			/** One loadout as the Loadouts view, the sheet and the pickers show it. */
			interface Summary {
				id: number
				/** `core:loadout/reply@1`, `acme.rp:loadout/x@1`, `pub:loadout/<slug>`. */
				loadoutId: string
				slug: string
				name: string
				description: string | null
				/** `core`, a plugin id, or `pub`. */
				owner: string
				/** The transform this loadout does (`text->text`). */
				transform: string
				connectionId: number | null
				connectionModelId: number | null
				connectionName: string | null
				modelName: string | null
				connectionType: string | null
				samplingConfigId: number | null
				samplingName: string | null
				workflowId: number | null
				/**
				 * The workflow's dials as this loadout sets them (variable name
				 * → value); a name absent here runs at the workflow's default.
				 * Null: every dial at its default.
				 */
				workflowValues: Record<string, unknown> | null
				tier: string | null
				/** The transform this is the default for, or null. */
				defaultFor: string | null
				mergedInto: number | null
				mergedIntoName: string | null
				/** The pair is set. An unfilled loadout falls back to its transform's default. */
				filled: boolean
				/** The default loadout an unfilled one falls back to, by name. */
				fallbackName: string | null
				/** The one consequence line (`consequenceLine`), or null. */
				consequence: string | null
				/** Stored configs naming this loadout. */
				usedBy: { steps: number; pipelines: string[] }
				/** The pair's stored capability grades, for picker consequences. */
				grades: Record<string, number>
				/**
				 * 🚧 The pair's per-picture price from its model facts
				 * (`ModelPricing.perImage`), when they carry one. Admin-only
				 * view, like the rest of a loadout.
				 */
				perImagePrice?: { each: number; currency: string } | null
				/**
				 * 🚧 A plugin's loadout whose plugin is switched off or gone
				 * (§16 follow-up D3): kept — a person may have filled it — and
				 * chipped *plugin off*. Absent for core's and the pub's.
				 */
				pluginOff?: boolean
				/**
				 * The **loadout voice** (a voicebank entry on this loadout) and the
				 * **other speakers** pick (null = Auto), with the entries' names.
				 * Null on every loadout that is not `text->audio`.
				 */
				defaultVoiceId: number | null
				defaultVoiceName: string | null
				otherSpeakersVoiceId: number | null
				otherSpeakersVoiceName: string | null
			}
			namespace List {
				interface Params {}
				interface Response {
					loadouts: Summary[]
					/** Every transform with a default loadout or a loadout of its own, labelled. */
					transforms: {
						id: string
						label: string
						output: string
						defaultLoadoutId: number | null
					}[]
					/** *Sessions can reply* = the Reply default is filled. */
					canReply: boolean
					/**
					 * Each connection's stored capability grades, by connection id —
					 * the Model card's chips, filters and consequences read them
					 * (`connections:list` does not carry `capabilities`).
					 */
					connectionGrades?: Record<string, Record<string, number>>
					/** Sampling configs offerable per transform (`samplingShapeForCapability`). */
					samplingOptions: Record<
						string,
						{ id: number; name: string; shape: string; seedKey: string | null }[]
					>
					/**
					 * ⏳ Retired 2026-10-12 (ruling 13 reversed): never sent —
					 * workflows have no sampling configs. Kept only until lane E2
					 * drops the loadout sheet's step-3 workflow wiring.
					 */
					workflowSamplingOptions?: Record<
						string,
						{ id: number; name: string; shape: string; seedKey: string | null }[]
					>
				}
			}
			namespace Create {
				interface Params {
					name: string
					transform: string
					description?: string | null
					slug?: string
				}
				interface Response {
					loadout: Summary
				}
			}
			namespace Update {
				interface Params {
					id: number
					name?: string
					description?: string | null
					slug?: string
					/** The pair, together: a model id means nothing without its endpoint. */
					connectionId?: number | null
					connectionModelId?: number | null
					samplingConfigId?: number | null
					workflowId?: number | null
					/**
					 * The workflow's dials this loadout overrides; the whole map
					 * replaces the stored one (null or `{}` = all at defaults).
					 */
					workflowValues?: Record<string, unknown> | null
					/**
					 * `text->audio` only: the loadout voice / the other-speakers pick
					 * (null = Auto). Refused unless the voice is on this loadout.
					 */
					defaultVoiceId?: number | null
					otherSpeakersVoiceId?: number | null
				}
				interface Response {
					loadout: Summary
					/** Said when a pair change swapped a mismatched sampling config. */
					notice?: string
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				interface Response {
					id: number
				}
			}
			namespace SetDefault {
				interface Params {
					id: number
				}
				interface Response {
					loadout: Summary
				}
			}
			namespace Merge {
				interface Params {
					id: number
					/** null unmerges. */
					parentId: number | null
				}
				interface Response {
					loadout: Summary
				}
			}
			namespace MakeIt {
				interface Params {
					id: number
				}
				interface Response {
					loadout: Summary
					/** What was chosen and why, in a sentence. */
					explanation: string
				}
			}
			/**
			 * **Fill for me** — the pick Make it would write, proposed for the
			 * editor's draft instead. Writes nothing.
			 */
			namespace ProposeFill {
				interface Params {
					/** The loadout; absent for one not yet created. */
					id?: number | null
					/** What a not-yet-created loadout is for; ignored with `id`. */
					transform?: string
				}
				interface Response {
					/** Echoes `id`, so an editor knows the answer is its own. */
					id: number | null
					connectionId: number
					connectionModelId: number
					/** The declaration's preset, for a draft with none picked; else null. */
					samplingConfigId: number | null
					/** *Filled with X on Y. It has a schema door, what Extraction is best with.* */
					explanation: string
				}
			}
		}

		/** The matting model (`local_models`, modality `matting`) — the Models view's row. */
		namespace LocalModels {
			namespace Matting {
				interface Params {}
				interface Response {
					name: string
					state: "not_downloaded" | "downloading" | "on_disk" | "error"
					percent?: number | null
					/** A cancel was asked for; the file in flight is ending. */
					cancelling?: boolean
					sizeBytes?: number
					error?: string
				}
			}
			/**
			 * Stop the background remover's download (admin). Like the
			 * connection lanes' cancel, the file in flight runs to its own
			 * end; then the partial files and the row are removed.
			 */
			namespace CancelMatting {
				interface Params {}
				interface Response {
					/** False when nothing was downloading. */
					cancelled: boolean
				}
			}
			namespace MattingRemove {
				interface Params {}
				interface Response {
					removed: boolean
				}
			}
		}

		/**
		 * 🚧 `models:presence` — which runtimes already hold a model file (admin;
		 * gated). Read from the runtimes' own directories and stores; no table.
		 */
		namespace Models {
			namespace Presence {
				/** One row the finder is showing. `key` is the caller's row key, echoed back. */
				interface Query {
					key: string
					repo?: string
					file?: string
					bytes?: number
					tag?: string
					packageId?: string
					dtype?: string
				}
				/** Exactly the client's `DestinationKind`. */
				type Runtime = "koboldcpp" | "ollama" | "onnx" | "audiocpp"
				interface Holder {
					runtime: Runtime
					/** The connection that serves from that place, when one exists. */
					connectionId: number | null
					/** KoboldCPP: "text" | "image"; Ollama: the connection's name; ONNX: the cache lane; audio.cpp: null. */
					where: string | null
					/** What matched, in the holder's own words (file name, tag, repo id, package id). */
					match: string
				}
				interface Result {
					key: string
					holders: Holder[]
				}
				interface Params {
					queries: Query[]
				}
				interface Response {
					results: Result[]
					error?: string
				}
			}

			/**
			 * 🚧 `models:machineHardware` — the graphics card and memory of the
			 * computer the pub runs on (admin; gated). Detected once per boot and
			 * cached; the finder proposes a build from it, the person's answer wins.
			 */
			namespace MachineHardware {
				interface Params {}
				interface Response {
					/** null when the asker may not see it. */
					hardware: MachineHardwareShape | null
					error?: string
				}
			}

			/**
			 * 🚧 `models:hubCard` — one Hugging Face repo's card facts and its
			 * GGUF file sizes, for the finder model page (admin; gated). Asked only
			 * when the page opens; the card is cached a day by repo, read in
			 * the same call as the quant lists' sibling sizes. Failures ride
			 * the reply's own `error`.
			 */
			namespace HubCard {
				interface Params {
					/** "owner/name", as the Hub spells it. */
					repo: string
				}
				/** Only the facts the Hub stated; an unknown one is absent. */
				interface Card {
					license?: string
					languages?: string[]
					contextLength?: number
					baseModel?: string
					downloads?: number
					lastModified?: string
				}
				/** A `.gguf` sibling and its byte count, in the Hub's own field names. */
				interface File {
					rfilename: string
					size?: number
				}
				interface Response {
					repo: string
					card?: Card
					files?: File[]
					error?: string
				}
			}
		}

		// Personas namespace
		/**
		 * The library's folders. Owner-scoped, flat, characters only.
		 *
		 * ⚠ There is no `personas:*` family: a persona is a character the user
		 * voices, so every persona surface talks to `characters:*` and reads
		 * `isPersona` off the row.
		 */
		namespace CharacterFolders {
			namespace List {
				interface Params {}
				interface Response {
					folders: (SelectCharacterFolder & {
						/** How many of the caller's characters are filed here. */
						characterCount: number
					})[]
				}
			}
			namespace Create {
				interface Params {
					name: string
				}
				interface Response {
					folder: SelectCharacterFolder
				}
			}
			namespace Update {
				interface Params {
					id: number
					name?: string
					position?: number
				}
				interface Response {
					folder: SelectCharacterFolder
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				interface Response {
					success?: boolean
					error?: string
					/** The deleted folder's id, so a scope can be derived. */
					id?: number
				}
			}
		}

		/**
		 * 🚧 Admin › Rulesets (PLAN-ruleset-editor §5): the rulesets the pub
		 * knows and the ones authored on it. Rows are `RulesetListRow` /
		 * `RulesetDetail` from `server/rulesets/pubRulesets.ts`.
		 */
		namespace Rulesets {
			type ListRow = import("$lib/server/rulesets/pubRulesets").RulesetListRow
			type DetailRow = import("$lib/server/rulesets/pubRulesets").RulesetDetail
			type TemplateCard = import("$lib/server/rulesets/pubRulesets").RulesetTemplateCard
			namespace List {
				interface Params {}
				interface Response {
					rulesets: ListRow[]
					/** 🚧 The ruleset templates _Add ruleset_ starts from (D4, 2026-10-22). */
					templates?: TemplateCard[]
				}
			}
			namespace Detail {
				interface Params {
					rulesetId: string
				}
				interface Response {
					ruleset?: DetailRow
					/** On `:error`, the id asked for, so a page tells its own not-found apart. */
					rulesetId?: string
					error?: string
				}
			}
			namespace Create {
				interface Params {
					/** Absent once the pub has an owner slug. */
					ownerSlug?: string
					name: string
					label: string
					/** A registered ruleset or a ruleset template to copy; from scratch when left out. */
					from?: string | null
					/** 🚧 Paste a document (D8, 2026-10-23): a shared ruleset's JSON, taken under the new id; wins over `from`. */
					document?: Record<string, unknown> | null
				}
				interface Response {
					rulesetId?: string
					error?: string
				}
			}
			namespace SaveDraft {
				interface Params {
					rulesetId: string
					/** The whole document (`RulesetDocument`); may be invalid. */
					draft: Record<string, unknown>
					label?: string
				}
				interface Response {
					rulesetId?: string
					findings?: string[]
					error?: string
				}
			}
			namespace Publish {
				interface Params {
					rulesetId: string
					version?: string
					acknowledgeUpgrade?: boolean
				}
				interface Response {
					rulesetId?: string
					version?: string
					error?: string
				}
			}
			namespace Retire {
				interface Params {
					rulesetId: string
					/** `false` unretires. */
					retired?: boolean
				}
				interface Response {
					rulesetId?: string
					retired?: boolean
					error?: string
				}
			}
			namespace Delete {
				interface Params {
					rulesetId: string
				}
				interface Response {
					rulesetId?: string
					error?: string
				}
			}
			namespace ScriptKey {
				interface Params {
					rulesetId: string
					scriptId: number
				}
				interface Response {
					rulesetId?: string
					scriptId?: number
					seedKey?: string
					error?: string
				}
			}
			namespace TryOut {
				/**
				 * 🚧 `runId` (lane M4, 2026-10-22): several runs may be in flight
				 * on one page (a step's preview, a rule's dry run, a playtest);
				 * the answer and the refusal echo it, so each finds its own.
				 */
				type Params = { rulesetId: string; runId?: string } & import("$lib/server/rulesets/tryOut").TryOutParams
				interface Response {
					runId?: string
					rulesetId?: string
					result?: import("$lib/server/rulesets/tryOut").TryOutResult
					error?: string
					/** 🚧 A refusal for the draft's findings lists them (RF fix 6, 2026-10-23). */
					findings?: string[]
				}
			}
			/** 🚧 Playtest a scene and ask the Reply loadout to narrate it (lane M4, 2026-10-22). */
			namespace AskModel {
				type Params = { rulesetId: string; runId?: string } & import("$lib/server/rulesets/tryOut").AskModelParams
				interface Response {
					runId?: string
					rulesetId?: string
					result?: import("$lib/server/rulesets/tryOut").TryOutResult
					narration?: string
					loadout?: string
					error?: string
				}
			}
		}

		/**
		 * The session catalogue's admin half (23 §9): types (create specs),
		 * presets (the bundle users pick), and the all-users sessions list.
		 */
		namespace SessionAdmin {
			interface GenreRow {
				/** The create spec's slug — the session type (23 §7). */
				slug: string
				name: string
				description: string
				family: string
				/** May users start sessions of this type? */
				enabled: boolean
				defaultPresetId: number | null
				presetCount: number
				/** The genre's create pipeline slug (24 §3); null for transitional input-type genres. */
				createSpecSlug: string | null
			}
			namespace Genres {
				interface Params {}
				interface Response {
					genres: GenreRow[]
				}
			}
			/**
			 * `sessionGenres:create` (PLAN-pipeline-canvas-and-genre-authoring
			 * §6.1): an **in-app genre**, copied from a listed one under
			 * `<ownerSlug>:genre/<name>`. Its origin is `pub`.
			 */
			namespace CreateGenre {
				interface Params {
					/** The owner segment while the pub has no owner slug; absent once it has one. */
					ownerSlug?: string
					/** The genre's own name: lowercase words joined by hyphens. */
					name: string
					/** The display name people see. */
					label: string
					description?: string
					family?: string
					/** The listed genre to copy. */
					from: string
					/** `all`: every pipeline locked to `from`; `create`: the create pipeline only. */
					scope: "all" | "create"
				}
				interface Response {
					genreId?: string
					error?: string
				}
			}
			namespace UpdateGenre {
				interface Params {
					slug: string
					enabled?: boolean
					/**
					 * The declaration's parts — an in-app (`pub`) genre only; a
					 * shipped genre refuses them. Saved as a new published
					 * version of its create pipeline.
					 */
					name?: string
					description?: string
					family?: string
					/** The session form (`shape.fields`), checked by the SDK at publish. */
					fields?: import("@serene-pub/sdk").SettingsSchema
				}
				interface Response {
					slug: string
					ok: boolean
					error?: string
				}
			}
			namespace GenreDetail {
				interface Params {
					genreId: string
				}
				interface Slot {
					event: string
					required: boolean
					open: boolean
					/** Pipelines whose input lock answers this slot. */
					candidates: { slug: string; name: string }[]
				}
				interface Response {
					genre?: {
						genreId: string
						name: string
						description: string
						family: string
						shape: Record<string, unknown>
						createSpecSlug: string | null
						/** The app-wide switch (R66): off stops new sessions only. */
						enabled: boolean
						defaultPresetId: number | null
						/** Who brought it: core, a plugin, or made on this pub (§6.1). */
						origin: "core" | "plugin" | "pub"
						/** May `sessionGenres:update` change its name, description, family and fields? (`pub` only.) */
						editable: boolean
						/** The session form, `shape.fields` — `{}` when it declares none. */
						fields: import("@serene-pub/sdk").SettingsSchema
						/** 🚧 Does the host keep a place, a time or a tool's state for the genre's sessions (RF fix 8: a genre brings no attributes)? */
						hasState: boolean
						/** Its genre default layout row, or null when none exists. */
						layout: { id: number; slug: string; name: string } | null
						/** `SP_PLUGINS_ENABLED` — whether exporting it as a plugin is offered. */
						pluginsEnabled: boolean
					}
					slots: Slot[]
					presets: PresetRow[]
					/** 🚧 Per preset id, then event: the pipeline the resolver says answers it (the stored `bindings` plus the genre's own registrations). */
					effectiveBindings?: Record<number, Record<string, EffectiveBinding>>
					sessionCount: number
					/** Plugins' swap contributions to this genre's pipelines, with the admin's switch (R66). */
					swaps?: SwapRow[]
					error?: string
				}
				interface EffectiveBinding {
					slug: string
					/** The pipeline's display name. */
					name: string
					/** Set when the pipeline is another genre's (a copy's source): that genre's display name. */
					sourceGenre?: string
				}
				interface SwapRow {
					pluginId: string
					pluginName: string
					spec: string
					specName: string
					node: string
					definition: string
					name: string
					/** Not in the plugin's `disabled_swaps`. */
					enabled: boolean
				}
			}
			namespace SetPresetsEnabled {
				interface Params {
					genreId: string
					enabled: boolean
				}
				interface Response {
					genreId: string
					changed: number
					refused: Array<{ id: number; name: string; reason: string }>
				}
			}
			namespace SetSwapEnabled {
				interface Params {
					pluginId: string
					spec: string
					node: string
					definition: string
					enabled: boolean
					/** The hub to re-send, when the switch was thrown from one. */
					genreId?: string
				}
				interface Response {
					ok: boolean
					error?: string
				}
			}
			/**
			 * The creation pre-fill a preset supplies (23 §9) — the keys the
			 * new-session form applies (`applyPresetDefaults`), each optional
			 * and each type-checked at apply, so a preset written by an older
			 * build or a plugin can carry keys this one ignores.
			 */
			interface PresetDefaults {
				name?: string
				scenario?: string
				/** Swaps to seat the session with (R40); see the SDK's `PresetDefaults`. */
				swaps?: import("@serene-pub/sdk").StoredSwapContribution[]
				lorebookId?: number | null
				/** 🚧 Whether new notes start with a timeline; see the SDK's `PresetDefaults`. */
				timeline?: boolean
				tags?: string[]
				genreFields?: Record<string, unknown>
				[key: string]: unknown
			}

			interface PresetRow {
				id: number
				name: string
				description: string | null
				genreId: string
				/** 🚧 Whether a new session on this preset whose lorebook is its own notes starts them with a timeline, resolved on the server (`timelineDefaultFor`); carried by `sessionPresets:list` only. */
				timelineDefault?: boolean
				/** 🚧 Whether the preset's genre mandates a timeline for those notes (declares `timeline: 'required'`, or does not resolve), so the start form shows a sentence, not a switch; resolved on the server (`timelineRequiredFor`); carried by `sessionPresets:list` only. */
				timelineRequired?: boolean
				/**
				 * The event bindings (24 §1): event → {spec, config?}. `config`
				 * is a pipeline_configs id; absent = the spec's shipped default.
				 */
				bindings: Record<string, { spec: string; config?: number }>
				primarySlug: string | null
				configSelections: Record<string, number>
				/**
				 * Which actions sessions on this preset include, by
				 * **identity** — `<spec slug>#<key>` (U5c review, W-A). `null`
				 * states nothing (the companion rule decides); `[]` states
				 * none. ⏳ A bare function key in a stored row includes the
				 * companion's action for that function only.
				 */
				includedActions: string[] | null
				/** 🚧 The card's numbers and the preset layer (2026-10-19). */
				callsPerTurn?: number | null
				castFloor?: { characters?: number; personas?: number } | null
				settings?: Record<string, unknown> | null
				/**
				 * The actions sessions on this preset include, RESOLVED: the
				 * included set above where it states one, the companion rule
				 * where it is `null` (`includedByPreset`, the rule
				 * `listSessionFunctions` applies). A client lists these and
				 * never re-derives the rule.
				 *
				 * Carried by `sessionPresets:list` only; absent on a single
				 * row a write answers with. A session's own on/off rows may
				 * still differ from it, as they may from the stated set.
				 */
				effectiveIncludedActions?: PresetIncludedAction[]
				/**
				 * The creation pre-fill (23 §9): loose keys the create form
				 * applies where it recognises one and ignores otherwise. Null
				 * when the preset declares none.
				 */
				defaults: PresetDefaults | null
				enabled: boolean
				isDefault: boolean
				isImmutable: boolean
				/**
				 * Slots whose bound pipeline this instance cannot resolve
				 * (ruled 2026-09-10), from the boot reconcile's notices.
				 *
				 * Absent means the reconcile found none. It never means the
				 * preset refuses to run: a stale slot falls back to the
				 * genre's default and the session says so — this is what puts
				 * the same fact in front of the administrator, who is the only
				 * person who can fix it.
				 */
				staleBindings?: StaleBinding[]
				/**
				 * 🚧 The preset's **changes** on its genre's defaults
				 * (PLAN-layering D4, D7, R2): the registrations it adds, the
				 * keys it drops, the changes it makes to the rest. Carried by
				 * `sessionPresets:list`; lane 7's preset editor reads and
				 * writes it (`sessionPresets:update.registrations`).
				 */
				registrations?: PresetRegistrations
				/**
				 * 🚧 **What the start form asks under this preset** (R32, A10;
				 * lane 5b): each setting open to the owner that the preset or
				 * the genre's defaults mark `askAtStart`, and each one fixed at
				 * start that is open to the owner (always asked — it cannot
				 * change after). `value` is what it is if left alone. A locked
				 * setting is never asked. Carried by `sessionPresets:list`
				 * only; absent when nothing is asked.
				 */
				asks?: StartAsk[]
				/**
				 * 🚧 **Derived numbers** (§7; lane 5b) — read from what the
				 * preset registers, never typed: the model calls one turn
				 * costs (the reply's, plus each routine due after every turn or
				 * round that is not Off) and what its pipelines write. Carried
				 * by `sessionPresets:list` only.
				 */
				derived?: PresetDerived
				/**
				 * 🚧 R56: the models this preset's registrations need (`needs` —
				 * the events and routines it runs) and those that would make it
				 * better (`betterWith` — its actions and Off routines), as
				 * transform ids; `unserved` the NEEDED ones no model on this pub
				 * is set for (never a "better with" one); `words` the start card's line ("Needs: a text model ·
				 * Better with: an image model"). Sent by `sessionPresets:list`.
				 */
				recommendations?: Recommendations
				/**
				 * 🚧 The preset's variable layouts that name no layout now (its
				 * package was removed, or the layout withdrawn): the run skips
				 * each and the pub's layout renders. Computed beside
				 * `staleBindings` (nothing stored), sent by `sessionPresets:list`
				 * only; absent when none.
				 */
				danglingVariableLayouts?: Array<{
					variableId: string
					reference: string
				}>
			}
			/** 🚧 R56: what a preset needs and what would make it better — see `PresetRow.recommendations`. */
			interface Recommendations {
				needs: string[]
				betterWith: string[]
				unserved: string[]
				words: string
				/** The unserved needed ones named in a sentence; empty when all needed are served. */
				unservedWords: string
			}
			/** 🚧 One setting the start form asks (see `PresetRow.asks`). */
			interface StartAsk {
				/** A genre field's key, or `ruleset` / `rigour` (the rules the session plays, `rules: true`). */
				key: string
				label: string
				description?: string
				control: "integer" | "number" | "boolean" | "enum" | "string" | "text" | "list" | "json"
				min?: number
				max?: number
				members?: { key: string; label: string; description?: string }[]
				value: unknown
				/** Fixed at start (R32): read-only once the session exists. */
				fixed?: true
				/** A session column (`ruleset` → `primaryRuleset`, `rigour`), sent beside the genre fields. */
				rules?: true
			}
			/** 🚧 A preset's derived numbers (see `PresetRow.derived`). */
			interface PresetDerived {
				callsPerTurn: number
				/** The reply's share — what a turn costs before any routine. */
				replyCalls: number
				/** The per-turn routines' share. */
				routineCalls: number
				/** The routines counted, by registration key. */
				perTurnRoutines: string[]
				/** What the registered pipelines write, each once: a write step's id and name. */
				writeTargets: Array<{ id: string; name: string }>
			}
			/**
			 * 🚧 A preset's changes as the wire carries them — the SDK's
			 * `PresetRegistrationChanges` in JSON: `register` entries are
			 * registrations (`{ key, trigger, pipeline, when?, values?, order?,
			 * mode?, allowStacking?, caps?, label? }`, the key re-derived by
			 * the server), `drop` are registration keys, `change` are `{ key,
			 * …fields }`. A `register` or `change` entry may carry `group` (the
			 * key of the routine group a routine joins); `groups` declare
			 * routine groups (`{ key, cadence: { id, options }, label?, when?,
			 * allowStacking?, caps?, run? }`) and `changeGroups` change one
			 * (`{ key, cadence?, …the same fields }`).
			 */
			interface PresetRegistrations {
				register?: Array<Record<string, unknown>>
				drop?: string[]
				change?: Array<Record<string, unknown>>
				groups?: Array<Record<string, unknown>>
				changeGroups?: Array<Record<string, unknown>>
			}
			/** One action a preset includes, as `effectiveIncludedActions` lists it. */
			interface PresetIncludedAction {
				/** `<spec slug>#<key>` — what an included set stores. */
				identity: string
				key: string
				/** The declaration's label, or the key. */
				name: string
				/** The pipeline that declares it. */
				specSlug: string
			}
			/**
			 * One preset slot the instance cannot honour, as every surface
			 * repeats it: the admin list, the preset editor, the session
			 * banner, and the run's own explanation.
			 */
			interface StaleBinding {
				event: string
				/** The slug the preset still names. */
				bound: string
				/** Why it does not resolve, as a sentence. */
				reason: string
				/** The genre's own answer, which runs instead. Null = none. */
				fallbackSpec: string | null
				/** When the condition was first observed, ISO 8601. */
				firstSeenAt?: string
			}
			namespace Presets {
				interface Params {}
				interface Response {
					presets: PresetRow[]
				}
			}
			namespace CreatePreset {
				interface Params {
					name: string
					genreId: string
					description?: string
					/** Copy this preset's selections instead of starting bare. */
					fromPresetId?: number
					/** The creation pre-fill — see `PresetRow.defaults`. */
					defaults?: PresetDefaults | null
				}
				interface Response {
					preset?: PresetRow
					error?: string
				}
			}
			namespace UpdatePreset {
				interface Params {
					id: number
					name?: string
					description?: string | null
					bindings?: Record<string, { spec: string; config?: number }>
					primarySlug?: string | null
					configSelections?: Record<string, number>
					/**
					 * Identities (`<spec slug>#<key>`), validated against what
					 * the genre is offered; an entry nothing contributes is
					 * refused by name. ⏳ A bare function key one companion
					 * action carries is accepted and stored as its identity.
					 */
					includedActions?: string[] | null
					/**
					 * The creation pre-fill — see `PresetRow.defaults`. `null`
					 * clears it; absent leaves it alone.
					 */
					defaults?: PresetDefaults | null
					/**
					 * 🚧 The preset's changes on its genre's defaults, whole
					 * (PLAN-layering D7) — replaces what the preset stated. An
					 * immutable preset refuses it (duplicate to change). ⏳
					 * `bindings`, `includedActions` and `configSelections` are
					 * still accepted from an old client and read as changes.
					 */
					registrations?: PresetRegistrations
					/**
					 * 🚧 The preset's settings, whole (A10; lane 7): each a value,
					 * or `{ value, lock?, askAtStart? }`. `null` clears them; absent
					 * leaves them alone. Refused on an immutable preset.
					 */
					settings?: Record<string, unknown> | null
					enabled?: boolean
					isDefault?: boolean
				}
				interface Response {
					preset?: PresetRow
					error?: string
				}
			}
			namespace DeletePreset {
				interface Params {
					id: number
				}
				interface Response {
					id: number
					ok: boolean
					error?: string
				}
			}
			namespace SessionsList {
				interface Params {
					limit?: number
				}
				interface Row {
					id: number
					name: string | null
					userId: number | null
					username: string
					genreId: string
					genreName: string
					presetId: number | null
					presetName: string | null
					isGroup: boolean
					characterCount: number
					personaCount: number
					messageCount: number
					updatedAt: string | null
				}
				interface Response {
					sessions: Row[]
				}
			}
			/**
			 * 🚧 **The admin preset editor** (PLAN-layering §4, P4, R2; lane 7):
			 * the genre's defaults (registrations and settings, read-only), the
			 * preset's changes as stored, what a session on it would run, the
			 * genre's settings with the preset's value / lock / ask-at-start, and
			 * the catalogue the Add picker builds a trigger from. Admin only.
			 */
			namespace PresetEditor {
				interface Params {
					presetId: number
				}
				/** One registration, as the editor lists it. */
				interface Registration {
					key: string
					/** The SDK's `Trigger` as stored: `{ family: 'event', event }` · `{ family: 'action', action }` · `{ family: 'routine', cadence: { id, options } }`. */
					trigger: Record<string, unknown>
					pipeline: string
					pipelineName: string
					mode?: "off" | "review" | "full"
					allowStacking?: boolean
					caps?: { idleTimeoutMinutes?: number; maxRunsInRow?: number }
					when?: Record<string, unknown>
					values?: Record<string, unknown>
					order?: number
					label?: string
					/** The key of the routine group a routine joins. */
					group?: string
					/** Which layer it stands at: the genre's defaults, or this preset. */
					origin: "genre" | "preset" | "session" | string
					/** 🚧 R56: its pipeline needs a model nothing on this pub serves — "Unavailable: needs a model that can draw pictures." A routine or an action so marked is disabled until one is set. */
					unavailable?: string
				}
				/** One routine group, as the editor lists it. */
				interface RoutineGroup {
					key: string
					label?: string
					cadence: Record<string, unknown>
					allowStacking?: boolean
					caps?: { idleTimeoutMinutes?: number; maxRunsInRow?: number }
					run?: "sequential" | "parallel"
					/** Which layer it stands at: the genre, or this preset's declaration. */
					origin: "genre" | "preset" | string
					/** The layers that changed it. */
					changedBy?: string[]
				}
				/** One of the genre's settings, with each layer's say. */
				interface Setting {
					key: string
					label: string
					description?: string
					control: "integer" | "number" | "boolean" | "enum" | "string" | "text" | "list" | "json"
					members?: { key: string; label: string }[]
					min?: number
					max?: number
					/** The declaration's default. */
					declared?: unknown
					/** The genre's defaults' value, and whether they lock it or ask it at start. */
					genre?: { value: unknown; lock?: true; askAtStart?: true }
					/** This preset's — absent when it says nothing. */
					preset?: { value: unknown; lock?: true; askAtStart?: true }
					reach: "owner" | "admin"
					fixedAtStart?: true
					/** One of the rules a session plays (a column): ruleset, How strict. */
					rules?: true
					advanced?: true
					/** The declaration's `showIf` (`FieldDecl.showIf`), as declared: the editor draws the row only while the values as drawn meet it (the SDK's `isVisible`). */
					showIf?: { field: string; equals: unknown }
				}
				interface Catalogue {
					events: { id: string; name: string; carries: string[] }[]
					actions: { identity: string; name: string; specSlug: string; description?: string }[]
					cadences: {
						id: string
						name: string
						description?: string
						clock?: "system" | "story"
						options: Record<
							string,
							{
								label: string
								control: Setting["control"]
								members?: { key: string; label: string }[]
								min?: number
								max?: number
								default?: unknown
							}
						>
					}[]
				}
				interface Response {
					presetId: number
					genreId?: string
					genreName?: string
					defaults?: Registration[]
					changes?: PresetRegistrations
					effective?: Registration[]
					/** The routine groups a session on this preset would run: the genre's with this preset's changes and declarations. */
					groups?: RoutineGroup[]
					/** The genre's routine groups alone. */
					defaultGroups?: RoutineGroup[]
					settings?: Setting[]
					catalogue?: Catalogue
					/** 🚧 R56: what this preset needs and what would make it better (see `PresetRow.recommendations`). */
					recommendations?: Recommendations
					error?: string
				}
			}
			/**
			 * 🚧 **The registration picker, filtered by fit** (R4, A11; lane 7):
			 * every published pipeline, whether it fits the trigger and, when not,
			 * why in words. Admin only.
			 */
			namespace RegistrationCandidates {
				interface Params {
					trigger: Record<string, unknown>
					/** Echoed, so the asker settles its own. */
					requestId?: string
				}
				interface Candidate {
					slug: string
					name: string
					fits: boolean
					/** Why it does not fit, in a sentence. */
					reason?: string
					/** It declares that it suits this event (the author's own pick). */
					suits?: true
				}
				interface Response {
					requestId?: string
					candidates: Candidate[]
					error?: string
				}
			}
		}

		// Sessions namespace
		namespace Sessions {
			/**
			 * 🚧 A session's **ruleset settings** (UI: _Rules options_;
			 * PLAN-rulesets §8, W3-A 2026-10-16): read with `sessionId` alone,
			 * changed by the session's owner with `values` (option → choice)
			 * and/or `preset` (a preset's id or name, applied whole). Stored on
			 * the session for its ruleset; a change pushes the session to its
			 * members. Refused as `sessions:setRulesetSettings:error`.
			 */
			namespace SetRulesetSettings {
				interface Params {
					sessionId: number
					/** Absent: the session's primary ruleset. */
					rulesetId?: string
					preset?: string
					values?: Record<string, string>
				}
				interface Choice {
					id: string
					label: string
					description?: string
				}
				interface Option {
					id: string
					label: string
					description?: string
					value: string
					default: string
					choices: Choice[]
				}
				interface RulesOptions {
					rulesetId: string
					rulesetName: string
					installed: boolean
					options: Option[]
					presets: Choice[]
					/** The preset the session's values match exactly, if any. */
					preset?: string
					stored: Record<string, string>
				}
				interface Response {
					sessionId: number
					/** Only the session's owner changes them. */
					canEdit: boolean
					rulesOptions: RulesOptions
					/** 🚧 "Update rules" (🚧 M0 L4): the session owner's offer; absent when there is none. */
					upgrade?: { from: string; to: string; notes: string[] }
				}
				interface ErrorResponse {
					error: string
					sessionId?: number
				}
			}
			/**
			 * Show a character in another sprite set FOR THIS SESSION ONLY
			 * (DESIGN-sprites §2.3) — "she changed clothes in this scene".
			 * `set: null` clears it. Pushed to every member as
			 * `sessions:spriteSetChanged`.
			 */
			/**
			 * 🚧 The session's author's note (AN1), for core's Author's note
			 * widget: read by anyone in the session, written by its owner.
			 * Each ask carries a `request` token the reply (and the `:error`
			 * refusal) echoes, since the reply reaches every tab of the person.
			 */
			namespace AuthorsNote {
				interface Params {
					sessionId: number
					request?: string
				}
				interface Response {
					sessionId: number
					request?: string
					note?: import("@serene-pub/sdk").AuthorsNoteV1
					error?: string
				}
			}
			namespace SetAuthorsNote {
				interface Params {
					sessionId: number
					note: import("@serene-pub/sdk").AuthorsNoteValueV1
					request?: string
				}
				type Response = AuthorsNote.Response
			}
			/**
			 * 🚧 Set or clear the session's **backdrop**
			 * (`sessions.backdropMediaId`, DESIGN-image-generation §6.4) — the
			 * Backdrop widget's Change and Clear. `mediaRef` is a file's uuid
			 * (what `character-images` answers as `ref`), or null to clear. The
			 * session's owner or an admin; the file must be one the session may
			 * show (its own, the asker's, one shown in it, or a cast member's).
			 * The reply (and the `:error` refusal) echoes the ask's `request`
			 * token; every member hears `sessions:backdropChanged`.
			 */
			namespace SetBackdrop {
				interface Params {
					sessionId: number
					mediaRef: string | null
					request?: string
				}
				interface Response {
					sessionId: number
					request?: string
					backdropMediaId?: number | null
					error?: string
				}
			}
			/** 🚧 Pushed to the session's members: its backdrop now, null when cleared. */
			namespace BackdropChanged {
				interface Response {
					sessionId: number
					backdropMediaId: number | null
				}
			}
			/**
			 * 🚧 The session's story clock (PLAN-core-widgets W3, 2026-10-11),
			 * for core's Chronicle widget: read by anyone in the session (the
			 * settings show guests the clock too), moved by its owner alone.
			 * Each ask carries a `request` token the reply (and the `:error`
			 * refusal) echoes, since the reply reaches every tab of the person.
			 * Clocks are the session row's own parts; `present` is its own clock,
			 * else its line's present (`sessionStoryNowOf`).
			 */
			namespace StoryClock {
				interface Params {
					sessionId: number
					request?: string
					/**
					 * 🚧 A clock a person is about to save (Session settings), or
					 * null for following the line's present: the reply's
					 * `clockMoveBack` says whether that move needs confirming.
					 */
					moveTo?: Lorebooks.StoryClock | null
				}
				/**
				 * 🚧 A move of the clock back past dated things this session
				 * has written into its lorebook: it follows the session's On
				 * revision, and the person confirms it first.
				 */
				interface ClockMoveBackNotice {
					mode: "overwrite" | "branch"
					/** How many of the session's dated writes the move passes. */
					count: number
					/** The latest of their dates, spelled through the book's calendar. */
					latestLabel: string
					/** Where the move goes, spelled. */
					toLabel: string
					/** The confirmation's sentence. */
					sentence: string
				}
				interface Reading {
					/** The session's book; null when it reads none (everything else is then null). */
					lorebookId: number | null
					/** The line it reads; null is main. */
					branchId: number | null
					/** The session's own clock; null when it follows its line's present. */
					own: Lorebooks.StoryClock | null
					/** Where it stands: `own`, else the line's present; null when neither exists. */
					present: Lorebooks.StoryClock | null
					/** The line's present — its clock, else its newest history entry on the line. */
					linePresent: Lorebooks.StoryClock | null
					/** The book's calendar (null = free-form), to spell the dates with. */
					calendar: SdkStoryCalendar | null
					/** 🚧 Whether the book the session reads keeps a timeline (its attached lorebook's switch, else its notes'). */
					timeline: boolean
					/** The asker is the session's owner — who may move the clock. */
					isOwner: boolean
				}
				interface Response extends Partial<Reading> {
					sessionId: number
					request?: string
					error?: string
					/**
					 * 🚧 On a `setStoryClock` refusal: the move goes back past this
					 * session's dated writes and was not made; asked again with
					 * `confirmClockMoveBack`, it is. On a read with `moveTo`: the
					 * notice that move needs, or null when it needs none.
					 */
					clockMoveBack?: ClockMoveBackNotice | null
					/** 🚧 On revision Branch: the new session the confirmed move was made in. */
					branchedTo?: number
				}
			}
			/**
			 * 🚧 Move the session's story clock (W3): exactly one of `follow`
			 * (clear it: follow the line's present), `to` (set it) or `by` +
			 * `unit` (step it through the book's calendar, from the line's
			 * present when it follows the line). Answered as `StoryClock`.
			 */
			namespace SetStoryClock {
				interface Params {
					sessionId: number
					request?: string
					follow?: true
					to?: Lorebooks.StoryClock
					by?: number
					unit?: import("@serene-pub/sdk").StoryTimeUnit
					/** 🚧 The person confirmed a move back past this session's dated writes (`StoryClock.ClockMoveBackNotice`). */
					confirmClockMoveBack?: true
				}
				type Response = StoryClock.Response
			}
			/**
			 * 🚧 The session's places and the ways between them
			 * (PLAN-core-widgets W4, 2026-10-11), for core's Places widget:
			 * read by anyone in the session, as the session reads its book —
			 * its line, its story clock, place sight `"session"`. Each ask
			 * carries a `request` token the reply (and the `:error` refusal)
			 * echoes, since the reply reaches every tab of the person.
			 */
			namespace Places {
				interface Params {
					sessionId: number
					request?: string
				}
				interface Response {
					sessionId: number
					request?: string
					places?: import("@serene-pub/sdk").SessionPlacesV1
					error?: string
				}
			}
			/**
			 * 🚧 One owner's **stat trail** for one slot in the session
			 * (PLAN-core-widgets §3.10, F2, 2026-10-11), for core's Stats
			 * widget: the changes this session made to it, oldest first,
			 * from the ledger the Stat trail pipeline query reads. Read by
			 * anyone in the session. Tokened like `Places`.
			 */
			namespace StatTrail {
				interface Params {
					sessionId: number
					request?: string
					owner: {
						/** From the flip a character seat is `seated_member` (by cast member id) and a player seat `player_seat` (by seat id); ⏳ `session_cast` (by card id) is translated at the server's door until S5. */
						kind:
							| "session"
							| "session_cast"
							| "seated_member"
							| "player_seat"
							| "session_location"
						id: number
					}
					slotId: string
					limit?: number
				}
				interface Response {
					sessionId: number
					request?: string
					trail?: { changes: import("@serene-pub/sdk").StatTrailChangeV1[] }
					error?: string
				}
			}
			/**
			 * Pushed to the session owner's tabs whenever a write moved the
			 * session's stored genre fields (`sessions:update`,
			 * `sessions:setAuthorsNote`; 2026-10-03), so an open Edit Session
			 * form refreshes the fields nobody touched there. `genreFields` is
			 * the stored value, not the cascade.
			 */
			namespace GenreFieldsChanged {
				interface Response {
					sessionId: number
					genreFields: Record<string, unknown>
				}
			}
			namespace SetSpriteSet {
				interface Params {
					sessionId: number
					characterId: number
					set: string | null
				}
				interface Response {
					sessionId: number
					characterId: number
					set: string | null
					error?: string
				}
			}
			namespace List {
				interface Params {
					sessionType?: string
				}
				/**
				 * The session's latest visible line — what "pick up where you
				 * left off" shows without opening the session.
				 *
				 * Absent on a session with nothing to show. "Nothing to show"
				 * is wider than "no rows": an in-flight generation
				 * (`is_generating`), a message the owner hid (`is_hidden`) and
				 * a blank body are all skipped, so a session mid-generation
				 * still reads as its last real line rather than an empty
				 * quote. A composer draft can never appear here at all — a
				 * draft is a `sessions.drafts` entry, not a message row.
				 */
				interface LastMessage {
					/** First ~160 characters, markdown stripped, whitespace collapsed. */
					excerpt: string
					/**
					 * Who said it — the persona or character name, the
					 * Narrator's display name for a narration, null when the
					 * row names nobody.
					 */
					speakerName: string | null
					/** The caller's side of the conversation said it (`role = 'user'`). */
					isUser: boolean
					/**
					 * When the line landed, ISO-8601.
					 *
					 * Read off `session_messages.updated_at`, which is a real
					 * `timestamp` defaulting to the insert instant — unlike
					 * `created_at`, a `date` column (day granularity, a
					 * pre-0.6 schema fact) that would make a message from a
					 * minute ago read as hours old.
					 */
					createdAt: string
					/**
					 * 🚧 The newest settled line after this one is a reply that
					 * failed (an error, no words) — the card says so rather
					 * than "Waiting on the model" (2026-10-16).
					 */
					replyFailed?: boolean
					/**
					 * 🚧 This line ends a branch made by On revision: Branch —
					 * the turn after it was revised away, so nobody is waiting
					 * on the model; the card says "Your turn".
					 */
					revisedTurn?: boolean
				}
				interface Response {
					// Matches the `with: { sessionCharacters, sessionPersonas, sessionTags }`
					// query in registerSessionsHandlers' "sessions:list" handler — the
					// character/persona rows are trimmed to a display-only column
					// subset there (id/name/shortDescription/avatar/visibility),
					// hence Partial<...> rather than the full Select* type.
					sessionList: (Partial<SelectSession> & {
						canEdit: boolean
						isOwner: boolean
						isGuest: boolean
						/** The mode's display name — the card's "type" chip. */
						genreName?: string
						/**
						 * How many messages the session holds — the same
						 * notion `sessions:adminList` reports, a plain row
						 * count over `session_messages`.
						 */
						messageCount?: number
						/** The latest visible line, absent when there is none. */
						lastMessage?: LastMessage
						/**
						 * What the session's run in flight is doing (R-19) —
						 * *Jasmine is typing* — as a locale map the client
						 * resolves. Absent when nothing is running; kept
						 * current between lists by `sessions:runStatus`.
						 */
						runStatus?: import("@serene-pub/sdk").StatusText
						sessionCharacters?: (SelectSessionCharacter & {
							character: Partial<SelectCharacter>
						})[]
						sessionPersonas?: (SelectSessionPersona & {
							persona: Partial<SelectCharacter>
						})[]
						sessionTags?: { tag: SelectTag }[]
						/** As `sessions:get`'s `castFaces` (s27 S2): the seat's cast member's face, by seated card id. */
						castFaces?: Record<number, number>
						/** As `sessions:get`'s `castNames` (s27 S2): the seat's cast member's names, by seated card id. */
						castNames?: Record<
							number,
							{
								ownName: string | null
								ownNickname: string | null
							}
						>
					})[]
				}
			}
			/** Client → server: "my persona is actively typing in this session" ping */
			namespace Typing {
				interface Params {
					sessionId: number
					personaId: number
				}
				interface Response {
					success: boolean
				}
			}
			/** Server → client: broadcast of another participant's typing ping */
			namespace UserTyping {
				interface Params {}
				interface Response {
					sessionId: number
					personaId: number
					personaName: string
				}
			}
			/**
			 * Server → client (R-19): a run in this session changed its status,
			 * or ended (`status: null`). Broadcast to the session's users on
			 * every change; the session list keeps its row current from it.
			 */
			namespace RunStatus {
				interface Params {}
				interface Response {
					sessionId: number
					runId: string
					status: import("@serene-pub/sdk").StatusText | null
					/** A reply run, on this channel (`RunStatusFrame.reply`). */
					reply?: { channel: string }
					/**
					 * 🚧 pr-6s2 (G3): what the run is FOR — the run registry's own
					 * kind (`RunKind`), the fact the busy door reads; on every
					 * frame, the end frame too.
					 */
					kind: import("@serene-pub/sdk").RunKind
					/**
					 * 🚧 A line-bound run (speaking one line,
					 * `RunStatusFrame.lineBound`): shown on that line only —
					 * never a waiting row, the turn line, the composer's Stop
					 * or the session list. Never carries `reply`.
					 */
					lineBound?: true
					/**
					 * 🚧 The routine's name, as Routines shows it; on the two
					 * frames a routine run's start and end send
					 * (`routines/run.ts`), never on the status relay's frames.
					 */
					routine?: { name: string }
					/**
					 * 🚧 The run's shown name (`RunStatusFrame.name`): a
					 * routine's label, an action's name, `the reply` — never a
					 * model, connection or prompt name.
					 */
					name?: string
					/**
					 * 🚧 When the run started (ms since the epoch). Present
					 * exactly on frames of a registered run: such a frame is a
					 * run in progress.
					 */
					since?: number
					/** 🚧 The line (message id) whose arrival caused the run. */
					readsMessageId?: number
					/**
					 * 🚧 The run waits at a review gate for a person to
					 * decide; it holds no re-run or remove action. Absent when
					 * it does not.
					 */
					parked?: true
					/**
					 * 🚧 Whether the person who gets this frame may stop the
					 * run (`pipelines:cancelRun`): on a pushed frame, what
					 * every member may; on the first page's, for the asker.
					 */
					mayStop?: boolean
				}
			}
			/**
			 * 🚧 Server → client (M2a a6, 2026-10-31): the run a person's press
			 * started (`sessions:fireAction`) has ended — whichever way: `ok`,
			 * `halt`, `err` or `cancelled`. Broadcast to the session's users;
			 * the session page hands it to its frames as the widget event
			 * `run:ended` (`WidgetEvent`, SDK). `reason` is plain words, the
			 * same for every member and guest (`haltExplanationFor`, surface
			 * `action`), never the halt's own reason; absent on `ok` and
			 * `cancelled`.
			 */
			namespace RunEnded {
				interface Frame {
					sessionId: number
					runId: string
					outcome: "ok" | "halt" | "err" | "cancelled"
					reason?: string
				}
				interface Params {}
				type Response = Frame
			}
			/**
			 * Server → client: this session's list row moved — a message
			 * landed, was edited, hidden, deleted, swiped, regenerated or
			 * streamed. Broadcast to the session's users so the sidebar row,
			 * the session detail panel and the home page's "continue" card
			 * quote the session as it is now without re-reading the whole
			 * list.
			 *
			 * The same three facts `sessions:list` projects for the row, from
			 * the same projection (`server/sessions/rowProjection.ts`), so a
			 * patched row and a freshly listed one say the same thing.
			 */
			/**
			 * Server → client (W10): who of this session's people has it open
			 * now — its **attendance**. Pushed to the session's users whenever
			 * a tab opens or leaves the session (its page holds
			 * `sessions:attendance#<id>`, which IS what "has it open" means
			 * here), debounced per session (`server/sessions/attendance.ts`).
			 * The page adds who writes as whom and who is typing, and hands
			 * the result to its widgets as `attendance.v1`.
			 */
			namespace Attendance {
				interface Params {}
				interface Person {
					userId: number
					/** The account's display name, else its username. */
					name: string
					role: "owner" | "guest"
					/** Some tab of theirs holds this session open now. */
					here: boolean
					/**
					 * When they last had it open (ms since the epoch): the push's
					 * own time while they do; null when the server has not seen
					 * them since it started.
					 */
					lastSeenAt: number | null
				}
				interface Response {
					sessionId: number
					/** The owner first, then the guests in the order they were added. */
					people: Person[]
					/**
					 * 🚧 ★ Present (true) when the session has a routine on the real
					 * clock: the page then reports whether its person is playing
					 * (`sessions:playing`). Absent otherwise, and the page reports nothing.
					 */
					realTimeRoutines?: true
				}
			}
			/**
			 * 🚧 ★ Client → server only (RGN10, RGN11): whether this tab's person
			 * is playing the session — its tab on screen, and whether they did
			 * something since the last report (`shared/sessions/playing.ts`).
			 * Sent only by a page whose attendance push carries
			 * `realTimeRoutines`. Nothing answers it; one the server will not
			 * take is ignored without a word.
			 */
			namespace Playing {
				interface Params {
					sessionId: number
					visible: boolean
					acted: boolean
				}
				type Response = never
			}
			namespace RowChanged {
				interface Params {}
				interface Response {
					sessionId: number
					/**
					 * Every row the session holds — the list's own notion,
					 * which counts hidden and in-flight rows too.
					 */
					messageCount: number
					/**
					 * The latest visible line, or `null` when there is none
					 * now. NULL is the answer, never an absent field: deleting
					 * or hiding the last visible message has to CLEAR the
					 * quote, and a field that could mean "unchanged" could not
					 * say that.
					 */
					lastMessage: List.LastMessage | null
					/** The session row's `updated_at`, as the list sends it. */
					updatedAt: string
				}
			}
			namespace Get {
				interface Params {
					id: number
					limit?: number
					/** Cursor: fetch messages with id < beforeId (newest-first page before this id) */
					beforeId?: number
				}
				interface Response {
					session:
						| (SelectSession & {
								sessionMessages: SelectSessionMessage[]
								sessionCharacters: (SelectSessionCharacter & {
									character: WithAvatarMedia<SelectCharacter>
									/** 🚧 Host-filled, seat-cast S3: the seat's ref — `seated-member:<castMemberId>` from the flip, ⏳ `character:<cardId>` before; match on it, never build it. */
									ref?: string
									/** 🚧 Host-filled, seat-cast S3: the member's active card on the timeline; match on it, never build it. */
									cardId?: number | null
									/** 🚧 Host-filled on a benched seat only (bench-L4b): any line of the session belongs to this seat; absent on a seat in play. */
									hasLines?: boolean
									/** 🚧 Host-filled on a benched seat only (bench-L4b): the seat's story ended; absent on a seat in play. */
									fellInStory?: boolean
								})[]
								sessionPersonas: (SelectSessionPersona & {
									persona: WithAvatarMedia<SelectCharacter>
									/** 🚧 Host-filled, seat-cast S3: the seat's ref — `player-seat:<id>` from the flip; ⏳ `character:<cardId>` before for a carded seat; match on it, never build it. */
									ref?: string
									/** 🚧 Host-filled, seat-cast S3: the member's active card on the timeline, null for a card-less seat; match on it, never build it. */
									cardId?: number | null
									/** 🚧 Host-filled on a benched seat only (bench-L4b): any line of the session belongs to this seat; absent on a seat in play. */
									hasLines?: boolean
									/** 🚧 Host-filled on a benched seat only (bench-L4b): the seat's story ended; absent on a seat in play. */
									fellInStory?: boolean
								})[]
								sessionTags?: { tag: { name: string } }[]
								// sessionGuests table has no `id` column (composite PK of
								// sessionId+userId — see schema.ts sessionGuests); the "sessions:get"
								// handler queries it `with: { user: true }`, so each row is
								// the full join row plus the full joined user.
								sessionGuests?: {
									sessionId: number
									userId: number
									isPlayer: boolean
									user: SelectUser
								}[]
								tags?: string[]
								/**
								 * 🚧 The book lock (PLAN-lorebook-kinds §A): play has
								 * written (a line that is not a greeting, or anything
								 * in its notes), so the session keeps the book it has
								 * — or, with none, its own notes.
								 */
								lorebookFixed?: boolean
								/**
								 * The faces the session's cast members are drawn
								 * with (PLAN-cast-retold-fields): seated card id →
								 * `files.id`, for each seat whose cast member as
								 * read (`memberAsRead`, s27 S2: wherever the member
								 * lives, the session's own book included) retells
								 * its face. Absent key = the card's own avatar.
								 * ⏳ Keyed by the card the seat holds until S5 (card→seat
								 * lookups on card columns stay until then, plan §34.1).
								 */
								castFaces?: Record<number, number>
								/** 🚧 The name of the lorebook this session reads: its attached book's, else its own notes' label (★bk-lock-2). */
								lorebookName?: string
								/**
								 * The names each seat's cast member is shown by, by
								 * ⏳ seated card id (until S5), when they differ from the card's:
								 * the member as read's name and nickname (`ownNickname`
								 * `""` = no nickname), read through `memberShownName`.
								 * Absent or `{}` = the cards' names stand.
								 */
								castNames?: Record<
									number,
									{
										ownName: string | null
										ownNickname: string | null
									}
								>
								/** 🚧 Seats that hold no card, shown as their cast member (name, nickname, face), by cast member id — never by card id (plan §34.2). */
								cardlessSeatShown?: Record<
									number,
									{
										name: string
										nickname: string | null
										faceMediaId: number | null
									}
								>
								/**
								 * 🚧 The cast member's own sprite sets, by seated card
								 * id (⏳ until S5; s27 S2): present only for a seat whose member
								 * has sets of its own with an image
								 * (`spriteSetsFrom === "member"`), in the shape the
								 * card's `spriteSets` take; the client draws from
								 * these instead of the card's. ⚠ Not
								 * `spriteSetOverrides` (the session's pick of a set
								 * by name).
								 */
								castSpriteSets?: Record<
									number,
									{
										name: string
										isDefault: boolean
										sprites: {
											label: string
											position: number
											file: {
												uuid: string
												rev: number
											} | null
										}[]
									}[]
								>
								/**
								 * 🚧 pr-6 (B §B-1): the settle line — `settledLineOf`: the
								 * stored line or a done scene's close/selection. Null = nothing
								 * settled. It is `main`'s point; a line on no story channel
								 * reads it too.
								 */
								settledLine?: number | null
								/**
								 * 🚧 ★ Each further story channel's settle point, by channel
								 * (CP10). Sent only when the genre declares more than one story
								 * channel everyone at the table reads (`sharedStoryChannelsOf`),
								 * as `rewind.channels` is. `settledLine` is `main`'s point and
								 * every line on no story channel reads it.
								 */
								settledLineBy?: Record<string, number | null>
								/**
								 * 🚧 pr-6 (B §B-3): the session's own book — the "Session notes"
								 * lorebook (`lorebooks.session_id` = this session). Null only while
								 * the boot pass has not reached a pre-pr-6 session.
								 */
								ownBookId?: number | null
								/**
								 * 🚧 pr-6 (B §B-6): the catch-up offer, for the session's owner;
								 * null when none.
								 */
								catchUp?: import("$lib/shared/sessions/archive").CatchUpOffer | null
								/**
								 * 🚧 pr-6 (B §B-6): the session's genre registers a close-out —
								 * Close out is offered, and Archive runs it once.
								 */
								closeOutRegistered?: boolean
						  })
						| null
					messages?: SelectSessionMessage[] | null // Legacy field
					/**
					 * `olderIn` 🚧 (PLAN-dc-after-walk2 Q1-1, owner ruling ★7):
					 * the channels — each as its rows store it (`parley:2`) —
					 * that hold lines older than this page. The first page is
					 * each channel's newest 25, never 25 across them all.
					 */
					pagination?: { total: number; hasMore: boolean; olderIn?: string[] } | null
					/** Echoed from request — present only on load-more responses, not initial load */
					beforeId?: number
					/** The current user's in-progress composer draft, if any */
					userDraft?: string | null
					/** 🚧 The genre's autoConvert moved this session's rules as it opened (🚧 M0 L4); on that one reply only. */
					rulesetConverted?: { from: string; to: string }
					/**
					 * 🚧 Every run in progress, from the run registry, each as
					 * its current frame with `mayStop` for the asker; first
					 * page only; absent when none.
					 */
					runsInProgress?: Array<Sockets.Sessions.RunStatus.Response>
					/**
					 * The requested session id — present on a not-found reply so
					 * the interest scope can still be derived.
					 *
					 * A reply with `session: null` has no `session.id` for
					 * `SCOPED_EVENTS` to read, so without this the payload would
					 * carry no scope and only a bare `sessions:get` key — one that
					 * matches every other session's reply as well — could receive
					 * it. Absent on a successful reply, where the id is on the
					 * session.
					 */
					sessionId?: number
				}
			}
			/**
			 * 🚧 The member push (pr-6): the session as `sessions:get` carries
			 * it, sent to every member after a change none of them asked for
			 * (a member added, a seat renamed, Back, Forward). Never a reply and
			 * never paginated: a page merges it and keeps its own pages.
			 */
			namespace Refresh {
				interface Params {}
				/**
				 * Carries `session` (never null), `messages` and `coversFromId` —
				 * never `pagination`, `beforeId` or `userDraft` (B §B-1).
				 */
				interface Response extends Get.Response {
					/**
					 * 🚧 pr-6 (B §B-1): the push holds EVERY live row the member
					 * reads with id ≥ this — the session's newest live rows across
					 * every lane, narrowed to the member's. A page row with id ≥ it
					 * that the push lacks was taken back or deleted. Null = the
					 * session has no live row. Always sent; optional on the type only
					 * so a fixture may leave it out (read `?? null`).
					 */
					coversFromId?: number | null
				}
			}
			namespace SaveDraft {
				interface Params {
					sessionId: number
					content: string
				}
				interface Response {
					success: boolean
				}
			}
			namespace Create {
				interface Params {
					// "sessions:create" always derives userId from the authenticated
					// socket and computes isGroup from characterIds.length itself
					// (see sessionsCreateHandler in sessions.ts) — the client must not,
					// and structurally can't reliably, supply either.
					session: Omit<InsertSession, "userId" | "isGroup"> & {
						/**
						 * The swaps to seat the session with (R40) — each a
						 * definition the named node offers, written as the
						 * session's rebind after the row exists. Absent: the
						 * preset's `defaults.swaps`; none: every node's pin.
						 */
						swaps?: import("@serene-pub/sdk").StoredSwapContribution[]
					}
					characterIds: number[]
					/**
					 * 🚧 Card-less cast members of this session's lorebook to seat as characters (plan §34.2); the server checks each lives in the session's books.
					 */
					castMemberIds?: number[]
					personaIds: number[]
					characterPositions: Record<number, number>
					tags?: string[]
					/**
					 * 🚧 Start from a starter lorebook (PLAN-lorebook-kinds ruling 8):
					 * the kit is copied into the session's own notes and the
					 * session plays its Rules; nothing appears in Lorebooks
					 * until **Create lorebook from session**. Refused beside
					 * `session.lorebookId`.
					 */
					starterKit?: StarterKits.Ref
					/**
					 * 🚧 Whether the session's own new notes keep a timeline: the
					 * start form's **Keep a timeline** switch. Honoured only when
					 * the session gets its own new notes (no `session.lorebookId`,
					 * no `starterKit`); ignored otherwise. A genre that requires a
					 * timeline (or does not resolve) wins over `false`, silently,
					 * as a locked How strict does. Absent: `timelineDefaultFor`.
					 * With the notes' timeline resolved off, a `storyClock*` in
					 * `session` is ignored.
					 */
					notesTimeline?: boolean
					/** 🚧 How it starts (F5); absent is 'new'. */
					mode?: import("@serene-pub/sdk").SessionCreationMode
					/** The session it follows or branches — required for 'next-chapter' and 'branch'. */
					from?: number
					/**
					 * 🚧 (M2c) Started from an extension's launcher: the server judges
					 * the extension's grant, that the genre is its own and that the
					 * prefilled genre fields are declared, before running today's path.
					 */
					fromApplet?: { pluginId: string }
				}
				interface Response {
					session?: SelectSession
					/**
					 * Swaps the session could not be seated with (A8): each
					 * named with the setter's sentence. The session starts on
					 * those nodes' pins; nothing else about the create failed.
					 */
					refusedSwaps?: Array<{
						spec: string
						node: string
						definition: string
						reason: string
					}>
					/**
					 * A refusal, in a sentence the person can act on — the
					 * genre's shape not met, a genre this build does not
					 * register. Emitted on `sessions:create:error` and
					 * returned as the ack, like `connections:scripts`;
					 * never beside `session`.
					 */
					error?: string
				}
			}
			/**
			 * The mode picker's data (19 §2): every session mode this build
			 * registers, shape included so the form can gate its capability
			 * sections before anything is created.
			 */
			/**
			 * Upgrade a session's mode along its own type (19 §6, ruled): there
			 * is no mid-session mode swap — a session keeps its mode for life, and
			 * the mode evolves as the same bare input type at a higher
			 * version. The target's shape is still validated; refusals are
			 * sentences.
			 */
			namespace UpgradeGenre {
				interface Params {
					sessionId: number
					/** The target pin — same bare type, higher version. */
					genreId: string
				}
				interface Response {
					sessionId: number
					genreId: string
					error?: string
				}
			}
			/**
			 * 🚧 Move a session's rules to the published version of their
			 * ruleset (M0, lane T4). Owner-only; a refusal is `error`.
			 */
			namespace ConvertRuleset {
				interface Params {
					id: number
					/** The ruleset version to move to (semver) — the document's published one. */
					to: string
				}
				interface Response {
					id: number
					rulesetVersion?: string
					error?: string
				}
			}
			/**
			 * The rebinding seams (19 §3, §5). Bindings select among the
			 * eligible — never contain; clearing is reset-is-delete.
			 */
			namespace Bindings {
				/**
				 * Which specs serve a **subject** for this session's genre, and
				 * the pick (plans/31 V2). A subject is an action's identity
				 * `<spec slug>#<key>` — whose only candidate is its declarer —
				 * or a core event id `core:event/…@1`, whose candidates are the
				 * bucket a preset or a session binding selects among.
				 */
				namespace Candidates {
					interface Params {
						sessionId: number
						subject: string
					}
					interface Response {
						sessionId: number
						subject: string
						/** Every eligible spec slug. */
						candidates: string[]
						/** What resolution currently lands on, scope included. */
						resolved: string | null
					}
				}
				/**
				 * Bind a subject at session scope (owner) or instance scope
				 * (admin). The event name keeps its word; the field is the
				 * subject (plans/31 V2 retired `function`).
				 */
				namespace BindFunction {
					interface Params {
						sessionId: number
						subject: string
						/** null clears the binding — inherit again. */
						specSlug: string | null
						/** Default 'session'. 'pub' requires admin. */
						scope?: "session" | "pub"
						/**
						 * The session's **enabled-when override** for this
						 * action (plans/29 R-15; U5e): a predicate or a list
						 * of them — `{ on, equals | truthy, reason }` over the
						 * session's published values — that replaces the
						 * action's own and the genre's default while set.
						 * `null` clears it; absent leaves it as it is. Session
						 * scope only, only for an action subject, and only with
						 * a `specSlug` (the override rides the binding row).
						 * Validated with the SDK's findings; a fault is the
						 * `error`.
						 */
						enabledWhen?:
							| Record<string, unknown>
							| Record<string, unknown>[]
							| null
					}
					interface Response {
						sessionId: number
						subject: string
						error?: string
					}
				}
				/**
				 * What one exposed node may be swapped to (PLAN-turn-order
				 * §4.7) — the generic replacement for the next-speaker pair.
				 *
				 * A spec marks a node `expose: { session: true }` (§4.11) and
				 * this answers what that node may become for this session.
				 * The Turn order control is the first caller: the turn-order
				 * spec's `strategy` node, whose options are the genre's
				 * declared list rather than a shape match.
				 */
				namespace NodeSwapOptions {
					interface Params {
						sessionId: number
						/** The spec the node belongs to. */
						spec: string
						nodeKey: string
					}
					interface Response {
						sessionId: number
						spec: string
						nodeKey: string
						options: { definitionId: string; name: string }[]
						/** The session's rebind, or null when it inherits. */
						selected: string | null
						/** The node's own pin — what `selected: null` means. */
						default: string | null
					}
				}
				/** The session form's pipeline cards (PLAN-turn-order §4.11). */
				namespace PipelineCards {
					interface Params {
						sessionId: number
					}
					interface Card {
						spec: string
						specName: string
						nodeKey: string
						options: { definitionId: string; name: string }[]
						/** The session's rebind, or null when it inherits `default`. */
						selected: string | null
						/** The node's own pin. */
						default: string | null
					}
					interface Response {
						sessionId: number
						cards: Card[]
					}
				}
				namespace SetNodeRebind {
					interface Params {
						sessionId: number
						spec: string
						nodeKey: string
						/** A definition from the offered list, or null to inherit. */
						definitionId: string | null
					}
					interface Response {
						sessionId: number
						spec: string
						nodeKey: string
						definitionId?: string | null
						error?: string
					}
				}
				/**
				 * 🚧 The session's **step settings** (PROPOSAL-live-scenes §15
				 * G11): the parameters of every step the pipelines this session
				 * runs put in session settings (`expose.session`) that are story
				 * settings — the reply tick's amount and unit, the sprite
				 * picker's choices. Never a step that runs on a model, and never
				 * a connection, model, sampling, loadout, prompt, template or
				 * script field (`server/sessions/stepSettings.ts`). The owner's
				 * alone: anyone else is answered with none.
				 */
				namespace StepSettings {
					interface Params {
						sessionId: number
					}
					interface Field {
						/** The parameter's name on its step (`by`, `unit`, `enabled`). */
						path: string
						label: string
						description?: string
						control: "integer" | "number" | "boolean" | "enum" | "string"
						min?: number
						max?: number
						/** An enum's choices, in order. */
						members?: { key: string; label: string; description?: string }[]
						/** What the session runs with now. */
						value: unknown
						/** What it runs with when the session sets nothing: its configuration's, else the step's own. */
						inherited: unknown
						/** Where `value` came from. */
						source: "session" | "config" | "author"
					}
					interface Step {
						spec: string
						specName: string
						nodeKey: string
						/** The step's definition (`core:task/clock-step@1`): where the form draws it. */
						definitionId: string
						/** The step's label (`expose.label`), else its definition's name. */
						heading: string
						fields: Field[]
					}
					interface Response {
						sessionId: number
						steps: Step[]
					}
				}
				/**
				 * 🚧 Set one step setting at session scope (§15 G11); `value:
				 * null` — or the value it inherits — clears it back. Applies at
				 * once. Answered with the session's step settings, as read after.
				 */
				namespace SetStepSetting {
					interface Params {
						sessionId: number
						spec: string
						nodeKey: string
						path: string
						value: unknown
						/** Echoed on the reply, so the asker settles its own. */
						requestId?: string
					}
					interface Response {
						sessionId: number
						requestId?: string
						spec: string
						nodeKey: string
						path: string
						steps?: StepSettings.Step[]
						error?: string
					}
				}
			}
			/**
			 * The account-visibility view (design §4): from one participant's
			 * seat, what of *their own* data this session exposes to everyone
			 * else in it. A character/persona/lorebook a person owns becomes
			 * viewable by every other participant — and readable by the
			 * pipelines that build this session's prompts — the moment it is
			 * bound in (mirrors `canViewCharacter`). This is the
			 * inverse of that access check, surfaced so a guest can see the
			 * consequence of their contributions before making them. The seam
			 * plugin events will plug into once account-affecting permissions
			 * exist; it stands on its own transparency value now.
			 */
			namespace AccountVisibility {
				interface Params {
					sessionId: number
				}
				interface ExposedEntity {
					id: number
					name: string
				}
				interface Viewer {
					userId: number
					username: string
					role: "owner" | "guest"
				}
				interface Response {
					sessionId: number
					/** The viewer's own relationship to the session. */
					isOwner: boolean
					isGuest: boolean
					/** Everyone else who can see the exposed entities below. */
					viewers: Viewer[]
					/** The viewer's own data this session exposes, by kind. */
					exposed: {
						characters: ExposedEntity[]
						personas: ExposedEntity[]
						lorebooks: ExposedEntity[]
					}
					error?: string
				}
			}
			/**
			 * Fire a contributed function on a session (19 §4): the generic half
			 * of the trigger surface. `respond` and `narrate` keep their
			 * dedicated events (message lifecycle, streaming, instructions);
			 * everything an extension contributes routes here — the function
			 * resolves to its serving spec (§3) and the spec runs.
			 */
			namespace FireAction {
				interface Params {
					sessionId: number
					/**
					 * Which declaration was pressed — its identity `<spec
					 * slug>#<key>` (U5c review, W1; the one key since plans/31
					 * V2). The server checks THAT action's audience and
					 * enablement and runs THAT spec. The client sends it from
					 * every surface that has a declaration in hand: chips, the
					 * More menu, the palette, a message's menu, a frame's
					 * `invoke`. One of `action` and `key` is required.
					 */
					action?: string
					/**
					 * ⏳ A bare action **key**, for a press that has no
					 * declaration to name: a block stored before identities,
					 * a frame's bare `{ t: 'action', fn }`. The server resolves
					 * it to the genre's sole declarer of that key and refuses
					 * it — naming the identities — when several declare it.
					 * One release.
					 */
					key?: string
					/**
					 * ⚠ No `channel`. Audience is channel-free and the fire
					 * never consults the listing (W2), so a channel on the
					 * press would be accepted and unread — a field that
					 * means nothing is a field somebody will one day trust.
					 * The listing (`sessions:actions`) is where a channel is
					 * asked about.
					 */
					/**
					 * The message a `venue: 'message'` trigger was pressed on
					 * (19 §4). Verified to belong to the session, then rides
					 * the run's input as `messageId` — the id-from-outside
					 * shape 13 §10b types as `row-ids@1`. Absent for composer
					 * (`venue: 'composer'`) triggers, which have no subject.
					 */
					messageId?: number
					/**
					 * A block action's entered values (20 §6) — a form's
					 * fields, a choice's context. Rides the run's input as
					 * `payload`, shaped by the winning spec's input contract.
					 */
					payload?: Record<string, unknown>
					/**
					 * The **form** this press answers (R-15 *Forms*; U5d): the
					 * block's id within `messageId`, as the host stamped it at
					 * the write. Named, the server reads the block off the row
					 * — its function, its identity, its addressee — and holds
					 * the press to the addressee: the person portraying them
					 * may answer, nobody else. A `choices` press carries the
					 * option's key as `payload.choice`. Absent on every press
					 * that is not a form's.
					 */
					blockId?: string
					/**
					 * The text the press collected (lair pass R3) — typed in
					 * the collect modal, or (S2) a slash argument; never read
					 * off the composer's draft. The server hands it, trimmed,
					 * to the run's `input.text` for an action declaring
					 * `collects.text` only — from any venue, a form's option
					 * included — and refuses a `required` one pressed with
					 * none.
					 */
					text?: string
					/**
					 * The cast members the press collected (lair pass R3):
					 * `character:<id>` references, for an action declaring
					 * `collects.recipients`. Each must be seated and enabled in
					 * this session, none twice, within the declared `min` and
					 * `max`; the run receives them as `input.recipients`.
					 * Ignored for an action that collects none.
					 */
					recipients?: string[]
					/**
					 * 🚧 The clock step the press collected (live scenes §6):
					 * `{ by, unit }` from the collect modal's stepper — `by` a
					 * whole number other than zero (back is negative), `unit`
					 * one of the story-time units — for an action declaring
					 * `collects.clockStep`; the run receives it as
					 * `input.clockStep`. Ignored for an action that collects
					 * none.
					 */
					clockStep?: { by: number; unit: string }
					/**
					 * Names the run, so it can be cancelled and its progress
					 * keyed.
					 *
					 * Supplied by the CLIENT so that Cancel works during the
					 * window between pressing the button and the first progress
					 * event — which is exactly when somebody realises the prompt
					 * was wrong. Server-generated when absent.
					 */
					runId?: string
				}
				interface Response {
					sessionId: number
					/** The identity that was fired, once resolved; the bare `key` it was sent with until then. */
					action: string
					success?: boolean
					error?: string
					/**
					 * Beside `error`: the run that failed, when one ran. Its
					 * terminal `pipelines:progress` frame carried the same
					 * sentence, so the session's progress card has already said it
					 * (with Inspect for an administrator), and the page toasts
					 * only an `error` no card is showing: a press refused
					 * before any run started has no `runId` (PLAN-less-confusing
					 * D4, 2026-10-11).
					 *
					 * 🚧 M2a a6 (2026-10-31): on every answer a run stands behind —
					 * a success too — so the asker can match the run's
					 * `sessions:runEnded` and a frame can be answered with it.
					 */
					runId?: string
					/**
					 * 🚧 M2a a6: the pressed run HALTED — a step stopped it on
					 * purpose (a refusal, nothing to write), as distinct from
					 * an error (`error` alone) or a stop (`cancelled`). `reason`
					 * is the run's own sentence, the one `error` carries beside it.
					 */
					halted?: true
					/** 🚧 M2a a6: why the run halted (with `halted`) — the sentence its terminal frame showed. */
					reason?: string
					/**
					 * 🚧 M2a a6: the `runId` this press's params named, echoed on
					 * EVERY answer to it — a refusal before any run, a Stop, a
					 * park and a success alike — so the asker matches its own
					 * press exactly, even with two presses of one action in
					 * flight. Absent when the press named none. ⚠ Not `runId`,
					 * which says a run stood behind the answer (a refusal before
					 * any run has none, and the page toasts only those).
					 */
					askedRunId?: string
					/**
					 * The run was stopped on request rather than failing.
					 *
					 * A third outcome beside `success` and `error`, not a
					 * politer error: somebody pressing Cancel is a deliberate
					 * act, and a consumer that has to tell "it broke" from
					 * "they stopped it" — a retry prompt, an activity card, a
					 * receipt view — must not do it by reading the sentence.
					 * The same flat flag `ImagesGenerateResponse` and
					 * `RunProgress` already carry, for the same reason and
					 * with the same meaning.
					 *
					 * ⚠ Set from the run handle's abort, NOT from the
					 * receipt's outcome. A node that throws on abort ends the
					 * run as `err` before the executor next polls its cancel
					 * hook, so the receipt does not always know it was
					 * cancelled; the registry, which recorded the actor before
					 * it aborted, always does. Which is why no `error` rides
					 * along here: the sentence would describe a failure that
					 * the abort caused, and every consumer that checks `error`
					 * first would render the cancel as a failure again.
					 */
					cancelled?: boolean
					/**
					 * Who stopped it: `user:<id>`, `system:superseded` (the
					 * client re-sent the same run id), `system:reset`. The
					 * registry's own vocabulary, and the same value the SDK
					 * stamps on `Receipt.cancelledBy`.
					 *
					 * On the wire whether or not anything renders it, because
					 * these are three different events — a supersede is
					 * bookkeeping nobody asked for, a person's cancel is an
					 * act — and a consumer cannot recover an actor that was
					 * thrown away here.
					 */
					cancelledBy?: string
					/**
					 * A run in the tree this press started is waiting at a
					 * review gate (U5d review, R-b). Alone, the pressed run
					 * itself parked: nothing has landed, the owner has the
					 * card (`pipelines:reviewRequested`), and how it ends
					 * arrives as a later push of this same event — `success`,
					 * `error` or `cancelled` — with its terminal
					 * `pipelines:progress` frame. Beside `success`, the
					 * pressed run finished and a run dispatched under it is
					 * the one waiting. Either way the ack, and the session's
					 * trigger lock, are released now rather than when the
					 * owner decides.
					 */
					parked?: boolean
				}
			}
			/**
			 * The contributed trigger set for a session's mode (19 §4): what
			 * the session view renders beside the intrinsic composer. Presence
			 * is data — retiring the contributing spec removes the button.
			 */
			/**
			 * The session's frame surfaces (20 §12): a mode-declared
			 * session-view that replaces core's log, and any enabled plugin's
			 * declared panels. Frames are opaque-origin sandboxes fed over a
			 * MessageChannel — the src is the plugin-ui route, CSP composed
			 * from the plugin's grants.
			 */
			/**
			 * The pipelines involved in a session (respond + enabled
			 * contributed functions), for grouping the chat's settings by
			 * pipeline. Each is a spec slug the config panel renders at
			 * session scope.
			 */
			namespace Pipelines {
				interface Params {
					sessionId: number
				}
				interface Pipeline {
					slug: string
					label: string
					/**
					 * Set on the session's creation pipeline only: `creating`
					 * while its create run is under way, `created` after —
					 * when its card is collapsed and read-only.
					 */
					creation?: "creating" | "created"
				}
				interface Response {
					sessionId: number
					pipelines: Pipeline[]
					/**
					 * Slots the session's preset binds to something that no
					 * longer answers, so the list above names the genre's
					 * default instead (ruled 2026-09-10).
					 *
					 * On the wire rather than left to the reader to notice:
					 * the list is a list of slugs, and a slug that is not the
					 * one the preset promises is indistinguishable from one
					 * that is unless the substitution is stated.
					 */
					presetFallbacks?: SessionAdmin.StaleBinding[]
				}
			}
			/**
			 * Whether this session is running what its preset says (ruled
			 * 2026-09-10) — the banner's one read.
			 *
			 * Its own verb rather than a field on `sessions:get`: the answer
			 * costs a resolution per bound event, and the session payload is
			 * fetched on every page and every message. Asked once, where the
			 * banner is.
			 */
			/**
			 * 🚧 The session's **settings form, derived** (PLAN-layering A9,
			 * A10, R1, R32, R36, R37; lane 5b, 2026-10-20) — never declared
			 * twice: the genre's fields (and the rules the session plays, fixed
			 * at start), the settings of every pipeline its registrations run
			 * (`registrationKey · step · slot · path`, A9 — a preset swap leaves
			 * the values of a pipeline it stops running dormant, never deleted),
			 * and each routine's mode, cadence options, Allow stacking and caps.
			 *
			 * Each value is resolved by one cascade — the declaration (a
			 * pipeline's declared defaults: `author`) < the genre's defaults <
			 * the preset < the session — in which any layer may lock a setting
			 * for the layers below it. Who sees what (R1): the session's
			 * **owner** sees a setting whose `reach` is `owner` and that nothing
			 * locked (fixed-at-start ones read-only); an **administrator** — in
			 * their own session — sees every one, locked and fixed ones
			 * read-only; anyone else (a guest) is answered with no groups and an
			 * `error`. Model plumbing (connection, sampling, loadout, prompts,
			 * templates) is never in it. Routines (R36, R37): anyone with access
			 * to the settings picks Off / Review / Full; only an administrator
			 * changes a cadence's options, Allow stacking and the cron caps.
			 */
			namespace SettingsForm {
				interface Params {
					sessionId: number
				}
				/** Where a setting lives — what `sessions:updateSetting` names. */
				type Address =
					| { kind: "genre"; key: string }
					| {
							kind: "pipeline"
							/** The registration the values are stored under (the first, when a pipeline is registered on several triggers — a write sets them all). */
							registrationKey: string
							nodeKey: string
							slot: string
							path: string
					  }
					| {
							kind: "routine"
							registrationKey: string
							/** `mode`, `cadence` (🚧 R52: after each turn ⇄ after each round, the owner's), `allowStacking`, `idleTimeoutMinutes`, `maxRunsInRow`, or `cadence.<option>`. */
							field: string
					  }
					/** 🚧 The session's **turn order option** (`sessions.turn_order_option`): which option on Turn order asked runs. Offered only when the session has more than one. */
					| { kind: "turnOrderOption" }
					| {
							kind: "routineGroup"
							/** The routine group's key. */
							groupKey: string
							/** `cadence` (after each turn ⇄ after each round, the owner's), `cadence.<option>`, `allowStacking`, `idleTimeoutMinutes`, `maxRunsInRow`, or `run`. */
							field: string
					  }
					/** 🚧 Keep running while nobody is playing (`sessions.idle_run_minutes`): `on`, or `minutes`. */
					| { kind: "idleRun"; field: "on" | "minutes" }
				/** The layer a value came from, top (the declaration) to bottom (the session). */
				type Layer = "declaration" | "author" | "genre" | "preset" | "session"
				interface Field {
					/** Stable for the address; a client keys its controls on it. */
					id: string
					address: Address
					label: string
					description?: string
					/** 🚧 The heading the declaration files it under inside its group (`FieldDecl.group`); absent draws it first, under no heading. */
					group?: string
					control: "integer" | "number" | "boolean" | "enum" | "string" | "text" | "list" | "json"
					min?: number
					max?: number
					/** A `json` field type's runtime byte cap (`jsonFieldByteCap`, never the raw declaration). */
					maxBytes?: number
					/** A `json` field type's JSON Schema subset, when declared. */
					jsonSchema?: Record<string, unknown>
					/**
					 * An enum's choices, in order. `group` is the heading a choice is listed
					 * under (absent: first, under no heading); the choices of one group are
					 * contiguous. `groupKey` keeps two groups with the same heading apart
					 * (absent: the heading is the group); it is never shown.
					 */
					members?: { key: string; label: string; description?: string; group?: string; groupKey?: string }[]
					/** What the session runs with now. */
					value: unknown
					/** What it runs with when the session sets nothing — a reset returns here. */
					inherited: unknown
					source: Layer
					/** The layer that locked it; nothing below may change it. */
					lockedAt?: Layer
					/** How far it may ever reach: the session's owner, or administrators only. */
					reach: "owner" | "admin"
					/** Fixed at start (R32): resolved when the session was created, read-only for everyone since. */
					fixed?: true
					/** Folded under "Advanced" until opened. */
					advanced?: true
					/** The field's declared `showIf` is not met by the values as stored; the client draws it only while the values as drawn meet it; a write to it is refused. */
					showIfUnmet?: true
					/** Whether the asker may change it here. */
					editable: boolean
					/** Why not, in a sentence — present when `editable` is false. */
					readOnlyReason?: string
				}
				interface Routine {
					registrationKey: string
					pipeline: string
					label: string
					/** 🚧 What it does, in a sentence — its pipeline's first declared step purpose (lane 7). */
					purpose?: string
					cadence: { id: string; name: string; options: Record<string, unknown> }
					/** Off · Review · Full (R37). */
					mode: "off" | "review" | "full"
					/** 🚧 The declared routine group it runs in (its key); absent: a routine in no group. */
					group?: string
					/** Mode for everyone with access; cadence options, Allow stacking and caps for administrators (R36). A routine in a declared group carries its mode only. */
					fields: Field[]
				}
				/** 🚧 A declared routine group as its row draws it. */
				interface RoutineGroup {
					key: string
					label: string
					cadence: { id: string; name: string; options: Record<string, unknown> }
					run: "sequential" | "parallel"
					/** What belongs to the group: When it runs for anyone with the settings; cadence options, Allow stacking, the run limit (system clock only) and Run its routines for administrators. */
					fields: Field[]
				}
				interface Group {
					/** `genre` — its fields; `registration` — one pipeline's settings; `routines` — every routine. */
					kind: "genre" | "registration" | "routines"
					/** `genre`, the pipeline's spec slug, or `routines`. */
					id: string
					heading: string
					description?: string
					/** A registration group: the pipeline, and every registration its values are written under. */
					pipeline?: string
					registrationKeys?: string[]
					/** What it runs on: event ids, action identities, cadence ids. */
					triggers?: string[]
					fields: Field[]
					routines?: Routine[]
					/** 🚧 `routines`: the declared routine groups that have a routine that is not Off. */
					routineGroups?: RoutineGroup[]
				}
				/**
				 * 🚧 One seated envoy's Read aloud settings (speech follow-ups
				 * B6): the keyed family `speechEnvoy*:<slug>` drawn as two
				 * fields the asker may change, written through
				 * `sessions:updateSetting` like any genre field.
				 */
				interface SpeechEnvoy {
					slug: string
					name: string
					/** The envoy's declared face (an http(s) or data:image URL), when it has one. */
					avatar?: string
					voice: Field
					narrationVoice: Field
					/** What this envoy gets while `voice` is blank (read-only; from the resolver). */
					fallback: SpeechFallback
				}
				/** What a speaker with no voice of its own gets. */
				interface SpeechFallback {
					kind: "other-speakers" | "auto" | "narrator"
					voiceName: string | null
					reason?: "avoids-narrator" | "shared"
				}
				interface Response {
					sessionId: number
					/** Who the form was derived for. Absent with `error`. */
					viewer?: "owner" | "admin"
					groups: Group[]
					/** 🚧 The Read aloud card's Envoy voices: the genre's seated envoys; absent when none or the asker may not change voices. */
					speechEnvoys?: SpeechEnvoy[]
					/**
					 * The voice the narrator gets while the session's override is blank
					 * (the speaking loadout's voice, else its first entry; null when none).
					 * Present whenever the narrator voice field is shown. `loadoutName`
					 * only for administrators.
					 */
					speechNarrator?: { voiceName: string | null; loadoutName?: string }
					/** 🚧 The sentence the Read aloud card shows when replies are not read aloud by themselves in this session. */
					readAloudAbsent?: string
					error?: string
				}
			}
			/**
			 * 🚧 Change one setting of the session's derived form — validated
			 * through the same cascade (lock, reach, fixed at start, the
			 * asker's role, the routine rules of R36/R37); writes the session
			 * layer. `value: null`, or the value it inherits, resets it.
			 * Answered with the form as it stands after.
			 */
			namespace UpdateSetting {
				interface Params {
					sessionId: number
					address: SettingsForm.Address
					value: unknown
					/** Echoed on the reply, so the asker settles its own. */
					requestId?: string
				}
				interface Response {
					sessionId: number
					requestId?: string
					address: SettingsForm.Address
					form?: SettingsForm.Response
					error?: string
				}
			}
			/**
			 * 🚧 **Run now** (R39; PLAN-layering lane 6, 2026-10-20): the
			 * session's owner fires one of its routines by hand — one that is
			 * not Off — from the composer's Routines sub-menu. It counts as an
			 * interaction, waits in its session for a running action or event
			 * like any routine (R13), and Allow stacking still holds. Answered
			 * `queued`, or with a sentence why not.
			 */
			namespace RunRoutine {
				interface Params {
					sessionId: number
					registrationKey: string
					requestId?: string
				}
				interface Response {
					sessionId: number
					registrationKey: string
					requestId?: string
					queued?: boolean
					error?: string
				}
			}
			/**
			 * 🚧 The session's **routines** as they stand (lane 6) — for the
			 * composer's Routines sub-menu and the settings rows: each one's
			 * cadence, mode, whether it is waiting or running, why it is
			 * paused (a cron cap, R11; or, on the system clock, the app
			 * restarted and nobody has played since, R21), what it needs
			 * (a model it lacks, R56), and whether the viewer may Run it now.
			 * Anyone with access to the session reads it.
			 */
			namespace Routines {
				interface Params {
					sessionId: number
				}
				interface Routine {
					registrationKey: string
					pipeline: string
					name: string
					cadence: { id: string; name: string; options: Record<string, unknown> }
					clock?: "system" | "story"
					mode: "off" | "review" | "full"
					allowStacking: boolean
					/** How many of its firings wait in the session's routine queue. */
					waiting: number
					running: boolean
					paused?: string
					needs?: string
					runNow: boolean
				}
				interface Response {
					sessionId: number
					routines: Routine[]
					error?: string
				}
			}
			/**
			 * 🚧 **"While you were away"** (A7, R23; lane 6) — the session's
			 * recent routine runs, newest first: what ran and wrote (its
			 * artifacts), what was skipped or paused, and why. `since`
			 * (epoch ms) narrows it; `lastInteractionAt` says when a person
			 * last played, for the widget to split "while you were away".
			 * Anyone with access to the session reads it.
			 */
			namespace RoutineLog {
				interface Params {
					sessionId: number
					since?: number
					limit?: number
				}
				interface Entry {
					runId: string
					registrationKey: string
					pipeline: string
					name: string
					kind: SdkRoutineLogEntryV1["kind"]
					reason?: string
					startedAt: number
					endedAt: number
					wrote: Array<{ kind: string; entityId: number; action: string }>
					runNow?: boolean
				}
				interface Response {
					sessionId: number
					lastInteractionAt: number | null
					entries: Entry[]
					error?: string
				}
			}
			/**
			 * 🚧 **The condition picker's properties** (A5; lane 7): what
			 * `sessionOf(genre)` derives — each a name, its stored path, its type
			 * and an enum's members — for an administrator writing a
			 * registration's `when`. No free-text paths anywhere. Admin only.
			 */
			namespace ConditionProps {
				interface Params {
					genreId: string
				}
				interface Prop {
					/** Where it sits in the derived view: `world.weather`, `cast.any.hp`, `fields.tone`. */
					name: string
					/** The stored form — what a condition's `on` holds. */
					path: string
					type: "boolean" | "number" | "string" | "enum" | "unknown"
					members?: string[]
				}
				interface Response {
					genreId: string
					props: Prop[]
					error?: string
				}
			}
			/** 🚧 Switch a session to another of its genre's session presets, or back to its own (2026-10-19). */
			namespace SetSessionPreset {
				interface Params {
					sessionId: number
					presetId: number
				}
				interface Response {
					sessionId: number
					presetId?: number
					presetName?: string
					error?: string
				}
			}
			namespace PresetStatus {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					/** The preset the session was born on, or null. */
					presetId: number | null
					presetName: string | null
					/** Empty when every bound slot resolves. */
					stale: SessionAdmin.StaleBinding[]
				}
			}
			namespace View {
				interface Frame {
					pluginId: string
					src: string
					title?: string
					/**
					 * 🚧 (m3-core) Present exactly when the genre is an applet genre whose
					 * frame `appletMount` mounts: the plugin's effective applet keys and
					 * storage keys, the launcher's grants (one source). The page adds them
					 * to the session's own; not a frame's whole grant list.
					 */
					appletGrants?: string[]
				}
				/**
				 * A mode-declared panel (21) as it crosses the wire: the SDK
				 * `WidgetDecl`'s own fields, PICKED rather than retyped (C2), so
				 * a field added to the declaration flows here without a second
				 * edit — plus what only the transport carries: the title
				 * resolved to text, the resolved surface and `src` of its
				 * component's module (absent → the component is missing and the
				 * client shows a placeholder, never an error), its grants, and
				 * its settings schema as JSON.
				 *
				 * Picked: `id`, `icon`, `role` (`primary` | `secondary`),
				 * `channels`, `reads` (the base sections it reads, R75; absent =
				 * all of them), `layout` (the packing hints) and `maxInstances`
				 * (how many instances one layout may place; absent = no cap —
				 * the Add menu turns the widget away at the cap, and a layout
				 * placing more draws the first ones, brief 7b). Not
				 * `defaultActive`: whether a widget starts on is the layout's
				 * (it is on when the session's layout draws it).
				 */
				interface ModePanel
					extends Pick<
						import("@serene-pub/sdk").WidgetDecl,
						"id" | "icon" | "role" | "channels" | "reads" | "layout" | "maxInstances"
					> {
					/** The declared title (a string or a locale map, R-20), resolved for the viewer. */
					title: string
					surface: import("@serene-pub/sdk").WidgetSurface
					/**
					 * Resolved URL: the remote component's module
					 * (`/plugin-ui/<owner>/<entry>`, run in the UI worker).
					 */
					src?: string
					/**
					 * The scoped data a remote may read — what it declared
					 * (`WidgetDecl.scopes`) that an admin granted its plugin
					 * (`widget:<scope>`); core's own widget holds every scope
					 * it declares. Bare scopes, from the SDK's one table.
					 * Absent = none.
					 */
					grants?: import("@serene-pub/sdk").WidgetSectionScope[]
					/**
					 * Per-instance settings this panel offers, in the SDK's
					 * `FieldDecl` language (`WidgetDecl.settings`), as JSON. The
					 * settings panel renders exactly what is declared here; core
					 * adds `title` and `lane` to every widget.
					 */
					settings?: Record<string, unknown>
				}
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					/** Present when the mode declares a custom session view. */
					sessionView?: Frame
					/** The mode's declared surface-grid panels (21). */
					modePanels: ModePanel[]
					/**
					 * The widgets this session's genre withholds (R71), by the id
					 * the page knows them by — core's included, so the page drops
					 * them from its own list too. Absent when it omits none.
					 */
					omitWidgets?: string[]
					/**
					 * The viewer's language code (`en`, `fr`, …) — every widget's
					 * envelope `locale.v1`, so a widget renders a locale map in
					 * the language the rest of the page speaks. Absent without
					 * access.
					 */
					language?: string
					/**
					 * The session's channels (20 §7), `main` first.
					 *
					 * `main` is implicit and always present; the rest are what
					 * the genre declares. This is the read side of the fact a
					 * message carries in `channel` — a panel's `channels` says
					 * which lanes it subscribes to, and this says which lanes
					 * there are to subscribe to.
					 */
					channels: string[]
					/**
					 * What the channels are CALLED, by slug, in the viewer's
					 * language (`ChannelDecl.label`; lair re-plan S1): the
					 * Lair's `sanctum` is _Sanctum_. Only channels that
					 * declare a label; absent when none does.
					 */
					channelLabels?: Record<string, string>
					/**
					 * What the channels ARE, by slug (`ChannelDecl.role`,
					 * PLAN-core-widgets §3.7): `{ manuscript: 'folio' }` for
					 * the Writing Room. Only channels that declare a role;
					 * absent when none does. The conversation dossier's
					 * `composer.channelRoles`.
					 */
					channelRoles?: Record<string, "conversation" | "folio">
					/**
					 * Why `extend` is unavailable on this session's messages,
					 * or absent when it is available.
					 *
					 * Session-level, and on THIS payload rather than on each
					 * message, because both halves of the answer are: the
					 * genre's declared `messageVerbs`, which this handler
					 * already reads, and the connection the session's replies
					 * resolve to. A per-message field would be the same string
					 * repeated once per row, and a lookup per message would be
					 * a round trip per row.
					 *
					 * The client renders it as the DISABLED Extend button's
					 * title rather than hiding the button: a control that
					 * vanishes teaches nothing, and this sentence names the
					 * switch to change and where it lives. The server refuses
					 * the verb regardless — see `extendVerbRefusal` — so this
					 * is an affordance, never the enforcement, and a stale one
					 * (an admin repointing the default mid-session) costs a
					 * refusal message rather than a wrong generation.
					 */
					extendRefusal?: string
					/**
					 * Which forbiddable message verbs this session's genre
					 * offers (20 §4; R-15, 2026-09-16): the genre-declared
					 * content actions (`retry`, `extend`, `stepBack`) and the
					 * opt-in built-ins (`delete`, `hide`, `swipe`). The floors
					 * — stop, branch, edit — are not here because nothing can
					 * take them away: a control for one is always present.
					 * Absent (no access, or an older server) reads as all on.
					 *
					 * An affordance, like `extendRefusal`: a forbidden
					 * built-in's control is ABSENT client-side, and the
					 * handler refuses the verb regardless.
					 */
					messageVerbs?: {
						retry: boolean
						extend: boolean
						stepBack: boolean
						delete: boolean
						hide: boolean
						swipe: boolean
					}
					/**
					 * What this session may write beyond messages (R-B,
					 * 2026-09-17): whether its own machinery may add lore
					 * entries to the attached lorebook, and whether it may
					 * open scenes. Absent (no access, or an older server)
					 * reads as both on — the standard chat's posture.
					 *
					 * An affordance, like `messageVerbs`: a forbidden write's
					 * control is ABSENT client-side, and the write sites
					 * refuse regardless — the summarize handler, the scene
					 * create handler and the lore-entry outlet each read the
					 * same declaration.
					 */
					writes?: {
						lore: boolean
						scenes: boolean
					}
					/**
					 * The envoys this session may seat or hear from (plans/29
					 * R-18; U5g): every one its genre and its installed actions
					 * declare, display text resolved for the viewer's
					 * language, with whether it is seated. The client renders
					 * an envoy's message — a row carrying `metadata.speaker =
					 * envoy:<slug>` and no `characterId` — from this list, and
					 * the Edit Session form offers the genre's for seating.
					 * Absent on an older server.
					 */
					envoys?: Envoy[]
					/**
					 * The genre's `playerLabel` (lair re-plan R4) — what a
					 * person's persona-less line is called, before this
					 * session's override. The override rides the session row
					 * (`metadata.playerLabel`), which the page re-reads after
					 * every save, so the page resolves the two with
					 * `resolvePlayerLabel`. Absent when the genre declares none.
					 */
					genrePlayerLabel?: string
				}
				/** One envoy as the client sees it — see `Response.envoys`. */
				interface Envoy {
					/** The address: `envoy:<slug>` names it. */
					slug: string
					/** Genre-declared, or brought by a contributed action. */
					origin: "genre" | "action"
					name: string
					description?: string
					/** A URL or data: URI — rendered as an image source. */
					image?: string
					/** `in-turn` may be picked to reply; `on-action` only posts through its action. */
					speaks: "in-turn" | "on-action"
					/** Seated by the genre with no choice. */
					default: boolean
					/**
					 * The genre's fallback envoy — the name a line nobody
					 * claims renders under (ruled 2026-09-26). Absent on an
					 * older server.
					 */
					fallback?: boolean
					/** A live cast row exists for it. */
					seated: boolean
				}
			}
			/**
			 * Seat or unseat one of the genre's envoys (R-18; U5g) — the Edit
			 * Session form's toggle. Owner only. An action's envoy is seated
			 * by its action's post and has no toggle.
			 */
			namespace SetEnvoySeat {
				interface Params {
					sessionId: number
					slug: string
					seated: boolean
				}
				interface Response {
					sessionId: number
					slug: string
					seated: boolean
					error?: string
				}
			}
			/**
			 * The per-user surface-grid layout row (21 §10). Activation +
			 * placement only; availability is `View.modePanels`. The `layout`
			 * blob's shape is owned by the client surface manager and stored
			 * verbatim — the server never interprets it.
			 */
			/**
			 * A server→client surface intent (21 §9): a node/action asked to
			 * open or close panels in the caller's grid. A *proposal* — the
			 * client's per-user layout decides — carried out of band from the
			 * message stream for the general case (the common case rides the
			 * message's own channel, no event needed). Panels named here are
			 * declared panel ids; unknown ids are ignored.
			 */
			namespace SurfaceIntent {
				interface Push {
					sessionId: number
					open?: string[]
					close?: string[]
				}
			}
			/**
			 * One **session layout preset** (NOMENCLATURE §9): a named,
			 * copyable session layout scoped to a genre — core's, a plugin's,
			 * a person's. A session never references one to draw; it COPIES
			 * one in (`sessions:panelLayout:startFrom`) and keeps only which
			 * one it **started from**. Every field the editor's Start from
			 * pane reads is here (briefs 3–6 of the layout plan), so the pane
			 * never needs a second read.
			 */
			interface LayoutPreset {
				id: number
				name: string
				genreId: string
				/** Who brought the row: `core` · `plugin` · `pub` (an in-app genre's) · `user`. */
				origin: "core" | "plugin" | "pub" | "user"
				/** The stable key within its owner (`default`, `wide-table`). */
				slug: string
				description: string | null
				/** The plugin that ships it; null for core's and people's rows. */
				pluginId: string | null
				/** That plugin's name, for the _From *Plugin*_ group. */
				pluginName: string | null
				/**
				 * The genre's **genre default layout**: what a session starts
				 * from when its person has no new-session layout, and what
				 * _Reset to genre default layout_ copies back in.
				 */
				isGenreDefault: boolean
				/** `shared` · `private`. Shipped rows are always shared. */
				visibility: "shared" | "private"
				/** The caller may rename, re-capture, share and delete it. */
				mine: boolean
				/** Who made a person's row; null for shipped rows. */
				authorName: string | null
				/** The caller's **new-session layout** for this genre. */
				isNewSessionLayout: boolean
				/**
				 * The session layout, verbatim: its arrangement (`panels`; ⏳ the
				 * old `zoneLayout?` / `widgetGrid?` / `arrangedGrid?` ride along
				 * inert until the 0.7 squash) plus the `widgetSettings` and
				 * `widgetStyles` a copy unpacks.
				 */
				layout: Record<string, unknown>
				/**
				 * When `layout` last changed (ISO). Later than a session's
				 * `layoutCopiedAt` means the layout it started from was
				 * **Updated** since the copy.
				 */
				layoutUpdatedAt: string
			}
			/**
			 * 🚧 One page of a session's lines for ONE widget (`messages` request,
			 * D7 ruling A, 2026-10-11): newest-first before `beforeId`, optionally
			 * one channel (a bare slug is the whole channel, `slug:n` one lane).
			 * Every widget pages its own window; the conversation's is untouched.
			 */
			/**
			 * 🚧 The channel lanes under one channel (`channel-lanes` request,
			 * ruled 2026-10-12): one entry per lane that holds a line, with its
			 * count and newest line. A lane string asks for that one lane.
			 */
			namespace ChannelLanes {
				interface Params {
					sessionId: number
					requestId?: string
					/** A channel slug, or a lane string for one lane. */
					channel: string
				}
				interface Response {
					sessionId: number
					requestId?: string
					lanes: import("@serene-pub/sdk").ChannelLaneV1[]
					error?: string
				}
			}
			/**
			 * 🚧 **Read to here** on one channel lane (2026-10-17): moves the
			 * asker's last-read mark forward (annex owner `core`'s `laneReads`),
			 * which `SessionV1.channels[].unseen` counts from. `messageId`
			 * absent: the lane's newest line. Answered with the asker's fresh
			 * channels view.
			 */
			namespace LaneRead {
				interface Params {
					sessionId: number
					/** The lane (canonical or bare — a bare slug is lane 1). */
					channel: string
					messageId?: number
				}
				interface Response {
					sessionId: number
					channels?: import("@serene-pub/sdk").SessionChannelV1[]
					error?: string
				}
			}
			namespace MessagesPage {
				interface Params {
					sessionId: number
					/** Echoed on the reply, so several widgets' pages tell apart. */
					requestId?: string
					/** Lines with id < beforeId; absent: the newest. */
					beforeId?: number
					/** 1–100; absent: 25. */
					limit?: number
					/** A channel string; absent: every channel. */
					channel?: string
				}
				interface Response {
					sessionId: number
					requestId?: string
					/** Oldest first, as a log reads. Host-only fields are stripped by the page. */
					rows: SelectSessionMessage[]
					/** The cursor for the next older page; absent when this was the last. */
					nextCursor?: string
					/** Refused (no access, a bad cursor): the sentence, and `rows` is empty. */
					error?: string
				}
			}
			/**
			 * The order the session played its story dates in, read once per open
			 * of the line picker. Reads the session's live messages on its story
			 * channels that the asker may read, ordered by place in play (a
			 * branched session's copy sits where the message it copies sat), and
			 * collapses consecutive messages on one day into one played date. Nothing
			 * is written. A book with its Timeline off answers empty.
			 */
			namespace PlayedDates {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					/** In played order; the newest 200 when there are more. */
					dates: import("$lib/shared/lorebooks/playedOrder").PlayedDate[]
					/** Played dates before the cap. */
					total: number
					/** Messages with no story date, left out. */
					undated: number
					/** Refused (no access, a bad id): the sentence, and `dates` is empty. */
					error?: string
				}
			}
			namespace PanelLayout {
				namespace Get {
					interface Params {
						sessionId: number
					}
					/**
					 * The caller's own session layout for this session, whole.
					 * The first open copies one in (their new-session layout,
					 * else the genre default layout), so there is no base to
					 * resolve and nothing is drawn from anywhere else.
					 */
					interface Response {
						sessionId: number
						/**
						 * The session layout: its arrangement plus `active` and
						 * `tierSizeOverrides`. `{}` draws the floor (and is what a
						 * stranger to the session gets).
						 */
						layout: Record<string, unknown>
						/**
						 * **Started from**: the preset this layout was last copied
						 * from. Null after _Start from scratch_, or once that row
						 * was deleted. A label, never a base.
						 */
						startedFromLayoutPresetId: number | null
						/** When that copy was made (ISO); null only for a stranger. */
						layoutCopiedAt: string | null
						/**
						 * The preset it started from has changed since the copy
						 * (its `layoutUpdatedAt` is later than `layoutCopiedAt`):
						 * the **Updated** chip. Nothing moves until the person
						 * starts again from it.
						 */
						startedFromUpdated: boolean
						/**
						 * This user's own per-session layout settings, stored
						 * verbatim: `widgetStyles` style pins, keyed by widget
						 * instance id.
						 */
						layoutSettings: Record<string, unknown>
						/**
						 * This user's per-INSTANCE widget settings for this
						 * session, keyed by widget instance id: the deviations
						 * from each widget's declared defaults, never the defaults
						 * themselves. `{}` when nothing is overridden.
						 */
						widgetSettings: Record<string, Record<string, unknown>>
						/** What the editor offers to start from (see `LayoutPreset`). */
						presets: LayoutPreset[]
					}
				}
				/**
				 * Replace the caller's session layout by COPYING one in — the
				 * ONE event behind _Start from_ (a card), _Start again from
				 * "X"_, _Reset to genre default layout_ (the genre default's
				 * id) and _Start from scratch_ (`null`). The incoming layout's
				 * widget settings and style pins win for each widget instance
				 * it names; the session keeps the rest (owner LB). The answer
				 * is `Get`'s, so the client re-seeds from one message.
				 */
				namespace StartFrom {
					interface Params {
						sessionId: number
						/** The preset to copy; `null` is Start from scratch. */
						layoutPresetId: number | null
						/** Reset to genre default layout: clear this person's settings and style pins for the widgets the genre default places, before the copy (owner 2026-11-04, item 15). Ignored for any other preset. */
						clearPlacedWidgets?: boolean
					}
					interface Response extends Get.Response {
						ok: boolean
						/** "That layout isn't available." (`LAYOUT_PRESET_UNKNOWN`) for anything not the caller's to copy. */
						error?: string
					}
				}
				namespace Set {
					interface Params {
						sessionId: number
						/**
						 * The session's whole layout. Provenance is never written
						 * here — only a copy (`StartFrom`) or _Save as new
						 * layout_ writes it. Checked with the SDK's
						 * `validateSessionLayout` (its `panels` and the shape of
						 * any ⏳ old slot): a layout with an error is refused
						 * and nothing is written.
						 */
						layout: Record<string, unknown>
						/**
						 * OPTIONAL, and absence is meaningful: a key that is
						 * not present leaves the stored column alone, so the
						 * surface manager's debounced blob save — which knows
						 * only `layout` — can never clobber the style pins or
						 * the widget settings.
						 */
						layoutSettings?: Record<string, unknown>
						/**
						 * The caller's per-instance widget settings, keyed by
						 * widget id, replacing what they have for this session.
						 * Absent leaves them alone, on the same rule as the two
						 * keys above. A widget mapped to an empty object is
						 * stored as nothing: settings are deviations, and an
						 * empty deviation set is not one.
						 */
						widgetSettings?: Record<string, Record<string, unknown>>
					}
					interface Response {
						sessionId: number
						ok: boolean
						/** "This layout can't be saved: …" (`LAYOUT_PRESET_CANT_SAVE`) for a layout the app cannot draw. */
						error?: string
					}
				}
				/**
				 * **Save as new layout**: write a new private session layout
				 * preset from this session's layout — the sent arrangement, with
				 * the placed widget instances' settings and style pins packed
				 * in server-side — and make it what this session **started
				 * from**. Never writes a seeded row: `authorUserId` is always
				 * the caller and `seedKey` always NULL, so no reconciler can
				 * see, re-force, or prune it.
				 */
				namespace Save {
					interface Params {
						sessionId: number
						name: string
						description?: string
						/** The arrangement to save: `panels` (⏳ old slots carried verbatim). */
						layout: Record<string, unknown>
						/**
						 * Every widget instance id this session draws — the
						 * arrangement's, and what the page's floor adds to it
						 * (the conversation or the genre's primary widget, and
						 * the genre's panels an empty layout draws by default).
						 * The server packs these instances' widget settings and
						 * style pins with the arrangement's own; nothing else is
						 * packed, so a removed copy's leftovers never travel.
						 */
						drawnWidgetIds: string[]
					}
					interface Response {
						sessionId: number
						ok: boolean
						error?: string
						/** The row just written. */
						preset?: LayoutPreset
						/** The refreshed list, so the tab needs no re-fetch. */
						presets: LayoutPreset[]
						/** The session's provenance now: the row just written. */
						startedFromLayoutPresetId?: number
						/** …copied at the same instant the row was written (ISO). */
						layoutCopiedAt?: string
					}
				}
				/**
				 * Rename one of the CALLER'S OWN presets. Managing a preset is a
				 * narrower permission than seeing one: the list mixes the shipped
				 * defaults with your saves, but only what you authored is yours to
				 * rename. An admin manages a SHARED row too, never a private one:
				 * a person's private layouts are their own business
				 * (`db/layoutPermissions.ts`; the same for delete, usage, share and
				 * update).
				 */
				namespace Rename {
					interface Params {
						id: number
						/** Trimmed and capped server-side; must not be blank. */
						name: string
					}
					interface Response {
						/** Echoed back so a client can match the reply to its ask. */
						id: number
						ok: boolean
						error?: string
						/**
						 * The genre `presets` belongs to. Present only on success —
						 * a refusal must not say which genre an id lives in. A client
						 * on another genre ignores the list rather than adopting it.
						 */
						genreId?: string
						/** The row as it now reads. */
						preset?: LayoutPreset
						/** The refreshed list, so the tab needs no re-fetch. */
						presets: LayoutPreset[]
					}
				}
				/**
				 * Delete one of the caller's own presets. No session's layout
				 * changes — each holds its own copy; the `layout_preset_id` FK is
				 * `ON DELETE SET NULL`, so a session that started from it only
				 * loses that label, and a person whose new-session layout it was
				 * gets the genre default layout at their next first open.
				 */
				namespace Delete {
					interface Params {
						id: number
					}
					interface Response {
						id: number
						ok: boolean
						error?: string
						/** See `Rename.Response.genreId`. */
						genreId?: string
						/**
						 * How many sessions had started from it, counted BEFORE the
						 * delete — afterwards the FK has already nulled the evidence.
						 * `0` on a refusal.
						 */
						affectedSessions: number
						/** The refreshed list, so the tab needs no re-fetch. */
						presets: LayoutPreset[]
					}
				}
				/**
				 * What the delete confirmation says about one of the caller's own
				 * presets, asked before the delete rather than reported after it.
				 */
				namespace Usage {
					interface Params {
						id: number
					}
					interface Response {
						id: number
						ok: boolean
						error?: string
						/** Sessions that started from it (they keep their layout); `0` on a refusal. */
						sessions: number
						/**
						 * People who use it as their new-session layout (they get
						 * the genre default layout instead); `0` on a refusal.
						 */
						newSessionLayoutUsers: number
					}
				}
				/**
				 * What `Share`, `Clone` and `Update` answer: the row they acted
				 * on and the refreshed list for its genre, like `Rename`. A
				 * refusal names no genre and lists nothing — it must not say
				 * where an id it declined to touch lives.
				 */
				interface ManagedAnswer {
					/** The layout the verb was asked about, echoed. */
					id: number
					ok: boolean
					error?: string
					/** The genre `presets` belongs to; present only on success. */
					genreId?: string
					/** The row as it now reads (`Clone`: the new copy). */
					preset?: LayoutPreset
					/** The refreshed list, so the pane needs no re-fetch. */
					presets: LayoutPreset[]
				}
				/**
				 * _Share with everyone on this server_ / _Stop sharing_ one of
				 * your layouts (the author's, or an admin's for a shared one).
				 * A guest is refused: publishing to the instance is the one
				 * thing a guest may not do with a layout, and a guest is a
				 * guest ON A SESSION, so the verb names the session the editor
				 * is open in. Unsharing moves no session (each holds a copy);
				 * someone whose new-session layout it was starts from the genre
				 * default layout at their next first open.
				 */
				namespace Share {
					interface Params {
						/** The session the editor is open in; the caller must be in it. */
						sessionId: number
						id: number
						visibility: "shared" | "private"
					}
					type Response = ManagedAnswer
				}
				/**
				 * _Make a copy_: any layout the caller can see — the genre
				 * default layout, a plugin's, a shared one, their own — becomes
				 * a new private layout of theirs, named "*Name* (copy)" unless
				 * named. Keeps no reference back.
				 */
				namespace Clone {
					interface Params {
						id: number
						/** Trimmed and capped server-side; default "*Name* (copy)". */
						name?: string
					}
					type Response = ManagedAnswer
				}
				/**
				 * _Save changes to "*Name*"_: re-capture this session's layout
				 * into one of your layouts, packed as _Save as new layout_
				 * packs it, and make it what this session **started from**. Its
				 * `layoutUpdatedAt` moves only when the layout changed, so other
				 * sessions that started from it read **Updated** only then.
				 */
				namespace Update {
					interface Params {
						sessionId: number
						id: number
						/** The arrangement to save: `panels` (⏳ old slots carried verbatim). */
						layout: Record<string, unknown>
						/** Every widget instance id this session draws (see `Save.Params`). */
						drawnWidgetIds: string[]
						/**
						 * The person was told the layout changed since this
						 * session copied it (the session reads it as
						 * **Updated**) and said to save over those changes.
						 * Without it such a save is refused and nothing moves
						 * (brief 6b).
						 */
						overwriteUpdated?: boolean
					}
					interface Response extends ManagedAnswer {
						sessionId: number
						/** The session's provenance now: this row. */
						startedFromLayoutPresetId?: number
						/** …stamped at the instant the row was written (ISO). */
						layoutCopiedAt?: string
					}
				}
				/**
				 * **Updated**, live (brief 6b): a layout this session started
				 * from moved — saved into from another session, or updated by
				 * its plugin or by core — and the session now reads it as
				 * Updated. Pushed, scoped to the session
				 * (`sessions:panelLayout:startedFromUpdated#<sessionId>`), to
				 * each person their own; also answered when asked (the page
				 * asks after a refused _Save changes to_). `Get`'s **started
				 * from** half: nothing about the session's layout itself moves.
				 */
				namespace StartedFromUpdated {
					interface Params {
						sessionId: number
					}
					interface Response {
						sessionId: number
						/** What this session's layout started from, now. */
						startedFromLayoutPresetId: number | null
						/** When that copy was made (ISO). */
						layoutCopiedAt: string | null
						/** The Updated flag, as `Get` computes it. */
						startedFromUpdated: boolean
						/** The refreshed list, with the moved layout's new `layout`. */
						presets: LayoutPreset[]
					}
				}
				/**
				 * Choose (or, with `null`, stop using) the caller's
				 * **new-session layout** for a genre: what a session of it they
				 * open with no layout of their own copies in. It must be a
				 * layout of that genre they can see. Moves no existing session.
				 */
				namespace SetNewSessionLayout {
					interface Params {
						genreId: string
						/** `null`: none — the genre default layout applies. */
						layoutPresetId: number | null
					}
					interface Response {
						genreId: string
						ok: boolean
						error?: string
						/** The new-session layout now (`null`: none); present only on success. */
						layoutPresetId?: number | null
						/** The refreshed list (its `isNewSessionLayout` flags). */
						presets: LayoutPreset[]
					}
				}
			}
			/**
			 * A session's actions per **venue** and channel, for the caller
			 * (plans/29 R-15; plans/30 U5c). Every venue is a primary set plus
			 * an overflow that lists every enabled action (F38); the composer's
			 * and extra tab's entries carry the slash name the `/` palette
			 * calls them by; a newly installed action arrives `isNew` until the
			 * caller reports having seen it (`sessions:actionsSeen`).
			 *
			 * Core's message verbs are listed like any other action, under
			 * `specSlug: "core"`, so the client renders ONE list and hand-writes
			 * no verb button. An `itemGated` entry names `item` in its
			 * audience: whether the caller may act is decided per message, on
			 * the client by `canControlMessage` and on the server at the verb.
			 */
			namespace Actions {
				interface Params {
					sessionId: number
					/** Default `main`. */
					channel?: string
				}
				interface Action {
					/** With `specSlug`, the action's identity `<spec slug>#<key>` — the one key (plans/31 V2). */
					key: string
					specSlug: string
					name: string
					/** What it does, one sentence — the chip's tooltip and the legend's line; every composer, message and extra action carries one. */
					description?: string
					icon?: string
					/** The accessible name of the icon standing alone (`iconAlt`); absent: `name`. */
					iconAlt?: string
					slash: string
					quick: boolean
					/** What a press collects before it fires — the collect modal's fields (lair pass R3). */
					collects?: import("$lib/shared/actions/collects").ListedCollects
					/**
					 * 🚧 The question asked before it fires (`ActionDecl.confirm`,
					 * 2026-10-18), in the viewer's words: the confirmation's
					 * title, its sentence, and the confirm button's label.
					 */
					confirm?: { question: string; description?: string; confirmLabel: string }
					audience: { see: string[]; act: string[] }
					venue: string
					channel?: string
					origin: "core" | "companion" | "foreign"
					floor: boolean
					canAct: boolean
					itemGated: boolean
					isNew: boolean
					/**
					 * The enabled-when verdict (plans/29 R-15; U5e) — the
					 * second verdict beside `canAct`, both shown, neither
					 * hiding the action: every predicate the server could
					 * evaluate over the session's published values holds.
					 * The `item.*` ones are not among them.
					 */
					enabled: boolean
					/**
					 * Why it is grey when `enabled` is false — the failing
					 * predicate's reason, a locale map with `{vars}` the
					 * client resolves with `statusText()`.
					 */
					reason?: {
						i18n: { en: string } & Record<string, string>
						vars?: Record<string, string | number>
					}
					/**
					 * The predicates over `item.*` — the message the action is
					 * pressed on — which the client evaluates per row with the
					 * SDK's `evaluateEnabledWhen` and the row's `item` document
					 * (`shared/actions/itemValues.ts`). Message venue only;
					 * absent when there are none.
					 */
					itemPredicates?: {
						on: string
						equals?: unknown
						truthy?: boolean
						reason: { en: string } & Record<string, string>
					}[]
				}
				interface Venue {
					primary: Action[]
					overflow: Action[]
				}
				interface Response {
					sessionId: number
					channel: string
					/** The Back/Forward strip's state as it stands after this push (★H1, 2026-11-04): every road sends `sessions:actions` when a run ends, so the title's words stay fresh. Absent on the page's own request. */
					rewind?: import("$lib/shared/sessions/rewind").RewindState
					/**
					 * Keyed by venue kind; every listed kind present, possibly
					 * empty. `form` is never among them (U5d review, S1): an
					 * action a form carries is pressed from the block alone.
					 */
					venues: Record<string, Venue>
					/**
					 * What a block press of a **form-venue** action collects,
					 * by identity (lair pass R9): the collect modal's title,
					 * description and fields. Those actions are in no venue,
					 * so this is the only place a client reads them. Absent
					 * when none collects anything.
					 */
					formCollects?: Record<
						string,
						{
							name: string
							description?: string
							collects: import("$lib/shared/actions/collects").ListedCollects
						}
					>
					/**
					 * 🚧 Where this viewer's Delete is refused (2026-10-18, owner
					 * ruling ★9: Honour mode off HIDES Delete): in a genre that
					 * keeps its turns, every row on `channels` (each a channel
					 * that offers the retake) up to `messageId` is a kept turn's
					 * — the latest under Honour mode off or for a player, the
					 * older ones always. The page takes Delete off those rows
					 * (`ConversationLineV1.deletable`); the server's refusal
					 * (`turnDeleteVerdict`) stays the floor. Absent or null:
					 * nothing is kept. Re-sent with the list, so it follows each
					 * turn.
					 */
					deleteRefusedThrough?: { channels: string[]; messageId: number } | null
				}
			}
			/** The caller has met these actions — clears their *new* mark. */
			namespace ActionsSeen {
				interface Params {
					sessionId: number
					/** `<spec slug>#<action key>`, as `Actions.Action` identifies them. */
					keys: string[]
				}
				interface Response {
					sessionId: number
					/** How many were newly recorded. */
					seen: number
				}
			}
			/**
			 * The mode's functions and each one's state on this session (19 §3).
			 *
			 * Everything the mode was offered, not only what is in force —
			 * the control surface has to show what can be turned *on*, which
			 * is exactly the set a plain trigger list leaves out.
			 */
			namespace Functions {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					/** The mode the answers are stored against. */
					genreId: string
					/**
					 * Whether this viewer may switch on an action the preset
					 * leaves out. Sent rather than inferred client-side: the
					 * server decides the permission, and a UI that decided it
					 * separately would be a second answer to the same question.
					 */
					canAddOutsidePreset?: boolean
					functions: {
						/** With `specSlug`, the action's identity `<spec slug>#<key>` — the one key (plans/31 V2). */
						key: string
						/** Where it appears, per channel (R-15). */
						venues: { kind: string; channel?: string }[]
						quick: boolean
						slash: string
						icon?: string
						name: string
						/** What the action does, as its declaration says it (English). */
						description?: string
						specSlug: string
						/** Namespace-decided: the mode owner's, or someone else's. */
						origin: "companion" | "foreign"
						enabledByDefault: boolean
						enabled: boolean
						/** A session row states this, rather than a lower layer. */
						explicit: boolean
						/** The session's preset includes it — the permission line. */
						included: boolean
						/** Which layer decided. */
						source: "session" | "preset" | "default"
						/** 🚧 R56: no model on this pub can do what it needs — "Unavailable: needs a model that can draw pictures." It is off until one is set. */
						unavailable?: string
					}[]
					error?: string
				}
			}
			/** Turn one of the mode's functions on or off for this session. */
			namespace SetFunction {
				interface Params {
					sessionId: number
					/**
					 * Which declaration — its identity `<spec slug>#<key>`
					 * (U5c review, W1; the one key since plans/31 V2):
					 * enablement is per action. A bare key names the action
					 * when exactly one carries it; several is refused with
					 * their identities.
					 */
					action: string
					enabled: boolean
				}
				interface Response {
					sessionId: number
					action: string
					enabled?: boolean
					error?: string
				}
			}
			namespace Genres {
				interface Params {}
				interface Response {
					genres: {
						genreId: string
						name: string
						/** The picker card's subtitle; empty when undeclared. */
						description: string
						/** 🚧 The card's long copy, "More" unfolds it (2026-10-19). */
						about?: string
						/** 🚧 `solo` seats nobody else (the Guide). */
						members?: "solo" | "group"
						/** ⏳ Retired with genre tasks (PLAN-layering D4, 2026-10-20) — never sent; routines are registrations. */
						tasks?: {
							key: string
							label: string
							description?: string
							group: "reply" | "reckoning" | "sweep" | "events" | "voices"
							kind: "prose" | "script" | "both"
							default: "full" | "review" | "off"
							detachable?: boolean
							reviewable?: boolean
						}[]
						/** 🚧 What the genre uses of a ruleset (`GenreUses`). */
						uses?: Record<string, unknown>
						/**
						 * What a person's persona-less line is called (lair
						 * re-plan R4) — the genre's `playerLabel`, `en`. Absent
						 * when the genre declares none: the Edit Session form
						 * offers the rename only when it is present.
						 */
						playerLabel?: string
						/**
						 * 🚧 The genre's own **declared boundary triggers**
						 * (live scenes ★9): its summarize-scene spec's, each a
						 * switch under session settings › Scenes, on by
						 * default. Absent when it declares none.
						 */
						sceneBoundaryTriggers?: { key: string; label: string }[]
						/**
						 * 🚧 What the session forms offer under **Rules** and
						 * **How strict** (PLAN-rulesets §4, §21; NOMENCLATURE
						 * §28). Absent when the genre offers no choice (Chat).
						 */
						rules?: GenreRulesOffer
						/**
						 * 🚧 M2d: an applet genre's launcher card, present exactly when the launcher mounts.
						 * `title` = the plugin's session-view frame title, else its name; `poster` / `logo` =
						 * served `/plugin-assets/…` URLs; `blurb` = the resolved `en` text.
						 */
						appletCard?: {
							title: string
							poster?: string
							logo?: string
							blurb?: string
						}
						// Structurally mirrors SessionShape from @serene-pub/sdk,
						// stated inline so the shared socket contract does not
						// couple to the SDK package.
						shape: {
							characters?: { min: number; max?: number }
							/**
							 * `preselectDefault` 🚧: false when the new-session
							 * form must start with no persona chosen (SDK
							 * `SessionShape.personas.preselectDefault`).
							 */
							personas?: {
								min: number
								max?: number
								preselectDefault?: boolean
							}
							lorebook?: "optional" | "required"
							composer?: "text" | "none"
							voice?: "character" | "narrator"
							/** 🚧 A genre proposes full screen on a first open (SDK `SessionShape.fullscreen`). */
							fullscreen?: "propose"
							/** The plugin whose frame is the session view (SDK `SessionShape.view`). */
							view?: string
							/** 🚧 M2c: the genre's frame is also an applet, listed under Apps (SDK `SessionShape.applet`). */
							applet?: true
							/** 🚧 The creation mode the start form proposes (SDK `SessionShape.creationMode`, F5); never a lock. */
							creationMode?: {
								propose: import("@serene-pub/sdk").SessionCreationMode
							}
							/** 🚧 (SDK `SessionShape.castFromLorebook`, M3b): the attached lorebook seats its cast at create; `field` is the switch. */
							castFromLorebook?: { field?: string }
							/** SettingsSchema — the one field language. */
							fields?: Record<string, any>
						}
					}[]
				}
			}
			namespace Update {
				interface Params {
					session: Omit<UpdateSession, "metadata" | "drafts">
					characterIds?: number[]
					/**
					 * 🚧 Card-less cast members of this session's lorebook to seat as characters (plan §34.2); the server checks each lives in the session's books.
					 */
					castMemberIds?: number[]
					personaIds?: number[]
					characterPositions?: Record<number, number>
					tags?: string[]
					/**
					 * The session's `playerLabel` override (lair re-plan R4):
					 * a name stores it, blank or null clears it (the genre's
					 * label applies again), absent leaves it alone. Owner
					 * only, and ignored unless the genre declares a label.
					 * Stored on `metadata.playerLabel`, never a column.
					 */
					playerLabel?: string | null
					/**
					 * 🚧 The session's **scene settings** override (live
					 * scenes §4–§5): its Scenes mode, boundary triggers and
					 * Summaries. A declaration stores it (refused when it does
					 * not read), null clears it (the genre's settings apply
					 * again), absent leaves it alone. Owner only. Stored on
					 * `metadata.scenes`, never a column.
					 */
					sceneSettings?: import("@serene-pub/sdk").SceneSettingsDecl | null
					/**
					 * 🚧 The **guest seat switches** (owner rulings G3, G4,
					 * 2026-11-16): *Guests can bring their own characters*
					 * and *Guests can take cast members*. A boolean stores
					 * it, absent leaves it alone. Owner only (a guest's
					 * value is dropped, like every session field). Stored on
					 * `metadata.guestsBringOwn` / `metadata.guestsTakeCast`
					 * (`$lib/shared/sessions/guestSeats`); a missing key is on.
					 */
					guestsBringOwn?: boolean
					guestsTakeCast?: boolean
					/**
					 * 🚧 A **seat name** (2026-10-14): a player's character
					 * name in this session, on their `session_personas` row
					 * — set without a card. A name stores it (trimmed), blank
					 * or null clears it, absent leaves it alone. Names the
					 * caller's own seat (opening a card-less one when they
					 * have none) unless `playerSeatId` picks one; only the
					 * session's owner may name another player's seat.
					 */
					seatName?: string | null
					/** 🚧 The player seat (`session_personas.id`) `seatName` names. */
					playerSeatId?: number | null
					/**
					 * 🚧 Card-less player seats edited in Edit Session, each
					 * renamed (`seatName`, non-blank) or removed (`remove`).
					 * The session's owner may edit any; anyone else only
					 * their own. A seat with a card is refused here — it is
					 * edited as its card (`personaIds`).
					 */
					playerSeatChanges?: Array<{
						playerSeatId: number
						seatName?: string
						remove?: boolean
					}>
					/**
					 * 🚧 **Seat handovers** (owner rulings S1, S2, S4, 2026-11-17): give a saved
					 * seat to another person of the session — a character seat's seater
					 * (`seated_by_user_id`), a card-less player seat's player (`user_id`).
					 * Each names exactly one of `characterId` (a character seat with that card),
					 * `castMemberId` (a card-less character seat of that member) or
					 * `playerSeatId` (a card-less player seat). All are checked before any
					 * write and applied before the seat lists. The session's owner gives a
					 * seat holding their own card or a card-less member to themselves or a
					 * guest; a guest takes a card-less character seat the owner seated
					 * (`toUserId` their own) or hands one they seated back (`toUserId` the
					 * owner), while *Guests can take cast members* is on.
					 */
					seatHandovers?: Array<{
						characterId?: number
						castMemberId?: number
						playerSeatId?: number
						toUserId: number
					}>
					/**
					 * 🚧 **Open a persona for someone** (owner rulings S1, PS1, 2026-11-17): the
					 * session's owner seats a player seat for another person of the session
					 * (`toUserId`, who plays). Each names exactly one of `characterId` (one of
					 * the owner's own cards, seated linked, the person its player),
					 * `castMemberId` (a cast member of the session's books: its linked card
					 * is seated as `characterId` would be; a card-less member becomes a
					 * card-less seat named as it is shown) or `seatName` (a new named
					 * card-less seat). A card or member a live seat already holds is refused.
					 * All are checked before any write and applied after the persona list.
					 */
					playerSeatsFor?: Array<{
						toUserId: number
						characterId?: number
						castMemberId?: number
						seatName?: string
					}>
					/** 🚧 Each moves a player seat to the AI-played group, or a character seat (`session_characters.id`) to `toUserId`'s Personas group (owner only; owner rulings S2, MV1, MV2, 2026-11-17). */
					seatMoves?: Array<
						{ playerSeatId: number } | { characterSeatId: number; toUserId: number }
					>
					/**
					 * 🚧 **Seats from shared cards** (owner rulings Q3 2026-10-12, G3 2026-11-16, C1 2026-11-17):
					 * each names a card someone shared with the caller and the seat kind it was picked for.
					 * The server makes a new card-less cast member in the session's notes, a copy with no
					 * link back to the card (`copySharedCard`), and seats the caller on it: a character
					 * seat they seated, or a card-less player seat they play, named as the card. One-shot:
					 * nothing is compared against the existing seats, so a later save never copies again.
					 */
					sharedCardSeats?: Array<{ characterId: number; kind: "character" | "player" }>
					/**
					 * 🚧 The person confirmed a story clock moved back past
					 * this session's own dated writes (`StoryClock.ClockMoveBackNotice`).
					 * Without it such a save is refused and nothing is written.
					 */
					confirmClockMoveBack?: true
				}
				interface Response {
					session: SelectSession
					/** 🚧 On revision Branch: the new session the confirmed clock move was made in. */
					branchedTo?: number
				}
			}
			namespace AddPersona {
				interface Params {
					sessionId: number
					personaId: number
				}
				interface Response {
					success?: boolean
					error?: string
				}
			}
			namespace AddGuest {
				interface Params {
					sessionId: number
					guestUserId: number
				}
				/** Every path answers, the request's ids echoed so the asker
				 *  can tell its own answer (Edit Session's Save counts them). */
				interface Response {
					sessionId: number
					guestUserId: number
					success?: boolean
					error?: string
				}
			}
			namespace RemoveGuest {
				interface Params {
					sessionId: number
					guestUserId: number
				}
				/** Every path answers, the request's ids echoed so the asker
				 *  can tell its own answer (Edit Session's Save counts them). */
				interface Response {
					sessionId: number
					guestUserId: number
					success?: boolean
					error?: string
				}
			}
			namespace Delete {
				interface Params {
					id: number
					/** 🚧 (M2c) Confirmed from an extension's launcher: its grant and genre are judged first. */
					fromApplet?: { pluginId: string }
				}
				interface Response {
					success?: string
					error?: string
					id?: number
					/**
					 * The values the delete safeguard could not record onto
					 * the world's timeline before the session went, each in
					 * a sentence led by whose it was (plan A18). Absent when
					 * nothing was left out.
					 */
					notRecorded?: string[]
				}
			}
			namespace ExportLogs {
				interface Params {
					id: number
				}
				interface Response {
					blob: Buffer
					filename: string
				}
			}
			/**
			 * The session's turn order, pushed (PLAN-turn-order §4.7).
			 *
			 * Server → client, interest-gated like `sessions:view`: on every
			 * `turn-order-changed`, and beside `sessions:view` so a client
			 * that has just joined renders the same state as one that was
			 * already there. There is no request form — page load is not an
			 * event (§3), and the UI renders state rather than asking for a
			 * decision.
			 *
			 * ⏳ Replaces `sessions:getResponseOrder`, which asked the server
			 * to *preview* a decision a run would make. There is no decision
			 * to preview any more: the order is written down.
			 */
			/**
			 * The asker's view of the session annex (R57): per owner, the
			 * values whose audience holds for them. Requested on open and
			 * pushed to each member, their own, when the annex changes.
			 */
			namespace Annex {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					annex: Record<string, Record<string, unknown>>
					error?: string
				}
			}
			/** 🚧 The asker's view of the lorebook annex their session reads (M0): per owner, the values whose audience holds for them. */
			namespace LorebookAnnex {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					annex: Record<string, Record<string, unknown>>
					error?: string
				}
			}
			/**
			 * The session data panel (owner-approved 2026-09-26): the whole
			 * annex laid out against its owners' annex declarations — each
			 * declared key's shape, audience (`see`), setters (`act`, null
			 * is pipelines only) and stored value — then every stored key
			 * no declaration covers, as legacy. The session's owner only
			 * (an administrator is a guest in another person's session, G6); anyone else gets
			 * `sessions:annexInspect:error` with the refusal sentence. A
			 * value whose shape holds a secret is never sent (`withheld`).
			 * Request-only: refreshed on open and by the panel's button.
			 */
			namespace AnnexInspect {
				interface Params {
					sessionId: number
				}
				interface Field {
					key: string
					/** The declaration's `I18n` label/description, resolved by the client. */
					label?: unknown
					description?: unknown
					/** The declared `FieldDecl`. */
					shape: import("@serene-pub/sdk").FieldDecl
					see: string[]
					act: string[] | null
					genre?: string
					hasValue: boolean
					value?: unknown
					withheld?: boolean
				}
				interface Group {
					owner: string
					fields: Field[]
				}
				interface LegacyKey {
					owner: string
					/** Null when the owner's entry is not a document at all (shown whole). */
					key: string | null
					value?: unknown
					/** A stored manifest marks the key secret: the value is never sent. */
					withheld?: boolean
				}
				interface Response {
					sessionId: number
					groups: Group[]
					legacy: LegacyKey[]
				}
				interface Error {
					sessionId: number
					error: string
				}
			}
			/**
			 * 🚧 The session's **cast to take** (owner rulings G3, G4,
			 * 2026-11-16): the members of the session's cast a guest may
			 * take a seat for — card-less, and held by no seat of either
			 * table (a benched seat still holds its member) — from the
			 * session's own notes and the lorebook it reads, named as the
			 * session reads them. Any member of the session may ask
			 * (`checkSessionAccess`). Only what choosing needs: never sheet
			 * text, never card fields. SCOPED by `sessionId`.
			 */
			namespace CastToTake {
				interface Params {
					sessionId: number
				}
				interface Member {
					castMemberId: number
					/** The member's shown name on the session's reading. */
					name: string
					faceMediaId: number | null
				}
				interface Response {
					sessionId: number
					members: Member[]
					/** 🚧 The shared cards the caller already has a copy of in this session (`copiedCardIdsOf`); the pickers leave them out. Empty with `error`. */
					copiedCardIds: number[]
					/** Set (with `members: []`) when the caller is not in the session. */
					error?: string
				}
			}
			/**
			 * A package's event, recorded in this session (R56, E1d): pushed
			 * to everyone watching the session, and forwarded to its widgets
			 * as `event:recorded`. Core's own events never ride this push.
			 */
			namespace RecordedEvent {
				interface Push {
					sessionId: number
					event: string
					payload: unknown
					at: number
					/** The channel of the run that recorded the event, non-`main`; absent = everyone in the session. */
					channel?: string
				}
			}
			/**
			 * A turn ranked this session's lore and the rollup was written
			 * (R81): pushed after the ranking store commits, and forwarded to
			 * the widgets that may read the lore as `lore:ranked`. Says only
			 * that there is something new — `entries:sessionEntries` reads it.
			 */
			namespace LoreRanked {
				interface Push {
					sessionId: number
				}
			}
			namespace TurnOrder {
				interface Push {
					sessionId: number
					/** `TurnOrderV1` — the document as written. */
					turnOrder: unknown
					/**
					 * Whether auto-advance is about to fire the head (lair
					 * pass B9). Present only on the push that answers a
					 * write; `false` means no reply is coming from this
					 * change, so a client waiting on its send stops waiting.
					 * Absent on the view's push.
					 */
					autoAdvancing?: boolean
					/**
					 * 🚧 Why nothing starts by itself in this session, for its
					 * owner alone: `no-turn-order` (the genre registers no
					 * turn order option), `no-auto-advance` (the genre declares
					 * no Auto-advance), `no-extent` (Auto-advance is on and
					 * nothing says how far it runs). Stated only on the frame
					 * sent to the owner with `sessions:view` and after a change
					 * that can move it; `null` there clears it. Absent (every
					 * push) leaves the last stated value in place.
					 */
					standstill?: "no-turn-order" | "no-auto-advance" | "no-extent" | null
				}
			}
			/**
			 * Take a prepared turn (§4.7) — Continue, and the picker.
			 *
			 * `entry` absent is the stored head. An entry given is a pick,
			 * and must be one of the prepared turns: firing is over the
			 * order, never over the cast.
			 */
			namespace FireTurn {
				interface Params {
					sessionId: number
					/**
					 * A `TurnEntryV1` from the order. Absent = Continue: the
					 * first entry on `channel` (lair re-plan R5).
					 */
					entry?: {
						ref: string | null
						channel?: string
						subject?: string
						via?: string
					}
					/**
					 * The channel of the composer Continue — or Narrate (R8) —
					 * was pressed in (R5). Absent = `main`. A Lair narration
					 * lands on `main` whatever this says.
					 */
					channel?: string
				}
				interface Response {
					sessionId: number
					ok: boolean
					runId?: string
					/**
					 * Why it did not fire, when it did not — `person` for
					 * somebody's own turn, which is not an error and carries
					 * no `error` string.
					 */
					reason?: string
					error?: string
				}
			}
			/**
			 * 🚧 **Back** (RF fix 5, owner ruling 2026-10-23): take the newest
			 * turn of the story out of the history — kept, never deleted, with
			 * everything it changed taken back — onto the session's **forward
			 * stack** (`sessions/rewind.ts`). The session's owner; refused in
			 * words while a reply is being written, with nothing to go back to,
			 * or at a branch's fork. Answered to the asker; the session is
			 * pushed to everyone in it.
			 */
			namespace RewindTurn {
				interface Params {
					sessionId: number
					/** 🚧 The composer's channel (CP4): Back takes the newest turn of that story channel, else main's. Forward ignores it. */
					channel?: string
				}
				interface Response {
					sessionId: number
					ok: boolean
					/** The rows taken out, oldest first. */
					messageIds?: number[]
					/** How many turns are ahead now. */
					ahead?: number
					/** 🚧 One sentence per made lorebook Back left in place because a session plays on it (D50). */
					stayed?: string[]
					error?: string
				}
			}
			/**
			 * 🚧 **Forward** (RF fix 5): bring the newest rewound turn back into
			 * the history, with what it changed (ids kept). Same door as Back.
			 */
			namespace ForwardTurn {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					ok: boolean
					/** The rows brought back, oldest first. */
					messageIds?: number[]
					/** How many turns are still ahead. */
					ahead?: number
					error?: string
				}
			}
			/**
			 * Regenerate the last turn, as a whole (`core#retake`, lair pass
			 * R2): delete the newest turn's **yield** — every row its run
			 * created, on every channel, never a person's own line — and fire
			 * the same turn again. `preview` names the rows and writes nothing.
			 */
			namespace RetakeTurn {
				interface Params {
					sessionId: number
					/** The channel it was pressed on. Absent = `main`. */
					channel?: string
					preview?: boolean
				}
				/** One row of the yield, as the confirm dialog names it. */
				interface Row {
					messageId: number
					channel: string
					characterId: number | null
					name: string
				}
				interface Response {
					sessionId: number
					ok: boolean
					preview?: boolean
					rows?: Row[]
					/** The new turn's run, when it started. */
					runId?: string
					error?: string
					/**
					 * 🚧 What the retake does to the timeline (PLAN-rulesets
					 * §28) — on a preview, the confirm's sentence: "This will
					 * overwrite the last turn." / "This will branch here…".
					 */
					revision?: { mode: "overwrite" | "branch"; turns: number; sentence: string }
					/** 🚧 On revision `branch`: the new session the turn was taken again in. */
					branchedTo?: number
				}
			}
			/**
			 * Switch one cast seat on or off — SET to `enabled`, never
			 * flipped (the seat's **enabled**; column `is_active`, R5). A
			 * repeated set answers as a success. Every path answers; a
			 * refusal carries `error` and the seat as it stands.
			 */
			namespace SetCastSeatEnabled {
				interface Params {
					sessionId: number
					/** The seat's card; name exactly one of `characterId` or `castMemberId`. */
					characterId?: number
					/** 🚧 The card-less seat's cast member; name exactly one of `characterId` or `castMemberId`. */
					castMemberId?: number
					/** 🚧 A player seat (`session_personas.id`), carded or card-less (owner 2026-11-10, benched seats); name exactly one of the three. */
					playerSeatId?: number
					/** false = benched, true = in play (brought back). */
					enabled: boolean
				}
				interface Response {
					sessionId: number
					/** Echoes the seat asked for by card. */
					characterId?: number
					/** 🚧 Echoes the seat asked for by cast member. */
					castMemberId?: number
					/** 🚧 Echoes the player seat asked for. */
					playerSeatId?: number
					enabled: boolean
					error?: string
				}
			}
			namespace PromptTokenCount {
				interface Params {
					sessionId: number
					content?: string
					role?: string
					personaId?: number
				}
				interface Response {
					prompt?: string
					messages?: any[]
					// promptTokenCountHandler returns just `{ error }` (no meta) on
					// every early-exit path (access denied, session not found, no
					// connection/sampling configured, etc.) and on exception.
					// A viewer who is not an administrator in the session
					// (`readsPrompt`) gets `{}`: no meta, no count.
					error?: string
					meta?: {
						promptFormat: string
						templateName: string | null
						timestamp: string
						truncationReason: string | null
						// Matches CompiledPrompt.meta.currentTurnCharacterId
						// (promptBuilder/types.ts) — null in narrator/summarizer
						// mode, where there's no single "current turn" character.
						currentTurnCharacterId: number | null
						tokenCounts: {
							total: number
							limit: number
						}
						sessionMessages: {
							included: number
							total: number
							includedIds: number[]
							excludedIds: number[]
						}
						sources: {
							characters: any[]
							personas: any[]
							scenario: string | null
						}
						/**
						 * What retrieval did, in the pipeline's own terms.
						 *
						 * ⚠ `rag` was declared below this and is gone. It counted the
						 * legacy 0.5 retrieval path's internal phases — a guaranteed window, a
						 * RAG pass, a fill pass — which the pipeline does not have, and it
						 * carried a per-entry `score` naming `sceneAffinity`, `recency`
						 * and `density`: signals the ranking engine no longer computes
						 * (see `pipelines/ranking/weights.ts`). Nothing ever wrote it.
						 * The handler answers with `toCompiledPrompt`, and
						 * `CompiledPrompt.meta` dropped `rag` with the engines, so the
						 * field was unreachable as well as unread — and a contract naming
						 * culled signals is how the next implementer resurrects them.
						 *
						 * This is what the pipeline does record: it scores candidates,
						 * allocates a budget, and reports per block why it is in or out.
						 */
						retrieval?: {
							budget: {
								total: number
								used: number
								remaining: number
							} | null
							blocks: Array<{
								id: number | string
								source: string
								name: string | null
								tokens: number
								included: boolean
								why: string[]
							}>
						}
					}
				}
			}
			namespace FireNarratorResponse {
				interface Params {
					sessionId: number
					/** Optional extra focus text for this specific generation. */
					instructions?: string
					/**
					 * Who speaks, when this is a **side-character** turn rather
					 * than world narration (ruling 2026-09-07).
					 *
					 * The trigger's first step accepts either — a character
					 * from the dropdown, or a name somebody typed, or both
					 * (a character announced under a scene-specific name).
					 * Absent entirely, the request is world narration and the
					 * narrator speaks, exactly as before.
					 *
					 * ⚠ **participant ≠ character.** Sending this never adds
					 * anybody to the session's cast and never affects the
					 * rotation; it names a voice for one turn.
					 */
					speaker?: {
						characterId?: number | null
						name?: string | null
					}
				}
				/**
				 * How the narration went, pushed to the person who fired it
				 * once the run ends (genre uplift C2, 2026-09-29) — what
				 * spends a `/narrate <text>` draft. `success` false on a stop,
				 * an error, or a refusal before the run (over the cap, a
				 * response already generating, not the owner); the sentence
				 * itself arrives on `:error` (`ErrorResponse`).
				 */
				interface Response {
					sessionId?: number
					success?: boolean
					error?: string
				}
				/**
				 * `sessions:fireNarratorResponse:error` — why a press was
				 * refused or its run failed, for the page's toast. Never
				 * gated; `sessionId` so only that session's page says it —
				 * absent only from the socket layer's own generic fallback.
				 */
				interface ErrorResponse {
					sessionId?: number
					error: string
				}
			}
			/**
			 * Who a side-character turn may be spoken by (ruling 2026-09-07):
			 * this person's characters, minus the session's cast — a cast
			 * member has a turn of their own. The free-form name needs no
			 * list, which is the point of offering both.
			 */
			namespace SideCharacterOptions {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					characters: Array<{
						id: number
						name: string
						nickname: string | null
					}>
					error?: string
				}
			}
			/**
			 * Star or unstar a session: the Sessions view's Favourites chip.
			 * Owner only. The reply goes to every socket of that user so each
			 * open list flips its row.
			 */
			namespace SetFavorite {
				interface Params {
					sessionId: number
					isFavorite: boolean
				}
				interface Response {
					sessionId: number
					isFavorite: boolean
				}
			}
			namespace GetNarratorName {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					narratorName: string
				}
			}
			namespace Branch {
				interface Params {
					sessionId: number
					messageId: number
					title: string
				}
				interface Response {
					session?: SelectSession
					error?: string
				}
			}
			/**
			 * 🚧 What deleting a message does to the timeline (§28), for the
			 * delete confirmation: null when the delete is no revision.
			 */
			namespace RevisionNotice {
				interface Params {
					sessionId: number
					messageId: number
				}
				interface Response {
					sessionId: number
					messageId: number
					revision?: { mode: "overwrite" | "branch"; turns: number; sentence: string } | null
					error?: string
				}
			}
			/**
			 * 🚧 The overlay's items (PLAN-rulesets §26): entries the session
			 * wrote to its own notes while reading a lorebook it may not write.
			 */
			namespace OverlayItems {
				interface Params {
					sessionId: number
				}
				interface Item {
					/** Absent reads as `entry`. 🚧 `knowledge-tie`: a knowledge tie play wrote to the notes for a lorebook member and entry (kn-6). */
					kind?: "entry" | "entry-change" | "link" | "knowledge-tie"
					entryId: number
					typeId: string
					/** 🚧 On `knowledge-tie`, the sentence: *‹member› was told about ‹entry›* / *‹member› has been to ‹entry›*. */
					title: string
					sourceMessageId: number | null
					/** `entry-change` only: the held change's id; absent on a held paragraph. */
					amendmentId?: number
					/** `link` only: the link's id (Apply names it through `linkIds`). */
					linkId?: number
					/** 🚧 `knowledge-tie` only: the tie's id (Apply names it through `tieIds`). */
					tieId?: number
					/** 🚧 `entry-change` only: the own-book day carrying a held paragraph (Apply names it through `entryIds`). */
					notesEntryId?: number
					/** `entry-change` only: each field it changes. */
					changes?: { field: string; label: string; before: unknown; after: unknown }[]
					/** `entry-change` only: why Apply would not take it now; null when clean. */
					conflict?: string | null
					/** 🚧 `entry` and `entry-change`: the entry is locked, so the held change waits for a person's Apply or Take back. */
					entryLocked?: boolean
				}
				interface Response {
					sessionId: number
					items?: Item[]
					/**
					 * 🚧 The reader is the session's owner and may write its lorebook (`canWriteLorebook`): Apply
					 * and Take back are theirs. Only the session's owner reads the list (anyone else gets the
					 * empty shape); this decides the buttons.
					 */
					mayApply?: boolean
					/**
					 * 🚧 The lorebook takes this session's changes by itself as scenes close (the write setting in
					 * force for it is Full, the session's owner owns it, and the session is not a branch).
					 */
					appliesItself?: boolean
					error?: string
				}
			}
			/**
			 * 🚧 What was applied to the lorebook from this session: one row per Apply, newest first. Only
			 * the session's owner reads it; they take one back when they may write the lorebook (`mayApply`).
			 */
			namespace AppliedBatches {
				interface Params {
					sessionId: number
				}
				interface Item {
					/** `entry`: a new entry moved into the lorebook (its links with it); `entry-change`: a held change folded in; 🚧 `knowledge-tie`: a knowledge tie moved in on its own. */
					kind: "entry" | "entry-change" | "link" | "knowledge-tie"
					entryId: number
					title: string
					/** `link` only: the applied link's id. */
					linkId?: number
					/** 🚧 `knowledge-tie` only: the applied tie's id. */
					tieId?: number
					/** `entry-change` only: each field it changed. */
					changes?: { field: string; label: string; before: unknown; after: unknown }[]
				}
				interface Batch {
					/** The Apply's id (`lore_imprints.batch`) — what Take back names. */
					batch: string
					/** When it was applied (ISO). */
					at: string
					/** A person's press: who; null when it applied by itself. */
					by: { userId: number; name: string } | null
					/** Why it applied by itself; null for a press. */
					automatic: "scene-close" | "scene-summary" | "close-out" | null
					/** The scene that closed or whose summary was saved, when the cause names one. */
					sceneId: number | null
					/** How many changes it applied: new entries and held changes (links ride with their entries). */
					count: number
					items: Item[]
				}
				interface Response {
					sessionId: number
					batches?: Batch[]
					/** As on `OverlayItems.Response`: the reader is the session's owner and may write its lorebook. */
					mayApply?: boolean
					error?: string
				}
			}
			/**
			 * 🚧 Take back one Apply (`AppliedBatches.Batch.batch`), all or nothing. The lorebook's owner only.
			 * A refusal is said in place, as `refused`, never as an error toast.
			 */
			namespace TakeBackApply {
				interface Params {
					sessionId: number
					batch: string
				}
				interface Response {
					sessionId: number
					batch?: string
					/** Why it could not be taken back, as a sentence; null when it was taken back. */
					refused?: string | null
					error?: string
				}
			}
			/**
			 * 🚧 Apply to the lorebook: overlay items move into the attached
			 * lorebook. `entryIds` absent applies every item.
			 */
			namespace ApplyOverlay {
				interface Params {
					sessionId: number
					entryIds?: number[] | null
					/** Held changes to apply (`Item.amendmentId`). Both lists absent applies everything. */
					amendmentIds?: number[] | null
					/** Links to apply (`Item.linkId`). All lists absent applies everything. */
					linkIds?: number[] | null
					/** 🚧 Knowledge ties to apply (`Item.tieId`). All lists absent applies everything. */
					tieIds?: number[] | null
				}
				interface Response {
					sessionId: number
					lorebookId?: number
					applied?: number[]
					appliedChanges?: number[]
					stillHeld?: { amendmentId: number; reason: string }[]
					/** Links that moved into the lorebook. */
					appliedLinks?: number[]
					/** Lorebook days a held paragraph was merged into. */
					mergedDays?: number[]
					/** Links dropped because an end is gone or the link already exists. */
					droppedLinks?: number[]
					/** Held paragraphs not merged, with the reason. */
					heldDays?: { notesEntryId: number; reason: string }[]
					/** 🚧 Knowledge ties that moved into the lorebook. */
					appliedTies?: number[]
					/** 🚧 Knowledge ties dropped because the lorebook already holds a live one of the same kind for the pair. */
					droppedTies?: number[]
					/** 🚧 Knowledge ties dropped because the lorebook's owner set *Knows* or *Kept from* for the pair by hand. */
					supersededTies?: number[]
					batch?: string | null
					error?: string
				}
			}
			/**
			 * Re-points a removed (soft-deleted) session participant's message
			 * history to a new character/persona, and makes the new one an
			 * active participant. See sessionsReassignRemovedParticipantHandler
			 * in sessions.ts.
			 */
			namespace ReassignRemovedParticipant {
				interface Params {
					sessionId: number
					type: "character" | "persona"
					oldId: number
					newId: number
				}
				interface Response {
					success?: boolean
					session?: SelectSession
					error?: string
				}
			}
			/**
			 * 🚧 pr-6 (B §B-2): the session's ONE genre row, built as
			 * `sessions:genres` builds each of its rows. Null = the session's
			 * genre is not offered here, or the asker has no access.
			 */
			namespace GenreOf {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					genre: Genres.Response["genres"][number] | null
				}
			}
			/**
			 * 🚧 pr-6 (B §B-4): **Share as a lorebook** — the session's own book
			 * becomes a lorebook of the owner's, the session reads it, and a fresh
			 * own book overlays it. Only while the session reads no lorebook.
			 * Replaces `sessions:createLorebookFromPhantom`.
			 */
			namespace ShareAsLorebook {
				interface Params {
					sessionId: number
					/** The new lorebook's name; absent takes the session's. */
					name?: string | null
				}
				interface Response {
					sessionId: number
					lorebookId?: number
					name?: string
					error?: string
				}
			}
			/**
			 * 🚧 **Merge ‹book› into these notes** (★B-2): the attached book copied into
			 * the session's own notes, which the session then reads alone.
			 */
			namespace FoldInParent {
				interface Params {
					/** The session whose attached book is merged in. */
					sessionId: number
				}
				interface Response {
					sessionId: number
					/** The session's notes, which it now reads alone. */
					lorebookId: number
				}
			}
			/** 🚧 pr-6 (B §B-5, R-k): the owner archives the session — read-only until unarchived. */
			namespace Archive {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					/** ISO. */
					archivedAt?: string
					/** What the archive's one close-out started; null when there was nothing to close out, or the genre registers none. */
					closeOut?: { sceneIds: number[] } | null
					error?: string
				}
			}
			/** 🚧 pr-6 (B §B-5): the owner reopens an archived session. Raises no event. */
			namespace Unarchive {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					error?: string
				}
			}
			/**
			 * 🚧 pr-6 (B §B-6, R-d): **Close out** — what was played since the
			 * last scene becomes a closing scene, summarized and held for review.
			 * Also the catch-up offer's press (`sessionId` = the older session).
			 */
			namespace CloseOut {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					/** The scenes it filed and is summarizing, oldest first. */
					sceneIds?: number[]
					error?: string
				}
			}
			namespace Summarize {
				interface Params {
					sessionId: number
					messageIds: number[] | "all"
					/**
					 * 🚧 With `messageIds: "all"`: the story channel whose lines are summarized; absent, or not a story
					 * channel of this session the caller may read, `main`.
					 */
					channel?: string
					/**
					 * World or character lore. A scene summary is not this
					 * event's: the modal creates the scene and hands it to
					 * `scenes:process` (Phase D cut the dead scene/history
					 * branches here).
					 */
					loreType: "world" | "character"
					topic?: string
					/** Character to bind the lore entry to (character lore only) */
					lorebookBindingCharacterId?: number | null
				}
				/**
				 * `sessions:summarize:progress` — scoped on `sessionId`
				 * (`SCOPED_EVENTS`), so a tab on another session is not fed
				 * this run's frames.
				 */
				interface Progress {
					sessionId: number
					phase: "drafting" | "synthesizing" | "naming" | "extracting"
					batch: number
					totalBatches: number
					/**
					 * What the run says it is doing (R-19) — *summarising part
					 * 2 of 5*, *merging the drafts* — a locale map the client
					 * resolves; shown in place of the phase's own label when
					 * present.
					 */
					status?: import("@serene-pub/sdk").StatusText
				}
				/**
				 * The run's result. ⚠ Never emitted as `sessions:summarize`:
				 * the verb answers only on `:progress`, `:complete` (this
				 * shape, scoped on `sessionId`) and `:error`.
				 */
				interface Response {
					/** The session the run summarised — the scope key. */
					sessionId: number
					content: string
					name?: string
					raw: string
					lorebookId: number
					batchCount: number
					/**
					 * The character the review binds its entry to (character
					 * lore only). Nothing is bound by the run: Save finds or
					 * adds the book's cast member for them.
					 */
					lorebookBindingCharacterId?: number | null
					/** Activity this run was tracked under, so the client can dismiss it once saved. */
					activityId?: string
				}
				interface ErrorResponse {
					reason:
						| "no_lorebook"
						| "no_connection"
						| "generation_failed"
					error: string
				}
			}
		}

		// Session Messages namespace
		namespace SessionMessages {
			namespace Get {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionMessages: SelectSessionMessage[]
				}
			}
			namespace SendPersonaMessage {
				interface Params {
					sessionId: number
					content: string
					personaId?: number | null
					/**
					 * 🚧 The player seat the line is written from, by its participant
					 * reference (`player-seat:<session_personas.id>`, the seat's
					 * `SessionCastV1.sessionPersonas[].ref`): one of the sender's own
					 * seats in play in this session, carded or card-less
					 * (`maySpeakAsSeat`). When given it decides the speaker and
					 * `personaId` is not read; absent, `personaId` decides as before.
					 */
					seatRef?: string
					/**
					 * Which of the session's channels this line is written on
					 * (20 §7; R-C) — the composer's pick, `main` when absent,
					 * which is every session whose genre declares no channel of
					 * its own. A channel the genre never declared is refused at
					 * the handler, never coerced.
					 */
					channel?: string
					/**
					 * The sender's ready **tray items** to send as this
					 * message's attachments (PLAN-composer-attachments §3.1),
					 * in any order — they land in tray order. Any that is not
					 * the sender's, not this session's, or not ready refuses
					 * the whole send and leaves the tray as it was.
					 */
					trayItemIds?: string[]
					/** 🚧 The message this one answers, when the composer named one. */
					replyTo?: number | null
				}
				/**
				 * 🚧 The send's answer (owner ruling 2026-10-15: a person's
				 * message is saved through the pipeline). `accepted` — the
				 * session's save pipeline took it; `sessionMessage` is the
				 * saved row when it already exists, as it does whenever the
				 * save finished before the answer. `refused` — the door or the
				 * pipeline refused it, said as a sentence; nothing was saved,
				 * and the composer restores the person's text.
				 */
				interface Response {
					/** The session asked about — on every reply, refusals too. */
					sessionId?: number
					accepted?: true
					/** The save run's id. */
					runId?: string
					sessionMessage?: SelectSessionMessage
					refused?: string
					/** Unexpected failure (also on `:error`); the text is restored like a refusal. */
					error?: string
				}
			}
			namespace SendCharacterMessage {
				interface Params {
					sessionId: number
					characterId?: number
					once?: boolean
				}
				interface Response {
					sessionMessage?: SelectSessionMessage
					error?: string
				}
			}
			namespace Update {
				interface Params {
					id: number
					content?: string
					isHidden?: boolean
				}
				interface Response {
					sessionMessage?: SelectSessionMessage
					error?: string
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				interface Response {
					id: number // ID of the deleted message
					success?: string
					error?: string
					/**
					 * 🚧 On revision `branch` (PLAN-rulesets §28): the turn was
					 * kept and the session forked before it — the new session.
					 */
					branchedTo?: number
					/** 🚧 The mode the delete followed, and its sentence. */
					revision?: { mode: "overwrite" | "branch"; turns: number; sentence: string }
				}
			}
			namespace DeleteFromId {
				interface Params {
					id: number
				}
				interface Response {
					success?: string
					error?: string
				}
			}
			namespace Regenerate {
				interface Params {
					id: number
				}
				interface Response {
					sessionMessage?: SelectSessionMessage
					error?: string
				}
			}
			namespace Extend {
				interface Params {
					id: number
				}
				interface Response {
					sessionMessage?: SelectSessionMessage
					error?: string
				}
			}
			/**
			 * A person's pick of a line's sprite (DESIGN-sprites §6) — the
			 * message menu's **Change sprite**. `sprite: null` clears it.
			 * Runs `core:spec/show-sprite`: receipted, emits `sprite-shown`,
			 * and a picker never overwrites it afterwards.
			 */
			namespace SetSprite {
				interface Params {
					id: number
					sprite: { set: string; label: string } | null
				}
				interface Response {
					sessionMessage?: SelectSessionMessage
					error?: string
				}
			}
			namespace SwipeLeft {
				interface Params {
					id: number
				}
				interface Response {
					sessionMessage?: SelectSessionMessage
					error?: string
				}
			}
			namespace SwipeRight {
				interface Params {
					id: number
				}
				interface Response {
					sessionMessage?: SelectSessionMessage
					error?: string
				}
			}
			namespace TogglePin {
				interface Params {
					id: number
				}
				interface Response {
					sessionMessage?: SelectSessionMessage
					error?: string
				}
			}
			namespace Cancel {
				interface Params {
					sessionId: number
					/** The specific message the Stop button was clicked on. Optional
					 * for backwards compatibility — omitting it falls back to
					 * cancelling every generating message in the session. */
					id?: number
				}
				interface Response {
					success?: string
					error?: string
				}
			}
			namespace Stream {
				interface Params {
					enabled: boolean
					sessionId: number
				}
				interface Response {
					success?: string
					error?: string
				}
			}
		}

		/**
		 * 🚧 Starter lorebooks (PLAN-lorebook-kinds §B): static templates a new
		 * lorebook — or a new session's notes — is copied from. Shipped kits
		 * are SDK primers; admin kits are lorebook rows of book kind
		 * `starter_kit`.
		 */
		namespace StarterKits {
			/** Which kit to start from: a shipped one by primer id, an admin one by its row. */
			type Ref = { primerId: string } | { lorebookId: number }
			/** One kit as the pickers show it. */
			interface Card {
				/** `book:<lorebook id>`, or `primer:<primer id>` for a primer with no row yet — what `starterKits:clone` takes. */
				id: string
				/** Core's catalogue, a plugin's, or one of the pub's admins. */
				source: "core" | "plugin" | "admin"
				name: string
				description: string
				/** The Rules a book made from it plays. */
				rulesId: string
				rulesName: string
				counts: { entries: number; places: number; cast: number }
				/** The admin who made it. Admin kits only. */
				ownerName?: string
				/** The asker made it, and edits it in place. Admin kits only. */
				mine?: boolean
				/** A primer imported as an immutable row: its owner (`core` or a plugin id), its slug, and whether an administrator switched it off. Absent on admin kits and on a primer with no row yet. */
				provided?: { pluginId: string; slug: string; disabled: boolean }
			}
			/** `starterKits:list` — every signed-in person. */
			namespace List {
				interface Params {
					/** Admins only (ignored for anyone else): also list the provided rows an administrator disabled. */
					includeDisabled?: boolean
				}
				interface Response {
					/** Shipped kits first, then admin kits by name. */
					kits: Card[]
				}
			}
			/** `starterKits:saveFromBook` — admins, their own book: a snapshot as a new admin kit. */
			namespace SaveFromBook {
				interface Params {
					lorebookId: number
					/** Absent: the book's name. */
					name?: string
				}
				interface Response {
					kit: Card
				}
			}
			/** `starterKits:clone` — admins: a new admin kit from any kit. */
			namespace Clone {
				interface Params {
					/** A card's `id`. */
					id: string
					/** Absent: "‹Kit› (copy)". */
					name?: string
				}
				interface Response {
					kit: Card
				}
			}
			/** `starterKits:delete` — admins: an admin kit, whoever made it. */
			namespace Delete {
				interface Params {
					lorebookId: number
				}
				interface Response {
					lorebookId: number
					/** The deleted card's `id`. */
					id: string
				}
			}
		}

		// Lorebooks namespace
		namespace Lorebooks {
			/** A lorebook row as the wire carries it. */
			type WireLorebook = SelectLorebook
			/**
			 * 🚧 `lorebooks:settleImprint` (RF fix 4, 2026-10-23): an entry's
			 * note *Written by a reply that was since replaced* — **Revert**
			 * puts back what the field held before (an entry the reply added
			 * is removed), **Keep** leaves it; the note goes either way. For
			 * whoever may edit the book. The book's list follows.
			 */
			namespace SettleImprint {
				interface Params {
					/** `LorebookEntry.keptImprints[].id`. */
					imprintId: number
					choice: "revert" | "keep"
				}
				interface Response {
					imprintId: number
					lorebookId: number
					choice: "revert" | "keep"
				}
				interface ErrorResponse {
					imprintId?: number
					error: string
				}
			}
			/**
			 * A lorebook's story time (DESIGN-story-time P5 + the lorebook
			 * clock): its declared calendar (`null` = free-form) and every
			 * line's clock (`null` = none stored; the line's now is its newest
			 * history entry). Every event of the family replies with the whole
			 * of it, `lorebookId` top-level for the interest gate.
			 */
			interface StoryClock {
				year: number
				month?: number | null
				day?: number | null
				hour?: number | null
				minute?: number | null
			}
			interface BookStoryTime {
				lorebookId: number
				calendar: SdkStoryCalendar | null
				clocks: {
					main: StoryClock | null
					branches: { branchId: number; clock: StoryClock | null }[]
				}
				/**
				 * Each line's **present** as read (DESIGN-story-time P3): its
				 * clock, else its newest history entry, else `null`. What a
				 * session with no clock of its own follows, and where its
				 * first set or step starts from.
				 */
				presents: {
					main: StoryClock | null
					branches: { branchId: number; present: StoryClock | null }[]
				}
				/**
				 * 🚧 Where a NEW session on this book would start: the line it
				 * follows by default (`branchId`, null = main), the date it begins
				 * on (`date`, null for `undated` and `asks`) and why (`cause`, as
				 * `storyStartOf`). `today` is today in the asking user's time zone.
				 */
				start: {
					branchId: number | null
					date: StoryClock | null
					cause: "undated" | "present" | "latest" | "today" | "asks"
				}
				/**
				 * 🚧 ★ name. Where a fork made at now from each line starts (`forkDateFor`): the later of the
				 * line's present and the latest dated row it reads. `null` when the lorebook keeps no timeline
				 * or nothing on the line is dated: the person chooses the date.
				 */
				forkAtNow?: { main: StoryClock | null; branches: { branchId: number; date: StoryClock | null }[] }
			}
			namespace StoryTime {
				interface Params {
					lorebookId: number
				}
				type Response = BookStoryTime
			}
			/**
			 * The book's lines alone (plan B6, contract E-6): main first (`id`
			 * null, named "main"), then each branch — for a surface that reads
			 * a line's ancestor chain or names its lines and needs nothing
			 * else of the book's amendments. Scoped on `lorebookId`; re-sent
			 * by a fork, a rename and a delete of a line.
			 */
			namespace Lines {
				interface Params {
					lorebookId: number
				}
				interface Line {
					id: number | null
					name: string
					forkedFromBranchId: number | null
					forkYear: number | null
					forkMonth: number | null
					forkDay: number | null
					/** How many characters have a Memory on this line (a member and its overlay count once; versions written on the line itself are not counted). */
					memoryCharacters: number
					/** At least one of those Memories is dated later than this line's fork date. */
					memoryLaterThanFork: boolean
				}
				interface Response {
					lorebookId: number
					lines: Line[]
				}
			}
			/**
			 * 🚧 The line picker's read (line navigator, nav-1a): only what the
			 * picker lacks from `lorebooks:lines` and `lorebooks:storyTime` —
			 * each line's dated points and the asker's own sessions on it.
			 * Names, fork points, presents and the calendar are joined on the
			 * client. Asked when the picker opens, never re-sent by a write.
			 * Scoped on `lorebookId`. A lorebook with its timeline off has no
			 * points. Lines in `lorebooks:lines` order: main first (`id` null).
			 */
			namespace LineSpans {
				interface Params {
					lorebookId: number
				}
				interface Point {
					year: number
					month: number | null
					day: number | null
					/** The day's first row, history before amendment before version. */
					kind: "history" | "amendment" | "version"
					/** That row's words: a history entry's title, else what the amendment is to. */
					label: string
				}
				interface Line {
					/** Null is main. */
					id: number | null
					/** One per distinct date on the line's own rows, oldest first; the latest kept when capped. */
					points: Point[]
					/** Every distinct date on the line's own rows, before any cap. */
					pointCount: number
					/** The asker's own sessions that read this line. */
					sessions: { id: number; name: string | null }[]
				}
				interface Response {
					lorebookId: number
					lines: Line[]
				}
			}
			/** The preflight: what a proposed calendar would strand. Writes nothing. */
			namespace CheckCalendar {
				interface Params {
					lorebookId: number
					calendar: SdkStoryCalendar | null
				}
				interface Stranded {
					key: string
					label: string
					year: number
					month?: number | null
					day?: number | null
					problem: string
				}
				interface Response {
					lorebookId: number
					/** What is wrong with the calendar itself. */
					problems: string[]
					/** Dated rows it cannot place; the switch waits until empty. */
					stranded: Stranded[]
				}
			}
			namespace SetCalendar {
				interface Params {
					lorebookId: number
					/** `null` returns the book to free-form. */
					calendar: SdkStoryCalendar | null
				}
				type Response = BookStoryTime
			}
			namespace SetClock {
				interface Params {
					lorebookId: number
					/** `null` = main. */
					branchId: number | null
					/** `null` clears it. */
					clock: StoryClock | null
				}
				type Response = BookStoryTime
			}
			namespace List {
				interface Params {}
				interface Response {
					lorebookList: (Partial<WireLorebook> & {
						/** Non-archived entries of every type. */
						entryCount?: number
						/** Non-archived entries, keyed by entry type id. */
						entryCounts?: Record<string, number>
						/**
						 * A book another person **shared** with the asker
						 * (PLAN-private-messages §6.7): read-only workspace and
						 * Duplicate. Absent on the asker's own books.
						 */
						isSharedWithMe?: boolean
						/** The sharer's display name (else username). Shared rows only. */
						ownerName?: string | null
						/** 🚧 (M2e) Present exactly when this is a provided book whose owner is present: Delete is refused. A disabled book is not listed, so `disabled` reads false here. 🚧 (m3b-F) `pluginName` is who the book comes with — the plugin's display name (`plugins.name`, else its id); `null` for core ("Serene Pub"), the same value and meaning as `readOnly.pluginName`. */
						provided?: {
							disabled: boolean
							pluginName: string | null
						}
						/** 🚧 (s22-V, ★§22-3) How each enabled genre rates the book's own rules (`rulesetFitReader`, the Rulesets view's same words). Absent for a book on Freeform (it brings no rules: the session chooses), for unregistered rules, and when no genre speaks. */
						rulesetFitByGenre?: import("$lib/server/rulesets/genreFit").RulesetGenreFit[]
						/** 🚧 Present exactly when this is a live provided lorebook (its own provided mark, owner present; any kind, a primer row included): every edit is refused, the enabling administrator's too; make your own copy. Same meaning as a shipped prompt's `readOnly`. `pluginName` names who it comes with — `null` for core ("the pub"); `primerRowEditRefusal` (`$lib/shared/lorebooks/primerRow`) words it. */
						readOnly?: { pluginName: string | null }
						/** The cover image's address; null when the book has none. */
						coverMedia?: AvatarMedia | null
						/**
						 * 🚧 How the asker reads this book (lane A3): `owner` writes,
						 * `shared` reads and duplicates only. The ONE field the
						 * client derives read-only from: read-only is `bookAccess !==
						 * "owner"` or `readOnly`. Every row carries it.
						 */
						bookAccess?: "owner" | "shared" | "admin"
						/**
						 * 🚧 The asker's own sessions that read this book (DC
						 * walk 6): the header's "Read by" when no session that
						 * reads it is open. Newest first.
						 */
						readBy?: { id: number; name: string | null }[]
					})[]
				}
			}
			/**
			 * 🚧 pr-6 (B §B-3, R-f): the asker's own books — each session's
			 * "Session notes" — for the Lorebooks view's own section. Never in
			 * `lorebooks:list`, so never in a picker.
			 */
			namespace SessionNotes {
				interface Params {}
				interface Response {
					books: (List.Response["lorebookList"][number] & {
						/** The session this book is the own book of. */
						sessionId: number
						sessionName: string | null
						/** The shared book it overlays; null when the session reads none. */
						attached: { id: number; name: string } | null
						/**
						 * 🚧 The notes hold something the session wrote, beyond
						 * the base versions of its seated characters' members
						 * (owner 2026-11-13, "Only notes with something in
						 * them"). Every row is sent; the section draws only
						 * these, so an unwritten book still opens by id.
						 */
						notesWritten: boolean
					})[]
				}
			}
			namespace Get {
				interface Params {
					id: number
				}
				/**
				 * The book's own row and its tags — what Book settings reads
				 * and edits. Entries and cast members are not on it: they have
				 * their own reads (`entries:list`, `lorebooks:bindingList`).
				 */
				interface Response {
					lorebook:
						| (WireLorebook & {
								tags: string[]
								/** The people the owner shared it with. Owner only. */
								sharedWith?: ConversationPerson[]
								/**
								 * 🚧 What switching the Timeline off would hide: Book settings' prompt. Owner only.
								 */
								timelineCounts?: {
									datedChanges: number
									historyEntries: number
									beginnings: number
									presences: number
									clockSet: boolean
								}
								/** True when the asker reads it through a share. */
								isSharedWithMe?: boolean
								/** The sharer's display name. Shared reads only. */
								ownerName?: string | null
								/** 🚧 (M2e) Present exactly when this is a provided book whose owner is present; `disabled` is true for a book a session still reads. */
								provided?: { disabled: boolean }
								/** 🚧 Present exactly when this is a live provided lorebook (its own provided mark, owner present; any kind, a primer row included): every edit is refused, the enabling administrator's too; make your own copy. Same meaning as a shipped prompt's `readOnly`. `pluginName` names who it comes with — `null` for core ("the pub"); `primerRowEditRefusal` (`$lib/shared/lorebooks/primerRow`) words it. */
								readOnly?: { pluginName: string | null }
								/** The cover image's address; null when it has none. */
								coverMedia?: AvatarMedia | null
								/**
								 * 🚧 How the asker reads this book (lane A3): `owner`
								 * writes; `shared` (and `admin`) read only — every
								 * write refuses them. The ONE field the client derives
								 * read-only from. Always present on a found book.
								 */
								bookAccess?: "owner" | "shared" | "admin"
						  })
						| null
					/**
					 * The id that was asked for — the interest scope, on EVERY
					 * reply (`scopedReplies.test.ts` requires it).
					 *
					 * ⚠ The NOT-FOUND reply is the one that cannot do without
					 * it: there is no lorebook to read an id off when the answer
					 * is null, and without it that reply could only reach a BARE
					 * `lorebooks:get` key — which matches every other book's
					 * reply too. Same treatment as `sessions:get`.
					 */
					lorebookId: number
				}
			}
			/**
			 * 🚧 `lorebooks:library` — the book's ‹Rules› library (§C): its
			 * name in the interface ("Vis Itineris library"; null with none), its
			 * source line, and its pieces for the book's entryable lists.
			 */
			namespace Library {
				interface Params {
					lorebookId: number
				}
				interface Response {
					lorebookId: number
					name: string | null
					source: { document: string; licence: string } | null
					rows: {
						typeId: string
						repertoireId: string
						id: string
						version: string
						piece: Record<string, unknown>
						source?: { document: string; licence: string }
					}[]
				}
			}
			/** 🚧 `lorebooks:rulesChoices` — the Rules a book may be told by. */
			namespace RulesChoices {
				interface Params {}
				interface Response {
					/** Every installed ruleset, Freeform first. */
					choices: RulesChoice[]
					/** A new book's rules when none are chosen. */
					defaultId: string
				}
			}
			namespace Create {
				interface Params {
					name: string
					/**
					 * 🚧 The book's **Rules** (`lorebooks.primary_ruleset`): an
					 * installed ruleset id, else refused. Absent: Freeform.
					 * Not read when `starterKit` is sent: the kit's Rules win.
					 */
					primaryRuleset?: string
					/**
					 * 🚧 Start from a starter lorebook: the kit is copied whole into
					 * the new book (its cast's cards made, or copied, for the
					 * asker). `name` empty takes the kit's name.
					 */
					starterKit?: StarterKits.Ref
					/**
					 * 🚧 The new book's **Timeline** switch; absent = on. Not read
					 * when `starterKit` is sent.
					 */
					timelineEnabled?: boolean
					/**
					 * The asker's id for this create, echoed on the broadcast
					 * and on `lorebooks:create:error`, so the one surface that
					 * asked claims the answer (several in a tab wait on it).
					 */
					requestId?: string
				}
				interface Response {
					lorebook: WireLorebook
					/** The `requestId` the create was sent with, when it had one. */
					requestId?: string
				}
			}
			namespace Update {
				interface Params {
					/**
					 * `tags` absent leaves the book's tags alone; a list
					 * (empty included) replaces them.
					 */
					lorebook: UpdateLorebook & { tags?: string[] }
					/**
					 * The cover image: a picture replaces it, `null` clears
					 * it, absent leaves it. (`lorebook.coverMediaId` is never
					 * written here — a whole row sent back from a stale read
					 * would otherwise undo a newer cover.)
					 */
					coverFile?: Buffer | null
					/**
					 * 🚧 The book's **Rules**, sent only when changed (never
					 * read off `lorebook`): an installed ruleset id. Sessions
					 * already reading the book keep the rules they started on;
					 * new ones adopt these. Refused for a session's own notes.
					 */
					primaryRuleset?: string
					/**
					 * 🚧 The book's own **lore write mode** (`full` · `review` ·
					 * `off`), sent only when changed. It only tightens the
					 * owner's own mode. Refused for a session's own notes.
					 */
					loreWriteMode?: string
					/**
					 * 🚧 The book's **Timeline** switch, sent only when changed (never read off `lorebook`). Off: the book is read as it
					 * stands now, written undated, and its story time does not move; nothing dated is deleted. The book's owner only.
					 * A session's notes that overlay a lorebook follow it and refuse this.
					 */
					timelineEnabled?: boolean
					/**
					 * The asker's id, echoed on the reply (every tab hears
					 * it) and on the refusal, so only the form that saved
					 * says so and leaves its edit mode (plan B8).
					 */
					requestId?: string
				}
				interface Response {
					/** The saved row, with its tags as they now stand and its
					 *  cover image's address. */
					lorebook: WireLorebook & {
						tags: string[]
						coverMedia: AvatarMedia | null
					}
					/** The `requestId` the save was sent with, when it had one. */
					requestId?: string
					/**
					 * 🚧 The forks this save gave a fork date, when it switched the Timeline on (`dateDatelessForks`):
					 * `dated` were given the date of the newest thing they read from the line they left, or, where that
					 * line holds nothing dated, the day before the first dated thing written on the fork itself; `left`
					 * could be given none (nothing dated on them or the line they left, or a date that cannot be stored)
					 * and keep following that line. Counts the lorebook's forks and those of the
					 * session notes that follow its switch. Absent when both are 0 and on every other save.
					 */
					forksDated?: { dated: number; left: number }
				}
			}
			/**
			 * What an overwrite-import deletes, or changes, that the file
			 * cannot bring back, counted before the user chooses Overwrite.
			 */
			interface OverwriteLosses {
				/** Entry and cast amendments (dated changes). */
				amendments: number
				/** Cast presences. */
				presences: number
				/** Branches (lines other than main). */
				branches: number
				/** Scenes captured from a session. */
				sceneLinks: number
				/**
				 * Stats before play on main — one per slot on the book, a cast
				 * member or a place — that a format-1 file cannot carry; 0 for
				 * a file that can.
				 */
				stats: number
				/**
				 * Location entries on main that a format-1 file brings back as
				 * world lore; 0 for a file that carries places.
				 */
				places: number
				/** Item entries on main that a format-1 file brings back as world lore. */
				items: number
				/**
				 * Each session's own stats on the book's places
				 * (`session_location`) — one per slot on each place in each
				 * session — which no file carries, whatever its format.
				 */
				sessionStats: number
				/**
				 * Stat sheets assigned to the book, its cast members or its
				 * places, which no file carries, whatever its format.
				 */
				sheets: number
				/**
				 * What sessions hold of the book's entries — an item a
				 * character carries, the place a character or the party is in
				 * (lore references on `session_cast` and `session` values) —
				 * one per entry held in one slot of one owner in one session.
				 * Every entry comes back new, so an overwrite drops these.
				 */
				sessionLoreRefs: number
				/**
				 * The user's live characters (personas included) the file
				 * embeds under their own uuid with different content — the
				 * import rewrites each from the file's copy, whichever way it
				 * goes.
				 */
				charactersRewritten: number
			}
			namespace Delete {
				interface Params {
					id: number
				}
				/**
				 * Emitted to every view of the person's (bare — not in
				 * `SCOPED_EVENTS`); `lorebooks:list` is re-sent beside it, so
				 * only the tab that asked (LorebookActions) acts on this reply,
				 * matching `id` against the book it asked to delete. The
				 * refusal (`lorebooks:delete:error`) carries `error` alone.
				 */
				interface Response {
					success?: string
					error?: string
					/** The book that went. */
					id?: number
					/** The same book, under the name every lorebook reply uses (plan B5). */
					lorebookId?: number
				}
			}
			namespace Duplicate {
				interface Params {
					lorebookId: number
					/** Defaults to `<name> (copy)`, or `<name> (timeless)` with `timeless`. */
					name?: string
					/** 🚧 Make a timeless copy instead: each entry as it reads now on this line (null is main), undated, Timeline off. */
					timeless?: { branchId: number | null }
					/** The asker's id, echoed on the reply and on the refusal. */
					requestId?: string
				}
				interface Response {
					lorebook: WireLorebook
					/** The asker's `requestId`, when it sent one. */
					requestId?: string
				}
			}
			namespace Export {
				interface Params {
					id: number
					// All default to true (matches the original always-include-
					// everything behavior) when omitted — the binding structure
					// itself (bindings[]) always exports regardless of these
					// flags; they only control whether the embedded character/
					// persona card payloads and the narrativeGraph block are
					// included.
					includeCharacters?: boolean
					includePersonas?: boolean
					includeNarrativeGraph?: boolean
				}
				interface Response {
					blob: Buffer
					filename: string
				}
			}
			namespace Import {
				/**
				 * The book to import: a lorebook file's text, or a card's
				 * book the server is holding (`Characters.HeldCardBook`).
				 */
				type Params = (
					| {
							/**
							 * The lorebook file's text, as read. The server
							 * measures it against
							 * `IMPORT_FILE_CAPS.lorebookBytes` before parsing
							 * it, and reads every accepted shape (SillyTavern,
							 * 0.5.x, a whole card) itself.
							 */
							lorebookJson: string
							heldImportId?: never
					  }
					| {
							/** From a card import's `book`. Only its owner, once. */
							heldImportId: string
							lorebookJson?: never
					  }
				) & {
					/**
					 * The name the person gave the book in the import dialog,
					 * when it differs from the file's. Sent only then, so an
					 * untouched re-import still reads as "unchanged".
					 */
					name?: string
				}
				interface Response {
					// "created": no uuid match, a fresh lorebook was inserted.
					// "unchanged": uuid matched an existing lorebook AND the
					//   content hash matched too — nothing was inserted, the
					//   existing lorebook is returned as-is.
					// "conflict": uuid matched an existing lorebook but the
					//   content differs — nothing was inserted; the client
					//   should prompt via lorebooks:importResolve.
					status: "created" | "unchanged" | "conflict"
					lorebook: WireLorebook | null
					conflict?: {
						existingLorebook: WireLorebook
						/**
						 * The **held import** (NOMENCLATURE §16): the file stays
						 * on the server and the choice names it in
						 * ImportResolve.Params. Only this person can settle
						 * it, once.
						 */
						heldImportId: string
						/** What Overwrite would delete that the file lacks. */
						losses?: OverwriteLosses
					}
					/**
					 * With `created`: what did not finish after the book was
					 * saved — its list refresh, its cast's names, a link the
					 * file carries. The book IS imported; these are shown as a
					 * warning, never as a failed import (same meaning as
					 * `Characters.ImportCard.Response.warnings`).
					 */
					warnings?: string[]
				}
			}
			namespace ImportResolve {
				interface Params {
					action: "overwrite" | "createNew"
					/** From Import.Response.conflict. */
					heldImportId: string
					existingId: number
				}
				interface Response {
					lorebook: WireLorebook
					/** See Import.Response.warnings. */
					warnings?: string[]
				}
			}
			/**
			 * 🚧 One cast version in the member form's column names
			 * (`memberColumnsOfVersion`), with the card it reads from: its
			 * parent card version's card, null = card-less.
			 */
			interface CastVersionColumns {
				/** A card-less version's name; null for a carded one. */
				name: string | null
				aliases: string[]
				summary: string | null
				description: string | null
				personality: string | null
				scenario: string | null
				firstMessage: string | null
				alternateGreetings: string[]
				/** 🚧 The version's own greetings marked for group sessions only. */
				groupOnlyGreetings: string[]
				exampleDialogues: string | null
				/** 🚧 The version's own post-history instructions, kept while the field follows the card. */
				postHistoryInstructions: string | null
				/** 🚧 The version's own creator notes, kept while the field follows the card. */
				creatorNotes: CharacterCreatorNotes | null
				/** 🚧 The version's own likeness, kept while the field follows the card. */
				likeness: CharacterLikenessInput | null
				faceMediaId: number | null
				retold: SelectLorebookBinding["retold"]
				ownName: string | null
				ownNickname: string | null
				timbre: SelectLorebookBinding["timbre"]
				spriteSet: string | null
				nodeState: SelectLorebookBinding["nodeState"]
				nodeVisibility: SelectLorebookBinding["nodeVisibility"]
				characterId: number | null
			}
			/**
			 * 🚧 What a cast member row carries beside its columns (lane
			 * cv-member2). The row's frozen columns, `characterId` and
			 * `character` are those of **the cast version in force at the
			 * book's present on main** — "the most recently active" (owner
			 * 2026-11-06); Save writes it.
			 */
			interface CastRowVersion {
				/** 🚧 The cast version the row's columns are. Null only for a member with no version (a logged error). */
				castVersionId: number | null
				/** 🚧 The member's base version (undated, main, no life point): what *From the beginning* saves. Null when the member has none. */
				baseVersionId: number | null
				/** 🚧 The member's base version's Memory (empty by default): what From the beginning's Memory fold shows. Null when the member has none. */
				baseMemory?: CastMemory | null
				/** 🚧 That version's own greetings marked for group sessions only. */
				groupOnlyGreetings: string[]
				/** 🚧 The shown version's own post-history instructions (a version-only field; no row column). */
				postHistoryInstructions: string | null
				/** 🚧 The shown version's own creator notes (a version-only field; no row column). */
				creatorNotes: CharacterCreatorNotes | null
				/** 🚧 The shown version's own likeness (a version-only field; no row column). */
				likeness: CharacterLikenessInput | null
				/**
				 * 🚧 The member's base version (undated, main, no life point),
				 * in column names: what the member reads before its first
				 * change. The client folds the Changes rows' `columns` over it
				 * at a moment. Null when the member has no base.
				 */
				baseColumns: CastVersionColumns | null
				/** 🚧 The card version the shown version reads from; null = card-less. */
				cardVersion: Characters.CardVersionSummary | null
				/** 🚧 That card's current version (its highest number); null = card-less. */
				cardCurrentVersion: Characters.CardVersionSummary | null
				/** 🚧 The shown version reads an older version of its card than the current one: the Update offer. */
				behindCard: boolean
			}
			/** 🚧 One cast member as the member page and the cast lists get it. */
			type CastMemberRow = SelectLorebookBinding &
				CastRowVersion & {
					character?: SelectCharacter | null
					persona?: SelectCharacter | null
				}
			namespace BindingList {
				interface Params {
					lorebookId: number
				}
				interface Response {
					lorebookId: number
					// Matches the `with: { character: true, persona: true }`
					// query in registerLorebookHandlers' "lorebooks:bindingList"
					// handler (lorebooks.ts).
					lorebookBindingList: CastMemberRow[]
					/**
					 * 🚧 The book's present on main (its story clock, else the
					 * newest dated history entry; `bookPresentOf`); null when it
					 * has neither. The rows' columns are read there; the client
					 * reads "now" on main there too.
					 */
					present: {
						year: number
						month: number | null
						day: number | null
					} | null
				}
			}
			namespace BindingsForCharacter {
				interface Params {
					characterId: number
				}
				interface Response {
					characterId: number
					// Distinct lorebooks that have a binding referencing this
					// character — the candidate list for charactersExportCard's
					// optional lorebookId, NOT the same as character.lorebookId.
					// 🚧 Never a session's notes (owner 2026-11-13).
					lorebooks: { id: number; name: string }[]
					/**
					 * The cast members this card is, in the asker's own books,
					 * with the card fields each retells (PLAN-cast-retold-fields)
					 * — the card editor's banner. Stored flags, not a dated
					 * reading.
					 */
					members: {
						lorebookId: number
						/** The book's name; for a session's notes, `sessionNotesName` of the session's current name. */
						lorebookName: string
						/**
						 * 🚧 The session whose notes hold this member; null in a
						 * lorebook. Notes members stay for the editing sentence
						 * and are left out of the cast line's lead, count and
						 * update offers (owner 2026-11-13).
						 */
						ownBookSessionId: number | null
						castId: number
						retold: RetoldField[]
						/**
						 * The fields this member still reads from the card
						 * — what editing the card changes for them.
						 */
						followsCard: RetoldField[]
						/**
						 * The member's name in that book as it is shown: the
						 * `memberShownName` rule against this card (its own
						 * name or nickname over the card's), the rule
						 * `memberAsRead` reads by.
						 */
						memberName: string
						/** 🚧 The card version the member's shown version reads from; null = card-less there. */
						cardVersion: Characters.CardVersionSummary | null
						/** 🚧 That card's current version; null = card-less there. */
						cardCurrentVersion: Characters.CardVersionSummary | null
						/** 🚧 The member reads an older version of the card: the Update offer. */
						behindCard: boolean
					}[]
				}
			}
			/**
			 * 🚧 `lorebooks:memberOfSeat` — the cast member one seat of a
			 * session seats, for a press on a person's name in the session.
			 * Asked by the session's owner or a guest.
			 */
			namespace MemberOfSeat {
				interface Params {
					sessionId: number
					/**
					 * A seat ref: `character:<cardId>`, `seated-member:<memberId>`
					 * or `player-seat:<id>`, resolved inside this session.
					 */
					ref: string
				}
				interface Response {
					/** The request's session, echoed so the asker can match the reply. */
					sessionId: number
					/** The request's ref, echoed. */
					ref: string
					/**
					 * The member the seat seats. Null when there is no such
					 * seat or no member seated there yet (the caller opens the
					 * card then).
					 */
					member: {
						castMemberId: number
						lorebookId: number
						/**
						 * Whether the asker can open this member's book in their
						 * Lorebooks view. False for a guest without a share and
						 * for anyone reaching into another person's session notes.
						 */
						opensInBook: boolean
						/**
						 * The read-only sheet the session draws instead; present
						 * only when `opensInBook` is false. Name, face and the
						 * parts the member tells in its own words — nothing else.
						 */
						sheet: {
							name: string
							nickname: string | null
							shownName: string
							/** The face the session draws the member with, as `memberAsRead` gives it. */
							faceMediaId: number | null
							/** Retold parts the member tells itself (not following the card), in retold-field order. */
							ownWords: { field: RetoldField; texts: string[] }[]
						} | null
					} | null
				}
			}
			namespace CreateBinding {
				interface Params {
					lorebookBinding: InsertLorebookBinding
					/**
					 * The asker's id, echoed on the broadcast and on the
					 * refusal, so only the surface that asked says how it
					 * went (plan B8).
					 */
					requestId?: string
				}
				interface Response {
					/** The `requestId` the create was sent with, when it had one. */
					requestId?: string
					lorebookBinding: SelectLorebookBinding
					/**
					 * The book already held this character or persona, so the
					 * row above is the one it already had, not a new one. Only
					 * ever true for a bound row: a background row has no entity
					 * to resolve through and is always created.
					 */
					existing: boolean
				}
			}
			namespace UpdateBinding {
				interface Params {
					/** `groupOnlyGreetings` goes onto the version, never the row. */
					lorebookBinding: UpdateLorebookBinding & {
						groupOnlyGreetings?: string[]
						/** 🚧 Post-history instructions go onto the version, never the row; text or null. */
						postHistoryInstructions?: string | null
						/** 🚧 Creator notes go onto the version, never the row; null sends none. */
						creatorNotes?: CharacterCreatorNotes | null
						/** 🚧 Likeness goes onto the version, never the row; null sends none. */
						likeness?: CharacterLikenessInput | null
					}
					/**
					 * 🚧 Also write these changes onto the member's later
					 * authored cast versions on that line (a session-written
					 * one keeps its words).
					 */
					changeLaterVersions?: boolean
					/** 🚧 The cast version this save writes. Only the member's base version is accepted (a dated version is saved with `amendments:update`). Absent: the version in force at the book's present on main, as before. */
					castVersionId?: number
				}
				interface Response {
					lorebookBinding: CastMemberRow
					/** 🚧 Per later cast version: how many took the change, how many kept their words. */
					laterVersions?: { changed: number; kept: number }
				}
			}
			/**
			 * 🚧 `lorebooks:updateMemberToCardVersion` — **Update ‹member› to
			 * card ‹label›**: the member's versions on an older version of its
			 * card move to that card's current version
			 * (`updateMemberToCardVersion`, under the book's lock). The book's
			 * owner only. Answers the member as the cast list now has it.
			 */
			namespace UpdateMemberToCardVersion {
				interface Params {
					castId: number
				}
				interface Response {
					lorebookId: number
					castId: number
					/** How many of the member's versions moved. */
					moved: number
					/** The card version they moved to. */
					cardVersion: Characters.CardVersionSummary
					lorebookBinding: CastMemberRow
				}
			}
			/**
			 * Upload a picture as a cast member's **face** (PLAN-cast-retold-
			 * fields): stored as lorebook-owned media (`files.lorebook_id`),
			 * set as the member's `faceMediaId`, and `retold.face` turned on.
			 * Replies with the member's row; `lorebooks:updateBinding` is
			 * broadcast as for any member edit.
			 */
			namespace UploadMemberFace {
				interface Params {
					/** The cast member (`lorebook_bindings.id`). */
					castId: number
					imageFile: Buffer | Uint8Array | ArrayBuffer
					mimeType?: string
				}
				/**
				 * The stored picture, NOT a member change: the form picks it
				 * into its draft like a gallery picture, and Save (or Save as
				 * of a date) writes the face (review 2026-10-13).
				 */
				interface Response {
					castId: number
					lorebookId: number
					mediaId: number
				}
			}
			/**
			 * The pictures a book's cast may wear that belong to the book: its
			 * uploads, and any face its members wear that is not a card's
			 * gallery picture. Newest first. The book's owner only.
			 */
			namespace ListMemberFaces {
				interface Params {
					lorebookId: number
				}
				interface Response {
					lorebookId: number
					mediaIds: number[]
				}
			}
			namespace ResolveOrCreateBindingByName {
				interface Params {
					lorebookId: number
					name: string
					/** Client-generated correlation id, echoed back verbatim in the response */
					requestId: string
					/**
					 * The session a summarize is saving from, when it is one: under the
					 * lorebook owner's lore write mode Off the name is refused before it
					 * adds a cast member (plan A22). Absent — the lorebook's own screens.
					 */
					sessionId?: number
				}
				interface Response {
					/** The book it resolved in (plan B5: every lorebook reply names it). */
					lorebookId: number
					lorebookBindingId: number
					created: boolean
					requestId: string
				}
			}
		}

		/**
		 * Binding suggestions — names the story used that resolve to nothing.
		 *
		 * The candidates are **derived** on every `list` from the open tier of
		 * `entry_annotations` / `message_annotations`; the *status* is stored,
		 * because what a human said about a candidate is not in the text (plan
		 * §1). Every payload names its lorebook or a row that belongs to one, and
		 * the server checks ownership on each — a suggestion quotes a line of the
		 * owner's transcript.
		 */
		namespace BindingSuggestions {
			/** One row: the derived evidence and the stored decision, side by side. */
			interface Suggestion {
				id: number
				lorebookId: number
				/** `open:<normalized>` — the annotation key, verbatim. */
				entityKey: string
				/** The key without its tier prefix. */
				name: string
				/** The fullest surface form any source used — what to display. */
				surface: string
				status: "pending" | "ignored" | "added"
				/** Total mentions across every source that named it. */
				occurrences: number
				/** How many distinct entries/messages named it. */
				sourceCount: number
				/** ISO. The earliest and latest SOURCE timestamps, not scan times. */
				firstSeenAt: string
				lastSeenAt: string
				/** One line of the passage that named it, so a decision needs no hunting. */
				exampleContext: string
				/** `entry` | `message` | `''`. Provenance for the line above. */
				exampleSourceKind: string
				exampleSourceId: number | null
				/** What `add` created; null until then, and again if it is deleted. */
				resolvedBindingId: number | null
				/** ISO. When a human moved it off `pending`. */
				decidedAt: string | null
				/**
				 * ⚠ Whether the latest scan still derives it.
				 *
				 * A decision outlives its evidence — the passage was edited, or
				 * the vocabulary widened until the name resolves. The log keeps
				 * the row; this is what stops the UI claiming the story still
				 * says it.
				 */
				stillPresent: boolean
			}

			/** How much of the book the background annotation lane has walked. */
			interface Coverage {
				entries: { annotated: number; total: number }
				messages: { annotated: number; total: number }
			}

			/**
			 * The response every one of these handlers answers with.
			 *
			 * ⚠ `scanned` is not decoration. Annotation runs in the background,
			 * so an empty `suggestions` has two meanings — *"nothing to add"* and
			 * *"not looked yet"* — and only one of them is safe to render as an
			 * empty list. `outstanding` says how many sources the lane still
			 * owes, which is the partial case between them.
			 */
			interface ListResult {
				lorebookId: number
				suggestions: Suggestion[]
				/** False when no source of either kind carries a fresh annotation. */
				scanned: boolean
				/** Sources that exist but have no fresh annotation yet. */
				outstanding: number
				coverage: Coverage
			}
			namespace List {
				interface Params {
					lorebookId: number
				}
				type Response = ListResult
			}
			namespace Ignore {
				interface Params {
					id: number
				}
				interface Response extends ListResult {
					/** Echoed, so a late answer is not attributed to another row. */
					ignoredId: number
				}
			}
			namespace Unignore {
				interface Params {
					id: number
				}
				interface Response extends ListResult {
					restoredId: number
				}
			}
			namespace Add {
				interface Params {
					id: number
					/**
					 * An override of the suggestion's surface form.
					 *
					 * Optional: the normalised open-tier key is lowercased, so
					 * capitalising a name before accepting is the ordinary case.
					 * Trimmed, capped and never allowed to be empty server-side;
					 * everything else about the created row is server-derived.
					 */
					name?: string
				}
				interface Response extends ListResult {
					addedId: number
					lorebookBinding: SelectLorebookBinding
				}
			}
		}

		/**
		 * Lorebook entries — one namespace, every declared type.
		 *
		 * `WorldLoreEntries`, `CharacterLoreEntries` and `HistoryEntries` were
		 * three copies of this with three row shapes; `typeId` carries what the
		 * three namespaces used to carry, and `LorebookEntry<T>` is the one shape,
		 * branded by it. **Every payload names its type**, because that is what
		 * scopes the read or the write: a world lore id presented to a history
		 * update finds no row rather than being edited through the wrong shape.
		 */
		namespace Entries {
			namespace List {
				interface Params {
					lorebookId: number
					typeId: EntryTypeId
				}
				interface Response {
					lorebookId: number
					typeId: EntryTypeId
					/**
					 * 🚧 History entries only: `unfiledSceneCount` is how many
					 * scenes not yet compiled (`scenes.history_entry_id` null) a
					 * compile of this entry would take in — the unfiled scenes the
					 * entry's own line reads (main's shared ones and that line's
					 * chain) whose day's entry is this one (`unfiledScenesByEntry`).
					 * Absent when there are none. Projected,
					 * never written from a client; sent by the book's list only.
					 */
					entryList: Array<
						LorebookEntry & { unfiledSceneCount?: number }
					>
				}
			}
			namespace Create {
				interface Params {
					entry: NewLorebookEntry & Partial<EntryTimeWire>
					/**
					 * The session this row is written from, when it is a
					 * session write (a summarize's save). The session must be
					 * the writer's own and read this book. The row then lands on
					 * the session's line — the session decides, whatever
					 * `entry.branchId` says — and a dated row sent with no date
					 * is dated at the session's story now.
					 */
					sessionId?: number
					/**
					 * For character lore: the character whose cast member the
					 * entry is private to. The member is found, or added, in the
					 * same write as the entry — a refused write adds no one —
					 * and it wins over any `entry.lorebookBindingId`.
					 */
					lorebookBindingCharacterId?: number
					/**
					 * The summarize review this save keeps (a
					 * `session_summarize` activity of the writer's, for this
					 * book, still in review). Only that makes the row
					 * machine-written (`provenance: "summarizer"`); the server
					 * checks the activity, so naming one claims nothing.
					 */
					activityId?: string
				}
				interface Response {
					entry: LorebookEntry
				}
			}
			namespace Update {
				interface Params {
					entry: LorebookEntryPatch & Partial<EntryTimeWire>
					/** The asker's id, echoed on the reply and the refusal so the one surface that asked claims them. */
					requestId?: string
				}
				interface Response {
					entry: LorebookEntry
					/** The asker's id, echoed on the reply and the refusal so the one surface that asked claims them. */
					requestId?: string
				}
			}
			/**
			 * 🚧 `entries:earmark`: whether a run in progress was shown this
			 * entry and may update it (its **earmark**, `runRegistry.earmark`).
			 * Asked when a form opens an existing entry, on *Check again*, and
			 * once after a refused save; never pushed. For whoever owns the
			 * entry's book. `notice` is the sentence a refused save gives, or
			 * `null` when no run in progress was shown the entry.
			 */
			namespace Earmark {
				interface Params {
					entryId: number
				}
				interface Response {
					entryId: number
					lorebookId: number
					notice: string | null
				}
				interface ErrorResponse {
					entryId?: number
					error: string
				}
			}
			/**
			 * 🚧 `entries:redlines`: an entry's **Edit history**, newest first —
			 * what each saved edit changed, when, and who made it. Asked on
			 * open and again after a restore or a clear; never pushed. For
			 * whoever may open the entry's book; `canRestore` and `canClear`
			 * say what this asker may do with it.
			 */
			namespace Redlines {
				interface Params {
					entryId: number
				}
				interface Response {
					entryId: number
					lorebookId: number
					canRestore: boolean
					canClear: boolean
					redlines: RedlineView[]
				}
				interface ErrorResponse {
					entryId?: number
					error: string
				}
			}
			/**
			 * 🚧 `entries:restoreRedline`: put what one edit-history row changed
			 * back, as a save of its own (recorded, cause `restore`). Answers
			 * with the row asked; the list is sent again as `entries:redlines`.
			 */
			namespace RestoreRedline {
				interface Params {
					redlineId: number
				}
				interface Response {
					redlineId: number
					entryId: number
					lorebookId: number
				}
				interface ErrorResponse {
					redlineId?: number
					error: string
				}
			}
			/**
			 * 🚧 `entries:clearRedlines`: delete one entry's edit history, or
			 * every entry's in a lorebook. The lorebook's owner only.
			 */
			namespace ClearRedlines {
				type Params = { entryId: number } | { lorebookId: number }
				interface Response {
					lorebookId: number
					entryId: number | null
					cleared: number
				}
				interface ErrorResponse {
					entryId?: number
					lorebookId?: number
					error: string
				}
			}
			/**
			 * 🚧 `entries:redlineCount`: how many edit-history rows an entry or
			 * a lorebook keeps, for the clear confirmations. The lorebook's
			 * owner only.
			 */
			namespace RedlineCount {
				type Params = { entryId: number } | { lorebookId: number }
				interface Response {
					lorebookId: number
					entryId: number | null
					count: number
				}
				interface ErrorResponse {
					entryId?: number
					lorebookId?: number
					error: string
				}
			}
			namespace Delete {
				interface Params {
					id: number
					typeId: EntryTypeId
					/** The asker's id, echoed on the reply and the refusal so the one surface that asked claims them. */
					requestId?: string
				}
				interface Response {
					/** The asker's id, echoed on the reply and the refusal so the one surface that asked claims them. */
					requestId?: string
					success?: string
					error?: string
					/**
					 * The book the deleted entry was in, present so the interest
					 * scope can be derived — `{ success }` alone named neither the
					 * row nor its book, so this push could only ever reach a bare
					 * key.
					 */
					lorebookId: number
					/**
					 * The row that went, present so a workspace can tell whose
					 * delete it was without re-reading the list.
					 */
					entryId: number
					/** The deleted row's type, so an entry channel can filter on it. */
					typeId: EntryTypeId
				}
			}
			namespace UpdatePositions {
				interface Params {
					lorebookId: number
					typeId: EntryTypeId
					positions: Array<{ id: number; position: number }>
				}
				interface Response {
					success?: string
					error?: string
					/** Echoed, so an entry channel can tell whose reorder it was. */
					lorebookId: number
					typeId: EntryTypeId
				}
			}
			/**
			 * How much of each kind the book holds — the navigation column's
			 * figures, in one query.
			 *
			 * Keyed by the **pool kind**: a declared type id, plus `scene` and
			 * `cast` for the two doors whose rows are not entries, and `places`
			 * for the entries that are on the map. A kind the book has none of
			 * comes back as 0 rather than absent, so a count that has not
			 * arrived stays distinguishable from a count of none.
			 *
			 * ⚠ `places` is the `core:entry/location` count again (one
			 * definition, shared with the Places board), so summing every
			 * value double-counts places. Counts exclude archived rows and
			 * read the line with its ancestor chain and fork cuts.
			 */
			/** 🚧 `entries:types` — the book's rules lists (PLAN-lorebook-kinds §C). */
			namespace Types {
				interface Params {
					lorebookId: number
				}
				interface Response {
					lorebookId: number
					/** What the book's rules are called ("Vis Itineris"); null when not installed. */
					rulesName: string | null
					types: {
						typeId: string
						/** The list's own label: "Weapons". */
						label: string
						repertoireId: string
						/** The list's piece shape: its entries' own fields. */
						piece: import("@serene-pub/sdk").FieldDecl
						/** Pieces the rules' library offers for it; 0 for none. */
						libraryRows: number
					}[]
					/**
					 * 🚧 ★50 Lists of OTHER rules the book holds entries of, under those
					 * rules' name — listed and counted in the workspace, never added to.
					 */
					otherRules: {
						rulesName: string
						types: {
							typeId: string
							label: string
							repertoireId: string
							piece: import("@serene-pub/sdk").FieldDecl
							libraryRows: number
						}[]
					}[]
				}
			}
			/**
			 * 🚧 `entries:copyFromLibrary` — Edit a copy (§C): the server copies one
			 * library piece into the book. `copied: false` when the line already holds
			 * a copy of it, which is then the answer.
			 */
			namespace CopyFromLibrary {
				interface Params {
					lorebookId: number
					branchId?: number | null
					typeId: string
					pieceId: string
				}
				interface Response {
					entry: import("$lib/shared/entries/types").LorebookEntry
					copied: boolean
				}
			}
			namespace Counts {
				interface Params {
					lorebookId: number
					/**
					 * The line being read. Absent = main.
					 *
					 * ⚠ A count is of what the reader can SEE. Counting every
					 * row would put a fork's entries in main's figures, where
					 * the list beside them shows nothing of the kind.
					 */
					branchId?: number | null
				}
				interface Response {
					lorebookId: number
					/**
					 * The line these figures are of, echoed from the ask
					 * (`null` = main), so a reply for a line the reader has
					 * since left is told apart and dropped.
					 */
					branchId: number | null
					counts: Record<string, number>
				}
			}
			/**
			 * What the newest run of one conversation decided about this
			 * book's entries — the retrieval markers on the list rows.
			 *
			 * ⚠ **Two states, and an absent entry is the third.** `fired` went
			 * into the prompt and `considered` was weighed and left out; an
			 * entry no mechanism reported on is missing from the map, which is
			 * a different fact from either and must not be drawn as a weaker
			 * `considered`.
			 */
			namespace RecentDecisions {
				interface Params {
					lorebookId: number
					/** The conversation whose newest run is being read. */
					sessionId: number
				}
				interface Response {
					/**
					 * Each entry's figures in that turn, off the ranking store
					 * (L1, R58) — what the Read-in line says for the book's
					 * owner without a receipt: rank among the entries judged,
					 * tokens, the key that matched, the budget, and why the turn
					 * left it out.
					 */
					facts?: Record<
						number,
						{
							rank?: number
							of?: number
							tokens?: number
							matched?: string
							budget?: number
							/**
							 * Select's code for the decision that left the entry out
							 * (`ranking_decisions.reason`). Present only when the turn
							 * left it out.
							 */
							reason?: string
							/**
							 * That decision's own sentence (`ranking_decisions.why`).
							 * Present only when the turn left it out and the store has one.
							 */
							why?: string
						}
					>
					lorebookId: number
					sessionId: number
					/** Which run answered, absent when none had a ranking. */
					runId?: string
					decisions: Record<number, "fired" | "considered">
					/**
					 * What the same run did with the narrative graph — the ceiling
					 * line's figures.
					 *
					 * ⚠ **The run's, not one member's.** The relationship mechanism
					 * walks the speaker's whole graph under one ceiling, so these say
					 * how many ties reached the prompt out of how many it walked —
					 * never how many of *this* member's did.
					 *
					 * ⚠ **Absent is the common answer.** Only the ranked mechanism
					 * (`core:query/relationship-search@1`) records figures; the two
					 * sibling nodes publish keyed sections and no diagnostics at all,
					 * so a pipeline built on those reports nothing here and the line
					 * stays absent rather than inventing a denominator.
					 */
					relationships?: {
						/** Ties that reached the prompt. */
						sent: number
						/** Ties the mechanism walked, the link hop's included. */
						considered: number
						/**
						 * The ceiling the node was given. Absent when it declared none,
						 * which is not the same as a ceiling of 0 — that one means the
						 * graph is left out altogether.
						 */
						cap?: number
						/**
						 * The tie type that filled the ceiling, where one plainly did.
						 *
						 * Said only when the cap actually bit and every tie that got
						 * through carries the one type: the receipt keeps what was sent
						 * and not what was cut, so naming a type on a mixed list would
						 * be a guess at which of them lost.
						 */
						cappedType?: string
					}
				}
			}
			/** Only a type declaring an `order` role answers this. */
			namespace IterateNext {
				interface Params {
					id: number
					typeId: EntryTypeId
					/**
					 * The line the new entry lands on (the one being read).
					 * Absent = the source entry's own line.
					 */
					branchId?: number | null
					/**
					 * The asker's id, echoed on the reply (which every tab of
					 * the user hears) and on `entries:iterateNext:error`, so
					 * only the surface that asked opens or toasts it.
					 */
					requestId?: string
				}
				interface Response {
					entry: LorebookEntry
					/** The `requestId` the request was sent with, when it had one. */
					requestId?: string
				}
			}
			/** An entry's Off and Pin marks, and nothing else (L1). Owner or admin. */
			/** The entry-management widget's read (L1, R58): the session's book, with this session's rankings. */
			namespace SessionEntries {
				interface Params {
					sessionId: number
					query?: string
					sort?: "name" | "lastRead" | "timesRead" | "rank"
					filter?: "all" | "fired" | "pinned" | "off"
					/** 🚧 Only entries of these entry types — a state widget's item picker (phase 3c). Empty is every type. */
					typeIds?: string[]
					/**
					 * 🚧 Only these entries — one entry's reading, for Teach it's
					 * buttons (plan A14). An entry the session does not read
					 * (archived there, off its line, dated past its clock) is
					 * absent from the rows. Empty is every entry.
					 */
					entryIds?: number[]
					offset?: number
					limit?: number
					/** Echoed on the answer, so a panel can drop replies to superseded asks. */
					request?: string
				}
				interface Row {
					id: number
					typeId: string
					title: string
					keys: string[]
					off: boolean
					pinned: boolean
					timesJudged: number
					timesIncluded: number
					lastJudgedAt: string | null
					lastIncluded: boolean | null
					lastReason: string | null
					lastRank: number | null
				}
				interface Response {
					sessionId: number
					lorebookId?: number | null
					bookName?: string
					/** The reader is not the book's owner: nothing is shown but whose it is. */
					ownerOnly?: boolean
					rows: Row[]
					total: number
					/** The page actually served — pulled back when the asked one ran past the end. */
					offset?: number
					request?: string
					error?: string
				}
				/** A read refused: the sentence, with the session and the ask's `request` it named. */
				interface ErrorResponse {
					sessionId?: number
					request?: string
					error: string
				}
			}
			namespace SetMarks {
				interface Params {
					entryId: number
					off?: boolean
					pinned?: boolean
					/** The entry lock: written to the stored row at once, never dated. */
					locked?: boolean
					/**
					 * The session asking (plan A14): the reply's marks and
					 * `heldBy` are as that session reads the entry — its line,
					 * at its clock. Absent: main at its head. One the asker
					 * cannot open is refused; one reading another book is
					 * read as absent.
					 */
					sessionId?: number
					/**
					 * Echoed on the reply and on the refusal. The answer
					 * depends on the asking session and reaches every tab of
					 * the person, so an ask settles only on the answer
					 * carrying its own token.
					 */
					request?: string
				}
				interface Response {
					entryId: number
					/** The entry's book — absent on a refusal. */
					lorebookId?: number
					/**
					 * Both marks as the asking session reads the entry (see
					 * `Params.sessionId`) — the base row the write changed,
					 * with the line's amendments applied by the moment.
					 */
					off?: boolean
					pinned?: boolean
					/** The entry lock as stored: it is never dated, so no amendment reads over it. */
					locked?: boolean
					/**
					 * The dated amendment that decides a mark the write asked
					 * for, where it does not read as asked (A14): the base row
					 * was written, and this still wins from `date` on. The
					 * first held of `enabled` (Off) and `constant` (Pin).
					 */
					heldBy?: {
						field: "enabled" | "constant"
						date: {
							year: number
							month: number | null
							day: number | null
						}
						/** `date` spelled through the book's calendar. */
						label: string
						amendmentId: number
					}
					/** The ask's `request`, when it sent one. */
					request?: string
					error?: string
				}
			}
		}

		/**
		 * Dated overlays on an entry or a character card, and the lines of the
		 * story they belong to.
		 *
		 * Ruled 2026-09-23; design of record
		 * `~/.claude/plans/DESIGN-lore-amendments-branches.md`. An amendment says
		 * "from this date, these fields read differently"; resolution is
		 * `$lib/shared/lorebooks/amendments.ts`, which the server and the
		 * workspace both call so the two cannot disagree.
		 *
		 * ⚠ Its OWN namespace rather than `entries:*`, because an amendment
		 * hangs off an entry **or** a character card and neither owns the other.
		 */
		namespace Amendments {
			/** One dated overlay, as the wire carries it. */
			interface Row {
				id: number
				/** NULL = main, the shared line. */
				branchId: number | null
				year: number
				month: number | null
				day: number | null
				/** A partial of the subject's writable columns. */
				fields: Record<string, unknown>
				/** The event that made it true, where there is one. */
				historyEntryId: number | null
				createdAt: string
				updatedAt: string
			}
			interface EntryRow extends Row {
				entryId: number
			}
			/**
			 * An overlay on a CAST MEMBER — the person in this story — not on a
			 * character card, which is a reusable asset several books may
			 * share. Ruled 2026-09-23.
			 *
			 * ⚠ `fields` may carry `characterId`: which card represents this
			 * person is itself a thing that changes over a life, so it is
			 * amendable like any other column.
			 */
			interface CastRow extends Row {
				/** The `lorebook_bindings` row, as the route spells it. */
				castId: number
				lorebookId: number
				/**
				 * Where in their own life this begins, or null for a
				 * world-dated change. A personally-dated overlay applies
				 * only to appearances at or past this point
				 * (`amendmentsForAppearance`).
				 */
				personalPosition: number | null
				/**
				 * 🚧 The whole version in column names, with its parent's card
				 * (`fields` stays what changed from the version before it).
				 */
				columns: Lorebooks.CastVersionColumns
				/** 🚧 The version's Memory (empty by default); the server always sends it, a reader treats an absent one as empty. */
				memory?: CastMemory
				/** 🚧 The version's write order (`character_versions.write_order`): what orders two versions at one date and life point. */
				writeOrder: number
				/** 🚧 The session that wrote this version; null = a person's. */
				sourceSessionId: number | null
				/** 🚧 That session's name, only when the asker may open it; null for a person's version, a deleted session, a session the asker may not open, or a blank name. */
				sourceSessionName: string | null
			}
			/**
			 * Where in their own life a member stands, and when.
			 *
			 * ⚠ Two overlapping presences of one member are TWO of them in the
			 * room. That is the shape's whole purpose; a member with none has
			 * one implicit appearance and reads exactly as they do today.
			 */
			interface Presence {
				id: number
				/** The cast member (`lorebook_bindings` row). */
				castId: number
				branchId: number | null
				/** An age, a chapter — whatever the author counts in. */
				personalPosition: number
				fromYear: number
				fromMonth: number | null
				fromDay: number | null
				/** Absent = it never ends. **Exclusive** when present. */
				untilYear: number | null
				untilMonth: number | null
				untilDay: number | null
				note: string | null
			}
			/** One line of the story that diverged. `main` is never a row. */
			interface Branch {
				id: number
				lorebookId: number
				name: string
				forkedFromBranchId: number | null
				forkYear: number | null
				forkMonth: number | null
				forkDay: number | null
				/** As on `Lorebooks.Lines.Line`; absent from a source that does not count them. */
				memoryCharacters?: number
				memoryLaterThanFork?: boolean
			}

			/**
			 * Every overlay in one book, in ONE message.
			 *
			 * ⚠ Not per entry. The pool resolves every row it draws, so a call
			 * per entry would be a call per row in a list.
			 */
			namespace List {
				interface Params {
					lorebookId: number
				}
				interface Response {
					lorebookId: number
					entries: EntryRow[]
					cast: CastRow[]
					presences: Presence[]
					branches: Branch[]
					/**
					 * 🚧 Only on the broadcast that answers the asker's own cast
					 * `amendments:create` / `update`: per later cast version, how
					 * many took the change and how many kept their words.
					 */
					laterVersions?: { changed: number; kept: number }
				}
			}

			namespace Create {
				interface Params {
					lorebookId: number
					/** Exactly one of these two. */
					entryId?: number
					/** A cast member (`lorebook_bindings` row). */
					castId?: number
					/**
					 * Where in their own life this begins, for a change to a
					 * member. Absent means the world date is the anchor, which
					 * is how every amendment read before appearances existed.
					 */
					personalPosition?: number | null
					branchId?: number | null
					year: number
					month?: number | null
					day?: number | null
					fields: Record<string, unknown>
					historyEntryId?: number | null
					/**
					 * 🚧 Also write these changes onto the member's later
					 * authored cast versions on that line (a session-written
					 * one keeps its words).
					 */
					changeLaterVersions?: boolean
				}
				/** `laterVersions` is on a cast amendment's reply only. */
				type Response = List.Response & {
					/** 🚧 Per later cast version: how many took the change, how many kept their words. */
					laterVersions?: { changed: number; kept: number }
				}
			}

			/**
			 * A re-date MERGES over the stored date: a part left out keeps
			 * its stored value; a month set to null clears the day with it.
			 * An id not in this book is refused, never a silent no-op.
			 */
			namespace Update {
				interface Params {
					lorebookId: number
					id: number
					subject: "entry" | "cast"
					year?: number
					month?: number | null
					day?: number | null
					fields?: Record<string, unknown>
					/**
					 * 🚧 A cast version's Memory (`subject: "cast"` only): a key
					 * left out stays, `null` clears that value. A Memory-only save
					 * is valid. A person may set it on a locked member.
					 */
					memory?: Partial<CastMemory>
					/** Echoed on a refusal, so the asking view shows it and no toast is raised. */
					requestId?: string
					/**
					 * 🚧 Also write these changes onto the member's later
					 * authored cast versions on that line (a session-written
					 * one keeps its words).
					 */
					changeLaterVersions?: boolean
				}
				/** `laterVersions` is on a cast amendment's reply only. */
				type Response = List.Response & {
					/** 🚧 Per later cast version: how many took the change, how many kept their words. */
					laterVersions?: { changed: number; kept: number }
				}
			}

			namespace Delete {
				interface Params {
					lorebookId: number
					id: number
					subject: "entry" | "cast"
				}
				type Response = List.Response
			}

			/**
			 * Forking, switching and deleting a line.
			 *
			 * ⚠ There is no `main` here and never will be. Main is the absence
			 * of a branch id, so "switch to main" is a switch to `null` and
			 * "delete main" is not a sentence.
			 *
			 * ⚠ These answer with the same whole-book list as `list`, for the
			 * same reason the amendment writes do: a branch appearing changes
			 * which amendments a reader can see.
			 */
			/**
			 * Placing a member: from when, at what point of their life, until
			 * when. The same whole-book list comes back, as every write here
			 * does.
			 */
			namespace Place {
				interface Params {
					lorebookId: number
					castId: number
					personalPosition: number
					branchId?: number | null
					fromYear: number
					fromMonth?: number | null
					fromDay?: number | null
					untilYear?: number | null
					untilMonth?: number | null
					untilDay?: number | null
					note?: string | null
				}
				type Response = List.Response
			}

			namespace Unplace {
				interface Params {
					lorebookId: number
					/** A `cast_presences` row. */
					id: number
				}
				type Response = List.Response
			}

			namespace Fork {
				interface Params {
					lorebookId: number
					name: string
					/**
					 * The line being left. NULL = main. A fork of a branch
					 * reads through it: the parent's rows before this fork's
					 * date, the grandparent's before the earlier cut (ruling 5).
					 */
					forkedFromBranchId?: number | null
					/** Where it left. Absent = no cut: it keeps following the line it left. */
					forkYear?: number | null
					forkMonth?: number | null
					forkDay?: number | null
				}
				type Response = List.Response
			}

			namespace RenameBranch {
				interface Params {
					lorebookId: number
					id: number
					name: string
				}
				type Response = List.Response
			}

			/**
			 * ⚠ Removes the line's OWN rows — its amendments, its entries, its
			 * scenes, its edges, its placements — by cascade. Shared rows are
			 * untouched and sessions on it move to main. A branch forked FROM
			 * it forks from its parent instead, at the earlier of the two fork
			 * dates (`forkPastDeleted`), so it reads what it read before less
			 * the deleted line's rows; sessions on those lines get
			 * `state:changed`.
			 */
			namespace DeleteBranch {
				interface Params {
					lorebookId: number
					id: number
				}
				/** `memoryCharactersMoved`: the characters whose Memory was on the line and now remembers as of the line it forked from. */
				type Response = List.Response & { memoryCharactersMoved: number }
			}

			/**
			 * ⚠ Moves entries, for good, from the line they are on to a line it
			 * was forked from (NULL = main). Only the entry's line changes.
			 * Answers with the moved ids; the entry lists follow first.
			 */
			namespace MoveDownTheTree {
				interface Params {
					lorebookId: number
					/** The entries to move, all on one line. */
					entryIds: number[]
					/** The line to move them to, below theirs. NULL = main. */
					branchId: number | null
				}
				interface Response {
					lorebookId: number
					branchId: number | null
					entryIds: number[]
				}
			}
		}

		/**
		 * Completion templates — the delimiters a connection's prompt is wrapped
		 * in, as rows.
		 *
		 * ⚠ **Every handler is admin-only, per handler.** The `/admin` layout gate
		 * is for the person; a row here shapes every prompt this instance sends,
		 * so the check that matters is the one in the handler.
		 */
		namespace CompletionTemplates {
			namespace List {
				interface Params {}
				interface Response {
					/** Built-ins first, then by name — the /admin/sampling ordering. */
					completionTemplatesList: SelectCompletionTemplate[]
				}
			}
			namespace Get {
				interface Params {
					id: number
				}
				interface Response {
					completionTemplate: SelectCompletionTemplate
				}
			}
			namespace Create {
				interface Params {
					completionTemplate: InsertCompletionTemplate
				}
				interface Response {
					completionTemplate: SelectCompletionTemplate
				}
			}
			namespace Update {
				interface Params {
					completionTemplate: UpdateCompletionTemplate
				}
				interface Response {
					completionTemplate: SelectCompletionTemplate
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				/**
				 * Emitted to every view of the person's (bare — not in
				 * `SCOPED_EVENTS`), so each listener filters on the book or the
				 * session it shows.
				 */
				interface Response {
					/** The `requestId` the delete was sent with, when it had one. */
					requestId?: string
					success?: string
					error?: string
					/** The scene that went. */
					id?: number
					/** The book it was in. */
					lorebookId?: number
					/** The session it captured, if any. */
					sessionId?: number | null
				}
			}
			/** The way to a variant of a built-in — /admin/prompts' rule. */
			namespace Clone {
				interface Params {
					id: number
				}
				interface Response {
					completionTemplate: SelectCompletionTemplate
				}
			}
			/**
			 * The connection format picker's options.
			 *
			 * Its own event rather than deriving from `list`, because the picker
			 * wants only what `is_selectable` allows and the changelist wants
			 * everything — and because the two lists drifting is exactly the defect
			 * this replaces: `PromptFormats.options` was a hand-written array beside
			 * the table, with only a test keeping them equal.
			 */
			namespace Options {
				interface Params {}
				interface Response {
					options: { value: string; label: string }[]
				}
			}
		}

		/**
		 * 🚧 Workflows (DESIGN-image-generation §4.10, §4.12) — provider
		 * documents one dialect consumes; ComfyUI graphs with holes today.
		 * Every handler is admin-only.
		 */
		namespace Workflows {
			interface Summary {
				id: number
				name: string
				description: string | null
				dialect: string
				/** A shipped starter: read-only, refreshed on boot. */
				isStarter: boolean
				seedKey: string | null
				outputNode: string | null
				variableCount: number
				updatedAt: string
			}
			interface Row {
				id: number
				seedKey: string | null
				name: string
				description: string | null
				dialect: string
				/** The graph with its holes, as text. */
				document: string
				variables: import("$lib/shared/imageGen/types").WorkflowVariable[]
				outputNode: string | null
				createdAt: string | Date
				updatedAt: string | Date
			}
			interface Input {
				name: string
				description?: string | null
				dialect?: string
				document: string
				variables?: import("$lib/shared/imageGen/types").WorkflowVariable[]
				outputNode?: string | null
			}
			/** The fitting walk's proposal (`imageGen/comfy/fit.ts`). */
			interface Proposal {
				holes: Array<{
					nodeId: string
					inputKey: string
					variable: string
					literal: unknown
					standard: boolean
					suggested: boolean
					reason: string
					enumSource?: string
					label?: string
					min?: number
					max?: number
					step?: number
					group?: string
				}>
				outputs: Array<{
					nodeId: string
					classType: string
					role: "output" | "extra" | "preview"
				}>
				warnings: string[]
			}
			namespace List {
				interface Params {
					dialect?: string
				}
				interface Response {
					workflows: Summary[]
				}
			}
			namespace Get {
				interface Params {
					id: number
				}
				interface Response {
					workflow: Row | null
				}
			}
			namespace Create {
				interface Params {
					workflow: Input
				}
				interface Response {
					workflow: Row
				}
			}
			namespace Update {
				interface Params {
					id: number
					workflow: Partial<Input>
				}
				interface Response {
					workflow: Row
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				interface Response {
					ok: true
					id: number
				}
			}
			namespace Duplicate {
				interface Params {
					id: number
				}
				interface Response {
					workflow: Row
				}
			}
			namespace Export {
				interface Params {
					id: number
					/** A runnable plain-ComfyUI API file, every hole at its default. */
					withDefaults?: boolean
				}
				interface Response {
					filename: string
					content: string
				}
			}
			namespace Import {
				interface Params {
					/** The file's text: our export, or a ComfyUI API export. */
					content: string
					name?: string
					/** A ComfyUI connection whose cached `/object_info` types the variables. */
					connectionId?: number
				}
				interface Response {
					workflow: Row
					/** Present when the file was a raw graph and the walk ran. */
					proposal?: Proposal
				}
			}
			namespace Fit {
				interface Params {
					/** A ComfyUI API export, as text. */
					content: string
					connectionId?: number
					/** `"<nodeId>.<inputKey>"` holes to apply; absent = the suggested ones. */
					chosen?: string[]
					/**
					 * 🚧 The proposal as the fitting form edited it — a hole moved
					 * to another input, a promoted literal renamed or given another
					 * default, the output mark moved. Applied instead of a fresh
					 * walk's; absent = the walk's own.
					 */
					proposal?: Proposal
				}
				interface Response {
					proposal: Proposal
					/**
					 * 🚧 The named connection's lists for the inputs the proposal
					 * marks as enums (`"<class>.<input>"` → names), so the fitting
					 * form's selects offer what that server has. Absent without a
					 * tested ComfyUI.
					 */
					enums?: Record<string, string[]>
					/** The document `chosen` would save. Absent when the file is not a graph. */
					applied?: {
						document: string
						variables: import("$lib/shared/imageGen/types").WorkflowVariable[]
						outputNode: string | null
					}
				}
			}
			/**
			 * 🚧 Every workflow checked against ONE ComfyUI's cached
			 * `/object_info` (the Workflows tab's validity chips). Read-only:
			 * nothing is recorded, and nothing reaches the server.
			 */
			namespace OnServer {
				interface Params {
					connectionId: number
				}
				interface Response {
					connectionId: number
					/** False until a test has read the server's `/object_info`. */
					checked: boolean
					checkedAt: string | null
					results: Array<{
						workflowId: number
						/** Null when it fits; else the §4.9 sentence. */
						problem: string | null
						missingNodes: string[]
						missingNames: string[]
					}>
				}
			}
			namespace Validate {
				interface Params {
					connectionId: number
					/** A saved workflow — its result is recorded on the connection. */
					workflowId?: number
					/** Or a draft, checked without recording. */
					document?: string
					variables?: import("$lib/shared/imageGen/types").WorkflowVariable[]
				}
				interface Response {
					ok: boolean
					/** The row's sentence (*Missing nodes: …*), or null. */
					problem: string | null
					missingNodes: string[]
					missingNames: Array<{
						nodeId: string
						classType: string
						input: string
						value: string
					}>
				}
			}
		}

		// Sampling Configs namespace
		namespace SamplingConfigs {
			namespace List {
				interface Params {}
				interface Response {
					/**
					 * Identity plus the whole stored config (0171). Named
					 * exactly rather than left as a `Partial`, because there
					 * are no typed sampler columns to project any more: a
					 * consumer resolves the numbers it displays out of
					 * `values`/`enabled`, and filters the list by `shape`, so
					 * the type has to promise those three are present.
					 */
					samplingConfigsList: Pick<
						SelectSamplingConfig,
						| "id"
						| "name"
						| "isImmutable"
						| "shape"
						| "values"
						| "enabled"
					>[]
				}
			}
			namespace Get {
				interface Params {
					id: number
				}
				interface Response {
					sampling: SelectSamplingConfig
				}
			}
			namespace Create {
				interface Params {
					sampling: InsertSamplingConfig
				}
				interface Response {
					sampling: SelectSamplingConfig
				}
			}
			namespace Update {
				interface Params {
					sampling: UpdateSamplingConfig
				}
				interface Response {
					sampling: SelectSamplingConfig
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				/**
				 * Emitted to every view of the person's (bare — not in
				 * `SCOPED_EVENTS`), so each listener filters on the book or the
				 * session it shows.
				 */
				interface Response {
					/** The `requestId` the delete was sent with, when it had one. */
					requestId?: string
					success?: string
					error?: string
					/** The scene that went. */
					id?: number
					/** The book it was in. */
					lorebookId?: number
					/** The session it captured, if any. */
					sessionId?: number | null
				}
			}
			/**
			 * What picks each sampling config: the jobs whose default names it
			 * and the pipelines whose `sampling` slot does. Read-only facts.
			 */
			namespace UsedBy {
				interface Params {}
				/**
				 * One job a sampling config can be the default for: a transform
				 * the registry demands, or one with a `connection_defaults` row
				 * naming a config, whose output kind has a sampling vocabulary.
				 */
				interface Job {
					/** The transform id, eg. `text->text`. */
					capability: string
					/** The sampling shape its configs speak. */
					shape: string
					/** The config its default names, or null when none does. */
					samplingConfigId: number | null
				}
				interface Pipeline {
					/** "Reply · Adventure" — the name with its genre beside it. */
					label: string
					/** Null when the pipeline is not listed (its plugin is off). */
					slug: string | null
				}
				interface Response {
					jobs: Job[]
					/** Sampling config id → the pipelines that pick it. */
					pipelines: Record<number, Pipeline[]>
				}
			}
			/**
			 * Name one sampling config as the default for the given jobs. Every
			 * transform must speak the config's shape; the server refuses the
			 * request otherwise. Omitted, every job of the shape.
			 */
			namespace SetDefaultFor {
				interface Params {
					id: number
					transforms?: string[]
				}
				interface Response {
					id: number
					/** The transforms written. */
					transforms: string[]
				}
			}
		}

		/**
		 * Pipelines — the configuration/preset layer, one namespace at a time.
		 *
		 * The payload deliberately carries no topology (05 §0a): an option is an
		 * opaque id, a label and a value, never a node key. Structural editing
		 * lives behind a system setting, and a default-view payload that shipped
		 * node keys would make that setting cosmetic.
		 */
		namespace Pipelines {
			interface Option {
				id: string
				label: string
				/** The value declaration (24 T6c) — single-key, for value-decl controls. */
				decl?: Record<string, Record<string, unknown>>
				/**
				 * The step this option belongs to: an opaque handle (never the
				 * node key) and the step's heading — never a counter. The
				 * builder lists steps by it; a front row in a settings group is
				 * traced back to its step through it.
				 */
				step: { key: string; heading: string }
				description?: string
				control: string
				min?: number
				max?: number
				of?: readonly string[]
				/**
				 * For a `share` or `per-member` control: the bands, in render
				 * order, with the label and colour index the declaration gave
				 * them.
				 *
				 * Sent rather than known, for the same reason `choices` is. A
				 * plugin that adds a sixth retrieval source gets a labelled,
				 * coloured band without anyone editing the panel — the moment
				 * this list lived in the client, that would stop being true.
				 */
				members?: readonly {
					key: string
					label?: string
					description?: string
					tone?: number
				}[]
				/**
				 * For a `list` control: the declaration every row satisfies,
				 * with its display text already resolved.
				 *
				 * The list editor renders from this rather than from anything
				 * it knows about any particular list — which is why the field
				 * language grew a `list` kind rather than the prompt-block pack
				 * growing a control of its own. A plugin declaring an ordered
				 * list of its own rows gets the same editor, labelled, with no
				 * client change at all.
				 */
				item?: {
					fields: Array<{
						key: string
						label: string
						control: string
						of?: readonly string[]
						members?: readonly {
							key: string
							label?: string
							description?: string
						}[]
						default?: unknown
					}>
				}
				/**
				 * For a `share` control: the tokens the split divides, when the
				 * window is known.
				 *
				 * A percentage is the setting; the absolute count is the thing
				 * it buys, and showing both is what lets somebody see what 30%
				 * actually means before they commit to it. Read from the
				 * sampling config — never typed, which is the whole reason the
				 * absolute budget parameter is gone.
				 */
				windowTokens?: number
				/**
				 * For a `*-ref` control: what it may be pointed at, already
				 * scoped by the declaration (this namespace's prompts, this
				 * shape's connections). The panel renders the list; it never
				 * decides what belongs in it.
				 */
				choices?: Array<{
					id: number
					label: string
					description?: string
					/**
					 * Offered but not selectable — a connection that cannot do
					 * what this slot's node needs. Shown rather than hidden,
					 * because "why isn't my connection in the list" has no
					 * answer when it is simply absent.
					 */
					disabled?: boolean
					/**
					 * Why, in the words the connection screen used ("Can't do
					 * Image generation."). Also appears WITHOUT `disabled`, for
					 * a connection nobody has tested yet — a caveat on a choice
					 * that is still selectable.
					 */
					reason?: string
					/**
					 * 🚧 For a `connection-ref` choice: `template` when the
					 * connection draws with a workflow (ComfyUI, §4.10) — what a
					 * sibling `workflow-ref` control shows itself by.
					 */
					payload?: "flat" | "template"
					/** 🚧 For a `workflow-ref` choice: the workflow's dialect. */
					dialect?: string
					/**
					 * For a `connection-ref` choice: the MODELS on that endpoint
					 * (0114) — the second half of the pair the slot stores.
					 *
					 * Carried on the choice rather than fetched when one is
					 * picked, the same ride-along `prompt` makes below: a round
					 * trip per selection means the model picker renders empty
					 * for a moment every time the endpoint changes.
					 *
					 * Absent for every other kind of choice, and for an endpoint
					 * that has none — which is how the panel knows not to render
					 * a picker with no choice in it.
					 */
					models?: Array<{
						id: number
						/** What a person sees. */
						name: string
						/** What the adapter sends — the tooltip, when they differ. */
						model: string
						enabled: boolean
						/**
						 * Set while the host has stopped listing it. Offered
						 * greyed with the reason, never dropped — a slot
						 * pointed at it has to still show what it names.
						 */
						missingSince: string | null
					}>
					/** For a `loadout-ref` choice: the id the slot stores (`{ id }`); `id` is the row's. */
					loadoutId?: string
				}>
				/**
				 * For a `prompts-ref` option: the field names the SLOT declares,
				 * independent of whether a prompt is selected.
				 *
				 * Distinct from `prompt.declared`, which says the same thing but
				 * only exists once a row is chosen — so the one moment it was
				 * needed, creating the first prompt for an empty slot, it was
				 * absent and the new prompt came out with no boxes at all.
				 */
				promptFields?: string[]
				/**
				 * For a `context-template-ref` option: every language this slot renders,
				 * most-preferred first.
				 *
				 * On the option rather than inside `contextTemplate`, for the reason
				 * `promptFields` is: the create button needs it precisely when no row is
				 * selected. A slot that accepts one language sends the one, so a client can
				 * treat "more than one entry" as "offer a choice" without a second flag.
				 */
				acceptedEngines?: string[]
				/**
				 * For a `prompts-ref` option: the selected prompt row in
				 * full, so the panel can show and edit its text inline.
				 * `readOnly` = a shipped prompt — clone it, never edit it.
				 */
				prompt?: {
					id: number
					name: string
					fields: Record<string, string>
					readOnly: boolean
					/** The field names this node declares — not always all of them. */
					declared: string[]
					/**
					 * Text for fields this slot no longer declares, kept so the
					 * panel can offer it back. Not editable and not sent: it is
					 * there to be read and copied, which is the whole of what
					 * "recover/archive it for later" asks for.
					 */
					archived?: Record<string, string>
					/** usedHere | shipped | alsoFits — which group it sorted into. */
					group?: "usedHere" | "shipped" | "alsoFits"
					/** The pipeline it was written in, when that is not this one. */
					origin?: string
				}
				/**
				 * For a `context-template-ref` option: the selected story
				 * string, in full. The same ride-along as `prompt`, and here
				 * it matters most — a context
				 * template is the largest authored thing in the product, and a
				 * picker showing "Default" says nothing about what the prompt
				 * will look like.
				 */
				contextTemplate?: {
					id: number
					name: string
					source: string
					readOnly: boolean
					/** usedHere | shipped | alsoFits — which group it sorted into. */
					group?: string
					/** The pipeline it was written in, when that is not this one. */
					origin?: string
					/** The template engine id it is written in (P7). */
					engine?: string
				}
				/**
				 * For a `context-template-ref` option: what the template can
				 * reference at this step, typed (typed templates P3/P7) — the
				 * editor's completion, hover, lint and variables tree.
				 */
				scope?: SdkTemplateScope
				/** Who supplies each root of `scope`, as labels — never a node key. */
				scopeDeclarers?: Record<
					string,
					{ label: string; group: string }
				>
				/** Producers feeding the template untyped: unknown names warn, not refuse. */
				scopeUntyped?: Array<{ label: string }>
				/**
				 * For a `scripts-chain` option: the resolved chain, hydrated in
				 * order — what the id list *is*, so the panel renders names and
				 * badges without a second fetch. A deleted row still appears,
				 * marked `missing`; a dangle the panel hides is a chain that
				 * quietly shrank.
				 */
				scripts?: Array<{
					id: number
					name: string
					enabled: boolean
					typeLabel: string
					blastRadius: string
					operation: string
					missing?: boolean
				}>
				/**
				 * Stop guards the run's connection carries, shown beside the
				 * chain with provenance (18 §4c). Read-only here — managed in
				 * the connection's own settings.
				 */
				connectionScripts?: {
					connectionName: string
					entries: Array<{
						id: number
						name: string
						enabled: boolean
					}>
				}
				/** `scripts-chain`: the seam address (`in:text`, `out:cast`, `each-draft`). */
				at?: string
				/** `scripts-chain`: `in` · `out` · `point`. */
				seamKind?: "in" | "out" | "point"
				/** `scripts-chain` on a port seam: what flows there, in words. */
				flows?: string
				/** `scripts-chain`: the accepted script kinds' display names. */
				acceptsLabels?: string[]
				/** `scripts-chain`: the chain's seam is not declared (unplaced) — clear only. */
				unplaced?: boolean
				authorDefault?: unknown
				value: unknown
				/**
				 * Where the value won, as the closed set it is.
				 *
				 * Spelled out rather than `string`, because the panel renders a
				 * label per source and a widened type let that stay a hardcoded
				 * map with no way to notice a sixth scope: the badge would fall
				 * back to printing the raw id. The scope chain is core's own and
				 * nothing extends it, so exhaustiveness is checkable — and a new
				 * scope should be a compile error in the panel, not a word
				 * nobody chose appearing in the UI.
				 */
				source: "session" | "config" | "author"
				writable: boolean
				overriddenHere: boolean
				/**
				 * Did somebody depart from the shipped default here (ruled
				 * 2026-09-10)?
				 *
				 * A configuration stores **deviations**: a row exists only
				 * where the value differs from what the declaration says, so
				 * this is the row's existence and nothing more. It is what the
				 * changed marker beside a field draws, and what the Changes
				 * view lists.
				 *
				 * Not a synonym for `overriddenHere`, which follows the scope
				 * an edit LANDS at and therefore describes the session's own
				 * override from inside a session. This one is always about the
				 * configuration, so a person in a session can see that a field
				 * was tuned for everyone without that being the thing their own
				 * reset would remove.
				 */
				changed: boolean
				/**
				 * For a `connection-ref` or `sampling-ref`: what the option
				 * resolves to when nothing is stored at the scope this viewer
				 * writes — the picker's first choice, and what Reset lands on.
				 * `label` is the whole line, value named (*As configured —
				 * KoboldCpp · Nemo 12B*, *Pipeline default — Background*,
				 * *Instance default — …*, *No model set*).
				 */
				inherits?: {
					from: "config" | "pipeline" | "pub" | "loadout" | "none"
					label: string
				}
				/**
				 * For a `connection-ref` or `sampling-ref`: where the value in
				 * force came from — the one muted line under the control
				 * (*Set for this session*, *From the “Adventure”
				 * configuration*, *Pipeline default*, *Instance default*).
				 */
				provenance?: {
					source: "session" | "config" | "author" | "pub" | "loadout" | "none"
					label: string
				}
				/**
				 * For a `*-ref`: the NAME of the value in force — what a
				 * read-only row shows, never an id.
				 */
				valueLabel?: string
				/**
				 * For a `loadout-ref` (I12, admin's Pipelines only): the
				 * selected loadout — row id, title, resolved chain — and the
				 * step's *Needs* / *Best with* words.
				 */
				loadout?: {
					selected?: { id: number; name: string; chain: string }
					needs?: string[]
					bestWith?: string[]
				}
				/**
				 * For a `connection-ref` / `sampling-ref` set here on a model
				 * call naming a loadout: its name — the row offers *Use
				 * loadout's*.
				 */
				useLoadout?: string
			}
			/**
			 * One step's rows inside a settings group's Advanced: the
			 * step's heading (its step label, else its definition's name —
			 * never a counter) and its options. `key` is the step's opaque
			 * handle, the one each of its options carries in `step.key`.
			 */
			interface SettingsGroupStep {
				key: string
				heading: string
				options: Option[]
				/** What the step receives — its wired in-ports, in words. Admin view only. */
				receives?: PortLine[]
				/** What the step carries out — its wired out-ports, and an outlet's write, in words. Admin view only. */
				carriesOut?: PortLine[]
				/** Its definition's declared **effect**. */
				effect?: "none" | "external" | "write" | "emit"
			}
			/**
			 * One line of what a step receives or carries out: a **port**, in
			 * words — the *Receives* / *Carries out* cards (owner ruling
			 * 2026-10-12; server `config/panel/flows.ts`). For an outlet's
			 * write (*writes the reply*), `port` is `session` and `shape` the
			 * outlet's definition id. ⚠ Not an **action**, and not a **session
			 * write** policy.
			 */
			interface PortLine {
				/** The port name on the node. */
				port: string
				/** Its shape id (`core:shape/text@1`, …), for a tooltip. */
				shape: string
				/** What a reader sees: the value in plain words (*the conversation*, *world lore, a share of the context*, *the cast*). */
				label: string
				/** For a received line fed by another step: that step's heading. Absent when it comes from the session or the event. */
				from?: string
			}
			/**
			 * A settings group (owner rulings 2026-09-30): one model call
			 * and what exists only to serve it, derived from the graph — what
			 * the settings show as an **agent**. `kind: "pipeline"` is the
			 * *Whole pipeline* group. `front` is, in order: the prompt (a
			 * prompts-ref, or an envoy's texts), the connection, the
			 * sampling, then each source's switch, labelled by its step;
			 * `enabled` is the model call's own switch. Everything else is `advanced`, by step. No `heading` on
			 * the one group of a single-call spec, or when only one group has
			 * anything for this viewer.
			 */
			interface SettingsGroup {
				key: string
				kind: "model-call" | "pipeline"
				heading?: string
				purpose?: string
				enabled?: Option
				front: Option[]
				advanced: SettingsGroupStep[]
				changedInAdvanced: number
				/** What the group receives from outside itself — its steps' lines, the flows between them left out. Admin view only. */
				receives?: PortLine[]
				/** What the group carries out of itself, and its outlets' writes. Admin view only. */
				carriesOut?: PortLine[]
			}
			/**
			 * What publishing a new version did to a configuration, kept until
			 * somebody has seen it.
			 *
			 * A version can *remove* an option a person deliberately set. The
			 * value is culled — a row addressing a field that no longer exists
			 * resolves to nothing and reads as corruption — and this is the
			 * half that makes the cull honest: what it was called, and what it
			 * held. Back-fills travel under their own kind, because they answer
			 * the same question ("why is this different today") and a reader who
			 * has to consult two places will consult neither.
			 *
			 * The ADDRESS is deliberately absent. `nodeKey` is topology and the
			 * payload carries none (05 §0a); the label is what a person needs
			 * and the id is what a dismissal names.
			 */
			interface ConfigNotice {
				id: number
				/**
				 * `culled` — a value this version does not declare, removed;
				 * `backfilled` — a value that arrived at the shipped default;
				 * `unbound` — a placed node whose definition this build does
				 * not run (removed or provisional, plans/29 R-2): nothing was
				 * removed, the node waits to be bound or taken out;
				 * `misfit` — a selected context template names something its
				 * step does not supply; nothing was refused or changed.
				 */
				kind: "culled" | "backfilled" | "unbound" | "misfit"
				/**
				 * What the control was called. Recovered from the version that
				 * last declared it, and humanized from the address when that
				 * version's declarations are gone — never empty, because a
				 * notice that cannot name what was lost is barely better than
				 * the silence it replaces.
				 */
				label: string
				/** What the user had set, for a cull. Absent for a back-fill. */
				previousValue?: unknown
				/** When the change happened, ISO-8601. */
				at: string
			}
			interface Namespace {
				slug: string
				name: string
				version: string
				event: string | null
				enabled: boolean
				/**
				 * Catalogue claims (23 §2) — declared metadata, never parsed
				 * from the slug. Null = unclassified, which sorts last and
				 * says so.
				 */
				taxonomy: {
					zone?: string
					role?: string
					genre?: string
				} | null
			}
			interface NamespaceDetail extends Namespace {
				/** Every action this pipeline's mode is offered (19 §3). */
				modeActions: {
					/** The action's key; with `specSlug`, its identity. */
					key: string
					name: string
					specSlug: string
					origin: "companion" | "foreign"
				}[]
				/**
				 * The settings grouped by model call — what every surface
				 * renders (owner rulings 2026-09-30). One group per model call,
				 * then *Whole pipeline*; a single-call spec is one unheaded
				 * group.
				 */
				groups: SettingsGroup[]
				/**
				 * Where this view's edits land. A panel takes a view only for
				 * its own slug AND scope, so two panels on one pipeline at
				 * different scopes never take each other's answers.
				 */
				scope:
					| {
							kind: "session"
							sessionId: number
							/**
							 * Set when this session's values here are read-only —
							 * its creation pipeline once it is created: the
							 * sentence saying why. Every row is read-only too.
							 */
							readOnlyBecause?: string
					  }
					| { kind: "config" }
			}

			namespace List {
				interface Params {}
				interface Response {
					pipelinesList: Namespace[]
				}
			}
			namespace Get {
				interface Params {
					slug: string
					/** Set when opened from inside a session — writes land at session scope. */
					sessionId?: number
				}
				interface Response {
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			/**
			 * 🚧 **Where a pipeline runs** (PLAN-layering R2, R38; lane 7): the
			 * genres whose defaults register it and the presets that add, drop
			 * or change it — the pipelines view's reverse question, now that
			 * named configurations are retired. Admin only.
			 */
			namespace RegisteredIn {
				interface Params {
					slug: string
				}
				interface Place {
					scope: "genre" | "preset"
					genreId: string
					genreName: string
					presetId?: number
					presetName?: string
					/** The registration's key. */
					key: string
					/** The SDK's `Trigger` as stored; `{}` on a preset's change or drop. */
					trigger: Record<string, unknown>
					/** The preset drops the genre's registration. */
					dropped?: true
				}
				interface Response {
					slug: string
					places: Place[]
					error?: string
				}
			}
			namespace SetOption {
				interface Params {
					slug: string
					optionId: string
					value: unknown
					sessionId?: number
					/**
					 * Edit this configuration itself rather than the resolved
					 * target. The builder sends it; without it the write lands
					 * at the session's override (when `sessionId` is set) or in the
					 * instance's selected config (admins, globally) — the only
					 * two destinations since the layer simplification
					 * (2026-08-24).
					 */
					configId?: number
				}
				interface Response {
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			namespace ClearOption {
				interface Params {
					slug: string
					optionId: string
					sessionId?: number
					/** Reset this configuration's own value, not an override. */
					configId?: number
				}
				interface Response {
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			/**
			 * The builder's Save all (22 §3): the whole draft in one request —
			 * sets and clears together, answered with one refreshed view on
			 * `pipelines:get` like the per-option events. Entries apply in
			 * order and the first refusal stops the batch: a partially applied
			 * draft with an error names exactly where it stopped.
			 */
			namespace SetOptions {
				interface Params {
					slug: string
					sessionId?: number
					/** Edit this configuration itself rather than the resolved target. */
					configId?: number
					set: { optionId: string; value: unknown }[]
					clear: string[]
				}
				interface Response {
					pipeline?: NamespaceDetail
					error?: string
					/** How many writes landed (before an error stopped the batch, on `:error`). */
					applied?: number
					/** On success: the batch's own answer, after the refreshed view. */
					slug?: string
					configId?: number | null
				}
			}
			/**
			 * One run's full receipt (22 §3) — the node-by-node record the
			 * summary row compresses. Admin-and-owner gated like the runs
			 * list; the receipt names node keys, which this surface may do
			 * (05 §0a binds the sidebar, not the admin).
			 */
			namespace Run {
				interface Params {
					runId: string
				}
				/**
				 * One participant the run asked about and who portrayed them
				 * — the receipt's pinned `portrayals` (R-21 (4)), with a name
				 * beside each reference so the inspector's line reads "Tom ·
				 * AI · Elara · you" rather than `character:12 · ai`.
				 *
				 * `name` is what the session's member list already shows: a
				 * cast character's name, a member's display name. Nothing about
				 * connections rides here, and a participant nobody portrays
				 * (`none`) is never named — the line shows its reference.
				 */
				interface PortrayalLine {
					/** The participant reference, as the receipt keys it. */
					ref: string
					/**
					 * The participant's name — a character's, an envoy's slug,
					 * a role's word; the reference itself when `by` is `none`.
					 */
					name: string
					by: "person" | "ai" | "none"
					/**
					 * The person, when `by` is `person`: their display name and
					 * whether they are the viewer. `you` is decided here so the
					 * client never compares user ids.
					 */
					person?: { name: string; you: boolean }
				}
				interface Response {
					run?: Runs.Response["runs"][number] & {
						receipt: Record<string, unknown>
						/**
						 * Who portrayed whom, in the order the receipt pinned
						 * them. Absent on a receipt that pinned none (a run
						 * written before U5a, a pre-call preview).
						 */
						portrayals?: PortrayalLine[]
					}
					error?: string
				}
			}
			/**
			 * Retrieval, explained — design §9, plan Part 6.
			 *
			 * The whole "why" trail is computed on every turn and, until this,
			 * was rendered nowhere: `keywordQuery.skipped[]`, the mechanisms'
			 * `diagnostics`, `merge`'s `foundBy`, and `select`'s `Decision`
			 * across eleven reasons all reach the receipt and stop there.
			 *
			 * Shaped the way the plan rules and **not** as a numeric panel:
			 * anchored to each result, content vocabulary before numbers, named
			 * ordered criteria rather than a composite float, and every row
			 * carrying an action. Two levels of disclosure and no third — the
			 * row is level one, `criteria` and `entry` are level two.
			 *
			 * Projected server-side rather than derived on the client from the
			 * raw receipt, for the reason every other handler here states: the
			 * receipt is an internal record whose shape grows, and a panel
			 * reading it directly is a second copy of what a decision means.
			 */
			interface RetrievalCriterion {
				/** The criterion's name, in content vocabulary. */
				label: string
				/** What was measured, in words. Numbers are the second half. */
				detail: string
				/**
				 * What the criterion measured, 0–1.
				 *
				 * The measurement and **not** a weighted contribution, which is
				 * the number a reader would rather have and the one this
				 * surface cannot honestly produce: the signal weights are flat
				 * per-signal config maps that `bindings.ts` folds into
				 * `RankingParams` privately, so anything here would either
				 * duplicate that fold or quietly assume the defaults. Worse,
				 * half the candidates carry a `presetScore` — rank fusion, a
				 * similarity — and were ordered by a number no weight touched,
				 * so a contribution column would explain the wrong arithmetic
				 * for them. The composite the ranker actually sorted on is on
				 * the row, once, as `score`.
				 */
				value?: number
			}
			/**
			 * The row's own entry, and the two levers it can offer.
			 *
			 * `constant` is "always include" and `enabled` is "never include" —
			 * both real columns with real editors, so the panel writes through
			 * `entries:update` rather than growing a verb of its own. Present
			 * only for a lore row whose entry the asker owns; a message or a
			 * graph node has neither field and gets no lever.
			 */
			interface RetrievalEntryRef {
				id: number
				typeId: EntryTypeId
				/** Current values, so a toggle can say what it will do. */
				constant: boolean
				enabled: boolean
				/** The entry's keys, for the keyword criterion's wording. */
				keys: string[]
				/**
				 * The book the entry lives in, so an explanation can offer to
				 * open it. Absent when the projection read no entries at all,
				 * and an absent book is no address: the action is not offered
				 * rather than guessed at.
				 */
				lorebookId?: number
			}
			interface RetrievalRow {
				/** `source:id` — stable, and what the panel keys `{#each}` on. */
				key: string
				id: number | string
				/** The budget group: `worldLore`, `history`, `messages`… */
				source: string
				/** That group's front-door name. */
				sourceLabel: string
				/**
				 * The entry's title, or a stand-in when it has none.
				 *
				 * The **recorded** one once `provenance` says the entry has
				 * moved, and the live one otherwise — see `currentTitle`.
				 */
				title: string
				/**
				 * The first line of what it says — content, not metadata.
				 *
				 * Always the recorded text: it is read off the candidate's own
				 * `payload`, which is the row as the run scored it, so this
				 * half of the panel has never had the drift `provenance`
				 * names.
				 */
				excerpt?: string
				/**
				 * Whether the entry behind this row is still what the run
				 * scored — the honest states of a record that keeps decisions
				 * but not content.
				 *
				 * A receipt stores candidate ids, scores and reasons; the
				 * titles and keys beside them are read **live** when the panel
				 * opens. So an entry edited or deleted after its run used to
				 * render the current text against the old decision, with
				 * nothing saying they were never together — a composite that
				 * never existed. Each candidate now records a fingerprint of
				 * its stored title, keys and content (`entrySourceHash`, the
				 * annotation lane's own hash), and this is that fingerprint
				 * compared against the row as it is now:
				 *
				 *  · `unchanged` — the live entry *is* what was scored, so the
				 *    panel may render it inline as it always has.
				 *  · `changed` — the row exists and is not what was scored.
				 *    The decision stands; the entry beside it is a reference,
				 *    and `currentTitle` is how it reads now.
				 *  · `deleted` — no such row in this session's lorebook any
				 *    more. The decision is all that is left of it.
				 *
				 * ⚠ **Absent means nothing is claimed**, and that is a real and
				 * common state rather than a fourth outcome: a receipt written
				 * before the fingerprint existed, a candidate from a mechanism that
				 * does not carry one, a run whose session or lorebook can no
				 * longer be read. A reader must not treat absence as
				 * `unchanged` — the whole defect this field exists for is a
				 * panel presenting an unverified pairing as a verified one.
				 */
				provenance?: "unchanged" | "changed" | "deleted"
				/**
				 * What happened to it, as a sentence — present exactly when
				 * `provenance` is `changed` or `deleted`.
				 *
				 * Content vocabulary and no numbers, like every other sentence
				 * on this row: the figures are the second level and this is a
				 * statement about the record.
				 */
				provenanceNote?: string
				/**
				 * The entry's title **as it reads now**, when that is not the
				 * title this row carries.
				 *
				 * The clearly-labelled reference half of a `changed` row: the
				 * decision is about the recorded title, and this is the one a
				 * reader will find if they go looking. Absent when the two
				 * agree, when the entry is gone, and when the run recorded no
				 * title to contrast with.
				 */
				currentTitle?: string
				/**
				 * `skipped` is not a weaker `excluded`: it means no mechanism ever
				 * offered this entry to the ranker, which is a different
				 * question with a different control behind it.
				 */
				outcome: "included" | "excluded" | "skipped"
				/** Level one: one sentence, in content vocabulary. */
				verdict: string
				/** The medal — how it got here, in two or three words. */
				marker: string
				/** What the medal is about, for colour and grouping. */
				markerKind:
					| "pinned"
					| "keyword"
					| "semantic"
					| "entity"
					/**
					 * The narrative graph. Its own kind rather than `semantic`,
					 * because the arm carries a score and no signals — the same
					 * shape a vector hit has — and folding it in would tell a
					 * reader an embedding decided something no embedding was
					 * consulted about.
					 */
					| "graph"
					| "floor"
					| "none"
				/** Level two, ordered by contribution where there is one. */
				criteria: RetrievalCriterion[]
				score?: number
				tokens?: number
				/**
				 * `select`'s own vocabulary — `filled_scored`,
				 * `excluded_share_cap`. Kept because it is what the code and
				 * the tests are written in, and a reader who knows it should
				 * not have to translate back from prose.
				 */
				reason?: string
				/**
				 * The mechanism's own reason for declining the entry before the
				 * ranker (the skip's `reason`, e.g. `"entry is archived"`).
				 * Present only on a `skipped` row that had one, never on a
				 * judged row. Not `reason`, which is `select`'s code
				 * (`excluded_budget`…) and absent on a skipped row. The prose
				 * `verdict` quotes it and is for reading; this is for code.
				 */
				skipReason?: string
				/** Which node decided, for a spec ranking in more than one gather branch. */
				nodeKey?: string
				/**
				 * The engine's own sentence, with the numbers that produced the
				 * decision — `select` writes it at the decision site because
				 * they exist there and nowhere else once the loop moves on
				 * (16 §7c). Level two, under the prose verdict.
				 */
				why?: string[]
				entry?: RetrievalEntryRef
			}
			/** One budget group's arithmetic — what `renderSelection` summarised. */
			interface RetrievalBand {
				source: string
				label: string
				allocated: number
				used: number
				entries: number
				cap: number
				/** How many candidates of this source the ranker turned away. */
				dropped: number
				/**
				 * Its slice of what retrieval actually spent, 0–1 — the figure
				 * behind `RetrievalBudget.headline`.
				 *
				 * Absent when nothing was spent at all, because a share of
				 * nothing is undefined rather than zero, and four rows each
				 * reading "0%" would be the panel asserting a division it never
				 * performed.
				 */
				share?: number
			}
			/**
			 * Where the room went — the budget, said in one sentence.
			 *
			 * The per-item token counts have always been on the receipt and the
			 * bands have always carried their sums; nothing ever added them up
			 * into a *statement*. A reader wanting to know what was eating the
			 * prompt had four numeric columns and a subtraction to do, which is
			 * the same failure the retrieval rows exist to fix one level down:
			 * the arithmetic was present and the finding was not.
			 *
			 * ⚠ **"The retrieved context", never "your prompt".** These bands
			 * budget what *retrieval* put in — world lore, character lore,
			 * history, messages, relationships — and the system prompt, the
			 * persona, the instructions and the reply itself sit outside every
			 * one of them. A share stated against "the prompt" would be a
			 * larger claim than the receipt can support, so every sentence here
			 * names the smaller thing it is honestly a share of.
			 */
			interface RetrievalBudget {
				/**
				 * Which band is taking the room, named before the figure that
				 * says how much.
				 */
				headline: string
				/**
				 * How full the room got — present only when the run recorded a
				 * ceiling to be full of. A run that halted before assembly
				 * recorded none, and inventing one from the sum of the bands
				 * would be reporting "100% full" for every such run.
				 */
				detail?: string
				/** Tokens the retrieved context actually holds. */
				used: number
				/** The ceiling assemble recorded for it, when it recorded one. */
				total?: number
				/** What was left of that ceiling. Present with `total`. */
				remaining?: number
			}
			/**
			 * One stop sequence, and where it came from (ruling 2026-09-10).
			 *
			 * The kind is what makes the panel's account possible at all: a flat
			 * list can say a string was sent and can never say WHY, so the wire
			 * rule that held one back reads as the app losing it.
			 *
			 *   · `format` — the completion template's own `stopStrings`.
			 *   · `speaker` — `Name:` for everyone in the scene but the speaker.
			 *   · `explicit` — what the author typed into the step's params.
			 */
			interface StopSequence {
				value: string
				kind: "format" | "speaker" | "explicit"
			}
			/** What a run sent, what it held back, and what ended the reply. */
			interface RetrievalStops {
				sent: StopSequence[]
				/**
				 * Held back by the wire rule — never "not composed". On a chat
				 * wire the roles carry the structure, so `format` and `speaker`
				 * entries have nothing to bite on and would override the model's
				 * own stop tokens; they are listed here so a reader can see that
				 * the app considered them rather than lost them.
				 */
				dropped: StopSequence[]
				/**
				 * Which rule decided the split.
				 *
				 * ⚠ Connection identity, so the egress projection removes this
				 * key for everyone who is not an administrator: the lists
				 * arrive, the word does not. A reader rendering it says what
				 * it means without it.
				 */
				wire: "chat" | "completion"
				/**
				 * The sequence the service says actually matched, where it says.
				 * Only llama.cpp reports the WORD; the others report a reason
				 * code that names no sequence, so this is usually absent.
				 */
				hit?: string
			}
			/**
			 * What the prompt cost and how much of it the service reused (ruled
			 * "later, non-disruptive" — this is the recording half).
			 *
			 * ⚠ `cached` absent means "this connection does not report reuse",
			 * which is a different answer from `cached: 0` ("nothing was
			 * reused"). KoboldCPP reports neither and Ollama reports the total
			 * only, and collapsing the two would tell those users their caching
			 * is broken.
			 *
			 * Carries no connection identity — three integers — so the
			 * projection has nothing to remove and a non-admin reading their own
			 * receipt sees all of it.
			 */
			interface RetrievalPromptCache {
				/** The whole prompt, as the service counted it. */
				prompt?: number
				/** Served from a cached prefix. */
				cached?: number
				/** Written to the cache by this request — Anthropic alone bills this apart. */
				write?: number
			}
			namespace RunExplain {
				interface Params {
					runId: string
				}
				interface Response {
					runId?: string
					explanation?: {
						rows: RetrievalRow[]
						bands: RetrievalBand[]
						/**
						 * Mechanism-level facts no row can carry — how deep the scan
						 * went, whether an embedding model was available.
						 */
						notes: string[]
						/**
						 * Wiring problems the run reported: disjoint fusion, a
						 * source the candidate fetch could not read whole.
						 */
						warnings: string[]
						/**
						 * False when the run recorded no ranking at all — a
						 * halt before retrieval, or a compacted receipt. The
						 * panel says so rather than rendering an empty list,
						 * which reads as "nothing matched".
						 */
						ranked: boolean
						/** Rows dropped from this projection for size. */
						omitted: number
						/**
						 * What is eating the room, summed by band.
						 *
						 * Absent when the run recorded no budget groups and
						 * put no tokens in — a halt before retrieval, a
						 * compacted receipt. Silence rather than a breakdown
						 * of nothing, for the reason `ranked` exists: an empty
						 * table reads as "nothing was retrieved" when the
						 * truth is "nothing was recorded".
						 */
						budget?: RetrievalBudget
						/**
						 * What ended the reply, and what was not allowed to.
						 *
						 * Absent means the run recorded nothing — a receipt from
						 * before this was kept, or a halt upstream of the
						 * provider — which is a different answer from "no stop
						 * sequences were sent", exactly as `budget` above is
						 * absent rather than zeroed.
						 */
						stops?: RetrievalStops
						/**
						 * The prompt cache, where the connection reported
						 * anything about it. Absent on a run that halted before
						 * the provider, and on every service that says nothing
						 * — silence rather than a row claiming zero reuse.
						 */
						promptCache?: RetrievalPromptCache
						/**
						 * The run took the genre's default because the
						 * session's preset bound the event to a pipeline this
						 * instance cannot resolve (ruled 2026-09-10).
						 *
						 * Absent on every ordinary run. Present, it is the
						 * answer to "why is this not the pipeline the preset
						 * says" — a question the node trail cannot answer,
						 * because the substitution happened before the first
						 * node.
						 */
						presetFallback?: {
							preset: string
							event: string
							bound: string
							reason: string
						}
					}
					error?: string
				}
			}
			/**
			 * What lore *would* fire, asked where the question is asked.
			 *
			 * The same explanation `RunExplain` gives for a turn that already
			 * happened, for the turn that has not yet: a real preview run
			 * against the draft sitting in the composer, projected by the same
			 * `explainRetrieval`. "Would" and "did" are one mechanism here
			 * rather than a second guess at the first — the whole reason this
			 * compiles a turn instead of re-deriving the gather rules.
			 *
			 * ⚠ **Asked for, never live.** A turn is a real run with a real
			 * embedding call behind it, so this answers a button rather than a
			 * keystroke — the rule `EntryFireTest` already states for the
			 * single-entry version of the same question.
			 */
			namespace PreviewRetrieval {
				interface Params {
					sessionId: number
					/**
					 * The unsent draft, spliced the way
					 * `sessions:promptTokenCount` splices it — without it the
					 * preview answers about the conversation *without* the
					 * message it is being asked about.
					 */
					content?: string
					/** Whose draft it is, so switching persona changes the answer. */
					personaId?: number | null
					/**
					 * The asker's id, echoed on the answer and the refusal:
					 * two panels in one tab ask this, and the answer goes to
					 * every tab of the user (plan B8).
					 */
					requestId?: string
				}
				interface Response {
					sessionId?: number
					explanation?: RunExplain.Response["explanation"]
					error?: string
					/** The `requestId` the request was sent with, when it had one. */
					requestId?: string
				}
			}
			/**
			 * Why *this reply* said what it said.
			 *
			 * `RunExplain` addresses a run, which is the admin workspace's
			 * vocabulary; a reader looking at a message has a message. This is
			 * the same projection addressed the way the question is asked, and
			 * it resolves the run itself rather than making the client carry a
			 * run id it was never given.
			 *
			 * Gated on the **session**, owner or guest — not on who owns the
			 * run. A guest reading a reply in a conversation they are part of
			 * is reading why that conversation said something to them, and an
			 * owner-only gate would refuse them their own evidence.
			 */
			namespace MessageExplain {
				interface Params {
					messageId: number
				}
				interface Response {
					messageId?: number
					/** The run behind the message, when one is recorded. */
					runId?: string
					explanation?: RunExplain.Response["explanation"]
					error?: string
				}
			}
			/**
			 * Which runs produced a given row.
			 *
			 * The reverse of a run's artifact list, and the direction a person
			 * actually asks in: they are looking at the *thing* — an image in
			 * the gallery, a reply in a session — and want to know what made
			 * it. Recorded since `pipeline_run_artifacts` replaced the nullable
			 * column, and unreadable from a client for anything but a message
			 * until this existed.
			 *
			 * ⚠ **Gated on the artifact, not on the run.** A run row carries a
			 * `user_id` and scoping to it would answer the wrong question —
			 * "did you make this run" rather than "may you see this row". Each
			 * kind is gated by whoever already owns that kind's access.
			 *
			 * Names and dates the runs; it does not carry a receipt. A receipt
			 * is what `Run` is for, and returning one here would put a run's
			 * whole output behind a gate written for an image.
			 */
			namespace ArtifactRuns {
				interface Params {
					/**
					 * Which table `entityId` belongs to.
					 *
					 * The artifact vocabulary's four kinds, of which two are
					 * answerable today: `variant` and `lore_entry` have
					 * producers but no reader asking this, and a gate written
					 * for a caller that does not exist is a gate nothing tests.
					 */
					kind:
						| "message"
						| "file"
						| "variant"
						| "lore_entry"
						| "session"
					entityId: number
				}
				interface Run {
					runId: string
					specSlug: string
					startedAt: string | Date
					/**
					 * A preview is a weaker record than a send — it halted
					 * before anything effectful — and which one a reader wants
					 * is the caller's question, so both come back labelled
					 * rather than one being filtered out here.
					 */
					isPreview: boolean
					/**
					 * What the run did to the row (R-15, 2026-09-16): `created`
					 * / `updated` wrote its content; `edited` · `hidden` ·
					 * `swiped` · `deleted` are the built-ins, whose receipts
					 * have no prompt — a reader after "the run that wrote this"
					 * skips them.
					 */
					actions: string[]
				}
				interface Response {
					kind: Params["kind"]
					entityId?: number
					/** Newest first. Empty when no run claims the row. */
					runs: Run[]
					error?: string
				}
			}
			/**
			 * Everything that has ever fired in one session.
			 *
			 * Every run's receipt has always recorded what fired, and nothing
			 * ever added them up — so "which entries is this session actually
			 * using?" meant opening runs one at a time and holding the answer
			 * in your head. This is the aggregate across a session's runs:
			 * which entries reached a prompt, how often, and when last.
			 *
			 * Read from the ranking store's rollup (§3.9): complete however long
			 * the session, because retention prunes the per-turn decisions and
			 * never the rollup. `judgedInRuns` is each entry's own denominator.
			 */
			interface SessionEntryUsageRow {
				/** `source:id` — the same key the run explanation rows use. */
				key: string
				id: number | string
				/** The budget group: `worldLore`, `history`, `messages`… */
				source: string
				/** That group's front-door name. */
				sourceLabel: string
				/**
				 * The entry's title as it reads **now**, falling back to the
				 * name the last run recorded and then to its id.
				 *
				 * No `provenance` here, deliberately. Drift is a statement
				 * about one decision and one entry at one moment; across
				 * fifty runs "has it been edited since" has fifty answers and
				 * the honest aggregate of them is none. A reader who needs
				 * that opens `lastRunId`, where the comparison is well posed.
				 */
				title: string
				/** How many runs put it in the prompt. */
				usedInRuns: number
				/**
				 * How many runs judged it at all, used or not — the
				 * denominator that makes `usedInRuns` mean something. "12 of
				 * 12" and "12 of 300" are different facts about one entry.
				 */
				judgedInRuns: number
				/** When it was last in a prompt, ISO. */
				lastUsedAt: string
				/** The run it was last in, so its own trail is one click away. */
				lastRunId: string
				/** What it cost the last time it went in. */
				tokens?: number
				entry?: RetrievalEntryRef
			}
			namespace SessionEntryUsage {
				interface Params {
					sessionId: number
					/** How many rows to answer with. */
					limit?: number
				}
				interface Response {
					sessionId?: number
					/**
					 * The finding, in one sentence — what this session keeps
					 * reaching for, before the figure that says how often.
					 */
					summary?: string
					/**
					 * What the aggregate did not cover, said in words: the run
					 * bound, the previews it left out, the tail it did not
					 * list.
					 */
					notes?: string[]
					/** Most-used first; see the handler on why frequency. */
					entries?: SessionEntryUsageRow[]
					/** ⏳ Equal to `runsTotal` since the rollup read; kept for the client. */
					runsRead?: number
					/** How many non-preview runs the session has in total. */
					runsTotal?: number
					/** Entries past `limit` that are not listed. */
					omitted?: number
					error?: string
				}
			}
			/**
			 * The review gate (01 §7). A run parked at a gated node pushes
			 * `pipelines:reviewRequested` with a form inferred from the
			 * payload the node received — the same schema strategy plugin
			 * settings and extension forms use. The person's decision resumes
			 * the run; `reject` halts it.
			 */
			interface PendingReview {
				id: string
				specId: string
				nodeKey: string
				definitionId: string
				/** An SDK `SettingsSchema` — field declarations, one per payload key. */
				schema: Record<string, unknown>
				values: Record<string, unknown>
				requestedAt: number
				/**
				 * One sentence on what the card asks about — which moment of
				 * the run, not only which fields (`whatIsReviewed`, note 16).
				 */
				whatIsReviewed: string
				/**
				 * 🚧 A picture step's prompt rows by the field each wraps
				 * (`{{prompt}}` / `{{negative}}`): the card shows each field
				 * as it will be sent, the row's fixed words read-only around
				 * the person's part (owner ruling 2026-11-08).
				 */
				sentAs?: Record<string, string>
			}
			namespace Reviews {
				interface Params {}
				interface Response {
					reviews: PendingReview[]
				}
			}
			namespace ResolveReview {
				interface Params {
					id: string
					action: "approve" | "edit" | "reject"
					/** For `edit`: the form values, folded back through the schema. */
					values?: Record<string, unknown>
				}
				interface Response {
					ok?: boolean
					error?: string
					/**
					 * Which review the error is about. A refused edit leaves
					 * that card parked and decidable, so the client needs to
					 * know which one to re-enable — and, when several cards
					 * wait in the asking tab, which ones to ignore.
					 */
					id?: string
				}
			}
			/**
			 * The cap pause (E1c): a run tree held at a cycle cap for the
			 * session owner. `pipelines:capPauseRequested` pushes one;
			 * `continue` grants the tree one more window of each cap and
			 * runs the parked pipeline, `cancel` ends the tree there.
			 * `pipelines:capPauseClosed` retires the card in every tab.
			 */
			interface CapPause {
				id: string
				sessionId: number
				/** The event whose bound pipeline would run next. */
				event: string
				specSlug: string
				/** The runs so far, root first, then the one that would run. */
				chain: string[]
				/** The cap's sentence. */
				cap: string
				depth: number
				/** How many of the tree's runs are parked on this pause. */
				waiting: number
				requestedAt: number
			}
			namespace CapPauses {
				interface Params {}
				interface Response {
					pauses: CapPause[]
				}
			}
			namespace ResolveCapPause {
				interface Params {
					id: string
					action: "continue" | "cancel"
				}
				interface Response {
					ok?: boolean
					error?: string
					/** Which pause the error is about. */
					id?: string
				}
			}
			/**
			 * The events admin page (PLAN-turn-order §B2): the registry of every
			 * event, and the event map for a scope. Admin-only.
			 */
			namespace EventMap {
				interface Params {
					genreId?: string
					presetId?: number
					sessionId?: number
				}
				interface RegistryRow {
					id: string
					label: string
					description: string
					family: "data" | "action"
					affectsUser: boolean
					payload: string | null
					causedBy: string[]
					owner: string
					genres: Array<{ genreId: string; required: boolean }>
					presets: number
					recordedBy?: Array<{
						genreId: string
						recordedBy: string[] | "any"
					}>
				}
				interface MapNode {
					id: string
					kind: "event" | "spec" | "listener"
					label: string
					root: boolean
				}
				interface MapEdge {
					from: string
					to: string
					kind: "binds" | "causes" | "listens"
				}
				interface Response {
					events?: RegistryRow[]
					genres?: Array<{ genreId: string; name: string }>
					presets?: Array<{
						id: number
						name: string
						genreId: string
					}>
					eventMap?: { nodes: MapNode[]; edges: MapEdge[] }
					/** The scope the map was drawn for, echoed so a late reply can be told apart. */
					scope?: Params
					error?: string
				}
			}
			/**
			 * Prompt CRUD from the panel.
			 *
			 * A prompt belongs to a `(node type, slot)` POOL, not to a
			 * pipeline: a node reused elsewhere brings its prompts with it, so
			 * "does this row belong to this spec" has no true answer for a
			 * shared one — the same situation `contextTemplateOptionGate`
			 * already describes for templates.
			 *
			 * So every mutation carries `optionId`, and the gate resolves the
			 * pool from the control the caller is operating. `slug` stays
			 * because it is what resolves that option handle and the viewer's
			 * write permission — not what scopes the row.
			 *
			 * Clone and Create answer with the new id so the panel can select
			 * the row in the same gesture.
			 */
			namespace ClonePrompt {
				interface Params {
					slug: string
					optionId: string
					promptId: number
					name?: string
					sessionId?: number
				}
				interface Response {
					promptId?: number
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			namespace UpdatePrompt {
				interface Params {
					slug: string
					optionId: string
					promptId: number
					name?: string
					fields?: Record<string, string>
					sessionId?: number
				}
				interface Response {
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			namespace DeletePrompt {
				interface Params {
					slug: string
					optionId: string
					promptId: number
					sessionId?: number
				}
				interface Response {
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			/**
			 * 🚧 The wording of one prompt a prompts-ref offers, for reading
			 * before (or after) choosing it — the session settings' prompt
			 * dialog. Read by the session's owner, or an administrator; a guest
			 * and a member outside a session are refused (D58, 2026-11-16). The
			 * server refuses a prompt the address does not offer, so an owner
			 * reads exactly the prompts they may pick and no other. Answers only
			 * the fields the step declares. Not a **preview** (that is a dry run).
			 */
			namespace PromptWording {
				interface Params {
					slug: string
					/** A panel option's id. Exactly one of `optionId` and `fieldId`. */
					optionId?: string
					/** The session settings form's field id for a prompt row (owner only). Exactly one of `optionId` and `fieldId`. */
					fieldId?: string
					promptId: number
					sessionId?: number
				}
				interface Response {
					/** Echoed, so a reader with two dialogs open matches the answer. */
					slug?: string
					optionId?: string
					fieldId?: string
					promptId?: number
					name?: string
					/** Declared field name → text. */
					fields?: Record<string, string>
					/** The step's declared field names, in order. */
					declared?: string[]
					/** One of the prompts Serene Pub ships (read-only in the editor). */
					shipped?: boolean
					error?: string
				}
			}
			/**
			 * A prompt written from scratch rather than cloned.
			 *
			 * Exists for the reason `CreateContextTemplate` does: a pool can be
			 * legitimately empty — a plugin's node ships no prose of its own —
			 * and a picker with no rows and no way to add one is a dead end
			 * rather than a default. A create must NAME a pool, and the option
			 * handle is how it does: the row is created from the control that
			 * will hold it, so the pool comes from the declaration rather than
			 * from the client.
			 */
			namespace CreatePrompt {
				interface Params {
					slug: string
					optionId: string
					name: string
					fields: Record<string, string>
					sessionId?: number
				}
				interface Response {
					promptId?: number
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			/**
			 * Layout mutations address the *setting*, not the pipeline.
			 *
			 * `optionId` rather than a slug-plus-node pair because a layout row
			 * is shared across pipelines by design — "does this belong to this
			 * spec" has no true answer for one. The handle proves the caller is
			 * operating a control this pipeline offers them, and the setting's
			 * variable is what the target row has to match.
			 */
			/**
			 * What a draft would render, without saving it.
			 *
			 * A read despite living beside the writes: it renders against the
			 * registry's declared samples and touches no row. Admin-gated all
			 * the same, because it is reached from the library and the sample
			 * data describes the instance's own nodes.
			 */
			namespace PreviewTemplate {
				interface Params {
					/** "context" renders a whole template; "variable" one layout. */
					kind: "context" | "variable"
					source: string
					/**
					 * Required, and no longer nullable. A preview whose engine
					 * was optional silently previewed in core's language: the
					 * draft rendered here and shipped raw markup in the real
					 * prompt, which is the one failure a preview exists to
					 * catch.
					 */
					engine: string
					/** The pool the draft belongs to — a node type or a variable id. */
					poolId: string
				}
				interface Response {
					/** Set for a context template: role-tagged blocks. */
					messages?: Array<{ role: string; content: string }>
					/** Set for a variable layout: the string it produces. */
					rendered?: string
					/** Lint findings, if any — a template can render and still be wrong. */
					issues?: string[]
					error?: string
				}
			}
			/**
			 * Context templates — the story string, mutated through the setting
			 * that renders it.
			 *
			 * `Create` exists where layouts have only `Clone` because a
			 * template pool can be legitimately empty: core ships one for the
			 * assemble step and nothing for any other node with a template
			 * slot, and a picker with no rows and no way to add one is a dead
			 * end rather than a default.
			 */
			namespace CreateContextTemplate {
				interface Params {
					slug: string
					optionId: string
					name?: string
					source?: string
					/**
					 * Which language to write it in — one of the engines the
					 * slot accepts. Absent means the slot's first, which is
					 * what every caller predating engine sets gets.
					 *
					 * Sent rather than inferred server-side because a slot
					 * accepting two languages has no way to know which one the
					 * person clicking `+` meant.
					 */
					engine?: string | null
					sessionId?: number
				}
				interface Response {
					templateId?: number
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			namespace CloneContextTemplate {
				interface Params {
					slug: string
					optionId: string
					templateId: number
					name?: string
					sessionId?: number
				}
				interface Response {
					templateId?: number
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			namespace UpdateContextTemplate {
				interface Params {
					slug: string
					optionId: string
					templateId: number
					name?: string
					source?: string
					/** Registered engine id; null/absent means core's default. */
					engine?: string | null
					sessionId?: number
				}
				interface Response {
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			namespace DeleteContextTemplate {
				interface Params {
					slug: string
					optionId: string
					templateId: number
					sessionId?: number
				}
				interface Response {
					pipeline?: NamespaceDetail
					error?: string
				}
			}
			/**
			 * The admin workspace's read: every authored thing, and what uses it.
			 *
			 * One round trip rather than four, because the page's value is
			 * cross-entity — "this layout is held by the narrator" is the answer
			 * a per-entity fetch cannot give without a second one.
			 */
			namespace Library {
				interface Params {}
				interface LibraryPipeline {
					/** `pipeline_specs.id` — what a prompt's `createdForSpecId` names. */
					specId: number
					slug: string
					name: string
					/**
					 * The name with its genre beside it ("Reply · Adventure"):
					 * the string `usedBy` and `origin` name it by.
					 */
					label: string
					version: string | null
					status: string | null
					nodeCount: number
					/** Prompt pools (`<node type>#<slot>`) its steps declare. */
					promptPools: string[]
					/**
					 * Its seams — every place a script chain may run — in run
					 * order per step, with the script kinds each accepts.
					 */
					scriptSeams: {
						nodeKey: string
						stepLabel: string
						/** Seam address: `in:<port>` · `out:<port>` · `<pointKey>`. */
						at: string
						accepts: string[]
					}[]
					/** Genres whose presets bind it, by id and name. */
					genres: { id: string; name: string }[]
				}
				interface LibraryPrompt {
					id: number
					/** The pool: `<nodeDefinitionId>#<slot>`. */
					poolId: string
					/** Step name plus slot — what the page groups on. */
					poolLabel: string
					/** The pipeline it was authored in, when it records one. */
					origin?: string
					/** The pipeline (`LibraryPipeline.specId`) it is filed under; null = administrators only. */
					createdForSpecId: number | null
					name: string
					isImmutable: boolean
					/** 🚧 R54: hidden from session owners' prompt choice. */
					hidden: boolean
					fields: Record<string, string>
					/** Text for fields the slot no longer declares. */
					archived: Record<string, string>
					/**
					 * Pipelines currently pointing at it, by label — the name
					 * with its genre beside it (`LibraryPipeline.label`).
					 */
					usedBy: string[]
				}
				interface LibraryTemplate {
					id: number
					name: string
					source: string
					engine: string
					isImmutable: boolean
					/** The pool: a node type id, or a variable id. */
					poolId: string
					/**
					 * Must name the ENGINE as well as the node or variable — the
					 * pool is `(what it renders, which language)`, so two pools
					 * for one node type would otherwise render as one heading
					 * with each language's rows mixed into the other's.
					 */
					poolLabel: string
					/** The pipeline it was authored in, when it records one. */
					origin?: string
					usedBy: string[]
					/** Variable layouts only: the layout reference, null on a person's older row. */
					reference?: string | null
					/** Variable layouts only: whether this row is the pub's layout for its variable. */
					pubDefault?: boolean
				}
				interface LibraryPool {
					id: string
					label: string
					/**
					 * A context pool: the node definition's own declared
					 * names (its static scope) — no step is in view (P7).
					 */
					scope?: SdkTemplateScope
				}
				interface Response {
					pipelines?: LibraryPipeline[]
					prompts?: LibraryPrompt[]
					contextTemplates?: LibraryTemplate[]
					variableTemplates?: LibraryTemplate[]
					/** Every declared pool, including the empty ones. */
					contextPools?: LibraryPool[]
					variablePools?: LibraryPool[]
					/**
					 * Every `(node type, slot)` pool a registered node declares,
					 * including the empty ones — a plugin's node that ships no
					 * prose still needs a heading to create the first row under.
					 */
					promptPools?: LibraryPool[]
					/**
					 * Every registered template engine — core's plus whatever
					 * enabled extensions declare. The editor's picker renders
					 * from this; a lone entry means no picker at all.
					 */
					engines?: Array<{ id: string; owner: string }>
					/**
					 * Sampling config id → the pipelines whose sampling slots
					 * pick it, by `LibraryPipeline.label` (Admin → Sampling's "Used by").
					 */
					samplingUsedBy?: Record<number, string[]>
					error?: string
				}
			}
			/**
			 * The workspace's writes.
			 *
			 * Gated on **admin**, not on an option handle. The panel's gate asks
			 * "does this pipeline offer you this control", which is the right
			 * question there and has no meaning here — the library is reached
			 * behind the admin check and edits rows directly, including ones no
			 * pipeline has selected. The entity modules still hold every rule
			 * about what may be edited or deleted; only the way in differs.
			 *
			 * Each answers with the whole refreshed view, because a mutation on
			 * this page routinely changes another tab: deleting a template
			 * changes what a pipeline is using.
			 */
			namespace LibraryTemplateWrite {
				/** Which pool a row belongs to. */
				type Kind = "context" | "variable"
				interface CreateParams {
					kind: Kind
					/** Node type id for a context template; variable id for a layout. */
					poolId: string
					name?: string
					source?: string
					/** Registered engine id; null/absent means core's default. */
					engine?: string | null
					/**
					 * Variable layouts only: the reference to give the new row
					 * (`<ownerSlug>/<slug>@<the variable's major>`). `ownerSlug`
					 * is absent once the pub has an owner slug.
					 */
					reference?: { ownerSlug?: string; slug: string }
					/** Variable layouts only: make the new row the pub's layout. */
					useEverywhere?: boolean
				}
				interface CloneParams {
					kind: Kind
					id: number
					name?: string
				}
				interface UpdateParams {
					kind: Kind
					id: number
					name?: string
					source?: string
					/** Registered engine id; null/absent means core's default. */
					engine?: string | null
					/**
					 * Variable layouts only: give a row with no reference one.
					 * Refused once it has one (a reference is fixed once set).
					 * `ownerSlug` is absent once the pub has an owner slug.
					 */
					reference?: { ownerSlug?: string; slug: string }
				}
				interface DeleteParams {
					kind: Kind
					id: number
				}
				interface Response {
					library?: Library.Response
					error?: string
					/** A create's new row, so the asker can open it. */
					createdId?: number
					/**
					 * Names the saved template references that the step does
					 * not supply.
					 *
					 * Advice, never a refusal: the template parsed and it will
					 * render — each of these renders as nothing, which is a
					 * silence the person who just saved is the only one placed
					 * to recognise. A syntax error comes back as `error`
					 * instead, and nothing is written.
					 */
					warnings?: TemplateWarning[]
				}
			}
			/**
			 * ⏳ Leftover picks (PLAN variable-layouts 2026-11-10, W4): a per-step
			 * variable layout stored before layouts moved to the variable. Four
			 * admin-only request/response events; none is scoped.
			 */
			namespace LeftoverPicks {
				/** Where a leftover pick is stored. */
				type Scope =
					| { kind: "genre"; genreId: string }
					| { kind: "preset"; presetId: number }
					| { kind: "instance" }
				interface Pick {
					/** The step's opaque handle, `ConfigOption.step.key`. */
					stepKey: string
					/** The step's variables slot. */
					slot: string
					/** The key the slot renders (`characters`). */
					key: string
					variableId: string
					variableLabel: string
					/** The variable layout row the pick names. */
					templateId: number
					layoutName: string
					scope: Scope
					/** A preset-scope pick's preset, by name. */
					presetName?: string
				}
				interface Step {
					/** The step's opaque handle, `ConfigOption.step.key`. */
					stepKey: string
					slot: string
					/** The context template the step renders with, when one resolves. */
					contextTemplate: { id: number; name: string } | null
					/** True only on the pub's own copy of a template (not shipped, not a package's). */
					canMoveIntoTemplate: boolean
					/** The step's own heading; sent only when its lines show under another step's template. */
					stepHeading?: string
					picks: Pick[]
				}
				/** The scope in view: a session's preset, or one named. Genre and instance picks are always listed. */
				interface View {
					sessionId?: number
					presetId?: number
				}
				interface Params extends View {
					slug: string
				}
				/** Answers echo the asker's `slug` and scope in view, so a view takes only its own. */
				interface Response extends View {
					slug?: string
					steps?: Step[]
					error?: string
				}
				/** A leftover-pick event's `:error`: the words, with the asker's `slug` and scope in view echoed. */
				interface Refusal extends View {
					error: string
					slug?: string
				}
			}
			/** **Remove this pick**: removes one leftover pick. Answers with the fresh `LeftoverPicks.Response`. */
			namespace ClearLeftoverPick {
				interface Params extends LeftoverPicks.View {
					slug: string
					scope: LeftoverPicks.Scope
					/** The step's opaque handle, `ConfigOption.step.key`. */
					stepKey: string
					slot: string
					key: string
				}
				type Response = LeftoverPicks.Response
			}
			/**
			 * **Move into the template**: names the step's picked layouts in its
			 * context template and removes the step's leftovers, in one
			 * transaction. Only the pub's own copy of a template.
			 */
			namespace MoveLeftoversIntoTemplate {
				interface Params extends LeftoverPicks.View {
					slug: string
					/** The step's opaque handle, `ConfigOption.step.key`. */
					stepKey: string
					slot: string
					/** Needed when a picked layout has no reference yet: whose name to file it under. */
					ownerSlug?: string
				}
				interface Response extends LeftoverPicks.Response {
					templateId?: number
					templateName?: string
					/** Keys now named in the template, with the reference and the reads rewritten. */
					moved?: Array<{
						key: string
						reference: string
						reads: number
					}>
					/** Keys whose pick stayed, and why. */
					kept?: Array<{ key: string; why: string }>
					/** Layouts this move gave a reference. */
					stamped?: Array<{ templateId: number; reference: string }>
				}
				/**
				 * Why a move was refused, for code to act on beside the words:
				 * `needs-owner-slug` — a picked layout has no reference yet;
				 * send again with `ownerSlug`.
				 */
				type RefusalCode = "needs-owner-slug"
				interface Refusal extends LeftoverPicks.Refusal {
					code?: RefusalCode
				}
			}
			/** 🚧 A preset's variable layouts (W6). */
			namespace PresetVariableLayouts {
				interface Params {
					presetId: number
				}
				interface Row {
					variableId: string
					variableLabel: string
					/** The reference the preset states. */
					reference: string
					/** The layout row it names now; null when it names none (removed package). */
					templateId: number | null
					layoutName: string | null
					/** What the pub would use: its chosen layout, else the package default. */
					pubLayout: {
						templateId: number
						name: string
						chosen: boolean
					} | null
				}
				interface Response {
					presetId?: number
					/** False for a preset written in code (shipped, or a package's). */
					editable?: boolean
					rows?: Row[]
					/** Entries that name no layout now: skipped at run time, the pub's layout renders. */
					dangling?: Array<{ variableId: string; reference: string }>
					/** The variables this preset's pipelines render: what **Change a variable's layout** offers. */
					candidates?: string[]
					error?: string
				}
			}
			/** Set (`reference`) or clear (`reference: null`) one of a preset's variable layouts. */
			namespace SetPresetVariableLayout {
				interface Params {
					presetId: number
					variableId: string
					reference: string | null
				}
				type Response = PresetVariableLayouts.Response
			}
			/** Give a variable layout with no reference one: `<ownerSlug>/<its name as a slug>@<major>`. */
			namespace StampVariableTemplateReference {
				interface Params {
					templateId: number
					/** Absent once the pub has an owner slug. */
					ownerSlug?: string
				}
				interface Response {
					library?: Library.Response
					templateId?: number
					reference?: string
					error?: string
				}
			}
			/** Something to say about a template, and where in it. */
			interface TemplateProblem {
				message: string
				line?: number
				column?: number
			}
			/** One unsupplied name, with where the template says it. */
			interface TemplateWarning extends TemplateProblem {
				name: string
			}
			namespace ValidateTemplate {
				interface Params {
					/** "context" for a whole template, "variable" for a layout. */
					kind: "context" | "variable"
					source: string
					/** The engine the row declares. Required — see PreviewTemplate. */
					engine: string
					/** The pool the draft belongs to — a node type or a variable id. */
					poolId: string
				}
				interface Response {
					/** A syntax error, if the source does not parse at all. */
					syntax?: TemplateProblem
					warnings: TemplateWarning[]
					/**
					 * False when the engine is a plugin's and core cannot
					 * analyse it. An empty `warnings` then means "not looked
					 * at", which an editor must not draw as a clean bill.
					 */
					checked: boolean
					error?: string
				}
			}
			/**
			 * 🚧 Variable layouts (PLAN variable-layouts 2026-11-10, W1 W2 W3 W5).
			 * Admin-only reads and the pub's-layout write behind Admin › Writing ›
			 * Variable layouts. Not scoped. `pipelines:previewTemplate` (kind
			 * "variable") is the live preview of an unsaved layout.
			 */
			namespace VariableLayouts {
				/** Why a variable is written out the way it is, no session in view. */
				type Reason = "pub" | "default" | "automatic" | "as-written"
				/** The layout in use for a variable: the pub's, else the package default. */
				interface InUse {
					id: number
					name: string
					/** Null on a person's older row. */
					reference: string | null
					reason: "pub" | "default" | "automatic"
				}
				/** W1: one registered variable, on its shelf. */
				interface ListRow {
					variableId: string
					/** The template key it renders under (its first scope root); null when it declares none. */
					key: string | null
					label: string
					description: string
					shelfId: string
					shelfLabel: string
					/** Serene Pub, or the plugin's name. */
					supplier: string
					/** Null with no layout row at all: written *As written*. */
					inUse: InUse | null
					reason: Reason
					/** Presets whose own choice is a different layout. */
					presetsDiffering: number
					layoutCount: number
				}
				namespace List {
					interface Params {}
					interface Response {
						variables?: ListRow[]
						error?: string
					}
				}
				/** W2: one layout of a variable. */
				interface Row {
					id: number
					name: string
					/** Serene Pub, the plugin's name, or This pub. */
					ownerLabel: string
					reference: string | null
					engine: string
					isImmutable: boolean
					/** A person's own row only. */
					editable: boolean
					/** Rendered server-side against the variable's sample. */
					preview: string | null
					previewError: string | null
					/** The pub's layout, or the package default when none is set. */
					inUse: boolean
					/** Context templates naming this reference for a key that renders the variable. */
					namedByTemplates: number
					chosenByPresets: { id: number; name: string }[]
				}
				/** One thing that writes this variable out with another layout than the one in use. */
				type Difference =
					| {
							kind: "template"
							id: number
							name: string
							layout: { id: number; name: string }
					  }
					| {
							kind: "leftover"
							specSlug: string
							pipelineLabel: string
							stepKey: string
							stepHeading?: string
							layout: { id: number; name: string }
					  }
					| {
							kind: "preset"
							id: number
							name: string
							layout: { id: number; name: string }
					  }
					| {
							kind: "authored"
							specSlug: string
							pipelineLabel: string
							stepKey: string
							stepHeading?: string
							layout: { id: number; name: string }
					  }
				interface Variable {
					variableId: string
					label: string
					description: string
					supplier: string
					/** What a layout of this variable reads (its template scope). */
					scope: Record<string, unknown>
					sample: unknown
					/** The package default, for *Back to the default*. */
					default: { id: number; name: string } | null
					/** The pub's choice is not the package default. */
					pubDiffersFromDefault: boolean
					inUse: InUse | null
					rows: Row[]
					/** Where the run uses another layout than the one in use. */
					differs: Difference[]
				}
				namespace One {
					interface Params {
						variableId: string
					}
					interface Response {
						variable?: Variable
						error?: string
					}
				}
				namespace SetPub {
					interface Params {
						variableId: string
						/** A row of that variable; null goes back to the package default. */
						templateId: number | null
					}
					interface Response {
						variable?: Variable
						/** Plain-words advice about the change, e.g. presets that keep their own. */
						warnings?: string[]
						error?: string
					}
				}
				/** W3: what *Use it everywhere* would change. */
				namespace UseEverywhereCounts {
					interface Params {
						variableId: string
					}
					interface Response {
						variableId?: string
						pipelines?: number
						contextTemplates?: number
						/** Templates in a language the check cannot read: not counted. */
						uncheckedContextTemplates?: number
						error?: string
					}
				}
				/** W5: one laid-out key in a context template's scope. */
				interface TemplateKey {
					key: string
					variableId: string
					variableLabel: string
					/** Null when no row resolves: written by the variable's floor. */
					inUse: InUse | null
					/** The SDK's `variableLayoutOffers` shape. */
					offers: { reference: string; label: string }[]
				}
				namespace ForTemplate {
					/** The library asks by step type; a step by pipeline and the panel's opaque step handle. */
					type Params =
						| { nodeType: string }
						| { specSlug: string; stepKey: string }
					/** The asked target, echoed on the answer and the `:error` as sent. */
					interface Echo {
						nodeType?: string
						specSlug?: string
						stepKey?: string
					}
					interface Response extends Echo {
						keys?: TemplateKey[]
						/**
						 * A step target only: the step's heading as the panel shows it
						 * (`ConfigOption.step.heading`). Omitted when no declaration names
						 * the node.
						 */
						stepHeading?: string
						error?: string
					}
					interface Refusal extends Echo {
						error: string
					}
				}
			}
			namespace LibraryPromptWrite {
				interface CloneParams {
					id: number
					name?: string
					/** File the copy under this pipeline (`LibraryPipeline.specId`); absent or null = administrators only. */
					createdForSpecId?: number | null
				}
				interface UpdateParams {
					id: number
					name?: string
					fields?: Record<string, string>
					/** File it under this pipeline (`LibraryPipeline.specId`), or null to clear; absent = unchanged. */
					createdForSpecId?: number | null
					/**
					 * 🚧 R54: hide it from session owners' prompt choice (or offer
					 * it again). Allowed on a built-in prompt too — it is the
					 * choice that is curated, never the text.
					 */
					hidden?: boolean
				}
				interface DeleteParams {
					id: number
				}
				interface Response {
					library?: Library.Response
					/** A clone's new row, so the asker can open it. */
					createdId?: number
					error?: string
				}
			}
			/**
			 * The scripts page (18 §4d): every registered script type, every
			 * authored row, and what is holding each one. Grouped by type on
			 * the client — the content segment is in the id for exactly this.
			 */
			namespace Scripts {
				interface Params {}
				interface ScriptKind {
					/** Pinned id — `core:script:text/transform@1`. */
					typeId: string
					content: string
					operation: string
					semantics: "transform" | "verdict"
					name: string
					description: string
					/** The badge — what a script of this type is able to do. */
					blastRadius: string
					/** The variable space, from the type's declared ports. */
					varsIn: string[]
					varsOut: string[]
					/**
					 * Read-only context some hook supplies beyond the ports —
					 * the union across every hook accepting this type. Part of
					 * the fixed choice set for declared reads; never writable.
					 */
					extras: string[]
				}
				interface Script {
					id: number
					typeId: string
					name: string
					isImmutable: boolean
					enabled: boolean
					source: string
					/** Declared variable I/O (18 §6a). In-but-not-out is read-only. */
					varsIn: string[]
					varsOut: string[]
					/**
					 * What holds it, as words: pipeline labels and
					 * `connection: <name>`. The projection of `use`.
					 */
					usedBy: string[]
					/** Where it is attached, one row per chain or connection. */
					use: UseRow[]
					/** Where it could go: the seams accepting its kind. */
					fits: ScriptFits
				}
				/**
				 * One place a script is attached. A pipeline row is a chain
				 * on a step; `unplaced` when the step does not declare the
				 * seam the chain is stored at (kept and marked, never culled).
				 */
				type UseRow =
					| {
							kind: "pipeline"
							pipelineSlug: string
							pipelineLabel: string
							nodeKey: string
							stepLabel: string
							/** Seam address, or the stored address when unplaced. */
							at: string
							/** The step's opaque handle — `?step=` on the workspace. */
							stepKey: string
							/** The chain option's handle (`data-option-id`). */
							optionId: string
							unplaced: boolean
					  }
					| { kind: "connection"; connectionId: number; connectionName: string }
				/** The seams across installed pipelines whose `accepts` names its kind. */
				interface ScriptFits {
					/** How many seams. */
					seams: number
					/** Pipeline slugs with at least one such seam. */
					pipelines: string[]
					/** Step labels with at least one such seam. */
					steps: string[]
					/** Seam addresses that accept it. */
					at: string[]
					/** Genre names served by those pipelines. */
					genres: string[]
				}
				interface Response {
					types?: ScriptKind[]
					scripts?: Script[]
					/** Pipeline slug → label, for the fits filters' words. */
					pipelineLabels?: Record<string, string>
					error?: string
				}
			}
			/**
			 * Sharing (18 §2, U-S7): the artifact carries the declared I/O so
			 * an importer sees what each script reads and rewrites before
			 * running it; import is per-script opt-in with a report — every
			 * entry lands or is named with a reason.
			 */
			namespace ScriptShare {
				interface ExportParams {
					ids: number[]
				}
				interface ExportResponse {
					blob?: unknown
					filename?: string
					error?: string
				}
				interface ImportParams {
					/** Parsed JSON — a bare entry or a scripts@1 pack. */
					artifact: unknown
					/** Pack indexes to import; absent means all. */
					accept?: number[]
				}
				interface ImportResponse {
					report?: {
						imported: Array<{ name: string; renamed?: string }>
						skipped: Array<{ name: string; reason: string }>
					}
					scripts?: Scripts.Response
					error?: string
				}
			}
			/** Writes on the scripts page. Admin-gated, like the library's. */
			namespace ScriptWrite {
				interface CreateParams {
					typeId: string
					name?: string
				}
				interface CloneParams {
					id: number
					name?: string
				}
				interface UpdateParams {
					id: number
					name?: string
					source?: string
					enabled?: boolean
					varsIn?: string[]
					varsOut?: string[]
				}
				interface DeleteParams {
					id: number
				}
				interface Response {
					scripts?: Scripts.Response
					error?: string
				}
			}
			/** The management page: versions, publish state, and the boot diagnostic. */
			namespace Detail {
				interface Params {
					slug: string
				}
				interface Response {
					spec?: {
						slug: string
						name: string
						versions: {
							id: number
							semver: string
							status: string
							canonicalHash: string
							isActive: boolean
							publishedAt: string | null
							nodeCount: number
						}[]
						/**
						 * The active version's shape, for the builder's map.
						 *
						 * This is topology — node keys, wiring, blocks — and it
						 * is deliberately on `pipelines:detail` rather than
						 * `pipelines:get`. The panel view is what the sidebar
						 * reads and 05 §0a forbids it knowing any of this; the
						 * management screen is the structural view and may.
						 * Keeping the two on different events is what makes the
						 * boundary a fact rather than a convention someone has
						 * to remember.
						 */
						graph?: {
							nodes: {
								key: string
								/** The type's display name, humanized. */
								label: string
								/** `inlet` | `query` | `task` | `oracle` | `outlet`. */
								kind: string
								definitionId: string
								/** Which block it belongs to, if any. */
								clauseId: string | null
								/** `async` | `map` | `loop`. */
								clauseKind: string | null
								/** Which chain within the block — parallel arms. */
								clauseChain: string | null
								position: number
								toggleable: boolean
								enabledDefault: boolean
								/**
								 * The step (`Option.step.key`) this node is configured by, or
								 * null when it declares nothing.
								 *
								 * The map is keyed by node and the inspector by
								 * step, and steps exist only for nodes with
								 * declarations — so without this the two cannot
								 * be paired without the client re-deriving the
								 * panel's indexing and drifting from it.
								 */
								stepKey: string | null
							}[]
							/**
							 * The declared clauses, which say what a frame *means*.
							 *
							 * `each` needs what it iterates over and how many times
							 * at most; `gather` needs whether its chains actually run
							 * concurrently or merely together; `loop` needs its
							 * condition. None of that is derivable from the nodes or
							 * the edges — `over` is a data reference the edge table
							 * never carried — so it is read from `pipeline_clauses`
							 * rather than inferred.
							 */
							clauses: {
								id: string
								kind: string
								/** `parallel` | `sequential`, for gather. */
								mode: string | null
								max: number | null
								/** The port this iterates over, e.g. `batches`. */
								over: string | null
								/** Which clause this one nests inside; null = the spine. */
								parentClauseId: string | null
								/**
								 * The parent's branch (chain) this clause runs in;
								 * null on the spine. Optional: an older server
								 * does not send it.
								 */
								parentClauseChain?: string | null
								/**
								 * loop only — the port whose truthiness repeats
								 * the body ("repeats while generate.hasToolCalls").
								 * The renderable half of the construct (20 §10).
								 */
								repeatWhile: string | null
								/** junction only — the port the branches are chosen on ("junction on parse.call"). */
								on: string | null
								/**
								 * junction only — each branch's declared predicate,
								 * keyed by chain name. Declarations, never code.
								 */
								branches: Record<
									string,
									{
										path?: string
										equals?: unknown
										truthy?: boolean
										default?: boolean
									}
								> | null
								/**
								 * The step (`Option.step.key`) that configures the clause itself.
								 *
								 * A clause carries a setting of its own — whether its
								 * chains run together — so it is a step like any
								 * node, and the frame has to be selectable or that
								 * step is unreachable.
								 */
								stepKey: string | null
							}[]
							edges: {
								/** The source node, when the source is a node. */
								from: string | null
								/**
								 * The source *block*, when it is not.
								 *
								 * A map block's output feeds the next node as
								 * `drafting --main--> synth`, and its iteration
								 * variable appears as `drafting.$item`. Both have
								 * no `fromNodeId`, so reading only nodes drops
								 * the two edges that make a block legible — the
								 * one going in and the one coming out.
								 */
								fromBlock: string | null
								fromPort: string
								to: string
							}[]
						}
					}
					error?: string
				}
			}
			/** Recent runs, for the simplified inspector (05 §0a, §6). */
			/**
			 * One version of a pipeline as the document it is (the canvas tab,
			 * PLAN-pipeline-canvas-and-genre-authoring P1). Admin only, like
			 * `detail`: a document is topology and then some — node config, every
			 * edge's ports, the clauses' rules — and 05 §0a keeps all of that off
			 * the sidebar's event. `versionId` absent means the active version.
			 */
			namespace Document {
				interface Params {
					slug: string
					versionId?: number
				}
				interface Response {
					document?: import("@serene-pub/sdk").SpecDocument
					version?: {
						id: number
						semver: string
						status: string
						canonicalHash: string
						isActive: boolean
					}
					error?: string
				}
			}
			/**
			 * The pipeline editor's server half (PLAN-pipeline-canvas-and-genre-
			 * authoring §4.2). All admin-only. A draft is per admin per spec, may
			 * be invalid, and is never a version row until it is published.
			 */
			namespace Draft {
				interface Draft {
					document: import("@serene-pub/sdk").SpecDocument
					findings: import("@serene-pub/sdk").Finding[]
					basedOnVersionId: number | null
					basedOnSemver: string | null
					updatedAt: string
				}
				interface Affected {
					configId: number
					configName: string
					/** `nodeKey.slot` (`.path` when the value is a field of the slot). */
					culled: string[]
					backfilled: string[]
				}
			}
			namespace DraftGet {
				interface Params {
					slug: string
				}
				interface Response {
					slug?: string
					draft?: Draft.Draft | null
					/** Core's or a plugin's: editing it must fork first. */
					shipped?: boolean
					error?: string
				}
			}
			namespace DraftPut {
				interface Params {
					slug: string
					document: import("@serene-pub/sdk").SpecDocument
				}
				interface Response {
					slug?: string
					draft?: Draft.Draft
					error?: string
				}
			}
			namespace DraftDiscard {
				interface Params {
					slug: string
				}
				interface Response {
					slug?: string
					discarded?: true
					error?: string
				}
			}
			namespace DraftPreview {
				interface Params {
					slug: string
					semver: string
				}
				interface Response {
					slug?: string
					findings?: import("@serene-pub/sdk").Finding[]
					/**
					 * A version of this spec already carries the semver under a
					 * different hash. Information, not a refusal: publishing
					 * inserts a new row and retires the old (ruling 2026-09-10).
					 */
					semverTaken?: boolean
					affected?: Draft.Affected[]
					error?: string
				}
			}
			namespace DraftPublish {
				interface Params {
					slug: string
					semver: string
				}
				interface Response {
					slug?: string
					version?: { id: number; semver: string; canonicalHash: string }
					reconcile?: { culled: number; backfilled: number }
					error?: string
				}
			}
			namespace Composite {
				/**
				 * A composite step's stored document: a run of steps lifted
				 * out of a spec, keys relative (canvas `extractComposite`).
				 */
				interface Document {
					nodes: import("@serene-pub/sdk").DocNode[]
					clauses: import("@serene-pub/sdk").BuiltClause[]
					/** Refs that reach outside the composite: what an insertion re-wires. */
					reads: Array<{ key: string; path: string; node: string; port?: string }>
				}
				interface Summary {
					/** `<owner>:composite/<name>` */
					slug: string
					label: string
					nodeCount: number
					reads: Document["reads"]
					updatedAt: string
				}
				interface Listed extends Summary {
					document: Document
				}
			}
			namespace Catalogue {
				interface Params {}
				interface Response {
					definitions?: import("@serene-pub/sdk").RegistryEntry[]
					/** The pipeline library's composite steps, ordered by label. */
					composites?: Composite.Listed[]
					error?: string
				}
			}
			namespace CompositeSave {
				interface Params {
					/** `<owner>:composite/<name>` — plugin slug grammar for the owner, never `core`. */
					slug: string
					label: string
					document: Composite.Document
				}
				interface Response {
					slug?: string
					composite?: Composite.Summary
					error?: string
				}
			}
			namespace CompositeDelete {
				interface Params {
					slug: string
				}
				interface Response {
					slug?: string
					deleted?: true
					error?: string
				}
			}
			namespace Fork {
				interface Params {
					slug: string
					/** The owner segment while the pub has no owner slug; absent once it has one. */
					ownerSlug?: string
					name: string
					label: string
				}
				interface Response {
					slug?: string
					error?: string
				}
			}
			namespace Runs {
				interface Params {
					sessionId?: number
					/** Only this pipeline's runs — filtered on the server, before `limit`. */
					specSlug?: string
					limit?: number
				}
				interface Response {
					runs: {
						id: number
						runId: string
						specSlug: string
						/** Whose run it is: the list is an administrator's, of every user's runs (R55). */
						userId: number | null
						username?: string | null
						/** The authored semver the slug resolved to. */
						specVersion: string
						/**
						 * The canonical hash of the document this run actually
						 * ran (ruling 2026-09-10).
						 *
						 * The slug and semver name an indirection: an edited
						 * document republishes under the same semver and the
						 * slug moves on, so the pair says *which pipeline* and
						 * this says *which document*. Null on a run that
						 * recorded none, which is one written before the column
						 * existed and whose backfill found no version row.
						 */
						specHash: string | null
						/**
						 * Whether the slug still resolves to that document.
						 *
						 * False for a receipt whose pipeline has been edited
						 * since — and false for one with no hash at all, because
						 * "current" would be a claim the row cannot support.
						 */
						specHashIsCurrent: boolean
						/**
						 * Set when the pinned document was superseded by the
						 * one-shot rename of 2026-09-16 rather than by an edit —
						 * the same content under new words and a new hash. The
						 * inspector reads *renamed <date>*, not *superseded*.
						 */
						specHashRenamedAt: string | null
						outcome: string
						haltNodeKey: string | null
						haltReason: string | null
						elapsedMs: number
						tokensSpent: number
						isPreview: boolean
						/**
						 * Every row this run produced, in the order it made
						 * them.
						 *
						 * Replaced a single `messageId`, which could only ever
						 * name one message and named none at all for the runs
						 * that produce several (greeting seeding) or produce
						 * something other than a message (an image render, a
						 * summary entry). Ruled 2026-09-08: messages are
						 * relational artifacts.
						 *
						 * `kind` is `message` | `file` | `variant` |
						 * `lore_entry`; `action` is `created` | `updated` |
						 * `attached`. `entityId` is the row's id in its own
						 * table — and deliberately not a foreign key behind the
						 * scenes, because the evidence outlives its subject.
						 */
						artifacts: {
							kind: string
							entityId: number
							action: string
						}[]
						/**
						 * The session this run belonged to, when it belonged to
						 * one.
						 *
						 * Carried so a receipt on screen can offer the
						 * session-wide view beside it — the run says what fired
						 * this turn, `pipelines:sessionEntryUsage` says what
						 * has ever fired, and without this the panel showing
						 * the first has no way to ask for the second. Null on a
						 * run with no session, and on one whose session has
						 * since been deleted (the column is `set null`).
						 */
						sessionId: number | null
						startedAt: string
						/** Which family of registration started it: event, action or routine; null when none did. */
						triggerFamily: string | null
						/** What a routine-log line is (a run, a skip, a pause, a note); null on a row that is not a routine's; absent from a single run's read. */
						routineKind?: SdkRoutineLogEntryV1["kind"] | null
						/** The registration that started it, as its derived key; null when none did. */
						registrationKey: string | null
						/** The receipt's trigger source. */
						triggerSource: string
						/** When the run ended (ISO). */
						endedAt: string
						/** The run that dispatched this one; null when nothing did. */
						parentRunId: string | null
						/** How deep in a dispatch tree it stands; 0 for a root. */
						depth: number
					}[]
					/** The session asked for, echoed so a reader of one session's runs can tell its reply from another's. */
					sessionId?: number
				}
			}
		}

		// Users namespace
		namespace Users {
			namespace Get {
				interface Params {}
				interface Response {
					/** The row, with its avatar's address joined on. */
					user: WithAvatarMedia<SelectUser>
				}
			}
			namespace SetTheme {
				interface Params {
					theme: string
					darkMode: boolean
				}
				interface Response {}
			}
			namespace SetPassphrase {
				interface Params {
					passphrase: string
					/** Administrator only: turn user accounts on once the passphrase is set (setting it ends this socket, so the client cannot ask afterwards). */
					enableAccounts?: boolean
				}
				interface Response {
					success: boolean
					message?: string
				}
			}
			namespace HasPassphrase {
				interface Params {}
				interface Response {
					hasPassphrase: boolean
				}
			}
			namespace UpdateDisplayName {
				interface Params {
					/** Empty clears the display name. */
					displayName: string
				}
				interface Response {
					success: boolean
					/** NULL when the name was cleared. */
					displayName: string | null
				}
			}
			namespace UpdateAvatar {
				interface Params {
					/** A picture replaces the account's avatar; `null` clears it. */
					avatarFile: Buffer | null
				}
				interface Response {
					avatarMediaId: number | null
					avatarMedia: AvatarMedia | null
				}
			}
			namespace SetTimeZone {
				interface Params {
					/** An IANA id; stored in the engine's canonical spelling. */
					timeZone: string
					/**
					 * Write only while the account has none — the browser's
					 * first-load report. The settings picker leaves it off.
					 */
					onlyIfUnset?: boolean
				}
				interface Response {
					success: boolean
					/** False when `onlyIfUnset` found a zone already set. */
					changed: boolean
					timeZone: string
				}
			}
			namespace ChangePassphrase {
				interface Params {
					currentPassphrase: string
					newPassphrase: string
				}
				interface Response {
					success: boolean
					message?: string
				}
			}
			namespace Logout {
				interface Params {}
				interface Response {
					success: boolean
				}
			}
			namespace List {
				interface Params {
					search?: string
				}
				interface Response {
					users: SelectUser[]
				}
			}
			namespace Create {
				interface Params {
					username: string
					displayName?: string
					isAdmin?: boolean
					passphrase: string
				}
				interface Response {
					user: SelectUser
				}
			}
			namespace Update {
				interface Params {
					id: number
					username?: string
					displayName?: string
					isAdmin?: boolean
					passphrase?: string
				}
				interface Response {
					user: SelectUser
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				interface Response {
					success: boolean
				}
			}
		}

		// Ollama namespace
		namespace Ollama {
			namespace SetBaseUrl {
				interface Params {
					baseUrl: string
				}
				interface Response {
					success: string
				}
			}
			namespace ModelsList {
				interface Params {
					/**
					 * The Ollama connection whose host to use (plan 2026-09-24
					 * B4). ⏳ Omitted: the manager's saved address.
					 */
					connectionId?: number
				}
				interface Response {
					/** The connection this answer is for — scoped events carry their scope. */
					connectionId?: number | null
					models: any[]
				}
			}
			namespace DeleteModel {
				interface Params {
					modelName: string
					/**
					 * The Ollama connection whose host to use (plan 2026-09-24
					 * B4). ⏳ Omitted: the manager's saved address.
					 */
					connectionId?: number
				}
				interface Response {
					success: string
				}
			}
			namespace ConnectModel {
				interface Params {
					modelName: string
					/**
					 * Put the model on THIS connection and use it for chat (plan
					 * 2026-09-24 B4). ⏳ Omitted: the legacy lookup-or-create of a
					 * one-model endpoint by name.
					 */
					connectionId?: number
				}
				interface Response {
					success: string
				}
			}
			namespace ListRunningModels {
				interface Params {
					/**
					 * The Ollama connection whose host to use (plan 2026-09-24
					 * B4). ⏳ Omitted: the manager's saved address.
					 */
					connectionId?: number
				}
				interface Response {
					/** The connection this answer is for — scoped events carry their scope. */
					connectionId?: number | null
					runningModels: any[]
				}
			}
			namespace PullModel {
				interface Params {
					modelName: string
					/**
					 * The Ollama connection whose host to use (plan 2026-09-24
					 * B4). ⏳ Omitted: the manager's saved address.
					 */
					connectionId?: number
				}
				interface Response {
					success: string
				}
			}
			namespace Version {
				interface Params {
					/** Test this URL instead of the saved ollamaManagerBaseUrl — lets the
					 * setup screen's "Test" button check what's currently typed rather
					 * than whatever was last persisted. */
					baseUrl?: string
					/**
					 * The Ollama connection whose host to use (plan 2026-09-24
					 * B4). ⏳ Omitted: the manager's saved address.
					 */
					connectionId?: number
				}
				interface Response {
					/** The connection this answer is for — scoped events carry their scope. */
					connectionId?: number | null
					version: string
				}
			}
			namespace IsUpdateAvailable {
				interface Params {
					/**
					 * The Ollama connection whose host to use (plan 2026-09-24
					 * B4). ⏳ Omitted: the manager's saved address.
					 */
					connectionId?: number
				}
				interface Response {
					/** The connection this answer is for — scoped events carry their scope. */
					connectionId?: number | null
					isUpdateAvailable: boolean
					currentVersion?: string
					latestVersion?: string
				}
			}
			namespace SearchAvailableModels {
				interface Params {
					searchTerm: string
					source: string
					/**
					 * What the search is for. "embedding" narrows Hugging Face to
					 * embedding models (`pipeline_tag=feature-extraction`); absent is
					 * chat, as every caller that predates embeddings sends.
					 */
					kind?: OllamaModelKind
				}
				interface Response {
					models: any[]
					// Optional - not sent alongside `models` by the server today, but
					// the client's success-path handler defensively checks for it
					// (errors currently arrive via the separate
					// "ollama:searchAvailableModels:error" event).
					error?: string
				}
			}
			namespace ClearDownloadHistory {
				interface Params {}
				interface Response {
					success: string
				}
			}
			namespace CancelPull {
				interface Params {
					modelName: string
					/**
					 * The Ollama connection whose host to use (plan 2026-09-24
					 * B4). ⏳ Omitted: the manager's saved address.
					 */
					connectionId?: number
				}
				interface Response {
					success: string
				}
			}
			namespace GetDownloadProgress {
				interface Params {}
				interface Response {
					downloadingQuants: any
				}
			}
			namespace PullProgress {
				interface Params {}
				interface Response {
					downloadingQuants: any
				}
			}
			namespace RecommendedModels {
				interface Params {
					/**
					 * Which half of the recommended list (owner ruling 2026-09-25:
					 * one Ollama connection serves chat AND embeddings). Absent is
					 * chat, so a caller that sends `{}` is never handed an
					 * embedding model.
					 */
					kind?: OllamaModelKind
				}
				/** One choosable quant of a recommended row. */
				interface RecommendedQuant {
					label: string
					/** The pull tag Ollama accepts: `hf.co/<repo>:<quant>`. */
					tag: string
					filename: string
					sizeBytes?: number
					/** True for exactly the quant the list recommends. */
					recommended: boolean
				}
				/** A recommended.yaml row plus its quant list. */
				interface RecommendedModel {
					name: string
					pull: string
					size: number
					recommended_vram: number
					tags: string[]
					details: {
						parameter_size: string
						quantization_level: string
						modified_at: string
						description: string
					}
					quants: RecommendedQuant[]
					/** Why `quants` is empty (library name, or HF did not answer). */
					quantsNote?: string
				}
				interface Response {
					recommendedModels: RecommendedModel[]
					// Optional - see SearchAvailableModels.Response.error above for
					// why the success-path handler defensively checks for this.
					error?: string
				}
			}
			/** What an Ollama model is FOR, as a caller asks. */
			type OllamaModelKind = "chat" | "embedding"
		}

		namespace KoboldCPP {
			/** What a model file is: which of koboldcpp's loaders opens it
			 * (`--model`, `--sdmodel`, `--embeddingsmodel`). "unknown" = the
			 * classifier could not tell; shown in both the text and image
			 * lists rather than hidden from either. */
			type ModelKind = "text" | "image" | "embeddings" | "unknown"
			/** How good the `kind` answer is, descending: who is allowed to
			 * overwrite it. Nothing automatic ever overwrites "user". */
			type ModelKindSource = "user" | "detected" | "declared" | "assumed"
			/** A kind a caller can ASK for. "unknown" is an answer, never a request. */
			type ModelKindFilter = "text" | "image"

			namespace SetBaseUrl {
				interface Params {
					baseUrl: string
				}
				interface Response {
					success: boolean
				}
			}
			namespace SetModelsDir {
				interface Params {
					dir: string
					/**
					 * Which directory this sets. REQUIRED, with no default: there
					 * are two columns now, and a caller that forgot to say would
					 * silently repoint the other one — which reads to a user as
					 * every model they own disappearing at once.
					 */
					kind: ModelKindFilter
				}
				interface Response {
					success: boolean
				}
			}
			namespace Version {
				interface Params {
					/** Test this URL instead of the saved koboldCppManagerBaseUrl — lets
					 * the setup screen's "Test" button check what's currently typed
					 * rather than whatever was last persisted. */
					baseUrl?: string
				}
				interface Capabilities {
					txt2img: boolean
					vision: boolean
					tts: boolean
					transcribe: boolean
					embeddings: boolean
					multiplayer: boolean
					websearch: boolean
					adminEnabled: boolean
				}
				interface Response {
					version: string
					capabilities: Capabilities
					isLocal: boolean
				}
			}
			namespace IsUpdateAvailable {
				interface Params {}
				interface Response {
					isUpdateAvailable: boolean
					currentVersion?: string
					latestVersion?: string
					releaseUrl?: string
				}
			}
			namespace ListModels {
				interface Params {}
				interface ModelFile {
					name: string
					size: number
					modelName?: string
					modelUrl?: string
					description?: string
					quantization?: string
					sizeBytes?: number
					/** Required, not optional: every scanned file is backed by a
					 * row whose kind/kind_source columns are NOT NULL. */
					kind: ModelKind
					kindSource: ModelKindSource
					/** Why the classifier said so, for the Unverified badge's tooltip. */
					kindReason?: string
					/**
					 * Which directory the file was actually found in — evidence, not
					 * a verdict. A model whose `kind` disagrees with this is either a
					 * user override or a legacy flat install, and the UI needs to be
					 * able to tell those apart from a file sitting where it belongs.
					 */
					dirKind: ModelKindFilter
				}
				interface Response {
					currentModel: string | null
					availableModels: ModelFile[]
					/**
					 * The TEXT models directory is set. Keeps its original meaning
					 * rather than widening to "either", because three client files
					 * already read it and a silently-broadened flag would have them
					 * claiming a directory is configured when the one they are
					 * showing is not.
					 */
					/**
					 * A models directory is configured at all.
					 *
					 * One flag for both kinds, because the image directory falls
					 * back to the text one when unset — so a separate
					 * `imageModelsDirSet` could only ever repeat this value, and a
					 * second source for one fact is how the two come to disagree.
					 */
					modelsDirSet: boolean
				}
			}
			namespace DeleteModel {
				interface Params {
					modelName: string
				}
				interface Response {
					success: boolean
				}
			}
			namespace LoadModel {
				interface Params {
					filename: string
				}
				interface Response {
					success: string
				}
			}
			namespace ConnectModel {
				interface Params {
					modelName: string
				}
				interface Response {
					success: string
				}
			}
			/**
			 * The image counterpart of ConnectModel, and a separate event rather
			 * than a `kind` param on it: the two branches share almost nothing.
			 * Different type predicate, different response.
			 *
			 * They no longer differ in how the default is registered, which used
			 * to be the third reason: text starred
			 * `system_settings.default_connection_id` — a slot an image
			 * connection had no business claiming — while image wrote
			 * `connection_defaults`. Both write `connection_defaults` now, under
			 * the capability each one actually means.
			 */
			namespace ConnectImageModel {
				interface Params {
					filename: string
				}
				interface Response {
					success?: string
					error?: string
				}
			}
			/**
			 * "Use for embeddings": this file as an `embeddings` model on the
			 * managed endpoint — and NOT the star. Moving the embedding star
			 * re-indexes, so it goes through `connections:setDefault` behind
			 * the caller's confirmation (`useStarConfirm`); this answers the
			 * pair that confirmation is about. A refusal is
			 * `koboldcpp:connectEmbeddingModel:error`.
			 */
			namespace ConnectEmbeddingModel {
				interface Params {
					filename: string
				}
				interface Response {
					/** The file asked about, so a waiting caller knows its answer. */
					filename: string
					/** The managed endpoint. */
					connectionId: number
					/** Its `connection_models` row for the file. */
					modelId: number
					/** That row's display name. */
					name: string
				}
			}
			namespace Perf {
				interface Params {}
				interface Response {
					lastProcess: number
					lastEval: number
					lastTokenCount: number
					queue: number
					idle: boolean
					uptime: number
					avgGenSpeed: number
					avgPromptSpeed: number
					totalGens: number
				}
			}
			namespace GetLoadedConfig {
				interface Params {}
				/**
				 * One model this process believes is loaded, plus the knobs it was
				 * loaded with. The knob fields are per-kind and mutually exclusive:
				 * contextSize/gpuLayers/flashAttention/batchSize are text-only,
				 * threads/quant are image-only. They are optional here rather than
				 * split into a union because this crosses the wire and the client
				 * reads them for display, never to decide anything.
				 */
				interface Resident {
					file: string
					contextSize?: number
					gpuLayers?: number
					flashAttention?: boolean
					batchSize?: number
					threads?: number
					quant?: 0 | 1 | 2
				}
				/**
				 * The speech slot (`--ttsmodel`, plus `--ttswavtokenizer` for the
				 * two-file families). Its own shape rather than `Resident`: the
				 * loader records paths, not knobs, and the wire mirrors the
				 * loader's `AudioModelSlot` field for field (lane V finding V-6,
				 * 2026-10-28).
				 */
				interface ResidentAudio {
					/** Bare filename of the speech model, for display. */
					ttsFile?: string
					ttsModelPath: string
					ttsWavTokenizerPath?: string
					ttsGpu?: boolean
				}
				interface Response {
					/**
					 * What is resident, per kind — null if nothing is loaded, or if
					 * this process does not know (right after a restart, say;
					 * koboldcpp does not expose these for querying).
					 *
					 * A map rather than one model, because "how many are resident"
					 * is the model manager's decision and not this payload's. Today
					 * exactly one key is ever present; a client that reads both
					 * keeps working when that stops being true.
					 */
					config: {
						resident: { text?: Resident; image?: Resident; audio?: ResidentAudio }
						rawConfigJson: string
					} | null
				}
			}
			namespace SearchModels {
				interface Params {
					searchTerm: string
					/** Defaults to "text" when absent. */
					kind?: ModelKindFilter
				}
				interface PullOption {
					label: string
					filename: string
					downloadUrl: string
					sizeBytes?: number
				}
				interface ModelResult {
					name: string
					description?: string
					downloads?: number
					likes?: number
					trendingScore?: number
					url?: string
					pullOptions: PullOption[]
					/** Repo carries the `stable-diffusion.cpp` tag — the exact GGUF
					 * flavour koboldcpp requires. Badged and sorted first, never
					 * filtered on: legitimate SDXL repos are tagged `diffusers`. */
					sdcpp?: boolean
				}
				interface Response {
					models: ModelResult[]
				}
			}
			namespace DownloadModel {
				interface Params {
					modelName: string
					filename: string
					downloadUrl: string
					modelUrl?: string
					description?: string
					quantization?: string
					sizeBytes?: number
					/** The tab the user was in. Stored with kind_source "declared";
					 * the finished file is then sniffed and may correct it — a
					 * declaration is a guess about a file, a detection is a
					 * measurement of the file we now hold. Defaults to "text".
					 * "speech" (a request only, never stored) files a KoboldCPP speech
					 * model or codec in the text folder; anything else the detector
					 * sees as speech or transcription is refused. */
					kind?: ModelKindFilter | "speech"
					/**
					 * The vision projector that pairs with a text model (the
					 * list's `mmproj`): fetched after the model into the same
					 * folder, then set as the new model row's `visionProjector`
					 * on every managed KoboldCPP (★A, 2026-11-11). Text kind only.
					 */
					visionProjector?: VisionProjectorPull
				}
				interface Response {
					success: boolean
				}
			}
			/** A projector file to fetch beside a model. */
			interface VisionProjectorPull {
				filename: string
				downloadUrl: string
				sizeBytes?: number
			}
			namespace DownloadProgress {
				interface DownloadEntry {
					filename: string
					modelName: string
					status: string
					downloaded: number
					total: number
					isDone: boolean
				}
				interface Response {
					downloads: Record<string, DownloadEntry>
				}
			}
			namespace CancelDownload {
				interface Params {
					filename: string
				}
				interface Response {
					success: boolean
				}
			}
			namespace GetDownloadProgress {
				interface Params {}
				interface Response {
					downloads: DownloadProgress.Response["downloads"]
				}
			}
			namespace ClearDownloadHistory {
				interface Params {}
				interface Response {
					success: boolean
				}
			}
			namespace RecommendedModels {
				interface RecommendedModel extends SearchModels.ModelResult {
					ollamaName: string
					/** The list's quoted size in decimal bytes (the YAML's GB × 1e9);
					 * absent when the list quotes none. The Hub's sibling list
					 * carries no sizes, so `pullOptions[].sizeBytes` is usually empty. */
					sizeBytes?: number
					recommendedVram?: number
					parameterSize?: string
					/** The list's own tag vocabulary (`roleplay`, `vision`, …). */
					tags?: string[]
					/** The projector Get fetches with the model, when the list names one. */
					visionProjector?: VisionProjectorPull
				}
				interface Params {
					/** Defaults to "text" when absent. */
					kind?: ModelKindFilter
				}
				interface Response {
					models: RecommendedModel[]
					/**
					 * The catalog could not be fetched, as opposed to being
					 * empty. The two look identical in a list and mean opposite
					 * things: empty says "there are none, go search Hugging
					 * Face", while failed usually means Hugging Face is exactly
					 * what is unreachable.
					 */
					failed?: boolean
				}
			}
			namespace SetModelKind {
				interface Params {
					filename: string
					/**
					 * Every kind but "unknown" — wider than `ModelKindFilter`,
					 * which also names a models DIRECTORY, and embedding models
					 * have none of their own (they share the text one).
					 */
					kind: Exclude<ModelKind, "unknown">
				}
				interface Response {
					success: boolean
				}
			}

			// --- Managed mode ---

			namespace SetManagedMode {
				interface Params {
					mode: "managed" | "external" | null
				}
				interface Response {
					success: boolean
				}
			}
			namespace SetManagedPort {
				interface Params {
					port: number
				}
				interface Response {
					success: boolean
				}
			}
			namespace SetManagedBinaryDir {
				interface Params {
					dir: string
					variant?: string
				}
				interface Response {
					success: boolean
					error?: string
				}
			}
			namespace SetManagedAdminPassword {
				interface Params {
					/** Empty string clears the stored password. */
					password: string
				}
				interface Response {
					success: boolean
					error?: string
				}
			}
			namespace SetModelTtl {
				interface Params {
					ttlSecs: number
				}
				interface Response {
					success: boolean
				}
			}
			/** Keep the text and the image model loaded together when the card has room. */
			namespace SetCoLoad {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
				}
			}
			namespace SetSubprocessTimeout {
				interface Params {
					timeoutSecs: number
				}
				interface Response {
					success: boolean
				}
			}
			namespace ListBinaryVariants {
				interface Params {
					tag?: string
				}
				interface BinaryVariant {
					name: string
					displayName: string
					platform: "linux" | "windows" | "macos" | "other"
					description: string
					downloadUrl: string
					sizeBytes: number
				}
				interface Response {
					variants: BinaryVariant[]
					releaseTag: string
					defaultDir: string
				}
			}
			namespace ListReleaseVersions {
				interface Params {}
				interface ReleaseVersion {
					tag: string
					publishedAt: string
					isLatest: boolean
				}
				interface Response {
					versions: ReleaseVersion[]
				}
			}
			namespace DownloadBinary {
				interface Params {
					assetName: string
					downloadUrl: string
					destDir: string
					releaseTag: string
				}
				interface Response {
					success: boolean
				}
			}
			namespace CheckManagedBinaryUpdate {
				interface Params {}
				interface Response {
					isUpdateAvailable: boolean
					installedTag: string | null
					latestTag: string
					releaseUrl: string
				}
			}
			namespace BinaryDownloadProgress {
				interface DownloadState {
					assetName: string
					status:
						| "starting"
						| "downloading"
						| "success"
						| "error"
						| "cancelled"
					downloaded: number
					total: number
					isDone: boolean
					error?: string
				}
				interface Response {
					download: DownloadState | null
				}
			}
			namespace GetBinaryDownloadProgress {
				interface Params {}
				interface Response {
					download: BinaryDownloadProgress.DownloadState | null
				}
			}
			namespace CancelBinaryDownload {
				interface Params {}
				interface Response {
					success: boolean
				}
			}
			namespace StartSubprocess {
				interface Params {
					/**
					 * Turn the manager back on first. The Offline row's Start: an
					 * install switched off with its files kept is started in ONE
					 * call, so a flag flipped without a start (or the reverse) is
					 * never left behind.
					 */
					enable?: boolean
				}
				interface Response {
					success: boolean
				}
			}
			namespace StopSubprocess {
				interface Params {}
				interface Response {
					success: boolean
					error?: string
				}
			}
			namespace SubprocessStatus {
				interface Response {
					status:
						| "stopped"
						| "starting"
						| "running"
						| "crashed"
						| "stopping"
					pid: number | null
					startedAt: string | null
					lastError: string | null
					restartCount: number
					/**
					 * The last co-load decision's sentence (`decideCoLoad`), null until
					 * one is made or after the process goes.
					 */
					coLoadReason?: string | null
				}
			}
			namespace GetSubprocessStatus {
				interface Params {}
				interface Response {
					status: SubprocessStatus.Response
				}
			}
			namespace UnloadModel {
				interface Params {}
				interface Response {
					success: boolean
				}
			}
		}

		/**
		 * 🚧 audio.cpp, run by Serene Pub: the second managed service beside
		 * KoboldCPP. Serene Pub downloads the audio.cpp binary and the speech and
		 * transcription model packages, writes its `server.json`, and supervises
		 * the process. Every handler is admin-only.
		 *
		 * Request events (client → server, ack'd): `audiocpp:getSettings`,
		 * `audiocpp:updateSettings`, `audiocpp:listBinaryVariants`,
		 * `audiocpp:listReleaseVersions`, `audiocpp:downloadBinary`,
		 * `audiocpp:cancelBinaryDownload`, `audiocpp:installState`,
		 * `audiocpp:listPackages`, `audiocpp:downloadPackage`,
		 * `audiocpp:cancelPackageDownload`, `audiocpp:removePackage`,
		 * `audiocpp:setPackageEnabled`, `audiocpp:confirmFamily`,
		 * `audiocpp:getStatus`, `audiocpp:start`, `audiocpp:stop`,
		 * `audiocpp:restart`.
		 *
		 * Pushes (server → client): `audiocpp:binaryDownloadProgress`,
		 * `audiocpp:packageDownloadProgress`, `audiocpp:subprocessStatus`.
		 *
		 * A refused request answers on `audiocpp:<event>:error` with
		 * `Sockets.ErrorResponse`, as KoboldCPP's do.
		 */
		namespace AudioCpp {
			/** The compute backend an audio.cpp build runs on. */
			type Backend = "cpu" | "vulkan" | "cuda" | "metal" | "rocm"
			/** What a model package does: speech (`tts`), transcription (`asr`), or voice design (`vdes`). */
			type PackageTask = "tts" | "asr" | "vdes"
			/**
			 * The five words KoboldCPP's subprocess status uses too — the shared
			 * supervisor factory reports these. There is no "error" status; a
			 * failure is `crashed` plus `StatusView.lastError`.
			 */
			type ProcessStatus =
				| "stopped"
				| "starting"
				| "running"
				| "crashed"
				| "stopping"

			/** Everything the settings page shows, secrets excluded. */
			interface SettingsView {
				/** The managed audio.cpp is switched on. */
				enabled: boolean
				/** Directory the binary is installed in; null until one is downloaded. */
				binaryDir: string | null
				/** The release asset name installed (e.g. `audio-v0.9.3-bin-ubuntu-x64-cpu-portable.tar.gz`); null until installed. */
				binaryVariant: string | null
				/** The release tag installed; null until installed. */
				releaseTag: string | null
				/** Port the process listens on (default 5002). */
				port: number
				/** Models directory as saved; null = `<models>/audio`. */
				modelsDir: string | null
				/** The effective models directory (what null resolves to, or the saved one). */
				modelsDirResolved: string
				/** Backend of the installed variant; null until installed. */
				backend: Backend | null
				/** GPU/device index to run on; null = audio.cpp's default device. */
				deviceIndex: number | null
				/** CPU threads; null = audio.cpp's default. */
				threads: number | null
				/** Most models held loaded at once; null = Serene Pub's rule (2 on GPU builds, 1 on CPU). */
				maxLoadedModels: number | null
				/** Milliseconds a loaded model idles before it is unloaded; null = audio.cpp's default. */
				idleUnloadMs: number | null
				/** Idle minutes before the process is stopped; 0 = never. */
				subprocessTimeoutMinutes: number
				/** Hash of the server.json the process was last spawned with; null until the first spawn. Differs from the current file's hash = a restart is due. */
				configHash: string | null
				/** `http://127.0.0.1:<port>`, derived from `port`. */
				baseUrl: string
			}
			/** The editable subset of `SettingsView`. The install fields (`binaryDir`, `binaryVariant`, `releaseTag`, `backend`) and `configHash` are written by `downloadBinary` and the config writer, never here. */
			interface EditableSettings {
				/** Switch the managed audio.cpp on or off. */
				enabled: boolean
				/** Port to listen on. */
				port: number
				/** Models directory; null = `<models>/audio`. */
				modelsDir: string | null
				/** Device index; null = default device. */
				deviceIndex: number | null
				/** CPU threads; null = default. */
				threads: number | null
				/** Most models loaded at once; null = Serene Pub's rule. */
				maxLoadedModels: number | null
				/** Idle milliseconds before a model unloads; null = default. */
				idleUnloadMs: number | null
				/** Idle minutes before the process stops; 0 = never. */
				subprocessTimeoutMinutes: number
			}

			namespace GetSettings {
				interface Params {}
				interface Response {
					/** The current settings. */
					settings: SettingsView
				}
			}
			namespace UpdateSettings {
				/** Any subset of the editable fields; absent fields are left alone. */
				type Params = Partial<EditableSettings>
				interface Response {
					/** The settings after the update. */
					settings: SettingsView
				}
			}

			/** One installable build of audio.cpp. */
			interface BinaryVariant {
				/** Display name (e.g. "Linux, NVIDIA CUDA"). */
				name: string
				/** The release asset file name; what `downloadBinary` takes. */
				assetName: string
				/** Download size in bytes. */
				sizeBytes: number
				/** The compute backend this build runs on. */
				backend: Backend
				/** A `-portable` build (audio.cpp's own suffix: built to run on more CPUs, at some speed cost). */
				portable: boolean
				/** A second asset that must be fetched with it (e.g. the matching `cudart-*` archive on Windows CUDA). */
				needsRuntimeAsset?: string
				/** The build Serene Pub proposes for this machine. */
				recommended?: boolean
				/** Why to pick it (or not) — pickers explain why. */
				reason?: string
			}
			namespace ListBinaryVariants {
				interface Params {
					/** Release tag to list; absent = the latest. */
					tag?: string
				}
				interface Response {
					/** Builds available for this release, this platform first. */
					variants: BinaryVariant[]
					/** The release tag the list is for. */
					releaseTag: string
				}
			}
			namespace ListReleaseVersions {
				interface Params {}
				interface ReleaseVersion {
					/** Release tag. */
					tag: string
					/** ISO time the release was published. */
					publishedAt: string
					/** True for the newest release. */
					isLatest: boolean
				}
				interface Response {
					/** Releases, newest first. */
					versions: ReleaseVersion[]
				}
			}
			namespace DownloadBinary {
				interface Params {
					/** The release asset to install (`BinaryVariant.assetName`). */
					assetName: string
					/** The release tag to take it from. */
					releaseTag: string
				}
				interface Response {
					/** The download started; progress arrives on `audiocpp:binaryDownloadProgress`. */
					success: boolean
				}
			}
			namespace BinaryDownloadProgress {
				interface DownloadState {
					/** The asset being fetched. */
					assetName: string
					/** Where the download is. */
					status:
						| "starting"
						| "downloading"
						| "unpacking"
						| "success"
						| "error"
						| "cancelled"
					/** "runtime" = the second asset (the `cudart-*` archive); "binary" = audio.cpp itself. */
					phase?: "binary" | "runtime"
					/** Bytes received so far for this phase. */
					downloaded: number
					/** Bytes expected for this phase; 0 when unknown. */
					total: number
					/** The download has finished, one way or another. */
					isDone: boolean
					/** Why it failed, when `status` is "error". */
					error?: string
					/** False = no published checksum to check against; shown as "unverified". */
					verified?: boolean
				}
				/** Push; `null` = nothing downloading. */
				interface Response {
					download: DownloadState | null
				}
			}
			namespace CancelBinaryDownload {
				interface Params {}
				interface Response {
					success: boolean
				}
			}
			namespace InstallState {
				interface Params {}
				interface Response {
					/** A usable binary is on disk. */
					installed: boolean
					/** Absolute path of the executable; null when not installed. */
					binaryPath: string | null
					/** The version audio.cpp reports. */
					version?: string
					/** Backend of the installed build. */
					backend?: Backend
					/** The release tag installed. */
					releaseTag?: string | null
					/** The release asset name installed. */
					variant?: string | null
					/** False = installed without a published checksum to check. */
					verified?: boolean
				}
			}

			/** One speech or transcription model package, as the packages list shows it. */
			interface PackageRow {
				/** Stable id of the package. */
				id: string
				/** Display name. */
				name: string
				/** What it does. */
				task: PackageTask
				/** audio.cpp's spec family id (e.g. `kokoro_tts`, `qwen3_tts`, `parakeet_tdt`) — data from the list, never read from a file name. */
				family: string
				/** The family's variant (`customvoice`, `base`, `voicedesign`, …), when it has one. */
				variant?: string
				/** The files that make up the package, relative to its directory. */
				files: string[]
				/** Total download size in bytes, when known. */
				sizeBytes?: number
				/** VRAM it wants, in GB as the list quotes it; 0 = fine on CPU. */
				recommendedVram?: number
				/** Licence name, when known. */
				license?: string
				/** Free-form labels (languages, "multilingual", …). */
				tags: string[]
				/** A sentence about it. */
				description?: string
				/**
				 * How sure the match is. `listed` = from audio.yaml; `matched` = a
				 * family rule matched; `guessed` = needs a person to confirm
				 * (`confirmFamily`), never auto-enabled.
				 */
				confidence: "listed" | "matched" | "guessed"
				/** Where the package is: not on disk, being fetched, on disk, or on disk and in server.json. */
				state: "available" | "downloading" | "downloaded" | "enabled"
				/** Serene Pub proposes this one for this machine. */
				recommended: boolean
				/** Why to pick it — pickers explain why. */
				reason?: string
				/** Directory it lives in once downloaded. */
				localDir?: string
				/** The numeric precision of the files (`q8_0`, `bf16`, `f16`, …); from the list, else derived from the file name. */
				precision?: string
				/** Who runs it; absent = audio.cpp. A `koboldcpp` row is only ever in `families`, never in `packages`. */
				runtime?: "audiocpp" | "koboldcpp"
				/** KoboldCPP rows: the files to fetch one by one (`koboldcpp:downloadModel`, kind "speech"), model first, then its codec file. */
				koboldCppFiles?: { filename: string; downloadUrl: string; sizeBytes?: number }[]
			}
			/** One model with every precision it comes in: what a picker shows as one row. */
			interface PackageFamily {
				/** Stable: `${runtime}:${family}:${variant ?? ""}:${model}`, model = the display name without its precision, slugged (two sizes of one family+variant are two families). */
				key: string
				family: string
				variant: string | null
				task: PackageTask
				runtime: "audiocpp" | "koboldcpp"
				/** The name without its precision, e.g. "Qwen3-TTS 1.7B CustomVoice". */
				displayName: string
				/** The precision a picker pre-selects: the recommended row if any, else q8_0, else the first. */
				recommendedId: string
				/** q8_0 first, then bf16/f16, then the rest. */
				precisions: PackageRow[]
			}
			namespace ListPackages {
				interface Params {}
				interface Response {
					/** Every audio.cpp package (not KoboldCPP's), listed, matched and guessed. */
					packages: PackageRow[]
					/** The same packages plus KoboldCPP's conversions, grouped by family and variant. */
					families: PackageFamily[]
				}
			}
			namespace DownloadPackage {
				interface Params {
					/** `PackageRow.id`. */
					id: string
				}
				interface Response {
					/** The download started; progress arrives on `audiocpp:packageDownloadProgress`. */
					success: boolean
				}
			}
			namespace PackageDownloadProgress {
				interface PackageDownloadState {
					/** `PackageRow.id`. */
					packageId: string
					/** Display name. */
					name: string
					/** Where the download is. */
					status:
						| "starting"
						| "downloading"
						| "success"
						| "error"
						| "cancelled"
					/** Bytes received so far, over all files. */
					downloaded: number
					/** Bytes expected, over all files; 0 when unknown. */
					total: number
					/** The download has finished, one way or another. */
					isDone: boolean
					/** Files finished. */
					filesDone: number
					/** Files in the package. */
					filesTotal: number
					/** The file being fetched now. */
					currentFile?: string
					/** Why it failed. */
					error?: string
				}
				/** Push; keyed by package id. */
				interface Response {
					downloads: Record<string, PackageDownloadState>
				}
			}
			namespace CancelPackageDownload {
				interface Params {
					/** `PackageRow.id`. */
					id: string
				}
				interface Response {
					success: boolean
				}
			}
			namespace RemovePackage {
				interface Params {
					/** `PackageRow.id`. */
					id: string
				}
				interface Response {
					success: boolean
				}
			}
			namespace SetPackageEnabled {
				interface Params {
					/** `PackageRow.id`. */
					id: string
					/** Put it in (or take it out of) server.json. The config rewrite and restart are the server's business. */
					enabled: boolean
				}
				interface Response {
					/** The package as it now stands. */
					package: PackageRow
				}
			}
			namespace ConfirmFamily {
				interface Params {
					/** Directory of the `guessed` package. */
					localDir: string
					/** The family the person says it is. */
					family: string
					/** What the person says it does. */
					task: PackageTask
				}
				interface Response {
					/** The package, now confirmed. */
					package: PackageRow
				}
			}

			/** The process, as `getStatus` and the `subprocessStatus` push both show it. */
			interface StatusView {
				/** Where the process is. */
				status: ProcessStatus
				/** Process id; null when not running. */
				pid: number | null
				/** ISO time it started; null when not running. */
				startedAt: string | null
				/** Times the supervisor has restarted it. */
				restartCount: number
				/** The port. */
				port: number
				/** `http://127.0.0.1:<port>`. */
				baseUrl: string
				/** Version the running process reports. */
				version?: string
				/** Backend the running process uses. */
				backend?: Backend
				/** Models loaded right now. */
				loaded: { id: string; device?: string }[]
				/** The running process was spawned with the current server.json. */
				configApplied: boolean
				/** The last failure, if any. */
				lastError: string | null
			}
			namespace GetStatus {
				interface Params {}
				interface Response {
					status: StatusView
				}
			}
			namespace Start {
				interface Params {}
				interface Response {
					status: StatusView
				}
			}
			namespace Stop {
				interface Params {}
				interface Response {
					status: StatusView
				}
			}
			namespace Restart {
				interface Params {}
				interface Response {
					status: StatusView
				}
			}
			namespace SubprocessStatus {
				/** Push; the same shape as `GetStatus`. */
				interface Response {
					status: StatusView
				}
			}
		}

		// Tags namespace
		namespace Tags {
			namespace List {
				interface Params {}
				interface Response {
					tagsList: SelectTag[]
				}
			}
			namespace Create {
				interface Params {
					// "tags:create" always derives userId from the
					// authenticated socket (see tagsCreate in tags.ts) —
					// the client never supplies it.
					tag: Omit<InsertTag, "userId">
				}
				interface Response {
					tag: SelectTag
				}
			}
			namespace Update {
				interface Params {
					tag: SelectTag
				}
				interface Response {
					tag: SelectTag
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				/**
				 * Emitted to every view of the person's (bare — not in
				 * `SCOPED_EVENTS`), so each listener filters on the book or the
				 * session it shows.
				 */
				interface Response {
					/** The `requestId` the delete was sent with, when it had one. */
					requestId?: string
					success?: string
					error?: string
					/** The scene that went. */
					id?: number
					/** The book it was in. */
					lorebookId?: number
					/** The session it captured, if any. */
					sessionId?: number | null
				}
			}
			namespace GetRelatedData {
				interface Params {
					tagId: number
				}
				interface Response {
					tagData: {
						tag: SelectTag
						characters: any[]
						lorebooks: any[]
					}
				}
			}
		}

		// Card Sources namespace — the pluggable character/persona browsing
		// backends (GitHub community library, CharaVault, ...).
		namespace CardSources {
			namespace Capabilities {
				interface Params {}
				interface Response {
					unsafeBrowsingEnabled: boolean
					sources: {
						id: CardSourceId
						label: string
						description: string
						url: string
						supportsPersonas: boolean
						supportsCharacters: boolean
					}[]
					charaVaultConnected: boolean
				}
			}
			namespace CharaVaultConnect {
				interface Params {
					email: string
					token: string
				}
				interface Response {
					success: boolean
				}
			}
			namespace CharaVaultDisconnect {
				interface Params {}
				interface Response {
					success: boolean
				}
			}
			namespace CharaVaultStatus {
				interface Params {}
				interface Response {
					connected: boolean
					email: string | null
				}
			}
			namespace CardDetail {
				interface Params {
					source: CardSourceId
					ref: unknown
					/** Client-generated, echoed back verbatim — lets the client discard a response for an item that's no longer the open one (eg. closed and reopened a different card before the first fetch resolved). */
					requestId?: string
				}
				interface Response {
					description?: string
					hasLorebook?: boolean
					requestId?: string
				}
			}
		}

		// System Settings namespace
		namespace SystemSettings {
			namespace Get {
				interface Params {}
				interface Response {
					// Mirrors the columns actually queried in systemSettingsGet
					// (systemSettings.ts) — `id` is always excluded from every
					// row via `columns: { id: false }` etc. The CharaVault
					// credential fields are deliberately never sent to the
					// client either — see cardSources:charaVault:status instead.
					systemSettings: Omit<
						SelectSystemSettings,
						| "id"
						| "charaVaultEmail"
						| "charaVaultEncryptedToken"
						| "charaVaultTokenIv"
						| "charaVaultTokenAuthTag"
						| "ownerSlug"
					>
					ollamaSettings: Omit<SelectOllamaSettings, "id">
					// koboldCppManagedAdminPassword is deliberately never sent to
					// the client (server-only secret) — see the `columns` filter
					// in systemSettingsGet. koboldCppManagedAdminPasswordSet tells the
					// client whether one is already stored, without ever revealing it,
					// so the UI can show a bullet placeholder vs. an empty field.
					koboldCppSettings: Omit<
						SelectKoboldCppSettings,
						"id" | "koboldCppManagedAdminPassword"
					> & { koboldCppManagedAdminPasswordSet: boolean }
					isAndroidWrapper: boolean
					/**
					 * Whether this machine can run local ONNX models — both
					 * `local-onnx` and `local-onnx-ner`, which load one runtime.
					 * Capability, not platform: `available` is false when the
					 * process can't load onnxruntime-node's native binary
					 * (Android's Bionic userspace, a desktop build without one,
					 * or any future platform gap). `reason` is a lower-case
					 * clause, null when available. See
					 * `localModels/onnxRuntime.ts`.
					 */
					localOnnxAvailability: {
						available: boolean
						reason: string | null
					}
					/**
					 * What every embedded row's `embedding_model` is compared
					 * against — a HuggingFace id, or `api::baseUrl::model`.
					 *
					 * Null when nothing is starred for `text->embedding`, which
					 * is what "embeddings are off" means now. Derived from the
					 * star rather than read from a column: it replaces
					 * `system_settings.embedding_model_name`, which four
					 * handlers had to keep in step with two other columns.
					 *
					 * ⚠ Absent for a reader who is not an administrator
					 * (`CONNECTION_IDENTITY_KEYS`): they read the mark from the
					 * `embeddingState` on their message rows.
					 */
					activeEmbeddingModel?: string | null
					/**
					 * The instance default connection and sampling config, per
					 * capability (0175). Keyed by `CapabilityId`. The ONLY place a
					 * default arrives from — `system_settings` no longer carries
					 * one (0181).
					 *
					 * Sent explicitly rather than riding on the settings row, because
					 * it is its own table now — a column pair per capability does not
					 * scale to an open capability space.
					 *
					 * ⚠ NOT optional, deliberately. It was, and an optional field is
					 * an open invitation for `?? settings.defaultConnectionId` to
					 * grow back beside it the moment a reader has to handle
					 * `undefined`. An instance with no defaults registered sends
					 * `{}`, which says the same thing without a second branch.
					 */
					capabilityDefaults: Record<string, CapabilityDefault>
					/**
					 * 🚧 The capabilities whose default names a connection and a
					 * model (`capabilitiesReadyOf`). Every viewer may read it — a
					 * member's `capabilityDefaults` arrive without connection
					 * identity, so they cannot tell a set default from none.
					 */
					capabilitiesReady: string[]
				}
			}
			namespace UpdateOllamaManagerEnabled {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			namespace UpdateKoboldCppManagerEnabled {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			namespace UpdateKoboldCppManagerBaseUrl {
				interface Params {
					baseUrl: string
				}
				interface Response {
					success: boolean
					baseUrl: string
				}
			}
			namespace UpdateRequireTwoFactor {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
				}
			}
			namespace UpdateAccountsEnabled {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			/**
			 * The two backup settings (ruled 2026-09-10).
			 *
			 * One event for both because they are one decision an admin makes
			 * about backups, and because a partial update is expressible: an
			 * omitted field is left alone rather than defaulted to false.
			 */
			namespace UpdateBackupSettings {
				interface Params {
					/** Take one a day. Omit to leave as it is. */
					backupDaily?: boolean
					/** Archive `users/` beside the dump. Omit to leave as is. */
					backupIncludeUserFiles?: boolean
				}
				interface Response {
					success: boolean
					backupDaily: boolean
					backupIncludeUserFiles: boolean
				}
			}
			/** The scripts kill switch (18 §10) — a recovery lever, default on. */
			namespace UpdateScriptsEnabled {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			/**
			 * 🚧 The system's two routine caps (R11; lane 7): the maximum every
			 * person's and every session's own may reach. Admin only.
			 */
			namespace UpdateRoutineCaps {
				interface Params {
					idleTimeoutMinutes: number
					maxRunsInRow: number
				}
				interface Response {
					success: boolean
					idleTimeoutMinutes?: number
					maxRunsInRow?: number
					error?: string
				}
			}
			namespace UpdateContextDebuggingEnabled {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			/** 🚧 Admin › Diagnostics › *Turn off step time limits* (lane dbg-1). */
			namespace UpdateStepTimeLimitsOff {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			/**
			 * The pub's owner slug, read by administrators only: null until
			 * stated; `suggested` is the one owner slug rows already made here
			 * use, only while it is null.
			 */
			namespace GetOwnerSlug {
				interface Params {}
				interface Response {
					ownerSlug: string | null
					suggested: string | null
				}
			}
			/** Change the pub's owner slug (administrators only); only new items take it. */
			namespace UpdateOwnerSlug {
				interface Params {
					ownerSlug: string
				}
				interface Response {
					success: boolean
					ownerSlug: string
				}
			}
			/**
			 * The instance's language (R5) — the admin's setup choice, and what
			 * every user who has not picked one of their own inherits.
			 */
			namespace UpdateDefaultLanguage {
				interface Params {
					/** ISO 639-1, from `LANGUAGES`. Refused otherwise. */
					language: string
				}
				interface Response {
					success: boolean
					language: string
				}
			}
			/**
			 * 🚧 The instance's lore write mode (plan A22) — what every user
			 * who has not chosen one of their own follows. Admin only.
			 */
			namespace UpdateLoreWriteModeDefault {
				interface Params {
					/** `full` · `review` · `off`. Refused otherwise. */
					mode: LoreWriteMode
				}
				interface Response {
					success: boolean
					mode: LoreWriteMode
				}
			}
			/** Messages between people (PLAN-private-messages Q7): admin only. */
			namespace UpdateMessagingEnabled {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			/**
			 * Whether the server may call an outside service to fill in UI
			 * strings, and which one. Off until an admin says otherwise — see
			 * the schema note on `auto_translate_enabled`.
			 */
			namespace UpdateAutoTranslate {
				interface Params {
					enabled: boolean
					engine: "google" | "libre"
					/** LibreTranslate base URL; ignored by `google`. */
					endpoint: string | null
				}
				interface Response {
					success: boolean
				}
			}
		}

		/**
		 * UI language (plan `retrieval-and-knowledge` §7 R5).
		 *
		 * One event, because there is only one question the client asks: "what
		 * do these English strings say in my language?" Everything else about
		 * language — which one, who set it — travels on the settings rows the
		 * client already receives.
		 */
		namespace Language {
			namespace Catalog {
				interface Params {
					/**
					 * English source strings the client has rendered and has no
					 * translation for. Capped server-side, both in count and in
					 * per-string length; see `server/i18n/translate.ts`.
					 */
					sources: string[]
				}
				interface Response {
					/** The caller's effective language, resolved server-side. */
					language: string
					/**
					 * Source → translation, for whatever could be answered. A
					 * requested string may legitimately be **absent**: the
					 * instance has no translation and auto-translation is off,
					 * or the engine failed. The client keeps showing English,
					 * which is why absence is not an error.
					 */
					entries: Record<string, string>
				}
			}
		}

		// User Settings namespace
		namespace UserSettings {
			namespace Get {
				interface Params {}
				interface Response {
					userSettings: {
						theme: string
						darkMode: boolean
						showHomePageBanner: boolean
						/** 🚧 Starred starts: favourite genre, favourite preset per genre (2026-10-19). */
						startFavourites?: { genre?: string; presetByGenre?: Record<string, number> } | null
						enableEasyCharacterCreation: boolean
						showAllCharacterFields: boolean
						/** 🚧 Show advanced controls (2026-11-10): shows the less everyday controls on sessions, lorebooks and characters. A preference, never a permission. */
						showAdvancedControls: boolean
						backgroundImagePath: string | null
						backgroundOpacity: number
						charaVaultIncludeNsfw: boolean
						/** 🚧 How spoken lines play for this person (`spokenPlayback.ts`). */
						spokenPlayback: import("$lib/shared/speech/spokenPlayback").SpokenPlayback
						/**
						 * The user's own choice (R5), or **null** meaning "follow
						 * the instance default".
						 *
						 * Sent as stored rather than pre-resolved, deliberately:
						 * the settings picker has to be able to show "Use the
						 * server default" as a distinct state from an explicit
						 * choice that happens to match it. `effectiveLanguage`
						 * beside it is what the UI actually renders in.
						 */
						language: string | null
						/**
						 * The resolved answer — user, else instance, else `en`.
						 * The one field anything drawing the interface reads.
						 */
						effectiveLanguage: string
						/**
						 * 🚧 This person's own lore write mode (plan A22), or
						 * **null** following the instance's — sent as stored,
						 * as `language` is, so "use the instance default" is its
						 * own state in the picker.
						 */
						loreWriteMode: LoreWriteMode | null
						/** The resolved mode — theirs, else the instance's. */
						effectiveLoreWriteMode: LoreWriteMode
						/**
						 * 🚧 This person's library write mode (M2c): null reads
						 * Review. Sent as stored.
						 */
						libraryWriteMode?: LoreWriteMode | null
						/**
						 * 🚧 **Background routines** (R11; lane 7): this person's own
						 * caps on their sessions' real-time routines — null following
						 * the system's — and the system's, which theirs may not exceed.
						 */
						routineCaps?: RoutineCapsView
					}
				}
			}
			/** 🚧 A person's routine caps beside the system's (R11). */
			interface RoutineCapsView {
				/** Minutes a session may go without anyone playing before its real-time routines stop; null = the system's. */
				idleTimeoutMinutes: number | null
				/** Real-time routine runs a session may have since anyone last played; null = the system's. */
				maxRunsInRow: number | null
				system: { idleTimeoutMinutes: number; maxRunsInRow: number }
			}
			/**
			 * 🚧 Set this person's own routine caps (R11; lane 7) — each at most
			 * the system's, null to follow it. Refused in a sentence.
			 */
			namespace UpdateRoutineCaps {
				interface Params {
					idleTimeoutMinutes: number | null
					maxRunsInRow: number | null
				}
				interface Response {
					success: boolean
					routineCaps?: RoutineCapsView
					error?: string
				}
			}
			/**
			 * 🚧 Choose a lore write mode (plan A22), or null to follow the
			 * instance's again.
			 */
			namespace UpdateLoreWriteMode {
				interface Params {
					/** Absent leaves the lore write mode as it is. */
					mode?: LoreWriteMode | null
					/** 🚧 The library write mode (M2c); null reads Full. Absent leaves it. */
					libraryWriteMode?: LoreWriteMode | null
				}
				interface Response {
					success: boolean
					mode: LoreWriteMode | null
					effectiveMode: LoreWriteMode
					libraryWriteMode?: LoreWriteMode | null
				}
			}
			/** Pick a UI language, or null to follow the instance default (R5). */
			namespace UpdateLanguage {
				interface Params {
					/** ISO 639-1 from `LANGUAGES`, or null to inherit. */
					language: string | null
				}
				interface Response {
					success: boolean
					language: string | null
					effectiveLanguage: string
				}
			}
			namespace ListBackgrounds {
				interface Params {}
				interface Response {
					defaults: string[]
					uploads: string[]
				}
			}
			namespace UploadBackground {
				interface Params {
					backgroundFile: Buffer | Uint8Array
					mimeType: string
				}
				interface Response {
					success: boolean
					path: string
				}
			}
			namespace DeleteBackground {
				interface Params {
					path: string
				}
				interface Response {
					success: boolean
				}
			}
			namespace UpdateBackground {
				interface Params {
					path: string | null
					opacity: number
				}
				interface Response {
					success: boolean
					path: string | null
					opacity: number
				}
			}
			namespace UpdateTheme {
				interface Params {
					theme: string
				}
				interface Response {
					success: boolean
					theme: string
				}
			}
			namespace UpdateDarkMode {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			namespace UpdateStartFavourites {
				interface Params {
					favourites: { genre?: string; presetByGenre?: Record<string, number> }
				}
				interface Response {
					success: boolean
					favourites: { genre?: string; presetByGenre?: Record<string, number> }
					error?: string
				}
			}
			namespace UpdateShowHomePageBanner {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			namespace UpdateCharaVaultIncludeNsfw {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			// ⚠ There is no `updateEasyPersonaCreation`: a persona is a
			// character, so the switch below governs both surfaces.
			/** 🚧 How spoken lines play for this person: auto, on press, or no player. */
			namespace UpdateSpokenPlayback {
				interface Params {
					mode: import("$lib/shared/speech/spokenPlayback").SpokenPlayback
				}
				interface Response {
					success: boolean
					mode: import("$lib/shared/speech/spokenPlayback").SpokenPlayback
				}
			}
			namespace UpdateEasyCharacterCreation {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			namespace UpdateShowAdvancedControls {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
			namespace UpdateShowAllCharacterFields {
				interface Params {
					enabled: boolean
				}
				interface Response {
					success: boolean
					enabled: boolean
				}
			}
		}

		// Scenes namespace
		namespace Scenes {
			/**
			 * 🚧 `scenes:redlines`: one scene's Edit history (who changed its
			 * cast, and from what), newest first. Whoever may edit the scene's
			 * lorebook may read it. `before` / `after` of a row are lists of
			 * member names, never ids. `canRestore` is false while the lorebook
			 * is a provided book's. Scoped on `lorebookId`.
			 */
			namespace Redlines {
				interface Params {
					sceneId: number
				}
				interface Response {
					sceneId: number
					lorebookId: number
					canRestore: boolean
					redlines: RedlineView[]
				}
				interface ErrorResponse {
					sceneId?: number
					error: string
				}
			}
			/**
			 * 🚧 `scenes:restoreRedline`: put one row's earlier cast back,
			 * through the scene's own save (recorded, cause `restore`); a role
			 * the row does not hold keeps its current list. The saved scene is
			 * sent as `scenes:update` and the list again as `scenes:redlines`.
			 */
			namespace RestoreRedline {
				interface Params {
					redlineId: number
				}
				interface Response {
					redlineId: number
					sceneId: number
					lorebookId: number
				}
				interface ErrorResponse {
					redlineId?: number
					error: string
				}
			}
			/**
			 * Scene cast, as every socket payload and the client still speak
			 * it. Storage moved to the `scene_characters` join table, but the
			 * wire shape deliberately did not — server-side
			 * `utils/sceneCast.ts` projects rows to these arrays and back, so
			 * the ~140 consumers of this shape were left alone.
			 *
			 * Values are lorebookBindings ids (NOT character ids — the write
			 * path scoped them as character ids for a while, which silently
			 * erased every unbound/NPC binding on save).
			 */
			interface SceneCast {
				participantCharacters: number[]
				mentionedCharacters: number[]
			}
			/**
			 * A scene as a list reply carries it: the row without its latent
			 * vector columns (`SCENE_REPLY_COLUMNS`, sockets/scenes.ts).
			 */
			type SceneListRow = Omit<
				SelectScene,
				"embedding" | "embeddingModel" | "summary" | "notes"
			> & {
				/**
				 * The notes' text: sent to the session's owner only. A guest
				 * (an administrator in another person's session included) is
				 * sent `hasSummary` instead (`sceneListShape.ts`).
				 */
				summary?: SelectScene["summary"]
				notes?: SelectScene["notes"]
				/** Whether the scene has summary text; sent in place of it to a non-owner. */
				hasSummary?: boolean
				/**
				 * 🚧 ★S-4 (owner, 2026-11-04): why the scene opened, in the
				 * scene cue's words (`SCENE_CUE_REASONS`, a genre's declared
				 * label, a judged cue's reason) — the `placed` cues at its
				 * opening line, joined. Derived at read (`sceneCauses`,
				 * `liveScenes.ts`), never stored; absent for a scene a person
				 * opened (by hand or by accepting a cue).
				 */
				openedBecause?: string
				/**
				 * 🚧 ★S-4: while the scene is open and its genre keeps its cast
				 * up to date from its lines (`scenes.castRefresh`, scene mode
				 * not Manual), the `openSceneCastCause` sentence — what does it
				 * and how to stop it. Derived at read; absent otherwise.
				 */
				castCause?: string
			}
			/** Scene with resolved session name for sidebar display */
			interface SceneWithMeta extends SceneListRow, SceneCast {
				sessionName: string | null
			}
			namespace List {
				interface Params {
					sessionId: number
				}
				/**
				 * 🚧 pr-6s2 (G5, the D5 server half): what a scene's applied
				 * summary was written from — its `lore_sources` rows (subject
				 * `scene`), folded (`sceneLoreSourcesOf`).
				 */
				interface SceneLoreSources {
					/** min(`from_message_id`) over the scene's rows — the span's start. */
					fromMessageId: number
					/** max(`through_message_id`) — the newest line it was written from (R-a). */
					throughMessageId: number
					/** That line's write time (the mirror's `messages.created_at`), ISO; null when the row is gone (no FK). */
					throughAt: string | null
				}
				/** Scene enriched with its history entry data for session display */
				interface SceneWithEntry extends SceneListRow, SceneCast {
					historyEntry: {
						id: number
						year: number
						month: number | null
						day: number | null
						isCompleted: boolean
					} | null
					/** 🚧 pr-6s2 (G5): what its applied summary was written from; null when nothing was. */
					loreSources: SceneLoreSources | null
				}
				interface Response {
					/**
					 * Which session these scenes belong to.
					 *
					 * Present so the **interest scope** can be derived: the
					 * list is re-sent as a cascade after every scene write, and
					 * a tab reading another session has no use for it. Required
					 * rather than optional because every producer knows it —
					 * the handler takes it as a parameter, and the create,
					 * update and delete cascades pass the written scene's.
					 */
					sessionId: number
					sceneList: Sockets.Scenes.List.SceneWithEntry[]
				}
			}
			namespace ListByLorebook {
				interface Params {
					lorebookId: number
				}
				interface Response {
					/**
					 * The book these scenes belong to.
					 *
					 * ⚠ **Load-bearing, not informational.** `SCOPED_EVENTS`
					 * scopes this event on `payload.lorebookId`; without it
					 * the gate resolves the scope to null and drops the reply
					 * for every subscriber, all of whom hold a scoped key.
					 */
					lorebookId: number
					/**
					 * Every line's scenes, each with its own `branchId` — the
					 * reply reaches every view of the book, and they read
					 * different lines. Keep the ones on yours with
					 * `rowsReadingOnLine` (the line's chain), as `entries:list`
					 * readers do.
					 */
					sceneList: Sockets.Scenes.SceneWithMeta[]
				}
			}
			namespace Create {
				interface Params {
					scene: InsertScene & Partial<SceneCast>
					/**
					 * The asker's id, echoed on the broadcast and on
					 * `scenes:create:error`, so the surface that asked claims
					 * the answer (plan B8).
					 */
					requestId?: string
				}
				interface Response {
					/** The `requestId` the create was sent with, when it had one. */
					requestId?: string
					scene: SelectScene & SceneCast
					/**
					 * The values the capture could not record onto the
					 * world's timeline, each in a sentence led by whose it
					 * was (plan A18): a story time the book's calendar cannot
					 * place, a retired slot. The scene is saved either way.
					 * Absent when nothing was left out.
					 */
					notRecorded?: string[]
				}
			}
			namespace Update {
				interface Params {
					scene: UpdateScene & Partial<SceneCast>
					/**
					 * The review this save finishes (Review & Save). The
					 * server dismisses it AFTER the write lands — sending
					 * `activity:dismiss` alongside raced the save, and the
					 * ephemeral-scene cleanup could delete the scene first.
					 */
					activityId?: string
					/**
					 * 🚧 The asker's id, echoed on the reply and on
					 * `scenes:update:error`, so the surface that asked (a
					 * scene divider's rename) claims its refusal and says it
					 * in place (lane E).
					 */
					requestId?: string
				}
				interface Response {
					/** The `requestId` the update was sent with, when it had one. */
					requestId?: string
					scene: SelectScene & SceneCast
				}
			}
			namespace Delete {
				interface Params {
					id: number
					/**
					 * 🚧 The asker's id, echoed on the reply and on
					 * `scenes:delete:error` (lane E), as on `Update`.
					 */
					requestId?: string
				}
				/**
				 * Emitted to every view of the person's (bare — not in
				 * `SCOPED_EVENTS`), so each listener filters on the book or the
				 * session it shows.
				 */
				interface Response {
					/** The `requestId` the delete was sent with, when it had one. */
					requestId?: string
					success?: string
					error?: string
					/** The scene that went. */
					id?: number
					/** The book it was in. */
					lorebookId?: number
					/** The session it captured, if any. */
					sessionId?: number | null
				}
			}
			/** Get all message IDs already captured in scenes for a session */
			namespace SenedMessageIds {
				interface Params {
					sessionId: number
				}
				interface Response {
					/**
					 * Which session these captured messages belong to.
					 *
					 * Present so the **interest scope** can be derived — see
					 * `List.Response` above, which carries it for the same
					 * reason and from the same producers.
					 */
					sessionId: number
					scenedMessageIds: number[]
				}
			}
			namespace Compile {
				/**
				 * Compile one history entry (`historyEntryId`), or — 🚧 S-B2
				 * (owner, 2026-11-04) — **compile by date**: the line's scenes
				 * not yet compiled of one day (`lorebookId` + `date`; `date`
				 * null is the scenes with no story clock, *Undated*), into the
				 * history entry of that date (`historyEntryOfDate`), which the
				 * press creates when the line has none. Either way the run,
				 * its frames and its review are the entry's.
				 */
				type Params = ByEntry | ByDate
				interface ByDate {
					lorebookId: number
					/** The day; hour and minute never count. null = the scenes with no clock. */
					date:
						| import("$lib/shared/lorebooks/storyDate").StoryDate
						| null
					/** As on `ByEntry`: the line whose own scenes not yet compiled are taken, and where the review saves. */
					branchId: number | null
					/** As on `ByEntry`; never before `date`. */
					moment:
						| import("$lib/shared/lorebooks/storyDate").StoryDate
						| null
					/** 🚧 ★S6-1: echoed on this ask's `scenes:compile:error`, so the asker (the Chronicle's `compile-history-entry`, a Compile window) hears its own refusal and no other's. */
					requestId?: string
				}
				interface ByEntry {
					historyEntryId: number
					/**
					 * The line the compile reads, null for main: its scenes are
					 * the ones that line reads (main's shared scenes and its own,
					 * never a sibling's), and the review saves on it.
					 */
					branchId: number | null
					/**
					 * The moment it is asked at, null for now; never before the
					 * entry's own date. The review saves there: at a moment as an
					 * amendment dated then, on the line. At now it changes the
					 * entry itself only when the entry is the line's own; an
					 * entry the line reads from main or a parent line gets an
					 * amendment on the line dated at the entry's own date, so the
					 * line's scenes never reach the lines it came from.
					 */
					moment:
						| import("$lib/shared/lorebooks/storyDate").StoryDate
						| null
				}
				interface Progress {
					/**
					 * Which history entry is being compiled.
					 *
					 * Present so the **interest scope** can be derived: the
					 * push fans out to the caller's whole user room, and a
					 * second tab compiling another entry has no business
					 * being shown this one's batches. `Response` below has
					 * always carried it; this is the same id on the progress
					 * frames that precede it.
					 */
					historyEntryId: number
					/**
					 * The reading the compile was asked at (`Params`): one entry
					 * compiled on two lines is two runs, and a modal hears only
					 * the one it asked for.
					 */
					branchId: number | null
					moment:
						| import("$lib/shared/lorebooks/storyDate").StoryDate
						| null
					phase: "drafting" | "synthesizing"
					batch: number
					totalBatches: number
					partial: { content?: string; raw?: string }
				}
				interface Response {
					content: string
					historyEntryId: number
					/** The reading it was asked at, as on `Progress`. */
					branchId: number | null
					moment:
						| import("$lib/shared/lorebooks/storyDate").StoryDate
						| null
					activityId: string
				}
				interface ErrorResponse {
					error: string
					/** The entry the refused compile was about, when the request named one. */
					historyEntryId?: number
					/** 🚧 The by-date ask's `requestId`, echoed when it sent one. */
					requestId?: string
				}
			}
			/**
			 * 🚧 Live scenes (PROPOSAL-live-scenes §3, §14 B): a scene is
			 * the run of one channel's messages between two boundaries. It
			 * opens at a message and stays the **open scene** until closed;
			 * one open scene per session and channel.
			 *
			 * Every reply carries the scene as stored (cast projected) and
			 * the scene's `sessionId`, and is followed by the `scenes:list`
			 * and `scenes:scenedMessageIds` cascades. `requestId` is echoed
			 * when sent, on the reply and on the `:error` refusal.
			 */
			interface LiveSceneReply {
				requestId?: string
				sessionId: number
				scene: SceneListRow & SceneCast
				/**
				 * A scene the open closed first — opening a scene while one
				 * is open on the channel closes that one at the last story
				 * line before the new boundary.
				 */
				closedScene?: SceneListRow & SceneCast
				/**
				 * The cast core's compiler listed (no model): whoever sent a
				 * line, minus those their place rules out (`sceneCastSpeakers`),
				 * with its evidence. Members that resolve were written to the
				 * scene's cast (`bindingId`); `bindingId: null` was not.
				 */
				castProposal?: Array<{
					key: string
					name: string
					evidenceLabel: string
					bindingId: number | null
				}>
				/**
				 * 🚧 The scene *End scene here* opened after the one it
				 * closed, in Automatic scene mode (lane E): the lane's
				 * following line begins it.
				 */
				openedScene?: SceneListRow & SceneCast
			}
			namespace Open {
				interface Params {
					sessionId: number
					/** The channel lane, canonical (`main`, `sanctum:2`). Default `main`. */
					channel?: string
					/** The first message of the scene — a message of this session on `channel`. */
					atMessageId: number
					/**
					 * 🚧 The last message of the scene: it opens and closes in
					 * one write, a closed scene over the run (*Mark as scene*,
					 * lane E). Any run that overlaps no range scene on the lane;
					 * one wholly before the lane's open scene leaves it open.
					 */
					closeAt?: number
					requestId?: string
				}
				type Response = LiveSceneReply
			}
			namespace Close {
				interface Params {
					sceneId: number
					/**
					 * The last message of the scene. Absent: the newest story
					 * line on the scene's channel.
					 */
					atMessageId?: number
					requestId?: string
				}
				type Response = LiveSceneReply
			}
			namespace MoveBoundary {
				interface Params {
					sceneId: number
					/** Move the opening boundary to this message. */
					openedAt?: number
					/**
					 * Move the closing boundary (a closed scene only). 🚧
					 * `null` **reopens** a closed scene (lane E): it runs on to
					 * its lane's newest line again — refused while a later
					 * range scene stands on its lane. Every move resets the
					 * scene's `summaryStatus` to `none`.
					 */
					closedAt?: number | null
					requestId?: string
				}
				type Response = LiveSceneReply
			}
			/**
			 * 🚧 `scenes:merge` (lane E) — a live scene joins the one before
			 * it on its lane: that scene's range runs on to this one's end,
			 * this row is removed with its summary, and the survivor's
			 * `summaryStatus` is reset to `none`. A scene divider's *Remove
			 * boundary* when a scene precedes it. Followed by the
			 * `scenes:list` and `scenes:scenedMessageIds` cascades;
			 * `requestId` is echoed, on the reply and the refusal.
			 */
			namespace Merge {
				interface Params {
					sceneId: number
					requestId?: string
				}
				interface Response extends LiveSceneReply {
					/** The scene that went (its lines are the survivor's now). */
					removedSceneId: number
				}
			}
			/**
			 * 🚧 A **scene cue** at one line (live scenes §4, lane D):
			 * Suggested mode's *New scene?* chip. One per line and lane, the
			 * triggers that fired there together. The SDK's
			 * `ConversationSceneCueV1`, field for field.
			 */
			interface SceneCue {
				id: number
				channel: string
				messageId: number
				triggers: string[]
				reason: string
			}
			/**
			 * 🚧 `scenes:cues` — the scene cues a session offers now, and its
			 * scene settings resolved (the genre's, overridden by the
			 * session's). Answered to a page's ask, and pushed when either
			 * moves: a line raised a cue, one was decided, a boundary moved,
			 * the settings were saved. Scoped by `sessionId`.
			 */
			namespace Cues {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					cues: SceneCue[]
					settings: import("@serene-pub/sdk").SceneSettings
					/** The session may place a scene at all (a lorebook, a genre that writes scenes, lore writes not Off). */
					mayPlace: boolean
				}
			}
			/**
			 * 🚧 `scenes:decideCue` — the owner's **Yes** (open a scene at the
			 * cue's line) or **Not here** (dismiss every cue at that line).
			 * Followed by the `scenes:list`, `scenes:scenedMessageIds` and
			 * `scenes:cues` cascades. `requestId` is echoed, on the reply and
			 * the `:error` refusal.
			 */
			namespace DecideCue {
				interface Params {
					cueId: number
					accept: boolean
					requestId?: string
				}
				interface Response {
					requestId?: string
					sessionId: number
					/** The scene it opened; null for *Not here*. */
					sceneId: number | null
				}
			}
			/**
			 * 🚧 `scenes:processAll` — summarize scenes of a session in the
			 * background, one after another, through `scenes:process`:
			 * `sceneIds`, or every closed scene whose summary has not run or
			 * failed (Chronicle's *Summarize all (N)*). The owner only;
			 * refused when the session's summaries are `never`.
			 */
			namespace ProcessAll {
				interface Params {
					sessionId: number
					sceneIds?: number[]
					requestId?: string
				}
				interface Response {
					requestId?: string
					sessionId: number
					/** The scenes queued, in the order they run. */
					sceneIds: number[]
				}
			}
			/**
			 * 🚧 `scenes:openScenes` — the session's open scenes as
			 * Chronicle's *Open scene* card reads them: each one's lines so
			 * far, when it opened, and its cast as `sceneCastProposal`
			 * proposes it now (no model, nothing written). Anyone in the
			 * session reads it. `request` is echoed.
			 */
			namespace OpenScenes {
				interface Params {
					sessionId: number
					request?: string
				}
				interface Response {
					request?: string
					sessionId: number
					scenes: Array<{
						id: number
						name: string | null
						channel: string
						openedAtMessageId: number
						/** The opening stamp, spelled through the book's calendar; empty with none. */
						since: string
						lineCount: number
						cast: Array<{ name: string; evidence: string }>
						/** 🚧 ★S-4: as on `SceneListRow`. */
						openedBecause?: string
						/** 🚧 ★S-4: as on `SceneListRow`. */
						castCause?: string
					}>
					/** The session's scene settings, resolved. */
					settings: import("@serene-pub/sdk").SceneSettings
				}
			}
			namespace Process {
				interface Params {
					sceneId: number
					/**
					 * The scene was created solely to carry this run (the
					 * session-side summarize flow), so abandoning the run should
					 * delete it. Omitted by the lorebook-side re-process, whose
					 * scene already exists and must survive a cancel.
					 */
					ephemeralOnCancel?: boolean
				}
				interface Progress {
					sceneId: number
					phase: "drafting" | "synthesizing" | "naming" | "extracting"
					batch: number
					totalBatches: number
					partial?: { content?: string; raw?: string }
				}
				interface Response {
					sceneId: number
					activityId: string
					content: string
					name?: string
					participantCharacters: number[]
					mentionedCharacters: number[]
					raw: string
					/** 🚧 The summarize-scene spec that ran (session → genre → `summarize.scene`). */
					specId?: string
					/** 🚧 Said in the review when the genre's spec fell back to core's default. */
					note?: string
				}
				interface ErrorResponse {
					sceneId: number
					error: string
				}
			}
		}

		// General success/error responses
		namespace Success {
			interface Response {
				title: string
				description?: string
			}
		}

		namespace Error {
			interface Response {
				error: string
				description?: string
			}
		}

		// Legacy namespace for backward compatibility with old session message events
		namespace SessionMessage {
			interface Call {
				sessionMessage?: SelectSessionMessage
				id?: number
			}
			interface Response {
				// sessionMessageHandler ("sessions.ts") omits `sessionMessage` and sets
				// `error` instead on the not-found/invalid-params/exception paths
				// (see the "sessionMessage:error" emits), so both fields are optional.
				sessionMessage?: SelectSessionMessage
				error?: string
			}
		}

		/**
		 * A mid-stream frame of the row a reply is filling: its text so far and
		 * the reasoning so far. The full row still settles as `sessionMessage`.
		 * `reasoning: null` means the frame wrote none — leave the row's as is.
		 */
		namespace SessionMessageDelta {
			interface Response {
				sessionId: number
				id: number
				content: string
				reasoning: string | null
			}
		}

		/**
		 * Named entities — the annotation lane's model, as the sidebar sees it.
		 *
		 * ⚠ One event, not three. There is no `enable`, no `setModel` and no
		 * `loadModel` here: an entity backend is an ordinary connection, so
		 * creating and editing one is `connections:create`/`update` and choosing
		 * which one runs is `connections:setDefault`. What is left is the one
		 * question a screen cannot answer for itself.
		 */
		namespace Ner {
			namespace Status {
				interface Params {}
				interface Response {
					/** Is a `text->entities` connection starred? */
					starred: boolean
					/** The identity the lane would annotate under, or null. */
					modelId: string | null
					/**
					 * The connection the lane's target resolved to, or null when
					 * nothing is starred. The lane is app-wide; a row compares
					 * this to its own id before claiming `modelId` as its own.
					 */
					connectionId: number | null
					/** True once the model is loaded and the lane can use it. */
					modelReady: boolean
					/** The last load failure, or null. The lane keeps going without it. */
					loadError: string | null
					/**
					 * Annotated ROWS — entries and messages — not the entity rows
					 * underneath them.
					 *
					 * The number the switch confirmation quotes, and the reason it
					 * rides here rather than on an event of its own: it is one count
					 * query, asked at the same two moments as the rest of this.
					 *
					 * ⚠ No rate estimate accompanies it. Nothing in the lane measures
					 * throughput, so there is no honest "roughly N minutes" to put
					 * beside it.
					 */
					annotatedRows: number
					/** True while the model is resident. */
					loaded?: boolean
					/** ISO time the lane last used the model, or null. */
					lastUsedAt?: string | null
					/** Minutes idle before the lane unloads it. */
					ttlMinutes?: number
				}
			}
			/** Unload the entity model now. It reloads on the next message that needs it. */
			namespace UnloadModel {
				interface Params {}
				interface Response extends Status.Response {}
			}
		}

		// Vectorization namespace
		namespace Vectorization {
			/**
			 * A priority group in the embedding queue. Groups are processed in order;
			 * within each group the order is: messages → lorebook content → characters → personas.
			 */
			interface PriorityGroup {
				groupId: string
				label: string
				ownerDisplayName: string
				sessionId?: number
				lorebookIds: number[]
				characterIds: number[]
				personaIds: number[]
			}

			interface CompletedGroup extends PriorityGroup {
				completedAt: string
			}

			namespace ListModels {
				interface Params {}
				interface Response {
					/**
					 * The starred embedding connection, or null when nothing is
					 * starred — which is what "embeddings are off" means now.
					 */
					activeConnectionId: number | null
					/**
					 * The identity every embedded row is stamped with: a
					 * HuggingFace id, or `api::baseUrl::model`.
					 */
					activeModelName: string | null
					/** True if the active backend is loaded/validated and ready to embed */
					modelReady: boolean
					/** True if the model files are in the local cache (local only — false for a host) */
					modelCached: boolean
					/** Last load error message, if any */
					loadError: string | null
				}
			}

			/**
			 * Bring the starred backend up now. Configures nothing.
			 *
			 * ⚠ Replaces `enable`, `disable`, `setModel` and `setApiConfig`,
			 * all four of which wrote a column and then loaded. An embedding
			 * endpoint is an ordinary connection, so creating and editing one
			 * is `connections:create`/`update` and choosing which one runs is
			 * `connections:setDefault` — leaving only "the server restarted,
			 * load it again".
			 */
			namespace LoadModel {
				interface Params {}
				interface Response {
					success: boolean
					error?: string
				}
			}

			/**
			 * What moving the embedding star would cost, for the confirmation
			 * that precedes it.
			 *
			 * ⚠ Rows only. Nothing in the queue measures throughput, so there is
			 * no honest rate to put beside it.
			 */
			namespace ReindexCost {
				/**
				 * A connection and one of its models, about to be starred —
				 * or, with `edit`, a connection about to be saved.
				 */
				interface Target {
					connectionId: number
					/**
					 * The model to star. With `edit`, the model whose
					 * identifier it renames; absent for an address edit.
					 */
					modelId?: number
					/**
					 * An edit not saved yet — the address, the model
					 * identifier, as the form holds them. Priced against the
					 * star as the server holds it: an edit of the starred pair
					 * as that pair would resolve after the save, and any other
					 * edit at zero. So a screen asks about every such edit and
					 * confirms exactly when the save will re-embed.
					 */
					edit?: {
						baseUrl?: string
						model?: string
					}
				}
				interface Params {
					/**
					 * Price starring THIS pair: count only the vectors it would
					 * clear — those not made by the model it resolves to, under
					 * any spelling of its address. Absent: every stored vector.
					 */
					target?: Target
				}
				interface Response {
					/**
					 * How many rows currently carry a vector — or, answering a
					 * `target`, how many starring it would clear.
					 */
					rows: number
					/** The `target` asked about, echoed so a screen can tell its
					 *  answer from the untargeted one another screen asked for. */
					target?: Target
					/**
					 * The same rows by what they are — `lorebookEntries`,
					 * `messages`, `characters`, … — so the switch confirmation can
					 * say "every entry in N lorebooks and the history of M
					 * sessions" instead of one bare number. Keys are the owner
					 * kinds the server counts; a kind with zero rows is omitted.
					 */
					byKind?: Record<string, number>
					/** Distinct lorebooks / sessions those rows belong to. */
					lorebooks?: number
					sessions?: number
				}
			}
			/** The embedding lane's residency, for the endpoint header and model view. */
			namespace Status {
				interface Params {}
				interface Response {
					/** Is a `text->embedding` connection starred? */
					starred: boolean
					/** The identity vectors are stamped with, or null. */
					modelId: string | null
					/**
					 * The connection the lane's target resolved to, or null when
					 * nothing is starred. The lane is app-wide; a row compares
					 * this to its own id before claiming `modelId` as its own.
					 */
					connectionId: number | null
					loaded: boolean
					loadError: string | null
					lastUsedAt: string | null
					ttlMinutes: number
					/** The queue: rows waiting to be embedded. */
					pending: number
				}
			}
			/** Unload the embedding model now. Autostart reloads it when the queue has work. */
			namespace UnloadModel {
				interface Params {}
				interface Response extends Status.Response {}
			}

			namespace StartQueue {
				interface Params {}
				interface Response {
					success: boolean
				}
			}

			namespace StopQueue {
				interface Params {}
				interface Response {
					success: boolean
				}
			}

			/** Server → client: queue progress updates */
			namespace Progress {
				interface Params {}
				interface Response {
					status: "idle" | "running"
					currentItem?: {
						type: string
						label: string
					}
					queued: number
					completed: number
					priorityQueue: PriorityGroup[]
					history: CompletedGroup[]
				}
			}

			/** Server → client: one specific item finished (re)embedding — lets
			 * list/detail UIs update their "vectorized/stale" badge without
			 * waiting for the next explicit CRUD action or a manual refresh. */
			namespace ItemUpdated {
				interface Params {}
				interface Response {
					type: string
					id: number
					lorebookId?: number
					embeddingModel: string
					vectorizedAt: string
				}
			}

			namespace GetQueue {
				interface Params {}
				interface Response {
					queue: PriorityGroup[]
					history: CompletedGroup[]
				}
			}

			namespace AddToQueue {
				interface Params {
					/** Add a session and all its linked lorebooks/characters/personas */
					sessionId?: number
					/** Add a lorebook by itself */
					lorebookId?: number
					/** Add a character by itself */
					characterId?: number
					characterName?: string
				}
				interface Response {
					success: boolean
					queue: PriorityGroup[]
				}
			}

			namespace MoveQueueGroup {
				interface Params {
					groupId: string
					direction: "up" | "down"
				}
				interface Response {
					success: boolean
					queue: PriorityGroup[]
				}
			}

			namespace RemoveFromQueue {
				interface Params {
					groupId: string
				}
				interface Response {
					success: boolean
					queue: PriorityGroup[]
				}
			}

			/** Server → client: model download progress */
			namespace ModelDownloadProgress {
				interface Params {}
				interface Response {
					modelId: string
					status: "loading" | "downloading" | "ready" | "error"
					percent?: number
					error?: string
				}
			}

			/** Counts for a single content type */
			interface RagTypeCounts {
				total: number
				/** Never embedded */
				nullCount: number
				/** Embedded with a different (stale) model */
				staleCount: number
				/** Correctly embedded with the active model */
				readyCount: number
			}

			/**
			 * Check the RAG embedding status of what Search by meaning searches:
			 * the entries (world lore, character lore, history) of the session's
			 * own lorebook. The queue embeds more than that, none of which is
			 * ever found by meaning, so none of it is counted here.
			 */
			namespace CheckRagStatus {
				interface Params {
					sessionId: number
				}
				interface Response {
					/**
					 * The session asked about: the reply's interest scope
					 * (`SCOPED_EVENTS`), so a reply reaches only the notice
					 * showing this session. Every arm carries it, or
					 * `emitToUser` sends nothing to a scoped listener.
					 */
					sessionId: number
					/**
					 * The session's lorebook, whose entries are counted; null
					 * when it has none, or before it was read (no embedding
					 * model). The notice listens for this book's
					 * `vectorization:itemUpdated` by it.
					 */
					lorebookId: number | null
					/**
					 * False when no embedding model is starred, the session has
					 * ≤ 10 messages, or its lorebook has no entries.
					 */
					applicable: boolean
					/** null when the session has no associated lorebook */
					lorebook: RagTypeCounts | null
					/** Whether the vectorization queue is currently running */
					queueRunning: boolean
					/** The active embedding model name, or null if none */
					activeModelName: string | null
					/**
					 * Whether the session's owner hid this notice for the
					 * session. It hides the notice and nothing else: Search by
					 * meaning still runs.
					 */
					ragIgnored: boolean
					/**
					 * Whether the viewer may hide or show the notice: the
					 * session's owner, never a guest (it hides it for everyone
					 * in the session).
					 */
					canHide: boolean
				}
			}

			/** Hide or show the RAG notice for one session; retrieval is unchanged. */
			namespace SetSessionRagIgnored {
				interface Params {
					sessionId: number
					ignored: boolean
				}
				interface Response {
					success: boolean
					ragIgnored: boolean
				}
			}
		}

		// Narrative Graph namespace
		namespace NarrativeGraph {
			// Inline shape of a persisted narrative node (mirrors
			// schema.lorebookBindings — merged with the former
			// narrativeNodes table, see the merge plan; "node" naming kept
			// here for minimal API churn even though it's the same row as
			// a lorebook binding now)
			interface NarrativeNode {
				id: number
				lorebookId: number
				characterId: number | null
				binding: string
				sceneId: number | null
				historyEntryId: number | null
				parentNodeId: number | null
				name: string
				nodeState: string
				nodeVisibility: string
				aliases: string[]
				/** Identities absorbed via narrativeGraph:mergeNode — see schema.ts */
				absorbedAliases: string[]
				summary: string | null
				embedding: number[] | null
				embeddingModel: string | null
				createdAt: Date | string
				updatedAt: Date | string
			}
			/**
			 * One end of an edge, as a writer states it.
			 *
			 * An endpoint is a cast binding **or** an entry, never both and
			 * never neither — the same rule the table's two CHECK constraints
			 * hold. A road between two places is an edge whose ends are both
			 * entries; a keeper of a shrine is an edge with one of each.
			 */
			type RelationshipEndpoint =
				| { kind: "cast"; bindingId: number }
				| { kind: "entry"; entryId: number }

			/**
			 * One end of an edge, as the server hands it back.
			 *
			 * An entry endpoint carries what a graph needs to draw it as a
			 * node, so a reader never has to go and fetch the row to put a
			 * label on it. A cast endpoint carries no such pair because the
			 * binding it names is already in `nodes`.
			 */
			type WireRelationshipEndpoint =
				| { kind: "cast"; bindingId: number }
				| {
						kind: "entry"
						entryId: number
						name: string
						typeId: EntryTypeId
				  }

			// Inline shape of a persisted narrative relationship (mirrors schema.narrativeRelationships)
			interface NarrativeRelationship {
				id: number
				lorebookId: number
				/** Where the edge starts. The endpoint of record. */
				from: WireRelationshipEndpoint
				/** Where it ends. */
				to: WireRelationshipEndpoint
				/**
				 * ⚠ **Populated only when that end is a cast binding, and kept
				 * for one release.** Every endpoint was a binding before 0124,
				 * so these are what existing readers bind to; an entry endpoint
				 * reads `null` here and is only in `from`/`to`. Read `from`/`to`
				 * — these go in the release after next.
				 */
				fromNodeId: number | null
				toNodeId: number | null
				fromEntryId: number | null
				toEntryId: number | null
				historyEntryId: number | null
				sceneId: number | null
				/**
				 * The line the link belongs to — null is shared (main). Every
				 * line's links come back; a view keeps the ones on its line
				 * with `edgesOnLine` (the chain, each link dated by its
				 * history entry against the fork cuts).
				 */
				branchId: number | null
				/** Read from the `from` end ("leads north to"). */
				relationshipType: string
				/**
				 * Read from the `to` end ("leads south to"); null is one way.
				 * Never set between two cast members — a cast tie's other side
				 * is its own perspective row. (Plan B1.)
				 */
				reverseRelationshipType: string | null
				/**
				 * The relationship's own name ("the rusted iron door"); empty
				 * is unnamed. Column `title`, `name` here as an entry's is.
				 */
				name: string
				description: string
				visibility: string
				status: string
				reason: string | null
				/**
				 * 🚧 **From the rules** (T2–T4, 2026-10-23): the run whose
				 * ruleset last wrote this row's words as a projection of a held
				 * tie side; null for a row drawn and worded by hand. Absent
				 * from a host that predates it.
				 */
				rulesRunId?: string | null
				embedding: number[] | null
				embeddingModel: string | null
				createdAt: Date | string
				updatedAt: Date | string
			}

			/**
			 * 🚧 One held side of a rule-fed relationship (T1–T3): whose
			 * side, towards whom, the words it reads onto the row with, and its
			 * numbers — read from the session whose run last wrote the row.
			 */
			interface TieSide {
				sessionId: number
				owner: string
				ownerName: string
				towards: string
				zone: string
				entryType: string
				onto: { field: string; target: string; label: string; value: unknown }[]
				numbers: { field: string; label: string; value: number | null; min?: number; max?: number }[]
				exposed: boolean
			}
			/** 🚧 One change to a rule-fed row, from its run's receipt (T3). */
			interface TieHistoryLine {
				runId: string
				at: number
				sessionId: number | null
				owner: string
				ownerName: string
				towards?: string
				towardsName?: string
				made?: true
				columns: { target: string; from: unknown; to: unknown }[]
				moved?: Record<string, { from: unknown; to: unknown }>
				note?: string
			}
			/** 🚧 `narrativeGraph:tieSides` — a rule-fed row's held sides and how it changed. */
			namespace TieSides {
				interface Params {
					relationshipId: number
				}
				interface Response {
					relationshipId: number
					sides: TieSide[]
					history: TieHistoryLine[]
				}
			}
			/** 🚧 `narrativeGraph:setTieSide` — the game master sets one side's number; it waits for review. */
			namespace SetTieSide {
				interface Params {
					relationshipId: number
					owner: string
					field: string
					value: number
				}
				interface Response {
					success: string
					relationshipId: number
					proposalId: number
					sessionId: number
				}
			}

			// A proposal returned from a graph build — pending user approval
			interface NodeProposal {
				tempId: string
				name: string
				nodeState: string
				summary: string
				/** Which scene index (0-based) in the ordered scene list introduced this node */
				sceneIndex?: number
				/** DB scene id where this node first appeared — stored on commit */
				sceneId?: number
				/** DB history entry id where this node originates (direct entry, no scene) */
				historyEntryId?: number
			}
			interface RelationshipProposal {
				fromTempId: string
				toTempId: string
				relationshipType: string
				description: string
				visibility: string
				status: string
				reason?: string
				/** Which scene index (0-based) established this relationship */
				sceneIndex?: number
				/** DB scene id where this relationship was first established — stored on commit */
				sceneId?: number
				/** DB history entry id where this relationship originates (direct entry, no scene) */
				historyEntryId?: number
			}
			/**
			 * A proposed change to an EXISTING binding (state and/or summary),
			 * kept in its own channel rather than in `nodes`. `nodes` is
			 * INSERT-only; putting an existing node there would create a
			 * duplicate binding for a character that already has one, on every
			 * apply. Carries the previous values so the review UI can render a
			 * diff rather than an unexplained new value.
			 */
			interface NodeUpdateProposal {
				/** Always "existing_<lorebookBindings.id>" — never an INSERT key. */
				tempId: string
				/** Display only; identity fields stay owned by entity sync. */
				name: string
				nodeState?: string
				previousNodeState?: string
				/** The model's justification for the state change. */
				nodeStateReason?: string
				/**
				 * Fill-blanks-only: proposed solely for nodes that had no
				 * summary, so `previousSummary` is always empty/null. A
				 * non-empty stored summary is either a prior build's output or
				 * a hand edit (summary is user-writable via
				 * lorebooks:updateBinding) and is never overwritten.
				 */
				summary?: string
				previousSummary?: string | null
				sceneIndex?: number
			}
			/**
			 * A scene whose cast the build had to derive (legacy name strings,
			 * or nothing stored). Written back to the scene row at apply, so a
			 * one-time extraction becomes a permanent fast path — and only
			 * then, because a discarded proposal must leave the DB untouched.
			 * TempIds rather than ids: a discovered node has no id until apply
			 * inserts it.
			 */
			interface ResolvedSceneCast {
				sceneId: number | null
				historyEntryId: number | null
				participantTempIds: string[]
				mentionedTempIds: string[]
			}
			interface GraphProposal {
				nodes: NodeProposal[]
				relationships: RelationshipProposal[]
				/** Optional so existing `{ nodes, relationships }` literals stay valid. */
				updatedNodes?: NodeUpdateProposal[]
				resolvedSceneCast?: ResolvedSceneCast[]
			}

			/**
			 * Why a build produced the relationship count it did.
			 *
			 * Deliberately NOT inside GraphProposal: the proposal is what apply
			 * commits, and this describes the run instead. It travels on the
			 * activity, alongside sceneLabels/seedNodeNames.
			 */
			interface RelationshipDiagnostics {
				/** Perspective calls issued — the denominator for the rest. */
				perspectiveCalls: number
				/** Scenes with no second character to relate anyone to. */
				scenesSkippedNoPair: number
				/** Response held no balanced JSON object. */
				noJson: number
				/** A balanced object was found but did not parse. */
				badJson: number
				/** Parsed, but `relationships` was not an array. */
				notArray: number
				/** Entries lacking a relationship type. */
				missingType: number
				/** Entries lacking a target name. */
				missingTarget: number
				/**
				 * Entries whose `from` was not the perspective character —
				 * a third party, or the pair the wrong way round. Both are
				 * discarded rather than repaired.
				 */
				wrongSource: number
				/** Perspective calls re-issued after a non-JSON response. */
				retried: number
				/** Retries that then produced usable JSON. */
				retriedRecovered: number
				/** Target names matching no character in their scene, deduped. */
				unresolvedTargets: string[]
			}

			/**
			 * What a Rebuild (replace) would delete, which its confirmation
			 * states first. A rebuild deletes the cast ties and re-derives
			 * them from scenes; a relationship with an entry at either end (a
			 * road between two places, the keeper of a place) is never in its
			 * reach (owner ruling 2026-09-29, Q1), so it is not counted.
			 * There is no hand-drawn count: nothing records a link's origin.
			 */
			interface RelationshipCounts {
				/** Both ends are cast members — every such link, on every line. */
				castToCast: number
			}

			/**
			 * What a graph build of ONE line reads, counted: that line's own
			 * scenes and direct history entries (plan A3 review — a build
			 * reads its line's own writing, never an ancestor's). Main's are
			 * the list's top-level fields; each branch's is a row of
			 * `branchCounts`.
			 */
			interface GraphBuildCounts {
				/** Scenes with a summary not yet processed into the graph (ready to extend) */
				ungraphedSceneCount: number
				/**
				 * Summarized scenes whose cast has never been resolved
				 * (castResolvedAt IS NULL). Each costs roughly one
				 * extraction call on the next build — used for up-front
				 * cost disclosure, never to refuse a build.
				 *
				 * An over-estimate on purpose: scenes still holding legacy
				 * name strings resolve without an LLM call. Making it exact
				 * would mean scanning the cast columns' shapes again, which
				 * is precisely what castResolvedAt exists to stop. Do not
				 * "refine" it.
				 */
				unresolvedCastSceneCount: number
				/** Scenes without a summary not yet processed (need summarising first) */
				ungraphedUnsummarizedCount: number
				/** All scenes with a summary (used for replace-mode preflight) */
				totalSummarizedCount: number
				/** History entries with content and no scene of the line's own, not yet graphed */
				ungraphedHistoryEntryCount: number
				/** All history entries with content and no scene of the line's own (for replace-mode preflight) */
				totalDirectHistoryEntryCount: number
			}

			namespace List {
				interface Params {
					lorebookId: number
				}
				/** Main's build counts at the top level; see `GraphBuildCounts`. */
				interface Response extends GraphBuildCounts {
					/**
					 * The book these nodes belong to.
					 *
					 * ⚠ **Load-bearing, not informational.** `SCOPED_EVENTS`
					 * scopes this event on `payload.lorebookId`; without it the
					 * server's gate resolves the scope to null, matches no
					 * socket — every subscriber holds a SCOPED key — and drops
					 * the reply without a word. Added 2026-09-23 after exactly
					 * that: the Graph lens spun forever and Cast, Book settings
					 * and the workspace's own graph data were all starved.
					 */
					lorebookId: number
					nodes: NarrativeNode[]
					relationships: NarrativeRelationship[]
					/** For the Rebuild confirmation — see `RelationshipCounts`. */
					relationshipCounts: RelationshipCounts
					/**
					 * Parent bindings with an empty name. They can never match
					 * an extracted name, so a build proposes a fresh node
					 * beside each — surfaced so the user can name or delete
					 * them. See migration 0075's missing backfill.
					 */
					namelessBindingCount: number
					/**
					 * Each branch's own build counts — what Extend graph on
					 * that branch reads. A branch with nothing of its own is
					 * absent (all zero).
					 */
					branchCounts: Array<GraphBuildCounts & { branchId: number }>
				}
			}
			interface TraceEntry {
				label: string
				system: string
				user: string
				response: string
			}
			/**
			 * One `narrativeGraph:buildLog` push: a trace entry, plus the book
			 * the build was asked for.
			 *
			 * `lorebookId` is present so the **interest scope** can be derived.
			 * It is not on `TraceEntry` itself because that shape is also the
			 * graph builder's `onLlmCall` argument, and the builder knows only
			 * the call it just made — the socket layer adds the book at the
			 * emit, which is where the build was started.
			 */
			interface BuildLogEntry extends TraceEntry {
				lorebookId: number
			}
			namespace Build {
				interface Params {
					lorebookId: number
					/** replace: rebuild from scratch; extend: seed LLM with existing graph, only add new entries */
					mode?: "replace" | "extend"
					/** If true, resume from the last saved checkpoint rather than starting over */
					resume?: boolean
					/**
					 * Extend only: read just this session's ungraphed scenes
					 * on the session's line (and no direct history entries,
					 * which belong to no session). Absent or null reads the
					 * whole line. Ignored by replace, which always re-reads
					 * main. A resume keeps the scope its build started with.
					 */
					sessionId?: number | null
					/**
					 * Extend without a session: the line the Graph lens is
					 * reading, whose own scenes and history entries the build
					 * reads and whose ties it writes. Null or absent is main.
					 * Refused for replace: a Rebuild reads and writes main.
					 */
					branchId?: number | null
				}
				interface Progress {
					phase:
						| "loading"
						| "extracting_characters"
						| "generating_descriptions"
						| "detecting_state_changes"
						| "extracting_perspectives"
						| "parsing"
					sceneIndex: number
					totalScenes: number
					nodesFound: number
					relationshipsFound: number
					/** e.g. "Aria → Kael" — shown during perspective extraction */
					currentPair?: string
					/** Human-readable label for the current scene (e.g. "Year 3, Month 5") */
					currentSceneLabel?: string
				}
				interface Response {
					proposal: GraphProposal
					/** Ordered list of scene labels used (for mapping sceneIndex → human-readable) */
					sceneLabels: string[]
					/** Maps seed tempIds (e.g. "existing_5") → real DB node id — only present in extend mode */
					seedTempIdMap: Record<string, number>
				}
				interface ErrorResponse {
					error: string
					raw?: string
					/**
					 * Which lorebook the refusal is about, so a
					 * GraphBuildModal open on a *different* lorebook does not
					 * un-stick on it. Listeners must filter on it.
					 */
					lorebookId?: number
				}
			}
			namespace ApplyProposal {
				/**
				 * Built only by `applyProposalParams`
				 * (client/components/modals/graphProposalApply.ts).
				 */
				interface Params {
					lorebookId: number
					/**
					 * The parked build this proposal answers — required. The
					 * server reads everything the client must not say from it:
					 * the build's mode (a Rebuild stays a Rebuild whichever
					 * button reopened its review), what it read (stamped
					 * graphed), and the proposal the review may only trim and
					 * edit. The apply consumes it, so it lands once.
					 */
					activityId: string
					/**
					 * The review's proposal: the build's, less what the person
					 * removed (a removed character takes its relationships and
					 * its places in `resolvedSceneCast` with it), with their
					 * edits.
					 *
					 * No seedTempIdMap. A build's `existing_<id>` tempIds carry
					 * the row id in the string, so the map the client used to
					 * send was a pure identity map — and the server validated
					 * only its values, never its pairing, so a wrong-but-owned
					 * mapping silently attached relationships to the wrong
					 * character. The server parses and validates the tempIds
					 * itself now; the client cannot influence the mapping.
					 */
					proposal: GraphProposal
					/**
					 * The modal's own id for this apply, echoed unchanged on
					 * its reply (which reaches every tab of the user) and its
					 * refusal (the tab that asked), so the modal settles the
					 * one apply the id names and nothing else.
					 */
					requestId?: string
				}
				interface Response {
					lorebookId: number
					/** The apply's `requestId`, when it sent one. */
					requestId?: string
					nodes: NarrativeNode[]
					relationships: NarrativeRelationship[]
					/**
					 * Sentences for the person on what the apply did otherwise
					 * than the proposal said — a relationship left out because
					 * a character it names was removed, a new character who was
					 * already in the cast. Empty when it applied as sent.
					 */
					applyNotes: string[]
				}
				/** A refusal: the sentence, with the apply's book and `requestId` when it named them. */
				interface ErrorResponse {
					error: string
					/**
					 * The book the refusal is about, so a modal open on
					 * another book does not settle on it. Listeners must
					 * filter on it.
					 */
					lorebookId?: number
					requestId?: string
				}
			}
			namespace DeleteNode {
				interface Params {
					id: number
					/**
					 * Their private lore — the character-lore entries anchored
					 * to them (owner ruling 4). `"keep"` (default) leaves it in
					 * the book UNASSIGNED, which makes it narrator-visible;
					 * `"delete"` deletes every such entry, archived included,
					 * in the same transaction. Count them first with
					 * `narrativeGraph:checkNodeMergeReferences`.
					 *
					 * Either way, the lore left behind reads their NAME where
					 * their cast tag stood (A16), so no tag outlives them.
					 */
					privateLore?: "keep" | "delete"
				}
				interface Response {
					success: string
					/** The cast member that went. */
					id: number
					lorebookId: number
					/** Private lore entries deleted with them (0 on "keep"). */
					deletedLoreCount: number
				}
			}
			namespace CheckNodeMergeReferences {
				interface Params {
					nodeId: number
				}
				interface Response {
					/** The member's book (plan B5: every lorebook reply names it). */
					lorebookId: number
					/**
					 * The member asked about — the reply is bare and names no
					 * one otherwise, so a dialog matches its own reply on it.
					 */
					nodeId: number
					referencedByMergeLog: boolean
					/**
					 * Character-lore entries anchored to this member, not
					 * archived — what `deleteNode`'s `privateLore` choice is
					 * about.
					 */
					privateLoreCount: number
					/** The archived ones, counted apart; "delete" takes them too. */
					archivedPrivateLoreCount: number
				}
			}
			namespace UpdateRelationship {
				interface Params {
					relationship: Partial<NarrativeRelationship> & {
						id: number
					}
					/**
					 * The line being read (#124). The row must be this line's
					 * own, or the update is refused — never the row's
					 * `relationship.branchId`, which only echoes the row.
					 * Absent or null is main.
					 */
					branchId?: number | null
				}
				interface Response {
					relationship: NarrativeRelationship
				}
			}
			namespace DeleteRelationship {
				interface Params {
					id: number
					/**
					 * The line being read (#124). The row must be this line's
					 * own, or the delete is refused. Absent or null is main.
					 */
					branchId?: number | null
				}
				interface Response {
					success: string
					/** The link that went. */
					id: number
					/** Its book — the reply is bare, so listeners filter on it. */
					lorebookId: number
				}
			}
			namespace CreateRelationship {
				interface Params {
					lorebookId: number
					/**
					 * The two ends. Both endpoints must be in `lorebookId` —
					 * an edge across two lorebooks is refused, not clamped.
					 */
					from?: RelationshipEndpoint
					to?: RelationshipEndpoint
					/**
					 * The pre-0124 spelling of a cast endpoint, accepted for
					 * one release. Ignored when `from`/`to` is given.
					 */
					fromNodeId?: number
					toNodeId?: number
					relationshipType: string
					/**
					 * Read from the `to` end; absent, null or blank is one way.
					 * Dropped between two cast members. (Plan B1.)
					 */
					reverseRelationshipType?: string | null
					/** The relationship's own name; absent is unnamed. */
					name?: string
					status: string
					description?: string
					visibility?: string
					historyEntryId?: number
					/**
					 * The line to draw it on — the branch being read. Must be
					 * one of this book's; absent or null is main.
					 */
					branchId?: number | null
				}
				interface Response {
					relationship: NarrativeRelationship
				}
			}
			/**
			 * Absorb one binding into another — a real, consolidating merge:
			 * the absorbed row is deleted and every reference to it
			 * (relationships, scene participant/mentioned arrays, character
			 * lore) is rewritten onto the survivor, whose absorbedAliases
			 * gains the absorbed identity's name/aliases. Destructive, but
			 * reversible via UndoMerge (see the audit log this writes).
			 * `nodeId`/`parentNodeId` name the two sides being combined —
			 * which one actually survives is decided server-side (a bound
			 * row always wins via auto-swap), not necessarily `parentNodeId`.
			 */
			namespace MergeNode {
				interface Params {
					nodeId: number
					parentNodeId: number
				}
				interface Response {
					survivorNode: NarrativeNode
				}
				/**
				 * A refused absorb, naming the pair as the request sent it,
				 * so the surface that asked claims its own. Absent only on a
				 * refusal sent before the handler ran (the setup gate).
				 */
				interface ErrorResponse {
					error: string
					nodeId?: number
					parentNodeId?: number
				}
			}
			/** Reverses a previous MergeNode (absorb) via its audit log entry */
			namespace UndoMerge {
				interface Params {
					mergeLogId: number
				}
				interface Response {
					/** The book the undo was in. */
					lorebookId: number
					/** The merge record undone, so the list that asked claims the answer. */
					mergeLogId: number
					restoredNode: NarrativeNode
					/**
					 * Links the undo could not put back: an end or the line
					 * they were on has been deleted since, or the link put
					 * back would say what one made since already says (the
					 * relationship guard refused it). The rest of the undo
					 * still happened.
					 */
					unrestoredLinkCount: number
					/**
					 * Of `unrestoredLinkCount`, the links the merge had moved
					 * onto the member kept: the guard refused moving them
					 * back, so they stay with that member. The rest were
					 * links the merge deleted, and stay deleted.
					 */
					unrestoredMovedLinkCount: number
					/**
					 * The member's own amendments, presences, stats and
					 * stat sheets that could not be put back — their branch,
					 * session or sheet has been deleted since.
					 */
					unrestoredStoryCount: number
					/**
					 * Pieces of lore (rows — an entry counts once, however many
					 * of its fields) whose cast tags the merge rewrote to the
					 * survivor's and that could not get the absorbed member's
					 * tag back: each was edited since, so it keeps the
					 * survivor's tag (A16).
					 */
					unrestoredTextCount: number
				}
			}
			/** Recent absorbs for this lorebook, for the Bindings tab's undo list */
			namespace ListMergeLogs {
				interface Params {
					lorebookId: number
				}
				interface MergeLogEntry {
					id: number
					survivorId: number | null
					survivorName: string | null
					absorbedName: string
					createdAt: Date | string
				}
				interface Response {
					lorebookId: number
					mergeLogs: MergeLogEntry[]
				}
			}
			/** Likely-duplicate binding pairs for a lorebook's proactive review affordance */
			namespace DuplicateCandidates {
				interface Params {
					lorebookId: number
				}
				interface Candidate {
					bindingIdA: number
					bindingIdB: number
					nameA: string
					nameB: string
				}
				interface Response {
					lorebookId: number
					candidates: Candidate[]
				}
			}
			/** Marks a binding pair as reviewed-and-not-a-duplicate — never re-flagged */
			namespace DismissDuplicate {
				interface Params {
					lorebookId: number
					bindingIdA: number
					bindingIdB: number
				}
				interface Response {
					lorebookId: number
					candidates: DuplicateCandidates.Candidate[]
				}
			}
			/**
			 * Scenes whose participantCharacters/mentionedCharacters still hold
			 * pre-lorebookBindings-merge name strings instead of binding ids — see
			 * graphBuilder.ts's header comment. Scoped identically to List's
			 * totalSummarizedCount (lorebookId + non-null summary).
			 */
		}

		namespace BindingCheck {
			/** Emitted after a session save when orphaned bindings are found in the lorebook */
			namespace Result {
				interface OrphanedBinding {
					id: number
					binding: string
				}
				/**
				 * `sessionId` is the scope key (`SCOPED_EVENTS`). There is no
				 * list of unbound session members: the check mints a member
				 * for every session character before it answers, so none is
				 * ever left over (finding #140).
				 */
				interface Response {
					lorebookId: number
					sessionId: number
					/** Cast members in the lorebook with no character card linked */
					orphanedBindings: OrphanedBinding[]
				}
			}
		}

		// Import namespace
		namespace Import {
			namespace SillyTavern {
				namespace StartSession {
					interface Params {}
					interface Response {
						success: boolean
						importSessionId?: string
						error?: string
					}
				}
				namespace StageFiles {
					/**
					 * Files are concatenated into a single blob with a manifest
					 * describing how to slice it back apart — socket.io's binary
					 * parser reliably supports one large binary attachment per
					 * message, but disconnects the transport almost immediately
					 * when a message contains more than ~10-14 separate binary
					 * attachments (verified empirically against socket.io 4.8.x),
					 * regardless of total payload size.
					 */
					interface Params {
						importSessionId: string
						manifest: Array<{
							relativePath: string
							length: number
						}>
						blob: Uint8Array
					}
					interface Response {
						success: boolean
						staged?: number
						error?: string
					}
				}
				namespace Scan {
					interface Params {
						importSessionId: string
						// Individual session logs (sessions/<CharacterName>/<file>.jsonl) are
						// deliberately never staged at scan time -- only their content
						// (potentially large) gets uploaded later for whatever the user
						// actually selects. Their relative paths are sent here instead,
						// purely so the scan can list what's available without needing
						// the files themselves on disk yet.
						deferredSessionPaths?: string[]
					}
					interface Response {
						success: boolean
						data?: {
							characters: Array<{
								filename: string
								name: string
								selected: boolean
								disabled?: boolean
							}>
							personas: Array<{
								name: string
								selected: boolean
								disabled?: boolean
							}>
							sessions: Array<{
								filename: string
								name: string
								characterNames: string[]
								isGroup: boolean
								selected: boolean
								disabled: boolean
								disabledReason?: string
							}>
							groupSessions: Array<{
								filename: string
								name: string
								memberNames: string[]
								selected: boolean
								disabled: boolean
								disabledReason?: string
							}>
							lorebooks: Array<{
								filename: string
								name: string
								selected: boolean
							}>
						}
						error?: string
					}
				}
				namespace Execute {
					interface Params {
						importSessionId: string
						selectedData: {
							characters: Array<{
								filename: string
								name: string
								selected: boolean
								disabled?: boolean
							}>
							personas: Array<{
								name: string
								selected: boolean
								disabled?: boolean
							}>
							sessions: Array<{
								filename: string
								name: string
								characterNames: string[]
								isGroup: boolean
								selected: boolean
								disabled: boolean
								disabledReason?: string
							}>
							groupSessions: Array<{
								filename: string
								name: string
								memberNames: string[]
								selected: boolean
								disabled: boolean
								disabledReason?: string
							}>
							lorebooks: Array<{
								filename: string
								name: string
								selected: boolean
							}>
						}
					}
					interface Response {
						/** False only when the import stopped before anything landed (`error`). */
						success: boolean
						/**
						 * How the import ended, for the completion screen:
						 * `complete` (everything selected landed, maybe with
						 * `warnings`) · `partial` (some items did not — `errors`)
						 * · `stopped` (it stopped partway after something landed
						 * — `stoppedBecause`) · `nothing` (no item landed). Absent
						 * with `success: false`.
						 */
						conclusion?:
							| "complete"
							| "partial"
							| "stopped"
							| "nothing"
						message?: string
						error?: string
						/**
						 * With `conclusion: "stopped"`: why the import stopped
						 * before it finished. Never one of `errors`, which are
						 * the items that did not import.
						 */
						stoppedBecause?: string
						/** One sentence per item that did not import. */
						errors?: string[]
						/**
						 * What did not finish for an item that DID import — a
						 * session's cast not seated in its book, a group's turn
						 * order, a card's lorebook left out for a book of its
						 * name (same meaning as
						 * `Characters.ImportCard.Response.warnings`).
						 */
						warnings?: string[]
					}
				}
			}
		}

		namespace Activity {
			interface GraphBuildActivity {
				kind: "graph_build"
				id: string
				userId: number
				// userId is intentionally exposed to clients so they can identify their own activities
				lorebookId: number
				lorebookLabel: string
				mode: "replace" | "extend"
				status: "building" | "review" | "error"
				phase: string
				sceneIndex: number
				totalScenes: number
				nodesFound: number
				relsFound: number
				currentPair?: string
				currentSceneLabel?: string
				proposal?: NarrativeGraph.GraphProposal
				sceneLabels?: string[]
				seedTempIdMap?: Record<string, number>
				errorMessage?: string
				errorRaw?: string
				startedAt: string
			}
			interface SceneSummarizeActivity {
				kind: "scene_summarize"
				id: string
				userId: number
				sceneId: number
				sceneName?: string
				lorebookId: number
				lorebookLabel?: string
				historyEntryId?: number
				status: "running" | "review" | "error"
				phase?: "drafting" | "synthesizing" | "extracting"
				batch?: number
				totalBatches?: number
				errorMessage?: string
				pendingResult?: {
					content: string
					name?: string
					participantCharacters: string[]
					mentionedCharacters: string[]
					raw: string
				}
				startedAt: string
			}
			namespace Update {
				interface Response {
					activities: (GraphBuildActivity | SceneSummarizeActivity)[]
				}
			}
			namespace Dismiss {
				interface Request {
					id: string
					/**
					 * `acted` when the card goes because its result was saved
					 * or applied; absent is a plain dismiss. Becomes the
					 * activity notification's `clearedHow`.
					 */
					how?: "acted" | "dismissed"
				}
			}
			namespace Cancel {
				interface Request {
					id: string
				}
			}
		}

		// Additional interfaces used by socket types
		export interface CharaImportMetadata {
			data: {
				alternate_greetings?: string[]
				avatar?: string
				character_version?: string
				creator?: string
				creator_notes?: string
				description: string
				extensions: Record<string, any>
				first_mes: string
				mes_example: string
				name: string
				personality: string
				post_history_instructions?: string
				scenario: string
				system_prompt?: string
				tags?: string[]
			}
			spec: string
			spec_version: string
		}

		export interface ConnectionSummary {
			connections: SelectConnection[]
			models: {
				[baseUrl: string]: ListResponse["models"]
			}
		}

		export interface FileCharacter {
			character: SelectCharacter
			avatar?: Buffer
		}

		export interface ConnectionHealthDetails {
			status: "ok" | "unreachable" | "error"
			url: string
			pingTime?: number
			details?: string
		}

		export interface ServerInfoDetails {
			info: any
		}

		namespace CustomThemes {
			interface ThemeMeta {
				id: number
				name: string
				label: string
				cssKey: string
				isPubTheme: boolean
				uploadedBy?: number | null
				uploaderName?: string | null
				createdAt: string
			}

			namespace List {
				interface Params {}
				interface Response {
					myThemes: ThemeMeta[]
					pubThemes: ThemeMeta[]
				}
			}

			namespace GetCss {
				interface Params {
					name: string
				}
				interface Response {
					name: string
					css: string
					cssKey: string
				}
			}

			namespace Save {
				interface Params {
					id?: number
					name: string
					label: string
					css: string
				}
				interface Response {
					theme: ThemeMeta
				}
			}

			namespace Delete {
				interface Params {
					id: number
				}
				interface Response {
					success: boolean
				}
			}

			namespace SetPubTheme {
				interface Params {
					id: number
					enabled: boolean
				}
				interface Response {
					success: boolean
				}
			}
		}

		/**
		 * Widget styles (PLAN 25) — the `widget_styles` rows a person may see,
		 * use and manage. One namespace for both halves of the table: the
		 * presets a widget SHIPS (`source: "system"`, reconciler-managed and
		 * never editable here) and the styles people write.
		 *
		 * `list` answers with the rows the caller may USE — system + their own
		 * + everything shared on the instance — which is exactly the candidate
		 * set `shared/widgets/resolve.ts` expects to be handed. Management is a
		 * narrower question than visibility and is decided per verb by the
		 * server; nothing in this shape encodes it.
		 */
		namespace WidgetStyles {
			/** The wire projection of a `widget_styles` row. */
			interface WidgetStyleRow {
				id: number
				slug: string
				widgetSlug: string
				source: "system" | "user"
				/** null for system rows; the author for user rows. */
				ownerUserId: number | null
				visibility: "system" | "private" | "shared"
				title: string
				css: string
				vars: Record<string, string>
				updatedAt: string
			}

			namespace List {
				interface Params {
					/** Narrow to one widget's styles; omit for all of them. */
					widgetSlug?: string
				}
				interface Response {
					/** System + own + shared — the rows this caller may use. */
					styles: WidgetStyleRow[]
				}
			}

			namespace Create {
				interface Params {
					widgetSlug: string
					title: string
					css?: string
					vars?: Record<string, string>
					/** Defaults to "private". */
					visibility?: "private" | "shared"
				}
				interface Response {
					style: WidgetStyleRow
				}
			}

			namespace Update {
				interface Params {
					id: number
					title?: string
					css?: string
					vars?: Record<string, string>
					visibility?: "private" | "shared"
				}
				interface Response {
					style: WidgetStyleRow
				}
			}

			namespace Delete {
				interface Params {
					id: number
				}
				interface Response {
					id: number
				}
			}

			namespace Clone {
				interface Params {
					id: number
					/** Defaults to the source row's title plus " (copy)". */
					title?: string
				}
				interface Response {
					/** A new private row owned by the caller, with a new slug. */
					style: WidgetStyleRow
				}
			}
		}

		// Invites namespace (plan 27 §3)
		namespace Invites {
			interface InviteView {
				id: number
				kind: string
				userId: number | null
				/** Present for `account` invites, for the admin list. */
				username: string | null
				expiresAt: Date
				usedAt: Date | null
				revokedAt: Date | null
				createdAt: Date
			}
			/**
			 * A host an invite link could point at. The admin's own origin is added
			 * client-side, since only the browser knows it.
			 */
			interface HostOption {
				hostname: string
				label: string
				source: "tunnel" | "env"
				/** A tunnel always terminates TLS; other hosts follow the page. */
				forceHttps: boolean
				/** Higher wins when preselecting a default. */
				priority: number
			}

			namespace List {
				interface Params {}
				interface Response {
					invites: InviteView[]
					hostOptions: HostOption[]
				}
			}
			namespace Create {
				interface Params {
					kind: "register" | "account"
					/** Required for `account`; ignored for `register`. */
					userId?: number
				}
				interface Response {
					/** Returned once and never again — only the hash is stored. */
					token: string
					id: number
					expiresAt: Date
				}
			}
			namespace Revoke {
				interface Params {
					id: number
				}
				interface Response {
					success: boolean
				}
			}
		}

		// Account setup namespace (plan 27 §1)
		namespace Account {
			/** Ordered; the first entry is what the client should show. */
			type SetupStep = "password" | "twoFactor"

			namespace SetupState {
				interface Params {}
				interface Response {
					pending: SetupStep[]
					/** False means two-factor is offered but may be declined. */
					twoFactorRequired: boolean
				}
			}
			namespace SetPassword {
				interface Params {
					passphrase: string
				}
				interface Response {
					/** What remains after this step. */
					pending: SetupStep[]
				}
			}
		}

		// Totp namespace (plan 26 §10)
		namespace Totp {
			namespace Status {
				interface Params {}
				interface Response {
					/** A secret exists — enrolment may be half-finished. */
					enrolled: boolean
					/** The factor is in force. */
					enabled: boolean
					/** Unused recovery codes. Zero while enabled is a lockout waiting. */
					remainingCodes: number
					/** This session still owes a code before it can do anything. */
					verificationRequired: boolean
				}
			}
			namespace EnrollBegin {
				interface Params {}
				interface Response {
					/** Returned in the clear so it can be typed into an app that cannot scan. */
					secret: string
					otpauthUri: string
				}
			}
			namespace EnrollConfirm {
				interface Params {
					code: string
				}
				interface Response {
					/** Shown exactly once; only hashes are stored. */
					recoveryCodes: string[]
				}
			}
			namespace Verify {
				interface Params {
					/** A TOTP code or an unused recovery code. */
					code: string
				}
				interface Response {
					/** True means the authenticator is probably gone — prompt to re-enrol. */
					usedRecoveryCode: boolean
					remainingCodes: number
				}
			}
			namespace RegenerateCodes {
				interface Params {}
				interface Response {
					recoveryCodes: string[]
				}
			}
			namespace Disable {
				interface Params {
					code: string
				}
				interface Response {
					success: boolean
				}
			}
			namespace AdminClear {
				interface Params {
					userId: number
				}
				interface Response {
					success: boolean
				}
			}
		}

		// AllowedHosts namespace (plan 26 §9) — read-only. See
		// sockets/allowedHosts.ts for why there is no write side.
		namespace AllowedHosts {
			/**
			 * Where a host came from. `builtin` is this machine reaching itself,
			 * `env` is ALLOWED_ORIGINS, `tunnel` is the hostname a running tunnel
			 * currently answers on — allowed by the same-hostname rule rather than
			 * by being on the list, which the UI says out loud.
			 */
			type AllowedHostSourceName = "builtin" | "env" | "tunnel"

			interface HostEntry {
				hostname: string
				source: AllowedHostSourceName
			}

			namespace Get {
				interface Params {}
				interface Response {
					/**
					 * ALLOWED_ORIGINS=* disables the allowlist entirely. When true,
					 * every entry below is inert and the UI must lead with that.
					 */
					wildcard: boolean
					hosts: HostEntry[]
				}
			}
		}

		// Backups namespace (PLAN-pglite-recovery P2).
		//
		// The read/create/delete half of `db/recovery.ts`, which the recovery
		// page and the CLI also share. Restore is deliberately NOT here: on a
		// healthy instance it would mean swapping the database out from under a
		// live socket connection, and the only state in which restoring is the
		// right answer is the one where this surface does not exist — the
		// database will not open, so neither will these handlers.
		namespace Backups {
			interface BackupRow {
				/** Filename only. Every action below takes this back. */
				name: string
				bytes: number
				/** ISO 8601, from the file's mtime. */
				modifiedAt: string
				/** Whether a companion meta.json was archived beside it. */
				hasMeta: boolean
				/**
				 * Whether a user-file tier (`<name>.users.tgz`) is beside it —
				 * media and avatars, off by default (ruled 2026-09-10).
				 */
				hasUsers: boolean
				/** That tier's size. 0 when there is none. */
				usersBytes: number
			}

			/**
			 * A database a recovery set aside, a restore that did not open, or
			 * the original kept by a database engine conversion. Never deleted
			 * automatically — listed here so the owner can reclaim the disk
			 * without going back to the recovery page, which is unreachable once
			 * the instance is working again.
			 */
			interface SetAsideRow {
				name: string
				bytes: number
				modifiedAt: string
				kind: "broken" | "restore-failed" | "kept-original"
				/** On the kept original of a move whose table check named tables: those names as stored. */
				suspectTables?: string[]
			}

			namespace List {
				interface Params {}
				interface Response {
					backupsDir: string
					dataDir: string
					backups: BackupRow[]
					setAside: SetAsideRow[]
				}
			}

			namespace Create {
				interface Params {
					/** Goes in the filename; defaults to the stored version. */
					label?: string
					/**
					 * One-shot override of `backupIncludeUserFiles`. Omitted —
					 * the normal case — the stored setting decides.
					 */
					includeUserFiles?: boolean
				}
				interface Response {
					backup: BackupRow
				}
			}

			namespace Delete {
				interface Params {
					name: string
					/** `"backup"` removes a .tgz; `"setAside"` a directory. */
					kind: "backup" | "setAside"
				}
				interface Response {
					name: string
					success: boolean
				}
			}
		}

		// Updates namespace (Admin › Updates; the in-app updater). Every event
		// answers with the whole `State`; `updates:progress` is the push while
		// a download runs. Admin only, restricted interest.
		namespace Updates {
			type Phase =
				| "idle"
				| "downloading"
				| "extracting"
				| "ready"
				| "applying"
				| "error"

			interface State {
				currentVersion: string
				/**
				 * Whether this install can update itself. `reason` is a code
				 * (`prerelease`, `container`, `no-launcher`, …) and `message`
				 * the sentence to show when it cannot.
				 */
				inApp: {
					allowed: boolean
					reason: string | null
					message: string | null
				}
				/** The newer release the daily check found, if any. */
				latestTag: string | null
				phase: Phase
				/** The release being downloaded or already downloaded. */
				tag: string | null
				received: number
				total: number | null
				/** Plain-words reason the last attempt failed. */
				error: string | null
				/** A downloaded, verified update waiting for Apply. */
				staged: {
					tag: string
					version: string
					stagedAt: string
					size: number
				} | null
				releasesUrl: string
			}

			type Params = Record<string, never>
		}

		// Tunnels namespace (plan 26 §8)
		//
		// Its own namespace and its own server file, deliberately never folded
		// into Connections: a tunnel gates whether this instance is reachable
		// from the public internet, which is not the kind of thing that should
		// share a surface with LLM endpoints. Never exposed to the plugin/hook
		// broker's callable surface at all.
		namespace Tunnels {
			/**
			 * The client-safe projection of a tunnel row.
			 *
			 * Spelled out field by field rather than derived as
			 * `Omit<SelectTunnel, "credential">`, on purpose: this is a wire
			 * contract, and deriving it from the table would let a future
			 * column join the client payload silently just by existing. The
			 * one field that must never be here is the credential — it is
			 * dropped entirely rather than masked, and `credentialSet` is all
			 * the UI needs to render "configured".
			 */
			interface TunnelView {
				id: number
				serverId: number
				provider: string
				mode: string
				hostname: string | null
				enabled: boolean
				autoStart: boolean
				status: string
				lastError: string | null
				ttlSeconds: number | null
				expiresAt: Date | null
				startedAt: Date | null
				stoppedAt: Date | null
				createdAt: Date
				updatedAt: Date
				credentialSet: boolean
			}

			namespace Get {
				interface Params {}
				interface Response {
					/** The seeded `local` server this tunnel belongs to. */
					serverId: number | null
					/** Null until an admin has configured one. */
					tunnel: TunnelView | null
					/**
					 * False when tunnels can't be used on this instance at all —
					 * the Android build today (26 §7). The UI hides the section;
					 * the server refuses regardless, so this is presentation only.
					 */
					available: boolean
					/** Human-readable reason when `available` is false. */
					unavailableReason?: string
					/**
					 * Whether accounts are on. Enabling a tunnel requires them
					 * (26 §5); surfaced so the UI can explain the disabled switch
					 * rather than just refusing on click.
					 */
					accountsEnabled: boolean
				}
			}

			namespace UpdateConfig {
				interface Params {
					provider: string
					mode: string
					/** Required for persistent providers; ignored for ephemeral. */
					hostname?: string | null
					/** Null = no expiry. */
					ttlSeconds?: number | null
					autoStart?: boolean
					/**
					 * Write-only. Omit to leave the stored credential untouched;
					 * pass null to clear it. Never echoed back.
					 */
					credential?: string | null
				}
				interface Response {
					tunnel: TunnelView
				}
			}

			namespace Enable {
				interface Params {}
				interface Response {
					tunnel: TunnelView
				}
			}

			namespace Disable {
				interface Params {}
				interface Response {
					tunnel: TunnelView
				}
			}
		}

		/**
		 * Stats and states (`DESIGN-stats-and-states.md`).
		 *
		 * Everything here is **session-scoped and resolved**: a caller reads
		 * what a value *is* after the session → lorebook → card → default
		 * chain, and writes at the session layer. The template layers — a
		 * card's starting values, a world's base ones — belong to the card
		 * editor and the lorebook workspace, which is why no verb here names
		 * them: this is the playing surface, and structure is authored away
		 * from it.
		 *
		 * A slot id is `owner:slot/name@N`; the values a template reads are
		 * keyed by the bare name (`hp`), which is the resolver's business and
		 * not this wire's.
		 */
		namespace State {
			/** An owner, as everything above the tables names one. */
			interface Owner {
				kind:
					| "card"
					| "cast_member"
					| "lorebook"
					| "session"
					| "session_cast"
					/** 🚧 A location lore entry (phase 4), by `lorebook_entries.id`. */
					| "location"
					/** 🚧 This session's layer over a location, by the same entry id. */
					| "session_location"
					/** 🚧 A player seat, by `session_personas.id` (`player-seat:<id>`): from the flip every player seat, carded or card-less; before it, card-less only. */
					| "player_seat"
					/** 🚧 A seated cast member, by `lorebook_bindings.id` — stored as the seat's owner from the flip (ledger rows and held changes); ⏳ `session_cast` rows written before it stay until S5. */
					| "seated_member"
				id: number
			}

			/** The resolved shape — the same object templates read as `state`. */
			interface ResolvedState {
				world: Record<string, unknown>
				cast: Record<string, Record<string, unknown>>
				/**
				 * 🚧 Each location (phase 4), as the cast is: `byId` by entry id
				 * and each slug beside it, over the same objects.
				 */
				locations?: Record<string, Record<string, unknown>>
				/** The session's state version (U5f) — moved by every applied change. */
				version?: number
			}

			/**
			 * One held change, as the ledger renders it. `superseded` (U5f) is
			 * an accept that found the slot moved since `baseVersion`: decided,
			 * nothing applied, drawn collapsed with no buttons.
			 */
			interface ProposalRow {
				id: number
				sessionId: number
				messageId: number | null
				/**
				 * `value` — a stat change; an item moving is a list change on
				 * the `inventory` stat since phase 3b, and the boot move turned
				 * every held `possession` proposal into one. 🚧 `clock` — a
				 * **clock proposal** (live scenes ★3): the state-keeper asking
				 * to move the session's story clock forward, payload `{ kind:
				 * 'clock', by, unit }`; no owner, no slot, never superseded.
				 */
				kind: "value" | "clock" | "library"
				payload: Record<string, unknown>
				status: "pending" | "accepted" | "rejected" | "superseded"
				proposedBy: string
				/** The state version the change is a delta against; null on a pre-U5f row. */
				baseVersion: number | null
				createdAt: string
			}

			/**
			 * What a slot IS, for a surface that has to draw it.
			 *
			 * A value alone cannot be drawn: `14` is a bar only because the
			 * slot is an integer with a floor and a ceiling, and `wary` is a
			 * chip only because the slot is an enum with a closed set. The
			 * registry that knows this is the host's, so the description
			 * travels with the read rather than being re-declared client-side.
			 *
			 * ⚠ `descriptor` is deliberately absent: it is the sentence the
			 * MODEL reads, and a widget rendering it would put prompt text on a
			 * bar.
			 */
			interface SlotDescriptor {
				slotId: string
				/** The key this slot's value is filed under in the state bag. */
				key: string
				/** …and its fully qualified key, always present in the bag. */
				qualifiedKey: string
				label: string
				description?: string
				type:
					| "integer"
					| "enum"
					| "text"
					| "boolean"
					| "list"
					| "derived"
				/**
				 * 🚧 The catalogue stat shape the slot names
				 * (`core:stat-shape/list@1`), when it names one.
				 */
				shape?: string
				/**
				 * 🚧 What the value is, in the field language — the stat
				 * shape's `FieldDecl`, which decides a bar, a chip, a list or
				 * a story time. Absent for a derived slot.
				 */
				field?: import("@serene-pub/sdk").FieldDecl
				appliesTo: ("cast" | "world" | "location")[]
				/**
				 * A sheet entry said a session of this shape must have a value
				 * (R7). A surface shows it; creation is what refuses.
				 */
				required?: boolean
				/**
				 * Retired (R3): everything stored stays and still resolves,
				 * nothing new is written. A panel greys it with the label it
				 * last had rather than dropping it — the values are somebody's
				 * play. Present only when true.
				 */
				retired?: boolean
				/** The sheet that first named it, when a sheet did. */
				sheetId?: string
				/** 🚧 How it reads at a table that keeps no numbers (Q2-3): bands, in the viewer's language. */
				words?: { upTo: number; label: string }[]
				/** 🚧 Drawn only while it holds something (Q3-8). */
				shownWhenSet?: true
				/** 🚧 The rules' attribute kind (RF fix 8; `SessionStateSlotV1.kind`). */
				kind?: string
				/** 🚧 The rules' shown-as hint (RF fix 8; `SessionStateSlotV1.shownAs`). */
				shownAs?: string
				/** 🚧 What the host keeps it as (RF fix 8; `SessionStateSlotV1.hostState`): never an attribute. */
				hostState?: "place" | "time" | "carried" | "tool"
			}

			/**
			 * An owner a session's values belong to, keyed exactly as the
			 * resolved state keys them.
			 *
			 * The key is what the state bag uses (`world`, `verity`); the kind
			 * and id are what a write names. Sent rather than derived, because
			 * deriving it client-side would be a second copy of the resolver's
			 * key function, and the first name with an apostrophe in it is
			 * where the two would disagree.
			 */
			interface StateOwnerRow {
				/** `world`, a character seat's name slug, 🚧 a player seat's `player_seat:<id>` (a carded one's too, from the flip; ⏳ its name slug before), or 🚧 `location:<slug>` (phase 4). A key is opaque: match on `ref`, or on `kind` + `id`. */
				key: string
				kind:
					| "session"
					| "session_cast"
					| "seated_member"
					| "player_seat"
					| "session_location"
				id: number
				label: string
				/** 🚧 The seat's participant reference, host-filled on `seated_member`, `player_seat` and ⏳ `session_cast` owners (plan §27 S3): `seated-member:<castMemberId>` / `player-seat:<id>` from the flip; ⏳ `character:<cardId>` before. A consumer matches on it, never builds it. */
				ref?: string
				/** 🚧 The seat's cast member (host-filled on `seated_member`, `player_seat` and ⏳ `session_cast` owners, S3); null when the seat stores none. A member may hold both a character seat and a player seat, so match a seat on `ref`, never on this alone. */
				castMemberId?: number | null
				/**
				 * 🚧 Whether the caller may write this owner's values — false
				 * on another player's seat (2026-10-16). Absent: writable.
				 */
				editable?: boolean
				/**
				 * 🚧 The caller's own player seat — their card-less seat, or
				 * the cast member their seated card is (the stats widget's
				 * `owners: 'mine'`). Absent on everyone else's.
				 */
				mine?: boolean
				/**
				 * 🚧 Only on an AI character seat the caller seated (and is not the
				 * session's owner): `true` while this connection reads that seat's
				 * holder-only values, `false` while it may. Absent everywhere else.
				 */
				showingHiddenStats?: boolean
				/**
				 * 🚧 A player seat (2026-10-18, `SessionStateOwnerV1.seat`): a
				 * card-less seat, or a card seated as one — never a companion.
				 * The stats widget's `owners: 'seats'`.
				 */
				seat?: boolean
				/**
				 * 🚧 What the ruleset works out from this owner's sheet and puts
				 * on it (2026-10-18, `SessionStateOwnerV1.derived`): armour
				 * class. Never stored; drawn read-only.
				 */
				derived?: Array<{ key: string; label: string; value: string | number }>
				/**
				 * 🚧 The owner's tie sides (ties on the graph, 2026-10-23,
				 * `SessionStateOwnerV1.ties`): each towards someone, its words,
				 * its numbers where the viewer may see them, the other side.
				 */
				ties?: import("@serene-pub/sdk").SessionStateTieV1[]
				/** 🚧 What the owner holds, zone by zone (RF fix 8; `SessionStateOwnerV1.zones`). */
				zones?: import("@serene-pub/sdk").SessionStateZoneV1[]
				/** 🚧 The rules' optional attributes this owner may carry or not (RF fix 8; `SessionStateOwnerV1.carries`). */
				carries?: { slotId: string; label: string; carries: boolean; mayChange: boolean }[]
				/**
				 * 🚧 The owner's face (PLAN-sheet §12, `SessionStateOwnerV1.face`):
				 * a cast member's card avatar, a player seat's seat portrait
				 * (`session_personas.portrait_media_id`, else its card's
				 * avatar); null for the world, a place, or an owner with none.
				 * `mediaRef` is the file's id as text — what `set-owner-face`
				 * takes back.
				 */
				face?: { src: string; mediaRef: string | null } | null
				/**
				 * The configuration in force for this owner, per slot — what a
				 * bar's bounds and a chip's options are read from. Only the
				 * slots this owner may carry appear. 🚧 `lock` (`none` ·
				 * `people` · `all`, PLAN-sheet §10) is one universal key here.
				 */
				configs: Record<string, Record<string, unknown>>
				/**
				 * 🚧 The slots the caller's hand may not set, each with the sentence that says why
				 * (`SessionStateOwnerV1.handLocked`; plan §25 B). Only present when non-empty.
				 */
				handLocked?: Record<string, string>
				/**
				 * 🚧 Each repertoire this owner's list stats hold, by address:
				 * its name and piece shape (`SessionStateOwnerV1.repertoires`).
				 */
				repertoires?: Record<string, { label: string; piece: import("@serene-pub/sdk").FieldDecl }>
			}

			/**
			 * One anchored row, as the transcript ledger reads it.
			 *
			 * The rows, not the resolved answer: resolution says what a stat is
			 * NOW, and a ledger is about what one message changed. Names ride
			 * along so a line needs no second lookup per row.
			 */
			interface LedgerRow {
				id: number
				/**
				 * `value` since phase 3b (items are the `inventory` stat's
				 * rows). 🚧 `clock` — a move of the session's story clock
				 * (live scenes §15 G5): `clock` carries it, on the world.
				 */
				kind: "value" | "clock" | "library"
				messageId: number | null
				ownerKey: string
				ownerLabel: string
				updatedBy: string
				createdAt: string
				/** 🚧 `library` rows: what was made or changed, and its name. */
				library?: {
					/* ⏳ `attach-lorebook` is an op 0.6 never writes; `ledgerLines` still reads old rows that carry it, so it stays. */
					op:
						| "create-character"
						| "update-character"
						| "create-lorebook"
						| "attach-lorebook"
					label: string
					/** 🚧 Nothing was made, and why (the person's library write mode is Off). */
					skipped?: string
				}
				/** Value rows. */
				slotId?: string
				slotLabel?: string
				/**
				 * An array for a `list` slot, one thing for every other type
				 * (the SDK's `SlotValue`). Referenced rather than spelled out
				 * so the wire cannot come to disagree with what a write is
				 * checked against.
				 */
				value?: import("@serene-pub/sdk").SlotValue
				/**
				 * 🚧 Clock rows: the step, why it moved, where the clock
				 * stood and now stands (spelled through the book's calendar
				 * as it reads now), or why it did not move (`skipped`).
				 */
				clock?: LedgerClockMove
				/** 🚧 A bounded number's maximum this session configured for the owner (Q3-1). */
				max?: number
			}

			/** 🚧 One clock move, as a ledger row carries it (live scenes §15 G5). */
			interface LedgerClockMove {
				by: number
				unit: string
				/** `action` · `keeper` · `tick`; null when the row predates the word. */
				cause: "action" | "keeper" | "tick" | null
				fromLabel: string | null
				toLabel: string | null
				/**
				 * 🚧 The same two readings as parts, named through the
				 * calendar — what a widget copy's `timeFormat` spells.
				 * Additive: absent from a host that predates them.
				 */
				from?: import("@serene-pub/core-catalog/session-state").StoryTimeParts | null
				to?: import("@serene-pub/core-catalog/session-state").StoryTimeParts | null
				/** The sentence a skipped move left; null when the clock moved. */
				skipped: string | null
				/** Why it was skipped; absent from a host that predates it (read through `clockSkipKindOf`). */
				reason?: "no-clock" | "refused" | null
			}

			/** What one slot read before this session first touched it. */
			interface LedgerBaseline {
				ownerKey: string
				slotId: string
				value: import("@serene-pub/sdk").SlotValue
			}

			namespace Get {
				interface Params {
					sessionId: number
					/**
					 * 🚧 The AI character seats the caller asks to read the holder-only
					 * values of (`seated-member:<memberId>`), replacing this connection's
					 * set for the session. Present (even `[]`) replaces; absent leaves it.
					 * Refs for seats the caller did not seat are dropped.
					 */
					showHiddenStats?: string[]
				}
				interface Response {
					sessionId: number
					state: ResolvedState
					/**
					 * Every slot this install declares, and every owner this
					 * session's values can belong to. Additive to the resolved
					 * state rather than folded into it: `state` is the shape a
					 * TEMPLATE reads, and a template author may never see which
					 * layer a number came from or what it is configured as.
					 */
					slots: SlotDescriptor[]
					owners: StateOwnerRow[]
					/** 🚧 The table keeps no numbers (Q2-3, ★3): a ruleset of words. */
					wordsOnly?: true
					/**
					 * 🚧 The people the session's story has met (Q3-5): its own
					 * notes' `core:entry/character-lore` entries, entry order.
					 */
					metPeople?: { entryId: number; name: string }[]
					/** 🚧 The session's story clock in words (RF fix 8): the world's _when_. */
					storyTime?: string
				}
				/**
				 * A read refused. `sessionId` is the session the read named,
				 * when it named one: a late refusal can arrive after the tab
				 * has moved to another session, which then ignores it.
				 */
				interface ErrorResponse {
					error: string
					sessionId?: number
				}
			}

			/**
			 * 🚧 `state:setOwnerFace` (PLAN-sheet §12): set or clear a player
			 * seat's portrait (`session_personas.portrait_media_id`) — the
			 * `set-owner-face` widget request's door. Its own seat's player,
			 * or the session's owner for anyone. The new face arrives on the
			 * next state read (`state:changed` follows).
			 */
			namespace SetOwnerFace {
				interface Params {
					sessionId: number
					owner: {
						kind:
							| "session"
							| "session_cast"
							| "seated_member"
							| "player_seat"
							| "session_location"
						id: number
					}
					/** A file's id (or uuid); null clears it. */
					mediaRef: string | null
					/** The ask's own token, echoed on its reply and its refusal. */
					request?: string
				}
				interface Response {
					sessionId?: number
					request?: string
					playerSeatId?: number
					portraitMediaId?: number | null
					error?: string
				}
			}

			namespace Set {
				interface Params {
					sessionId: number
					owner: Owner
					slotId: string
					/**
					 * `null` clears this layer, so the read inherits again. A
					 * list is written whole, its items in order — words and
					 * lore references (`{ entryId }`).
					 */
					value: import("@serene-pub/sdk").SlotValue
					/**
					 * The writer's own id for this write, echoed unchanged on
					 * its reply (every tab of the user) and its refusal (the
					 * tab that asked), in no promised order, so the writer
					 * settles the one write the id names and nothing else.
					 */
					requestId?: string
					/**
					 * 🚧 One line the table hears when the write lands
					 * (`set-attribute-value`'s `say`, 2026-10-18: Give to…),
					 * written on the session's table channel when its genre
					 * keeps one.
					 */
					say?: string
				}
				interface Response {
					sessionId: number
					/**
					 * The state after the write. Absent when the write landed
					 * but re-reading it failed: the write is still answered,
					 * never refused, and `state:changed` follows so every tab
					 * reads it afresh.
					 */
					state?: ResolvedState
					/** The write's `requestId`, when it sent one. */
					requestId?: string
				}
				/** A write refused: the sentence, with the write's `requestId` and session when it named them. */
				interface ErrorResponse {
					error: string
					requestId?: string
					sessionId?: number
				}
			}

			namespace Proposals {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					proposals: ProposalRow[]
				}
			}

			/**
			 * 🚧 What a session tracks and where each attribute came from
			 * (ruled 2026-09-25): the genre's baseline, its world's
			 * attributes, its own — and whether anything beyond the baseline
			 * may come in at all.
			 */
			namespace Attributes {
				interface Params {
					sessionId: number
				}
				/**
				 * 🚧 What the session's rules bring (RF fix 8, owner ruling
				 * 2026-10-23): attributes are the rules' alone — a genre brings
				 * none and a session adds none — so this is who carries each of
				 * their optional ones. `declaresAttributes` false: the rules
				 * declare none (Freeform, From scratch), said in words.
				 */
				interface Response {
					sessionId: number
					/** 🚧 The session's rules declare at least one attribute. */
					declaresAttributes: boolean
					/** The caller is the session's owner. */
					canEdit: boolean
					/** 🚧 The rulesets the session plays (primary, then add-ons). */
					rulesets?: string[]
					/**
					 * 🚧 Who carries each of the rules' OPTIONAL attributes
					 * (attribute carries, RF fix 2 item 3; RF fix 8: one the
					 * rules require is no one's to switch, so not listed).
					 * Absent when the rules have none.
					 */
					carries?: CarryRow[]
				}
				/** 🚧 One of the rules' attributes, and each holder's switch for it. */
				interface CarryRow {
					slotId: string
					label: string
					/** Every holder carries it: no switch turns it off. */
					required: boolean
					holders: CarryHolder[]
				}
				interface CarryHolder {
					owner: {
						kind:
							| "session"
							| "session_cast"
							| "seated_member"
							| "player_seat"
							| "session_location"
						id: number
					}
					name: string
					carries: boolean
					/** The caller may switch it: whoever plays the holder, or the session's owner. */
					mayChange: boolean
				}
			}
			/**
			 * 🚧 Switch whether one holder carries one of the rules'
			 * attributes (attribute carries, RF fix 2 item 3). Off, it is not
			 * shown, read or written for them, and what it held is kept for
			 * when they carry it again. Whoever plays the holder, or the
			 * session's owner; the world and places, the owner alone. An
			 * attribute the rules require is never switched off.
			 */
			namespace SetCarry {
				interface Params {
					sessionId: number
					owner: {
						kind:
							| "session"
							| "session_cast"
							| "seated_member"
							| "player_seat"
							| "session_location"
						id: number
					}
					slotId: string
					carries: boolean
					/** 🚧 The ask's own token (RF fix 8: the sheet's `set-attribute-carry`), echoed on its reply and its refusal. */
					request?: string
				}
				type Response = Attributes.Response & { request?: string }
			}
			/**
			 * 🚧 Change what a session tracks: switch its world attributes on
			 * or off, and pick slots — `enabled: false` drops one, `true`
			 * adds one, `null` returns it to the default. The session's owner
			 * only, and only when its genre allows custom attributes.
			 */
			/** ⏳ Retired (RF fix 8): a session adds no attributes — refused in words, always. */
			namespace SetAttributePicks {
				interface Params {
					sessionId: number
					worldAttributes?: boolean
					picks?: { slotId: string; enabled: boolean | null }[]
				}
				type Response = Attributes.Response
			}
			/**
			 * The session's anchored rows, oldest first — what the transcript
			 * hangs under the message that changed something.
			 *
			 * A read of its own because the resolved state cannot answer it:
			 * `state:get` returns what every stat is now, and a ledger is the
			 * question "what did THIS message change", which only the rows and
			 * their anchors can answer.
			 */
			namespace Ledger {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
					rows: LedgerRow[]
					/**
					 * What each changed slot read before the session touched
					 * it, so the first line of a run reads `hp 20 → 14` rather
					 * than losing its left-hand side.
					 */
					baselines: LedgerBaseline[]
					/**
					 * 🚧 The session keeps no numbers (the `prose` rigour,
					 * 2026-10-18): a number's line reads in words — `Health
					 * falls`, never `Health 10 → 8`. Absent: numbers shown.
					 */
					words?: boolean
				}
			}

			/**
			 * 🚧 _Give to…_ (PLAN-dc-after-walk2 Q0-4, owner ruling ★4): `count`
			 * (absent: one) of the piece at `index` of `from`'s `slotId` list to
			 * `to`. Given at once when the caller may write both sheets; else
			 * offered to a player's seat — a pending change its player accepts
			 * or declines, and the giver may withdraw (`state:decide`).
			 */
			namespace GivePiece {
				interface Params {
					sessionId: number
					from: Owner
					to: Owner
					slotId: string
					index: number
					count?: number
					/** The ask's own token, echoed on its reply and its refusal. */
					request?: string
				}
				interface Response {
					sessionId?: number
					request?: string
					given?: "direct" | "offered"
					error?: string
				}
			}

			/**
			 * 🚧 `state:showTieSide` (ties on the graph, screen 2): show or
			 * hide one tie side's numbers to others — its `exposed` flag.
			 * The holder's, or the session owner's; refused otherwise.
			 */
			namespace ShowTieSide {
				interface Params {
					sessionId: number
					owner: Owner
					entryType: string
					towards: string
					shown: boolean
					/** The ask's own token, echoed on its reply and its refusal. */
					request?: string
				}
				interface Response {
					sessionId?: number
					request?: string
					shown?: boolean
					error?: string
				}
			}

			namespace Decide {
				interface Params {
					proposalId: number
					accept: boolean
				}
				interface Response {
					sessionId: number
					proposalId: number
					/** `superseded` (U5f): the accept applied nothing — the slot moved since the proposal's base. */
					status: "accepted" | "rejected" | "superseded"
					/** `superseded` only: what moved, by name. */
					movedSlots?: string[]
					proposals: ProposalRow[]
					state: ResolvedState
				}
			}

			/**
			 * Attach a slot to an owner, or change what attaching decided.
			 *
			 * Deviations only: `config` is what this owner changes — `{ max: 40 }`
			 * — never the resolved whole.
			 */
			namespace Configure {
				interface Params {
					sessionId: number
					owner: Owner
					slotId: string
					config: Record<string, unknown>
				}
				interface Response {
					sessionId: number
					state: ResolvedState
				}
			}

			/**
			 * Something changed. Broadcast to every participant after every
			 * write, carrying no payload but the session — a surface re-reads
			 * rather than patching, which is the same posture `widgetStyles`
			 * takes and for the same reason: there is exactly one resolution
			 * and the client must not own a second one.
			 */
			namespace Changed {
				interface Params {
					sessionId: number
				}
				interface Response {
					sessionId: number
				}
			}

			// ── Attributes build (U2) ───────────────────────────────────
			//
			// Appended rather than folded into the shapes above: `ResolvedState`
			// is deliberately a SUBSET of what the resolver returns — the wire
			// says what a template may read, and a template author may never
			// see which layer a number came from. What is added here is the
			// vocabulary a *surface* needs beside the values.

			/**
			 * One cast member as `state.cast` holds them: their values, plus
			 * the three facts that say who they are (R17).
			 *
			 * The same objects are reachable two ways — `state.cast[slug]` and
			 * `state.cast.byId[characterId]` — and a client must not build a
			 * second index over them: the slugs are derived from the ids by the
			 * resolver, and deriving them again is where the two start to
			 * disagree about a name with an apostrophe in it.
			 */
			interface CastEntry {
				id: number
				key: string
				name: string
				/** Switched on in the cast list; every seated member is listed. */
				enabled: boolean
				[slot: string]: unknown
			}

			/**
			 * The roles, a **sibling** of the cast and never inside it (R16).
			 *
			 * An absent role is an absent KEY, not a null: "nobody has spoken
			 * yet" and "the speaker is nothing" are different sentences and a
			 * surface has to be able to tell them apart. There is deliberately
			 * no `narrator` — an envoy is not a character and carries no state
			 * — and no `addressed`, which nothing derives without a model.
			 */
			interface WhoKeys {
				speaker?: CastEntry
				last?: CastEntry
				previous?: CastEntry
				user?: CastEntry
				owner?: CastEntry
				next?: CastEntry
				/** Seated, active cast in position order. Always present, possibly empty. */
				active: CastEntry[]
			}

			/** An attribute sheet, as a surface offers or draws one (R6). */
			interface SheetRow {
				sheetId: string
				label: string
				description?: string
				/** `stored` is authored here; `code`/`plugin` arrive with a package. */
				origin: "stored" | "code" | "plugin"
				/** Offered nowhere new, kept everywhere it already is. */
				retired?: boolean
				/** The slots it gathers, in order — the order is content. */
				slots: {
					slotId: string
					required?: boolean
					default?: import("@serene-pub/sdk").SlotValue
					config?: Record<string, unknown>
				}[]
			}

			/** Which sheets one owner has, in the order they are drawn in. */
			interface OwnerSheetRow {
				owner: Owner
				/** Required for `session`/`session_cast`, absent for the template layers. */
				sessionId?: number
				sheetId: string
				position: number
			}

			/**
			 * An authored declaration as the editor lists one, and as a panel
			 * greys one whose package is gone (R4).
			 */
			interface DeclarationRow {
				slotId: string
				origin: "stored" | "code" | "plugin"
				/** The account the row belongs to; null for core's and a package's. */
				userId: number | null
				retired: boolean
				/** When this build last saw the declaration. */
				lastSeenAt: string
				/** The SDK's `AttributeSlotProps`, verbatim. */
				props: Record<string, unknown>
			}

			/** One rule, and what it did — what the ledger's "why" reads. */
			interface RuleFiring {
				slotId: string
				/** `world`, or the cast slug it ran against. */
				ownerKey: string
				rule: {
					when?: string
					set?: string
					add?: string
					remove?: string
				}
				result: "fired" | "skipped" | "refused"
				reason?: string
			}

			/**
			 * What one trip through the gate did (R11).
			 *
			 * A refusal is a **result** and not an error: the other changes in
			 * the set were still legitimate, and a surface has to be able to
			 * show "four landed, one was refused and here is the sentence".
			 */
			interface GateOutcome {
				applied: number[]
				proposed: number[]
				refused: { reason: string }[]
				rulesFired: RuleFiring[]
				/** Set when a turn's rules went past the budget. Never a refusal. */
				budgetWarning?: string
			}

			/** What a hard delete would take with it — shown BEFORE anything is (R3). */
			interface SlotFootprint {
				characters: number
				worlds: number
				values: number
			}
		}

		/**
		 * 🚧 `lorebookState:*` — the stats a lorebook itself holds, read and
		 * written with no session (plan places-graph L4, 2026-09-29). Only a
		 * place's, for now: the place editor's **Stats** section, where an
		 * author puts the key in the crypt before play. What a session
		 * inherits (`state:*` reads the same rows under its own layer).
		 * Owner-only, like every `entries:*` verb; scoped by `lorebookId`.
		 */
		namespace LorebookState {
			/** 🚧 A place (a `core:entry/location` entry, by id) — the one owner so far. */
			interface Owner {
				kind: "location"
				id: number
			}

			/** A story date the editor reads at; null is now. */
			interface Moment {
				year: number
				month: number | null
				day: number | null
			}

			namespace Get {
				interface Params {
					lorebookId: number
					owner: Owner
					/** The line being read; null is main. */
					branchId: number | null
					/** The moment being read; null is now. */
					moment: Moment | null
					/** Echoed on the reply and the refusal, so a tab settles its own read. */
					requestId?: string
				}
				interface Response {
					lorebookId: number
					owner: Owner
					branchId: number | null
					moment: Moment | null
					/** What the place's Stats section offers: the inventory, then the place stats the book records. */
					slots: State.SlotDescriptor[]
					/** The book's value per slot id, present only when set. Lore references carry their `name`. */
					values: Record<string, import("@serene-pub/sdk").SlotValue>
					/** The configuration in force for this place, per slot id: a list's limits, a number's bounds. */
					configs: Record<string, Record<string, unknown>>
					/**
					 * Per slot id, the story date the value in force holds from —
					 * present only when that value is dated. A change made here
					 * keeps it, unless `writeDatedBy` names a date of its own.
					 */
					heldSince: Record<string, Moment>
					/**
					 * The history entry on the line dated exactly the moment being
					 * read, which dates every change made here; null at now, or
					 * when nothing is dated then.
					 */
					writeDatedBy: {
						historyEntryId: number
						date: Moment
					} | null
					requestId?: string
				}
				interface ErrorResponse {
					error: string
					lorebookId?: number
					requestId?: string
				}
			}

			namespace Set {
				interface Params extends Get.Params {
					slotId: string
					/** A list is written whole, its items in order. `null` clears the book's value. */
					value: import("@serene-pub/sdk").SlotValue
					/**
					 * The book's value the change was made from, as read (null:
					 * not set). Refused when the value at the reading has moved
					 * since, so a stale list never lands over a newer one.
					 * The server dates the write itself (`writeDatedBy`, else
					 * the value's own `heldSince`).
					 */
					readValue?: import("@serene-pub/sdk").SlotValue
				}
				/** The place's stats after the write, read as `get` reads them. */
				type Response = Get.Response
				type ErrorResponse = Get.ErrorResponse
			}
		}

		/**
		 * 🚧 `entryKnowledge:*` — who knows which entry of a lorebook: the
		 * **not common knowledge** mark and the hand **knowledge ties**, read
		 * as `lorebooks/entryKnowledge.ts` judges them and written through its
		 * writers. The lorebook row's owner only (`book.userId`): a session
		 * member, a share recipient and an administrator read nothing. Every
		 * reply and refusal carries `lorebookId`; scoped by it.
		 */
		namespace EntryKnowledge {
			/** A story date the workspace reads at; null is now. */
			type Moment = LorebookState.Moment

			/** The hand switch: a hand tie's kind, or none. */
			type Hand = "knows" | "kept_from"

			/** The tie that wins for one member and one entry, as the judgement picks it. */
			interface Winner {
				tieId: number
				/** Null: an ordinary relationship, which counts as knowing. */
				kind: "was_told" | "knows" | "has_been_there" | "kept_from" | null
				/** The relationship's own word (`relationship_type`); a knowledge tie repeats its kind. */
				relationshipType: string
				/** Written by hand: a `knows` or `kept_from` tie, undated and on every line. */
				hand: boolean
				/** Its history entry's date; null is undated. */
				date: Moment | null
			}

			/** One member and one entry, judged at the reading. */
			interface Row {
				castMemberId: number
				/** The member's shown name. */
				name: string
				entryId: number
				/** What `judgeEntryKnowledge` decides at the reading (a place's standing exception aside). */
				known: boolean
				/** The winning tie; null when no tie reads (common knowledge, or not known when marked). */
				winner: Winner | null
				/** What the hand switch shows: the kind of the member's hand tie that wins for the entry (the nearer, then the newest id); null with none. */
				hand: Hand | null
				/** The tie that would win if no hand tie stood; present only when a hand tie wins and another tie reads for the pair, else null. */
				overruled: Winner | null
				/** The entry is a place: the place a member stands in counts as known, even against *kept from*. */
				placeEntry: boolean
			}

			namespace List {
				interface Params {
					lorebookId: number
					/** Rows for every cast member of the book, for this entry. */
					entryId?: number
					/** Rows for this member: every marked entry, and every entry it has a tie to. With `entryId`, the one pair. */
					castMemberId?: number
					/** The line being read; null is main. */
					branchId: number | null
					/** The moment being read; null is now. */
					moment: Moment | null
					requestId?: string
				}
				interface Response {
					lorebookId: number
					entryId?: number
					castMemberId?: number
					branchId: number | null
					moment: Moment | null
					/** Every entry of the book marked not common knowledge. */
					markedEntryIds: number[]
					/** Empty when neither `entryId` nor `castMemberId` was asked. */
					rows: Row[]
					requestId?: string
				}
				interface ErrorResponse {
					error: string
					lorebookId?: number
					requestId?: string
				}
			}

			namespace SetCommonKnowledge {
				interface Params {
					lorebookId: number
					/** One entry or many: one transaction, one reply. */
					entryIds: number[]
					notCommonKnowledge: boolean
					requestId?: string
				}
				interface Response {
					lorebookId: number
					entryIds: number[]
					notCommonKnowledge: boolean
					/** Every entry of the book marked not common knowledge, after the write. */
					markedEntryIds: number[]
					requestId?: string
				}
				type ErrorResponse = List.ErrorResponse
			}

			namespace SetTie {
				interface Params {
					lorebookId: number
					castMemberId: number
					entryId: number
					/** The new hand tie; null ends the member's hand ties for the entry. */
					hand: Hand | null
					/** The reading the reply's row is judged at. */
					branchId: number | null
					moment: Moment | null
					requestId?: string
				}
				interface Response {
					lorebookId: number
					castMemberId: number
					entryId: number
					branchId: number | null
					moment: Moment | null
					/** The pair after the write, judged at the reading. */
					row: Row
					requestId?: string
				}
				type ErrorResponse = List.ErrorResponse
			}
		}

		/**
		 * 🚧 `cardState:*` — a character card's own stats (the **dowry**: its
		 * sheets, starting values and limits), read and written with no
		 * session (plans/DESIGN-card-strokes-and-dowry-2026-10-11 §B.4, the
		 * character form's **Stats** tab), and the authoring of a stored slot
		 * or sheet from there. The card's owner only — anyone else reads the
		 * card as missing. `get`/`set`/`setSheets`/`changed` are scoped by
		 * `characterId`; the four declaration verbs are bare.
		 */
		namespace CardState {
			/** Where a declaration came from: authored here, core's code, or an extension's. */
			type Origin = "stored" | "code" | "plugin"

			/** A sheet the Stats tab may pick: one with a slot a character carries. */
			interface AvailableSheet {
				id: string
				label: string
				description?: string
				origin: Origin
				/** Retired: shown greyed where it is already picked, offered nowhere new. */
				retired: boolean
				/** Its slots, in order — only those that land on a character. */
				slotIds: string[]
				/** The caller authored it (or is an administrator), so `updateSheet` will take it. */
				editable: boolean
			}

			/** A slot the Stats tab may add loose, or a sheet may gather. */
			interface AvailableSlot {
				id: string
				label: string
				description?: string
				type: State.SlotDescriptor["type"]
				origin: Origin
				retired: boolean
				appliesTo: ("cast" | "world" | "location")[]
				/** The caller authored it (or is an administrator), so `updateSlot` will take it. */
				editable: boolean
			}

			namespace Get {
				interface Params {
					characterId: number
					/** Echoed on the reply and the refusal, so a tab settles its own read. */
					requestId?: string
				}
				interface Response {
					characterId: number
					/** The card's sheets (`owner_sheets`), in order. */
					sheets: string[]
					/**
					 * What the card carries: its sheets' character slots in
					 * order, then every loose slot it holds a value or limits
					 * for. `sheetId` names the sheet that first named a slot;
					 * absent, the slot is loose.
					 */
					vocabulary: State.SlotDescriptor[]
					/** The card's own value per slot id, present only when set. */
					values: Record<string, import("@serene-pub/sdk").SlotValue>
					/** The limits in force on the card, per vocabulary slot: the declaration's with the card's over them. */
					configs: Record<string, Record<string, unknown>>
					/** The card's own deviations, per slot id, present only when it has some. */
					ownConfigs: Record<string, Record<string, unknown>>
					/**
					 * What a read falls back to per vocabulary slot when the
					 * card holds no value: the naming sheet entry's default,
					 * else the declaration's. Present only when there is one.
					 */
					defaults: Record<string, import("@serene-pub/sdk").SlotValue>
					/** The registry a character may carry, retired entries flagged rather than hidden. */
					available: {
						sheets: AvailableSheet[]
						slots: AvailableSlot[]
					}
					requestId?: string
				}
				interface ErrorResponse {
					error: string
					characterId?: number
					requestId?: string
				}
			}

			/**
			 * One change to the card's layer. `value` and `config` may come
			 * together (the limits land first, so the value is judged against
			 * them); at least one must. `value: null` clears the card's value,
			 * `config: null` clears the card's limits.
			 */
			interface Change {
				slotId: string
				value?: import("@serene-pub/sdk").SlotValue
				config?: Record<string, unknown> | null
			}

			namespace Set {
				interface Params {
					characterId: number
					/** Applied all together, or not at all. */
					changes: Change[]
					requestId?: string
				}
				/** The card's stats after the write, read as `get` reads them. */
				type Response = Get.Response
				type ErrorResponse = Get.ErrorResponse
			}

			namespace SetSheets {
				interface Params {
					characterId: number
					/** The card's whole set of sheets, in order; `[]` removes them all. */
					sheetIds: string[]
					requestId?: string
				}
				type Response = Get.Response
				type ErrorResponse = Get.ErrorResponse
			}

			/** Pushed to the owner's tabs after the card's layer moved; re-read with `get`. */
			namespace Changed {
				interface Response {
					characterId: number
				}
			}

			namespace DeclareSlot {
				interface Params {
					/** The name the id is made from (`<username>:slot/<name>@1`), frozen at creation. */
					name: string
					props: import("@serene-pub/sdk").AttributeSlotProps
					requestId?: string
				}
				type Response = AvailableSlot & { requestId?: string }
				interface ErrorResponse {
					error: string
					requestId?: string
				}
			}

			namespace UpdateSlot {
				interface Params {
					id: string
					props: import("@serene-pub/sdk").AttributeSlotProps
					requestId?: string
				}
				type Response = AvailableSlot & { requestId?: string }
				type ErrorResponse = DeclareSlot.ErrorResponse
			}

			namespace DeclareSheet {
				interface Params {
					/** The name the id is made from (`<username>:sheet/<name>@1`), frozen at creation. */
					name: string
					props: import("@serene-pub/sdk").AttributeSheetProps
					requestId?: string
				}
				type Response = AvailableSheet & { requestId?: string }
				type ErrorResponse = DeclareSlot.ErrorResponse
			}

			namespace UpdateSheet {
				interface Params {
					id: string
					props: import("@serene-pub/sdk").AttributeSheetProps
					requestId?: string
				}
				type Response = AvailableSheet & { requestId?: string }
				type ErrorResponse = DeclareSlot.ErrorResponse
			}
		}

		/** 🚧 The voicebank (speech build seam S4). Admin-gated except `pickable`. */
		namespace Voicebank {
			type View = import("$lib/shared/speech/voicebank").VoicebankVoiceView
			type Input = import("$lib/shared/speech/voicebank").VoicebankVoiceInput

			namespace List {
				type Params = Record<string, never>
				interface Response {
					voices: View[]
					/** The default speaking loadout's model (a new voice starts on its loadout); null when unfilled. */
					pairModelId: number | null
					/** 🚧 The `text->audio` loadouts a voice may speak through (the entry form's Loadout picker). */
					loadouts: import("$lib/shared/speech/voicebank").VoicebankLoadoutOption[]
				}
			}
			namespace Create {
				interface Params {
					voice: Input
				}
				interface Response {
					voice: View
				}
			}
			namespace Update {
				interface Params {
					id: number
					voice: Partial<Input>
				}
				interface Response {
					voice: View
				}
			}
			namespace Delete {
				interface Params {
					id: number
				}
				interface Response {
					id: number
				}
			}
			namespace Pickable {
				type Params = Record<string, never>
				interface Response {
					voices: import("$lib/shared/speech/voicebank").VoicebankPickableVoice[]
					/**
					 * 🚧 The DEFAULT speaking loadout's model's controls the voice
					 * try-out needs (`designsVoice`: the seed picks the person;
					 * `instruction`: an inflection can be tried). Null when no
					 * model speaks yet. Each voice's own: `voices[].controls`.
					 */
					controls?: Pick<
						import("$lib/shared/connectionAdapters/speechFacts").SpeechControls,
						"designsVoice" | "instruction"
					> | null
				}
			}
			/**
			 * 🚧 The **voice try-out** (`server/speech/preview.ts` `previewVoice`):
			 * one short line spoken on the speaking pair with the overrides
			 * given, returned inline, stored nowhere. Any signed-in person; a
			 * non-administrator may send only `text`, `description`,
			 * `language`, `settings.seed` and `inflection` (A1: members do not
			 * pick voices — their try uses the pub's default voice). One try in
			 * flight per person; 60 s ceiling. Refusals answer
			 * `voicebank:preview:error` with the `requestId` echoed.
			 */
			namespace Preview {
				interface Params {
					/** Echoed on the reply and the refusal, so the asking control claims its own. */
					requestId: string
					/** The line; blank speaks `VOICE_TRYOUT_SAMPLE_LINE`. At most `VOICE_TRYOUT_TEXT_MAX` characters. */
					text?: string
					/** Admins: a voicebank entry by slug (as a card's timbre names one). */
					voice?: string | null
					/** Admins: a service voice id on the speaking model, unsaved (the voicebank form's draft). */
					voiceId?: string
					/**
					 * 🚧 Admins: the loadout an unsaved voicebank draft speaks
					 * through. Absent: the resolved voice's loadout, else the
					 * speaking loadout.
					 */
					loadoutId?: number | null
					/** The timbre description to try with (the direction, where the model takes prose). */
					description?: string | null
					/** ISO 639-1; blank: the chain's. */
					language?: string | null
					/** The settings to try with; a non-administrator's are reduced to `seed`. */
					settings?: import("$lib/shared/speech/voicebank").VoicebankSettings
					/** An `INFLECTION_LABELS` label; sent only where the model takes prose and does not design its voice. */
					inflection?: string | null
				}
				interface Response {
					requestId: string
					/** The clip's media type (`audio/wav`, `audio/mpeg`…). */
					mime: string
					/** The clip, base64. */
					bytes: string
					durationMs?: number
					/** The voice and model the service says it spoke with. */
					spokenAs: { voice: string; model: string } | null
					/** The seed sent, when one was (a designing model's derived seed included). */
					seed?: number
					/** Request keys the service honoured / could not. */
					applied: string[]
					ignored: string[]
					/** Things worth knowing that are not failures ("inflection not sent: …"). */
					notes: string[]
				}
				interface ErrorResponse {
					error: string
					requestId?: string
				}
			}
		}

		/** 🚧 The Characters view's rows, one page at a time (plan §34.4); answered to the asking socket only. */
		namespace Characters {
			namespace Page {
				interface Params {
					/** The `nextCursor` of the page before; absent for the first page. */
					cursor?: string | null
					/** Rows wanted; clamped to 1…100, 50 when absent. */
					limit?: number
					filters?: import("$lib/shared/characters/characterRows").CharacterRowsFilters
					/** Echoed on the reply and on `characters:page:error`. */
					requestId: string
				}
				interface Response {
					rows: import("$lib/shared/characters/characterRows").CharacterRow[]
					/** Null when there are no more rows. */
					nextCursor: string | null
					requestId: string
				}
				interface ErrorResponse {
					error: string
					requestId?: string
				}
			}
		}

		export interface SyncDetails {
			syncSource: Partial<SelectUser> | null
			scenario: null | "character" | "session"
		}

		interface FileAcceptDetails {
			files: File[]
		}
	}
}

export {}
