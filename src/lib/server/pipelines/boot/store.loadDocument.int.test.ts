/**
 * `loadDocument` reads a spec version in one statement and returns exactly the
 * document the separate-reads reference below builds, for every stored version.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { asc, eq } from "drizzle-orm"
import { importDocument, type SpecDocument } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { startStatementProfile } from "$lib/server/utils/statementProfile"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

let db: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})

/** The reference: one statement per table, in the order the document lists them. */
async function loadDocumentBySeparateReads(
	db: TestDb,
	specVersionId: number
): Promise<SpecDocument> {
	const [version] = await db
		.select()
		.from(schema.pipelineSpecVersions)
		.where(eq(schema.pipelineSpecVersions.id, specVersionId))
		.limit(1)
	if (!version) throw new Error(`no pipeline spec version ${specVersionId}`)

	const [spec] = await db
		.select()
		.from(schema.pipelineSpecs)
		.where(eq(schema.pipelineSpecs.id, version.specId))
		.limit(1)

	const nodeRows = await db
		.select()
		.from(schema.pipelineNodes)
		.where(eq(schema.pipelineNodes.specVersionId, specVersionId))
		.orderBy(asc(schema.pipelineNodes.position), asc(schema.pipelineNodes.id))

	const keyOf = new Map<number, string>(
		nodeRows.map((r: { id: number; nodeKey: string }) => [r.id, r.nodeKey])
	)

	const edgeRows = await db
		.select()
		.from(schema.pipelineEdges)
		.where(eq(schema.pipelineEdges.specVersionId, specVersionId))
		.orderBy(asc(schema.pipelineEdges.id))

	const clauseRows = await db
		.select()
		.from(schema.pipelineClauses)
		.where(eq(schema.pipelineClauses.specVersionId, specVersionId))
		.orderBy(asc(schema.pipelineClauses.position), asc(schema.pipelineClauses.id))

	const includeRows = await db
		.select()
		.from(schema.pipelineIncludes)
		.where(eq(schema.pipelineIncludes.specVersionId, specVersionId))
		.orderBy(asc(schema.pipelineIncludes.id))

	const presetRows = await db
		.select()
		.from(schema.pipelinePresets)
		.where(eq(schema.pipelinePresets.specVersionId, specVersionId))
		.orderBy(asc(schema.pipelinePresets.id))

	const presets = []
	for (const p of presetRows) {
		const values = await db
			.select()
			.from(schema.pipelinePresetValues)
			.where(eq(schema.pipelinePresetValues.presetId, p.id))
			.orderBy(asc(schema.pipelinePresetValues.id))
		presets.push({
			slug: p.slug,
			label: p.label,
			...(p.description ? { description: p.description } : {}),
			...(p.isDefault ? { default: true } : {}),
			...(p.ownerSlug ? { owner: p.ownerSlug } : {}),
			values: values.map((v: any) => ({
				nodeKey: v.nodeKey,
				slot: v.slot,
				value: v.value
			}))
		})
	}

	const doc: SpecDocument = {
		schemaVersion: version.schemaVersion as 1,
		id: spec.slug,
		version: version.semver,
		...(version.genre ? { genre: version.genre } : {}),
		...(version.inputGenre || version.inputEvent || version.inputEvents?.length
			? {
					input: {
						...(version.inputGenre ? { genre: version.inputGenre } : {}),
						...(version.inputEvent ? { event: version.inputEvent } : {}),
						...(version.inputEvents?.length ? { events: [...version.inputEvents] } : {})
					}
				}
			: {}),
		...(Array.isArray(version.suits) ? { suits: [...version.suits] } : {}),
		...(Array.isArray(version.emits) ? { emits: [...version.emits] } : {}),
		...(version.contributes ? { contributes: version.contributes } : {}),
		...(version.taxonomy ? { taxonomy: version.taxonomy } : {}),
		includes: includeRows.map((i: any) => ({
			key: i.key,
			fragmentId: i.fragmentId
		})),
		presets: presets as SpecDocument["presets"],
		nodes: nodeRows.map((n: any) => ({
			key: n.nodeKey,
			kind: n.kind,
			definitionId: n.definitionId,
			definitionVersion: n.definitionVersion,
			config: n.config,
			...(n.resolvedRefs ? { resolvedRefs: n.resolvedRefs } : {}),
			...(n.clauseId ? { clauseId: n.clauseId } : {}),
			...(n.clauseKind ? { clauseKind: n.clauseKind } : {}),
			...(n.clauseChain ? { clauseChain: n.clauseChain } : {}),
			position: n.position,
			...(n.expose ? { expose: n.expose } : {}),
			...(n.renders ? { renders: n.renders } : {})
		})),
		edges: edgeRows.map((e: any) => ({
			from: e.fromClauseId ?? keyOf.get(e.fromNodeId)!,
			fromPort: e.fromPort,
			to: keyOf.get(e.toNodeId)!,
			toPort: e.toPort,
			...(e.edgeShape ? { shape: e.edgeShape } : {}),
			...(e.streaming === null ? {} : { streaming: e.streaming }),
			...(e.implicit === null ? {} : { implicit: e.implicit })
		})),
		clauses: clauseRows.map((b: any) => ({
			id: b.clauseId,
			kind: b.kind,
			mode: b.mode,
			...(b.overRef ? { over: b.overRef } : {}),
			...(b.max !== null ? { max: b.max } : {}),
			...(b.repeatWhile ? { repeatWhile: b.repeatWhile } : {}),
			...(b.onRef ? { on: b.onRef } : {}),
			...(b.branches ? { branches: b.branches } : {}),
			chains: chainsOf(nodeRows, clauseRows, b.clauseId, b.branches),
			...(b.parentClauseId ? { clauseId: b.parentClauseId } : {}),
			...(b.parentClauseChain ? { clauseChain: b.parentClauseChain } : {}),
			position: b.position
		})) as SpecDocument["clauses"]
	}
	return importDocument(doc)
}

function chainsOf(
	nodeRows: any[],
	clauseRows: any[],
	clauseId: string,
	branches?: Record<string, unknown> | null
): string[] {
	const members = [
		...nodeRows
			.filter((n) => n.clauseId === clauseId && n.clauseChain)
			.map((n) => ({ position: n.position ?? 0, chain: n.clauseChain as string })),
		...clauseRows
			.filter((c) => c.parentClauseId === clauseId && c.parentClauseChain)
			.map((c) => ({ position: c.position ?? 0, chain: c.parentClauseChain as string }))
	].sort((a, b) => a.position - b.position)
	const seen: string[] = []
	for (const m of members) if (!seen.includes(m.chain)) seen.push(m.chain)
	const empty = Object.keys(branches ?? {})
		.filter((c) => !seen.includes(c))
		.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
	return [...seen, ...empty]
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-load-document-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db)
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

describe("loadDocument", () => {
	it("returns the separate-reads document for every stored version", async () => {
		const { loadDocument } = await import("$lib/server/pipelines/boot/store")
		const versions = await db.select().from(schema.pipelineSpecVersions)
		expect(versions.length).toBeGreaterThan(0)
		let withClauses = 0
		let withValues = 0
		for (const v of versions) {
			const expected = JSON.stringify(await loadDocumentBySeparateReads(db, v.id))
			const actual = JSON.stringify(await loadDocument(db as never, v.id))
			expect(actual, `version ${v.id}`).toBe(expected)
			const doc = JSON.parse(expected) as SpecDocument
			if (doc.clauses.length) withClauses++
			if (doc.presets.some((p) => p.values.length)) withValues++
		}
		// Includes are expanded at publish, so none ship; the clause and preset-value cases do.
		expect(withClauses).toBeGreaterThan(0)
		expect(withValues).toBeGreaterThan(0)
	})

	it("throws the same message for an unknown id", async () => {
		const { loadDocument } = await import("$lib/server/pipelines/boot/store")
		const message = async (f: () => Promise<unknown>) =>
			f().then(
				() => "resolved",
				(e: Error) => e.message
			)
		const expected = await message(() => loadDocumentBySeparateReads(db, 999_999_999))
		expect(expected).toBe("no pipeline spec version 999999999")
		expect(await message(() => loadDocument(db as never, 999_999_999))).toBe(expected)
	})

	it("sends one statement", async () => {
		const { loadDocument } = await import("$lib/server/pipelines/boot/store")
		const [v] = await db.select().from(schema.pipelineSpecVersions).limit(1)
		const profile = startStatementProfile(db, "load")
		let phases
		try {
			await loadDocument(db as never, v!.id)
		} finally {
			phases = profile.stop()
		}
		expect(phases[0]!.count).toBe(1)
	})
})
