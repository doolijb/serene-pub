/**
 * Nobody edits a provided card by hand (AP1, 2026-11-17): a character card
 * carrying its own genuine provided mark, owner present, and a cast member of
 * a live provided lorebook, are read-only to every person, the enabling
 * administrator included. Reading and copying stay; a person's own card is
 * untouched; once the owner is gone the card is a plain card.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { providedCardEditRefusal } from "$lib/shared/lorebooks/primerRow"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import(
		"$lib/server/utils/testDb"
	)
	return {
		...testDbModule(await createTestDb()),
		getCryptoSecretKey: () => "provided-card-test-secret"
	}
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))
vi.mock("$lib/server/embedding/vectorizationQueue", () => ({
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {},
	autoEnqueueLorebook: async () => {},
	autoEnqueueCharacter: async () => {}
}))
vi.mock("$lib/server/annotations/queue", async (importOriginal) => ({
	...(await importOriginal<object>()),
	enqueueLorebookAnnotation: vi.fn(() => {})
}))
vi.mock("$lib/server/sockets/utils/broadcastHelpers", () => ({
	emitToUserRedacted: async () => {},
	broadcastToSessionUsers: async () => {}
}))

const PLUGIN_ID = "acme/cards"
const PLUGIN_NAME = "Acme Cards"
const GONE_PLUGIN_ID = "acme/gone"
const quiet = (() => {}) as any
const asker = (id: number, isAdmin: boolean) =>
	({
		user: { id, isAdmin, username: `u${id}` },
		emit: vi.fn(),
		io: {
			sockets: {
				adapter: { rooms: { get: () => undefined } },
				sockets: { get: () => undefined, values: () => [].values() }
			},
			to: () => ({ emit: () => {} }),
			in: () => ({ fetchSockets: async () => [] })
		}
	}) as any

let adminId: number
let personId: number
let providedCardId: number
let providedFaceFileId: number
let ownCardId: number
let ownFileId: number
let goneCardId: number
let bookMemberId: number

let n = 0
const uuid = () =>
	`00000000-0000-4000-8000-${String(1000 + ++n).padStart(12, "0")}`

async function insertCard(
	userId: number,
	name: string,
	plugin: string | null
) {
	const id = uuid()
	const [row] = await testDb
		.insert(schema.characters)
		.values({
			userId,
			uuid: id,
			name,
			description: "d",
			...(plugin
				? {
						extensions: {
							serenepub: {
								provided: {
									plugin,
									slug: `${plugin}:card`,
									version: "1.0.0",
									uuid: id
								}
							}
						}
					}
				: {})
		} as any)
		.returning()
	return row.id
}
async function insertFile(characterId: number, userId: number) {
	const [row] = await testDb
		.insert(schema.files)
		.values({
			userId,
			characterId,
			kind: "image",
			hash: `provided-card-file-${++n}`
		} as any)
		.returning()
	return row.id
}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-provided-card-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { createTestUser } = await import("$lib/server/utils/testDb")
	adminId = (await testDb.query.users.findFirst({
		where: (u, { eq }) => eq(u.isAdmin, true),
		orderBy: (u, { asc }) => [asc(u.id)]
	}))!.id
	personId = (await createTestUser(testDb, "provided-card-person")).id
	await testDb.insert(schema.plugins).values({
		pluginId: PLUGIN_ID,
		name: PLUGIN_NAME,
		version: "0.1.0",
		bundleSource: "",
		bundleHash: "x",
		enabled: true,
		manifest: {},
		adminDenied: []
	} as any)
	providedCardId = await insertCard(adminId, "Provided", PLUGIN_ID)
	providedFaceFileId = await insertFile(providedCardId, adminId)
	ownCardId = await insertCard(personId, "Own", null)
	ownFileId = await insertFile(ownCardId, personId)
	goneCardId = await insertCard(adminId, "Orphaned", GONE_PLUGIN_ID)

	const bookUuid = uuid()
	const [book] = await testDb
		.insert(schema.lorebooks)
		.values({
			userId: adminId,
			uuid: bookUuid,
			name: "Provided world",
			kind: "book",
			extraJson: {
				provided: {
					plugin: PLUGIN_ID,
					slug: `${PLUGIN_ID}:book`,
					version: "1.0.0",
					sha256: "x",
					uuid: bookUuid,
					entries: {}
				}
			}
		} as any)
		.returning()
	const { insertCastMember } = await import("$lib/server/characters/versions")
	bookMemberId = (
		await insertCastMember(testDb as unknown as Db, {
			lorebookId: book.id,
			name: "Verity",
			binding: "{{char:verity}}"
		})
	).member.id
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

const SENTENCE = `This character comes with ${PLUGIN_NAME}: make your own copy to change it.`

describe("providedCardEditRefusal", () => {
	test("names the plugin, or the pub for core", () => {
		expect(providedCardEditRefusal("Acme Cards")).toBe(SENTENCE)
		expect(providedCardEditRefusal(null)).toBe(
			"This character comes with the pub: make your own copy to change it."
		)
	})
})

describe("a provided card is read-only to the enabling administrator", () => {
	test("every card door refuses with the plugin's sentence", async () => {
		const admin = asker(adminId, true)
		const C = await import("./characters")
		const S = await import("./sprites")
		const CS = await import("./cardState")
		const P = await import("./portrait")
		const M = await import("./media")
		const cid = providedCardId
		const doors: Record<string, () => Promise<unknown>> = {
			update: () =>
				C.charactersUpdate.handler(
					admin,
					{ character: { id: cid, name: "Renamed" } } as any,
					quiet
				),
			delete: () =>
				C.charactersDelete.handler(admin, { id: cid } as any, quiet),
			setAvatar: () =>
				C.charactersSetAvatar.handler(
					admin,
					{ characterId: cid, mediaId: providedFaceFileId } as any,
					quiet
				),
			uploadGalleryImage: () =>
				C.charactersUploadGalleryImage.handler(
					admin,
					{ characterId: cid, imageFile: new Uint8Array([1]) } as any,
					quiet
				),
			deleteGalleryImage: () =>
				C.charactersDeleteGalleryImage.handler(
					admin,
					{ characterId: cid, mediaId: providedFaceFileId } as any,
					quiet
				),
			reorderGallery: () =>
				C.charactersReorderGallery.handler(
					admin,
					{ characterId: cid, mediaIds: [providedFaceFileId] } as any,
					quiet
				),
			restoreCardFace: () =>
				C.restoreCardFace(
					admin,
					{ cardId: cid, versionId: 1, mediaId: null },
					quiet
				),
			createSpriteSet: () =>
				S.charactersCreateSpriteSet.handler(
					admin,
					{ characterId: cid, name: "Set" } as any,
					quiet
				),
			fillSprites: () =>
				S.charactersFillSprites.handler(
					admin,
					{ characterId: cid, setId: 1 } as any,
					quiet
				),
			expressSprite: () =>
				S.charactersExpressSprite.handler(
					admin,
					{ characterId: cid, setId: 1, label: "happy" } as any,
					quiet
				),
			cardStateSet: () =>
				CS.cardStateSet.handler(
					admin,
					{ characterId: cid, changes: [] } as any,
					quiet
				),
			cardStateSetSheets: () =>
				CS.cardStateSetSheets.handler(
					admin,
					{ characterId: cid, sheetIds: [] } as any,
					quiet
				),
			generatePortrait: () =>
				P.charactersGeneratePortrait.handler(
					admin,
					{ characterId: cid } as any,
					quiet
				),
			setLikenessImage: () =>
				P.charactersSetLikenessImage.handler(
					admin,
					{ characterId: cid, mediaId: providedFaceFileId } as any,
					quiet
				),
			mediaDelete: () =>
				M.mediaDelete.handler(
					admin,
					{ mediaId: providedFaceFileId } as any,
					quiet
				),
			mediaSetFrame: () =>
				M.mediaSetFrame.handler(
					admin,
					{ mediaId: providedFaceFileId, frame: null } as any,
					quiet
				),
			mediaSetVisibility: () =>
				M.mediaSetVisibility.handler(
					admin,
					{ mediaId: providedFaceFileId, visibility: "private" } as any,
					quiet
				)
		}
		for (const [name, door] of Object.entries(doors))
			await expect(door(), name).rejects.toThrow(SENTENCE)
		const [stored] = await testDb
			.select()
			.from(schema.characters)
			.where(eq(schema.characters.id, cid))
		expect(stored.name).toBe("Provided")
		expect(stored.isDeleted).toBeFalsy()
	})

	test("reading and copying stay", async () => {
		const admin = asker(adminId, true)
		const C = await import("./characters")
		const got: any = await C.charactersGet.handler(
			admin,
			{ id: providedCardId } as any,
			quiet
		)
		expect(got.character.name).toBe("Provided")
		const copy: any = await C.charactersDuplicate.handler(
			admin,
			{ characterId: providedCardId } as any,
			quiet
		)
		expect(copy).toBeTruthy()
	})
})

describe("a live provided lorebook's cast member", () => {
	test("gallery and sprite doors refuse; the lock switch refuses", async () => {
		const admin = asker(adminId, true)
		const C = await import("./characters")
		const S = await import("./sprites")
		const L = await import("./lorebooks")
		await expect(
			C.charactersUploadGalleryImage.handler(
				admin,
				{ castMemberId: bookMemberId, imageFile: new Uint8Array([1]) } as any,
				quiet
			)
		).rejects.toThrow(SENTENCE)
		await expect(
			C.charactersReorderGallery.handler(
				admin,
				{ castMemberId: bookMemberId, mediaIds: [] } as any,
				quiet
			)
		).rejects.toThrow(SENTENCE)
		await expect(
			C.charactersDeleteGalleryImage.handler(
				admin,
				{ castMemberId: bookMemberId, mediaId: 1 } as any,
				quiet
			)
		).rejects.toThrow(SENTENCE)
		await expect(
			S.charactersCreateSpriteSet.handler(
				admin,
				{ castMemberId: bookMemberId, name: "Set" } as any,
				quiet
			)
		).rejects.toThrow(SENTENCE)
		await expect(
			L.updateLorebookBindingHandler.handler(
				admin,
				{ lorebookBinding: { id: bookMemberId, castMemberLock: true } } as any,
				quiet
			)
		).rejects.toThrow(
			`This lorebook comes with ${PLUGIN_NAME}: make your own copy to change it.`
		)
	})

	test("a media door refuses a file worn as the member's own face, read from its version", async () => {
		const admin = asker(adminId, true)
		const M = await import("./media")
		const [binding] = await testDb
			.select()
			.from(schema.lorebookBindings)
			.where(eq(schema.lorebookBindings.id, bookMemberId))
		const [file] = await testDb
			.insert(schema.files)
			.values({
				userId: adminId,
				lorebookId: binding.lorebookId,
				kind: "image",
				hash: `provided-card-member-face-${++n}`
			} as any)
			.returning()
		await testDb
			.update(schema.characterVersions)
			.set({ faceMediaId: file.id, follows: [] })
			.where(eq(schema.characterVersions.castMemberId, bookMemberId))
		// The frozen column stays empty: only the version can answer.
		expect(binding.faceMediaId).toBeNull()
		await expect(
			M.mediaSetFrame.handler(
				admin,
				{ mediaId: file.id, frame: null } as any,
				quiet
			)
		).rejects.toThrow(SENTENCE)
	})
})

describe("a stranger learns nothing about a provided card", () => {
	test("delete says nothing of the card, and the card stays", async () => {
		const person = asker(personId, false)
		const C = await import("./characters")
		const said = async (id: number) => {
			try {
				await C.charactersDelete.handler(person, { id } as any, quiet)
				return ""
			} catch (e) {
				return (e as Error).message
			}
		}
		const provided = await said(providedCardId)
		expect(provided).not.toContain("comes with")
		expect(provided).toBe(await said(999_999))
		const [stored] = await testDb
			.select()
			.from(schema.characters)
			.where(eq(schema.characters.id, providedCardId))
		expect(stored.isDeleted).toBeFalsy()
	})

	test("express sprite refuses a stranger as it does for any card", async () => {
		const person = asker(personId, false)
		const S = await import("./sprites")
		const say = async (characterId: number) => {
			try {
				await S.charactersExpressSprite.handler(
					person,
					{ characterId, setId: 1, label: "happy" } as any,
					quiet
				)
				return ""
			} catch (e) {
				return (e as Error).message
			}
		}
		const provided = await say(providedCardId)
		expect(provided).not.toContain("comes with")
		expect(provided).toContain("owner or an admin")
	})

	test("get carries the reason for a provided card only", async () => {
		const C = await import("./characters")
		const got: any = await C.charactersGet.handler(
			asker(adminId, true),
			{ id: providedCardId } as any,
			quiet
		)
		expect(got.readOnly).toEqual({ reason: SENTENCE })
		const own: any = await C.charactersGet.handler(
			asker(adminId, true),
			{ id: goneCardId } as any,
			quiet
		)
		expect(own.readOnly).toBeUndefined()
	})
})

describe("what is not provided is not refused", () => {
	test("a person's own card updates, takes a sprite set, and deletes", async () => {
		const person = asker(personId, false)
		const C = await import("./characters")
		const S = await import("./sprites")
		const M = await import("./media")
		await C.charactersUpdate.handler(
			person,
			{ character: { id: ownCardId, name: "Own renamed" } } as any,
			quiet
		)
		await S.charactersCreateSpriteSet.handler(
			person,
			{ characterId: ownCardId, name: "Set" } as any,
			quiet
		)
		await M.mediaSetVisibility.handler(
			person,
			{ mediaId: ownFileId, visibility: "private" } as any,
			quiet
		)
		await C.charactersDelete.handler(person, { id: ownCardId } as any, quiet)
		const [stored] = await testDb
			.select()
			.from(schema.characters)
			.where(eq(schema.characters.id, ownCardId))
		expect(stored.isDeleted).toBe(true)
	})

	test("a card whose plugin is gone updates", async () => {
		const admin = asker(adminId, true)
		const C = await import("./characters")
		await C.charactersUpdate.handler(
			admin,
			{ character: { id: goneCardId, name: "Orphan renamed" } } as any,
			quiet
		)
		const [stored] = await testDb
			.select()
			.from(schema.characters)
			.where(eq(schema.characters.id, goneCardId))
		expect(stored.name).toBe("Orphan renamed")
	})
})
