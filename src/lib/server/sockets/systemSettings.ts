import { db } from "$lib/server/db"
import * as schema from "$lib/server/db/schema"
import { capabilityDefaults } from "$lib/server/connections/capabilityDefaults"
import { resolveEmbeddingTarget } from "$lib/server/embedding/target"
import { eq } from "drizzle-orm"
import type { Handler } from "$lib/shared/events"
import { isAndroidWrapper } from "$lib/server/utils"
import { localOnnxAvailability } from "$lib/server/localModels/onnxRuntime"
import { assertSupportedLanguage } from "./language"
import { refusable } from "./refusable"
import { isLoreWriteMode } from "$lib/shared/lorebooks/loreWriteMode"
import { emitToInterested } from "./utils/broadcastHelpers"
import { socketWants } from "./interest"
import { markAdminOverviewStale } from "$lib/server/admin/overviewStale"
import { syncStepTimeLimitsNotice } from "$lib/server/notifications/stepTimeLimitsOff"
import {
	OwnerSlugRefusal,
	ownerSlugSuggestion,
	readOwnerSlug,
	writeOwnerSlug
} from "$lib/server/admin/ownerSlug"

/**
 * The whole system-settings view, as one function, so every cascade that
 * refreshes it — the eight writes below, and two in `samplingConfigs.ts` — can
 * be handed the BUILDER rather than the handler.
 *
 * It is five reads plus an embedding-target resolution and the capability
 * defaults, and `systemSettings:get` is gated: a write made from a surface that
 * is not showing system settings pays for none of it. Skipping the emit alone
 * would save nothing; the queries are the cost.
 *
 * ⚠ Throws rather than emitting `systemSettings:get:error`. The error emit stays
 * on the handler, which is the surface a client actually asked; a cascade's
 * failure is `evaluate`'s to log, and must not push an error at a client whose
 * own request succeeded.
 */
export async function buildSystemSettingsGet(): Promise<Sockets.SystemSettings.Get.Response> {
	// koboldCppManagedAdminPassword and the CharaVault credential fields
	// are never read client-side (only used server-side) — exclude them
	// here regardless of caller so they're never handed to any
	// authenticated user's browser, not just hidden by client UI. The
	// CharaVault connection status is surfaced separately via the
	// admin-only cardSources:charaVault:status event instead.
	const [
		settings,
		ollamaSettings,
		koboldCppSettings,
		koboldCppAdminPasswordRow
	] = await Promise.all([
		db.query.systemSettings.findFirst({
			where: eq(schema.systemSettings.id, 1),
			columns: {
				id: false,
				charaVaultEmail: false,
				charaVaultEncryptedToken: false,
				charaVaultTokenIv: false,
				charaVaultTokenAuthTag: false,
				// Boot markers are the server's own bookkeeping (startup/bootMarkers.ts).
				bootMarkers: false,
				// The pub's owner slug is administrators' only: they read it through
				// the admin-only systemSettings:getOwnerSlug, never through this
				// event, which every member receives.
				ownerSlug: false,
				// The hash of the operator's recovery key is a credential's fingerprint:
				// only the boot pass reads it (startup/recovery.ts), never a client.
				recoveryKeyHash: false
			}
		}),
		db.query.ollamaSettings.findFirst({
			where: eq(schema.ollamaSettings.id, 1),
			columns: { id: false }
		}),
		db.query.koboldCppSettings.findFirst({
			where: eq(schema.koboldCppSettings.id, 1),
			columns: { id: false, koboldCppManagedAdminPassword: false }
		}),
		// Separate, minimal query just for presence -- the password value
		// itself must never enter a variable that could end up in a
		// response object, even transiently.
		db.query.koboldCppSettings.findFirst({
			where: eq(schema.koboldCppSettings.id, 1),
			columns: { koboldCppManagedAdminPassword: true }
		})
	])

	if (!settings) throw new Error("System settings not found")

	const defaults = await capabilityDefaults(db)
	const res: Sockets.SystemSettings.Get.Response = {
		systemSettings: settings as any,
		ollamaSettings: (ollamaSettings ?? {}) as any,
		koboldCppSettings: {
			...(koboldCppSettings ?? {}),
			koboldCppManagedAdminPasswordSet:
				!!koboldCppAdminPasswordRow?.koboldCppManagedAdminPassword
		} as any,
		isAndroidWrapper: isAndroidWrapper(),
		/**
		 * Whether this machine can run the local ONNX types at all, and why
		 * not. One verdict for embeddings and entities, which load one
		 * runtime; the client shows those types disabled with the reason
		 * rather than hiding them.
		 */
		localOnnxAvailability: await localOnnxAvailability(),
		/**
		 * The identity every embedded row's `embedding_model` is
		 * compared against, so a "vectors up to date / stale" badge can
		 * be rendered without a second round trip.
		 *
		 * ⚠ Derived from the STAR, not read off a column. It was
		 * `system_settings.embedding_model_name`, which meant "the
		 * active model" and had to be written by four handlers in step
		 * with two other columns. Sent alongside the row rather than
		 * inside it for the same reason `capabilityDefaults` is: it is
		 * not a setting, it is a resolution.
		 *
		 * ⚠ For a host-backed connection this string is
		 * `api::<baseUrl>::<model>`, so it names a base URL. This event has no
		 * role gate; `CONNECTION_IDENTITY_KEYS` removes the field for every
		 * recipient who is not an administrator, who read the mark from the
		 * `embeddingState` on their message rows.
		 */
		activeEmbeddingModel:
			(await resolveEmbeddingTarget(db))?.modelId ?? null,
		// The instance default per capability (0175). It used to be two
		// columns on `system_settings` and rode along with the row; now it
		// is its own table, so it is fetched and sent explicitly — the
		// sidebars need it to star the default and to enable Set Default.
		capabilityDefaults: defaults,
		capabilitiesReady: capabilitiesReadyOf(defaults)
	}

	return res
}

/**
 * The capabilities whose instance default names a connection AND a model —
 * a fact, not an identity, so it survives `redactConnections` for a member
 * (whose `capabilityDefaults` lose `connectionId`/`connectionModelId`). The
 * readiness strip reads it: a guest was told "No model is set up to reply"
 * on a working instance (Dungeon Crawler walk round 2, 2026-10-15).
 */
export function capabilitiesReadyOf(
	defaults: Record<string, Pick<Sockets.CapabilityDefault, "connectionId" | "connectionModelId">>
): string[] {
	return Object.entries(defaults)
		.filter(([, d]) => d?.connectionId != null && d.connectionModelId != null)
		.map(([key]) => key)
		.sort()
}

export const systemSettingsGet: Handler<
	Sockets.SystemSettings.Get.Params,
	Sockets.SystemSettings.Get.Response
> = {
	event: "systemSettings:get",
	handler: async (socket, params, emitToUser) => {
		try {
			const res = await buildSystemSettingsGet()
			emitToUser("systemSettings:get", res)
			return res
		} catch (error: any) {
			console.error("Error fetching system settings:", error)
			emitToUser("systemSettings:get:error", {
				error: "Failed to fetch system settings"
			})
			throw error
		}
	}
}

/** The scripts kill switch (18 §10): off = the host supplies no engine at all. */
export const systemSettingsUpdateScriptsEnabled: Handler<
	Sockets.SystemSettings.UpdateScriptsEnabled.Params,
	Sockets.SystemSettings.UpdateScriptsEnabled.Response
> = {
	event: "systemSettings:updateScriptsEnabled",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) throw new Error("Unauthorized")
		try {
			await db
				.update(schema.systemSettings)
				.set({ scriptsEnabled: params.enabled })
				.where(eq(schema.systemSettings.id, 1))

			const res: Sockets.SystemSettings.UpdateScriptsEnabled.Response = {
				success: true,
				enabled: params.enabled
			}
			emitToUser("systemSettings:updateScriptsEnabled", res)
			// Lazy: only a surface actually showing system settings wants them
			// re-read. See `buildSystemSettingsGet`.
			await emitToUser("systemSettings:get", () =>
				buildSystemSettingsGet()
			)
			return res
		} catch (error: any) {
			console.error("Update scripts enabled error:", error)
			emitToUser("systemSettings:updateScriptsEnabled:error", {
				error: "Failed to update the scripts setting"
			})
			throw error
		}
	}
}

/**
 * 🚧 The system's two routine caps (R11; lane 7): the idle timeout and the
 * most runs in a row every session's real-time routines sit under — the
 * ceiling each person's own and each routine's caps may not exceed. Admin
 * only; refused in a sentence on the reply.
 */
export const systemSettingsUpdateRoutineCaps: Handler<
	Sockets.SystemSettings.UpdateRoutineCaps.Params,
	Sockets.SystemSettings.UpdateRoutineCaps.Response
> = {
	event: "systemSettings:updateRoutineCaps",
	handler: async (socket, params, emitToUser) => {
		const reply = (res: Sockets.SystemSettings.UpdateRoutineCaps.Response) => {
			emitToUser("systemSettings:updateRoutineCaps", res)
			return res
		}
		if (!socket.user!.isAdmin) return reply({ success: false, error: "Only an administrator sets the pub's limits." })
		const idle = params?.idleTimeoutMinutes
		const runs = params?.maxRunsInRow
		if (typeof idle !== "number" || !Number.isInteger(idle) || idle < 5)
			return reply({ success: false, error: "Stop after nobody has played for is at least 5 minutes. Nothing was saved." })
		if (typeof runs !== "number" || !Number.isInteger(runs) || runs < 1)
			return reply({ success: false, error: "Most runs in a row is at least 1. Nothing was saved." })
		await db
			.update(schema.systemSettings)
			.set({ cronIdleTimeoutMinutes: idle, cronMaxRunsInRow: runs })
			.where(eq(schema.systemSettings.id, 1))
		const res = reply({ success: true, idleTimeoutMinutes: idle, maxRunsInRow: runs })
		await emitToUser("systemSettings:get", () => buildSystemSettingsGet())
		return res
	}
}

export const systemSettingsUpdateContextDebuggingEnabled: Handler<
	Sockets.SystemSettings.UpdateContextDebuggingEnabled.Params,
	Sockets.SystemSettings.UpdateContextDebuggingEnabled.Response
> = {
	event: "systemSettings:updateContextDebuggingEnabled",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) throw new Error("Unauthorized")
		try {
			await db
				.update(schema.systemSettings)
				.set({ contextDebuggingEnabled: params.enabled })
				.where(eq(schema.systemSettings.id, 1))
			const res: Sockets.SystemSettings.UpdateContextDebuggingEnabled.Response =
				{
					success: true,
					enabled: params.enabled
				}
			emitToUser("systemSettings:updateContextDebuggingEnabled", res)
			// Lazy — see `buildSystemSettingsGet`.
			await emitToUser("systemSettings:get", () =>
				buildSystemSettingsGet()
			)
			return res
		} catch (error: any) {
			console.error("Update context debugging enabled error:", error)
			emitToUser("systemSettings:updateContextDebuggingEnabled:error", {
				error: "Failed to update context debugging setting"
			})
			throw error
		}
	}
}

/**
 * 🚧 **Turn off step time limits** (Admin › Diagnostics; owner 2026-11-15, lane dbg-1): off by default. While on,
 * runs that start pass `stepTimeLimitsOff` to the executor, which applies no step limit and no ceiling; Stop still
 * ends every run. Every admin's Diagnostics card and Turn line read it, so every interested socket hears the change;
 * administrators get a standing notice and the Overview an item until it is switched off.
 */
export const systemSettingsUpdateStepTimeLimitsOff: Handler<
	Sockets.SystemSettings.UpdateStepTimeLimitsOff.Params,
	Sockets.SystemSettings.UpdateStepTimeLimitsOff.Response
> = refusable(
	"systemSettings:updateStepTimeLimitsOff",
	async (socket, params, emitToUser) => {
		if (!socket.user?.isAdmin)
			throw new Error("Only an administrator can turn step time limits on or off.")
		if (typeof params?.enabled !== "boolean") throw new Error("Say on or off.")
		await db
			.update(schema.systemSettings)
			.set({ stepTimeLimitsOff: params.enabled })
			.where(eq(schema.systemSettings.id, 1))
		await syncStepTimeLimitsNotice(params.enabled)
		markAdminOverviewStale()
		const res: Sockets.SystemSettings.UpdateStepTimeLimitsOff.Response = {
			success: true,
			enabled: params.enabled
		}
		emitToUser("systemSettings:updateStepTimeLimitsOff", res)
		const io = socket.io
		const open = io?.sockets?.sockets
		if (open && [...open.values()].some((s: any) => socketWants(s, "systemSettings:get")))
			emitToInterested(io, "systemSettings:get", await buildSystemSettingsGet())
		return res
	},
	"Step time limits could not be changed."
)

/**
 * The pub's owner slug, for administrators only (members never receive it; `systemSettings:get` leaves it out).
 * `suggested` is the one owner slug the rows already made here use, and is sent only while none is stored.
 */
export const systemSettingsGetOwnerSlug: Handler<
	Sockets.SystemSettings.GetOwnerSlug.Params,
	Sockets.SystemSettings.GetOwnerSlug.Response
> = refusable(
	"systemSettings:getOwnerSlug",
	async (socket, _params, emitToUser) => {
		if (!socket.user?.isAdmin)
			throw new Error("Only an administrator can read the pub's owner slug.")
		const res = await buildOwnerSlugView()
		emitToUser("systemSettings:getOwnerSlug", res)
		return res
	},
	"The pub's owner slug could not be read."
)

async function buildOwnerSlugView(): Promise<Sockets.SystemSettings.GetOwnerSlug.Response> {
	const ownerSlug = await readOwnerSlug(db)
	return { ownerSlug, suggested: ownerSlug === null ? await ownerSlugSuggestion(db) : null }
}

/** Change the pub's owner slug. Only items made afterwards take it; existing ids stay. */
export const systemSettingsUpdateOwnerSlug: Handler<
	Sockets.SystemSettings.UpdateOwnerSlug.Params,
	Sockets.SystemSettings.UpdateOwnerSlug.Response
> = refusable(
	"systemSettings:updateOwnerSlug",
	async (socket, params, emitToUser) => {
		if (!socket.user?.isAdmin)
			throw new Error("Only an administrator can change the pub's owner slug.")
		let ownerSlug: string
		try {
			ownerSlug = await writeOwnerSlug(db, String(params?.ownerSlug ?? ""), "change")
		} catch (e) {
			// A refusal is answered in words and is no server error: nothing is logged.
			if (!(e instanceof OwnerSlugRefusal)) throw e
			const refusal = { error: e.message }
			emitToUser("systemSettings:updateOwnerSlug:error", refusal)
			return refusal as unknown as Sockets.SystemSettings.UpdateOwnerSlug.Response
		}
		const res: Sockets.SystemSettings.UpdateOwnerSlug.Response = { success: true, ownerSlug }
		emitToUser("systemSettings:updateOwnerSlug", res)
		emitToUser("systemSettings:getOwnerSlug", await buildOwnerSlugView())
		return res
	},
	"The pub's owner slug could not be changed.",
	(e) => (e instanceof OwnerSlugRefusal ? e.message : undefined)
)

export const systemSettingsUpdateAccountsEnabled: Handler<
	Sockets.SystemSettings.UpdateAccountsEnabled.Params,
	Sockets.SystemSettings.UpdateAccountsEnabled.Response
> = {
	event: "systemSettings:updateAccountsEnabled",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) throw new Error("Unauthorized")
		// The Android build is single-user by design: it is one person's app on
		// one device, with no way to reach it from elsewhere (tunnels are
		// unavailable there too). Enabling accounts would only add a login
		// wall — and because the transition is one-way, an accidental tap
		// would be unrecoverable without the recovery environment variables.
		// Enforced here and not just hidden in the UI, same as the tunnel
		// gates.
		if (params.enabled && isAndroidWrapper()) {
			throw new Error(
				"User accounts are not available in the Android app"
			)
		}
		try {
			const currentSettings = await db.query.systemSettings.findFirst({
				where: eq(schema.systemSettings.id, 1),
				columns: { isAccountsEnabled: true }
			})

			// The client's own UI states "This setting cannot be reversed"
			// but only enforces it cosmetically (a disabled Switch) — a
			// direct socket.emit bypassing that UI could otherwise silently
			// re-disable accounts, re-exposing the no-auth auto-attach-to-
			// admin fallback (auth.ts) on an instance an admin had
			// deliberately locked down. Enforce the one-way transition
			// server-side.
			if (
				params.enabled === false &&
				currentSettings?.isAccountsEnabled
			) {
				throw new Error(
					"User accounts cannot be disabled once enabled."
				)
			}

			// Once enabled, unauthenticated access is blocked app-wide (see
			// auth.ts), so the admin flipping this on must already have a
			// passphrase to log back in with — re-check server-side rather
			// than trusting the client's own pre-flight modal, since nothing
			// stops a caller from emitting this event directly.
			if (params.enabled) {
				const currentPassphrase = await db.query.passphrases.findFirst({
					where: (p, { eq, and, isNull }) =>
						and(
							eq(p.userId, socket.user!.id),
							isNull(p.invalidatedAt)
						),
					orderBy: (p, { desc }) => [desc(p.createdAt)]
				})
				if (!currentPassphrase) {
					throw new Error(
						"Set a passphrase before enabling user accounts"
					)
				}
			}

			await db
				.update(schema.systemSettings)
				.set({ isAccountsEnabled: params.enabled })
				.where(eq(schema.systemSettings.id, 1))
			const res: Sockets.SystemSettings.UpdateAccountsEnabled.Response = {
				success: true,
				enabled: params.enabled
			}
			emitToUser("systemSettings:updateAccountsEnabled", res)
			// Lazy — see `buildSystemSettingsGet`.
			await emitToUser("systemSettings:get", () =>
				buildSystemSettingsGet()
			)

			// Every socket that connected while accounts were disabled was
			// auto-attached to the fallback admin with no token (auth.ts) —
			// authMiddleware only runs at handshake, so those sessions never
			// re-check once this flips. Evict that whole room now (this
			// necessarily includes the calling admin's own socket, since
			// reaching this handler at all required being that fallback
			// admin) so every such session is forced through the
			// now-enabled real login flow. Must come after emitToUser above
			// so the caller sees their own success response first — same
			// ordering as users.ts's setPassphrase/changePassphrase.
			if (params.enabled) {
				const fallbackAdmin = await db.query.users.findFirst({
					where: (u, { eq }) => eq(u.isAdmin, true),
					orderBy: (u, { asc }) => [asc(u.id)]
				})
				if (fallbackAdmin) {
					socket.io
						.to(`user_${fallbackAdmin.id}`)
						.disconnectSockets(true)
				}
			}

			return res
		} catch (error: any) {
			console.error("Update accounts enabled error:", error)
			emitToUser("systemSettings:updateAccountsEnabled:error", {
				error: error.message || "Failed to update accounts setting"
			})
			throw error
		}
	}
}

/**
 * The instance's language (R5) — the admin's setup choice, and the value every
 * user who has not picked one of their own inherits.
 *
 * Changing it moves those users immediately, because they store NULL rather
 * than a copy of this value. That is the property that makes one setup choice
 * apply to a whole instance, and it is why the per-user column is nullable.
 */
export const systemSettingsUpdateDefaultLanguage: Handler<
	Sockets.SystemSettings.UpdateDefaultLanguage.Params,
	Sockets.SystemSettings.UpdateDefaultLanguage.Response
> = {
	event: "systemSettings:updateDefaultLanguage",
	handler: async (socket, params, emitToUser) => {
		try {
			if (!socket.user!.isAdmin) throw new Error("Unauthorized")
			const language = assertSupportedLanguage(params.language)

			await db
				.update(schema.systemSettings)
				.set({ defaultLanguage: language })
				.where(eq(schema.systemSettings.id, 1))

			const res: Sockets.SystemSettings.UpdateDefaultLanguage.Response = {
				success: true,
				language
			}
			emitToUser("systemSettings:updateDefaultLanguage", res)
			// Lazy — see `buildSystemSettingsGet`.
			await emitToUser("systemSettings:get", () =>
				buildSystemSettingsGet()
			)
			return res
		} catch (error: any) {
			console.error("Update default language error:", error)
			emitToUser("systemSettings:updateDefaultLanguage:error", {
				error: error?.message ?? "Failed to update default language"
			})
			throw error
		}
	}
}

/**
 * 🚧 The instance's **lore write mode** (plan A22, ruled 2026-09-30) — what
 * every user who has not chosen one of their own follows: Full, Review
 * changes or Off. Those users store NULL, so moving this moves them and
 * nobody who chose.
 */
export const systemSettingsUpdateLoreWriteModeDefault: Handler<
	Sockets.SystemSettings.UpdateLoreWriteModeDefault.Params,
	Sockets.SystemSettings.UpdateLoreWriteModeDefault.Response
> = refusable(
	"systemSettings:updateLoreWriteModeDefault",
	async (socket, params, emitToUser) => {
		if (!socket.user?.isAdmin)
			throw new Error("Only an administrator can change the pub's lorebook writes from sessions.")
		const mode = params?.mode
		if (!isLoreWriteMode(mode))
			throw new Error("Lorebook writes from sessions are Full, Review changes or Off.")
		await db
			.update(schema.systemSettings)
			.set({ loreWriteModeDefault: mode })
			.where(eq(schema.systemSettings.id, 1))
		const res: Sockets.SystemSettings.UpdateLoreWriteModeDefault.Response = { success: true, mode }
		emitToUser("systemSettings:updateLoreWriteModeDefault", res)
		// Everyone who follows the instance moves with it, so every open tab
		// showing settings hears it — any user's, not only this admin's: a
		// review screen reads it to say, before any work, that its save would
		// be refused. Built only when some tab is listening.
		const io = socket.io
		const open = io?.sockets?.sockets
		if (open && [...open.values()].some((s: any) => socketWants(s, "systemSettings:get")))
			emitToInterested(io, "systemSettings:get", await buildSystemSettingsGet())
		return res
	},
	"The pub's lorebook writes from sessions could not be changed."
)

/**
 * **Messages between people** (PLAN-private-messages Q7): on by default. Off
 * hides the Messages rail item everywhere and makes every `conversations:*`
 * handler refuse; the data stays. Every open tab showing settings hears it.
 */
export const systemSettingsUpdateMessagingEnabled: Handler<
	Sockets.SystemSettings.UpdateMessagingEnabled.Params,
	Sockets.SystemSettings.UpdateMessagingEnabled.Response
> = refusable(
	"systemSettings:updateMessagingEnabled",
	async (socket, params, emitToUser) => {
		if (!socket.user?.isAdmin)
			throw new Error("Only an administrator can turn messages between people on or off.")
		if (typeof params?.enabled !== "boolean")
			throw new Error("Messages between people are either on or off.")
		await db
			.update(schema.systemSettings)
			.set({ messagingEnabled: params.enabled })
			.where(eq(schema.systemSettings.id, 1))
		const res: Sockets.SystemSettings.UpdateMessagingEnabled.Response = {
			success: true,
			enabled: params.enabled
		}
		emitToUser("systemSettings:updateMessagingEnabled", res)
		const io = socket.io
		const open = io?.sockets?.sockets
		if (open && [...open.values()].some((s: any) => socketWants(s, "systemSettings:get")))
			emitToInterested(io, "systemSettings:get", await buildSystemSettingsGet())
		return res
	},
	"Messages between people could not be changed."
)

/**
 * Whether the server may call an outside service to fill in UI strings it has
 * no translation for, and which service (R5).
 *
 * Admin-only and off by default. Turning it on is a decision to send this app's
 * *interface strings* — never session content; see `server/i18n/translate.ts`
 * for what actually crosses the wire — to the configured engine, which on a
 * self-hosted install is an egress the operator may specifically not want.
 * Pairing `libre` with an endpoint of their own keeps it inside their network.
 */
export const systemSettingsUpdateAutoTranslate: Handler<
	Sockets.SystemSettings.UpdateAutoTranslate.Params,
	Sockets.SystemSettings.UpdateAutoTranslate.Response
> = {
	event: "systemSettings:updateAutoTranslate",
	handler: async (socket, params, emitToUser) => {
		try {
			if (!socket.user!.isAdmin) throw new Error("Unauthorized")
			if (params.engine !== "google" && params.engine !== "libre") {
				throw new Error(`Unsupported engine: ${params.engine}`)
			}
			const endpoint = params.endpoint?.trim() || null
			if (endpoint !== null) {
				// Parsed rather than pattern-matched, and http(s) only: this
				// string becomes the target of a server-side fetch, so an
				// unvalidated value is a request the server makes on an
				// admin's typo — `file:` and friends most of all.
				//
				// ⚠ Internal and loopback addresses are deliberately **allowed**
				// here, unlike the plugin fetch capability which blocks them.
				// The two are not the same shape of hazard: that one executes
				// third-party code and the address comes from a manifest, while
				// this is an admin typing where their own LibreTranslate runs —
				// and `http://localhost:5000/translate` is the single most
				// likely correct value, being the whole reason the option
				// exists. Blocking it would leave only the third-party engine,
				// which is the outcome this setting is here to avoid.
				let parsed: URL
				try {
					parsed = new URL(endpoint)
				} catch {
					throw new Error("Translation endpoint must be a valid URL.")
				}
				if (
					parsed.protocol !== "http:" &&
					parsed.protocol !== "https:"
				) {
					throw new Error(
						"Translation endpoint must be an http or https URL."
					)
				}
			}

			await db
				.update(schema.systemSettings)
				.set({
					autoTranslateEnabled: params.enabled,
					autoTranslateEngine: params.engine,
					autoTranslateEndpoint: endpoint
				})
				.where(eq(schema.systemSettings.id, 1))

			const res: Sockets.SystemSettings.UpdateAutoTranslate.Response = {
				success: true
			}
			emitToUser("systemSettings:updateAutoTranslate", res)
			// Lazy — see `buildSystemSettingsGet`.
			await emitToUser("systemSettings:get", () =>
				buildSystemSettingsGet()
			)
			return res
		} catch (error: any) {
			console.error("Update auto-translate error:", error)
			emitToUser("systemSettings:updateAutoTranslate:error", {
				error: error?.message ?? "Failed to update auto-translation"
			})
			throw error
		}
	}
}

// Registration function for all system settings handlers
/**
 * The two backup settings (ruled 2026-09-10: daily on, user files off).
 *
 * One handler for both, and a partial update: a field left out is left alone,
 * so the two switches in the UI can each send only what they changed without
 * either one silently reasserting the other's value.
 *
 * Nothing is scheduled from here. The daily check reads the row every hour
 * (`services/dailyBackup.ts`), so turning it off takes effect at the next
 * check rather than needing a timer to be cancelled from a socket handler.
 */
export const systemSettingsUpdateBackupSettings: Handler<
	Sockets.SystemSettings.UpdateBackupSettings.Params,
	Sockets.SystemSettings.UpdateBackupSettings.Response
> = {
	event: "systemSettings:updateBackupSettings",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) throw new Error("Unauthorized")
		try {
			const patch: {
				backupDaily?: boolean
				backupIncludeUserFiles?: boolean
			} = {}
			if (typeof params.backupDaily === "boolean") {
				patch.backupDaily = params.backupDaily
			}
			if (typeof params.backupIncludeUserFiles === "boolean") {
				patch.backupIncludeUserFiles = params.backupIncludeUserFiles
			}
			if (Object.keys(patch).length) {
				await db
					.update(schema.systemSettings)
					.set(patch)
					.where(eq(schema.systemSettings.id, 1))
			}

			const row = await db.query.systemSettings.findFirst({
				where: eq(schema.systemSettings.id, 1),
				columns: {
					backupDaily: true,
					backupIncludeUserFiles: true
				}
			})
			const res: Sockets.SystemSettings.UpdateBackupSettings.Response = {
				success: true,
				backupDaily: row?.backupDaily ?? true,
				backupIncludeUserFiles: row?.backupIncludeUserFiles ?? false
			}
			emitToUser("systemSettings:updateBackupSettings", res)
			// Lazy — see `buildSystemSettingsGet`.
			await emitToUser("systemSettings:get", () =>
				buildSystemSettingsGet()
			)
			return res
		} catch (error: any) {
			console.error("Update backup settings error:", error)
			emitToUser("systemSettings:updateBackupSettings:error", {
				error: "Failed to update backup settings"
			})
			throw error
		}
	}
}

export function registerSystemSettingsHandlers(
	socket: any,
	emitToUser: (event: string, data: any) => void,
	register: (
		socket: any,
		handler: Handler<any, any>,
		emitToUser: (event: string, data: any) => void
	) => void
) {
	register(socket, systemSettingsGet, emitToUser)
	register(socket, systemSettingsUpdateScriptsEnabled, emitToUser)
	register(socket, systemSettingsUpdateRoutineCaps, emitToUser)
	register(socket, systemSettingsUpdateContextDebuggingEnabled, emitToUser)
	register(socket, systemSettingsUpdateStepTimeLimitsOff, emitToUser)
	register(socket, systemSettingsGetOwnerSlug, emitToUser)
	register(socket, systemSettingsUpdateOwnerSlug, emitToUser)
	register(socket, systemSettingsUpdateAccountsEnabled, emitToUser)
	register(socket, systemSettingsUpdateRequireTwoFactor, emitToUser)
	register(socket, systemSettingsUpdateDefaultLanguage, emitToUser)
	register(socket, systemSettingsUpdateLoreWriteModeDefault, emitToUser)
	register(socket, systemSettingsUpdateMessagingEnabled, emitToUser)
	register(socket, systemSettingsUpdateAutoTranslate, emitToUser)
	register(socket, systemSettingsUpdateBackupSettings, emitToUser)
}

/**
 * Site-wide two-factor requirement (plan 27 §4).
 *
 * Reversible, unlike the accounts switch: turning it on is a policy an admin
 * may reasonably reconsider, and nobody is locked out by turning it off. It
 * takes effect through the setup gate, so users without a factor are walked
 * through enrolment on their next request rather than being refused.
 */
export const systemSettingsUpdateRequireTwoFactor: Handler<
	Sockets.SystemSettings.UpdateRequireTwoFactor.Params,
	Sockets.SystemSettings.UpdateRequireTwoFactor.Response
> = {
	event: "systemSettings:updateRequireTwoFactor",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) throw new Error("Unauthorized")
		const settings = await db.query.systemSettings.findFirst({
			where: eq(schema.systemSettings.id, 1),
			columns: { isAccountsEnabled: true }
		})
		// Without accounts there is one implicit user and no login, so a second
		// factor has nothing to protect and no moment to be asked for.
		if (params.enabled && !settings?.isAccountsEnabled) {
			const message =
				"Enable user accounts before requiring two-factor authentication."
			emitToUser("systemSettings:updateRequireTwoFactor:error", {
				error: message
			})
			throw new Error(message)
		}

		await db
			.update(schema.systemSettings)
			.set({ requireTwoFactor: params.enabled })
			.where(eq(schema.systemSettings.id, 1))

		const res: Sockets.SystemSettings.UpdateRequireTwoFactor.Response = {
			success: true
		}
		emitToUser("systemSettings:updateRequireTwoFactor", res)
		// Lazy — see `buildSystemSettingsGet`.
		await emitToUser("systemSettings:get", () => buildSystemSettingsGet())
		return res
	}
}
