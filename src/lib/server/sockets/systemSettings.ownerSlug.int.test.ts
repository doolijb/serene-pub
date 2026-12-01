/**
 * The pub's owner slug, driven through the sockets against a bootstrapped PGlite: the five paths that mint
 * an id under it (genre copy, ruleset, pipeline fork, composite step, variable layout reference) store it
 * the first time and take it afterwards; a different one sent is refused in words; the validator's sentences
 * reach every path; administrators read and change it and members do neither.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq, sql } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { CORE_SPECS, STORY_GENRE_ID, STORY_RESPOND_SPEC_ID } from "@serene-pub/core-catalog"
import { readOwnerSlug, writeOwnerSlug } from "$lib/server/admin/ownerSlug"

let testDb: TestDb
let dataDir: string
let admin: { id: number }
let member: { id: number }

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "owner-slug-test-secret" }
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-owner-slug-int-test-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(testDb as any)
	const { syncLayoutPresets } = await import("$lib/server/db/layoutPresets")
	await syncLayoutPresets([STORY_GENRE_ID])
	const { createTestUser } = await import("$lib/server/utils/testDb")
	member = await createTestUser(testDb, "owner-slug-member")
	admin = await createTestUser(testDb, "owner-slug-admin")
	await testDb.update(schema.users).set({ isAdmin: true }).where(eq(schema.users.id, admin.id))
	await testDb.insert(schema.plugins).values({
		pluginId: "taken.plug",
		name: "Taken",
		bundleSource: "",
		bundleHash: "owner-slug"
	} as any)
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const socketFor = (userId: number, isAdmin: boolean) =>
	({ user: { id: userId, isAdmin }, io: { to: () => ({ emit: () => {} }) } }) as any
const asAdmin = () => socketFor(admin.id, true)

function recorder() {
	const seen: Array<[string, any]> = []
	return {
		emit: (event: string, data: any) => void seen.push([event, data]),
		last: (e: string) => seen.filter(([k]) => k === e).at(-1)?.[1]
	}
}

/** Reset the fixture to a pub that has not been asked yet (a test's own reset, not a product path). */
const unset = () => testDb.execute(sql`UPDATE system_settings SET owner_slug = NULL WHERE id = 1`)
const stored = () => readOwnerSlug(testDb as any)

const storedSentence = (s: string) =>
	`This pub's owner slug is '${s}': everything made here is named under it. Reopen this form to use it.`

const CHARS = "core:var/characters@1"

async function composite(): Promise<Sockets.Pipelines.Composite.Document> {
	const { compile } = await import("@serene-pub/sdk")
	const entry = CORE_SPECS.find((s) => s.slug === STORY_RESPOND_SPEC_ID)!
	const doc = JSON.parse(JSON.stringify(compile(entry.build())))
	const nodes = doc.nodes.filter((n: any) => ["lore", "loreLinked"].includes(n.key))
	return {
		nodes: nodes.map(({ resolvedRefs: _r, ...n }: any) => n),
		clauses: [],
		reads: [{ key: "lore", path: "input.text", node: "input" }]
	}
}

type Kind = "genre" | "ruleset" | "fork" | "composite" | "layout"
const KINDS: Kind[] = ["genre", "ruleset", "fork", "composite", "layout"]
const MADE: Record<Kind, string> = {
	genre: "a genre",
	ruleset: "a ruleset",
	fork: "a pipeline",
	composite: "a composite step",
	layout: "a variable layout"
}
let seq = 0

/** Make one item of `kind`; `owner` undefined sends no owner slug. Returns the new id or the refusal. */
async function make(kind: Kind, owner: string | undefined, name = `item-${seq++}`): Promise<{ id?: string; error?: string }> {
	const o = owner === undefined ? {} : { ownerSlug: owner }
	if (kind === "genre") {
		const { sessionGenresCreate } = await import("./sessionAdmin")
		const res: any = await sessionGenresCreate.handler(
			asAdmin(),
			{ ...o, name, label: name, from: STORY_GENRE_ID, scope: "create" } as any,
			() => {}
		)
		return res.error ? { error: res.error } : { id: res.genreId }
	}
	if (kind === "ruleset") {
		const { rulesetsCreate } = await import("./rulesets")
		const res: any = await rulesetsCreate.handler(asAdmin(), { ...o, name, label: name } as any, () => {})
		return res.error ? { error: res.error } : { id: res.rulesetId }
	}
	if (kind === "fork") {
		const { pipelinesFork } = await import("./pipelineDrafts")
		const res: any = await pipelinesFork.handler(
			asAdmin(),
			{ slug: STORY_RESPOND_SPEC_ID, ...o, name, label: name } as any,
			() => {}
		)
		return res.error ? { error: res.error } : { id: res.slug }
	}
	if (kind === "composite") {
		const { pipelinesCompositeSave } = await import("./pipelineComposites")
		const res: any = await pipelinesCompositeSave.handler(
			asAdmin(),
			{ slug: `${owner ?? ""}:composite/${name}`, label: name, document: await composite() } as any,
			() => {}
		)
		return res.error ? { error: res.error } : { id: res.slug }
	}
	const { pipelinesLibraryCreateTemplate } = await import("./pipelines")
	const res: any = await pipelinesLibraryCreateTemplate.handler(
		asAdmin(),
		{
			kind: "variable",
			poolId: CHARS,
			name,
			source: "{{{json characters}}}",
			reference: { ...o, slug: name }
		} as any,
		() => {}
	)
	if (res.error) return { error: res.error }
	const [row] = await testDb
		.select({ reference: schema.pipelineVariableTemplates.reference })
		.from(schema.pipelineVariableTemplates)
		.where(eq(schema.pipelineVariableTemplates.name, name))
	return { id: row?.reference ?? undefined }
}

/** The owner an id is filed under. */
const ownerOfId = (kind: Kind, id: string) => (kind === "layout" ? id.split("/")[0] : id.split(":")[0])

describe("the first item stores the owner slug, and every form after it takes it", () => {
	test.each(KINDS)("the first %s stores it; a second item of another kind needs none", async (kind) => {
		await unset()
		expect(await stored()).toBeNull()
		const first = await make(kind, `first-${kind}`)
		expect(first.error).toBeUndefined()
		expect(ownerOfId(kind, first.id!)).toBe(`first-${kind}`)
		expect(await stored()).toBe(`first-${kind}`)

		const otherKind = (["genre", "ruleset", "fork", "layout"] as Kind[]).find((k) => k !== kind)!
		const second = await make(otherKind, undefined)
		expect(second.error).toBeUndefined()
		expect(ownerOfId(otherKind, second.id!)).toBe(`first-${kind}`)
	}, 180_000)

	test("a refusal before the item's write stores nothing", async () => {
		await unset()
		const bad = await make("genre", "valid-owner", "Not A Name!")
		expect(bad.error).toMatch(/genre name takes/)
		expect(await stored()).toBeNull()
		const noSource = await make("ruleset", "valid-owner", "Bad Name!")
		expect(noSource.error).toMatch(/ruleset name takes/)
		expect(await stored()).toBeNull()
	}, 60_000)
})

describe("a pub that has an owner slug", () => {
	test.each(KINDS)("%s: a different slug sent is refused with the stored one; an equal one is accepted", async (kind) => {
		await unset()
		await writeOwnerSlug(testDb as any, "pubown", "change")
		const refused = await make(kind, "another-owner")
		expect(refused.error).toBe(storedSentence("pubown"))
		const accepted = await make(kind, "pubown")
		expect(accepted.error).toBeUndefined()
		expect(ownerOfId(kind, accepted.id!)).toBe("pubown")
		expect(await stored()).toBe("pubown")
	}, 180_000)

	test("an item made with no slug takes the stored one, and nothing changes the setting", async () => {
		await unset()
		await writeOwnerSlug(testDb as any, "quiet", "change")
		for (const kind of ["genre", "ruleset", "fork", "layout"] as Kind[]) {
			const made = await make(kind, undefined)
			expect(made.error, kind).toBeUndefined()
			expect(ownerOfId(kind, made.id!)).toBe("quiet")
		}
		expect(await stored()).toBe("quiet")
	}, 180_000)
})

describe("the validator reaches every path", () => {
	const cases: Array<[string, string | ((k: Kind) => string)]> = [
		["core", "'core' is Serene Pub's own name — choose an owner slug of your own."],
		["authored", "'authored' is reserved for authored components — choose another owner slug."],
		["taken.plug", (k) => `'taken.plug' is an installed plugin's name — ${MADE[k]} made here needs an owner slug no plugin uses.`]
	]
	test.each(KINDS)("%s refuses core, authored and a plugin's name, and stores nothing", async (kind) => {
		await unset()
		for (const [owner, sentence] of cases) {
			const res = await make(kind, owner)
			expect(res.error, `${kind} ${owner}`).toBe(typeof sentence === "string" ? sentence : sentence(kind))
		}
		expect(await stored()).toBeNull()
	}, 120_000)

	test.each(["genre", "ruleset", "fork", "layout"] as Kind[])(
		"%s refuses a malformed owner and none at all",
		async (kind) => {
			await unset()
			expect((await make(kind, "Acme Lab")).error).toBe(
				"The owner slug takes lowercase letters and digits, joined by single dots or hyphens."
			)
			expect((await make(kind, "")).error).toBe("An owner slug is needed — every id you make lives under it.")
			expect((await make(kind, undefined)).error).toBe("An owner slug is needed — every id you make lives under it.")
			expect(await stored()).toBeNull()
		},
		120_000
	)
})

describe("systemSettings:updateOwnerSlug and :getOwnerSlug", () => {
	test("an administrator changes it; the old items keep their ids; the next one takes the new slug", async () => {
		const { systemSettingsUpdateOwnerSlug, systemSettingsGetOwnerSlug } = await import("./systemSettings")
		await unset()
		const rec = recorder()
		const first: any = await systemSettingsUpdateOwnerSlug.handler(asAdmin(), { ownerSlug: " gen-owner " }, rec.emit)
		expect(first).toEqual({ success: true, ownerSlug: "gen-owner" })
		expect(rec.last("systemSettings:getOwnerSlug")).toEqual({ ownerSlug: "gen-owner", suggested: null })
		expect(await stored()).toBe("gen-owner")

		const before = await make("ruleset", undefined, "kept-ruleset")
		expect(before.id).toBe("gen-owner:ruleset/kept-ruleset@1")
		await systemSettingsUpdateOwnerSlug.handler(asAdmin(), { ownerSlug: "gen-owner2" }, () => {})
		expect(await stored()).toBe("gen-owner2")
		const [old] = await testDb
			.select({ ownerSlug: schema.rulesets.ownerSlug })
			.from(schema.rulesets)
			.where(eq(schema.rulesets.rulesetId, before.id!))
		expect(old.ownerSlug).toBe("gen-owner")

		const next = await make("ruleset", undefined, "next-ruleset")
		expect(next.id).toBe("gen-owner2:ruleset/next-ruleset@1")

		const read: any = await systemSettingsGetOwnerSlug.handler(asAdmin(), {}, () => {})
		expect(read).toEqual({ ownerSlug: "gen-owner2", suggested: null })
	}, 120_000)

	test("it refuses core, a plugin's name and a malformed one, and keeps what was stored", async () => {
		const { systemSettingsUpdateOwnerSlug } = await import("./systemSettings")
		await unset()
		await writeOwnerSlug(testDb as any, "steady", "change")
		const cases: Array<[string, string]> = [
			["core", "'core' is Serene Pub's own name — choose an owner slug of your own."],
			["taken.plug", "'taken.plug' is an installed plugin's name — anything made here needs an owner slug no plugin uses."],
			["Not Valid", "The owner slug takes lowercase letters and digits, joined by single dots or hyphens."],
			["", "An owner slug is needed — every id you make lives under it."]
		]
		// A refusal is answered in words and logged nowhere (no throw reaches the socket's error log).
		const logged = vi.spyOn(console, "error").mockImplementation(() => {})
		for (const [ownerSlug, sentence] of cases) {
			const rec = recorder()
			await systemSettingsUpdateOwnerSlug.handler(asAdmin(), { ownerSlug }, rec.emit)
			expect(rec.last("systemSettings:updateOwnerSlug:error")).toEqual({ error: sentence })
		}
		expect(logged).not.toHaveBeenCalled()
		logged.mockRestore()
		expect(await stored()).toBe("steady")
	}, 60_000)

	test("a member can neither read nor change it", async () => {
		const { systemSettingsUpdateOwnerSlug, systemSettingsGetOwnerSlug } = await import("./systemSettings")
		await unset()
		await writeOwnerSlug(testDb as any, "members-never", "change")
		const rec = recorder()
		await expect(
			systemSettingsUpdateOwnerSlug.handler(socketFor(member.id, false), { ownerSlug: "grab" }, rec.emit)
		).rejects.toThrow("Only an administrator can change the pub's owner slug.")
		expect(rec.last("systemSettings:updateOwnerSlug:error")).toEqual({
			error: "Only an administrator can change the pub's owner slug."
		})
		const read = recorder()
		await expect(systemSettingsGetOwnerSlug.handler(socketFor(member.id, false), {}, read.emit)).rejects.toThrow(
			"Only an administrator can read the pub's owner slug."
		)
		expect(read.last("systemSettings:getOwnerSlug:error")).toEqual({
			error: "Only an administrator can read the pub's owner slug."
		})
		expect(read.last("systemSettings:getOwnerSlug")).toBeUndefined()
		expect(await stored()).toBe("members-never")
	}, 60_000)
})

describe("composite steps keep the slug they were saved under", () => {
	test("a re-save of an existing slug passes under another stored owner; a new one is refused", async () => {
		await unset()
		const one = await make("composite", "keep-one", "kept")
		expect(one.id).toBe("keep-one:composite/kept")
		expect(await stored()).toBe("keep-one")
		await writeOwnerSlug(testDb as any, "somebody-else", "change")

		const { pipelinesCompositeSave } = await import("./pipelineComposites")
		const again: any = await pipelinesCompositeSave.handler(
			asAdmin(),
			{ slug: "keep-one:composite/kept", label: "Kept again", document: await composite() },
			() => {}
		)
		expect(again.error).toBeUndefined()
		expect(again.slug).toBe("keep-one:composite/kept")
		const fresh = await make("composite", "keep-one", "fresh")
		expect(fresh.error).toBe(storedSentence("somebody-else"))
		expect(await stored()).toBe("somebody-else")
	}, 120_000)
})

describe("a seeded or shipped layout never touches the setting", () => {
	test("createVariableTemplate with a seed key and a reference neither reads nor writes it", async () => {
		await unset()
		const { createVariableTemplate } = await import("$lib/server/pipelines/entities/variableTemplates")
		const row = await createVariableTemplate(testDb as any, {
			variableId: CHARS,
			name: "Seeded elsewhere",
			source: "{{{json characters}}}",
			seedKey: "test:owner-slug-seeded",
			reference: { ownerSlug: "core", slug: "seeded-elsewhere" }
		})
		expect(row.reference).toBe("core/seeded-elsewhere@1")
		expect(await stored()).toBeNull()
		const plugin = await createVariableTemplate(testDb as any, {
			variableId: CHARS,
			name: "Immutable elsewhere",
			source: "{{{json characters}}}",
			isImmutable: true,
			reference: { ownerSlug: "taken.plug", slug: "immutable-elsewhere" }
		})
		expect(plugin.reference).toBe("taken.plug/immutable-elsewhere@1")
		expect(await stored()).toBeNull()
	}, 60_000)
})
