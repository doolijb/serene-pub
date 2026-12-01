import { db } from "$lib/server/db"
import { and, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { afterModelChange } from "$lib/server/pipelines/registrations/unserved"
import { buildUsersCurrent, user } from "./users"
import { userSettingsGet } from "./userSettings"
import { buildSystemSettingsGet } from "./systemSettings"
import { buildConnectionDefaultsList } from "./connectionDefaults"
import {
	CONNECTION_TYPE,
	modalityLabel
} from "$lib/shared/constants/ConnectionTypes"
import {
	sectionForCapability,
	sectionForModality
} from "$lib/shared/constants/connectionSections"
import { joinWithAnd } from "$lib/shared/utils/joinWithAnd"
import {
	withConnectionDefaults,
	stableStringify
} from "$lib/shared/utils/connectionDefaults"
// `adapterIO` (the per-modality test/list loader) lives with the sync now:
// the sync is the one caller that needs it outside a socket, and a second
// copy here is how the two would pick different adapter families for a type.
import {
	adapterIO,
	syncConnectionModels,
	syncConnectionModelsById,
	syncManyConnectionModels
} from "$lib/server/connections/modelSync"
import type { Handler } from "$lib/shared/events"
import { capabilityLabel, gradeOf, TRANSFORMS } from "@serene-pub/sdk"
import type {
	CapabilityId,
	CapabilityOverrides,
	CapabilitySet
} from "@serene-pub/sdk"
import { adapterCapabilities } from "$lib/shared/connectionAdapters/manifest"
import {
	modelModalityChoices,
	modelPurposeChoices
} from "$lib/shared/connections/modelModality"
import {
	modalityOfWrites,
	parseKindList,
	SINGLE_MODALITIES,
	type ModelKindFields
} from "$lib/shared/connections/modelKinds"
import { normalizeConnectionPreset } from "$lib/shared/connectionAdapters/presetSlug"
import {
	capabilityRefusal,
	modelModalityAllows
} from "$lib/server/pipelines/runtime/capabilityGuard"
import {
	capabilityColumn,
	persistCapabilities,
	probedCapabilities,
	resolveConnectionCapabilities
} from "$lib/server/connections/resolve"
import {
	capabilityDefaults,
	setCapabilityDefault
} from "$lib/server/connections/capabilityDefaults"
import {
	parseVisionProjector,
	takesVisionProjector,
	withVisionProjector
} from "$lib/server/koboldcpp/visionProjector"
import { visionProjectorOf } from "$lib/shared/connections/hostCapabilities"
import { withStarConsequences } from "$lib/server/connections/starConsequences"
import { starRefusal } from "$lib/server/connections/starRefusal"
import {
	OPENROUTER_KEY_FACTS_KEY,
	freeModelsFirst,
	isFreeModel,
	openRouterKeyFactsOf,
	recordOpenRouterKey
} from "$lib/server/connections/openRouterKey"
import {
	configValuesNamingModel,
	type ConfigValueNamingModel
} from "$lib/server/connections/configValuesNamingModel"
import { pipelineLabelsById } from "$lib/server/pipelines/entities/pipelineLabels"
import { pruneLogitBiasTokens } from "$lib/server/connections/logitBiasTokens"
import {
	localModelStates,
	onnxModalityOf
} from "$lib/server/localModels/onnxCache"
import { localOnnxRefusal } from "$lib/server/localModels/onnxRuntime"
import { LOCAL_ONNX_CONNECTION_NAME } from "$lib/server/connections/localOnnxConnections"
import {
	allConnectionModels as listAllConnectionModels,
	connectionModelById,
	connectionModels as listConnectionModels,
	ensureConnectionModel,
	importProbedModels,
	mergeEndpointModel
} from "$lib/server/connections/models"
import { loginRateLimit } from "$lib/server/services/loginRateLimit"
import { redactConnections } from "$lib/server/connections/visibility"
import { isGatedEvent } from "$lib/shared/sockets/interest"
import { socketWants } from "./interest"
import { readStoredFacts } from "$lib/shared/connections/modelFacts"
import { readSpeechFacts } from "$lib/shared/connectionAdapters/speechFacts"
import { defaultLoadoutName } from "$lib/shared/loadouts/defaultLoadoutName"
import { hostKey, sameHost } from "$lib/shared/connections/hostKey"
import {
	listLlmLaneHosts,
	setLlmLaneWidth
} from "$lib/server/connections/llmLaneWidths"
import { discoverLocalProviders } from "$lib/server/connections/discoverLocal"
import {
	encryptApiKeyField,
	decryptApiKeyField
} from "$lib/server/utils/tokenCrypto"

// extraJson.apiKey is encrypted at rest (tokenCrypto.ts) — stored plaintext
// before this fix. A plain-string value is a fresh/edited key from the
// client (or a legacy row); already-encrypted-envelope values (already
// re-saved once through this same path) are left untouched rather than
// re-encrypted on every unrelated field edit.
function withEncryptedApiKey<T extends { extraJson?: Record<string, any> }>(
	data: T
): T {
	if (!data.extraJson || typeof data.extraJson.apiKey !== "string") {
		return data
	}
	if (!data.extraJson.apiKey) return data
	return {
		...data,
		extraJson: {
			...data.extraJson,
			apiKey: encryptApiKeyField(data.extraJson.apiKey)
		}
	}
}

/**
 * Reply to the socket that asked, and to no other tab of the user.
 *
 * `sockets/index.ts` keeps its own `answerAsker` private to the wrapper (it is
 * for refusals); this is the same projection for a SUCCESS ack — redacted for
 * the recipient, and still honouring the interest gate, since an output (unlike
 * a refusal) is only sent to a socket that declared it wants the event. A socket
 * that has gone has no tab left to answer; the list broadcast covers the rest.
 */
function replyToAsker(socket: any, event: string, data: unknown): void {
	if (socket.disconnected) return
	if (isGatedEvent(event) && !socketWants(socket, event)) return
	socket.emit?.(event, redactConnections(data, socket.user))
}

/**
 * Whether a tested form draft describes the same endpoint as its saved row.
 *
 * The fields compared are the ones that decide WHICH host answers and what it
 * will list: type, preset, address and credential. Anything else on the form
 * (name, sampling, timeouts) does not change the listing, so an otherwise
 * unsaved draft still counts as a test of the row.
 *
 * An empty or absent draft key means "keep the stored one" — the forms send
 * the row they were handed, and a blank key field is not a new credential.
 */
function draftMatchesStored(
	draft: Record<string, any>,
	stored: Record<string, any>
): boolean {
	if ("type" in draft && draft.type !== stored.type) return false
	if ("preset" in draft && (draft.preset ?? null) !== (stored.preset ?? null))
		return false
	// Trailing slashes and surrounding blanks are spelling, not a host.
	const url = (v: unknown) =>
		String(v ?? "")
			.trim()
			.replace(/\/+$/, "")
	if ("baseUrl" in draft && url(draft.baseUrl) !== url(stored.baseUrl))
		return false
	const draftKey = draft.extraJson?.apiKey
	if (typeof draftKey === "string" && draftKey !== "") {
		let storedKey: string | undefined
		try {
			storedKey = decryptApiKeyField(stored.extraJson?.apiKey)
		} catch {
			// An undecryptable stored key cannot be shown equal to anything.
			return false
		}
		if (draftKey !== (storedKey ?? "")) return false
	}
	return true
}

// --- CONNECTIONS SOCKET HANDLERS ---

/**
 * Whether another connection already holds this name.
 *
 * Names are unique instance-wide, compared case-insensitively after trimming:
 * every picker shows a connection by name alone, so two rows reading the same
 * are unorderable by the person choosing. Checked in JS over the whole table
 * rather than in SQL so the comparison is one spelling everywhere — the table
 * is small and admin-only, and a second spelling in a query is how "same"
 * stops meaning the same.
 */
/**
 * The Ollama connection already pointing at this host, if any.
 *
 * One Ollama connection per host serves every modality the host has (owner
 * ruling 2026-09-25), so a second one to the same host is a duplicate rather
 * than a second service — refused at create and at edit, the same way a taken
 * name is. `sameHost` is the ONE rule the Ollama view also reads, so the
 * refusal and the view's duplicate notice agree about what "the same" means.
 */
async function ollamaHostTaken(
	baseUrl: string | null | undefined,
	exceptId?: number
): Promise<{ id: number; name: string } | null> {
	if (!hostKey(baseUrl)) return null
	const rows = await db
		.select({
			id: schema.connections.id,
			name: schema.connections.name,
			baseUrl: schema.connections.baseUrl
		})
		.from(schema.connections)
		.where(eq(schema.connections.type, CONNECTION_TYPE.OLLAMA))
	const clash = rows.find(
		(r) => r.id !== exceptId && sameHost(r.baseUrl, baseUrl)
	)
	return clash ? { id: clash.id, name: clash.name } : null
}

/** The sentence both refusals say, so create and edit read the same. */
function ollamaHostTakenError(
	clash: { name: string },
	baseUrl: string
): string {
	return (
		`"${clash.name}" already connects to the Ollama at ${baseUrl}. ` +
		`One Ollama connection serves both chat and embeddings for its host, ` +
		`so use that one.`
	)
}

async function connectionNameTaken(
	name: string,
	exceptId?: number,
	type?: string
): Promise<boolean> {
	const want = name.trim().toLowerCase()
	if (!want) return false
	const rows = await db
		.select({ id: schema.connections.id, name: schema.connections.name })
		.from(schema.connections)
	// The two fixed local ONNX names belong to those two types alone — for a
	// NEW claim. A row of another type that already bore the name before
	// 2026-11-04 keeps saving under it (its name is unchanged, not taken).
	const own =
		exceptId !== undefined ? rows.find((r) => r.id === exceptId) : undefined
	const unchanged = (own?.name ?? "").trim().toLowerCase() === want
	if (!unchanged)
		for (const [ownerType, fixed] of Object.entries(
			LOCAL_ONNX_CONNECTION_NAME
		)) {
			if (fixed.toLowerCase() === want && type !== ownerType) return true
		}
	return rows.some(
		(r) => r.id !== exceptId && (r.name ?? "").trim().toLowerCase() === want
	)
}

/**
 * The `connections:list` payload — every endpoint with its models.
 *
 * One pure builder, shared by the own handler (which emits eagerly through
 * it) and by every cascade in this file, `koboldcpp.ts` and `ollama.ts`
 * (`await emitToUser("connections:list", () => buildConnectionsList())`), so
 * the gate skips the two queries when no open view holds the key. Takes no
 * socket: the list is the same for every admin, and only admins are answered.
 */
/**
 * Whether this endpoint holds a credential at all — the one bit of the key the
 * client is allowed to know.
 *
 * Truthiness on the stored field, deliberately, and no decryption: an empty
 * string is what every preset seeds `apiKey` with, so "the field exists" is not
 * the question — "did somebody put something in it" is. Decrypting here would
 * cost a crypto call per endpoint per list build to learn a fact that
 * `Boolean(value)` already answers.
 */
function hasStoredCredential(endpoint: {
	extraJson?: Record<string, any> | null
}): boolean {
	const value = endpoint.extraJson?.apiKey
	if (typeof value === "string") return value.trim().length > 0
	// The encrypted envelope is an object; its presence is the answer.
	return value != null && typeof value === "object"
}

export async function buildConnectionsList(): Promise<Sockets.Connections.List.Response> {
	const endpoints = await db.query.connections.findMany({
		orderBy: (c, { asc }) => [asc(c.type), asc(c.name)]
	})
	// Every model on the instance in one query, grouped here: the index
	// renders every endpoint WITH its models, and one round trip per card
	// is a list that search cannot see until every card has loaded.
	const modelRows = await listAllConnectionModels(db)
	const modelsByConnection = new Map<number, SelectConnectionModel[]>()
	for (const m of modelRows) {
		const list = modelsByConnection.get(m.connectionId) ?? []
		list.push(m)
		modelsByConnection.set(m.connectionId, list)
	}
	// Projected by hand rather than spread: `extraJson` carries the
	// encrypted key envelope and has no business on a list, and
	// `capabilities` is the panel's own fetch. What is listed is what a
	// picker or the index needs — identity, filing, the note, and the
	// models judged as pairs.
	const connectionsList: Sockets.Connections.List.Row[] = await Promise.all(
		endpoints.map(async (c) => {
			const models = modelsByConnection.get(c.id) ?? []
			// ⚠ Only the two local ONNX types get anything back — see
			// `localModelStates`. Every other endpoint's models are a host's,
			// and have no disk state here to report.
			const local = await localModelStates(db, c, models)
			return {
				id: c.id,
				name: c.name,
				type: c.type,
				baseUrl: c.baseUrl,
				// So a picker can filter by what the endpoint is for (20 §14):
				// a text-gen slot must not offer the embeddings connection.
				modality: c.modality,
				preset: c.preset ?? null,
				// The user's own note, for the picker to show BESIDE the row —
				// the moment of choosing is the only moment it is worth
				// anything. Nothing on this server reads it; it is carried, not
				// consulted (see the column comment in schema.ts).
				notes: c.notes,
				// ⚠ A BOOLEAN, never the key. The index needs to tell "you have
				// not typed a key yet" (unfinished, gold) from "the key was
				// rejected" (broken, red), and it cannot without knowing one is
				// there. The envelope itself stays in `extra_json`, walked only
				// by `tokenCrypto`, and is what this projection exists to keep
				// off the wire.
				hasCredential: hasStoredCredential(c),
				models: freeFirstWhenNoCredit(
					c,
					models.map((m) => modelRowView(c, m, local.get(m.id)))
				),
				modelsSync: modelsSyncView(c)
			}
		})
	)
	return { connectionsList }
}

export const connectionsList: Handler<
	Sockets.Connections.List.Params,
	Sockets.Connections.List.Response
> = {
	event: "connections:list",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			const res = {
				error: "Access denied. Only admin users can manage connections."
			}
			emitToUser("error", res)
			throw new Error(
				"Access denied. Only admin users can manage connections."
			)
		}
		const res = await buildConnectionsList()
		emitToUser("connections:list", res)
		return res
	}
}

/**
 * The `connections:get` payload — one endpoint, backfilled and decrypted.
 *
 * One pure builder, shared by the own handler (eager: its caller in
 * `connectionsUpdate` reads the return value) and by the one cascade that only
 * pushes — `connections:setDefault` re-sending the endpoint it just starred. A
 * null `connection` is "the id names nothing": the handler is what turns that
 * into a refusal, so the cascade can decline to push rather than emit a null at
 * a form.
 *
 * ⚠ This builder WRITES. The backfill below persists, and behind the gate it is
 * therefore paid only for a client that is about to render the row — which is
 * the only client it is owed to. What it repairs is a false "unsaved changes"
 * state in the edit form, and a row nobody has open cannot be showing one; the
 * next open backfills it.
 */
export async function buildConnectionsGet(
	id: number
): Promise<Sockets.Connections.Get.Response> {
	const raw = await db.query.connections.findFirst({
		where: (c, { eq }) => eq(c.id, id)
	})
	if (!raw) return { connection: null }

	// Backfill any fields missing their type's defaults (e.g. extraJson
	// keys added to CONNECTION_DEFAULTS after this connection was
	// created) and persist them *before* handing the record to the edit
	// form. Without this, the form's own defaulting logic fills the gaps
	// only in its local copy, which immediately diverges from the raw
	// DB record still held as the "original" — a false "unsaved changes"
	// state the moment the connection is opened.
	let connection = raw
	const merged = withConnectionDefaults(raw)
	if (stableStringify(merged) !== stableStringify(raw)) {
		const [updated] = await db
			.update(schema.connections)
			.set({
				baseUrl: merged.baseUrl,
				promptFormat: merged.promptFormat,
				tokenCounter: merged.tokenCounter,
				extraJson: merged.extraJson
			})
			.where(eq(schema.connections.id, id))
			.returning()
		connection = updated
		// The backfill above can INTRODUCE a model where none was named —
		// `CONNECTION_DEFAULTS` names one for KoboldCPP and for Anthropic —
		// so a row follows it. Without this, opening such a connection for
		// the first time would show an endpoint with no model row at all.
		// It ensures a ROW, never a default: connections have none.
		await ensureConnectionModel(db, id, (merged as any).model)
	}

	// The edit form loads the real key back into its input on edit (same
	// pattern as vectorization:listModels) — decrypt here, at the point
	// it's about to leave the server, not earlier (the backfill-defaults
	// comparison above deliberately operates on the still-encrypted
	// envelope so it round-trips byte-for-byte when nothing actually
	// changed).
	if (connection.extraJson) {
		connection = {
			...connection,
			extraJson: {
				...connection.extraJson,
				apiKey: decryptApiKeyField(connection.extraJson.apiKey) ?? ""
			}
		}
	}

	return { connection }
}

/**
 * The same endpoint, pushed rather than answered.
 *
 * The ONE spelling of this cascade, so a push never disagrees with the reply
 * about what `connections:get` carries. A row that vanished between a write's
 * own validation and this push has nothing worth sending: throwing leaves
 * `evaluate` in `sockets/index.ts` to log it and emit nothing, where a null
 * connection would reach an open edit form as a row that had been emptied.
 */
function resendConnection(
	id: number,
	emitToUser: (event: string, data: any) => void
) {
	return emitToUser("connections:get", async () => {
		const res = await buildConnectionsGet(id)
		if (!res.connection) throw new Error("Connection not found.")
		return res
	})
}

export const connectionsGet: Handler<
	Sockets.Connections.Get.Params,
	Sockets.Connections.Get.Response
> = {
	event: "connections:get",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			const res = {
				error: "Access denied. Only admin users can manage connections."
			}
			emitToUser("error", res)
			throw new Error(
				"Access denied. Only admin users can manage connections."
			)
		}

		const res = await buildConnectionsGet(params.id)
		if (!res.connection) {
			emitToUser("error", { error: "Connection not found." })
			throw new Error("Connection not found.")
		}

		emitToUser("connections:get", res)
		return res
	}
}

export const connectionsCreate: Handler<
	Sockets.Connections.Create.Params,
	Sockets.Connections.Create.Response
> = {
	event: "connections:create",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			const res = {
				error: "Access denied. Only admin users can manage connections."
			}
			emitToUser("error", res)
			throw new Error(
				"Access denied. Only admin users can manage connections."
			)
		}

		// A local ONNX connection on a machine that cannot load the runtime
		// would be a connection whose every model is a Download that fails.
		// The pickers show these types disabled with the same reason; this is
		// the refusal behind them, for the Document View form and raw calls.
		// Existing rows are left alone — a later build may run them.
		if (onnxModalityOf(String(params.connection?.type ?? ""))) {
			const unrunnable = await localOnnxRefusal()
			if (unrunnable) {
				emitToUser("connections:create:error", { error: unrunnable })
				throw new Error(unrunnable)
			}
		}

		let data = { ...params.connection }
		data = withConnectionDefaults(data as any)
		data = withEncryptedApiKey(data)
		// The name is prefilled from the preset on the client, but a preset
		// is not a name: two connections from one preset would otherwise read
		// the same in every picker. Refused here rather than only in the
		// sidebar, because the wizard and the document-view page create too.
		const createType = String((data as any).type ?? "")
		let desiredName = String((data as any).name ?? "").trim()
		const onnxName = LOCAL_ONNX_CONNECTION_NAME[createType]
		if (onnxName) {
			// Serene Pub keeps one row per local ONNX type, under a fixed name.
			const existing = await db.query.connections.findFirst({
				where: (c, { eq }) => eq(c.type, createType),
				columns: { name: true }
			})
			if (existing) {
				const error = `Serene Pub already has "${existing.name}". Download models into it instead.`
				emitToUser("connections:create:error", { error })
				throw new Error(error)
			}
			desiredName = onnxName
		}
		if (!desiredName) {
			const error = "Connection name is required."
			emitToUser("connections:create:error", { error })
			throw new Error(error)
		}
		if (
			!onnxName &&
			(await connectionNameTaken(desiredName, undefined, createType))
		) {
			const error = `A connection named "${desiredName}" already exists.`
			emitToUser("connections:create:error", { error })
			throw new Error(error)
		}
		;(data as any).name = desiredName
		if (data.type === CONNECTION_TYPE.OLLAMA) {
			const clash = await ollamaHostTaken(data.baseUrl)
			if (clash) {
				const error = ollamaHostTakenError(clash, String(data.baseUrl))
				emitToUser("connections:create:error", { error })
				throw new Error(error)
			}
		}
		if ("id" in data) delete data.id
		// Always remove id before insert to let DB auto-increment
		if ("id" in data) delete data.id
		// The picker sends the preset this was created from, and the column
		// holds the SLUG — a numeric preset `value` landing here would key
		// nothing in PRESET_CAPABILITIES while reading like a real slug forever
		// after. NULL is the honest answer for a custom endpoint.
		//
		// The rule itself now lives in `normalizeConnectionPreset`, shared with
		// `connectionsUpdate`, which had no sanitation at all and so persisted
		// values this line had always rejected. `?? null` because create's
		// answer to "nothing said" is the column default rather than "leave it
		// alone" — there is nothing to leave.
		//
		// The normalizer's `notice` is dropped here on purpose: `Create.Response`
		// has no channel for one, no client can currently produce a claim that
		// earns one (the picker sends a slug off the very list this validates
		// against, or nothing), and adding one is the create-surface work that is
		// a separate task.
		data.preset =
			normalizeConnectionPreset(data.preset, data.type).preset ?? null
		// Resolved at write time and cached on the row: the picker reads every
		// connection against every slot, and resolving there would mean loading
		// an adapter module per row (see connections/resolve.ts).
		//
		// `capabilities` is server-owned here exactly as in `connectionsUpdate`:
		// a client copy (a duplicated row, a pasted payload) would otherwise
		// carry its probe and overrides onto a row that never earned them, and
		// `resolveConnectionCapabilities` reads those layers. Stripped BEFORE
		// resolving, so the cache is computed from adapter + preset alone. The
		// model-sync pair is the sync's to write, never the payload's.
		delete (data as any).capabilities
		delete (data as any).modelsSyncedAt
		delete (data as any).modelsSyncError
		// ComfyUI's server facts are the server's to write (a duplicated
		// row would carry another server's checks): `imageGen/comfy/serverCheck`.
		// The key's credit tier is likewise the server's
		// (`connections/openRouterKey`).
		if (
			(data as any).extraJson &&
			typeof (data as any).extraJson === "object"
		) {
			delete (data as any).extraJson.comfy
			delete (data as any).extraJson[OPENROUTER_KEY_FACTS_KEY]
		}
		data.capabilities = {
			resolved: resolveConnectionCapabilities(data)
		}
		// The `model` field a form may still send names a MODEL, not a column:
		// the endpoint row carries no model (connections have none), so the
		// string becomes a row in `connection_models` and never touches the
		// insert. `ensureConnectionModel` ensures the ROW, never a default.
		const formModel = (data as any).model
		delete (data as any).model
		const [conn] = await db
			.insert(schema.connections)
			.values(data)
			.returning()
		await ensureConnectionModel(db, conn.id, formModel)
		// ⚠ Saving a connection does NOT make it the default. Anything.
		//
		// This used to auto-star the first connection ever saved — "only when no
		// default exists yet", which reads harmless and was not: it wrote
		// `text->text` regardless of what the row could DO, so an instance whose
		// first connection was an image endpoint got that endpoint as its chat
		// default, and the failure arrived later, from `getConnectionAdapter`,
		// naming a type rather than the choice nobody made.
		//
		// The ruling: "pipelines will not automatically choose a saved connection
		// just because it exists. it needs to be set somewhere in the app for
		// use." Existing is not choosing, and being the only one is not choosing
		// either. A connection becomes usable by being registered in
		// Admin → Defaults, or by the explicit one-click paths that call
		// `connectionsSetDefault` with the capability they mean
		// (`koboldcpp:connectModel`, `ollama:connectModel`).
		await emitToUser("connections:list", () => buildConnectionsList())
		const res: Sockets.Connections.Create.Response = { connection: conn }
		// The ack answers the tab that pressed Save and no other: every tab of
		// the user listens on `connections:create` to select the row it just
		// made, so a room-wide ack made a second open sidebar jump to (and
		// adopt as its draft) a connection somebody else created. The other
		// tabs learn of the row from the `connections:list` broadcast above.
		replyToAsker(socket, "connections:create", res)
		return res
	}
}

export const connectionsUpdate: Handler<
	Sockets.Connections.Update.Params,
	Sockets.Connections.Update.Response
> = {
	event: "connections:update",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			const res = {
				error: "Access denied. Only admin users can manage connections."
			}
			emitToUser("error", res)
			throw new Error(
				"Access denied. Only admin users can manage connections."
			)
		}

		const id = params.connection.id
		if ("id" in params.connection) delete (params.connection as any).id
		// `capabilities` is server-owned: `persistCapabilities` below is its only
		// writer, and letting the payload carry it would defeat that. The client
		// round-trips the whole row — `connections:get` hands it over, the sidebar
		// holds it, and pressing Test does not refresh the copy it holds. So a
		// Save after a Test wrote the PRE-test column back over the probe, and
		// the read-then-write below then faithfully preserved the wreckage. The
		// same mechanism would eat `overrides` the moment a toggle UI exists.
		// The model-sync pair is server-owned the same way: only
		// `syncConnectionModels` writes it, and the round-tripped copy arrives
		// as a JSON string the timestamp column cannot take.
		const {
			capabilities: _serverOwned,
			modelsSyncedAt: _syncedAt,
			modelsSyncError: _syncError,
			...editable
		} = params.connection as Record<string, unknown>

		// Renames obey the same uniqueness as creates: pickers show names
		// alone, so a rename onto a taken name unorders them just the same.
		if (typeof editable.name === "string") {
			const desiredName = editable.name.trim()
			if (!desiredName) {
				const error = "Connection name is required."
				emitToUser("connections:update:error", { error })
				throw new Error(error)
			}
			const storedForName = await db.query.connections.findFirst({
				where: (c, { eq }) => eq(c.id, id),
				columns: { type: true, name: true }
			})
			if (
				storedForName &&
				LOCAL_ONNX_CONNECTION_NAME[storedForName.type] &&
				desiredName !== (storedForName.name ?? "").trim()
			) {
				const error = `"${storedForName.name}" comes with Serene Pub and keeps its name.`
				emitToUser("connections:update:error", { error })
				throw new Error(error)
			}
			const nameType =
				"type" in editable
					? String(editable.type ?? "")
					: storedForName?.type
			if (await connectionNameTaken(desiredName, id, nameType)) {
				const error = `A connection named "${desiredName}" already exists.`
				emitToUser("connections:update:error", { error })
				throw new Error(error)
			}
			editable.name = desiredName
		}

		// `preset` is the other payload field that is not simply the client's to
		// state, and until this it was the one nobody checked: create has coerced
		// it since the column landed, update passed it straight to `.set()`, so an
		// update stored what a create would have thrown away. It does not merely
		// sit there either — the `resolveConnectionCapabilities` call below caches
		// a capability set computed FROM it, and that cache is what the config
		// picker and the bind guard read.
		//
		// Read the row first rather than judging `updated` afterwards: by then the
		// bad value is stored and the cache is already built on it. The stored row
		// is also the only thing that can answer a PARTIAL payload's two open
		// questions — which type the preset is about to sit on, and which preset a
		// bare type change is about to strand.
		const stored = await db.query.connections.findFirst({
			where: (c, { eq }) => eq(c.id, id),
			columns: {
				type: true,
				preset: true,
				baseUrl: true,
				tokenCounter: true
			}
		})
		const nextType =
			typeof editable.type === "string" ? editable.type : stored?.type
		// The two app-made local ONNX rows are one per type and Serene Pub's own
		// (owner 2026-11-04): a row never becomes one, and one never becomes
		// something else — create and delete refuse the same way.
		if (
			typeof editable.type === "string" &&
			stored &&
			editable.type !== stored.type &&
			(onnxModalityOf(editable.type) || onnxModalityOf(stored.type))
		) {
			const error = "A local ONNX connection keeps its type: Serene Pub makes it, one per type."
			emitToUser("connections:update:error", { error })
			throw new Error(error)
		}

		// A second Ollama connection to a host is refused here as at create.
		// ⚠ Only when the host CHANGES (or the row becomes Ollama). Installs that
		// had both an Ollama and an Ollama-embeddings connection to one host were
		// left with two Ollama rows to it by the 2026-09-25 rename, and checking
		// every edit would refuse even a rename of one — locking somebody out of
		// the very duplicates they need to tidy. Those stay editable; nobody can
		// move a row INTO a host another one already has.
		if (nextType === CONNECTION_TYPE.OLLAMA) {
			const nextBaseUrl =
				"baseUrl" in editable
					? (editable.baseUrl as string)
					: stored?.baseUrl
			const hostChanged = !sameHost(nextBaseUrl, stored?.baseUrl)
			const becameOllama = stored?.type !== CONNECTION_TYPE.OLLAMA
			if (hostChanged || becameOllama) {
				const clash = await ollamaHostTaken(nextBaseUrl, id)
				if (clash) {
					const error = ollamaHostTakenError(
						clash,
						String(nextBaseUrl)
					)
					emitToUser("connections:update:error", { error })
					throw new Error(error)
				}
			}
		}
		const preset = normalizeConnectionPreset(
			// The payload's claim where it made one, and the STORED slug where it
			// did not: changing only `type` strands the preset just as surely as
			// sending a stale pair does, and nothing else would notice.
			"preset" in editable ? editable.preset : stored?.preset,
			nextType
		)
		if (preset.preset !== undefined) editable.preset = preset.preset
		else delete editable.preset

		const updateData = withEncryptedApiKey(editable as any)
		// Server-owned facts under `extraJson.comfy` (`serverCheck.ts`) survive
		// a save from a client's stale copy: the stored row's, never the form's.
		if (updateData.extraJson && typeof updateData.extraJson === "object") {
			// `extraJson.openrouter` (the key's credit tier) too, except that a
			// changed key drops it: the fact belonged to the old key.
			const {
				comfy: _clientCopy,
				[OPENROUTER_KEY_FACTS_KEY]: _clientTier,
				...rest
			} = updateData.extraJson as Record<string, unknown>
			const storedExtra = (
				await db.query.connections.findFirst({
					where: (c, { eq }) => eq(c.id, id),
					columns: { extraJson: true }
				})
			)?.extraJson as Record<string, unknown> | undefined
			const storedComfy = storedExtra?.comfy
			const keyChanged =
				decryptApiKeyField(storedExtra?.apiKey) !==
				decryptApiKeyField((editable as any).extraJson?.apiKey)
			const storedTier = keyChanged
				? undefined
				: storedExtra?.[OPENROUTER_KEY_FACTS_KEY]
			updateData.extraJson = {
				...rest,
				...(storedComfy ? { comfy: storedComfy } : {}),
				...(storedTier
					? { [OPENROUTER_KEY_FACTS_KEY]: storedTier }
					: {})
			}
		}
		// The endpoint row carries no model — strip a legacy `model` field off
		// the payload before the write, then promote it to a real model row.
		// A partial update that says nothing about the model touches nothing.
		const payloadModel =
			"model" in editable ? (editable.model as string | null) : undefined
		delete (updateData as any).model
		// A different type or address is another server: the last model listing
		// (and its error) belongs to the old one, so the stamp is cleared here
		// and the next sync of any kind, forced or not, lists the new address.
		if (
			("type" in editable && editable.type !== stored?.type) ||
			("baseUrl" in editable && editable.baseUrl !== stored?.baseUrl)
		)
			(updateData as any).modelsSyncedAt = null
		// The address and the type are half of the embedding identity
		// (`api::<baseUrl>::<model>`), so an edit to the starred connection can
		// move the star as surely as pressing it: the consequence runs around
		// the write. A respelling of the same address re-stamps the vectors;
		// a different address re-indexes, with the queue stopped first.
		const updated = await withStarConsequences(db, async () => {
			const [row] = await db
				.update(schema.connections)
				.set(updateData)
				.where(eq(schema.connections.id, id))
				.returning()
			if (row && payloadModel !== undefined) {
				await ensureConnectionModel(db, id, payloadModel)
			}
			// Re-resolved because an edit can change the type or the preset,
			// and from the row that came back rather than from the payload: a
			// partial update need not have carried either field, and resolving
			// without them would cache an empty set over a good one. The
			// durable halves survive — persistCapabilities keeps the probe and
			// overrides it isn't handed.
			if (row)
				await persistCapabilities(db, id, {
					resolved: resolveConnectionCapabilities(row)
				})
			return row
		})
		// Cached logit bias token ids answer for one tokenizer: another
		// server or tokenizer setting makes them another vocabulary's. (They
		// are keyed by model, and a model's own edit prunes in `updateModel`.)
		const changed = (key: "type" | "baseUrl" | "tokenCounter") =>
			key in editable && editable[key] !== stored?.[key]
		if (
			updated &&
			(changed("type") || changed("baseUrl") || changed("tokenCounter"))
		)
			await pruneLogitBiasTokens(db, id)
		// connectionsGet.handler already builds the fully-processed record
		// (CONNECTION_DEFAULTS backfill + decrypted apiKey) and broadcasts its
		// own "connections:get" — reuse its return value here instead of the
		// raw (still-encrypted, non-backfilled) `updated` row, so the
		// "connections:update" ack itself carries a client-safe, fully
		// processed connection the UI can use to reset its unsaved-changes
		// baseline immediately, without waiting on/racing that second,
		// incidental broadcast. `getResult.connection` is only null when the
		// id isn't found, which can't be the case here (the update above just
		// succeeded against it) — the `?? updated` fallback exists purely to
		// satisfy Update.Response's non-null `connection` type.
		//
		// The one `connections:get` cascade that is NOT lazy, because this ack
		// reads its value: there is no query for the gate to skip when the
		// answer is needed either way. The gate still applies to its EMIT —
		// `emitToUser` delivers plain data on a gated event per interested
		// socket — so what is unconditional is the read, not the push.
		const getResult = await connectionsGet.handler(
			socket,
			{ id },
			emitToUser
		)
		const res: Sockets.Connections.Update.Response = {
			connection: getResult.connection ?? updated,
			// Only when something was actually discarded. A save is still a
			// success — the row is written and the ack carries it — so this rides
			// alongside rather than replacing it, and the clients say it out loud
			// instead of letting a preset vanish quietly.
			...(preset.notice ? { notice: preset.notice } : {})
		}
		emitToUser("connections:update", res)
		await user(socket, {}, emitToUser)
		await emitToUser("connections:list", () => buildConnectionsList())
		// A type or preset edit re-resolves the capability cache above, which
		// can strand a default this row is registered for; see setCapability.
		await emitToUser("connectionDefaults:list", () =>
			buildConnectionDefaultsList()
		)
		return res
	}
}

/* --- capability overrides (0175) ------------------------------------- */

const CAPABILITY_DENIED =
	"Access denied. Only admin users can manage connections."

/**
 * The capability column, for the panel that toggles it.
 *
 * Its own read rather than a field on `connections:get`, and its own write
 * rather than a field on `connections:update` — see the server-ownership comment
 * in connectionsUpdate above, which strips `capabilities` off that payload
 * precisely so a client's stale copy cannot land back on top of a probe. A panel
 * fed from the editor's `connection` would walk into the same bug from the other
 * side, so it is handed an id and fetches for itself.
 *
 * `type` and `preset` ride along because the panel needs the KEY SPACE, and that
 * belongs to the saved row: Document View's edit page can change `type` in local
 * state long before anything is saved, and rendering the half-changed value
 * would offer switches the stored connection has no field for.
 */
async function capabilitiesView(
	id: number
): Promise<Sockets.Connections.Capabilities.Response> {
	const row = await db.query.connections.findFirst({
		where: (c, { eq }) => eq(c.id, id),
		columns: { id: true, type: true, preset: true, capabilities: true }
	})
	if (!row) return { connectionId: id, error: "Connection not found." }
	return {
		connectionId: id,
		type: row.type,
		preset: row.preset ?? null,
		capabilities: capabilityColumn(row)
	}
}

export const connectionsCapabilities: Handler<
	Sockets.Connections.Capabilities.Params,
	Sockets.Connections.Capabilities.Response
> = {
	event: "connections:capabilities",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			const res = { connectionId: params.id, error: CAPABILITY_DENIED }
			emitToUser("connections:capabilities:error", {
				error: CAPABILITY_DENIED
			})
			return res
		}
		const res = await capabilitiesView(params.id)
		if (res.error) {
			emitToUser("connections:capabilities:error", { error: res.error })
			return res
		}
		emitToUser("connections:capabilities", res)
		return res
	}
}

export const connectionsSetCapability: Handler<
	Sockets.Connections.SetCapability.Params,
	Sockets.Connections.SetCapability.Response
> = {
	event: "connections:setCapability",
	handler: async (socket, params, emitToUser) => {
		const fail = (error: string) => {
			emitToUser("connections:setCapability:error", { error })
			return { connectionId: params.id, error }
		}
		if (!socket.user!.isAdmin) return fail(CAPABILITY_DENIED)

		const row = await db.query.connections.findFirst({
			where: (c, { eq }) => eq(c.id, params.id),
			columns: { id: true, type: true, preset: true, capabilities: true }
		})
		if (!row) return fail("Connection not found.")

		// THE GATE. `resolveCapabilities` already ignores a key the adapter never
		// declared, so an undeclared override changes nothing today — but it is
		// DURABLE, and the key space moves when the type does. Junk written here
		// would sit in the column until someone switched an OpenAI-compatible
		// connection to a type that does declare it, and then RESURRECT as a
		// setting nobody made. Refuse it at the door instead.
		const declared = adapterCapabilities(row.type)?.supports?.[
			params.capability
		]
		if (declared === undefined)
			return fail(
				`This connection type has no ${capabilityLabel(params.capability)} to switch — its protocol cannot express it.`
			)

		// Three states, and only three. A value off this list is a malformed
		// payload rather than a new state, and writing it would put a grade
		// nothing can read into the durable half of the column.
		//
		// `"none"` is a legal `Band` and is deliberately NOT accepted: `false`
		// already says off, and a second spelling of it would be a durable value
		// whose meaning depends on which writer produced it.
		const { value } = params
		if (
			value !== null &&
			value !== false &&
			value !== "native" &&
			value !== "emulated"
		)
			return fail("Unrecognised capability setting.")

		const current = capabilityColumn(row)
		const overrides: CapabilityOverrides = { ...(current.overrides ?? {}) }
		// null DELETES rather than writing `false`. The two look identical on
		// screen and mean opposite things: an absent key hands authority back to
		// the probe — the honest owner of what the backend actually does — while
		// `false` outranks every probe that will ever run, permanently blinding
		// the row to it.
		//
		// The wire says a BAND and the column stores a GRADE, and this is the one
		// place that converts. `"native"` is the capability's top band — 2 for
		// `tools`, 1 for `text->image` — so the number cannot be decided by a
		// client that would have to carry every capability's scale to do it.
		if (value === null) delete overrides[params.capability]
		else
			overrides[params.capability] =
				value === false ? false : gradeOf(params.capability, value)

		const resolved = resolveConnectionCapabilities({
			type: row.type,
			preset: row.preset,
			capabilities: { ...current, overrides }
		})
		// No `probe` key, so the stored one survives — this write is a person's,
		// and it knows nothing about what the backend last answered. `overrides`
		// is always an OBJECT, `{}` included: undefined reads as "keep what is
		// stored", so clearing the last override would be a silent no-op.
		const written = await persistCapabilities(db, row.id, {
			resolved,
			overrides
		})

		const res: Sockets.Connections.SetCapability.Response = {
			connectionId: row.id,
			type: row.type,
			preset: row.preset ?? null,
			capabilities: written
		}
		// This event ONLY. Not connectionsGet, whose broadcast carries a whole
		// connection and, through ConnectionsSidebar's handler, replaces both
		// `connection` and `originalConnection` — silently discarding the
		// in-progress name/URL/model edits of the very form this panel sits in.
		emitToUser("connections:setCapability", res)
		// A toggled capability can leave a registered default unable to do
		// its job, and Admin → Defaults marks that from its own list — the
		// same push `connections:syncModels` makes. Lazy, so it is built only
		// while that page holds the key.
		await emitToUser("connectionDefaults:list", () =>
			buildConnectionDefaultsList()
		)
		return res
	}
}

export const connectionsLlmLanes: Handler<
	Sockets.Connections.LlmLanes.Params,
	Sockets.Connections.LlmLanes.Response
> = {
	event: "connections:llmLanes",
	handler: async (socket, _params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			emitToUser("connections:llmLanes:error", {
				error: CAPABILITY_DENIED
			})
			return { hosts: [] }
		}
		const res = { hosts: await listLlmLaneHosts() }
		emitToUser("connections:llmLanes", res)
		return res
	}
}

export const connectionsSetLlmLaneWidth: Handler<
	Sockets.Connections.SetLlmLaneWidth.Params,
	Sockets.Connections.SetLlmLaneWidth.Response
> = {
	event: "connections:setLlmLaneWidth",
	handler: async (socket, params, emitToUser) => {
		const { laneKey, width } = params
		const fail = (error: string) => {
			emitToUser("connections:setLlmLaneWidth:error", { error })
			return { laneKey, width, error }
		}
		if (!socket.user!.isAdmin) return fail(CAPABILITY_DENIED)
		const { error } = await setLlmLaneWidth(laneKey, width)
		if (error) return fail(error)
		const res = { laneKey, width }
		emitToUser("connections:setLlmLaneWidth", res)
		emitToUser("connections:llmLanes", { hosts: await listLlmLaneHosts() })
		return res
	}
}

export const connectionsDelete: Handler<
	Sockets.Connections.Delete.Params,
	Sockets.Connections.Delete.Response
> = {
	event: "connections:delete",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			const res = {
				error: "Access denied. Only admin users can manage connections."
			}
			emitToUser("error", res)
			throw new Error(
				"Access denied. Only admin users can manage connections."
			)
		}

		// The two local ONNX rows come with Serene Pub and are not deleted;
		// a person frees space by removing a model's files. They stay on
		// every device (owner ★C-4, 2026-11-04): where the runtime can't load
		// they read Unavailable, and their models' files can still be removed.
		const doomed = await db.query.connections.findFirst({
			where: (c, { eq }) => eq(c.id, params.id),
			columns: { type: true, name: true }
		})
		// A delete that matched nothing never answers as a success.
		if (!doomed) {
			emitToUser("error", { error: "Connection not found." })
			throw new Error("Connection not found.")
		}
		if (onnxModalityOf(doomed.type)) {
			// No `connections:delete:error` event type exists; "error" is
			// the one the admin check above uses.
			const error = `"${doomed.name}" comes with Serene Pub and can't be deleted. To free space, use Delete from disk on one of its models instead.`
			emitToUser("error", { error })
			throw new Error(error)
		}

		// No clear-on-delete dance. `connection_defaults.connection_id` is
		// ON DELETE SET NULL, so deleting a connection releases every capability
		// it held, in one statement, for capabilities this handler has never
		// heard of. The read-then-unstar that used to sit here only ever knew
		// about `text->text`: an image connection holding `text->image` was
		// deleted with its registration left pointing at a row that no longer
		// existed, and the failure surfaced at render time as a dangling id.
		//
		// The cascade is also what makes the "cleared" refusal a different
		// sentence from "unset" — a surviving row with a null connection is the
		// only evidence that something WAS set up and is now gone
		// (capabilityTarget.ts).
		//
		// The cascade releases a star silently, though, and a released star
		// has a consequence: the queue must stop and the model unload, rather
		// than stay resident until its TTL (plan A10).
		await withStarConsequences(db, () =>
			db
				.delete(schema.connections)
				.where(eq(schema.connections.id, params.id))
		)
		await emitToUser("connections:list", () => buildConnectionsList())
		const res: Sockets.Connections.Delete.Response = { id: params.id }
		emitToUser("connections:delete", res)
		// The defaults ride on `systemSettings:get`, and the cascade above may
		// just have emptied one. Without this the star stays on screen against a
		// connection that is gone.
		await emitToUser("systemSettings:get", () => buildSystemSettingsGet())
		return res
	}
}

/**
 * Register one connection as the instance's default for ONE capability.
 *
 * Renamed from `connections:setUserActive`, which had not been about a user
 * since the per-user active connection was retired, and which wrote two places:
 * `system_settings.default_connection_id` AND the capability-keyed table. Both,
 * "in step" — except reads checked the table first and the column only when the
 * row was ABSENT, never when it was merely STALE, so on an upgraded install
 * every star press after the first landed in the column, lost to the seeded row,
 * and left pipeline runs on the old connection while every legacy screen
 * honoured the new one. A fresh install has no seeded row, so the fallback
 * worked and local testing never saw it. The column is gone (0181) and
 * `connection_defaults` is the only store.
 *
 * ⚠ `capability` is required and is NOT derived from the connection. One
 * KoboldCPP row can serve five capabilities, and the derivation most likely to
 * be written is "the first one it can do" — which is how an image-capable
 * connection becomes the chat default. The caller names what it means.
 *
 * A null id writes null rather than skipping, so unstarring CLEARS the
 * registration instead of stranding the last value — and lands the row in the
 * same state the delete cascade produces, which is what the "cleared" refusal
 * reads.
 */
export const connectionsSetDefault: Handler<
	Sockets.Connections.SetDefault.Params,
	Sockets.Connections.SetDefault.Response
> = {
	event: "connections:setDefault",
	handler: async (socket, params, emitToUser) => {
		/**
		 * Every refusal, said once. The bare `error` event is what the shell
		 * toasts (and Document View shows inline); the event's own `:error`
		 * is what tells the socket wrapper a specific answer went out. With
		 * only the first, the wrapper ALSO sent its generic "An error occurred
		 * while processing your request." — a second toast, titled
		 * "Connections Set Default failed", that named no reason at all.
		 */
		const refuse: (error: string) => never = (error) => {
			emitToUser("error", { error })
			emitToUser("connections:setDefault:error", { error })
			throw new Error(error)
		}
		if (!socket.user!.isAdmin)
			refuse(
				"Access denied. Only admin users can set the default connection."
			)

		// The star is refused where the connection cannot do the thing, rather
		// than accepted and failed later at dispatch. Registering an image-only
		// endpoint as the chat default is a write that succeeds, shows a star on
		// screen, and then fails every Send with a sentence about adapters — and
		// it is exactly what the deleted auto-star did on its own.
		//
		// `starRefusal` is the ONE judgement, shared with Admin → Defaults
		// (`connectionDefaults:set`) so the two doors cannot disagree about
		// which choices a star accepts. Clearing (`id: null`) is never refused.
		const refusal = await starRefusal(db, {
			capability: params.capability,
			connectionId: params.id,
			connectionModelId: params.modelId
		})
		if (refusal) refuse(refusal)

		/**
		 * The write, and the consequence of the star it moves.
		 *
		 * ⚠ A modality-specific consequence in a generic handler, and it
		 * belongs with the write rather than in the screens that press the
		 * button. Every stored vector came from the model the embedding star
		 * named a moment ago (and every annotation from the entity star's
		 * extractor), so "the target changed" has to follow whatever moved it —
		 * this handler, Admin → Defaults, a connection edit, a delete. In a
		 * client it would be a rule several screens each have to remember; in
		 * `setCapabilityDefault` it would be a consequence inside the storage
		 * boundary, which that file's header rules out. `withStarConsequences`
		 * is the one place every door calls.
		 *
		 * Nothing happens unless the model IDENTITY moved, so pressing the star
		 * twice, or starring a second row naming the same endpoint and model,
		 * costs nothing.
		 */
		await withStarConsequences(
			db,
			() =>
				setCapabilityDefault(db, params.capability, {
					connectionId: params.id ?? null,
					// Both halves, always: an endpoint-level registration (null
					// model) is refused above, so reaching here with one would
					// be a writer that skipped validation.
					connectionModelId:
						params.id == null ? null : (params.modelId ?? null)
				}),
			[params.capability]
		)

		// An image pair's sampling preset: swapped from what the model FILE
		// says, or said to have stayed (`imageSamplingFamily.ts`). Before the
		// reply, so the sentence rides in it; never a reason the write fails.
		let samplingNote: string | null = null
		if (params.id != null && params.capability === "text->image") {
			try {
				const { settleImageSamplingAfterUse } = await import(
					"$lib/server/connections/imageSamplingFamily"
				)
				samplingNote = await settleImageSamplingAfterUse(db, params.capability, {
					connectionId: params.id,
					connectionModelId: params.modelId ?? null
				})
			} catch (e) {
				console.warn("[connections:setDefault] sampling preset not settled:", e)
			}
		}
		const res: Sockets.Connections.SetDefault.Response = {
			ok: true,
			capability: params.capability,
			id: params.id,
			modelId: params.id == null ? null : (params.modelId ?? null),
			...(samplingNote ? { samplingNote } : {})
		}
		emitToUser("connections:setDefault", res)

		/**
		 * The write has landed and been answered; everything below only TELLS
		 * other views. A failure here is logged, never thrown: thrown, it
		 * reached the wrapper's generic error and a person whose default had
		 * just been set was told that setting it failed.
		 */
		const tell = async (what: string, send: () => unknown) => {
			try {
				await send()
			} catch (e) {
				console.error(`connections:setDefault: ${what} failed`, e)
			}
		}
		if (params.id) {
			const id = params.id
			await tell("resending the connection", () =>
				resendConnection(id, emitToUser)
			)
		}
		// The defaults ride on `systemSettings:get`, so this is how every client
		// learns the star moved.
		await tell("systemSettings:get", async () =>
			emitToUser("systemSettings:get", () => buildSystemSettingsGet())
		)
		await tell("users:current", async () =>
			emitToUser("users:current", () =>
				buildUsersCurrent(socket.user!.id)
			)
		)
		// Admin → Defaults renders from its own list, and a star pressed here
		// (or by a manager's "Use in Reply") is the same registration that page
		// makes — so it is told too, at the price of one query only while the
		// page is open.
		await tell("connectionDefaults:list", async () =>
			emitToUser("connectionDefaults:list", () =>
				buildConnectionDefaultsList()
			)
		)

		return res
	}
}

export const connectionsTest: Handler<
	Sockets.Connections.Test.Params,
	Sockets.Connections.Test.Response
> = {
	event: "connections:test",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			const res: Sockets.Connections.Test.Response = {
				ok: false,
				error: "Access denied. Only admin users can test connections.",
				models: []
			}
			emitToUser("error", res)
			throw new Error(
				"Access denied. Only admin users can test connections."
			)
		}

		// Every call here can reach an external host via the connection's own
		// configured base URL, with no throttling otherwise. Keyed per user:
		// an instance-wide budget let one admin's testing lock every other
		// admin out of the button.
		const rateLimitKey = `${socket.user!.id}:connections:test`
		if (loginRateLimit.isRateLimited(rateLimitKey)) {
			// `connectionId` rides on the refusal too: the forms clear their
			// "testing" state off the reply for THEIR row, and a refusal that
			// named no row left the spinner running forever.
			const res: Sockets.Connections.Test.Response = {
				ok: false,
				error: "Rate limited. Please wait a moment and try again.",
				models: [],
				connectionId: params.connection?.id
			}
			emitToUser("connections:test", res)
			return res
		}
		loginRateLimit.recordFailedAttempt(rateLimitKey)

		try {
			// getConnectionAdapter always throws for an unsupported type
			// rather than returning a falsy Adapter — moved inside this try
			// (was previously outside it) so that throw produces this
			// handler's own clean {ok:false, error, connectionId} response
			// instead of an uncaught error.
			const { testConnection, listModels } = await adapterIO(
				params.connection.type
			)
			const result = await testConnection(params.connection)
			let models: any[] = []
			let error: string | null = null
			let capabilities: CapabilitySet | undefined
			if (result.ok) {
				const modelsRes = await listModels(params.connection)
				// Thrown into the catch below, whose `connections:test` ok:false
				// reply IS the report. A bare `error` emit here as well made the
				// one failure toast twice.
				if (modelsRes.error) throw new Error(modelsRes.error)
				models = modelsRes.models || []
				error = modelsRes.error || null
				// A reachable backend is the only thing that can answer the
				// probe layer, so a passing test is where it comes from — keyed
				// off `ok` alone, since LM Studio legitimately passes while
				// still reporting an error string.
				const probe = probedCapabilities((result as any).extra)
				// Resolved against the STORED row for a saved connection, and
				// only against the form payload for one that has never been
				// saved. `params.connection` is whatever the client is holding,
				// and its `capabilities` half is the durable record of what a
				// person toggled — resolving from the client's copy would let a
				// stale editor overwrite the overrides with what it happened to
				// load, which is the same clobber `connections:update` had.
				const stored = params.connection?.id
					? await db.query.connections.findFirst({
							where: (c, { eq }) =>
								eq(c.id, params.connection.id!)
						})
					: undefined
				// Whether what was tested IS the saved row. Only then may the
				// result be written to it: a test of an unsaved edit (another
				// address, key, type or preset) listed a DIFFERENT host, and
				// syncing that listing onto the saved row marked its real models
				// missing and stamped it fresh — so the next open skipped the
				// re-list that would have repaired it. A draft test answers in
				// the reply alone.
				const testedIsSaved =
					!!stored && draftMatchesStored(params.connection, stored)
				capabilities = resolveConnectionCapabilities(
					// The form's type/preset, since testing an unsaved EDIT of
					// either has to resolve against what is on screen; the
					// stored capabilities, since those are not the form's to own.
					{
						type: params.connection.type,
						preset: (params.connection as any).preset,
						capabilities: (stored as any)?.capabilities
					},
					probe
				)
				// params.connection is form state: a connection being tested
				// before its first save has nowhere to keep any of this yet,
				// and one whose endpoint differs from the saved row's is not
				// a test of that row (see `testedIsSaved`).
				if (params.connection?.id && testedIsSaved) {
					await persistCapabilities(db, params.connection.id, {
						resolved: capabilities,
						probe
					})
					// A passing test just listed the host, so the listing is
					// persisted here rather than fetched a second time by a
					// sync: the rows follow the test, and the refresh budget
					// is untouched. Only reached when the form's endpoint is
					// the saved one, so the listing is the saved row's own.
					// ComfyUI: cache the `/object_info` the test read and
					// re-check the workflows recorded against it (§4.9 drift).
					if (params.connection.type === CONNECTION_TYPE.COMFYUI) {
						const { recordComfyTest } = await import(
							"$lib/server/imageGen/comfy/serverCheck"
						)
						await recordComfyTest(
							db,
							params.connection.id,
							(result as any).extra
						)
					}
					await syncConnectionModels(db, params.connection.id, {
						models,
						error: modelsRes.error ?? null
					})
					// OpenRouter: does this key's account have credit? Read
					// before the emits so they carry the answer (never throws).
					await recordOpenRouterKey(db, stored!)
					await emitToUser("connections:models", () =>
						connectionModelsView(params.connection.id!)
					)
					await emitToUser("connections:list", () =>
						buildConnectionsList()
					)
				}
			} else {
				error = result.error || "Connection failed."
			}
			// The `/object_info` summary is the row's cache, never the reply's.
			if ((result as any).extra?.comfy)
				delete (result as any).extra.comfy.objectInfo
			const res: Sockets.Connections.Test.Response = {
				ok: result.ok,
				error: error || null,
				models,
				connectionId: params.connection?.id,
				// Passed through untouched — core does not know what any given
				// adapter chose to include, which is the point.
				...((result as any).extra
					? { extra: (result as any).extra }
					: {}),
				...(capabilities ? { capabilities } : {})
			}
			emitToUser("connections:test", res)
			return res
		} catch (error: any) {
			console.error("Connection test error:", error)
			const res: Sockets.Connections.Test.Response = {
				ok: false,
				error: error?.message || String(error) || "Connection failed.",
				models: [],
				connectionId: params.connection?.id
			}
			emitToUser("connections:test", res)
			return res
		}
	}
}

export const connectionsRefreshModels: Handler<
	Sockets.Connections.RefreshModels.Params,
	Sockets.Connections.RefreshModels.Response
> = {
	event: "connections:refreshModels",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			const res: Sockets.Connections.RefreshModels.Response = {
				error: "Access denied. Only admin users can refresh models.",
				models: []
			}
			emitToUser("error", res)
			throw new Error(
				"Access denied. Only admin users can refresh models."
			)
		}

		// Per user — see `connections:test`.
		const rateLimitKey = `${socket.user!.id}:connections:refreshModels`
		if (loginRateLimit.isRateLimited(rateLimitKey)) {
			const res: Sockets.Connections.RefreshModels.Response = {
				error: "Rate limited. Please wait a moment and try again.",
				models: [],
				connectionId: params.connection?.id
			}
			emitToUser("connections:refreshModels", res)
			return res
		}
		loginRateLimit.recordFailedAttempt(rateLimitKey)

		try {
			// A SAVED connection is refreshed through the sync, so the
			// listing lands as rows (and marks what vanished) rather than
			// being shown once and forgotten. The stored row is what gets
			// listed — an unsaved edit to the base URL is what Test is for.
			// The listing still rides back for the document-view forms, which
			// render it as a transient dropdown.
			const savedId = params.connection?.id as number | undefined
			if (savedId) {
				const synced = await syncConnectionModelsById(db, savedId, {
					force: true
				})
				if (!synced) {
					const res: Sockets.Connections.RefreshModels.Response = {
						error: "Connection not found.",
						models: [],
						connectionId: savedId
					}
					emitToUser("connections:refreshModels", res)
					return res
				}
				await emitToUser("connections:models", () =>
					connectionModelsView(savedId)
				)
				await emitToUser("connections:list", () =>
					buildConnectionsList()
				)
				const res: Sockets.Connections.RefreshModels.Response = {
					models: synced.listing.error ? [] : synced.listing.models,
					error: synced.listing.error ?? null,
					connectionId: savedId
				}
				emitToUser("connections:refreshModels", res)
				return res
			}
			// Unsaved: a transient listing of whatever the form holds.
			// getConnectionAdapter can throw for an unsupported type — inside
			// this try so that surfaces as this handler's own clean error
			// response instead of an uncaught error.
			const { listModels } = await adapterIO(params.connection.type)
			const result = await listModels(params.connection)
			const res: Sockets.Connections.RefreshModels.Response = {
				models: result.error ? [] : (result.models ?? []),
				error: result.error ?? null,
				connectionId: undefined
			}
			emitToUser("connections:refreshModels", res)
			return res
		} catch (error: any) {
			console.error("Refresh models error:", error)
			const res: Sockets.Connections.RefreshModels.Response = {
				error: "Failed to refresh models.",
				models: [],
				connectionId: params.connection?.id
			}
			emitToUser("connections:refreshModels", res)
			return res
		}
	}
}

/**
 * 🚧 `models:refreshSpeech` — speech facts re-read for a saved connection's
 * speaking models. Admin only (members never touch model plumbing). The speech
 * store is imported lazily so adapters stay out of the socket-registration graph.
 */
export const modelsRefreshSpeech: Handler<
	Sockets.Connections.RefreshSpeech.Params,
	Sockets.Connections.RefreshSpeech.Response
> = {
	event: "models:refreshSpeech",
	handler: async (socket, params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			const msg =
				"Access denied. Only admin users can refresh speech facts."
			emitToUser("error", {
				error: msg,
				connectionId: params?.connectionId,
				results: []
			})
			throw new Error(msg)
		}
		const connectionId = Number(params?.connectionId)
		if (!Number.isInteger(connectionId)) {
			const res: Sockets.Connections.RefreshSpeech.Response = {
				connectionId,
				results: [],
				error: "Connection not found."
			}
			emitToUser("models:refreshSpeech", res)
			return res
		}
		const rateLimitKey = `${socket.user!.id}:models:refreshSpeech`
		if (loginRateLimit.isRateLimited(rateLimitKey)) {
			const res: Sockets.Connections.RefreshSpeech.Response = {
				connectionId,
				results: [],
				error: "Rate limited. Please wait a moment and try again."
			}
			emitToUser("models:refreshSpeech", res)
			return res
		}
		loginRateLimit.recordFailedAttempt(rateLimitKey)
		try {
			const { refreshSpeechFacts } = await import(
				"$lib/server/connectionAdapters/speech/speechFactsStore"
			)
			const results = await refreshSpeechFacts(db, connectionId, {
				model: params.model
			})
			await emitToUser("connections:models", () =>
				connectionModelsView(connectionId)
			)
			const res: Sockets.Connections.RefreshSpeech.Response = {
				connectionId,
				results
			}
			emitToUser("models:refreshSpeech", res)
			return res
		} catch (error: any) {
			console.error("Refresh speech facts error:", error)
			const res: Sockets.Connections.RefreshSpeech.Response = {
				connectionId,
				results: [],
				error: "Failed to refresh speech facts."
			}
			emitToUser("models:refreshSpeech", res)
			return res
		}
	}
}

// Registration function for all connection handlers
/* --- stop guards on a connection (18 §4b) ---------------------------- */

/**
 * The three answer with the same refreshed view, library-style: attach and
 * detach change both lists at once, and two fetches that could disagree are
 * one fetch that cannot.
 */
async function connectionScriptsView(
	connectionId: number
): Promise<Sockets.Connections.Scripts.Response> {
	const { listConnectionScripts, scriptsView, STOP_TYPE_ID } = await import(
		"$lib/server/pipelines/entities/scripts"
	)
	const attached = await listConnectionScripts(db, connectionId)
	const all = await scriptsView(db)
	const attachedIds = new Set(attached.map((s) => s.id))
	return {
		connectionId,
		attached: attached.map((s) => ({
			id: s.id,
			name: s.name,
			enabled: s.enabled
		})),
		available: all.scripts
			.filter((s) => s.typeId === STOP_TYPE_ID && !attachedIds.has(s.id))
			.map((s) => ({ id: s.id, name: s.name, enabled: s.enabled }))
	}
}

const connectionScriptsGate = (socket: any): string | null =>
	socket.user!.isAdmin
		? null
		: "Access denied. Only admin users can manage connections."

export const connectionsScripts: Handler<
	Sockets.Connections.Scripts.Params,
	Sockets.Connections.Scripts.Response
> = {
	event: "connections:scripts",
	handler: async (socket, params, emitToUser) => {
		const denied = connectionScriptsGate(socket)
		if (denied) {
			emitToUser("connections:scripts:error", { error: denied })
			return { error: denied }
		}
		const res = await connectionScriptsView(params.id)
		emitToUser("connections:scripts", res)
		return res
	}
}

/**
 * Re-send Admin › Scripts' list to every admin socket that declared it: an
 * attachment is a use, and the list's Use column and *Where used* name it.
 */
async function pushScripts(socket: { io?: unknown }): Promise<void> {
	const { pushScriptsAfter } = await import("./pipelines")
	await pushScriptsAfter(socket)
}

export const connectionsAttachScript: Handler<
	Sockets.Connections.ScriptWrite.Params,
	Sockets.Connections.ScriptWrite.Response
> = {
	event: "connections:attachScript",
	handler: async (socket, params, emitToUser) => {
		const denied = connectionScriptsGate(socket)
		if (denied) {
			emitToUser("connections:attachScript:error", { error: denied })
			return { error: denied }
		}
		try {
			const { attachConnectionScript } = await import(
				"$lib/server/pipelines/entities/scripts"
			)
			await attachConnectionScript(db, params.id, params.scriptId)
		} catch (err) {
			const res = { error: (err as Error).message }
			emitToUser("connections:attachScript:error", res)
			return res
		}
		const res = await connectionScriptsView(params.id)
		emitToUser("connections:attachScript", res)
		await pushScripts(socket)
		return res
	}
}

export const connectionsDetachScript: Handler<
	Sockets.Connections.ScriptWrite.Params,
	Sockets.Connections.ScriptWrite.Response
> = {
	event: "connections:detachScript",
	handler: async (socket, params, emitToUser) => {
		const denied = connectionScriptsGate(socket)
		if (denied) {
			emitToUser("connections:detachScript:error", { error: denied })
			return { error: denied }
		}
		const { detachConnectionScript } = await import(
			"$lib/server/pipelines/entities/scripts"
		)
		await detachConnectionScript(db, params.id, params.scriptId)
		const res = await connectionScriptsView(params.id)
		emitToUser("connections:detachScript", res)
		await pushScripts(socket)
		return res
	}
}

/* --- the models on an endpoint (0114) -------------------------------- */

/**
 * All four model handlers answer with the same refreshed view.
 *
 * The `connectionScriptsView` pattern, for a sharper version of its reason: a
 * write here changes more than the row it names. Creating, renaming or
 * deleting a model moves capability-default registrations (ON DELETE SET NULL
 * releases them) and the satisfiable set the dropdown offers — so a response
 * carrying only the row that was touched would leave the client's picture one
 * write behind.
 *
 * `type` and `preset` ride along for the same reason `capabilitiesView` carries
 * them: a per-model capability panel needs the KEY SPACE, and that belongs to the
 * saved endpoint.
 */
export async function connectionModelsView(
	connectionId: number
): Promise<Sockets.Connections.Models.Response> {
	const endpoint = await db.query.connections.findFirst({
		where: (c, { eq }) => eq(c.id, connectionId)
	})
	if (!endpoint) return { connectionId, error: "Connection not found." }
	const rows = await listConnectionModels(db, connectionId)
	const local = await localModelStates(db, endpoint, rows)
	return {
		connectionId,
		type: endpoint.type,
		preset: endpoint.preset ?? null,
		modelsSync: modelsSyncView(endpoint),
		models: freeFirstWhenNoCredit(
			endpoint,
			rows.map((m) => modelRowView(endpoint, m, local.get(m.id)))
		)
	}
}

/** An OpenRouter key with no credit: the free models first, else as given. */
function freeFirstWhenNoCredit(
	endpoint: { extraJson?: unknown },
	rows: Sockets.Connections.Models.ModelRow[]
): Sockets.Connections.Models.ModelRow[] {
	return openRouterKeyFactsOf(endpoint)?.freeTier
		? freeModelsFirst(rows, isFreeModel)
		: rows
}

/**
 * One model row as the wire shows it — shared by the list and the view.
 *
 * ⚠ `local` is passed IN rather than derived here. It costs a directory stat
 * and a registry read, both of which the two callers batch per endpoint, and a
 * synchronous projection is what lets every other caller keep mapping rows
 * without awaiting anything. An absent argument means "this endpoint has no
 * disk state", which is every type but the two local ONNX ones.
 */
function modelRowView(
	endpoint: SelectConnection,
	m: SelectConnectionModel,
	local?: Sockets.Connections.LocalModelState
): Sockets.Connections.Models.ModelRow {
	// Validated field by field rather than cast: see `readStoredFacts`.
	const facts = readStoredFacts(m.facts)
	// Speech facts ride beside the stored facts (lane B, S1); `readStoredFacts` drops them.
	const speech = readSpeechFacts(m.facts)
	return {
		id: m.id,
		connectionId: m.connectionId,
		model: m.model,
		name: m.name,
		enabled: m.enabled,
		missingSince: m.missingSince?.toISOString() ?? null,
		modality: m.modality ?? null,
		// 🚧 O3: what it reads and writes, as stated (null: not stated).
		reads: (m.reads as string[] | null) ?? null,
		writes: (m.writes as string[] | null) ?? null,
		contextWindow: m.contextWindow ?? null,
		promptFormat: m.promptFormat ?? null,
		tokenCounter: m.tokenCounter ?? null,
		sortOrder: m.sortOrder,
		capabilities: capabilityColumn(m),
		satisfiableCapabilities: satisfiableTransforms(endpoint, m),
		// Omitted entirely when the host said nothing, so a consumer branches on
		// presence rather than on an empty object that reads like an answer.
		...(facts ? { facts } : {}),
		...(speech ? { speech } : {}),
		...(local ? { local } : {}),
		// Only where the runtime launches the model; absent everywhere else.
		...(takesVisionProjector(endpoint.type)
			? { visionProjector: visionProjectorOf(m.extraJson) }
			: {})
	}
}

function modelsSyncView(endpoint: {
	modelsSyncedAt: Date | null
	modelsSyncError: string | null
	extraJson?: unknown
}): Sockets.Connections.ModelsSync {
	// A ComfyUI's workflow check (§4.9): waiting on the person, not broken.
	const problem = (endpoint.extraJson as any)?.comfy?.problem
	return {
		at: endpoint.modelsSyncedAt?.toISOString() ?? null,
		error: endpoint.modelsSyncError ?? null,
		...(typeof problem === "string" && problem ? { problem } : {}),
		...(openRouterKeyFactsOf(endpoint)?.freeTier ? { freeTier: true } : {})
	}
}

/**
 * The transforms this (endpoint, model) pair may be registered as the
 * default for — judged as the PAIR, with the same reader the star, the
 * picker and the bind guard use.
 *
 * Computed here rather than in the browser because the layers live here:
 * a second client-side implementation of the four-layer resolution is the
 * exact divergence `ConnectionCapabilities` exists to prevent. A switched-off
 * model satisfies nothing — the star refuses it, so the dropdown must not
 * offer it.
 */
function satisfiableTransforms(
	endpoint: SelectConnection,
	model: SelectConnectionModel
): string[] {
	// A switched-off model satisfies nothing, and so does one the host has
	// stopped listing: the star refuses both, so the dropdown offers neither.
	if (!model.enabled || model.missingSince) return []
	const merged = mergeEndpointModel(endpoint, model)
	return (Object.keys(TRANSFORMS) as CapabilityId[]).filter(
		(id) => !capabilityRefusal(merged as any, id)
	)
}

const MODEL_DENIED =
	"Access denied. Only admin users can manage connection models."

/**
 * What a client may state about a model, and what it may not.
 *
 * ⚠ `extraJson` is REFUSED rather than ignored. The column is real and is merged
 * onto the pair for an adapter to read, but nothing renders it yet — so the only
 * way to set it today would be a hand-crafted socket call, and the field it would
 * most obviously be used for is an api key. The crypto path
 * (`utils/tokenCrypto.ts`) walks `connections.extra_json` and only that one, so a
 * key written onto a model row would sit in plaintext for as long as the row
 * lives. Refusing at the door beats trusting the convention.
 *
 * ⚠ `isDefault` is REFUSED outright: connections have no default model,
 * so there is no star to move and no second way to attempt it.
 */
function modelPayload(input: unknown): {
	values?: Record<string, unknown>
	error?: string
} {
	const raw = (input ?? {}) as Record<string, unknown>
	if ("extraJson" in raw)
		return {
			error:
				"Per-model adapter options cannot be set from here yet. The API key " +
				"belongs to the connection, where it is encrypted at rest."
		}
	if ("isDefault" in raw)
		return {
			error: "Connections have no default model — every default names an explicit model."
		}
	const values: Record<string, unknown> = {}
	if (typeof raw.model === "string") values.model = raw.model.trim()
	if (typeof raw.name === "string") values.name = raw.name.trim()
	if (typeof raw.enabled === "boolean") values.enabled = raw.enabled
	if ("contextWindow" in raw) {
		const n = Number(raw.contextWindow)
		// Blank clears the override, which is a different state from zero: NULL
		// means "the sampling config decides" and is the value every row the
		// backfill created holds.
		values.contextWindow =
			raw.contextWindow == null || raw.contextWindow === ""
				? null
				: Number.isFinite(n) && n > 0
					? Math.floor(n)
					: null
	}
	if ("promptFormat" in raw)
		values.promptFormat =
			typeof raw.promptFormat === "string" && raw.promptFormat
				? raw.promptFormat
				: null
	if ("tokenCounter" in raw)
		values.tokenCounter =
			typeof raw.tokenCounter === "string" && raw.tokenCounter
				? raw.tokenCounter
				: null
	if (typeof raw.sortOrder === "number" && Number.isFinite(raw.sortOrder))
		values.sortOrder = Math.floor(raw.sortOrder)
	// The shape only. Which modalities fit is a question about the
	// connection's TYPE, which this function never sees — the update handler
	// judges it (`modelModalityChoices`). Blank is "Not sure": NULL, which
	// gates nothing.
	if ("modality" in raw) {
		if (raw.modality == null) values.modality = null
		else if (typeof raw.modality === "string")
			values.modality = raw.modality.trim() || null
		else
			return {
				error: "Choose what this model is for from the list, or Not sure."
			}
	}
	// 🚧 What it reads and writes (O3) — the shape only, like `modality`
	// above; which kinds fit is the type's question, judged by the handler
	// (`modelPurposeChoices`).
	for (const side of ["reads", "writes"] as const)
		if (side in raw) {
			const parsed = parseKindList(raw[side], side)
			if ("error" in parsed) return { error: parsed.error }
			values[side] = parsed.value
		}
	return { values }
}

/** A modality as a sentence names it: "chat", "embeddings". */
const modalityWord = (modality: string): string =>
	sectionForModality(modality)?.starVerb ?? modalityLabel(modality)

/** A job as a sentence names it: "chat", "vision". */
function jobWord(capability: string): string {
	const verb = sectionForCapability(capability)?.starVerb
	if (verb) return verb
	try {
		return capabilityLabel(capability as CapabilityId).toLowerCase()
	} catch {
		return capability
	}
}

/**
 * The defaults naming this model that a NEW modality would refuse.
 *
 * Asked before the write rather than discovered at the next run: the star
 * judges the same pair (`starRefusal`), so a modality that leaves a default
 * on this model is a registration the star would have refused and every run
 * it names fails. Null never refuses anything (`modelModalityAllows`).
 */
async function defaultsRefusedByModality(
	connectionId: number,
	modelId: number,
	modality: string | ModelKindFields
): Promise<string[]> {
	const defaults = await capabilityDefaults(db)
	return Object.entries(defaults)
		.filter(
			([capability, d]) =>
				d.connectionId === connectionId &&
				d.connectionModelId === modelId &&
				!modelModalityAllows(modality, capability as CapabilityId)
		)
		.map(([capability]) => capability)
}

/**
 * The pipeline config values naming this model whose step a NEW modality
 * would refuse — the defaults' judgement, asked of each step a config points
 * at this model. Every run of that config would fail the same way.
 */
async function configValuesRefusedByModality(
	connectionId: number,
	modelId: number,
	modality: string | ModelKindFields
): Promise<ConfigValueNamingModel[]> {
	return (await configValuesNamingModel(db, connectionId, modelId)).filter(
		(v) => !modelModalityAllows(modality, v.capability as CapabilityId)
	)
}

/** How many configurations a refusal names per job before it counts the rest. */
const NAMED_CONFIGS_PER_JOB = 3

/**
 * Why this model cannot become `modality`, or null when nothing it is chosen
 * for would be stranded. Names every default and configuration in one
 * sentence, so one refusal is the whole list of what to move first.
 */
async function modalityChangeRefusal(
	connectionId: number,
	modelId: number,
	modality: string | ModelKindFields
): Promise<string | null> {
	const defaults = (
		await defaultsRefusedByModality(connectionId, modelId, modality)
	).map(defaultLoadoutName)
	const values = await configValuesRefusedByModality(
		connectionId,
		modelId,
		modality
	)
	if (!defaults.length && !values.length) return null

	const sentences: string[] = []
	if (defaults.length)
		sentences.push(
			`This model is in the ${joinWithAnd(defaults)} ${defaults.length > 1 ? "loadouts" : "loadout"}.`
		)
	if (!values.length)
		return (
			`${sentences[0]} ` +
			`Put another model in ${defaults.length > 1 ? "those loadouts" : `the ${defaults[0]} loadout`} first, then change what this one is for.`
		)

	// One name per configuration and job: two steps of one configuration on
	// this model for chat are one place to change.
	const labels = await pipelineLabelsById(db)
	const byJob = new Map<string, Set<string>>()
	for (const v of values) {
		const job = jobWord(v.capability)
		const names = byJob.get(job) ?? new Set<string>()
		names.add(
			`the “${v.configName}” configuration of ${labels.get(v.specId) ?? "a pipeline"}`
		)
		byJob.set(job, names)
	}
	for (const [job, set] of byJob) {
		const names = [...set]
		const shown =
			names.length > NAMED_CONFIGS_PER_JOB
				? [
						...names.slice(0, NAMED_CONFIGS_PER_JOB - 1),
						`${names.length - NAMED_CONFIGS_PER_JOB + 1} other configurations`
					]
				: names
		const subject = joinWithAnd(shown)
		sentences.push(
			`${subject[0].toUpperCase()}${subject.slice(1)} ` +
				`${names.length > 1 ? "use" : "uses"} ${sentences.length ? "it" : "this model"} for ${job}.`
		)
	}
	const where =
		new Set(values.map((v) => v.configId)).size > 1
			? "those configurations"
			: "that configuration"
	sentences.push(
		`Choose another model ${defaults.length ? `in Loadouts and in ${where}` : `in ${where}`} first, then change what this one is for.`
	)
	return sentences.join(" ")
}

/** The admin gate and the endpoint lookup, spelled once for all five. */
async function modelGate(
	socket: any,
	event: string,
	connectionId: number,
	emitToUser: (event: string, data: any) => void
): Promise<Sockets.Connections.Models.Response | null> {
	if (!socket.user!.isAdmin) {
		emitToUser(`${event}:error`, { error: MODEL_DENIED })
		return { connectionId, error: MODEL_DENIED }
	}
	const exists = await db.query.connections.findFirst({
		where: (c, { eq }) => eq(c.id, connectionId),
		columns: { id: true }
	})
	if (!exists) {
		const error = "Connection not found."
		emitToUser(`${event}:error`, { error })
		return { connectionId, error }
	}
	return null
}

export const connectionsModels: Handler<
	Sockets.Connections.Models.Params,
	Sockets.Connections.Models.Response
> = {
	event: "connections:models",
	handler: async (socket, params, emitToUser) => {
		const denied = await modelGate(
			socket,
			"connections:models",
			params.id,
			emitToUser
		)
		if (denied) return denied
		const res = await connectionModelsView(params.id)
		emitToUser("connections:models", res)
		return res
	}
}

export const connectionsCreateModel: Handler<
	Sockets.Connections.CreateModel.Params,
	Sockets.Connections.CreateModel.Response
> = {
	event: "connections:createModel",
	handler: async (socket, params, emitToUser) => {
		const fail = (error: string) => {
			emitToUser("connections:createModel:error", { error })
			return { connectionId: params.id, error }
		}
		const denied = await modelGate(
			socket,
			"connections:createModel",
			params.id,
			emitToUser
		)
		if (denied) return denied

		const { values, error } = modelPayload(params.model)
		if (error) return fail(error)
		const identifier = String(values!.model ?? "")
		if (!identifier)
			return fail(
				"A model needs the identifier the service knows it by — the text this connection will send."
			)

		// Refused rather than silently promoted. `ensureConnectionModel` treats a
		// repeat as "the row that is there", which is right for the managed
		// flows whose whole pattern is find-or-create; a person pressing Add is
		// making a different claim, and answering it with anything but the new
		// row is worse than saying no.
		const clash = (await listConnectionModels(db, params.id)).find(
			(m) => m.model === identifier
		)
		if (clash)
			return fail(
				`This connection already has a model called “${clash.name}” sending “${identifier}”.`
			)

		await db.insert(schema.connectionModels).values({
			connectionId: params.id,
			model: identifier,
			name: (values!.name as string) || identifier,
			...(values!.enabled !== undefined
				? { enabled: values!.enabled as boolean }
				: {}),
			...(values!.contextWindow !== undefined
				? { contextWindow: values!.contextWindow as number | null }
				: {}),
			...(values!.promptFormat !== undefined
				? { promptFormat: values!.promptFormat as string | null }
				: {}),
			...(values!.tokenCounter !== undefined
				? { tokenCounter: values!.tokenCounter as string | null }
				: {}),
			...(values!.sortOrder !== undefined
				? { sortOrder: values!.sortOrder as number }
				: {})
		})

		const res = await connectionModelsView(params.id)
		emitToUser("connections:createModel", res)
		// The index renders models off the list, so the list moves with them.
		await emitToUser("connections:list", () => buildConnectionsList())
		return res
	}
}

export const connectionsUpdateModel: Handler<
	Sockets.Connections.UpdateModel.Params,
	Sockets.Connections.UpdateModel.Response
> = {
	event: "connections:updateModel",
	handler: async (socket, params, emitToUser) => {
		const fail = (error: string) => {
			emitToUser("connections:updateModel:error", { error })
			return { connectionId: params.id, error }
		}
		const denied = await modelGate(
			socket,
			"connections:updateModel",
			params.id,
			emitToUser
		)
		if (denied) return denied

		const row = await connectionModelById(db, params.modelId)
		// The pair has to be coherent even to be EDITED: a model id that belongs
		// to another endpoint is not a permission problem, it is a request about
		// a row this screen is not showing.
		if (!row || row.connectionId !== params.id)
			return fail("That model is not on this connection.")

		const { values, error } = modelPayload(params.model)
		if (error) return fail(error)
		// The one `extra_json` key a client may set, as its own validated
		// field — see `koboldcpp/visionProjector.ts` for why the bag itself
		// stays refused.
		if (params.model && "visionProjector" in params.model) {
			const endpoint = await db.query.connections.findFirst({
				where: (c, { eq }) => eq(c.id, params.id),
				columns: { type: true }
			})
			if (!endpoint || !takesVisionProjector(endpoint.type))
				return fail(
					"Only a model run by Serene Pub's KoboldCPP takes a vision projector."
				)
			const parsed = parseVisionProjector(params.model.visionProjector)
			if ("error" in parsed) return fail(parsed.error)
			values!.extraJson = withVisionProjector(
				row.extraJson as Record<string, unknown> | null,
				parsed.value
			)
		}
		// What the model is FOR, judged against what its connection's type
		// can serve. A service that says what a model is for replaces this on
		// its next listing; silence keeps it (`modelSync.ts`).
		if (values!.modality != null) {
			const next = values!.modality as string
			const endpoint = await db.query.connections.findFirst({
				where: (c, { eq }) => eq(c.id, params.id),
				columns: { type: true }
			})
			const choices = endpoint ? modelModalityChoices(endpoint.type) : []
			if (!choices.includes(next)) {
				const words = choices.map(modalityWord)
				const list =
					words.length > 1
						? `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`
						: (words[0] ?? "")
				return fail(
					list
						? `A model on this connection can only be for ${list}. Choose one of those, or Not sure.`
						: "This connection's models have nothing to choose here. Leave it as Not sure."
				)
			}
			if (next !== row.modality) {
				const refusal = await modalityChangeRefusal(
					params.id,
					row.id,
					next
				)
				if (refusal) return fail(refusal)
			}
		}
		// 🚧 What it reads and writes (O3), judged against what its
		// connection's type can carry — the five **What it's for** choices
		// the page offers (`modelPurposeChoices`). A generating model is
		// filed under the modality its writes lead with, so every reader of
		// the single column keeps its answer; an embedding or NER model
		// keeps its one modality and states no sets.
		if (values!.reads !== undefined || values!.writes !== undefined) {
			const currentModality =
				(values!.modality as string | null | undefined) ?? row.modality
			if (currentModality && SINGLE_MODALITIES.has(currentModality))
				return fail(
					`This model is for ${modalityWord(currentModality)} — one thing only, so it has nothing else to choose here.`
				)
			const endpoint = await db.query.connections.findFirst({
				where: (c, { eq }) => eq(c.id, params.id),
				columns: { type: true }
			})
			const offered = endpoint ? modelPurposeChoices(endpoint.type) : []
			for (const side of ["reads", "writes"] as const) {
				const next = values![side] as string[] | null | undefined
				if (!next) continue
				const bad = next.filter(
					(k) =>
						!(side === "reads" && k === "text") &&
						!offered.some((p) => p.side === side && p.kind === k)
				)
				if (bad.length)
					return fail(
						offered.length
							? `A model on this connection can only be chosen for: ${offered.map((p) => p.label.toLowerCase()).join(", ")}.`
							: "This connection's models have nothing to choose here."
					)
			}
			const nextFields = {
				reads:
					values!.reads !== undefined
						? (values!.reads as string[] | null)
						: ((row.reads as string[] | null) ?? null),
				writes:
					values!.writes !== undefined
						? (values!.writes as string[] | null)
						: ((row.writes as string[] | null) ?? null)
			}
			const filed = modalityOfWrites(nextFields.writes)
			if (values!.writes !== undefined && filed !== row.modality)
				values!.modality = filed
			const refusal = await modalityChangeRefusal(params.id, row.id, {
				modality:
					(values!.modality as string | null | undefined) ??
					row.modality,
				...nextFields
			})
			if (refusal) return fail(refusal)
		}
		if (values!.model !== undefined && !values!.model)
			return fail(
				"A model needs the identifier the service knows it by — the text this connection will send."
			)
		if (values!.name !== undefined && !values!.name)
			// The column's own check constraint refuses an empty name, and a
			// person who cleared the box meant "call it what it sends".
			values!.name = (values!.model as string) ?? row.model
		if (!Object.keys(values!).length) {
			// Nothing to write is still an answer. Returned silently, a form
			// that sent this and waits for the reply (Admin → Connections'
			// Save, `awaitReply`) sat until its timeout and then said the
			// server never answered (STYLE-GUIDE §6.11: every write answers).
			const res = await connectionModelsView(params.id)
			emitToUser("connections:updateModel", res)
			return res
		}

		if (values!.model && values!.model !== row.model) {
			const clash = (await listConnectionModels(db, params.id)).find(
				(m) => m.model === values!.model && m.id !== row.id
			)
			if (clash)
				return fail(
					`This connection already has a model sending “${values!.model}”.`
				)
		}

		// The identifier is half of the embedding identity: renaming the
		// starred model's is a switch to another model, and runs as one.
		await withStarConsequences(db, () =>
			db
				.update(schema.connectionModels)
				.set(values as any)
				.where(eq(schema.connectionModels.id, params.modelId))
		)
		// A new identifier or tokenizer override makes the cached logit bias
		// token ids another vocabulary's.
		if (
			(values!.model !== undefined && values!.model !== row.model) ||
			(values!.tokenCounter !== undefined &&
				values!.tokenCounter !== row.tokenCounter)
		)
			await pruneLogitBiasTokens(db, params.id)

		const res = await connectionModelsView(params.id)
		emitToUser("connections:updateModel", res)
		// The index renders models off the list, so the list moves with them.
		await emitToUser("connections:list", () => buildConnectionsList())
		return res
	}
}

export const connectionsDeleteModel: Handler<
	Sockets.Connections.DeleteModel.Params,
	Sockets.Connections.DeleteModel.Response
> = {
	event: "connections:deleteModel",
	handler: async (socket, params, emitToUser) => {
		const fail = (error: string) => {
			emitToUser("connections:deleteModel:error", { error })
			return { connectionId: params.id, error }
		}
		const denied = await modelGate(
			socket,
			"connections:deleteModel",
			params.id,
			emitToUser
		)
		if (denied) return denied

		const row = await connectionModelById(db, params.modelId)
		if (!row || row.connectionId !== params.id)
			return fail("That model is not on this connection.")

		// Deleting a starred model releases the star by cascade (below), so it
		// stops the queue and unloads the model the way deleting its
		// connection does (plan A10).
		await withStarConsequences(db, () =>
			db
				.delete(schema.connectionModels)
				.where(eq(schema.connectionModels.id, params.modelId))
		)

		// ⚠ The ENDPOINT survives with no models, deliberately. Removing the last
		// model is clearing a field, not throwing away a base URL and a key. Only
		// the managed flows tie the two together, and they say so themselves
		// (`forgetModelEverywhere`).

		// `connection_defaults.connection_model_id` is ON DELETE SET NULL, so a
		// registration that named this model is released to endpoint-only —
		// which now resolves as incomplete rather than stranded — and the
		// defaults ride on `systemSettings:get`, which is how every client
		// learns.
		await emitToUser("systemSettings:get", () => buildSystemSettingsGet())

		const res = await connectionModelsView(params.id)
		emitToUser("connections:deleteModel", res)
		// The index renders models off the list, so the list moves with them.
		await emitToUser("connections:list", () => buildConnectionsList())
		return res
	}
}

export const connectionsImportModels: Handler<
	Sockets.Connections.ImportModels.Params,
	Sockets.Connections.ImportModels.Response
> = {
	event: "connections:importModels",
	handler: async (socket, params, emitToUser) => {
		const denied = await modelGate(
			socket,
			"connections:importModels",
			params.id,
			emitToUser
		)
		if (denied) return denied

		const { added, skipped } = await importProbedModels(
			db,
			params.id,
			(params.models ?? []).map((m) => ({
				model: String(m.model ?? ""),
				name: m.name ?? null
			}))
		)

		const view = await connectionModelsView(params.id)
		const res: Sockets.Connections.ImportModels.Response = {
			...view,
			added,
			skipped
		}
		emitToUser("connections:importModels", res)
		// The index renders models off the list, so the list moves with them.
		await emitToUser("connections:list", () => buildConnectionsList())
		return res
	}
}

async function broadcastModelSync(
	results: Sockets.Connections.SyncModels.Result[],
	emitToUser: (event: string, data: any) => void
) {
	// Every open model view re-reads from this; the index re-reads from
	// the list. Both broadcast rather than answered, because the tab that
	// asked is not the only one showing them.
	for (const r of results)
		await emitToUser("connections:models", () =>
			connectionModelsView(r.connectionId)
		)
	if (results.length) {
		await emitToUser("connections:list", () => buildConnectionsList())
		// A restated modality can leave a default unable to do its job, and
		// an open Admin → Defaults marks it from its own list; built only
		// while that page holds the key.
		await emitToUser("connectionDefaults:list", () =>
			buildConnectionDefaultsList()
		)
	}
}

/**
 * A forced model sync under a per-user budget, then the broadcast every open
 * model view, the index and Defaults read from. The one body behind
 * `connections:syncModels` and the Overview's re-check. Returns null, having
 * synced nothing, when the user is over that budget.
 *
 * Each caller names its own budget: the sidebar forces a sync after every
 * save, and a shared budget lets one control lock another (a few saves
 * locking Refresh, a few Overview opens refusing a save's sync). Per user, so
 * one admin cannot spend another's.
 */
async function forcedModelSyncAndBroadcast(
	budgetKey: string,
	emitToUser: (event: string, data: any) => void,
	run: () => Promise<Sockets.Connections.SyncModels.Result[]>
): Promise<Sockets.Connections.SyncModels.Result[] | null> {
	if (loginRateLimit.isRateLimited(budgetKey)) return null
	loginRateLimit.recordFailedAttempt(budgetKey)
	const results = await run()
	await broadcastModelSync(results, emitToUser)
	return results
}

/**
 * The connections that fill a loadout, force-synced: what opening the admin
 * Overview re-checks. A connection that does not answer is a result (its
 * sync error), never a thrown error; over the budget does nothing.
 */
export async function recheckLoadoutConnections(
	userId: number,
	emitToUser: (event: string, data: any) => void,
	connectionIds: number[]
): Promise<void> {
	if (!connectionIds.length) return
	const budgetKey = `${userId}:admin:overviewRecheck`
	await forcedModelSyncAndBroadcast(budgetKey, emitToUser, async () => {
		const settled = await Promise.allSettled(
			connectionIds.map((id) =>
				syncConnectionModelsById(db, id, { force: true })
			)
		)
		const out: Sockets.Connections.SyncModels.Result[] = []
		for (const s of settled)
			if (s.status === "fulfilled" && s.value) out.push(s.value.result)
		return out
	})
}

/**
 * Reconcile one endpoint's models — or every endpoint's — against what the
 * service lists. See `modelSync.ts` for the rule.
 *
 * An automatic sync (no `force`) is what the sidebar fires on open and on
 * navigation; it skips fresh listings, so browsing costs no network. A forced
 * sync is the Refresh button (and the follow-up to a save), and has its own
 * per-user budget so a held key cannot hammer a cloud API.
 */
export const connectionsSyncModels: Handler<
	Sockets.Connections.SyncModels.Params,
	Sockets.Connections.SyncModels.Response
> = {
	event: "connections:syncModels",
	handler: async (socket, params, emitToUser) => {
		// The refusal names the row it was about, so a view that marked that
		// row "syncing" can clear it; a sweep (no id) names none.
		const connectionId =
			typeof params?.id === "number" ? params.id : undefined
		const fail = (error: string) => {
			emitToUser("connections:syncModels:error", {
				error,
				...(connectionId != null ? { connectionId } : {})
			})
			return { results: [], error, connectionId }
		}
		if (!socket.user!.isAdmin) return fail(MODEL_DENIED)
		const force = !!params?.force
		const run = async () => {
			if (params?.id != null) {
				const one = await syncConnectionModelsById(db, params.id, {
					force
				})
				return one ? [one.result] : []
			}
			return syncManyConnectionModels(db, { force })
		}
		const results = force
			? await forcedModelSyncAndBroadcast(
					`${socket.user!.id}:connections:syncModels`,
					emitToUser,
					run
				)
			: await run()
		if (!results)
			return fail("Rate limited. Please wait a moment and try again.")
		if (!force) await broadcastModelSync(results, emitToUser)
		const res: Sockets.Connections.SyncModels.Response = { results }
		emitToUser("connections:syncModels", res)
		return res
	}
}

function portOf(url: string | null | undefined): string {
	try {
		return new URL(url ?? "").port
	} catch {
		return ""
	}
}

/**
 * Which model servers are running on this machine right now, and the chat
 * models each lists — the setup wizard's detected-provider cards. See
 * `connections/discoverLocal.ts` for what is probed and why.
 *
 * Each answer names the connection that ALREADY points at that service, when
 * one does, so the wizard reuses it rather than creating a second (the server
 * refuses a second Ollama to one host). A KoboldCPP that a managed connection
 * already addresses is left out: that is Serene Pub's own process, and the
 * managed card is its door. So is Serene Pub's own audio.cpp (same port).
 */
export const connectionsDiscoverLocal: Handler<
	Sockets.Connections.DiscoverLocal.Params,
	Sockets.Connections.DiscoverLocal.Response
> = {
	event: "connections:discoverLocal",
	handler: async (socket, _params, emitToUser) => {
		if (!socket.user!.isAdmin) {
			const error =
				"Access denied. Only admin users can manage connections."
			emitToUser("connections:discoverLocal:error", { error })
			throw new Error(error)
		}
		const [found, rows] = await Promise.all([
			discoverLocalProviders(),
			db.query.connections.findMany({
				columns: { id: true, type: true, baseUrl: true }
			})
		])
		const providers: Sockets.Connections.DiscoverLocal.Provider[] = []
		for (const p of found) {
			const atHost = rows.filter((r) => sameHost(r.baseUrl, p.baseUrl))
			if (
				p.type === CONNECTION_TYPE.KOBOLDCPP &&
				atHost.some((r) => CONNECTION_TYPE.isManagedKoboldCpp(r.type))
			)
				continue
			// Likewise Serene Pub's own audio.cpp: its port is the settings
			// port on this machine (loopback is spelled 127.0.0.1 there and
			// localhost here, which `sameHost` deliberately does not equate).
			if (
				p.type === CONNECTION_TYPE.AUDIOCPP &&
				rows.some(
					(r) =>
						CONNECTION_TYPE.isManagedAudioCpp(r.type) &&
						portOf(r.baseUrl) === portOf(p.baseUrl)
				)
			)
				continue
			providers.push({
				...p,
				connectionId: atHost.find((r) => r.type === p.type)?.id ?? null
			})
		}
		const res: Sockets.Connections.DiscoverLocal.Response = { providers }
		emitToUser("connections:discoverLocal", res)
		return res
	}
}

export function registerConnectionHandlers(
	socket: any,
	emitToUser: (event: string, data: any) => void,
	register: (
		socket: any,
		handler: Handler<any, any>,
		emitToUser: (event: string, data: any) => void
	) => void
) {
	register(socket, connectionsList, emitToUser)
	register(socket, connectionsGet, emitToUser)
	register(socket, afterModelChange(connectionsCreate), emitToUser)
	register(socket, afterModelChange(connectionsUpdate), emitToUser)
	register(socket, afterModelChange(connectionsDelete), emitToUser)
	register(socket, afterModelChange(connectionsSetDefault), emitToUser)
	register(socket, connectionsTest, emitToUser)
	register(socket, connectionsRefreshModels, emitToUser)
	register(socket, modelsRefreshSpeech, emitToUser)
	register(socket, connectionsCapabilities, emitToUser)
	register(socket, afterModelChange(connectionsSetCapability), emitToUser)
	register(socket, connectionsLlmLanes, emitToUser)
	register(socket, connectionsSetLlmLaneWidth, emitToUser)
	register(socket, connectionsScripts, emitToUser)
	register(socket, connectionsAttachScript, emitToUser)
	register(socket, connectionsDetachScript, emitToUser)
	register(socket, connectionsModels, emitToUser)
	register(socket, afterModelChange(connectionsCreateModel), emitToUser)
	register(socket, afterModelChange(connectionsUpdateModel), emitToUser)
	register(socket, afterModelChange(connectionsDeleteModel), emitToUser)
	register(socket, afterModelChange(connectionsImportModels), emitToUser)
	register(socket, afterModelChange(connectionsSyncModels), emitToUser)
	register(socket, connectionsDiscoverLocal, emitToUser)
}
