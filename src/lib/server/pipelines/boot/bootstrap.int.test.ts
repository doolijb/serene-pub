/**
 * What startup puts in the pipeline tables, and what it does twice.
 *
 * Boot code is the code least likely to be exercised deliberately and most
 * likely to run on someone's machine at 2am after an upgrade. The properties
 * worth holding are all about the *second* run: the same build booting again
 * must change nothing, and a build whose types moved under a stored document
 * must refuse rather than reconcile.
 */

import { describe, it, expect, beforeAll } from "vitest"
import { createTestDb, type TestDb } from "$lib/server/utils/testDb"
import {
	bootstrapPipelines,
	loadPublished,
	storyRespondSpec,
	STORY_RESPOND_SPEC_ID
} from "$lib/server/pipelines/boot/bootstrap"
import { CORE_SPECS } from "$lib/server/pipelines/specs"
import {
	DEFAULT_TRANSCRIPT_SEED_KEY,
	LAIR_TRANSCRIPT_SEED_KEY,
	SHIPPED_CONTEXT_TEMPLATES,
	defaultContextTemplateFor
} from "$lib/server/pipelines/boot/seedContextTemplates"
import { CORE_TEMPLATE_ENGINE } from "$lib/server/pipelines/prompt/renderers"
import * as schema from "$lib/server/db/schema"
import { eq } from "drizzle-orm"

let db: TestDb

beforeAll(async () => {
	db = await createTestDb()
}, 60_000)

describe("bootstrapping the pipeline tables", () => {
	it("registers the types and publishes core's spec on a fresh install", async () => {
		const report = await bootstrapPipelines(db)
		expect(report.types.inserted).toBeGreaterThan(0)
		expect(report.types.republished).toEqual([])
		// Every pipeline core ships, published once, each with nothing to
		// reconcile: the shipped default is created here and there are no tuned
		// configs yet to cull or back-fill.
		expect(report.specs.length).toBe(CORE_SPECS.length)
		for (const s of report.specs) {
			expect(s.action).toBe("published")
			expect(s.reconciled).toEqual([])
		}
		expect(report.specs.map((s) => s.id)).toContain(STORY_RESPOND_SPEC_ID)
		// The story string and the two transcript templates, each written once.
		expect(report.contextTemplates).toEqual({
			created: SHIPPED_CONTEXT_TEMPLATES.length,
			present: 0
		})
	}, 60_000)

	it("changes nothing on the next boot", async () => {
		// The property that matters most, because it runs on every restart. A
		// bootstrap that re-published would either orphan a run's history or
		// grow the table by one row per restart until somebody noticed.
		const before = await db.select().from(schema.pipelineSpecVersions)
		const report = await bootstrapPipelines(db)
		const after = await db.select().from(schema.pipelineSpecVersions)

		expect(report.types.inserted).toBe(0)
		expect(report.specs[0]!.action).toBe("present")
		expect(after).toHaveLength(before.length)
		expect(report.contextTemplates).toEqual({
			created: 0,
			present: SHIPPED_CONTEXT_TEMPLATES.length
		})
	})

	it("ships the transcript templates as immutable rows of render-transcript's pool, the Default its default", async () => {
		const rows = await db
			.select()
			.from(schema.pipelineContextTemplates)
			.where(
				eq(
					schema.pipelineContextTemplates.nodeDefinitionId,
					"core:task/render-transcript"
				)
			)
		const bySeed = new Map(rows.map((r) => [r.seedKey, r]))
		expect(bySeed.get(DEFAULT_TRANSCRIPT_SEED_KEY)).toMatchObject({
			name: "Default transcript",
			isImmutable: true,
			createdForSpecId: null,
			engine: CORE_TEMPLATE_ENGINE,
			templateId: "core:template/pipeline-context-template-core-transcript-default@1"
		})
		expect(bySeed.get(LAIR_TRANSCRIPT_SEED_KEY)).toMatchObject({
			name: "Lair transcript",
			isImmutable: true,
			createdForSpecId: null
		})
		expect(bySeed.get(LAIR_TRANSCRIPT_SEED_KEY)!.source).toMatch(/\[Sanctum\]/)
		expect(
			await defaultContextTemplateFor(
				db,
				"core:task/render-transcript@1",
				CORE_TEMPLATE_ENGINE
			)
		).toBe(bySeed.get(DEFAULT_TRANSCRIPT_SEED_KEY)!.id)
	})

	it("publishes a document that loads back and runs", async () => {
		// Round-tripping is the real assertion: a spec that saved but cannot be
		// loaded is a table full of rows nobody can execute.
		const doc = await loadPublished(db, STORY_RESPOND_SPEC_ID)
		expect(doc).toBeTruthy()
		expect(doc!.nodes.map((n: any) => n.key)).toEqual(
			storyRespondSpec().nodes.map((n: any) => n.key)
		)
	})

	// Moved 2026-11-18 (tc-1d): a genre registers one pipeline per turn order option on Turn order asked, not one per event. (was "binds every core genre to its own turn-order spec (R27, M2)", which iterated `message-completed`)
	it("registers each core genre's turn order options on Turn order asked (R27, M2)", async () => {
		const { effectiveRegistrations } = await import(
			"$lib/server/pipelines/registrations/resolve"
		)
		const { TURN_ORDER_BY_GENRE } = await import("@serene-pub/core-catalog")
		const { coreEvents, eventIdOf } = await import("@serene-pub/sdk")
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const owner = (await createTestUser(db, "bootstrap-turn-order")).id
		const asked = eventIdOf(coreEvents.turnOrderAsked)
		// Chat, Adventure, Guide, the Lair and 🚧 Dungeon Crawler.
		expect(TURN_ORDER_BY_GENRE.length).toBe(5)
		for (const { genre, options } of TURN_ORDER_BY_GENRE) {
			const [session] = await db
				.insert(schema.sessions)
				.values({ userId: owner, isGroup: false, genreId: genre.id })
				.returning()
			const onAsk = (await effectiveRegistrations(db, session!.id))!.effective.filter(
				(r) => r.trigger.family === "event" && r.trigger.event === asked
			)
			expect(
				onAsk.map((r) => r.pipeline).sort(),
				`${genre.id} on ${asked}`
			).toEqual(options.map((o) => o.spec).sort())
			expect(onAsk.filter((r) => r.default).map((r) => r.pipeline)).toEqual(
				options.filter((o) => o.default).map((o) => o.spec)
			)
		}
	})

	it("heals a present version whose nodes lost their expose mark (0155 arrived after the mark)", async () => {
		const [spec] = await db
			.select({ activeVersionId: schema.pipelineSpecs.activeVersionId })
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, "core:spec/story-turn-order"))
		const { and: andOp } = await import("drizzle-orm")
		const strategy = andOp(
			eq(schema.pipelineNodes.specVersionId, spec!.activeVersionId!),
			eq(schema.pipelineNodes.nodeKey, "pool")
		)
		await db.update(schema.pipelineNodes).set({ expose: null }).where(strategy)
		await bootstrapPipelines(db)
		const [node] = await db
			.select({ expose: schema.pipelineNodes.expose })
			.from(schema.pipelineNodes)
			.where(strategy)
		expect(node!.expose?.session).toBe(true)
	})

	it("finds nothing for a spec nobody published", async () => {
		expect(await loadPublished(db, "core:spec/nonexistent")).toBe(
			null
		)
	})

	it("republishes rather than stopping when the rows disagree with the build", async () => {
		// Every row carrying a hash that no longer matches the running code is
		// exactly what an upgrade with a changed declaration looks like — and it
		// used to end the boot: `TypeRegistryConflictError` was caught here,
		// `report.conflict` was set, and the function returned before publishing
		// a single spec. So a descriptor edit disabled pipelines on every
		// install that had booted the previous build.
		await db
			.update(schema.pipelineDefinitionRegistry)
			.set({ contentHash: "tampered" })

		const report = await bootstrapPipelines(db)
		expect(report.types.republished.length).toBeGreaterThan(0)
		// The half that says the boot went on: the specs are still seeded.
		expect(report.specs.length).toBe(CORE_SPECS.length)
	})
})
