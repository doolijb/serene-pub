/**
 * The typed socket facade — every event name the client may emit or listen
 * for, with its params and its response.
 *
 * ## Listening: the interest registry, and only it
 *
 * `src/lib/client/sockets/interest.svelte.ts` is the one listener path. It
 * keeps ONE raw listener per event however many views want it, hands each
 * caller a release, and tells the server which events are actually wanted
 * (**interest sync**) so a reply helper can skip the query behind an event
 * nobody is listening to. This facade therefore has no `on`/`off`/`once`:
 * phase 4 of the socket-interest plan retires them now that the last consumer
 * has moved, and with them the `off(event)` footgun that removed every
 * listener for an event across the whole app. `emit` stays — a
 * fire-and-forget command has no listener to declare.
 *
 * The one thing that is NOT interest is a catch-all: `onAny` names no event,
 * so it can declare nothing, and Layout's global error/success toasts read the
 * raw socket (`socketInstance`) directly rather than going through here.
 *
 * ## Emitting: the interest sync goes first
 *
 * `emit` flushes any pending interest sync before the packet leaves (plan
 * ruling 3), so a view may declare interest and ask for the data in the same
 * flush without the request overtaking the key its own reply needs. No call
 * site has to remember the ordering.
 *
 * Dependency direction: this module imports a VALUE from the registry, and the
 * registry imports only a TYPE (`SocketEventMap`) back — erased at build, so
 * there is no runtime cycle. Keep it that way: nothing here may be imported
 * into `interest.svelte.ts` as a value.
 */
import { flushInterestSync } from "./interest.svelte"
import { getSocket } from "./socketInstance"
import type {
	ImageProfileSchemaParams,
	ImageProfileSchemaResponse,
	ImageDrawingSheetParams,
	ImageDrawingSheetResponse,
	ImagesCancelParams,
	ImagesCancelResponse,
	ImagesGenerateParams,
	ImagesGenerateResponse
} from "$lib/shared/sockets/imageGen"
import type { RunProgress } from "$lib/shared/sockets/progress"
import type { InterestSyncParams } from "$lib/shared/sockets/interest"
import type {
	JumpSearchParams,
	JumpSearchResponse
} from "$lib/shared/sockets/jump"
import type {
	AttachmentsBeginParams,
	AttachmentsBeginResponse,
	AttachmentsChunkParams,
	AttachmentsChunkResponse,
	AttachmentsError,
	AttachmentsFinishParams,
	AttachmentsFinishResponse,
	AttachmentsListParams,
	AttachmentsListResponse,
	AttachmentsRemoveFromMessageParams,
	AttachmentsRemoveFromMessageResponse,
	AttachmentsRemoveParams,
	AttachmentsRemoveResponse,
	AttachmentsReadersParams,
	AttachmentsReadersResponse
} from "$lib/shared/sockets/attachments"
import type {
	NotificationsChanged,
	NotificationsIdsParams,
	NotificationsListParams,
	NotificationsListResponse,
	NotificationsViewingParams
} from "$lib/shared/sockets/notifications"
import type {
	ConversationsListParams,
	ConversationsListResponse,
	ConversationsOpenParams,
	ConversationsOpenResponse,
	ConversationsCreateParams,
	ConversationsCreateResponse,
	ConversationsSendParams,
	ConversationsSendResponse,
	ConversationsEditParams,
	ConversationsRemoveParams,
	ConversationsMessageResponse,
	ConversationsReadParams,
	ConversationsReadResponse,
	ConversationsRenameParams,
	ConversationsAddMembersParams,
	ConversationsRemoveMemberParams,
	ConversationsLeaveParams,
	ConversationsLeaveResponse,
	ConversationsMuteParams,
	ConversationsSummaryResponse,
	ConversationsPeopleParams,
	ConversationsPeopleResponse,
	ConversationsAttachableParams,
	ConversationsAttachableResponse,
	ConversationsPersonParams,
	ConversationsPersonResponse,
	ConversationsMessagePush,
	ConversationsChangedPush,
	CharactersShareParams,
	CharactersShareResponse,
	LorebooksShareParams,
	LorebooksShareResponse
} from "$lib/shared/sockets/conversations"

// Type mapping for socket events - this maps event names to their param/response types
export type SocketEventMap = {
	// Authentication events
	"auth:login": {
		params: Sockets.Auth.Login.Params
		response: Sockets.Auth.Login.Response
	}
	"auth:login:success": {
		params: Sockets.Auth.LoginSuccess.Params
		response: Sockets.Auth.LoginSuccess.Response
	}
	"auth:login:error": {
		params: Sockets.Auth.LoginError.Params
		response: Sockets.Auth.LoginError.Response
	}
	"auth:logout": {
		params: Sockets.Auth.Logout.Params
		response: Sockets.Auth.Logout.Response
	}
	"auth:logout:success": {
		params: Sockets.Auth.LogoutSuccess.Params
		response: Sockets.Auth.LogoutSuccess.Response
	}
	"auth:logout:error": {
		params: Sockets.Auth.LogoutError.Params
		response: Sockets.Auth.LogoutError.Response
	}

	// User events
	"users:get": {
		params: Sockets.Users.Get.Params
		response: Sockets.Users.Get.Response
	}
	"users:current": {
		params: Sockets.Users.Get.Params
		response: Sockets.Users.Get.Response
	}
	"users:setTheme": {
		params: Sockets.Users.SetTheme.Params
		response: Sockets.Users.SetTheme.Response
	}
	"users:current:setPassphrase": {
		params: Sockets.Users.SetPassphrase.Params
		response: Sockets.Users.SetPassphrase.Response
	}
	"users:current:hasPassphrase": {
		params: Sockets.Users.HasPassphrase.Params
		response: Sockets.Users.HasPassphrase.Response
	}
	"users:current:updateDisplayName": {
		params: Sockets.Users.UpdateDisplayName.Params
		response: Sockets.Users.UpdateDisplayName.Response
	}
	"users:current:setTimeZone": {
		params: Sockets.Users.SetTimeZone.Params
		response: Sockets.Users.SetTimeZone.Response
	}
	"users:current:setTimeZone:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"users:current:changePassphrase": {
		params: Sockets.Users.ChangePassphrase.Params
		response: Sockets.Users.ChangePassphrase.Response
	}
	"users:current:logout": {
		params: Sockets.Users.Logout.Params
		response: Sockets.Users.Logout.Response
	}
	"users:current:updateDisplayName:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"users:current:updateAvatar": {
		params: Sockets.Users.UpdateAvatar.Params
		response: Sockets.Users.UpdateAvatar.Response
	}
	"users:current:updateAvatar:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"users:current:changePassphrase:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"users:current:logout:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"users:list": {
		params: Sockets.Users.List.Params
		response: Sockets.Users.List.Response
	}
	"users:create": {
		params: Sockets.Users.Create.Params
		response: Sockets.Users.Create.Response
	}
	"users:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"users:update": {
		params: Sockets.Users.Update.Params
		response: Sockets.Users.Update.Response
	}
	"users:update:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"users:delete": {
		params: Sockets.Users.Delete.Params
		response: Sockets.Users.Delete.Response
	}
	"users:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Character events
	"characters:list": {
		params: Sockets.Characters.List.Params
		response: Sockets.Characters.List.Response
	}
	"characters:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:get": {
		params: Sockets.Characters.Get.Params
		response: Sockets.Characters.Get.Response
	}
	"characters:create": {
		params: Sockets.Characters.Create.Params
		response: Sockets.Characters.Create.Response
	}
	"characters:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:update": {
		params: Sockets.Characters.Update.Params
		response: Sockets.Characters.Update.Response
	}
	"characters:update:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:delete": {
		params: Sockets.Characters.Delete.Params
		response: Sockets.Characters.Delete.Response
	}
	"characters:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:importCard": {
		params: Sockets.Characters.ImportCard.Params
		response: Sockets.Characters.ImportCard.Response
	}
	"characters:importCard:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:importResolve": {
		params: Sockets.Characters.ImportResolve.Params
		response: Sockets.Characters.ImportResolve.Response
	}
	"characters:importResolve:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:exportCard": {
		params: Sockets.Characters.ExportCard.Params
		response: Sockets.Characters.ExportCard.Response
	}
	"characters:exportCard:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:searchLibrary": {
		params: Sockets.Characters.SearchLibrary.Params
		response: Sockets.Characters.SearchLibrary.Response
	}
	"characters:searchLibrary:error": {
		params: Sockets.SearchLibraryErrorResponse
		response: Sockets.SearchLibraryErrorResponse
	}
	"characters:importFromLibrary": {
		params: Sockets.Characters.ImportFromLibrary.Params
		response: Sockets.Characters.ImportFromLibrary.Response
	}
	"characters:importFromLibrary:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:listGallery": {
		params: Sockets.Characters.ListGallery.Params
		response: Sockets.Characters.ListGallery.Response
	}
	"characters:uploadGalleryImage": {
		params: Sockets.Characters.UploadGalleryImage.Params
		response: Sockets.Characters.UploadGalleryImage.Response
	}
	"characters:deleteGalleryImage": {
		params: Sockets.Characters.DeleteGalleryImage.Params
		response: Sockets.Characters.DeleteGalleryImage.Response
	}
	// Emitted by the gallery handlers' catch blocks; were missing from the map
	// (two consumers cast to any). Error events are never gated.
	"characters:listGallery:error": {
		params: Sockets.Characters.ListGallery.Params
		response: Sockets.ErrorResponse
	}
	"characters:uploadGalleryImage:error": {
		params: Sockets.Characters.UploadGalleryImage.Params
		response: Sockets.ErrorResponse
	}
	"characters:deleteGalleryImage:error": {
		params: Sockets.Characters.DeleteGalleryImage.Params
		response: Sockets.ErrorResponse
	}
	"characters:setAvatar": {
		params: Sockets.Characters.SetAvatar.Params
		response: Sockets.Characters.SetAvatar.Response
	}
	// Sprites (DESIGN-sprites §7). Replies are scoped on characterId; the
	// `:error` twins are never gated and carry characterId too.
	"characters:listSprites": {
		params: Sockets.Characters.ListSprites.Params
		response: Sockets.Characters.ListSprites.Response
	}
	"characters:listSprites:error": {
		params: Sockets.Characters.ListSprites.Params
		response: Sockets.ErrorResponse & {
			/** The card the request named; absent for a cast member's own. */
			characterId?: number
			/** 🚧 The cast member the request named; absent for a card's. */
			castMemberId?: number
		}
	}
	"characters:createSpriteSet": {
		params: Sockets.Characters.CreateSpriteSet.Params
		response: Sockets.Characters.CreateSpriteSet.Response
	}
	"characters:createSpriteSet:error": {
		params: Sockets.Characters.CreateSpriteSet.Params
		response: Sockets.ErrorResponse & {
			/** The card the request named; absent for a cast member's own. */
			characterId?: number
			/** 🚧 The cast member the request named; absent for a card's. */
			castMemberId?: number
		}
	}
	"characters:updateSpriteSet": {
		params: Sockets.Characters.UpdateSpriteSet.Params
		response: Sockets.Characters.UpdateSpriteSet.Response
	}
	"characters:updateSpriteSet:error": {
		params: Sockets.Characters.UpdateSpriteSet.Params
		response: Sockets.ErrorResponse & {
			/** The card the request named; absent for a cast member's own. */
			characterId?: number
			/** 🚧 The cast member the request named; absent for a card's. */
			castMemberId?: number
		}
	}
	"characters:deleteSpriteSet": {
		params: Sockets.Characters.DeleteSpriteSet.Params
		response: Sockets.Characters.DeleteSpriteSet.Response
	}
	"characters:deleteSpriteSet:error": {
		params: Sockets.Characters.DeleteSpriteSet.Params
		response: Sockets.ErrorResponse & {
			/** The card the request named; absent for a cast member's own. */
			characterId?: number
			/** 🚧 The cast member the request named; absent for a card's. */
			castMemberId?: number
		}
	}
	"characters:uploadSprite": {
		params: Sockets.Characters.UploadSprite.Params
		response: Sockets.Characters.UploadSprite.Response
	}
	"characters:uploadSprite:error": {
		params: Sockets.Characters.UploadSprite.Params
		response: Sockets.ErrorResponse & {
			/** The card the request named; absent for a cast member's own. */
			characterId?: number
			/** 🚧 The cast member the request named; absent for a card's. */
			castMemberId?: number
		}
	}
	"characters:addStandardSprites": {
		params: Sockets.Characters.AddStandardSprites.Params
		response: Sockets.Characters.AddStandardSprites.Response
	}
	"characters:addStandardSprites:error": {
		params: Sockets.Characters.AddStandardSprites.Params
		response: Sockets.ErrorResponse & {
			/** The card the request named; absent for a cast member's own. */
			characterId?: number
			/** 🚧 The cast member the request named; absent for a card's. */
			castMemberId?: number
		}
	}
	"characters:updateSprite": {
		params: Sockets.Characters.UpdateSprite.Params
		response: Sockets.Characters.UpdateSprite.Response
	}
	"characters:updateSprite:error": {
		params: Sockets.Characters.UpdateSprite.Params
		response: Sockets.ErrorResponse & {
			/** The card the request named; absent for a cast member's own. */
			characterId?: number
			/** 🚧 The cast member the request named; absent for a card's. */
			castMemberId?: number
		}
	}
	"characters:deleteSprite": {
		params: Sockets.Characters.DeleteSprite.Params
		response: Sockets.Characters.DeleteSprite.Response
	}
	"characters:deleteSprite:error": {
		params: Sockets.Characters.DeleteSprite.Params
		response: Sockets.ErrorResponse & {
			/** The card the request named; absent for a cast member's own. */
			characterId?: number
			/** 🚧 The cast member the request named; absent for a card's. */
			castMemberId?: number
		}
	}
	"characters:reorderSprites": {
		params: Sockets.Characters.ReorderSprites.Params
		response: Sockets.Characters.ReorderSprites.Response
	}
	"characters:reorderSprites:error": {
		params: Sockets.Characters.ReorderSprites.Params
		response: Sockets.ErrorResponse & {
			/** The card the request named; absent for a cast member's own. */
			characterId?: number
			/** 🚧 The cast member the request named; absent for a card's. */
			castMemberId?: number
		}
	}
	"characters:countStrokeTokens": {
		params: Sockets.Characters.CountStrokeTokens.Params
		response: Sockets.Characters.CountStrokeTokens.Response
	}
	"characters:countStrokeTokens:error": {
		params: Sockets.Characters.CountStrokeTokens.Params
		response: Sockets.ErrorResponse
	}
	"characters:reorderGallery": {
		params: Sockets.Characters.ReorderGallery.Params
		response: Sockets.Characters.ReorderGallery.Response
	}
	"characters:setDefaultPersona": {
		params: Sockets.Characters.SetDefaultPersona.Params
		response: Sockets.Characters.SetDefaultPersona.Response
	}
	"characters:setDefaultPersona:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:setFolder": {
		params: Sockets.Characters.SetFolder.Params
		response: Sockets.Characters.SetFolder.Response
	}
	"characters:setFolder:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Character folder events — the library's groupings
	"characterFolders:list": {
		params: Sockets.CharacterFolders.List.Params
		response: Sockets.CharacterFolders.List.Response
	}
	"characterFolders:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characterFolders:create": {
		params: Sockets.CharacterFolders.Create.Params
		response: Sockets.CharacterFolders.Create.Response
	}
	"characterFolders:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characterFolders:update": {
		params: Sockets.CharacterFolders.Update.Params
		response: Sockets.CharacterFolders.Update.Response
	}
	"characterFolders:update:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characterFolders:delete": {
		params: Sockets.CharacterFolders.Delete.Params
		response: Sockets.CharacterFolders.Delete.Response
	}
	"characterFolders:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Connection events
	"plugins:list": {
		params: Sockets.Plugins.List.Params
		response: Sockets.Plugins.List.Response
	}
	"plugins:install": {
		params: Sockets.Plugins.Install.Params
		response: Sockets.Plugins.Install.Response
	}
	"plugins:installLocal": {
		params: Sockets.Plugins.InstallLocal.Params
		response: Sockets.Plugins.InstallLocal.Response
	}
	"plugins:exportPackage": {
		params: Sockets.Plugins.ExportPackage.Params
		response: Sockets.Plugins.ExportPackage.Response
	}
	"plugins:exportPackage:error": {
		params: never
		response: { error?: string }
	}
	"plugins:setEnabled": {
		params: Sockets.Plugins.SetEnabled.Params
		response: Sockets.Plugins.SetEnabled.Response
	}
	"plugins:setEnabled:error": {
		params: never
		response: { error?: string }
	}
	"plugins:disableProvidedBook": {
		params: Sockets.Plugins.SetProvidedBookDisabled.Params
		response: Sockets.Plugins.SetProvidedBookDisabled.Response
	}
	"plugins:disableProvidedBook:error": {
		params: never
		response: { error?: string }
	}
	"plugins:enableProvidedBook": {
		params: Sockets.Plugins.SetProvidedBookDisabled.Params
		response: Sockets.Plugins.SetProvidedBookDisabled.Response
	}
	"plugins:enableProvidedBook:error": {
		params: never
		response: { error?: string }
	}
	"plugins:setBackend": {
		params: Sockets.Plugins.SetBackend.Params
		response: Sockets.Plugins.SetBackend.Response
	}
	"plugins:setBackend:error": {
		params: never
		response: { error?: string }
	}
	"plugins:setSequential": {
		params: Sockets.Plugins.SetSequential.Params
		response: Sockets.Plugins.SetSequential.Response
	}
	"plugins:setSequential:error": {
		params: never
		response: { error?: string }
	}
	"plugins:uninstall": {
		params: Sockets.Plugins.Uninstall.Params
		response: Sockets.Plugins.Uninstall.Response
	}
	"plugins:active": {
		params: Sockets.Plugins.Active.Params
		response: Sockets.Plugins.Active.Response
	}
	"plugins:abort": {
		params: Sockets.Plugins.Abort.Params
		response: Sockets.Plugins.Abort.Response
	}
	"plugins:kill": {
		params: Sockets.Plugins.Kill.Params
		response: Sockets.Plugins.Kill.Response
	}
	"plugins:logs": {
		params: Sockets.Plugins.Logs.Params
		response: Sockets.Plugins.Logs.Response
	}
	"plugins:permissions": {
		params: Sockets.Plugins.Permissions.Params
		response: Sockets.Plugins.Permissions.Response
	}
	"plugins:setPermission": {
		params: Sockets.Plugins.SetPermission.Params
		response: Sockets.Plugins.SetPermission.Response
	}
	"plugins:setPermission:error": {
		params: never
		response: { error?: string }
	}
	"plugins:reviewPermissions": {
		params: Sockets.Plugins.ReviewPermissions.Params
		response: Sockets.Plugins.ReviewPermissions.Response
	}
	"plugins:reviewPermissions:error": {
		params: never
		response: { error?: string }
	}
	"plugins:unload": {
		params: Sockets.Plugins.Unload.Params
		response: Sockets.Plugins.Unload.Response
	}
	"plugins:getSettings": {
		params: Sockets.Plugins.GetSettings.Params
		response: Sockets.Plugins.GetSettings.Response
	}
	"plugins:setSettings": {
		params: Sockets.Plugins.SetSettings.Params
		response: Sockets.Plugins.SetSettings.Response
	}
	"plugins:setSettings:error": {
		params: Sockets.Plugins.SetSettings.Params
		response: Sockets.Plugins.SetSettings.Response
	}
	"pluginUserSettings:list": {
		params: Sockets.PluginUserSettings.List.Params
		response: Sockets.PluginUserSettings.List.Response
	}
	"pluginUserSettings:list:error": {
		params: Sockets.PluginUserSettings.List.Params
		response: Sockets.PluginUserSettings.List.Response
	}
	"pluginUserSettings:set": {
		params: Sockets.PluginUserSettings.Set.Params
		response: Sockets.PluginUserSettings.Set.Response
	}
	"pluginUserSettings:set:error": {
		params: Sockets.PluginUserSettings.Set.Params
		response: Sockets.PluginUserSettings.Set.Response
	}
	// 🚧 M0 (SHAPES L12 Seams, L5): plugin actions and catalogs.
	"pluginActions:invoke": {
		params: Sockets.PluginActions.Invoke.Params
		response: Sockets.PluginActions.Invoke.Response
	}
	"pluginActions:invoke:error": {
		params: never
		response: { error?: string; pluginId?: string; action?: string; requestId?: string }
	}
	// 🚧 M2b: the user annex's frame door.
	"appletApi:userAnnex": {
		params: Sockets.PluginUserAnnex.Params
		response: Sockets.PluginUserAnnex.Response
	}
	"appletApi:userAnnex:error": {
		params: never
		response: { error?: string; pluginId?: string; requestId?: string }
	}
	// 🚧 M2c: the applet session doors.
	"appletApi:librarySessions": {
		params: Sockets.PluginSessions.ListParams
		response: Sockets.PluginSessions.ListResponse
	}
	"appletApi:librarySessions:error": {
		params: never
		response: { error?: string; pluginId?: string; requestId?: string }
	}
	"appletApi:updateSession": {
		params: Sockets.PluginSessions.UpdateParams
		response: Sockets.PluginSessions.UpdateResponse
	}
	"appletApi:updateSession:error": {
		params: never
		response: { error?: string; pluginId?: string; requestId?: string }
	}
	// 🚧 M2c: the applet library doors (characters, lorebooks).
	"appletApi:libraryCharacters": {
		params: Sockets.AppletLibrary.Characters.Params
		response: Sockets.AppletLibrary.Characters.Response
	}
	"appletApi:libraryCharacters:error": {
		params: never
		response: { error?: string; pluginId?: string; requestId?: string }
	}
	"appletApi:updateCharacter": {
		params: Sockets.AppletLibrary.UpdateCharacter.Params
		response: Sockets.AppletLibrary.UpdateCharacter.Response
	}
	"appletApi:updateCharacter:error": {
		params: never
		response: { error?: string; pluginId?: string; requestId?: string }
	}
	"appletApi:libraryLorebooks": {
		params: Sockets.AppletLibrary.Lorebooks.Params
		response: Sockets.AppletLibrary.Lorebooks.Response
	}
	"appletApi:libraryLorebooks:error": {
		params: never
		response: { error?: string; pluginId?: string; requestId?: string }
	}
	"pluginCatalogs:get": {
		params: Sockets.PluginCatalogs.Get.Params
		response: Sockets.PluginCatalogs.Get.Response
	}
	"pluginCatalogs:get:error": {
		params: never
		response: { error?: string; pluginId?: string }
	}
	"plugins:setStorageQuota": {
		params: Sockets.Plugins.SetStorageQuota.Params
		response: Sockets.Plugins.SetStorageQuota.Response
	}
	"plugins:setStorageQuota:error": {
		params: never
		response: { error?: string }
	}
	// Authored components (C6, P4) — admin-only verbs; `components:changed` is the push.
	"components:coreList": {
		params: Sockets.Components.CoreList.Params
		response: Sockets.Components.CoreList.Response
	}
	"components:coreList:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:coreSource": {
		params: Sockets.Components.CoreSource.Params
		response: Sockets.Components.CoreSource.Response
	}
	"components:coreSource:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:list": {
		params: Sockets.Components.List.Params
		response: Sockets.Components.List.Response
	}
	"components:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:get": {
		params: Sockets.Components.Get.Params
		response: Sockets.Components.Get.Response
	}
	"components:get:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:clone": {
		params: Sockets.Components.Clone.Params
		response: Sockets.Components.Clone.Response
	}
	"components:clone:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:create": {
		params: Sockets.Components.Create.Params
		response: Sockets.Components.Create.Response
	}
	"components:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:save": {
		params: Sockets.Components.Save.Params
		response: Sockets.Components.Save.Response
	}
	"components:save:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:revertDraft": {
		params: Sockets.Components.RevertDraft.Params
		response: Sockets.Components.RevertDraft.Response
	}
	"components:revertDraft:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:preview": {
		params: Sockets.Components.Preview.Params
		response: Sockets.Components.Preview.Response
	}
	"components:preview:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:setEnabled": {
		params: Sockets.Components.SetEnabled.Params
		response: Sockets.Components.SetEnabled.Response
	}
	"components:setEnabled:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:reviewScopes": {
		params: Sockets.Components.ReviewScopes.Params
		response: Sockets.Components.ReviewScopes.Response
	}
	"components:reviewScopes:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:delete": {
		params: Sockets.Components.Delete.Params
		response: Sockets.Components.Delete.Response
	}
	"components:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:export": {
		params: Sockets.Components.Export.Params
		response: Sockets.Components.Export.Response
	}
	"components:export:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:importPreview": {
		params: Sockets.Components.ImportPreview.Params
		response: Sockets.Components.ImportPreview.Response
	}
	"components:importPreview:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:import": {
		params: Sockets.Components.Import.Params
		response: Sockets.Components.Import.Response
	}
	"components:import:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"components:changed": {
		params: Sockets.Components.Changed.Params
		response: Sockets.Components.Changed.Response
	}
	"connections:list": {
		params: Sockets.Connections.List.Params
		response: Sockets.Connections.List.Response
	}
	"connections:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:get": {
		params: Sockets.Connections.Get.Params
		response: Sockets.Connections.Get.Response
	}
	"connections:create": {
		params: Sockets.Connections.Create.Params
		response: Sockets.Connections.Create.Response
	}
	"connections:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:update": {
		params: Sockets.Connections.Update.Params
		response: Sockets.Connections.Update.Response
	}
	"connections:update:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:delete": {
		params: Sockets.Connections.Delete.Params
		response: Sockets.Connections.Delete.Response
	}
	// Registers this connection as the default for ONE named capability.
	// Formerly `connections:setUserActive`: "active" implied a single starred
	// connection the app used for whatever it needed, and one KoboldCPP row
	// serves five capabilities — so the star never said which was meant.
	"connections:setDefault": {
		params: Sockets.Connections.SetDefault.Params
		response: Sockets.Connections.SetDefault.Response
	}
	// Every refusal of the above (the handler's `refuse`), heard by a Save
	// that waits for its answer (Admin → Connections, `awaitReply`).
	"connections:setDefault:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// The admin Defaults screen. `list` is the capability list plus what is
	// registered; `set` writes one half of one capability's default.
	"connectionDefaults:list": {
		params: Sockets.ConnectionDefaults.List.Params
		response: Sockets.ConnectionDefaults.List.Response
	}
	"connectionDefaults:set": {
		params: Sockets.ConnectionDefaults.Set.Params
		response: Sockets.ConnectionDefaults.Set.Response
	}
	"connectionDefaults:set:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// Loadouts (I12) — the Loadouts view, the loadout sheet, the pickers.
	// Admin-only, every one.
	"loadouts:list": {
		params: Sockets.Loadouts.List.Params
		response: Sockets.Loadouts.List.Response
	}
	"loadouts:create": {
		params: Sockets.Loadouts.Create.Params
		response: Sockets.Loadouts.Create.Response
	}
	"loadouts:update": {
		params: Sockets.Loadouts.Update.Params
		response: Sockets.Loadouts.Update.Response
	}
	"loadouts:delete": {
		params: Sockets.Loadouts.Delete.Params
		response: Sockets.Loadouts.Delete.Response
	}
	"loadouts:setDefault": {
		params: Sockets.Loadouts.SetDefault.Params
		response: Sockets.Loadouts.SetDefault.Response
	}
	"loadouts:merge": {
		params: Sockets.Loadouts.Merge.Params
		response: Sockets.Loadouts.Merge.Response
	}
	"loadouts:makeIt": {
		params: Sockets.Loadouts.MakeIt.Params
		response: Sockets.Loadouts.MakeIt.Response
	}
	"loadouts:proposeFill": {
		params: Sockets.Loadouts.ProposeFill.Params
		response: Sockets.Loadouts.ProposeFill.Response
	}
	"loadouts:create:error": { params: Sockets.ErrorResponse; response: Sockets.ErrorResponse }
	"loadouts:update:error": { params: Sockets.ErrorResponse; response: Sockets.ErrorResponse }
	"loadouts:delete:error": { params: Sockets.ErrorResponse; response: Sockets.ErrorResponse }
	"loadouts:setDefault:error": { params: Sockets.ErrorResponse; response: Sockets.ErrorResponse }
	"loadouts:merge:error": { params: Sockets.ErrorResponse; response: Sockets.ErrorResponse }
	"loadouts:makeIt:error": { params: Sockets.ErrorResponse; response: Sockets.ErrorResponse }
	"loadouts:proposeFill:error": { params: Sockets.ErrorResponse; response: Sockets.ErrorResponse }
	// The background remover's row in the Models view (local_models, modality matting).
	"localModels:matting": {
		params: Sockets.LocalModels.Matting.Params
		response: Sockets.LocalModels.Matting.Response
	}
	"localModels:cancelMatting": {
		params: Sockets.LocalModels.CancelMatting.Params
		response: Sockets.LocalModels.CancelMatting.Response
	}
	"localModels:mattingRemove": {
		params: Sockets.LocalModels.MattingRemove.Params
		response: Sockets.LocalModels.MattingRemove.Response
	}
	"localModels:mattingRemove:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// The admin Overview: every section's status plus the Needs you list.
	"admin:overview": {
		params: Sockets.Admin.Overview.Params
		response: Sockets.Admin.Overview.Response
	}
	// Server push: the Overview is out of date; ask `admin:overview` again.
	"admin:overviewStale": {
		params: Sockets.Admin.OverviewStale.Params
		response: Sockets.Admin.OverviewStale.Response
	}
	// 🚧 Admin › Data and backups: the cast members the upgrade lifted with a note.
	"admin:castLiftNotes": {
		params: Sockets.Admin.CastLiftNotes.Params
		response: Sockets.Admin.CastLiftNotes.Response
	}
	"admin:castLiftNotes:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// 🚧 Follow the card's greetings, for a member the upgrade gave its own list.
	"admin:castLiftFollowGreetings": {
		params: Sockets.Admin.CastLiftFollowGreetings.Params
		response: Sockets.Admin.CastLiftFollowGreetings.Response
	}
	"admin:castLiftFollowGreetings:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// Admin → History: the admin logbook, filtered and paged.
	"admin:logbook": {
		params: Sockets.Admin.Logbook.Params
		response: Sockets.Admin.Logbook.Response
	}
	// 🚧 Admin → Data: the edit history's size, and clearing all of it.
	"admin:redlineSummary": {
		params: Sockets.Admin.RedlineSummary.Params
		response: Sockets.Admin.RedlineSummary.Response
	}
	"admin:redlineSummary:error": {
		params: never
		response: { error?: string }
	}
	"admin:clearRedlines": {
		params: Sockets.Admin.ClearRedlines.Params
		response: Sockets.Admin.ClearRedlines.Response
	}
	"admin:clearRedlines:error": {
		params: never
		response: { error?: string }
	}
	// Admin → Diagnostics: the redacted support report, built on request.
	"admin:supportReport": {
		params: Sockets.Admin.SupportReport.Params
		response: Sockets.Admin.SupportReport.Response
	}
	"admin:supportReport:error": {
		params: never
		response: { error?: string }
	}
	"connections:test": {
		params: Sockets.Connections.Test.Params
		response: Sockets.Connections.Test.Response
	}
	// Image generation (local image gen) — types live in shared/sockets/imageGen
	// rather than the Sockets namespace (mid-refactor), imported at top of file.
	"images:generate": {
		params: ImagesGenerateParams
		response: ImagesGenerateResponse
	}
	"images:cancel": {
		params: ImagesCancelParams
		response: ImagesCancelResponse
	}
	"images:profileSchema": {
		params: ImageProfileSchemaParams
		response: ImageProfileSchemaResponse
	}
	"images:drawingSheet": {
		params: ImageDrawingSheetParams
		response: ImageDrawingSheetResponse
	}
	/** Never emitted — `awaitReply` needs a sibling; silence times out. */
	"images:drawingSheet:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// A pipeline run a person can watch and stop. `runStarted` and `progress`
	// are server-pushed only; `cancelRun` is the one a client emits.
	"pipelines:runStarted": {
		params: RunProgress
		response: RunProgress
	}
	"pipelines:progress": {
		params: RunProgress
		response: RunProgress
	}
	"pipelines:cancelRun": {
		params: { runId: string }
		response: { ok: boolean; found: boolean; error?: string }
	}
	// Server-pushed only — no client ever emits it. `params` is the same shape
	// because the map insists on one, not because anything sends it.
	"images:progress": {
		params: RunProgress
		response: RunProgress
	}
	"connections:refreshModels": {
		params: Sockets.Connections.RefreshModels.Params
		response: Sockets.Connections.RefreshModels.Response
	}
	"connections:refreshModels:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// 🚧 Re-probe a speaking model's speech facts (admin; gated). Failures
	// arrive on the reply's own `error`; `:error` is kept for the convention.
	"models:refreshSpeech": {
		params: Sockets.Connections.RefreshSpeech.Params
		response: Sockets.Connections.RefreshSpeech.Response
	}
	"models:refreshSpeech:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// 🚧 Which runtimes already hold a model file (admin; gated). Failures
	// arrive on the reply's own `error`; `:error` is kept for the convention.
	"models:presence": {
		params: Sockets.Models.Presence.Params
		response: Sockets.Models.Presence.Response
	}
	"models:presence:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// 🚧 This computer's graphics card and memory (admin; gated). Failures
	// ride the reply's own `error`; there is no `:error` entry.
	"models:machineHardware": {
		params: Sockets.Models.MachineHardware.Params
		response: Sockets.Models.MachineHardware.Response
	}
	// 🚧 One Hugging Face repo's card facts and GGUF file sizes, for the
	// finder model page (admin; gated). Failures ride the reply's own
	// `error`; there is no `:error` entry.
	"models:hubCard": {
		params: Sockets.Models.HubCard.Params
		response: Sockets.Models.HubCard.Response
	}
	"connections:scripts": {
		params: Sockets.Connections.Scripts.Params
		response: Sockets.Connections.Scripts.Response
	}
	"connections:scripts:error": {
		params: never
		response: { error?: string }
	}
	"connections:attachScript": {
		params: Sockets.Connections.ScriptWrite.Params
		response: Sockets.Connections.ScriptWrite.Response
	}
	"connections:attachScript:error": {
		params: never
		response: { error?: string }
	}
	"connections:detachScript": {
		params: Sockets.Connections.ScriptWrite.Params
		response: Sockets.Connections.ScriptWrite.Response
	}
	"connections:detachScript:error": {
		params: never
		response: { error?: string }
	}
	// The capability panel's own pair. Not fields on `connections:update` —
	// that handler strips `capabilities` off the payload precisely so a stale
	// client copy cannot overwrite a probe, and a toggle riding the update
	// payload would undo that. `setCapability` answers with the read's response
	// so one handler applies either, plus the broadcast to other open tabs.
	// Neither :error is in HANDLED_ERROR_EVENTS: a capability read or write that
	// fails is worth a toast, and Layout's onAny catch-all already gives it one.
	"connections:capabilities": {
		params: Sockets.Connections.Capabilities.Params
		response: Sockets.Connections.Capabilities.Response
	}
	"connections:capabilities:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:setCapability": {
		params: Sockets.Connections.SetCapability.Params
		response: Sockets.Connections.SetCapability.Response
	}
	"connections:setCapability:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Requests at once (perf-I, 2026-11-13): the hosts in use with their LLM
	// lane widths, admin-only. The read answers the asker, and again after
	// every successful write. Neither :error is in HANDLED_ERROR_EVENTS:
	// Layout's onAny catch-all toasts a failure.
	"connections:llmLanes": {
		params: Sockets.Connections.LlmLanes.Params
		response: Sockets.Connections.LlmLanes.Response
	}
	"connections:llmLanes:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:setLlmLaneWidth": {
		params: Sockets.Connections.SetLlmLaneWidth.Params
		response: Sockets.Connections.SetLlmLaneWidth.Response
	}
	"connections:setLlmLaneWidth:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// The MODELS on an endpoint (0114) — the second half of the pair.
	//
	// Six events sharing ONE response, the way the three script events do: a
	// write here changes more than the row it names (creating the first model
	// stars it, deleting the starred one promotes another, and both move the
	// endpoint's legacy mirror), so every handler answers with the whole
	// refreshed list and one client handler applies any of them.
	"connections:models": {
		params: Sockets.Connections.Models.Params
		response: Sockets.Connections.Models.Response
	}
	"connections:models:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:createModel": {
		params: Sockets.Connections.CreateModel.Params
		response: Sockets.Connections.CreateModel.Response
	}
	"connections:createModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:updateModel": {
		params: Sockets.Connections.UpdateModel.Params
		response: Sockets.Connections.UpdateModel.Response
	}
	"connections:updateModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:deleteModel": {
		params: Sockets.Connections.DeleteModel.Params
		response: Sockets.Connections.DeleteModel.Response
	}
	"connections:deleteModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:importModels": {
		params: Sockets.Connections.ImportModels.Params
		response: Sockets.Connections.ImportModels.Response
	}
	// Reconcile an endpoint's rows (or every endpoint's) against what the
	// service lists. The server also broadcasts `connections:models` per
	// synced endpoint and `connections:list` afterwards, so the views that
	// render those update on their own; this response is the summary.
	"connections:syncModels": {
		params: Sockets.Connections.SyncModels.Params
		response: Sockets.Connections.SyncModels.Response
	}
	"connections:syncModels:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// The setup wizard's detected-provider cards: what runs on this machine.
	"connections:discoverLocal": {
		params: Sockets.Connections.DiscoverLocal.Params
		response: Sockets.Connections.DiscoverLocal.Response
	}
	"connections:discoverLocal:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:importModels:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// Local ONNX model files: warm, cancel, remove, add by Hub id. Admin;
	// refused on every other endpoint type. Progress is pushed per user.
	"connections:downloadModel": {
		params: Sockets.Connections.DownloadModel.Params
		response: Sockets.Connections.DownloadModel.Response
	}
	"connections:downloadModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:cancelModelDownload": {
		params: Sockets.Connections.CancelModelDownload.Params
		response: Sockets.Connections.CancelModelDownload.Response
	}
	"connections:cancelModelDownload:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:removeModelFiles": {
		params: Sockets.Connections.RemoveModelFiles.Params
		response: Sockets.Connections.RemoveModelFiles.Response
	}
	"connections:removeModelFiles:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:addHubModel": {
		params: Sockets.Connections.AddHubModel.Params
		response: Sockets.Connections.AddHubModel.Response
	}
	"connections:addHubModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"connections:modelDownloadProgress": {
		params: Sockets.Connections.ModelDownloadProgress.Params
		response: Sockets.Connections.ModelDownloadProgress.Response
	}

	// Card source events
	"cardSources:capabilities": {
		params: Sockets.CardSources.Capabilities.Params
		response: Sockets.CardSources.Capabilities.Response
	}
	"cardSources:capabilities:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"cardSources:charaVault:connect": {
		params: Sockets.CardSources.CharaVaultConnect.Params
		response: Sockets.CardSources.CharaVaultConnect.Response
	}
	"cardSources:charaVault:connect:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"cardSources:charaVault:disconnect": {
		params: Sockets.CardSources.CharaVaultDisconnect.Params
		response: Sockets.CardSources.CharaVaultDisconnect.Response
	}
	"cardSources:charaVault:disconnect:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"cardSources:charaVault:status": {
		params: Sockets.CardSources.CharaVaultStatus.Params
		response: Sockets.CardSources.CharaVaultStatus.Response
	}
	"cardSources:charaVault:status:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"cardSources:cardDetail": {
		params: Sockets.CardSources.CardDetail.Params
		response: Sockets.CardSources.CardDetail.Response
	}
	"cardSources:cardDetail:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Session events
	"sessions:list": {
		params: Sockets.Sessions.List.Params
		response: Sockets.Sessions.List.Response
	}
	"sessions:typing": {
		params: Sockets.Sessions.Typing.Params
		response: Sockets.Sessions.Typing.Response
	}
	"sessions:userTyping": {
		params: Sockets.Sessions.UserTyping.Params
		response: Sockets.Sessions.UserTyping.Response
	}
	// Server-pushed only: a run's status changed, or ended (R-19).
	"sessions:runStatus": {
		params: Sockets.Sessions.RunStatus.Params
		response: Sockets.Sessions.RunStatus.Response
	}
	// 🚧 Server-pushed only (M2a a6): the run a press started has ended, with its outcome.
	"sessions:runEnded": {
		params: Sockets.Sessions.RunEnded.Params
		response: Sockets.Sessions.RunEnded.Response
	}
	// Server-pushed only: who of a session's people has it open now (W10).
	"sessions:attendance": {
		params: Sockets.Sessions.Attendance.Params
		response: Sockets.Sessions.Attendance.Response
	}
	// Client → server only: whether this tab's person is playing the session
	// (RGN11). Nothing answers it.
	"sessions:playing": {
		params: Sockets.Sessions.Playing.Params
		response: never
	}
	// Server-pushed only: a session's list row moved (a message landed, was
	// edited, hidden, deleted, swiped, regenerated or streamed).
	"sessions:rowChanged": {
		params: Sockets.Sessions.RowChanged.Params
		response: Sockets.Sessions.RowChanged.Response
	}
	"sessions:get": {
		params: Sockets.Sessions.Get.Params
		response: Sockets.Sessions.Get.Response
	}
	// 🚧 pr-6: the member push, split from the paginated `sessions:get` reply.
	"sessions:refresh": {
		params: Sockets.Sessions.Refresh.Params
		response: Sockets.Sessions.Refresh.Response
	}
	// 🚧 pr-6 (B §B-2): the session's ONE genre row (scoped on sessionId).
	"sessions:genreOf": {
		params: Sockets.Sessions.GenreOf.Params
		response: Sockets.Sessions.GenreOf.Response
	}
	"sessions:genres": {
		params: Sockets.Sessions.Genres.Params
		response: Sockets.Sessions.Genres.Response
	}
	"sessions:pipelines": {
		params: Sockets.Sessions.Pipelines.Params
		response: Sockets.Sessions.Pipelines.Response
	}
	"sessions:setSessionPreset": {
		params: Sockets.Sessions.SetSessionPreset.Params
		response: Sockets.Sessions.SetSessionPreset.Response
	}
	"pipelines:registeredIn": {
		params: Sockets.Pipelines.RegisteredIn.Params
		response: Sockets.Pipelines.RegisteredIn.Response
	}
	"sessionPresets:editor": {
		params: Sockets.SessionAdmin.PresetEditor.Params
		response: Sockets.SessionAdmin.PresetEditor.Response
	}
	"sessionPresets:candidates": {
		params: Sockets.SessionAdmin.RegistrationCandidates.Params
		response: Sockets.SessionAdmin.RegistrationCandidates.Response
	}
	"sessions:conditionProps": {
		params: Sockets.Sessions.ConditionProps.Params
		response: Sockets.Sessions.ConditionProps.Response
	}
	"sessions:settingsForm": {
		params: Sockets.Sessions.SettingsForm.Params
		response: Sockets.Sessions.SettingsForm.Response
	}
	"sessions:updateSetting": {
		params: Sockets.Sessions.UpdateSetting.Params
		response: Sockets.Sessions.UpdateSetting.Response
	}
	"sessions:runRoutine": {
		params: Sockets.Sessions.RunRoutine.Params
		response: Sockets.Sessions.RunRoutine.Response
	}
	"sessions:routines": {
		params: Sockets.Sessions.Routines.Params
		response: Sockets.Sessions.Routines.Response
	}
	"sessions:routineLog": {
		params: Sockets.Sessions.RoutineLog.Params
		response: Sockets.Sessions.RoutineLog.Response
	}
	"sessions:presetStatus": {
		params: Sockets.Sessions.PresetStatus.Params
		response: Sockets.Sessions.PresetStatus.Response
	}
	"sessions:view": {
		params: Sockets.Sessions.View.Params
		response: Sockets.Sessions.View.Response
	}
	// Server → client only (§4.7): the order, on every write and beside
	// `sessions:view`. There is no request form — the UI renders state.
	"sessions:turnOrder": {
		params: never
		response: Sockets.Sessions.TurnOrder.Push
	}
	// The asker's view of the session annex (R57): a request and a push.
	"sessions:annex": {
		params: Sockets.Sessions.Annex.Params
		response: Sockets.Sessions.Annex.Response
	}
	// 🚧 M0 (L9): the asker's view of the LOREBOOK annex: a request and a push.
	"sessions:lorebookAnnex": {
		params: Sockets.Sessions.LorebookAnnex.Params
		response: Sockets.Sessions.LorebookAnnex.Response
	}
	"sessions:setRulesetSettings": {
		params: Sockets.Sessions.SetRulesetSettings.Params
		response: Sockets.Sessions.SetRulesetSettings.Response
	}
	"sessions:setRulesetSettings:error": {
		params: Sockets.Sessions.SetRulesetSettings.ErrorResponse
		response: Sockets.Sessions.SetRulesetSettings.ErrorResponse
	}
	// 🚧 M0 (L4): "Update rules" — move a session to its ruleset's published
	// version. Owner-only; a refusal is the reply's `error`.
	"sessions:convertRuleset": {
		params: Sockets.Sessions.ConvertRuleset.Params
		response: Sockets.Sessions.ConvertRuleset.Response
	}
	// The session data panel: the whole annex against its declarations,
	// for the session's owner alone (G6). Request-only.
	"sessions:annexInspect": {
		params: Sockets.Sessions.AnnexInspect.Params
		response: Sockets.Sessions.AnnexInspect.Response
	}
	// The refusal (anyone else) — never gated, carries the asked session.
	"sessions:annexInspect:error": {
		params: Sockets.Sessions.AnnexInspect.Error
		response: Sockets.Sessions.AnnexInspect.Error
	}
	// 🚧 The session's cast to take (G3, G4): the free card-less members a
	// guest may take a seat for. Any member of the session; SCOPED.
	"sessions:castToTake": {
		params: Sockets.Sessions.CastToTake.Params
		response: Sockets.Sessions.CastToTake.Response
	}
	// Server → client only (R56): a package's event, recorded in the session.
	"sessions:recordedEvent": {
		params: never
		response: Sockets.Sessions.RecordedEvent.Push
	}
	// Server → client only (R81): a turn ranked the session's lore.
	"sessions:loreRanked": {
		params: never
		response: Sockets.Sessions.LoreRanked.Push
	}
	"rulesets:list": {
		params: Sockets.Rulesets.List.Params
		response: Sockets.Rulesets.List.Response
	}
	"rulesets:detail": {
		params: Sockets.Rulesets.Detail.Params
		response: Sockets.Rulesets.Detail.Response
	}
	"rulesets:detail:error": {
		params: never
		response: Sockets.Rulesets.Detail.Response
	}
	"rulesets:create": {
		params: Sockets.Rulesets.Create.Params
		response: Sockets.Rulesets.Create.Response
	}
	"rulesets:create:error": {
		params: never
		response: Sockets.Rulesets.Create.Response
	}
	"rulesets:saveDraft": {
		params: Sockets.Rulesets.SaveDraft.Params
		response: Sockets.Rulesets.SaveDraft.Response
	}
	"rulesets:saveDraft:error": {
		params: never
		response: Sockets.Rulesets.SaveDraft.Response
	}
	"rulesets:publish": {
		params: Sockets.Rulesets.Publish.Params
		response: Sockets.Rulesets.Publish.Response
	}
	"rulesets:publish:error": {
		params: never
		response: Sockets.Rulesets.Publish.Response
	}
	"rulesets:retire": {
		params: Sockets.Rulesets.Retire.Params
		response: Sockets.Rulesets.Retire.Response
	}
	"rulesets:retire:error": {
		params: never
		response: Sockets.Rulesets.Retire.Response
	}
	"rulesets:delete": {
		params: Sockets.Rulesets.Delete.Params
		response: Sockets.Rulesets.Delete.Response
	}
	"rulesets:delete:error": {
		params: never
		response: Sockets.Rulesets.Delete.Response
	}
	"rulesets:scriptKey": {
		params: Sockets.Rulesets.ScriptKey.Params
		response: Sockets.Rulesets.ScriptKey.Response
	}
	"rulesets:scriptKey:error": {
		params: never
		response: Sockets.Rulesets.ScriptKey.Response
	}
	"rulesets:tryOut": {
		params: Sockets.Rulesets.TryOut.Params
		response: Sockets.Rulesets.TryOut.Response
	}
	"rulesets:tryOut:error": {
		params: never
		response: Sockets.Rulesets.TryOut.Response
	}
	"rulesets:askModel": {
		params: Sockets.Rulesets.AskModel.Params
		response: Sockets.Rulesets.AskModel.Response
	}
	"rulesets:askModel:error": {
		params: never
		response: Sockets.Rulesets.AskModel.Response
	}
	"sessionGenres:list": {
		params: Sockets.SessionAdmin.Genres.Params
		response: Sockets.SessionAdmin.Genres.Response
	}
	"sessionGenres:create": {
		params: Sockets.SessionAdmin.CreateGenre.Params
		response: Sockets.SessionAdmin.CreateGenre.Response
	}
	"sessionGenres:create:error": {
		params: never
		response: Sockets.SessionAdmin.CreateGenre.Response
	}
	"sessionGenres:update": {
		params: Sockets.SessionAdmin.UpdateGenre.Params
		response: Sockets.SessionAdmin.UpdateGenre.Response
	}
	"sessionGenres:update:error": {
		params: never
		response: { error?: string }
	}
	"sessionGenres:detail": {
		params: Sockets.SessionAdmin.GenreDetail.Params
		response: Sockets.SessionAdmin.GenreDetail.Response
	}
	"sessionGenres:detail:error": {
		params: never
		response: Sockets.SessionAdmin.GenreDetail.Response
	}
	"sessionGenres:setPresetsEnabled": {
		params: Sockets.SessionAdmin.SetPresetsEnabled.Params
		response: Sockets.SessionAdmin.SetPresetsEnabled.Response
	}
	"sessionGenres:setSwapEnabled": {
		params: Sockets.SessionAdmin.SetSwapEnabled.Params
		response: Sockets.SessionAdmin.SetSwapEnabled.Response
	}
	"sessionGenres:setSwapEnabled:error": {
		params: never
		response: Sockets.SessionAdmin.SetSwapEnabled.Response
	}
	"sessionPresets:list": {
		params: Sockets.SessionAdmin.Presets.Params
		response: Sockets.SessionAdmin.Presets.Response
	}
	"sessionPresets:create": {
		params: Sockets.SessionAdmin.CreatePreset.Params
		response: Sockets.SessionAdmin.CreatePreset.Response
	}
	"sessionPresets:create:error": {
		params: Sockets.SessionAdmin.CreatePreset.Response
		response: Sockets.SessionAdmin.CreatePreset.Response
	}
	"sessionPresets:update": {
		params: Sockets.SessionAdmin.UpdatePreset.Params
		response: Sockets.SessionAdmin.UpdatePreset.Response
	}
	"sessionPresets:update:error": {
		params: Sockets.SessionAdmin.UpdatePreset.Response
		response: Sockets.SessionAdmin.UpdatePreset.Response
	}
	"sessionPresets:delete": {
		params: Sockets.SessionAdmin.DeletePreset.Params
		response: Sockets.SessionAdmin.DeletePreset.Response
	}
	"sessionPresets:delete:error": {
		params: Sockets.SessionAdmin.DeletePreset.Response
		response: Sockets.SessionAdmin.DeletePreset.Response
	}
	"sessions:adminList": {
		params: Sockets.SessionAdmin.SessionsList.Params
		response: Sockets.SessionAdmin.SessionsList.Response
	}
	"sessions:panelLayout:get": {
		params: Sockets.Sessions.PanelLayout.Get.Params
		response: Sockets.Sessions.PanelLayout.Get.Response
	}
	"sessions:messagesPage": {
		params: Sockets.Sessions.MessagesPage.Params
		response: Sockets.Sessions.MessagesPage.Response
	}
	"sessions:playedDates": {
		params: Sockets.Sessions.PlayedDates.Params
		response: Sockets.Sessions.PlayedDates.Response
	}
	"sessions:channelLanes": {
		params: Sockets.Sessions.ChannelLanes.Params
		response: Sockets.Sessions.ChannelLanes.Response
	}
	"sessions:laneRead": {
		params: Sockets.Sessions.LaneRead.Params
		response: Sockets.Sessions.LaneRead.Response
	}
	"sessions:surfaceIntent": {
		params: Sockets.Sessions.SurfaceIntent.Push
		response: Sockets.Sessions.SurfaceIntent.Push
	}
	"sessions:panelLayout:set": {
		params: Sockets.Sessions.PanelLayout.Set.Params
		response: Sockets.Sessions.PanelLayout.Set.Response
	}
	// Replace this session's layout by copying one in (the copy model). A
	// refusal rides the main channel with `ok: false` and the server's
	// sentence, which the page toasts; the `:error` twin is the generic throw
	// path only.
	"sessions:panelLayout:startFrom": {
		params: Sockets.Sessions.PanelLayout.StartFrom.Params
		response: Sockets.Sessions.PanelLayout.StartFrom.Response
	}
	"sessions:panelLayout:startFrom:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"sessions:layoutPreset:save": {
		params: Sockets.Sessions.PanelLayout.Save.Params
		response: Sockets.Sessions.PanelLayout.Save.Response
	}
	// Managing what you saved (PLAN 25 redesign). Genre-scoped rather than
	// session-scoped: a preset belongs to a genre and an author, so the reply
	// names the genre its refreshed `presets` list is for and a client on
	// another genre ignores the list. A refusal ("Built-in layouts can't be
	// renamed…") rides the MAIN channel with `ok: false` and a sentence — the
	// `:error` twins are only the generic throw path, and are deliberately not
	// in HANDLED_ERROR_EVENTS so Layout's catch-all toasts them.
	"sessions:layoutPreset:rename": {
		params: Sockets.Sessions.PanelLayout.Rename.Params
		response: Sockets.Sessions.PanelLayout.Rename.Response
	}
	"sessions:layoutPreset:rename:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"sessions:layoutPreset:delete": {
		params: Sockets.Sessions.PanelLayout.Delete.Params
		response: Sockets.Sessions.PanelLayout.Delete.Response
	}
	"sessions:layoutPreset:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"sessions:layoutPreset:usage": {
		params: Sockets.Sessions.PanelLayout.Usage.Params
		response: Sockets.Sessions.PanelLayout.Usage.Response
	}
	"sessions:layoutPreset:usage:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// The L4 verbs (brief 6a): share, make a copy, save changes to, and the
	// new-session layout. Each answers with the refreshed list; a refusal
	// rides the main channel with `ok: false`, as rename's does.
	"sessions:layoutPreset:share": {
		params: Sockets.Sessions.PanelLayout.Share.Params
		response: Sockets.Sessions.PanelLayout.Share.Response
	}
	"sessions:layoutPreset:share:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"sessions:layoutPreset:clone": {
		params: Sockets.Sessions.PanelLayout.Clone.Params
		response: Sockets.Sessions.PanelLayout.Clone.Response
	}
	"sessions:layoutPreset:clone:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"sessions:layoutPreset:update": {
		params: Sockets.Sessions.PanelLayout.Update.Params
		response: Sockets.Sessions.PanelLayout.Update.Response
	}
	"sessions:layoutPreset:update:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// **Updated**, live (brief 6b): pushed, scoped to the session, and
	// answered when asked.
	"sessions:panelLayout:startedFromUpdated": {
		params: Sockets.Sessions.PanelLayout.StartedFromUpdated.Params
		response: Sockets.Sessions.PanelLayout.StartedFromUpdated.Response
	}
	"sessions:panelLayout:startedFromUpdated:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"sessions:layoutPreset:setNewSessionLayout": {
		params: Sockets.Sessions.PanelLayout.SetNewSessionLayout.Params
		response: Sockets.Sessions.PanelLayout.SetNewSessionLayout.Response
	}
	"sessions:layoutPreset:setNewSessionLayout:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"sessions:actions": {
		params: Sockets.Sessions.Actions.Params
		response: Sockets.Sessions.Actions.Response
	}
	"sessions:actionsSeen": {
		params: Sockets.Sessions.ActionsSeen.Params
		response: Sockets.Sessions.ActionsSeen.Response
	}
	"sessions:fireAction": {
		params: Sockets.Sessions.FireAction.Params
		response: Sockets.Sessions.FireAction.Response
	}
	"sessions:functions": {
		params: Sockets.Sessions.Functions.Params
		response: Sockets.Sessions.Functions.Response
	}
	"sessions:setFunction": {
		params: Sockets.Sessions.SetFunction.Params
		response: Sockets.Sessions.SetFunction.Response
	}
	"sessions:upgradeGenre": {
		params: Sockets.Sessions.UpgradeGenre.Params
		response: Sockets.Sessions.UpgradeGenre.Response
	}
	"sessions:functionCandidates": {
		params: Sockets.Sessions.Bindings.Candidates.Params
		response: Sockets.Sessions.Bindings.Candidates.Response
	}
	"sessions:bindFunction": {
		params: Sockets.Sessions.Bindings.BindFunction.Params
		response: Sockets.Sessions.Bindings.BindFunction.Response
	}
	// The generic session-scope rebind (PLAN-turn-order §4.7), replacing
	// the next-speaker pair: what a node may become, and setting it.
	"sessions:nodeSwapOptions": {
		params: Sockets.Sessions.Bindings.NodeSwapOptions.Params
		response: Sockets.Sessions.Bindings.NodeSwapOptions.Response
	}
	"sessions:pipelineCards": {
		params: Sockets.Sessions.Bindings.PipelineCards.Params
		response: Sockets.Sessions.Bindings.PipelineCards.Response
	}
	"sessions:setNodeRebind": {
		params: Sockets.Sessions.Bindings.SetNodeRebind.Params
		response: Sockets.Sessions.Bindings.SetNodeRebind.Response
	}
	// 🚧 Step settings (PROPOSAL-live-scenes §15 G11): an exposed step's
	// story settings, read and set at session scope by its owner.
	"sessions:stepSettings": {
		params: Sockets.Sessions.Bindings.StepSettings.Params
		response: Sockets.Sessions.Bindings.StepSettings.Response
	}
	"sessions:setStepSetting": {
		params: Sockets.Sessions.Bindings.SetStepSetting.Params
		response: Sockets.Sessions.Bindings.SetStepSetting.Response
	}
	"sessions:accountVisibility": {
		params: Sockets.Sessions.AccountVisibility.Params
		response: Sockets.Sessions.AccountVisibility.Response
	}
	"sessions:saveDraft": {
		params: Sockets.Sessions.SaveDraft.Params
		response: Sockets.Sessions.SaveDraft.Response
	}
	"sessions:create": {
		params: Sockets.Sessions.Create.Params
		response: Sockets.Sessions.Create.Response
	}
	"sessions:update": {
		params: Sockets.Sessions.Update.Params
		response: Sockets.Sessions.Update.Response
	}
	// Answers only on `:progress`, `:complete` and `:error` — never under
	// its own name; `response` is the `:complete` shape.
	"sessions:summarize": {
		params: Sockets.Sessions.Summarize.Params
		response: Sockets.Sessions.Summarize.Response
	}
	"sessions:summarize:progress": {
		params: never
		response: Sockets.Sessions.Summarize.Progress
	}
	"sessions:summarize:complete": {
		params: never
		response: Sockets.Sessions.Summarize.Response
	}
	"sessions:summarize:error": {
		params: never
		response: Sockets.Sessions.Summarize.ErrorResponse
	}
	"sessions:delete": {
		params: Sockets.Sessions.Delete.Params
		response: Sockets.Sessions.Delete.Response
	}
	"sessions:setCastSeatEnabled": {
		params: Sockets.Sessions.SetCastSeatEnabled.Params
		response: Sockets.Sessions.SetCastSeatEnabled.Response
	}
	"sessions:setCastSeatEnabled:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:setEnvoySeat": {
		params: Sockets.Sessions.SetEnvoySeat.Params
		response: Sockets.Sessions.SetEnvoySeat.Response
	}
	"sessions:setEnvoySeat:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:fireNarratorResponse": {
		params: Sockets.Sessions.FireNarratorResponse.Params
		response: Sockets.Sessions.FireNarratorResponse.Response
	}
	"sessions:fireNarratorResponse:error": {
		params: never
		response: Sockets.Sessions.FireNarratorResponse.ErrorResponse
	}
	"sessions:setFavorite": {
		params: Sockets.Sessions.SetFavorite.Params
		response: Sockets.Sessions.SetFavorite.Response
	}
	"sessions:getNarratorName": {
		params: Sockets.Sessions.GetNarratorName.Params
		response: Sockets.Sessions.GetNarratorName.Response
	}
	"sessions:sideCharacterOptions": {
		params: Sockets.Sessions.SideCharacterOptions.Params
		response: Sockets.Sessions.SideCharacterOptions.Response
	}
	"sessions:list:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:delete:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:create:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:setFavorite:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"sessions:update:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:get:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:addPersona": {
		params: Sockets.Sessions.AddPersona.Params
		response: Sockets.Sessions.AddPersona.Response
	}
	"sessions:addPersona:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:addGuest": {
		params: Sockets.Sessions.AddGuest.Params
		response: Sockets.Sessions.AddGuest.Response
	}
	"sessions:addGuest:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:removeGuest": {
		params: Sockets.Sessions.RemoveGuest.Params
		response: Sockets.Sessions.RemoveGuest.Response
	}
	"sessions:removeGuest:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	// Take a prepared turn (§4.7) — Continue, and the picker.
	"sessions:fireTurn": {
		params: Sockets.Sessions.FireTurn.Params
		response: Sockets.Sessions.FireTurn.Response
	}
	"sessions:fireTurn:error": {
		params: never
		response: Sockets.Sessions.FireTurn.Response
	}
	// 🚧 Back · Forward (RF fix 5): the session's forward stack.
	"sessions:rewindTurn": {
		params: Sockets.Sessions.RewindTurn.Params
		response: Sockets.Sessions.RewindTurn.Response
	}
	"sessions:rewindTurn:error": {
		params: never
		response: Sockets.Sessions.RewindTurn.Response
	}
	"sessions:forwardTurn": {
		params: Sockets.Sessions.ForwardTurn.Params
		response: Sockets.Sessions.ForwardTurn.Response
	}
	"sessions:forwardTurn:error": {
		params: never
		response: Sockets.Sessions.ForwardTurn.Response
	}
	// Regenerate the last turn, as a whole (`core#retake`, lair pass R2).
	"sessions:retakeTurn": {
		params: Sockets.Sessions.RetakeTurn.Params
		response: Sockets.Sessions.RetakeTurn.Response
	}
	"sessions:retakeTurn:error": {
		params: never
		response: Sockets.Sessions.RetakeTurn.Response
	}
	"sessions:promptTokenCount": {
		params: Sockets.Sessions.PromptTokenCount.Params
		response: Sockets.Sessions.PromptTokenCount.Response
	}
	"sessions:branch": {
		params: Sockets.Sessions.Branch.Params
		response: Sockets.Sessions.Branch.Response
	}
	"sessions:branch:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	// 🚧 pr-6 (B §B-4): Share as a lorebook (was createLorebookFromPhantom) and Merge ‹book› into these notes.
	"sessions:shareAsLorebook": {
		params: Sockets.Sessions.ShareAsLorebook.Params
		response: Sockets.Sessions.ShareAsLorebook.Response
	}
	"sessions:shareAsLorebook:error": {
		params: never
		response: Sockets.Sessions.ShareAsLorebook.Response
	}
	"sessions:foldInParent": {
		params: Sockets.Sessions.FoldInParent.Params
		response: Sockets.Sessions.FoldInParent.Response
	}
	"sessions:foldInParent:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	// 🚧 pr-6 (B §B-5, §B-6): Archive · Unarchive · Close out (also the catch-up offer's press).
	"sessions:archive": {
		params: Sockets.Sessions.Archive.Params
		response: Sockets.Sessions.Archive.Response
	}
	"sessions:archive:error": {
		params: never
		response: Sockets.Sessions.Archive.Response
	}
	"sessions:unarchive": {
		params: Sockets.Sessions.Unarchive.Params
		response: Sockets.Sessions.Unarchive.Response
	}
	"sessions:unarchive:error": {
		params: never
		response: Sockets.Sessions.Unarchive.Response
	}
	"sessions:closeOut": {
		params: Sockets.Sessions.CloseOut.Params
		response: Sockets.Sessions.CloseOut.Response
	}
	"sessions:closeOut:error": {
		params: never
		response: Sockets.Sessions.CloseOut.Response
	}
	"sessions:revisionNotice": {
		params: Sockets.Sessions.RevisionNotice.Params
		response: Sockets.Sessions.RevisionNotice.Response
	}
	"sessions:revisionNotice:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:overlayItems": {
		params: Sockets.Sessions.OverlayItems.Params
		response: Sockets.Sessions.OverlayItems.Response
	}
	"sessions:overlayItems:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:applyOverlay": {
		params: Sockets.Sessions.ApplyOverlay.Params
		response: Sockets.Sessions.ApplyOverlay.Response
	}
	"sessions:applyOverlay:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:appliedBatches": {
		params: Sockets.Sessions.AppliedBatches.Params
		response: Sockets.Sessions.AppliedBatches.Response
	}
	"sessions:appliedBatches:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:takeBackApply": {
		params: Sockets.Sessions.TakeBackApply.Params
		response: Sockets.Sessions.TakeBackApply.Response
	}
	"sessions:takeBackApply:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"sessions:reassignRemovedParticipant": {
		params: Sockets.Sessions.ReassignRemovedParticipant.Params
		response: Sockets.Sessions.ReassignRemovedParticipant.Response
	}
	"sessions:reassignRemovedParticipant:error": {
		params: never
		response: Sockets.ErrorResponse
	}

	// Session Message events
	"sessionMessages:sendPersonaMessage": {
		params: Sockets.SessionMessages.SendPersonaMessage.Params
		response: Sockets.SessionMessages.SendPersonaMessage.Response
	}
	"sessionMessages:sendCharacterMessage": {
		params: Sockets.SessionMessages.SendCharacterMessage.Params
		response: Sockets.SessionMessages.SendCharacterMessage.Response
	}
	"sessionMessages:update": {
		params: Sockets.SessionMessages.Update.Params
		response: Sockets.SessionMessages.Update.Response
	}
	"sessionMessages:delete": {
		params: Sockets.SessionMessages.Delete.Params
		response: Sockets.SessionMessages.Delete.Response
	}
	"sessionMessages:regenerate": {
		params: Sockets.SessionMessages.Regenerate.Params
		response: Sockets.SessionMessages.Regenerate.Response
	}
	"sessionMessages:extend": {
		params: Sockets.SessionMessages.Extend.Params
		response: Sockets.SessionMessages.Extend.Response
	}
	"sessions:authorsNote": {
		params: Sockets.Sessions.AuthorsNote.Params
		response: Sockets.Sessions.AuthorsNote.Response
	}
	"sessions:authorsNote:error": {
		params: never
		response: Sockets.Sessions.AuthorsNote.Response
	}
	"sessions:setAuthorsNote": {
		params: Sockets.Sessions.SetAuthorsNote.Params
		response: Sockets.Sessions.SetAuthorsNote.Response
	}
	"sessions:setAuthorsNote:error": {
		params: never
		response: Sockets.Sessions.SetAuthorsNote.Response
	}
	// 🚧 Backdrop (DESIGN-image-generation §6.4): set or clear, and the push.
	"sessions:setBackdrop": {
		params: Sockets.Sessions.SetBackdrop.Params
		response: Sockets.Sessions.SetBackdrop.Response
	}
	"sessions:setBackdrop:error": {
		params: never
		response: Sockets.Sessions.SetBackdrop.Response
	}
	"sessions:backdropChanged": {
		params: never
		response: Sockets.Sessions.BackdropChanged.Response
	}
	// 🚧 Chronicle (W3): the session's story clock, read and moved.
	"sessions:storyClock": {
		params: Sockets.Sessions.StoryClock.Params
		response: Sockets.Sessions.StoryClock.Response
	}
	"sessions:storyClock:error": {
		params: never
		response: Sockets.Sessions.StoryClock.Response
	}
	"sessions:setStoryClock": {
		params: Sockets.Sessions.SetStoryClock.Params
		response: Sockets.Sessions.SetStoryClock.Response
	}
	"sessions:setStoryClock:error": {
		params: never
		response: Sockets.Sessions.SetStoryClock.Response
	}
	// 🚧 Places (W4): the session's places and the ways between them.
	"sessions:places": {
		params: Sockets.Sessions.Places.Params
		response: Sockets.Sessions.Places.Response
	}
	"sessions:places:error": {
		params: never
		response: Sockets.Sessions.Places.Response
	}
	// 🚧 Stats (F2): one stat's trail in the session.
	"sessions:statTrail": {
		params: Sockets.Sessions.StatTrail.Params
		response: Sockets.Sessions.StatTrail.Response
	}
	"sessions:statTrail:error": {
		params: never
		response: Sockets.Sessions.StatTrail.Response
	}
	// Server-pushed only: a session's stored genre fields moved.
	"sessions:genreFieldsChanged": {
		params: never
		response: Sockets.Sessions.GenreFieldsChanged.Response
	}
	"sessions:setSpriteSet": {
		params: Sockets.Sessions.SetSpriteSet.Params
		response: Sockets.Sessions.SetSpriteSet.Response
	}
	"sessions:spriteSetChanged": {
		params: Sockets.Sessions.SetSpriteSet.Params
		response: Sockets.Sessions.SetSpriteSet.Response
	}
	"characters:testSprite": {
		params: Sockets.Characters.TestSprite.Params
		response: Sockets.Characters.TestSprite.Response
	}
	"characters:previewSpriteFill": {
		params: Sockets.Characters.PreviewSpriteFill.Params
		response: Sockets.Characters.PreviewSpriteFill.Response
	}
	"characters:fillSprites": {
		params: Sockets.Characters.FillSprites.Params
		response: Sockets.Characters.FillSprites.Response
	}
	"characters:previewSpriteFill:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:fillSprites:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:expressSprite": {
		params: Sockets.Characters.ExpressSprite.Params
		response: Sockets.Characters.ExpressSprite.Response
	}
	"characters:expressSprite:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// Server-pushed only: a fill's progress, until `done` or `failed`.
	"characters:spriteFill": {
		params: Sockets.Characters.SpriteFill.Progress
		response: Sockets.Characters.SpriteFill.Progress
	}
	// 🚧 Generate portrait (I8).
	"characters:previewPortrait": {
		params: Sockets.Characters.PreviewPortrait.Params
		response: Sockets.Characters.PreviewPortrait.Response
	}
	"characters:generatePortrait": {
		params: Sockets.Characters.GeneratePortrait.Params
		response: Sockets.Characters.GeneratePortrait.Response
	}
	"characters:setLikenessImage": {
		params: Sockets.Characters.SetLikenessImage.Params
		response: Sockets.Characters.SetLikenessImage.Response
	}
	"characters:previewPortrait:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:generatePortrait:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:setLikenessImage:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// 🚧 Describe from image (D1).
	"characters:describeLikeness": {
		params: Sockets.Characters.DescribeLikeness.Params
		response: Sockets.Characters.DescribeLikeness.Response
	}
	"characters:describeLikeness:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// Server-pushed only: a portrait's progress, until `done` or `failed`.
	"characters:portrait": {
		params: Sockets.Characters.Portrait.Progress
		response: Sockets.Characters.Portrait.Progress
	}
	"sessionMessages:setSprite": {
		params: Sockets.SessionMessages.SetSprite.Params
		response: Sockets.SessionMessages.SetSprite.Response
	}
	"sessionMessages:swipeLeft": {
		params: Sockets.SessionMessages.SwipeLeft.Params
		response: Sockets.SessionMessages.SwipeLeft.Response
	}
	"sessionMessages:swipeRight": {
		params: Sockets.SessionMessages.SwipeRight.Params
		response: Sockets.SessionMessages.SwipeRight.Response
	}
	"sessionMessages:cancel": {
		params: Sockets.SessionMessages.Cancel.Params
		response: Sockets.SessionMessages.Cancel.Response
	}

	// Legacy events (should be migrated) - temporarily using any types
	sessionMessage: {
		params: Sockets.SessionMessage.Call
		response: Sockets.SessionMessage.Response
	}
	"sessionMessage:error": {
		params: never
		response: Sockets.SessionMessage.Response
	}
	// A mid-stream frame of one row (pushed, never asked); the row settles as `sessionMessage`.
	sessionMessageDelta: {
		params: never
		response: Sockets.SessionMessageDelta.Response
	}
	lorebookBindingList: {
		params: any
		response: any
	}
	ollamaModelsList: {
		params: any
		response: any
	}
	ollamaListRunningModels: {
		params: any
		response: any
	}

	// Sampling Config events
	// Invites (plan 27 §3).
	"invites:list": {
		params: Sockets.Invites.List.Params
		response: Sockets.Invites.List.Response
	}
	"invites:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"invites:create": {
		params: Sockets.Invites.Create.Params
		response: Sockets.Invites.Create.Response
	}
	"invites:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"invites:revoke": {
		params: Sockets.Invites.Revoke.Params
		response: Sockets.Invites.Revoke.Response
	}
	"invites:revoke:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	"systemSettings:updateRequireTwoFactor": {
		params: Sockets.SystemSettings.UpdateRequireTwoFactor.Params
		response: Sockets.SystemSettings.UpdateRequireTwoFactor.Response
	}
	"systemSettings:updateRequireTwoFactor:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Account setup (plan 27 §1).
	"account:setupState": {
		params: Sockets.Account.SetupState.Params
		response: Sockets.Account.SetupState.Response
	}
	"account:setupState:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"account:setPassword": {
		params: Sockets.Account.SetPassword.Params
		response: Sockets.Account.SetPassword.Response
	}
	"account:setPassword:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Two-factor authentication (plan 26 §10).
	"totp:status": {
		params: Sockets.Totp.Status.Params
		response: Sockets.Totp.Status.Response
	}
	"totp:enroll:begin": {
		params: Sockets.Totp.EnrollBegin.Params
		response: Sockets.Totp.EnrollBegin.Response
	}
	"totp:enroll:confirm": {
		params: Sockets.Totp.EnrollConfirm.Params
		response: Sockets.Totp.EnrollConfirm.Response
	}
	"totp:verify": {
		params: Sockets.Totp.Verify.Params
		response: Sockets.Totp.Verify.Response
	}
	"totp:regenerateCodes": {
		params: Sockets.Totp.RegenerateCodes.Params
		response: Sockets.Totp.RegenerateCodes.Response
	}
	"totp:disable": {
		params: Sockets.Totp.Disable.Params
		response: Sockets.Totp.Disable.Response
	}
	"totp:adminClear": {
		params: Sockets.Totp.AdminClear.Params
		response: Sockets.Totp.AdminClear.Response
	}
	"totp:status:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"totp:enroll:begin:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"totp:enroll:confirm:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"totp:verify:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"totp:regenerateCodes:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"totp:disable:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"totp:adminClear:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Allowed hosts (plan 26 §9) — read-only surface.
	"allowedHosts:get": {
		params: Sockets.AllowedHosts.Get.Params
		response: Sockets.AllowedHosts.Get.Response
	}
	"allowedHosts:get:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Backups (PLAN-pglite-recovery P2) — admin only. No restore event: see
	// the Backups namespace in shared/sockets/types.ts.
	"backups:list": {
		params: Sockets.Backups.List.Params
		response: Sockets.Backups.List.Response
	}
	"backups:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"backups:create": {
		params: Sockets.Backups.Create.Params
		response: Sockets.Backups.Create.Response
	}
	"backups:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"backups:delete": {
		params: Sockets.Backups.Delete.Params
		response: Sockets.Backups.Delete.Response
	}
	"backups:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Updates (Admin › Updates) — admin only; every reply is the whole State.
	"updates:get": {
		params: Sockets.Updates.Params
		response: Sockets.Updates.State
	}
	"updates:get:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"updates:download": {
		params: Sockets.Updates.Params
		response: Sockets.Updates.State
	}
	"updates:download:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"updates:cancel": {
		params: Sockets.Updates.Params
		response: Sockets.Updates.State
	}
	"updates:cancel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"updates:discard": {
		params: Sockets.Updates.Params
		response: Sockets.Updates.State
	}
	"updates:discard:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"updates:apply": {
		params: Sockets.Updates.Params
		response: Sockets.Updates.State
	}
	"updates:apply:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"updates:progress": {
		params: Sockets.Updates.Params
		response: Sockets.Updates.State
	}

	// Tunnels (plan 26) — its own namespace, never folded into Connections.
	"tunnels:get": {
		params: Sockets.Tunnels.Get.Params
		response: Sockets.Tunnels.Get.Response
	}
	"tunnels:updateConfig": {
		params: Sockets.Tunnels.UpdateConfig.Params
		response: Sockets.Tunnels.UpdateConfig.Response
	}
	"tunnels:enable": {
		params: Sockets.Tunnels.Enable.Params
		response: Sockets.Tunnels.Enable.Response
	}
	"tunnels:disable": {
		params: Sockets.Tunnels.Disable.Params
		response: Sockets.Tunnels.Disable.Response
	}
	"tunnels:get:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"tunnels:updateConfig:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"tunnels:enable:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"tunnels:disable:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// 🚧 Workflows (DESIGN-image-generation §4.12) — admin-only.
	"workflows:list": {
		params: Sockets.Workflows.List.Params
		response: Sockets.Workflows.List.Response
	}
	"workflows:get": {
		params: Sockets.Workflows.Get.Params
		response: Sockets.Workflows.Get.Response
	}
	"workflows:create": {
		params: Sockets.Workflows.Create.Params
		response: Sockets.Workflows.Create.Response
	}
	"workflows:update": {
		params: Sockets.Workflows.Update.Params
		response: Sockets.Workflows.Update.Response
	}
	"workflows:delete": {
		params: Sockets.Workflows.Delete.Params
		response: Sockets.Workflows.Delete.Response
	}
	"workflows:duplicate": {
		params: Sockets.Workflows.Duplicate.Params
		response: Sockets.Workflows.Duplicate.Response
	}
	"workflows:export": {
		params: Sockets.Workflows.Export.Params
		response: Sockets.Workflows.Export.Response
	}
	"workflows:import": {
		params: Sockets.Workflows.Import.Params
		response: Sockets.Workflows.Import.Response
	}
	"workflows:fit": {
		params: Sockets.Workflows.Fit.Params
		response: Sockets.Workflows.Fit.Response
	}
	"workflows:validate": {
		params: Sockets.Workflows.Validate.Params
		response: Sockets.Workflows.Validate.Response
	}
	"workflows:onServer": {
		params: Sockets.Workflows.OnServer.Params
		response: Sockets.Workflows.OnServer.Response
	}
	"workflows:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"workflows:update:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"workflows:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"workflows:duplicate:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"workflows:export:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"workflows:import:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"workflows:fit:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"workflows:validate:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"workflows:onServer:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"samplingConfigs:list": {
		params: Sockets.SamplingConfigs.List.Params
		response: Sockets.SamplingConfigs.List.Response
	}
	"samplingConfigs:get": {
		params: Sockets.SamplingConfigs.Get.Params
		response: Sockets.SamplingConfigs.Get.Response
	}
	"samplingConfigs:create": {
		params: Sockets.SamplingConfigs.Create.Params
		response: Sockets.SamplingConfigs.Create.Response
	}
	// Both of these have been EMITTED by the server for a while (see
	// samplingConfigs.ts) with nothing able to listen: an interest key is keyed
	// on this map, so declaring `"samplingConfigs:create:error"` was a type
	// error and every one of these errors could only reach the generic toast.
	// Registered so the sidebar can render a name collision inline, where the
	// name that collided is. No new namespace: `ErrorResponse` is exactly what
	// both handlers emit. `:get:error` and `:delete:error` are emitted too and
	// deliberately left off — a toast is the right home for those.
	"samplingConfigs:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"samplingConfigs:update": {
		params: Sockets.SamplingConfigs.Update.Params
		response: Sockets.SamplingConfigs.Update.Response
	}
	"samplingConfigs:update:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"samplingConfigs:delete": {
		params: Sockets.SamplingConfigs.Delete.Params
		response: Sockets.SamplingConfigs.Delete.Response
	}
	"samplingConfigs:setDefaultFor": {
		params: Sockets.SamplingConfigs.SetDefaultFor.Params
		response: Sockets.SamplingConfigs.SetDefaultFor.Response
	}
	// Emitted by the server since `setDefaultFor` was built; registered so a
	// job's sheet can put its radio back when a pick is refused. The toast
	// stays Layout's catch-all's (not in HANDLED_ERROR_EVENTS).
	"samplingConfigs:setDefaultFor:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"samplingConfigs:usedBy": {
		params: Sockets.SamplingConfigs.UsedBy.Params
		response: Sockets.SamplingConfigs.UsedBy.Response
	}

	// Pipeline events — the pipeline view (05 §0a) and the management page.
	"pipelines:list": {
		params: Sockets.Pipelines.List.Params
		response: Sockets.Pipelines.List.Response
	}
	"pipelines:get": {
		params: Sockets.Pipelines.Get.Params
		response: Sockets.Pipelines.Get.Response
	}
	// Every mutation answers on "pipelines:get" with the whole resolved view.
	// One write can move more than one thing on screen — clearing an option
	// reveals whatever it was shadowing — so acknowledging just the field that
	// changed would leave the panel disagreeing with the database.
	"pipelines:setOption": {
		params: Sockets.Pipelines.SetOption.Params
		response: Sockets.Pipelines.SetOption.Response
	}
	"pipelines:setOption:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:clearOption": {
		params: Sockets.Pipelines.ClearOption.Params
		response: Sockets.Pipelines.ClearOption.Response
	}
	// "Reset all" — one delete of the configuration's rows rather than a loop
	// of clears over the ones the panel happened to have loaded. Answers on
	// `pipelines:get` like every other mutation.
	"pipelines:setOptions": {
		params: Sockets.Pipelines.SetOptions.Params
		response: Sockets.Pipelines.SetOptions.Response
	}
	"pipelines:setOptions:error": {
		params: Sockets.Pipelines.SetOptions.Response
		response: Sockets.Pipelines.SetOptions.Response
	}
	"pipelines:run": {
		params: Sockets.Pipelines.Run.Params
		response: Sockets.Pipelines.Run.Response
	}
	"pipelines:run:error": {
		params: Sockets.Pipelines.Run.Response
		response: Sockets.Pipelines.Run.Response
	}
	// Retrieval, explained (design §9). A projection OF the receipt rather
	// than a second read of it: `pipelines:run` already carries the raw blob,
	// and a panel that pulled decisions out of it client-side would be a
	// second copy of what a decision means. Owner-scoped exactly like the
	// receipt it explains.
	"pipelines:runExplain": {
		params: Sockets.Pipelines.RunExplain.Params
		response: Sockets.Pipelines.RunExplain.Response
	}
	"pipelines:runExplain:error": {
		params: never
		response: { error?: string }
	}
	// The same explanation, asked from the composer about a turn that has not
	// happened yet — a real preview run against the draft in the box. Answered
	// on a button rather than on a keystroke: a turn is a real run with a real
	// embedding call behind it (`EntryFireTest`'s rule).
	"pipelines:previewRetrieval": {
		params: Sockets.Pipelines.PreviewRetrieval.Params
		response: Sockets.Pipelines.PreviewRetrieval.Response
	}
	// The handler answers its own refusals on the channel above, with the
	// sentence saying which one it was; this is `register()`'s synthesised
	// fallback for a throw it did not expect, listened to so the panel stops
	// waiting rather than spinning forever.
	"pipelines:previewRetrieval:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	// And the same explanation addressed the way a reader asks for it: by the
	// message, not by a run id they were never given. Gated on the session
	// (owner or guest), so a participant can read why a reply in their own
	// conversation said what it said.
	"pipelines:messageExplain": {
		params: Sockets.Pipelines.MessageExplain.Params
		response: Sockets.Pipelines.MessageExplain.Response
	}
	"pipelines:messageExplain:error": {
		params: never
		response: { error?: string }
	}
	// Which runs produced a given row, asked from the row rather than from the
	// workspace: the gallery is looking at an image and wants to know what made
	// it. Gated on the artifact — the media handlers' own owner check for a
	// file, the session for a message — never on who owns the run.
	"pipelines:artifactRuns": {
		params: Sockets.Pipelines.ArtifactRuns.Params
		response: Sockets.Pipelines.ArtifactRuns.Response
	}
	"pipelines:artifactRuns:error": {
		params: never
		response: Sockets.Pipelines.ArtifactRuns.Response
	}
	// Everything that has ever fired in one session — the aggregate the single
	// run's explanation cannot give, because a decision belongs to a turn.
	// Gated twice: the session must be reachable (owner or guest) and the runs
	// summed are the asker's own.
	"pipelines:sessionEntryUsage": {
		params: Sockets.Pipelines.SessionEntryUsage.Params
		response: Sockets.Pipelines.SessionEntryUsage.Response
	}
	"pipelines:sessionEntryUsage:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:clearOption:error": {
		params: never
		response: { error?: string }
	}
	// What publishing a new version did to a configuration. Read on its own
	// event rather than with the view: the view is re-emitted by every write,
	// and a banner that came back on each refresh could not be dismissed.
	// A dismissal answers here too, with what is left.
	"pipelines:promptWording": {
		params: Sockets.Pipelines.PromptWording.Params
		response: Sockets.Pipelines.PromptWording.Response
	}
	"pipelines:promptWording:error": {
		params: never
		response: Sockets.Pipelines.PromptWording.Response
	}
	"pipelines:createPrompt": {
		params: Sockets.Pipelines.CreatePrompt.Params
		response: Sockets.Pipelines.CreatePrompt.Response
	}
	"pipelines:createPrompt:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:clonePrompt": {
		params: Sockets.Pipelines.ClonePrompt.Params
		response: Sockets.Pipelines.ClonePrompt.Response
	}
	"pipelines:clonePrompt:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:updatePrompt": {
		params: Sockets.Pipelines.UpdatePrompt.Params
		response: Sockets.Pipelines.UpdatePrompt.Response
	}
	"pipelines:updatePrompt:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:deletePrompt": {
		params: Sockets.Pipelines.DeletePrompt.Params
		response: Sockets.Pipelines.DeletePrompt.Response
	}
	"pipelines:deletePrompt:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:library": {
		params: Sockets.Pipelines.Library.Params
		response: Sockets.Pipelines.Library.Response
	}
	"pipelines:library:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:libraryCreateTemplate": {
		params: Sockets.Pipelines.LibraryTemplateWrite.CreateParams
		response: Sockets.Pipelines.LibraryTemplateWrite.Response
	}
	"pipelines:libraryCreateTemplate:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:libraryCloneTemplate": {
		params: Sockets.Pipelines.LibraryTemplateWrite.CloneParams
		response: Sockets.Pipelines.LibraryTemplateWrite.Response
	}
	"pipelines:libraryCloneTemplate:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:libraryUpdateTemplate": {
		params: Sockets.Pipelines.LibraryTemplateWrite.UpdateParams
		response: Sockets.Pipelines.LibraryTemplateWrite.Response
	}
	"pipelines:libraryUpdateTemplate:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:libraryDeleteTemplate": {
		params: Sockets.Pipelines.LibraryTemplateWrite.DeleteParams
		response: Sockets.Pipelines.LibraryTemplateWrite.Response
	}
	"pipelines:libraryDeleteTemplate:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:libraryClonePrompt": {
		params: Sockets.Pipelines.LibraryPromptWrite.CloneParams
		response: Sockets.Pipelines.LibraryPromptWrite.Response
	}
	"pipelines:libraryClonePrompt:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:libraryUpdatePrompt": {
		params: Sockets.Pipelines.LibraryPromptWrite.UpdateParams
		response: Sockets.Pipelines.LibraryPromptWrite.Response
	}
	"pipelines:libraryUpdatePrompt:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:libraryDeletePrompt": {
		params: Sockets.Pipelines.LibraryPromptWrite.DeleteParams
		response: Sockets.Pipelines.LibraryPromptWrite.Response
	}
	"pipelines:libraryDeletePrompt:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:scripts": {
		params: Sockets.Pipelines.Scripts.Params
		response: Sockets.Pipelines.Scripts.Response
	}
	"pipelines:scripts:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:createScript": {
		params: Sockets.Pipelines.ScriptWrite.CreateParams
		response: Sockets.Pipelines.ScriptWrite.Response
	}
	"pipelines:createScript:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:cloneScript": {
		params: Sockets.Pipelines.ScriptWrite.CloneParams
		response: Sockets.Pipelines.ScriptWrite.Response
	}
	"pipelines:cloneScript:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:updateScript": {
		params: Sockets.Pipelines.ScriptWrite.UpdateParams
		response: Sockets.Pipelines.ScriptWrite.Response
	}
	"pipelines:updateScript:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:deleteScript": {
		params: Sockets.Pipelines.ScriptWrite.DeleteParams
		response: Sockets.Pipelines.ScriptWrite.Response
	}
	"pipelines:deleteScript:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:exportScripts": {
		params: Sockets.Pipelines.ScriptShare.ExportParams
		response: Sockets.Pipelines.ScriptShare.ExportResponse
	}
	"pipelines:exportScripts:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:importScripts": {
		params: Sockets.Pipelines.ScriptShare.ImportParams
		response: Sockets.Pipelines.ScriptShare.ImportResponse
	}
	"pipelines:importScripts:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:createContextTemplate": {
		params: Sockets.Pipelines.CreateContextTemplate.Params
		response: Sockets.Pipelines.CreateContextTemplate.Response
	}
	"pipelines:createContextTemplate:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:cloneContextTemplate": {
		params: Sockets.Pipelines.CloneContextTemplate.Params
		response: Sockets.Pipelines.CloneContextTemplate.Response
	}
	"pipelines:cloneContextTemplate:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:updateContextTemplate": {
		params: Sockets.Pipelines.UpdateContextTemplate.Params
		response: Sockets.Pipelines.UpdateContextTemplate.Response
	}
	"pipelines:updateContextTemplate:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:deleteContextTemplate": {
		params: Sockets.Pipelines.DeleteContextTemplate.Params
		response: Sockets.Pipelines.DeleteContextTemplate.Response
	}
	"pipelines:deleteContextTemplate:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:previewTemplate": {
		params: Sockets.Pipelines.PreviewTemplate.Params
		response: Sockets.Pipelines.PreviewTemplate.Response
	}
	"pipelines:previewTemplate:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:templateVariableLayouts": {
		params: Sockets.Pipelines.VariableLayouts.ForTemplate.Params
		response: Sockets.Pipelines.VariableLayouts.ForTemplate.Response
	}
	"pipelines:templateVariableLayouts:error": {
		params: never
		response: Sockets.Pipelines.VariableLayouts.ForTemplate.Refusal
	}
	"pipelines:leftoverPicks": {
		params: Sockets.Pipelines.LeftoverPicks.Params
		response: Sockets.Pipelines.LeftoverPicks.Response
	}
	"pipelines:leftoverPicks:error": {
		params: never
		response: Sockets.Pipelines.LeftoverPicks.Refusal
	}
	"pipelines:clearLeftoverPick": {
		params: Sockets.Pipelines.ClearLeftoverPick.Params
		response: Sockets.Pipelines.ClearLeftoverPick.Response
	}
	"pipelines:clearLeftoverPick:error": {
		params: never
		response: Sockets.Pipelines.LeftoverPicks.Refusal
	}
	"pipelines:moveLeftoversIntoTemplate": {
		params: Sockets.Pipelines.MoveLeftoversIntoTemplate.Params
		response: Sockets.Pipelines.MoveLeftoversIntoTemplate.Response
	}
	"pipelines:moveLeftoversIntoTemplate:error": {
		params: never
		response: Sockets.Pipelines.MoveLeftoversIntoTemplate.Refusal
	}
	"pipelines:libraryVariables": {
		params: Sockets.Pipelines.VariableLayouts.List.Params
		response: Sockets.Pipelines.VariableLayouts.List.Response
	}
	"pipelines:libraryVariables:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:libraryVariable": {
		params: Sockets.Pipelines.VariableLayouts.One.Params
		response: Sockets.Pipelines.VariableLayouts.One.Response
	}
	"pipelines:libraryVariable:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:librarySetPubLayout": {
		params: Sockets.Pipelines.VariableLayouts.SetPub.Params
		response: Sockets.Pipelines.VariableLayouts.SetPub.Response
	}
	"pipelines:librarySetPubLayout:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:libraryUseEverywhereCounts": {
		params: Sockets.Pipelines.VariableLayouts.UseEverywhereCounts.Params
		response: Sockets.Pipelines.VariableLayouts.UseEverywhereCounts.Response
	}
	"pipelines:libraryUseEverywhereCounts:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:presetVariableLayouts": {
		params: Sockets.Pipelines.PresetVariableLayouts.Params
		response: Sockets.Pipelines.PresetVariableLayouts.Response
	}
	"pipelines:presetVariableLayouts:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:setPresetVariableLayout": {
		params: Sockets.Pipelines.SetPresetVariableLayout.Params
		response: Sockets.Pipelines.SetPresetVariableLayout.Response
	}
	"pipelines:setPresetVariableLayout:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:stampVariableTemplateReference": {
		params: Sockets.Pipelines.StampVariableTemplateReference.Params
		response: Sockets.Pipelines.StampVariableTemplateReference.Response
	}
	"pipelines:stampVariableTemplateReference:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:reviews": {
		params: Sockets.Pipelines.Reviews.Params
		response: Sockets.Pipelines.Reviews.Response
	}
	"pipelines:resolveReview": {
		params: Sockets.Pipelines.ResolveReview.Params
		response: Sockets.Pipelines.ResolveReview.Response
	}
	"pipelines:resolveReview:error": {
		params: never
		response: { error?: string; id?: string }
	}
	"pipelines:reviewRequested": {
		params: never
		response: Sockets.Pipelines.PendingReview
	}
	"pipelines:reviewClosed": {
		params: never
		response: { id: string }
	}
	"pipelines:capPauses": {
		params: Sockets.Pipelines.CapPauses.Params
		response: Sockets.Pipelines.CapPauses.Response
	}
	"pipelines:resolveCapPause": {
		params: Sockets.Pipelines.ResolveCapPause.Params
		response: Sockets.Pipelines.ResolveCapPause.Response
	}
	"pipelines:resolveCapPause:error": {
		params: never
		response: { error?: string; id?: string }
	}
	"pipelines:eventMap": {
		params: Sockets.Pipelines.EventMap.Params
		response: Sockets.Pipelines.EventMap.Response
	}
	"pipelines:eventMap:error": {
		params: never
		response: Sockets.Pipelines.EventMap.Response
	}
	"pipelines:capPauseRequested": {
		params: never
		response: Sockets.Pipelines.CapPause
	}
	"pipelines:capPauseClosed": {
		params: never
		response: { id: string }
	}
	"pipelines:detail": {
		params: Sockets.Pipelines.Detail.Params
		response: Sockets.Pipelines.Detail.Response
	}
	"pipelines:detail:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:document": {
		params: Sockets.Pipelines.Document.Params
		response: Sockets.Pipelines.Document.Response
	}
	"pipelines:document:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:draft:get": {
		params: Sockets.Pipelines.DraftGet.Params
		response: Sockets.Pipelines.DraftGet.Response
	}
	"pipelines:draft:get:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:draft:put": {
		params: Sockets.Pipelines.DraftPut.Params
		response: Sockets.Pipelines.DraftPut.Response
	}
	"pipelines:draft:put:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:draft:discard": {
		params: Sockets.Pipelines.DraftDiscard.Params
		response: Sockets.Pipelines.DraftDiscard.Response
	}
	"pipelines:draft:discard:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:draft:preview": {
		params: Sockets.Pipelines.DraftPreview.Params
		response: Sockets.Pipelines.DraftPreview.Response
	}
	"pipelines:draft:preview:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:draft:publish": {
		params: Sockets.Pipelines.DraftPublish.Params
		response: Sockets.Pipelines.DraftPublish.Response
	}
	"pipelines:draft:publish:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:catalogue": {
		params: Sockets.Pipelines.Catalogue.Params
		response: Sockets.Pipelines.Catalogue.Response
	}
	"pipelines:catalogue:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:composite:save": {
		params: Sockets.Pipelines.CompositeSave.Params
		response: Sockets.Pipelines.CompositeSave.Response
	}
	"pipelines:composite:save:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:composite:delete": {
		params: Sockets.Pipelines.CompositeDelete.Params
		response: Sockets.Pipelines.CompositeDelete.Response
	}
	"pipelines:composite:delete:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:fork": {
		params: Sockets.Pipelines.Fork.Params
		response: Sockets.Pipelines.Fork.Response
	}
	"pipelines:fork:error": {
		params: never
		response: { error?: string }
	}
	"pipelines:runs": {
		params: Sockets.Pipelines.Runs.Params
		response: Sockets.Pipelines.Runs.Response
	}

	// Completion template events (the delimiters a prompt is wrapped in)
	"completionTemplates:list": {
		params: Sockets.CompletionTemplates.List.Params
		response: Sockets.CompletionTemplates.List.Response
	}
	"completionTemplates:get": {
		params: Sockets.CompletionTemplates.Get.Params
		response: Sockets.CompletionTemplates.Get.Response
	}
	"completionTemplates:get:error": {
		params: never
		response: { error?: string }
	}
	"completionTemplates:create": {
		params: Sockets.CompletionTemplates.Create.Params
		response: Sockets.CompletionTemplates.Create.Response
	}
	"completionTemplates:create:error": {
		params: never
		response: { error?: string }
	}
	"completionTemplates:update": {
		params: Sockets.CompletionTemplates.Update.Params
		response: Sockets.CompletionTemplates.Update.Response
	}
	"completionTemplates:update:error": {
		params: never
		response: { error?: string }
	}
	"completionTemplates:delete": {
		params: Sockets.CompletionTemplates.Delete.Params
		response: Sockets.CompletionTemplates.Delete.Response
	}
	"completionTemplates:delete:error": {
		params: never
		response: { error?: string }
	}
	"completionTemplates:clone": {
		params: Sockets.CompletionTemplates.Clone.Params
		response: Sockets.CompletionTemplates.Clone.Response
	}
	"completionTemplates:clone:error": {
		params: never
		response: { error?: string }
	}
	"completionTemplates:options": {
		params: Sockets.CompletionTemplates.Options.Params
		response: Sockets.CompletionTemplates.Options.Response
	}

	// audio.cpp, run by Serene Pub events (🚧 provisional)
	"audiocpp:getSettings": {
		params: Sockets.AudioCpp.GetSettings.Params
		response: Sockets.AudioCpp.GetSettings.Response
	}
	"audiocpp:updateSettings": {
		params: Sockets.AudioCpp.UpdateSettings.Params
		response: Sockets.AudioCpp.UpdateSettings.Response
	}
	"audiocpp:listBinaryVariants": {
		params: Sockets.AudioCpp.ListBinaryVariants.Params
		response: Sockets.AudioCpp.ListBinaryVariants.Response
	}
	"audiocpp:listReleaseVersions": {
		params: Sockets.AudioCpp.ListReleaseVersions.Params
		response: Sockets.AudioCpp.ListReleaseVersions.Response
	}
	"audiocpp:downloadBinary": {
		params: Sockets.AudioCpp.DownloadBinary.Params
		response: Sockets.AudioCpp.DownloadBinary.Response
	}
	"audiocpp:cancelBinaryDownload": {
		params: Sockets.AudioCpp.CancelBinaryDownload.Params
		response: Sockets.AudioCpp.CancelBinaryDownload.Response
	}
	"audiocpp:installState": {
		params: Sockets.AudioCpp.InstallState.Params
		response: Sockets.AudioCpp.InstallState.Response
	}
	"audiocpp:listPackages": {
		params: Sockets.AudioCpp.ListPackages.Params
		response: Sockets.AudioCpp.ListPackages.Response
	}
	"audiocpp:downloadPackage": {
		params: Sockets.AudioCpp.DownloadPackage.Params
		response: Sockets.AudioCpp.DownloadPackage.Response
	}
	"audiocpp:cancelPackageDownload": {
		params: Sockets.AudioCpp.CancelPackageDownload.Params
		response: Sockets.AudioCpp.CancelPackageDownload.Response
	}
	"audiocpp:removePackage": {
		params: Sockets.AudioCpp.RemovePackage.Params
		response: Sockets.AudioCpp.RemovePackage.Response
	}
	"audiocpp:setPackageEnabled": {
		params: Sockets.AudioCpp.SetPackageEnabled.Params
		response: Sockets.AudioCpp.SetPackageEnabled.Response
	}
	"audiocpp:confirmFamily": {
		params: Sockets.AudioCpp.ConfirmFamily.Params
		response: Sockets.AudioCpp.ConfirmFamily.Response
	}
	"audiocpp:getStatus": {
		params: Sockets.AudioCpp.GetStatus.Params
		response: Sockets.AudioCpp.GetStatus.Response
	}
	"audiocpp:start": {
		params: Sockets.AudioCpp.Start.Params
		response: Sockets.AudioCpp.Start.Response
	}
	"audiocpp:stop": {
		params: Sockets.AudioCpp.Stop.Params
		response: Sockets.AudioCpp.Stop.Response
	}
	"audiocpp:restart": {
		params: Sockets.AudioCpp.Restart.Params
		response: Sockets.AudioCpp.Restart.Response
	}
	"audiocpp:binaryDownloadProgress": {
		params: never
		response: Sockets.AudioCpp.BinaryDownloadProgress.Response
	}
	"audiocpp:packageDownloadProgress": {
		params: never
		response: Sockets.AudioCpp.PackageDownloadProgress.Response
	}
	"audiocpp:subprocessStatus": {
		params: never
		response: Sockets.AudioCpp.SubprocessStatus.Response
	}
	"audiocpp:getSettings:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:updateSettings:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:listBinaryVariants:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:listReleaseVersions:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:downloadBinary:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:cancelBinaryDownload:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:installState:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:listPackages:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:downloadPackage:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:cancelPackageDownload:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:removePackage:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:setPackageEnabled:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:confirmFamily:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:getStatus:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:start:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:stop:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"audiocpp:restart:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// KoboldCPP events
	"koboldcpp:setBaseUrl": {
		params: Sockets.KoboldCPP.SetBaseUrl.Params
		response: Sockets.KoboldCPP.SetBaseUrl.Response
	}
	"koboldcpp:setModelsDir": {
		params: Sockets.KoboldCPP.SetModelsDir.Params
		response: Sockets.KoboldCPP.SetModelsDir.Response
	}
	"koboldcpp:searchModels": {
		params: Sockets.KoboldCPP.SearchModels.Params
		response: Sockets.KoboldCPP.SearchModels.Response
	}
	"koboldcpp:downloadModel": {
		params: Sockets.KoboldCPP.DownloadModel.Params
		response: Sockets.KoboldCPP.DownloadModel.Response
	}
	"koboldcpp:cancelDownload": {
		params: Sockets.KoboldCPP.CancelDownload.Params
		response: Sockets.KoboldCPP.CancelDownload.Response
	}
	"koboldcpp:getDownloadProgress": {
		params: Sockets.KoboldCPP.GetDownloadProgress.Params
		response: Sockets.KoboldCPP.GetDownloadProgress.Response
	}
	"koboldcpp:clearDownloadHistory": {
		params: Sockets.KoboldCPP.ClearDownloadHistory.Params
		response: Sockets.KoboldCPP.ClearDownloadHistory.Response
	}
	"koboldcpp:version": {
		params: Sockets.KoboldCPP.Version.Params
		response: Sockets.KoboldCPP.Version.Response
	}
	"koboldcpp:isUpdateAvailable": {
		params: Sockets.KoboldCPP.IsUpdateAvailable.Params
		response: Sockets.KoboldCPP.IsUpdateAvailable.Response
	}
	"koboldcpp:listModels": {
		params: Sockets.KoboldCPP.ListModels.Params
		response: Sockets.KoboldCPP.ListModels.Response
	}
	"koboldcpp:loadModel": {
		params: Sockets.KoboldCPP.LoadModel.Params
		response: Sockets.KoboldCPP.LoadModel.Response
	}
	"koboldcpp:connectModel": {
		params: Sockets.KoboldCPP.ConnectModel.Params
		response: Sockets.KoboldCPP.ConnectModel.Response
	}
	// Its image counterpart: ensures this file as an `image-gen` model on the
	// managed endpoint and registers it as the text->image default. Both write
	// one `connection_defaults` row — text under `text->text`, image under
	// `text->image`.
	"koboldcpp:connectImageModel": {
		params: Sockets.KoboldCPP.ConnectImageModel.Params
		response: Sockets.KoboldCPP.ConnectImageModel.Response
	}
	// The embeddings counterpart ensures an `embeddings` model row and answers
	// the pair WITHOUT starring it: the embedding star moves through
	// `connections:setDefault`, behind its re-index confirmation.
	"koboldcpp:connectEmbeddingModel": {
		params: Sockets.KoboldCPP.ConnectEmbeddingModel.Params
		response: Sockets.KoboldCPP.ConnectEmbeddingModel.Response
	}
	"koboldcpp:perf": {
		params: Sockets.KoboldCPP.Perf.Params
		response: Sockets.KoboldCPP.Perf.Response
	}
	"koboldcpp:getLoadedConfig": {
		params: Sockets.KoboldCPP.GetLoadedConfig.Params
		response: Sockets.KoboldCPP.GetLoadedConfig.Response
	}
	// Managed mode events
	"koboldcpp:setManagedMode": {
		params: Sockets.KoboldCPP.SetManagedMode.Params
		response: Sockets.KoboldCPP.SetManagedMode.Response
	}
	"koboldcpp:setManagedPort": {
		params: Sockets.KoboldCPP.SetManagedPort.Params
		response: Sockets.KoboldCPP.SetManagedPort.Response
	}
	"koboldcpp:setManagedBinaryDir": {
		params: Sockets.KoboldCPP.SetManagedBinaryDir.Params
		response: Sockets.KoboldCPP.SetManagedBinaryDir.Response
	}
	"koboldcpp:setManagedAdminPassword": {
		params: Sockets.KoboldCPP.SetManagedAdminPassword.Params
		response: Sockets.KoboldCPP.SetManagedAdminPassword.Response
	}
	"koboldcpp:setModelTtl": {
		params: Sockets.KoboldCPP.SetModelTtl.Params
		response: Sockets.KoboldCPP.SetModelTtl.Response
	}
	"koboldcpp:setCoLoad": {
		params: Sockets.KoboldCPP.SetCoLoad.Params
		response: Sockets.KoboldCPP.SetCoLoad.Response
	}
	"koboldcpp:listBinaryVariants": {
		params: Sockets.KoboldCPP.ListBinaryVariants.Params
		response: Sockets.KoboldCPP.ListBinaryVariants.Response
	}
	"koboldcpp:downloadBinary": {
		params: Sockets.KoboldCPP.DownloadBinary.Params
		response: Sockets.KoboldCPP.DownloadBinary.Response
	}
	"koboldcpp:getBinaryDownloadProgress": {
		params: Sockets.KoboldCPP.GetBinaryDownloadProgress.Params
		response: Sockets.KoboldCPP.GetBinaryDownloadProgress.Response
	}
	"koboldcpp:cancelBinaryDownload": {
		params: Sockets.KoboldCPP.CancelBinaryDownload.Params
		response: Sockets.KoboldCPP.CancelBinaryDownload.Response
	}
	"koboldcpp:startSubprocess": {
		params: Sockets.KoboldCPP.StartSubprocess.Params
		response: Sockets.KoboldCPP.StartSubprocess.Response
	}
	"koboldcpp:stopSubprocess": {
		params: Sockets.KoboldCPP.StopSubprocess.Params
		response: Sockets.KoboldCPP.StopSubprocess.Response
	}
	"koboldcpp:getSubprocessStatus": {
		params: Sockets.KoboldCPP.GetSubprocessStatus.Params
		response: Sockets.KoboldCPP.GetSubprocessStatus.Response
	}
	"koboldcpp:unloadModel": {
		params: Sockets.KoboldCPP.UnloadModel.Params
		response: Sockets.KoboldCPP.UnloadModel.Response
	}
	"koboldcpp:deleteModel": {
		params: Sockets.KoboldCPP.DeleteModel.Params
		response: Sockets.KoboldCPP.DeleteModel.Response
	}
	"koboldcpp:deleteModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:connectModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// A dedicated :error because the failure is user-visible and specific — the
	// chosen file went missing, or is not a tracked complete image model — and
	// the Models tab has to say which, not just fail to change state.
	"koboldcpp:connectImageModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:connectEmbeddingModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:setBaseUrl:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:version:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:isUpdateAvailable:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:perf:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:searchModels:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:downloadModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:recommendedModels": {
		params: Sockets.KoboldCPP.RecommendedModels.Params
		response: Sockets.KoboldCPP.RecommendedModels.Response
	}
	"koboldcpp:recommendedModels:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// The "It's a text model" / "It's an image model" override on an Unverified
	// row. Writes kind_source "user", which nothing automatic may then overwrite.
	"koboldcpp:setModelKind": {
		params: Sockets.KoboldCPP.SetModelKind.Params
		response: Sockets.KoboldCPP.SetModelKind.Response
	}
	"koboldcpp:downloadProgress": {
		params: never
		response: Sockets.KoboldCPP.DownloadProgress.Response
	}
	"koboldcpp:setSubprocessTimeout": {
		params: Sockets.KoboldCPP.SetSubprocessTimeout.Params
		response: Sockets.KoboldCPP.SetSubprocessTimeout.Response
	}
	"koboldcpp:listReleaseVersions": {
		params: Sockets.KoboldCPP.ListReleaseVersions.Params
		response: Sockets.KoboldCPP.ListReleaseVersions.Response
	}
	"koboldcpp:listReleaseVersions:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:listBinaryVariants:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:checkManagedBinaryUpdate": {
		params: Sockets.KoboldCPP.CheckManagedBinaryUpdate.Params
		response: Sockets.KoboldCPP.CheckManagedBinaryUpdate.Response
	}
	"koboldcpp:checkManagedBinaryUpdate:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:binaryDownloadProgress": {
		params: never
		response: Sockets.KoboldCPP.BinaryDownloadProgress.Response
	}
	"koboldcpp:startSubprocess:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"koboldcpp:subprocessStatus": {
		params: never
		response: Sockets.KoboldCPP.SubprocessStatus.Response
	}
	"koboldcpp:setManagedMode:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Ollama events
	"ollama:setBaseUrl": {
		params: Sockets.Ollama.SetBaseUrl.Params
		response: Sockets.Ollama.SetBaseUrl.Response
	}
	"ollama:modelsList": {
		params: Sockets.Ollama.ModelsList.Params
		response: Sockets.Ollama.ModelsList.Response
	}
	"ollama:deleteModel": {
		params: Sockets.Ollama.DeleteModel.Params
		response: Sockets.Ollama.DeleteModel.Response
	}
	"ollama:deleteModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"ollama:connectModel": {
		params: Sockets.Ollama.ConnectModel.Params
		response: Sockets.Ollama.ConnectModel.Response
	}
	"ollama:connectModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"ollama:pullModel": {
		params: Sockets.Ollama.PullModel.Params
		response: Sockets.Ollama.PullModel.Response
	}
	"ollama:version": {
		params: Sockets.Ollama.Version.Params
		response: Sockets.Ollama.Version.Response
	}
	"ollama:version:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"ollama:setBaseUrl:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"ollama:pullModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"ollama:listRunningModels": {
		params: Sockets.Ollama.ListRunningModels.Params
		response: Sockets.Ollama.ListRunningModels.Response
	}
	"ollama:isUpdateAvailable": {
		params: Sockets.Ollama.IsUpdateAvailable.Params
		response: Sockets.Ollama.IsUpdateAvailable.Response
	}
	"ollama:isUpdateAvailable:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"ollama:searchAvailableModels": {
		params: Sockets.Ollama.SearchAvailableModels.Params
		response: Sockets.Ollama.SearchAvailableModels.Response
	}
	"ollama:searchAvailableModels:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"ollama:clearDownloadHistory": {
		params: Sockets.Ollama.ClearDownloadHistory.Params
		response: Sockets.Ollama.ClearDownloadHistory.Response
	}
	"ollama:cancelPull": {
		params: Sockets.Ollama.CancelPull.Params
		response: Sockets.Ollama.CancelPull.Response
	}
	"ollama:getDownloadProgress": {
		params: Sockets.Ollama.GetDownloadProgress.Params
		response: Sockets.Ollama.GetDownloadProgress.Response
	}
	"ollama:recommendedModels": {
		params: Sockets.Ollama.RecommendedModels.Params
		response: Sockets.Ollama.RecommendedModels.Response
	}
	// The pull's progress push — emitted from inside `ollama:pullModel`'s
	// stream loop (src/lib/server/sockets/ollama.ts), never requested on its
	// own. Spelled inside the family so the `ollama:` restricted interest
	// prefix covers it like every other admin-only push.
	"ollama:pullProgress": {
		params: never
		response: Sockets.Ollama.PullProgress.Response
	}

	// System Settings events
	"systemSettings:get": {
		params: Sockets.SystemSettings.Get.Params
		response: Sockets.SystemSettings.Get.Response
	}
	"systemSettings:updateOllamaManagerEnabled": {
		params: Sockets.SystemSettings.UpdateOllamaManagerEnabled.Params
		response: Sockets.SystemSettings.UpdateOllamaManagerEnabled.Response
	}
	"systemSettings:updateKoboldCppManagerEnabled": {
		params: Sockets.SystemSettings.UpdateKoboldCppManagerEnabled.Params
		response: Sockets.SystemSettings.UpdateKoboldCppManagerEnabled.Response
	}
	"systemSettings:updateAccountsEnabled": {
		params: Sockets.SystemSettings.UpdateAccountsEnabled.Params
		response: Sockets.SystemSettings.UpdateAccountsEnabled.Response
	}
	"systemSettings:updateAccountsEnabled:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"systemSettings:updateRoutineCaps": {
		params: Sockets.SystemSettings.UpdateRoutineCaps.Params
		response: Sockets.SystemSettings.UpdateRoutineCaps.Response
	}
	"userSettings:updateRoutineCaps": {
		params: Sockets.UserSettings.UpdateRoutineCaps.Params
		response: Sockets.UserSettings.UpdateRoutineCaps.Response
	}
	"systemSettings:updateScriptsEnabled": {
		params: Sockets.SystemSettings.UpdateScriptsEnabled.Params
		response: Sockets.SystemSettings.UpdateScriptsEnabled.Response
	}
	"systemSettings:updateBackupSettings": {
		params: Sockets.SystemSettings.UpdateBackupSettings.Params
		response: Sockets.SystemSettings.UpdateBackupSettings.Response
	}
	"systemSettings:updateBackupSettings:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"systemSettings:updateContextDebuggingEnabled": {
		params: Sockets.SystemSettings.UpdateContextDebuggingEnabled.Params
		response: Sockets.SystemSettings.UpdateContextDebuggingEnabled.Response
	}
	"systemSettings:updateStepTimeLimitsOff": {
		params: Sockets.SystemSettings.UpdateStepTimeLimitsOff.Params
		response: Sockets.SystemSettings.UpdateStepTimeLimitsOff.Response
	}
	"systemSettings:getOwnerSlug": {
		params: Sockets.SystemSettings.GetOwnerSlug.Params
		response: Sockets.SystemSettings.GetOwnerSlug.Response
	}
	"systemSettings:getOwnerSlug:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"systemSettings:updateOwnerSlug": {
		params: Sockets.SystemSettings.UpdateOwnerSlug.Params
		response: Sockets.SystemSettings.UpdateOwnerSlug.Response
	}
	"systemSettings:updateOwnerSlug:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"systemSettings:updateDefaultLanguage": {
		params: Sockets.SystemSettings.UpdateDefaultLanguage.Params
		response: Sockets.SystemSettings.UpdateDefaultLanguage.Response
	}
	"systemSettings:updateDefaultLanguage:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"systemSettings:updateLoreWriteModeDefault": {
		params: Sockets.SystemSettings.UpdateLoreWriteModeDefault.Params
		response: Sockets.SystemSettings.UpdateLoreWriteModeDefault.Response
	}
	"systemSettings:updateLoreWriteModeDefault:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"systemSettings:updateMessagingEnabled": {
		params: Sockets.SystemSettings.UpdateMessagingEnabled.Params
		response: Sockets.SystemSettings.UpdateMessagingEnabled.Response
	}
	"systemSettings:updateMessagingEnabled:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"systemSettings:updateAutoTranslate": {
		params: Sockets.SystemSettings.UpdateAutoTranslate.Params
		response: Sockets.SystemSettings.UpdateAutoTranslate.Response
	}
	"systemSettings:updateAutoTranslate:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// UI language events (R5)
	"language:catalog": {
		params: Sockets.Language.Catalog.Params
		response: Sockets.Language.Catalog.Response
	}

	// Vectorization events
	"ner:status": {
		params: Sockets.Ner.Status.Params
		response: Sockets.Ner.Status.Response
	}
	"ner:unloadModel": {
		params: Sockets.Ner.UnloadModel.Params
		response: Sockets.Ner.UnloadModel.Response
	}
	"vectorization:listModels": {
		params: Sockets.Vectorization.ListModels.Params
		response: Sockets.Vectorization.ListModels.Response
	}
	"vectorization:loadModel": {
		params: Sockets.Vectorization.LoadModel.Params
		response: Sockets.Vectorization.LoadModel.Response
	}
	"vectorization:reindexCost": {
		params: Sockets.Vectorization.ReindexCost.Params
		response: Sockets.Vectorization.ReindexCost.Response
	}
	// Synthesised by `register()` on a throw: a non-admin, or a count that
	// failed. A screen waiting on the price to save settles on it.
	"vectorization:reindexCost:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"vectorization:startQueue": {
		params: Sockets.Vectorization.StartQueue.Params
		response: Sockets.Vectorization.StartQueue.Response
	}
	"vectorization:stopQueue": {
		params: Sockets.Vectorization.StopQueue.Params
		response: Sockets.Vectorization.StopQueue.Response
	}
	"vectorization:status": {
		params: Sockets.Vectorization.Status.Params
		response: Sockets.Vectorization.Status.Response
	}
	"vectorization:unloadModel": {
		params: Sockets.Vectorization.UnloadModel.Params
		response: Sockets.Vectorization.UnloadModel.Response
	}
	"vectorization:progress": {
		params: Sockets.Vectorization.Progress.Params
		response: Sockets.Vectorization.Progress.Response
	}
	"vectorization:itemUpdated": {
		params: Sockets.Vectorization.ItemUpdated.Params
		response: Sockets.Vectorization.ItemUpdated.Response
	}
	"vectorization:modelDownloadProgress": {
		params: Sockets.Vectorization.ModelDownloadProgress.Params
		response: Sockets.Vectorization.ModelDownloadProgress.Response
	}
	"vectorization:loadModel:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"vectorization:checkRagStatus": {
		params: Sockets.Vectorization.CheckRagStatus.Params
		response: Sockets.Vectorization.CheckRagStatus.Response
	}
	"vectorization:checkRagStatus:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"vectorization:setSessionRagIgnored": {
		params: Sockets.Vectorization.SetSessionRagIgnored.Params
		response: Sockets.Vectorization.SetSessionRagIgnored.Response
	}
	"vectorization:setSessionRagIgnored:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"vectorization:getQueue": {
		params: Sockets.Vectorization.GetQueue.Params
		response: Sockets.Vectorization.GetQueue.Response
	}
	"vectorization:addToQueue": {
		params: Sockets.Vectorization.AddToQueue.Params
		response: Sockets.Vectorization.AddToQueue.Response
	}
	"vectorization:moveQueueGroup": {
		params: Sockets.Vectorization.MoveQueueGroup.Params
		response: Sockets.Vectorization.MoveQueueGroup.Response
	}
	"vectorization:removeFromQueue": {
		params: Sockets.Vectorization.RemoveFromQueue.Params
		response: Sockets.Vectorization.RemoveFromQueue.Response
	}

	// User Settings events
	"userSettings:get": {
		params: Sockets.UserSettings.Get.Params
		response: Sockets.UserSettings.Get.Response
	}
	"userSettings:listBackgrounds": {
		params: Sockets.UserSettings.ListBackgrounds.Params
		response: Sockets.UserSettings.ListBackgrounds.Response
	}
	"userSettings:uploadBackground": {
		params: Sockets.UserSettings.UploadBackground.Params
		response: Sockets.UserSettings.UploadBackground.Response
	}
	"userSettings:uploadBackground:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"userSettings:deleteBackground": {
		params: Sockets.UserSettings.DeleteBackground.Params
		response: Sockets.UserSettings.DeleteBackground.Response
	}
	"userSettings:updateBackground": {
		params: Sockets.UserSettings.UpdateBackground.Params
		response: Sockets.UserSettings.UpdateBackground.Response
	}
	"userSettings:updateShowHomePageBanner": {
		params: Sockets.UserSettings.UpdateShowHomePageBanner.Params
		response: Sockets.UserSettings.UpdateShowHomePageBanner.Response
	}
	"userSettings:updateStartFavourites": {
		params: Sockets.UserSettings.UpdateStartFavourites.Params
		response: Sockets.UserSettings.UpdateStartFavourites.Response
	}
	"userSettings:updateCharaVaultIncludeNsfw": {
		params: Sockets.UserSettings.UpdateCharaVaultIncludeNsfw.Params
		response: Sockets.UserSettings.UpdateCharaVaultIncludeNsfw.Response
	}
	"userSettings:updateCharaVaultIncludeNsfw:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"userSettings:updateEasyCharacterCreation": {
		params: Sockets.UserSettings.UpdateEasyCharacterCreation.Params
		response: Sockets.UserSettings.UpdateEasyCharacterCreation.Response
	}
	"userSettings:updateShowAdvancedControls": {
		params: Sockets.UserSettings.UpdateShowAdvancedControls.Params
		response: Sockets.UserSettings.UpdateShowAdvancedControls.Response
	}
	"userSettings:updateShowAllCharacterFields": {
		params: Sockets.UserSettings.UpdateShowAllCharacterFields.Params
		response: Sockets.UserSettings.UpdateShowAllCharacterFields.Response
	}
	"userSettings:updateSpokenPlayback": {
		params: Sockets.UserSettings.UpdateSpokenPlayback.Params
		response: Sockets.UserSettings.UpdateSpokenPlayback.Response
	}
	"userSettings:updateTheme": {
		params: Sockets.UserSettings.UpdateTheme.Params
		response: Sockets.UserSettings.UpdateTheme.Response
	}
	"userSettings:updateDarkMode": {
		params: Sockets.UserSettings.UpdateDarkMode.Params
		response: Sockets.UserSettings.UpdateDarkMode.Response
	}
	"userSettings:updateLanguage": {
		params: Sockets.UserSettings.UpdateLanguage.Params
		response: Sockets.UserSettings.UpdateLanguage.Response
	}
	"userSettings:updateLanguage:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"userSettings:updateLoreWriteMode": {
		params: Sockets.UserSettings.UpdateLoreWriteMode.Params
		response: Sockets.UserSettings.UpdateLoreWriteMode.Response
	}
	"userSettings:updateLoreWriteMode:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Lorebook events
	// 🚧 pr-6 (B §B-3, R-f): the viewer's own books, for the Lorebooks view's "Session notes" — never a picker's.
	"lorebooks:sessionNotes": {
		params: Sockets.Lorebooks.SessionNotes.Params
		response: Sockets.Lorebooks.SessionNotes.Response
	}
	"lorebooks:list": {
		params: Sockets.Lorebooks.List.Params
		response: Sockets.Lorebooks.List.Response
	}
	"lorebooks:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:get": {
		params: Sockets.Lorebooks.Get.Params
		response: Sockets.Lorebooks.Get.Response
	}
	// 🚧 RF fix 4: an entry note's Revert / Keep.
	"lorebooks:settleImprint": {
		params: Sockets.Lorebooks.SettleImprint.Params
		response: Sockets.Lorebooks.SettleImprint.Response
	}
	"lorebooks:settleImprint:error": {
		params: never
		response: Sockets.Lorebooks.SettleImprint.ErrorResponse
	}
	// `refusable()`'s refusal, sent to the asking tab alone.
	"lorebooks:get:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"lorebooks:create": {
		params: Sockets.Lorebooks.Create.Params
		response: Sockets.Lorebooks.Create.Response
	}
	"lorebooks:rulesChoices": {
		params: Sockets.Lorebooks.RulesChoices.Params
		response: Sockets.Lorebooks.RulesChoices.Response
	}
	"lorebooks:rulesChoices:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"starterKits:list": {
		params: Sockets.StarterKits.List.Params
		response: Sockets.StarterKits.List.Response
	}
	// `refusable()`'s refusal, sent to the asking tab alone.
	"starterKits:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"starterKits:saveFromBook": {
		params: Sockets.StarterKits.SaveFromBook.Params
		response: Sockets.StarterKits.SaveFromBook.Response
	}
	// `refusable()`'s refusal, sent to the asking tab alone.
	"starterKits:saveFromBook:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"starterKits:clone": {
		params: Sockets.StarterKits.Clone.Params
		response: Sockets.StarterKits.Clone.Response
	}
	// `refusable()`'s refusal, sent to the asking tab alone.
	"starterKits:clone:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"starterKits:delete": {
		params: Sockets.StarterKits.Delete.Params
		response: Sockets.StarterKits.Delete.Response
	}
	// `refusable()`'s refusal, sent to the asking tab alone.
	"starterKits:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// Synthesised by `register()` on a throw — see `entries:update:error`.
	"lorebooks:create:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	"lorebooks:update": {
		params: Sockets.Lorebooks.Update.Params
		response: Sockets.Lorebooks.Update.Response
	}
	// `refusable()`'s refusal, sent to the asking tab alone.
	"lorebooks:update:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"lorebooks:delete": {
		params: Sockets.Lorebooks.Delete.Params
		response: Sockets.Lorebooks.Delete.Response
	}
	"lorebooks:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.Lorebooks.Delete.Response
	}
	"lorebooks:duplicate": {
		params: Sockets.Lorebooks.Duplicate.Params
		response: Sockets.Lorebooks.Duplicate.Response
	}
	"lorebooks:lines": {
		params: Sockets.Lorebooks.Lines.Params
		response: Sockets.Lorebooks.Lines.Response
	}
	"lorebooks:lines:error": {
		params: never
		response: { error?: string }
	}
	"lorebooks:lineSpans": {
		params: Sockets.Lorebooks.LineSpans.Params
		response: Sockets.Lorebooks.LineSpans.Response
	}
	"lorebooks:lineSpans:error": {
		params: never
		response: { error?: string }
	}
	"lorebooks:storyTime": {
		params: Sockets.Lorebooks.StoryTime.Params
		response: Sockets.Lorebooks.StoryTime.Response
	}
	"lorebooks:storyTime:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:checkCalendar": {
		params: Sockets.Lorebooks.CheckCalendar.Params
		response: Sockets.Lorebooks.CheckCalendar.Response
	}
	"lorebooks:checkCalendar:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:setCalendar": {
		params: Sockets.Lorebooks.SetCalendar.Params
		response: Sockets.Lorebooks.SetCalendar.Response
	}
	"lorebooks:setCalendar:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:setClock": {
		params: Sockets.Lorebooks.SetClock.Params
		response: Sockets.Lorebooks.SetClock.Response
	}
	"lorebooks:setClock:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:duplicate:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:import": {
		params: Sockets.Lorebooks.Import.Params
		response: Sockets.Lorebooks.Import.Response
	}
	"lorebooks:import:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:importResolve": {
		params: Sockets.Lorebooks.ImportResolve.Params
		response: Sockets.Lorebooks.ImportResolve.Response
	}
	"lorebooks:importResolve:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:export": {
		params: Sockets.Lorebooks.Export.Params
		response: Sockets.Lorebooks.Export.Response
	}
	"lorebooks:export:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:createBinding": {
		params: Sockets.Lorebooks.CreateBinding.Params
		response: Sockets.Lorebooks.CreateBinding.Response
	}
	// `refusable()`'s sentence when the create is refused.
	"lorebooks:createBinding:error": {
		params: never
		response: { error?: string }
	}
	"lorebooks:updateBinding": {
		params: Sockets.Lorebooks.UpdateBinding.Params
		response: Sockets.Lorebooks.UpdateBinding.Response
	}
	// Synthesised by `register()` on a throw; the cast board awaits it.
	"lorebooks:updateBinding:error": {
		params: never
		response: { error?: string }
	}
	// A cast member's face, uploaded to the book (PLAN-cast-retold-fields).
	"lorebooks:uploadMemberFace": {
		params: Sockets.Lorebooks.UploadMemberFace.Params
		response: Sockets.Lorebooks.UploadMemberFace.Response
	}
	"lorebooks:uploadMemberFace:error": {
		params: never
		response: { error?: string }
	}
	"lorebooks:listMemberFaces": {
		params: Sockets.Lorebooks.ListMemberFaces.Params
		response: Sockets.Lorebooks.ListMemberFaces.Response
	}
	"lorebooks:listMemberFaces:error": {
		params: never
		response: { error?: string }
	}
	"lorebooks:resolveOrCreateBindingByName": {
		params: Sockets.Lorebooks.ResolveOrCreateBindingByName.Params
		response: Sockets.Lorebooks.ResolveOrCreateBindingByName.Response
	}
	"lorebooks:resolveOrCreateBindingByName:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:bindingList": {
		params: Sockets.Lorebooks.BindingList.Params
		response: Sockets.Lorebooks.BindingList.Response
	}
	"lorebooks:bindingsForCharacter": {
		params: Sockets.Lorebooks.BindingsForCharacter.Params
		response: Sockets.Lorebooks.BindingsForCharacter.Response
	}
	"lorebooks:bindingsForCharacter:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// 🚧 Update ‹member› to card ‹label›: the member moves to its card's current version.
	"lorebooks:updateMemberToCardVersion": {
		params: Sockets.Lorebooks.UpdateMemberToCardVersion.Params
		response: Sockets.Lorebooks.UpdateMemberToCardVersion.Response
	}
	"lorebooks:updateMemberToCardVersion:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:memberOfSeat": {
		params: Sockets.Lorebooks.MemberOfSeat.Params
		response: Sockets.Lorebooks.MemberOfSeat.Response
	}
	"lorebooks:memberOfSeat:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Binding suggestions — derived candidates, stored decisions
	"bindingSuggestions:list": {
		params: Sockets.BindingSuggestions.List.Params
		response: Sockets.BindingSuggestions.List.Response
	}
	"bindingSuggestions:ignore": {
		params: Sockets.BindingSuggestions.Ignore.Params
		response: Sockets.BindingSuggestions.Ignore.Response
	}
	"bindingSuggestions:unignore": {
		params: Sockets.BindingSuggestions.Unignore.Params
		response: Sockets.BindingSuggestions.Unignore.Response
	}
	"bindingSuggestions:add": {
		params: Sockets.BindingSuggestions.Add.Params
		response: Sockets.BindingSuggestions.Add.Response
	}
	// The handlers refuse by throwing, so `register()` synthesises these — the
	// only channel a refusal ("already added", "name already taken") reaches the
	// manager on. Listened to, or an accepted-then-refused row spins forever.
	"bindingSuggestions:list:error": {
		params: never
		response: { error?: string }
	}
	"bindingSuggestions:ignore:error": {
		params: never
		response: { error?: string }
	}
	"bindingSuggestions:unignore:error": {
		params: never
		response: { error?: string }
	}
	"bindingSuggestions:add:error": {
		params: never
		response: { error?: string }
	}

	// Lorebook entry events — one namespace, every declared type
	// ── Amendments: dated overlays on an entry or a character card ──────────
	// Its own namespace, not `entries:*` — an amendment hangs off either and
	// neither owns the other. Every write answers with the list shape.
	"amendments:list": {
		params: Sockets.Amendments.List.Params
		response: Sockets.Amendments.List.Response
	}
	"amendments:create": {
		params: Sockets.Amendments.Create.Params
		response: Sockets.Amendments.Create.Response
	}
	"amendments:create:error": {
		params: never
		response: { error?: string }
	}
	"amendments:update": {
		params: Sockets.Amendments.Update.Params
		response: Sockets.Amendments.Update.Response
	}
	"amendments:update:error": {
		params: never
		response: { error?: string }
	}
	"amendments:delete": {
		params: Sockets.Amendments.Delete.Params
		response: Sockets.Amendments.Delete.Response
	}
	"amendments:delete:error": {
		params: never
		response: { error?: string }
	}
	"amendments:fork": {
		params: Sockets.Amendments.Fork.Params
		response: Sockets.Amendments.Fork.Response
	}
	"amendments:fork:error": {
		params: never
		response: { error?: string }
	}
	"amendments:renameBranch": {
		params: Sockets.Amendments.RenameBranch.Params
		response: Sockets.Amendments.RenameBranch.Response
	}
	"amendments:renameBranch:error": {
		params: never
		response: { error?: string }
	}
	"amendments:deleteBranch": {
		params: Sockets.Amendments.DeleteBranch.Params
		response: Sockets.Amendments.DeleteBranch.Response
	}
	"amendments:deleteBranch:error": {
		params: never
		response: { error?: string }
	}
	// The refusal is said inside the move dialog (Layout's `HANDLED_ERROR_EVENTS`).
	"amendments:moveDownTheTree": {
		params: Sockets.Amendments.MoveDownTheTree.Params
		response: Sockets.Amendments.MoveDownTheTree.Response
	}
	"amendments:moveDownTheTree:error": {
		params: never
		response: { error?: string; lorebookId?: number }
	}
	"amendments:place": {
		params: Sockets.Amendments.Place.Params
		response: Sockets.Amendments.Place.Response
	}
	"amendments:place:error": {
		params: never
		response: { error?: string }
	}
	"amendments:unplace": {
		params: Sockets.Amendments.Unplace.Params
		response: Sockets.Amendments.Unplace.Response
	}
	"amendments:unplace:error": {
		params: never
		response: { error?: string }
	}
	"entries:list": {
		params: Sockets.Entries.List.Params
		response: Sockets.Entries.List.Response
	}
	// Its refusal (`refusable`): Chronicle's history read waits on it (W3).
	"entries:list:error": {
		params: never
		response: { error?: string }
	}
	"entries:create": {
		params: Sockets.Entries.Create.Params
		response: Sockets.Entries.Create.Response
	}
	// Synthesised by `register()` on a throw — see `entries:update:error`.
	"entries:create:error": {
		params: never
		response: { error?: string }
	}
	"entries:sessionEntries": {
		params: Sockets.Entries.SessionEntries.Params
		response: Sockets.Entries.SessionEntries.Response
	}
	"entries:sessionEntries:error": {
		params: never
		response: Sockets.Entries.SessionEntries.ErrorResponse
	}
	"entries:setMarks": {
		params: Sockets.Entries.SetMarks.Params
		response: Sockets.Entries.SetMarks.Response
	}
	"entries:setMarks:error": {
		params: never
		response: Sockets.Entries.SetMarks.Response
	}
	"entries:update": {
		params: Sockets.Entries.Update.Params
		response: Sockets.Entries.Update.Response
	}
	// Synthesised by `register()` on a throw — the entry handlers refuse by
	// throwing rather than by returning an error field, so a caller that is
	// not the manager itself (the retrieval explanation's levers) has nowhere
	// else to learn the write was refused.
	"entries:update:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	// 🚧 Whether a run in progress may update this entry; asked, never pushed.
	"entries:earmark": {
		params: Sockets.Entries.Earmark.Params
		response: Sockets.Entries.Earmark.Response
	}
	"entries:earmark:error": {
		params: never
		response: Sockets.Entries.Earmark.ErrorResponse
	}
	// 🚧 An entry's Edit history: asked, restored, cleared, counted; never pushed.
	"entries:redlines": {
		params: Sockets.Entries.Redlines.Params
		response: Sockets.Entries.Redlines.Response
	}
	"entries:redlines:error": {
		params: never
		response: Sockets.Entries.Redlines.ErrorResponse
	}
	"entries:restoreRedline": {
		params: Sockets.Entries.RestoreRedline.Params
		response: Sockets.Entries.RestoreRedline.Response
	}
	"entries:restoreRedline:error": {
		params: never
		response: Sockets.Entries.RestoreRedline.ErrorResponse
	}
	"entries:clearRedlines": {
		params: Sockets.Entries.ClearRedlines.Params
		response: Sockets.Entries.ClearRedlines.Response
	}
	"entries:clearRedlines:error": {
		params: never
		response: Sockets.Entries.ClearRedlines.ErrorResponse
	}
	"entries:redlineCount": {
		params: Sockets.Entries.RedlineCount.Params
		response: Sockets.Entries.RedlineCount.Response
	}
	"entries:redlineCount:error": {
		params: never
		response: Sockets.Entries.RedlineCount.ErrorResponse
	}
	// 🚧 A card version's or a cast version's Edit history: asked, restored, cleared; never pushed.
	"characterVersions:redlines": {
		params: Sockets.CharacterVersions.Redlines.Params
		response: Sockets.CharacterVersions.Redlines.Response
	}
	"characterVersions:redlines:error": {
		params: never
		response: Sockets.CharacterVersions.Redlines.ErrorResponse
	}
	"characterVersions:restoreRedline": {
		params: Sockets.CharacterVersions.RestoreRedline.Params
		response: Sockets.CharacterVersions.RestoreRedline.Response
	}
	"characterVersions:restoreRedline:error": {
		params: never
		response: Sockets.CharacterVersions.RestoreRedline.ErrorResponse
	}
	// 🚧 A scene's Edit history: asked and restored; never pushed.
	"scenes:redlines": {
		params: Sockets.Scenes.Redlines.Params
		response: Sockets.Scenes.Redlines.Response
	}
	"scenes:redlines:error": {
		params: never
		response: Sockets.Scenes.Redlines.ErrorResponse
	}
	"scenes:restoreRedline": {
		params: Sockets.Scenes.RestoreRedline.Params
		response: Sockets.Scenes.RestoreRedline.Response
	}
	"scenes:restoreRedline:error": {
		params: never
		response: Sockets.Scenes.RestoreRedline.ErrorResponse
	}
	"characterVersions:clearRedlines": {
		params: Sockets.CharacterVersions.ClearRedlines.Params
		response: Sockets.CharacterVersions.ClearRedlines.Response
	}
	"characterVersions:clearRedlines:error": {
		params: never
		response: Sockets.CharacterVersions.ClearRedlines.ErrorResponse
	}
	"entries:delete": {
		params: Sockets.Entries.Delete.Params
		response: Sockets.Entries.Delete.Response
	}
	// `refusable()`'s refusal, sent to the asking tab alone; echoes the
	// asker's `requestId` so the surface that sent one can claim it.
	"entries:delete:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	"entries:updatePositions": {
		params: Sockets.Entries.UpdatePositions.Params
		response: Sockets.Entries.UpdatePositions.Response
	}
	// `refusable()`'s refusal, sent to the asking tab alone; echoes the book
	// and type so the door that asked can stop waiting on its reorder.
	"entries:updatePositions:error": {
		params: never
		response: { error?: string; lorebookId?: number; typeId?: string }
	}
	"entries:iterateNext": {
		params: Sockets.Entries.IterateNext.Params
		response: Sockets.Entries.IterateNext.Response
	}
	// `refusable()`'s answer, to the asking tab, with the asker's `requestId`.
	"entries:iterateNext:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	// The two reads the lorebook workspace's frame asks for: the navigation
	// column's figures, and the retrieval markers on its rows.
	"entries:types": {
		params: Sockets.Entries.Types.Params
		response: Sockets.Entries.Types.Response
	}
	"entries:types:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"entries:copyFromLibrary": {
		params: Sockets.Entries.CopyFromLibrary.Params
		response: Sockets.Entries.CopyFromLibrary.Response
	}
	"entries:copyFromLibrary:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"lorebooks:library": {
		params: Sockets.Lorebooks.Library.Params
		response: Sockets.Lorebooks.Library.Response
	}
	"lorebooks:library:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"entries:counts": {
		params: Sockets.Entries.Counts.Params
		response: Sockets.Entries.Counts.Response
	}
	"entries:recentDecisions": {
		params: Sockets.Entries.RecentDecisions.Params
		response: Sockets.Entries.RecentDecisions.Response
	}

	// Scenes events
	"scenes:list": {
		params: Sockets.Scenes.List.Params
		response: Sockets.Scenes.List.Response
	}
	"scenes:list:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"scenes:scenedMessageIds": {
		params: Sockets.Scenes.SenedMessageIds.Params
		response: Sockets.Scenes.SenedMessageIds.Response
	}
	"scenes:scenedMessageIds:error": {
		params: never
		response: Sockets.ErrorResponse
	}
	"scenes:listByLorebook": {
		params: Sockets.Scenes.ListByLorebook.Params
		response: Sockets.Scenes.ListByLorebook.Response
	}
	"scenes:create": {
		params: Sockets.Scenes.Create.Params
		response: Sockets.Scenes.Create.Response
	}
	// Synthesised by `register()` on a throw — see `entries:update:error`.
	"scenes:create:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	"scenes:update": {
		params: Sockets.Scenes.Update.Params
		response: Sockets.Scenes.Update.Response
	}
	// Synthesised by `register()` on a throw — see `entries:update:error`.
	// 🚧 Echoes `requestId` when the update carried one (lane E): a scene
	// divider's rename says its own refusal, and Layout's catch-all leaves a
	// refusal that names an asker alone (`HANDLED_WHEN_ASKED_ERROR_EVENTS`).
	"scenes:update:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	"scenes:delete": {
		params: Sockets.Scenes.Delete.Params
		response: Sockets.Scenes.Delete.Response
	}
	// Synthesised by `register()` on a throw — see `entries:update:error`.
	// Layout's catch-all says it — unless it echoes a `requestId` (lane E: a
	// scene divider's *Remove boundary*, which says it in place).
	"scenes:delete:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	// 🚧 Live scenes (PROPOSAL-live-scenes §14): the three boundary writes,
	// each answered on its own name with the scene, then the `scenes:list`
	// and `scenes:scenedMessageIds` cascades; a refusal echoes `requestId`
	// and is said by the asking widget (Layout's HANDLED_ERROR_EVENTS).
	"scenes:open": {
		params: Sockets.Scenes.Open.Params
		response: Sockets.Scenes.Open.Response
	}
	"scenes:open:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	"scenes:close": {
		params: Sockets.Scenes.Close.Params
		response: Sockets.Scenes.Close.Response
	}
	"scenes:close:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	"scenes:moveBoundary": {
		params: Sockets.Scenes.MoveBoundary.Params
		response: Sockets.Scenes.MoveBoundary.Response
	}
	"scenes:moveBoundary:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	// 🚧 Lane E: a live scene joins the one before it on its lane (a
	// divider's *Remove boundary*); its refusal echoes `requestId` and is
	// said by the divider (Layout's HANDLED_ERROR_EVENTS).
	"scenes:merge": {
		params: Sockets.Scenes.Merge.Params
		response: Sockets.Scenes.Merge.Response
	}
	"scenes:merge:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	// 🚧 Live scenes, lane D (PROPOSAL-live-scenes §4–§7): the session's
	// scene cues and settings, a cue decided, background summaries, and the
	// Chronicle's open-scene read.
	"scenes:cues": {
		params: Sockets.Scenes.Cues.Params
		response: Sockets.Scenes.Cues.Response
	}
	"scenes:cues:error": {
		params: never
		response: { error?: string }
	}
	"scenes:decideCue": {
		params: Sockets.Scenes.DecideCue.Params
		response: Sockets.Scenes.DecideCue.Response
	}
	"scenes:decideCue:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	"scenes:processAll": {
		params: Sockets.Scenes.ProcessAll.Params
		response: Sockets.Scenes.ProcessAll.Response
	}
	"scenes:processAll:error": {
		params: never
		response: { error?: string; requestId?: string }
	}
	"scenes:openScenes": {
		params: Sockets.Scenes.OpenScenes.Params
		response: Sockets.Scenes.OpenScenes.Response
	}
	"scenes:openScenes:error": {
		params: never
		response: { error?: string; request?: string }
	}
	"scenes:process": {
		params: Sockets.Scenes.Process.Params
		response: Sockets.Scenes.Process.Response
	}
	"scenes:process:progress": {
		params: never
		response: Sockets.Scenes.Process.Progress
	}
	"scenes:process:complete": {
		params: never
		response: Sockets.Scenes.Process.Response
	}
	"scenes:process:error": {
		params: never
		response: Sockets.Scenes.Process.ErrorResponse
	}
	"scenes:compile": {
		params: Sockets.Scenes.Compile.Params
		response: Sockets.Scenes.Compile.Response
	}
	"scenes:compile:progress": {
		params: never
		response: Sockets.Scenes.Compile.Progress
	}
	"scenes:compile:complete": {
		params: never
		response: Sockets.Scenes.Compile.Response
	}
	"scenes:compile:error": {
		params: never
		response: Sockets.Scenes.Compile.ErrorResponse
	}

	// Media events (28)
	"media:list": {
		params: Sockets.Media.List.Params
		response: Sockets.Media.List.Response
	}
	"media:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"media:regenerateThumbnail": {
		params: Sockets.Media.RegenerateThumbnail.Params
		response: Sockets.Media.RegenerateThumbnail.Response
	}
	"media:regenerateThumbnail:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"media:setFrame": {
		params: Sockets.Media.SetFrame.Params
		response: Sockets.Media.SetFrame.Response
	}
	"media:setFrame:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"media:setVisibility": {
		params: Sockets.Media.SetVisibility.Params
		response: Sockets.Media.SetVisibility.Response
	}
	"media:setVisibility:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"media:delete": {
		params: Sockets.Media.Delete.Params
		response: Sockets.Media.Delete.Response
	}
	"media:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// Storage cleanup (0182). Preview is priced separately from the two cull
	// actions on purpose: an admin sees a count and a size before anything is
	// destroyed, and culling originals is its own louder event rather than a
	// flag on the safe one.
	"media:cleanupPreview": {
		params: Sockets.Media.CleanupPreview.Params
		response: Sockets.Media.CleanupPreview.Response
	}
	"media:cleanupPreview:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"media:cullDerived": {
		params: Sockets.Media.CullDerived.Params
		response: Sockets.Media.CullDerived.Response
	}
	"media:cullDerived:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"media:cullOriginals": {
		params: Sockets.Media.CullOriginals.Params
		response: Sockets.Media.CullOriginals.Response
	}
	"media:cullOriginals:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"media:setCachePolicy": {
		params: Sockets.Media.SetCachePolicy.Params
		response: Sockets.Media.SetCachePolicy.Response
	}
	"media:setCachePolicy:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"media:changed": {
		params: Sockets.Media.Changed.Params
		response: Sockets.Media.Changed.Response
	}
	// 🚧 Spoken lines folded row + retention (speech S8, gated).
	"media:spokenSummary": {
		params: Sockets.Media.SpokenSummary.Params
		response: Sockets.Media.SpokenSummary.Response
	}
	"media:spokenSummary:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"media:clearSpoken": {
		params: Sockets.Media.ClearSpoken.Params
		response: Sockets.Media.ClearSpoken.Response
	}
	"media:clearSpoken:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"media:setKeepSpokenAudio": {
		params: Sockets.Media.SetKeepSpokenAudio.Params
		response: Sockets.Media.SetKeepSpokenAudio.Response
	}
	"media:setKeepSpokenAudio:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// 🚧 The voicebank (speech S4). Admin-gated except `pickable`; every
	// mutation re-pushes `voicebank:list`. Refusals arrive as `<event>:error`.
	"voicebank:list": {
		params: Sockets.Voicebank.List.Params
		response: Sockets.Voicebank.List.Response
	}
	"voicebank:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"voicebank:create": {
		params: Sockets.Voicebank.Create.Params
		response: Sockets.Voicebank.Create.Response
	}
	"voicebank:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"voicebank:update": {
		params: Sockets.Voicebank.Update.Params
		response: Sockets.Voicebank.Update.Response
	}
	"voicebank:update:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"voicebank:delete": {
		params: Sockets.Voicebank.Delete.Params
		response: Sockets.Voicebank.Delete.Response
	}
	"voicebank:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"voicebank:pickable": {
		params: Sockets.Voicebank.Pickable.Params
		response: Sockets.Voicebank.Pickable.Response
	}
	"voicebank:pickable:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// 🚧 The voice try-out: one line spoken inline, stored nowhere; any signed-in person.
	"voicebank:preview": {
		params: Sockets.Voicebank.Preview.Params
		response: Sockets.Voicebank.Preview.Response
	}
	"voicebank:preview:error": {
		params: Sockets.Voicebank.Preview.ErrorResponse
		response: Sockets.Voicebank.Preview.ErrorResponse
	}

	// Tag events
	"tags:list": {
		params: Sockets.Tags.List.Params
		response: Sockets.Tags.List.Response
	}
	"tags:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"tags:create": {
		params: Sockets.Tags.Create.Params
		response: Sockets.Tags.Create.Response
	}
	"tags:update": {
		params: Sockets.Tags.Update.Params
		response: Sockets.Tags.Update.Response
	}
	"tags:delete": {
		params: Sockets.Tags.Delete.Params
		response: Sockets.Tags.Delete.Response
	}
	"tags:create:error": {
		params: Sockets.Tags.Create.Params
		response: Sockets.ErrorResponse
	}
	"tags:update:error": {
		params: Sockets.Tags.Update.Params
		response: Sockets.ErrorResponse
	}
	"tags:delete:error": {
		params: Sockets.Tags.Delete.Params
		response: Sockets.ErrorResponse
	}
	"tags:getRelatedData": {
		params: Sockets.Tags.GetRelatedData.Params
		response: Sockets.Tags.GetRelatedData.Response
	}

	// Narrative Graph events
	"narrativeGraph:list": {
		params: Sockets.NarrativeGraph.List.Params
		response: Sockets.NarrativeGraph.List.Response
	}
	"narrativeGraph:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"narrativeGraph:createRelationship:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"narrativeGraph:updateRelationship:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"narrativeGraph:deleteRelationship:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"narrativeGraph:build": {
		params: Sockets.NarrativeGraph.Build.Params
		response: Sockets.NarrativeGraph.Build.Response
	}
	"narrativeGraph:build:error": {
		params: Sockets.NarrativeGraph.Build.ErrorResponse
		response: Sockets.NarrativeGraph.Build.ErrorResponse
	}
	"narrativeGraph:buildLog": {
		params: Sockets.NarrativeGraph.BuildLogEntry
		response: Sockets.NarrativeGraph.BuildLogEntry
	}
	"narrativeGraph:applyProposal": {
		params: Sockets.NarrativeGraph.ApplyProposal.Params
		response: Sockets.NarrativeGraph.ApplyProposal.Response
	}
	// Deliberately absent from Layout's HANDLED_ERROR_EVENTS: the modal's
	// listener only un-sticks the Apply button, and the catch-all supplies the
	// toast with the server's real message.
	"narrativeGraph:applyProposal:error": {
		params: Sockets.NarrativeGraph.ApplyProposal.ErrorResponse
		response: Sockets.NarrativeGraph.ApplyProposal.ErrorResponse
	}
	"narrativeGraph:deleteNode": {
		params: Sockets.NarrativeGraph.DeleteNode.Params
		response: Sockets.NarrativeGraph.DeleteNode.Response
	}
	// Synthesised by `register()` on a throw; the cast board awaits it.
	"narrativeGraph:deleteNode:error": {
		params: never
		response: { error?: string }
	}
	"narrativeGraph:checkNodeMergeReferences": {
		params: Sockets.NarrativeGraph.CheckNodeMergeReferences.Params
		response: Sockets.NarrativeGraph.CheckNodeMergeReferences.Response
	}
	"narrativeGraph:checkNodeMergeReferences:error": {
		params: never
		response: { error?: string }
	}
	"narrativeGraph:updateRelationship": {
		params: Sockets.NarrativeGraph.UpdateRelationship.Params
		response: { relationship: Sockets.NarrativeGraph.NarrativeRelationship }
	}
	"narrativeGraph:deleteRelationship": {
		params: Sockets.NarrativeGraph.DeleteRelationship.Params
		response: Sockets.NarrativeGraph.DeleteRelationship.Response
	}
	"narrativeGraph:createRelationship": {
		params: Sockets.NarrativeGraph.CreateRelationship.Params
		response: Sockets.NarrativeGraph.CreateRelationship.Response
	}
	// 🚧 Ties on the graph (T1–T4): a rule-fed row's held sides, and Set….
	"narrativeGraph:tieSides": {
		params: Sockets.NarrativeGraph.TieSides.Params
		response: Sockets.NarrativeGraph.TieSides.Response
	}
	"narrativeGraph:tieSides:error": {
		params: never
		response: { error?: string }
	}
	"narrativeGraph:setTieSide": {
		params: Sockets.NarrativeGraph.SetTieSide.Params
		response: Sockets.NarrativeGraph.SetTieSide.Response
	}
	"narrativeGraph:setTieSide:error": {
		params: never
		response: { error?: string }
	}
	"narrativeGraph:mergeNode": {
		params: Sockets.NarrativeGraph.MergeNode.Params
		response: Sockets.NarrativeGraph.MergeNode.Response
	}
	"narrativeGraph:mergeNode:error": {
		params: Sockets.ErrorResponse
		response: Sockets.NarrativeGraph.MergeNode.ErrorResponse
	}
	"narrativeGraph:undoMerge": {
		params: Sockets.NarrativeGraph.UndoMerge.Params
		response: Sockets.NarrativeGraph.UndoMerge.Response
	}
	"narrativeGraph:listMergeLogs": {
		params: Sockets.NarrativeGraph.ListMergeLogs.Params
		response: Sockets.NarrativeGraph.ListMergeLogs.Response
	}
	"narrativeGraph:duplicateCandidates": {
		params: Sockets.NarrativeGraph.DuplicateCandidates.Params
		response: Sockets.NarrativeGraph.DuplicateCandidates.Response
	}
	"narrativeGraph:dismissDuplicate": {
		params: Sockets.NarrativeGraph.DismissDuplicate.Params
		response: Sockets.NarrativeGraph.DismissDuplicate.Response
	}
	"bindingCheck:result": {
		params: never
		response: Sockets.BindingCheck.Result.Response
	}

	// Import events
	"import:sillytavern:startSession": {
		params: Sockets.Import.SillyTavern.StartSession.Params
		response: Sockets.Import.SillyTavern.StartSession.Response
	}
	"import:sillytavern:stageFiles": {
		params: Sockets.Import.SillyTavern.StageFiles.Params
		response: Sockets.Import.SillyTavern.StageFiles.Response
	}
	"import:sillytavern:scan": {
		params: Sockets.Import.SillyTavern.Scan.Params
		response: Sockets.Import.SillyTavern.Scan.Response
	}
	"import:sillytavern:execute": {
		params: Sockets.Import.SillyTavern.Execute.Params
		response: Sockets.Import.SillyTavern.Execute.Response
	}

	"setup:get": {
		params: Record<string, never>
		response: {
			setup: {
				ragStepComplete: boolean
			} | null
		}
	}
	"setup:markComplete": {
		params: { step: "rag" }
		response: {
			setup: {
				ragStepComplete: boolean
			}
		}
	}

	// Task queue events (admin-only)
	"taskQueue:get": {
		params: Record<string, never>
		response: never
	}
	"taskQueue:update": {
		params: never
		response: {
			tasks: Array<{
				id: string
				taskType: string
				connectionName: string
				samplingName: string
				startedAt: string
				sessionId?: number
				lorebookId?: number
				label?: string
			}>
		}
	}

	// Activity events
	"activity:get": {
		params: Record<string, never>
		response: never
	}
	"activity:dismiss": {
		params: Sockets.Activity.Dismiss.Request
		response: never
	}
	"activity:cancel": {
		params: Sockets.Activity.Cancel.Request
		response: never
	}
	"activity:update": {
		params: never
		response: Sockets.Activity.Update.Response
	}

	// Custom Theme events
	"customThemes:list": {
		params: Sockets.CustomThemes.List.Params
		response: Sockets.CustomThemes.List.Response
	}
	"customThemes:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"customThemes:getCss": {
		params: Sockets.CustomThemes.GetCss.Params
		response: Sockets.CustomThemes.GetCss.Response
	}
	"customThemes:save": {
		params: Sockets.CustomThemes.Save.Params
		response: Sockets.CustomThemes.Save.Response
	}
	"customThemes:save:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"customThemes:delete": {
		params: Sockets.CustomThemes.Delete.Params
		response: Sockets.CustomThemes.Delete.Response
	}
	"customThemes:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"customThemes:setPubTheme": {
		params: Sockets.CustomThemes.SetPubTheme.Params
		response: Sockets.CustomThemes.SetPubTheme.Response
	}
	"customThemes:setPubTheme:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Widget styles (PLAN 25) — the skins a session widget wears. Every
	// mutation is answered by an unfiltered `widgetStyles:list` push to the
	// actor, so the client never has to patch a row off a mutation reply.
	"widgetStyles:list": {
		params: Sockets.WidgetStyles.List.Params
		response: Sockets.WidgetStyles.List.Response
	}
	"widgetStyles:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"widgetStyles:create": {
		params: Sockets.WidgetStyles.Create.Params
		response: Sockets.WidgetStyles.Create.Response
	}
	"widgetStyles:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"widgetStyles:update": {
		params: Sockets.WidgetStyles.Update.Params
		response: Sockets.WidgetStyles.Update.Response
	}
	"widgetStyles:update:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"widgetStyles:delete": {
		params: Sockets.WidgetStyles.Delete.Params
		response: Sockets.WidgetStyles.Delete.Response
	}
	"widgetStyles:delete:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"widgetStyles:clone": {
		params: Sockets.WidgetStyles.Clone.Params
		response: Sockets.WidgetStyles.Clone.Response
	}
	"widgetStyles:clone:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Stats and states — the resolved session state, its writes (an item
	// moving is a list change on the inventory stat), and the review gate the model's proposals wait at. Every mutation
	// answers with the whole resolved state and broadcasts `state:changed` to
	// the session, because one edit can move several reads and a client
	// patching a row would be a second resolver.
	"state:get": {
		params: Sockets.State.Get.Params
		response: Sockets.State.Get.Response
	}
	"state:get:error": {
		params: Sockets.State.Get.ErrorResponse
		response: Sockets.State.Get.ErrorResponse
	}
	"state:set": {
		params: Sockets.State.Set.Params
		response: Sockets.State.Set.Response
	}
	"state:set:error": {
		params: Sockets.State.Set.ErrorResponse
		response: Sockets.State.Set.ErrorResponse
	}
	// 🚧 A player seat's portrait (PLAN-sheet §12), the `set-owner-face` door.
	"state:setOwnerFace": {
		params: Sockets.State.SetOwnerFace.Params
		response: Sockets.State.SetOwnerFace.Response
	}
	"state:setOwnerFace:error": {
		params: never
		response: Sockets.State.SetOwnerFace.Response
	}
	// 🚧 A lorebook's own stats, with no session (places-graph L4): a place's,
	// set in the place editor before play. Both answer with the place's read.
	"lorebookState:get": {
		params: Sockets.LorebookState.Get.Params
		response: Sockets.LorebookState.Get.Response
	}
	"lorebookState:get:error": {
		params: Sockets.LorebookState.Get.ErrorResponse
		response: Sockets.LorebookState.Get.ErrorResponse
	}
	"lorebookState:set": {
		params: Sockets.LorebookState.Set.Params
		response: Sockets.LorebookState.Set.Response
	}
	"lorebookState:set:error": {
		params: Sockets.LorebookState.Set.ErrorResponse
		response: Sockets.LorebookState.Set.ErrorResponse
	}
	// 🚧 Who knows which entry (the mark and the hand ties): the lorebook
	// row's owner only; every reply carries `lorebookId`.
	"entryKnowledge:list": {
		params: Sockets.EntryKnowledge.List.Params
		response: Sockets.EntryKnowledge.List.Response
	}
	"entryKnowledge:list:error": {
		params: Sockets.EntryKnowledge.List.ErrorResponse
		response: Sockets.EntryKnowledge.List.ErrorResponse
	}
	"entryKnowledge:setCommonKnowledge": {
		params: Sockets.EntryKnowledge.SetCommonKnowledge.Params
		response: Sockets.EntryKnowledge.SetCommonKnowledge.Response
	}
	"entryKnowledge:setCommonKnowledge:error": {
		params: Sockets.EntryKnowledge.SetCommonKnowledge.ErrorResponse
		response: Sockets.EntryKnowledge.SetCommonKnowledge.ErrorResponse
	}
	"entryKnowledge:setTie": {
		params: Sockets.EntryKnowledge.SetTie.Params
		response: Sockets.EntryKnowledge.SetTie.Response
	}
	"entryKnowledge:setTie:error": {
		params: Sockets.EntryKnowledge.SetTie.ErrorResponse
		response: Sockets.EntryKnowledge.SetTie.ErrorResponse
	}
	// 🚧 A card's own stats, with no session (card dowry §B.4): the character
	// form's Stats tab. `get`/`set`/`setSheets` answer with the card's read;
	// `changed` is the push after a write.
	"cardState:get": {
		params: Sockets.CardState.Get.Params
		response: Sockets.CardState.Get.Response
	}
	"cardState:get:error": {
		params: Sockets.CardState.Get.ErrorResponse
		response: Sockets.CardState.Get.ErrorResponse
	}
	"cardState:set": {
		params: Sockets.CardState.Set.Params
		response: Sockets.CardState.Set.Response
	}
	"cardState:set:error": {
		params: Sockets.CardState.Set.ErrorResponse
		response: Sockets.CardState.Set.ErrorResponse
	}
	"cardState:setSheets": {
		params: Sockets.CardState.SetSheets.Params
		response: Sockets.CardState.SetSheets.Response
	}
	"cardState:setSheets:error": {
		params: Sockets.CardState.SetSheets.ErrorResponse
		response: Sockets.CardState.SetSheets.ErrorResponse
	}
	"cardState:changed": {
		params: Sockets.CardState.Changed.Response
		response: Sockets.CardState.Changed.Response
	}
	"cardState:declareSlot": {
		params: Sockets.CardState.DeclareSlot.Params
		response: Sockets.CardState.DeclareSlot.Response
	}
	"cardState:declareSlot:error": {
		params: Sockets.CardState.DeclareSlot.ErrorResponse
		response: Sockets.CardState.DeclareSlot.ErrorResponse
	}
	"cardState:updateSlot": {
		params: Sockets.CardState.UpdateSlot.Params
		response: Sockets.CardState.UpdateSlot.Response
	}
	"cardState:updateSlot:error": {
		params: Sockets.CardState.UpdateSlot.ErrorResponse
		response: Sockets.CardState.UpdateSlot.ErrorResponse
	}
	"cardState:declareSheet": {
		params: Sockets.CardState.DeclareSheet.Params
		response: Sockets.CardState.DeclareSheet.Response
	}
	"cardState:declareSheet:error": {
		params: Sockets.CardState.DeclareSheet.ErrorResponse
		response: Sockets.CardState.DeclareSheet.ErrorResponse
	}
	"cardState:updateSheet": {
		params: Sockets.CardState.UpdateSheet.Params
		response: Sockets.CardState.UpdateSheet.Response
	}
	"cardState:updateSheet:error": {
		params: Sockets.CardState.UpdateSheet.ErrorResponse
		response: Sockets.CardState.UpdateSheet.ErrorResponse
	}
	"state:configure": {
		params: Sockets.State.Configure.Params
		response: Sockets.State.Configure.Response
	}
	"state:configure:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"state:attributes": {
		params: Sockets.State.Attributes.Params
		response: Sockets.State.Attributes.Response
	}
	"state:attributes:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"state:setAttributePicks": {
		params: Sockets.State.SetAttributePicks.Params
		response: Sockets.State.SetAttributePicks.Response
	}
	"state:setAttributePicks:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// 🚧 RF fix 2, item 3: one holder's switch for one of the rules' attributes.
	"state:setCarry": {
		params: Sockets.State.SetCarry.Params
		response: Sockets.State.SetCarry.Response
	}
	"state:setCarry:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"state:ledger": {
		params: Sockets.State.Ledger.Params
		response: Sockets.State.Ledger.Response
	}
	"state:ledger:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"state:proposals": {
		params: Sockets.State.Proposals.Params
		response: Sockets.State.Proposals.Response
	}
	"state:proposals:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// 🚧 Give to… (★4), the `give-piece` door.
	"state:givePiece": {
		params: Sockets.State.GivePiece.Params
		response: Sockets.State.GivePiece.Response
	}
	"state:showTieSide": {
		params: Sockets.State.ShowTieSide.Params
		response: Sockets.State.ShowTieSide.Response
	}
	"state:showTieSide:error": {
		params: never
		response: Sockets.State.ShowTieSide.Response
	}
	"state:givePiece:error": {
		params: never
		response: Sockets.State.GivePiece.Response
	}
	"state:decide": {
		params: Sockets.State.Decide.Params
		response: Sockets.State.Decide.Response
	}
	"state:decide:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	/** Broadcast only — no handler answers it; a surface re-reads on it. */
	"state:changed": {
		params: Sockets.State.Changed.Params
		response: Sockets.State.Changed.Response
	}

	// Attachments — the composer tray's chunked upload (PLAN-composer-
	// attachments §3.1). `begin`/`chunk` replies and every refusal answer the
	// asking socket only; `finish`/`remove`/`list` reach every tab. Every
	// reply carries `sessionId`. Types in shared/sockets/attachments.
	"attachments:begin": {
		params: AttachmentsBeginParams
		response: AttachmentsBeginResponse
	}
	"attachments:begin:error": {
		params: AttachmentsError
		response: AttachmentsError
	}
	"attachments:chunk": {
		params: AttachmentsChunkParams
		response: AttachmentsChunkResponse
	}
	"attachments:chunk:error": {
		params: AttachmentsError
		response: AttachmentsError
	}
	"attachments:finish": {
		params: AttachmentsFinishParams
		response: AttachmentsFinishResponse
	}
	"attachments:finish:error": {
		params: AttachmentsError
		response: AttachmentsError
	}
	"attachments:remove": {
		params: AttachmentsRemoveParams
		response: AttachmentsRemoveResponse
	}
	"attachments:remove:error": {
		params: AttachmentsError
		response: AttachmentsError
	}
	"attachments:list": {
		params: AttachmentsListParams
		response: AttachmentsListResponse
	}
	"attachments:list:error": {
		params: AttachmentsError
		response: AttachmentsError
	}
	"attachments:removeFromMessage": {
		params: AttachmentsRemoveFromMessageParams
		response: AttachmentsRemoveFromMessageResponse
	}
	"attachments:removeFromMessage:error": {
		params: AttachmentsError
		response: AttachmentsError
	}
	"attachments:readers": {
		params: AttachmentsReadersParams
		response: AttachmentsReadersResponse
	}
	"attachments:readers:error": {
		params: AttachmentsError
		response: AttachmentsError
	}

	// Jump — the shell's universal search overlay. Request and reply share the
	// event name, the app's request/reply convention; the reply echoes its
	// `query` so a client can recognise the answer to its own last keystroke.
	// Types live in shared/sockets/jump rather than the Sockets namespace
	// (mid-refactor), imported at the top of the file, like images: above.
	"jump:search": {
		params: JumpSearchParams
		response: JumpSearchResponse
	}
	"jump:search:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	// Notifications — the per-user list the Activity view shows. `read` and
	// `dismiss` answer through `notifications:changed`, which the server also
	// pushes after any raise or clear. Types in shared/sockets/notifications.
	"notifications:list": {
		params: NotificationsListParams
		response: NotificationsListResponse
	}
	"notifications:read": {
		params: NotificationsIdsParams
		response: never
	}
	"notifications:dismiss": {
		params: NotificationsIdsParams
		response: never
	}
	"notifications:changed": {
		params: never
		response: NotificationsChanged
	}
	// Client → server only: what this tab has on screen (null = hidden or
	// unfocused), read when a notification is raised. Nothing answers it.
	"notifications:viewing": {
		params: NotificationsViewingParams
		response: never
	}

	// Private conversations between people (PLAN-private-messages-2026-10-12).
	// Every request replies on its own name to every tab of the asker and
	// refuses on `:error` to the asking socket. Types in
	// shared/sockets/conversations.
	"conversations:list": {
		params: ConversationsListParams
		response: ConversationsListResponse
	}
	"conversations:list:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:open": {
		params: ConversationsOpenParams
		response: ConversationsOpenResponse
	}
	"conversations:open:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:create": {
		params: ConversationsCreateParams
		response: ConversationsCreateResponse
	}
	"conversations:create:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:send": {
		params: ConversationsSendParams
		response: ConversationsSendResponse
	}
	"conversations:send:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:edit": {
		params: ConversationsEditParams
		response: ConversationsMessageResponse
	}
	"conversations:edit:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:remove": {
		params: ConversationsRemoveParams
		response: ConversationsMessageResponse
	}
	"conversations:remove:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:read": {
		params: ConversationsReadParams
		response: ConversationsReadResponse
	}
	"conversations:read:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:rename": {
		params: ConversationsRenameParams
		response: ConversationsSummaryResponse
	}
	"conversations:rename:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:addMembers": {
		params: ConversationsAddMembersParams
		response: ConversationsSummaryResponse
	}
	"conversations:addMembers:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:removeMember": {
		params: ConversationsRemoveMemberParams
		response: ConversationsSummaryResponse
	}
	"conversations:removeMember:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:leave": {
		params: ConversationsLeaveParams
		response: ConversationsLeaveResponse
	}
	"conversations:leave:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:mute": {
		params: ConversationsMuteParams
		response: ConversationsSummaryResponse
	}
	"conversations:mute:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:people": {
		params: ConversationsPeopleParams
		response: ConversationsPeopleResponse
	}
	"conversations:people:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:attachable": {
		params: ConversationsAttachableParams
		response: ConversationsAttachableResponse
	}
	"conversations:attachable:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"conversations:person": {
		params: ConversationsPersonParams
		response: ConversationsPersonResponse
	}
	"conversations:person:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// Server → client pushes: a message changed, or membership/name did.
	"conversations:message": {
		params: never
		response: ConversationsMessagePush
	}
	"conversations:changed": {
		params: never
		response: ConversationsChangedPush
	}
	// Shares (replace-set, owner only): read and copy for the recipients.
	"characters:share": {
		params: CharactersShareParams
		response: CharactersShareResponse
	}
	"characters:share:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	// Copy to my characters (PLAN-private-messages §6.7, Q3): the owner or a
	// reader gets a full card copy under their own account.
	"characters:duplicate": {
		params: { characterId: number } | { castMemberId: number }
		response: Sockets.Characters.Create.Response
	}
	"characters:duplicate:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}
	"characters:page": {
		params: Sockets.Characters.Page.Params
		response: Sockets.Characters.Page.Response
	}
	"characters:page:error": {
		params: Sockets.Characters.Page.ErrorResponse
		response: Sockets.Characters.Page.ErrorResponse
	}
	"lorebooks:share": {
		params: LorebooksShareParams
		response: LorebooksShareResponse
	}
	"lorebooks:share:error": {
		params: Sockets.ErrorResponse
		response: Sockets.ErrorResponse
	}

	/**
	 * The client's full interest key list, replacing the server's per-socket
	 * interest set. Sent by the interest registry only — eagerly on change,
	 * every 30s, and on every connect. Nothing answers it, hence `never`.
	 */
	"interest:sync": {
		params: InterestSyncParams
		response: never
	}

	// Global error/success events
	error: {
		params: never
		response: Sockets.Error.Response
	}
	success: {
		params: never
		response: Sockets.Success.Response
	}
}

// Type-safe socket interface
export interface TypedSocket {
	// Type-safe emit method
	emit<K extends keyof SocketEventMap>(
		event: K,
		params: SocketEventMap[K]["params"]
	): void

	// There is no on/off/once here, and no catch-all: listening is the interest
	// registry's job (see the header). A view that wants an event declares it;
	// a one-shot request uses `requestWithInterest`.

	// Original socket methods for backward compatibility
	id: string
	connected: boolean
	join(room: string): void
	leave(room: string): void
	disconnect(): void
}

// Create a typed socket wrapper
export function createTypedSocket(): TypedSocket {
	const socket = getSocket() as any

	if (!socket) {
		throw new Error(
			"Socket not available - ensure socket client is loaded first"
		)
	}

	return {
		emit: <K extends keyof SocketEventMap>(
			event: K,
			params: SocketEventMap[K]["params"]
		) => {
			// Ruling 3, guaranteed here rather than at ~570 call sites: a pending
			// interest sync goes out on this same socket FIRST, so the handler that
			// answers this request already holds the reply's key. A no-op — one
			// boolean read — when nothing is pending.
			flushInterestSync()
			socket.emit(event as string, params)
		},

		// Pass through original socket properties with safe access
		get id() {
			return socket?.id || ""
		},
		get connected() {
			return socket?.connected || false
		},
		join: (room: string) => {
			if (socket?.join) socket.join(room)
		},
		leave: (room: string) => {
			if (socket?.leave) socket.leave(room)
		},
		disconnect: () => {
			if (socket?.disconnect) socket.disconnect()
		}
	}
}

// Convenience hook for getting a typed socket
export function useTypedSocket(): TypedSocket {
	return createTypedSocket()
}

/**
 * The typed socket if one exists yet, else `null`.
 *
 * `createTypedSocket` throws when the socket is not up — the right answer for a
 * component that cannot run without one, and the wrong one for a module-scoped
 * store that may be read during SSR or in the tick before the socket connects.
 * A store answering that for itself has to import `socketInstance`, the raw
 * socket, into a file whose listeners belong to the interest registry. One
 * helper here, where reading the live socket is this directory's job, keeps the
 * instance module unimported outside `sockets/`.
 */
export function typedSocketOrNull(): TypedSocket | null {
	return getSocket() ? createTypedSocket() : null
}
