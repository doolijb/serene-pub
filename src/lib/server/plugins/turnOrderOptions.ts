/**
 * 🚧 A plugin's turn order options (TQ1, TQ4, TQ5, TQ8; owner 2026-11-19): a
 * registration on Turn order asked that a package adds to a genre it names.
 * An option is an offer: it is never a genre's default and never changes one.
 *
 * Owns: the install judgement of a manifest's `turnOrderOptions`; the
 * genre-scope rows of origin `package:<plugin id>` on Turn order asked (their
 * projection and their removal); clearing a session's choice of an option
 * that is withdrawn (uninstall, disable) — through `setTurnOrderOption`.
 *
 * Does not own: the write of `sessions.turn_order_option`
 * (`sessions/settings.ts` `setTurnOrderOption`, its one writer); the picker's
 * words (`sessions/settingsForm.ts`); a genre's own options (the genre's
 * defaults, `registrations/genreDefaults.ts`).
 *
 * A genre this instance does not know is not an error: its rows wait, and are
 * written once the genre is installed.
 */
import { and, eq, inArray, like } from "drizzle-orm"
import {
	genres,
	i18nText,
	storedTurnOrderOption,
	turnOrderOptionFindings,
	type StoredTurnOrderOption
} from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import { ensureCoreGenres } from "$lib/server/pipelines/registrations/genreDefaults"
import { rowOfDecl, type RegistrationScope } from "$lib/server/pipelines/registrations/rows"
import { replaceRows } from "$lib/server/pipelines/registrations/write"

const originOf = (pluginId: string) => `package:${pluginId}`

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)

/** The options a manifest declares, each with its genre read down to an id. */
export function pluginTurnOrderOptionsOf(manifest: unknown): StoredTurnOrderOption[] {
	const list = isObject(manifest) ? manifest.turnOrderOptions : undefined
	if (!Array.isArray(list)) return []
	return list.filter(isObject).map((o) => storedTurnOrderOption(o as never))
}

const genreIdsOfManifest = (manifest: unknown): string[] => {
	const list = isObject(manifest) ? manifest.genres : undefined
	if (!Array.isArray(list)) return []
	return list.map((g) => (isObject(g) ? g.id : undefined)).filter((id): id is string => typeof id === "string")
}

/**
 * The genres an option may be offered in: every genre in the registry plus
 * every genre an installed plugin declares, enabled or not (genres follow
 * installation). Reads the plugin rows only when `plugins` is not given.
 */
export async function installedGenreIds(db: Db, plugins?: Array<{ manifest: unknown }>): Promise<Set<string>> {
	await ensureCoreGenres()
	const ids = new Set<string>(genres().map((g) => g.id))
	let rows = plugins
	if (!rows) {
		const { notCoreRow } = await import("$lib/server/plugins/frameHost")
		rows = await db.select({ manifest: schema.plugins.manifest }).from(schema.plugins).where(notCoreRow())
	}
	for (const p of rows) for (const id of genreIdsOfManifest(p.manifest)) ids.add(id)
	return ids
}

/**
 * The install's judgement of a manifest's options: the SDK's findings, and a
 * warning for each option whose genre is not installed (it waits for it).
 */
export async function turnOrderOptionInstallFindings(
	db: Db,
	manifest: unknown,
	documents: readonly { id: string }[]
): Promise<{ errors: string[]; warnings: string[] }> {
	const options = pluginTurnOrderOptionsOf(manifest)
	if (!options.length) return { errors: [], warnings: [] }
	await ensureCoreGenres()
	const m = manifest as { slug?: string; name?: unknown }
	const { errors, warnings } = turnOrderOptionFindings(options, {
		ns: m.slug,
		pipelines: new Map(documents.map((d) => [d.id, d as never])),
		genres: new Set(genreIdsOfManifest(manifest)),
		knownGenre: (id) => genres().some((g) => g.id === id)
	})
	const installed = await installedGenreIds(db)
	const plugin = (m.name === undefined ? "" : i18nText(m.name as never)) || m.slug || ""
	for (const { genre, option } of options) {
		if (!genre || !option || installed.has(genre)) continue
		const label = option.label === undefined ? "" : i18nText(option.label as never)
		warnings.push(
			`"${plugin}" offers the turn order "${label}" for the genre "${genre}", which is not installed; it will be offered once that genre is.`
		)
	}
	return { errors, warnings }
}

/** Every genre-scope row of a package origin: the options, by genre. */
type OptionRow = { genreId: string; origin: string; key: string }

/**
 * Make the genre-scope rows of every package origin what the plugins say.
 * An enabled plugin's options are written at each genre it names that is in
 * `o.genres` (never as a default); a genre not in `o.genres` is left as it is.
 * A disabled plugin's or an absent plugin's rows go. It returns the option
 * keys whose choices must be cleared; the caller clears them as the last step
 * of its pass (`clearPluginTurnOrderChoices`), so an owner is told once
 * everything the pass changes is in place. A disabled plugin's manifest still
 * names its keys, so a pass cut short before the clear is finished by the next.
 */
export async function projectPluginTurnOrderOptions(
	db: Db,
	o: {
		plugins: Array<{ id: number; pluginId: string; enabled: boolean; manifest: unknown }>
		genres: Set<string>
	}
): Promise<{ changed: boolean; clearKeys: string[] }> {
	const existing: OptionRow[] = (
		await db
			.select({
				genreId: schema.registrations.scopeRef,
				origin: schema.registrations.origin,
				key: schema.registrations.key
			})
			.from(schema.registrations)
			.where(and(eq(schema.registrations.scopeKind, "genre"), like(schema.registrations.origin, "package:%")))
	).map((r) => ({ genreId: r.genreId, origin: r.origin, key: r.key }))
	let changed = false
	const clearKeys: string[] = []
	const byOrigin = new Map<string, OptionRow[]>()
	for (const r of existing) byOrigin.set(r.origin, [...(byOrigin.get(r.origin) ?? []), r])
	const live = new Map<string, (typeof o.plugins)[number]>()
	for (const p of o.plugins) if (p.enabled) live.set(originOf(p.pluginId), p)

	for (const p of o.plugins) {
		if (!p.enabled) continue
		const origin = originOf(p.pluginId)
		const wanted = new Map<string, StoredTurnOrderOption[]>()
		for (const opt of pluginTurnOrderOptionsOf(p.manifest))
			if (opt.genre && opt.option) wanted.set(opt.genre, [...(wanted.get(opt.genre) ?? []), opt])
		for (const [genreId, options] of wanted) {
			if (!o.genres.has(genreId)) continue
			const scope: RegistrationScope = { kind: "genre", genreId }
			const rows = options.map((opt) => ({ ...rowOfDecl(opt.option, scope, origin), isDefault: false }))
			if (await replaceRows(db, scope, rows, [origin])) changed = true
		}
		// A genre the manifest does not name loses this plugin's rows; sessions are not touched.
		const named = new Set(wanted.keys())
		for (const genreId of new Set((byOrigin.get(origin) ?? []).map((r) => r.genreId))) {
			if (named.has(genreId)) continue
			if (await replaceRows(db, { kind: "genre", genreId }, [], [origin])) changed = true
		}
	}

	const declared = new Map<string, Set<string>>()
	for (const p of o.plugins) {
		if (p.enabled) continue
		const origin = originOf(p.pluginId)
		for (const { option } of pluginTurnOrderOptionsOf(p.manifest)) {
			if (!option?.key) continue
			declared.set(origin, (declared.get(origin) ?? new Set<string>()).add(option.key))
		}
	}
	for (const origin of new Set([...byOrigin.keys(), ...declared.keys()])) {
		if (live.has(origin)) continue
		const rows = byOrigin.get(origin) ?? []
		const keys = [...new Set([...rows.map((r) => r.key), ...(declared.get(origin) ?? [])])]
		for (const genreId of new Set(rows.map((r) => r.genreId)))
			if (await replaceRows(db, { kind: "genre", genreId }, [], [origin])) changed = true
		clearKeys.push(...keys)
	}
	return { changed, clearKeys }
}

/**
 * A plugin whose manifest was just replaced offers fewer options than its rows
 * hold: the rows of the dropped keys go, and the sessions that chose them are put
 * back on the default (the owner is told when a server is live). Call it after
 * the new manifest is stored.
 */
export async function withdrawDroppedTurnOrderOptions(db: Db, pluginId: string, manifest: unknown): Promise<number[]> {
	const origin = originOf(pluginId)
	const rows = await db
		.select({ key: schema.registrations.key })
		.from(schema.registrations)
		.where(and(eq(schema.registrations.scopeKind, "genre"), eq(schema.registrations.origin, origin)))
	if (!rows.length) return []
	const kept = new Set(pluginTurnOrderOptionsOf(manifest).flatMap((o) => (o.option?.key ? [o.option.key] : [])))
	const dropped = [...new Set(rows.map((r) => r.key))].filter((k) => !kept.has(k))
	if (!dropped.length) return []
	await db
		.delete(schema.registrations)
		.where(
			and(
				eq(schema.registrations.scopeKind, "genre"),
				eq(schema.registrations.origin, origin),
				inArray(schema.registrations.key, dropped)
			)
		)
	const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	invalidateRegistrations()
	return clearPluginTurnOrderChoices(db, dropped, undefined)
}

/**
 * Put every session that chose one of `keys` back on the default, through
 * `setTurnOrderOption`, and tell its owner when a server is live (`liveIo`): at
 * boot nobody is connected and no run may start. Returns the sessions cleared.
 * One session's failure is logged and the rest go on.
 */
export async function clearPluginTurnOrderChoices(
	db: Db,
	keys: readonly string[],
	liveIo: unknown
): Promise<number[]> {
	if (!keys.length) return []
	const sessions = await db
		.select({ id: schema.sessions.id, userId: schema.sessions.userId })
		.from(schema.sessions)
		.where(inArray(schema.sessions.turnOrderOption, [...keys]))
	if (!sessions.length) return []
	// `undefined` is the live server when there is one; `null` tells nobody.
	const io = liveIo === undefined ? (await import("$lib/server/sockets/plugins")).pluginPushIo() : liveIo
	const { inSessionWriteOrder, tellSettingChanged } = await import("$lib/server/sockets/sessionSettings")
	const { setTurnOrderOption } = await import("$lib/server/sessions/settings")
	const cleared: number[] = []
	for (const s of sessions) {
		try {
			const didClear = await inSessionWriteOrder(s.id, async () => {
				const [now] = await db
					.select({ option: schema.sessions.turnOrderOption })
					.from(schema.sessions)
					.where(eq(schema.sessions.id, s.id))
					.limit(1)
				// The owner changed it meanwhile: it is theirs.
				if (!now?.option || !keys.includes(now.option)) return false
				const res = await setTurnOrderOption(db, s.id, null)
				if (res.error) {
					console.warn(`[plugins] session ${s.id} kept its turn order: ${res.error}`)
					return false
				}
				if (io)
					try {
						const [owner] = await db
							.select({ isAdmin: schema.users.isAdmin })
							.from(schema.users)
							.where(eq(schema.users.id, s.userId))
							.limit(1)
						const { pushToUser } = await import("$lib/server/sockets/utils/userPush")
						await tellSettingChanged({
							db,
							io,
							sessionId: s.id,
							userId: s.userId,
							changes: "turnOrderOption",
							cause: { kind: "system" },
							viewer: { userId: s.userId, isAdmin: !!owner?.isAdmin },
							pushForm: (form) => pushToUser(s.userId, "sessions:settingsForm", form)
						})
					} catch (err) {
						console.warn(`[plugins] the owner of session ${s.id} was not told:`, err)
					}
				return true
			})
			if (didClear) cleared.push(s.id)
		} catch (err) {
			console.warn(`[plugins] could not clear the turn order of session ${s.id}:`, err)
		}
	}
	return cleared
}
