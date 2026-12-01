/**
 * The pub's owner slug: the namespace every id an administrator makes in the
 * app starts with. One stored setting (`system_settings.owner_slug`), unset
 * until the administrator states it the first time something is made.
 *
 * This module is the one writer of the column (`writeOwnerSlug`). The five
 * paths that mint an id under an owner slug (genre copy, ruleset, pipeline
 * fork, composite step, variable layout reference) resolve it through
 * `ownerSlugForNewItem` and store it through `writeOwnerSlug` the first time;
 * boot and plugins never touch it. Changing it affects only new items:
 * existing ids keep their owner.
 */
import { and, eq, isNull, like, sql } from "drizzle-orm"
import { isReservedAttributeOwner } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import { ownerSlugProblem } from "$lib/shared/ownerSlug"

/** A refusal meant for the administrator, as a sentence. */
export class OwnerSlugRefusal extends Error {}

const storedSentence = (stored: string): string =>
	`This pub's owner slug is '${stored}': everything made here is named under it. Reopen this form to use it.`

/** Every `plugins.plugin_id` on this pub, core's row included. */
async function pluginIds(conn: Db): Promise<Set<string>> {
	const rows = await conn.select({ pluginId: schema.plugins.pluginId }).from(schema.plugins)
	return new Set((rows as Array<{ pluginId: string }>).map((r) => r.pluginId))
}

/**
 * The sentence refusing `owner` as the pub's owner slug, or null. `made` is
 * the noun phrase of what is being made (`a genre`, `a pipeline`, `anything`).
 * A copy made here never takes an installed plugin's name.
 */
export async function ownerSlugRefusal(
	conn: Db,
	owner: string,
	made: string
): Promise<string | null> {
	const problem = ownerSlugProblem(owner)
	if (problem) return problem
	const slug = owner.trim()
	if ((await pluginIds(conn)).has(slug) || isReservedAttributeOwner(slug))
		return `'${slug}' is an installed plugin's name — ${made} made here needs an owner slug no plugin uses.`
	return null
}

/** The stored owner slug, or null while unset. */
export async function readOwnerSlug(conn: Db): Promise<string | null> {
	const [row] = await conn
		.select({ ownerSlug: schema.systemSettings.ownerSlug })
		.from(schema.systemSettings)
		.where(eq(schema.systemSettings.id, 1))
		.limit(1)
	return row?.ownerSlug ?? null
}

/**
 * The one writer of the owner slug. `"change"` replaces it; `"first"` stores
 * it only while unset and accepts an equal stored one. Returns the stored slug.
 */
export async function writeOwnerSlug(
	conn: Db,
	ownerSlug: string,
	mode: "first" | "change"
): Promise<string> {
	const slug = String(ownerSlug ?? "").trim()
	const refusal = await ownerSlugRefusal(conn, slug, "anything")
	if (refusal) throw new OwnerSlugRefusal(refusal)
	if (mode === "change") {
		await conn
			.update(schema.systemSettings)
			.set({ ownerSlug: slug })
			.where(eq(schema.systemSettings.id, 1))
		return slug
	}
	const stored = await conn
		.update(schema.systemSettings)
		.set({ ownerSlug: slug })
		.where(and(eq(schema.systemSettings.id, 1), isNull(schema.systemSettings.ownerSlug)))
		.returning({ ownerSlug: schema.systemSettings.ownerSlug })
	if (stored.length) return slug
	const now = await readOwnerSlug(conn)
	if (now === slug) return slug
	throw new OwnerSlugRefusal(storedSentence(now ?? ""))
}

/**
 * The sentence refusing a package id that is in-app work's owner slug, or
 * null: an id that pipelines made here already sit under (a package installing
 * under it would own those rows, and its uninstall would delete them), or the
 * pub's stored owner slug, which is in-app work's namespace before any row
 * uses it. Every install path asks it before writing.
 */
export async function installOwnerRefusal(conn: Db, pluginId: string): Promise<string | null> {
	const taken = await conn
		.select({ slug: schema.pipelineSpecs.slug })
		.from(schema.pipelineSpecs)
		.where(
			and(
				isNull(schema.pipelineSpecs.sourcePluginId),
				like(schema.pipelineSpecs.slug, `${pluginId}:%`)
			)
		)
	if (taken.length) {
		const named = taken
			.slice(0, 3)
			.map((t) => `'${t.slug}'`)
			.join(", ")
		return (
			`'${pluginId}' is the owner slug of ${
				taken.length === 1 ? "a pipeline" : `${taken.length} pipelines`
			} made on this pub (${named}${taken.length > 3 ? ", …" : ""}). ` +
			`A package cannot install over in-app work: export it under another ` +
			`owner slug, or remove those pipelines first.`
		)
	}
	if ((await readOwnerSlug(conn)) === pluginId)
		return (
			`'${pluginId}' is this pub's owner slug: everything made here is named under it. ` +
			`A package cannot install under it; change the pub's owner slug in Admin › General first.`
		)
	return null
}

/**
 * The owner slug a new item takes. Never writes. Set: the stored one, and a
 * different one sent is refused in words, never overridden. Unset: the one
 * sent, validated, to be stored by the caller (`firstStore`); nothing sent is
 * null, and the caller refuses in its own words.
 */
export async function ownerSlugForNewItem(
	conn: Db,
	sent: string | null | undefined,
	made: string
): Promise<{ ownerSlug: string; firstStore: boolean } | null> {
	const given = String(sent ?? "").trim()
	const stored = await readOwnerSlug(conn)
	if (stored) {
		if (given && given !== stored) throw new OwnerSlugRefusal(storedSentence(stored))
		return { ownerSlug: stored, firstStore: false }
	}
	if (!given) return null
	const refusal = await ownerSlugRefusal(conn, given, made)
	if (refusal) throw new OwnerSlugRefusal(refusal)
	return { ownerSlug: given, firstStore: true }
}

/**
 * The prefill for an unset pub: the one owner slug the rows a person made
 * already use, or null. The owner segments come from rulesets, pipelines made
 * here (a pub genre's pipelines carry its owner), composite steps and
 * variable layout references a person made; an owner no one may use is
 * dropped. Read only by the admin-only `systemSettings:getOwnerSlug`.
 */
export async function ownerSlugSuggestion(conn: Db): Promise<string | null> {
	const res: any = await conn.execute(sql`
		SELECT owner FROM (
			SELECT owner_slug AS owner FROM rulesets
				WHERE NOT (created_by IS NULL AND retired_at IS NOT NULL)
			UNION
			SELECT split_part(slug, ':', 1) FROM pipeline_specs
				WHERE source_plugin_id IS NULL AND slug LIKE '%:%'
			UNION
			SELECT split_part(slug, ':', 1) FROM pipeline_composites WHERE slug LIKE '%:%'
			UNION
			SELECT split_part(reference, '/', 1) FROM pipeline_variable_templates
				WHERE reference IS NOT NULL AND reference LIKE '%/%'
					AND seed_key IS NULL AND owner_plugin_id IS NULL AND NOT is_immutable
		) o
	`)
	const rows: Array<{ owner: string | null }> = res.rows ?? res
	const usable: string[] = []
	for (const o of new Set(rows.map((r) => r.owner).filter((v): v is string => !!v)))
		if ((await ownerSlugRefusal(conn, o, "anything")) === null) usable.push(o)
	return usable.length === 1 ? usable[0] : null
}
