/**
 * 🚧 The server half of a session's **scene settings** (PROPOSAL-live-scenes
 * §4–§5, lane D): the write of its override on `sessions.metadata.scenes`,
 * and the one read every scene-placing path asks — the resolved settings,
 * and whether the session may place a scene at all. The read half of the
 * cascade is `$lib/shared/sessions/sceneSettings`.
 *
 * `jsonb_set` / `-` as SQL, like `writePlayerLabel` and `writeTurnOrder`:
 * the row's other metadata keys are untouched by construction, however stale
 * the caller's copy of the row is. `metadata` is a `json` column, so both
 * sides are cast and the value goes back as `json`.
 */
import { eq, sql } from "drizzle-orm"
import { SCENE_BOUNDARIES_SPEC_ID, SCENE_SUMMARIES_SPEC_ID } from "@serene-pub/core-catalog"
import type { RoutineMode } from "$lib/server/pipelines/routines/sessionRoutines"
import * as schema from "$lib/server/db/schema"
import { storyChannelsOf } from "$lib/server/channels/storyChannels"
import {
	declaredScenePlace,
	declaredTriggerStates,
	i18nText,
	sceneSettingsFindings,
	type BoundaryTriggerDecl,
	type EffectiveRegistration,
	type SceneSettings,
	type SceneSettingsDecl
} from "@serene-pub/sdk"
import {
	SCENE_SETTINGS_METADATA_KEY,
	sessionSceneSettings,
	storedSceneSettings
} from "$lib/shared/sessions/sceneSettings"

/** A scene-settings override that does not read, refused with its sentences. */
export class SceneSettingsRefusal extends Error {}

/**
 * Store the session's override (checked: a mode, triggers and a summary
 * mode that read), or clear it (`null`: the genre's settings apply again).
 */
export async function writeSceneSettings(
	db: Db,
	sessionId: number,
	decl: SceneSettingsDecl | null
): Promise<void> {
	if (decl === null) {
		await db.execute(sql`
			update ${schema.sessions}
			set ${sql.identifier("metadata")} = (
				coalesce(${schema.sessions.metadata}, '{}')::jsonb - ${SCENE_SETTINGS_METADATA_KEY}::text
			)::json
			where ${schema.sessions.id} = ${sessionId}
		`)
		return
	}
	// 🚧 A session may switch its genre's declared triggers (★9) and nothing
	// else beyond core's; the place is the genre's (live scenes §15 G1–G2).
	const { sessionBoundaryTriggers } = await import("$lib/server/scenes/liveScenes")
	const declared = (await sessionBoundaryTriggers(db, sessionId)).map((t) => t.key)
	const findings = sceneSettingsFindings(decl, "Scenes", {
		layer: "session",
		declaredTriggers: declared
	})
	if (findings.length) throw new SceneSettingsRefusal(findings.join(" "))
	await db.execute(sql`
		update ${schema.sessions}
		set ${sql.identifier("metadata")} = jsonb_set(
			coalesce(${schema.sessions.metadata}, '{}')::jsonb,
			${`{${SCENE_SETTINGS_METADATA_KEY}}`}::text[],
			${JSON.stringify(decl)}::jsonb,
			true
		)::json
		where ${schema.sessions.id} = ${sessionId}
	`)
}

/** What a scene-placing path needs to know about a session, read once. */
export interface SessionSceneContext {
	sessionId: number
	/** The session's owner — who a boundary the watcher places is placed as. */
	ownerId: number
	lorebookId: number | null
	settings: SceneSettings
	/**
	 * The session may place a scene at all: it reads a lorebook, its genre
	 * writes scenes (`writes.scenes`), and lore writes are not Off — the
	 * refusals `openScene` itself makes, asked first so the watcher stays
	 * quiet rather than recording what could never be accepted.
	 */
	mayPlace: boolean
	/**
	 * 🚧 The state key the genre names as its place
	 * (`SessionShape.scenes.place`, live scenes §15 G2), or null.
	 */
	placeKey: string | null
	/**
	 * 🚧 The genre's **declared boundary triggers** (★9), off its
	 * summarize-scene spec, each with the session's switch (`on`: true
	 * unless its override's `triggers[key]` is false) and its words.
	 */
	declaredTriggers: Array<BoundaryTriggerDecl & { on: boolean; words: string }>
	/**
	 * 🚧 The genre opted into a **first scene** (`shape.scenes.first === true`):
	 * the session's first story line on `main` begins a scene. Off unless the
	 * shape says exactly `true`.
	 */
	first: boolean
	/**
	 * 🚧 The genre opted into the **open scene's cast refresh**
	 * (`shape.scenes.castRefresh === true`). Off unless the shape says exactly `true`.
	 */
	castRefresh: boolean
	/** 🚧 The session's story lanes (`storyChannelsOf`): `main`, then each channel its genre declares with `lore: 'story'`. */
	storyLanes: string[]
	/** The genre's display name, for the words of a cause; null when it has none. */
	genreName: string | null
	/**
	 * 🚧 The mode of the session's *Summarize finished scenes* routine
	 * (`core:spec/scene-summaries`), or null when the session has no such
	 * routine. When it has one, `settings.summary` reads `onRequest` whatever is
	 * stored: the routine's mode decides what is summarized by itself.
	 */
	summaryRoutine: RoutineMode | null
	/**
	 * 🚧 The session has Scene keeping (`sceneKeepingIn`): the open scene's cast
	 * refresh on each landed line runs for it and does nothing for a session
	 * without ("the scene hook is part of Scene keeping"). False when the
	 * session's registrations could not be read.
	 */
	sceneKeeping: boolean
}

/**
 * Scene keeping is there when any layer registers one of its two routines
 * (*Find where scenes begin*, *Summarize finished scenes*), whatever its mode:
 * the genre's defaults keep them when a preset or the session drops or
 * switches off both (Story · Minimal), so only a genre with no Scene keeping
 * at all reads false. Found by what the routines run, never by a group key.
 */
export function sceneKeepingIn(lists: {
	defaults: readonly EffectiveRegistration[]
	offered: readonly EffectiveRegistration[]
	effective: readonly EffectiveRegistration[]
}): boolean {
	const keeps = (r: EffectiveRegistration) =>
		r.trigger.family === "routine" &&
		(r.pipeline === SCENE_BOUNDARIES_SPEC_ID || r.pipeline === SCENE_SUMMARIES_SPEC_ID)
	return lists.defaults.some(keeps) || lists.offered.some(keeps) || lists.effective.some(keeps)
}

/** A `shape.scenes` flag read defensively: on only when it is exactly `true`. */
function shapeFlag(shape: unknown, key: string): boolean {
	if (typeof shape !== "object" || shape === null) return false
	const scenes = (shape as { scenes?: unknown }).scenes
	if (typeof scenes !== "object" || scenes === null) return false
	return (scenes as Record<string, unknown>)[key] === true
}

/**
 * The session's scene settings, resolved, and whether it may place a scene.
 * Null when the session does not exist. A genre this build does not declare
 * resolves its shape as absent (the defaults), the posture every genre read
 * takes.
 */
export async function sessionSceneContext(
	db: Db,
	sessionId: number
): Promise<SessionSceneContext | null> {
	const [row] = await db
		.select({
			userId: schema.sessions.userId,
			lorebookId: schema.sessions.lorebookId,
			genreId: schema.sessions.genreId,
			metadata: schema.sessions.metadata
		})
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	if (!row) return null
	const { getSessionGenre, STANDARD_GENRE_ID } = await import(
		"$lib/server/pipelines/entities/sessionGenres"
	)
	let shape: unknown = undefined
	let genreName: string | null = null
	try {
		const genre = await getSessionGenre(db, row.genreId ?? STANDARD_GENRE_ID)
		shape = genre?.shape
		genreName = genre?.name || null
	} catch {
		shape = undefined
	}
	let settings = sessionSceneSettings(shape, row.metadata)
	let summaryRoutine: RoutineMode | null = null
	let sceneKeeping = false
	try {
		const { sessionRoutineMode } = await import(
			"$lib/server/pipelines/routines/sessionRoutines"
		)
		const { SCENE_SUMMARIES_SPEC_ID: summariesSpec } = await import("@serene-pub/core-catalog")
		// One read gives both: the summaries routine's mode and whether Scene keeping is there.
		// The awaits stay these two imports and this call: two scene pushes that race
		// after a close-out keep their order only on this sequence.
		summaryRoutine = await sessionRoutineMode(db, sessionId, summariesSpec, (resolved) => {
			sceneKeeping = resolved ? sceneKeepingIn(resolved) : false
		})
		if (summaryRoutine !== null) settings = { ...settings, summary: "onRequest" }
	} catch (e) {
		console.warn(
			`[scenes] session ${sessionId}: its routines could not be read (${e instanceof Error ? e.message : String(e)}); Summaries reads On request`
		)
		summaryRoutine = null
		sceneKeeping = false
		settings = { ...settings, summary: "onRequest" }
	}
	const { sessionBoundaryTriggers } = await import("$lib/server/scenes/liveScenes")
	const declared = await sessionBoundaryTriggers(db, sessionId).catch(() => [])
	const states = declaredTriggerStates(declared, storedSceneSettings(row.metadata))
	const declaredTriggers = declared.map((t) => ({
		...t,
		on: states[t.key] !== false,
		words: i18nText(t.label) ?? t.key
	}))
	// 🚧 pr-6 (§B-3a): every session has a book, so a scene always has a home.
	const { resolveWrites, loreWritesOffRefusal } = await import(
		"$lib/server/messages/writes"
	)
	const mayPlace =
		resolveWrites(shape).scenes && !(await loreWritesOffRefusal(db, sessionId))
	return {
		sessionId,
		ownerId: row.userId,
		lorebookId: row.lorebookId ?? null,
		settings,
		mayPlace,
		placeKey: declaredScenePlace(shape)?.stateKey ?? null,
		declaredTriggers,
		first: shapeFlag(shape, "first"),
		castRefresh: shapeFlag(shape, "castRefresh"),
		storyLanes: storyChannelsOf(shape),
		genreName,
		summaryRoutine,
		sceneKeeping
	}
}
