/**
 * A person sees only the scenes and cues on the channels and lanes they may
 * read (owner ruling CP8): the four scene exits (`scenes:list`, `scenes:cues`,
 * `scenes:scenedMessageIds`, `scenes:openScenes`) as replies and as pushes, and
 * the scene verbs by id.
 *
 * The genre is a stand-in: `side` is a shared story channel, `sanctum` is the
 * owner's alone, `parley` is a personal-lane channel. The real push path
 * (`broadcastToSessionUsers` -> `laneScopedRecipients`) runs against a
 * recording socket server.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { asc, eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const SHAPE = {
	channels: [
		{ slug: "main" },
		{ slug: "side", lore: "story" },
		{ slug: "sanctum", audience: "owner", lore: "story" },
		{ slug: "parley", lanes: "personal", lore: "story" }
	]
}

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "scenes-visibility-int-test-secret" }
})
vi.mock("$lib/server/embedding", () => ({
	isModelReady: () => false,
	getLoadedModelId: () => null,
	embed: async () => [],
	batchEmbed: async () => []
}))
vi.mock("$lib/server/embedding/vectorizationQueue", () => ({
	ensureSessionMessageEmbedded: async () => {},
	autoEnqueueSession: async () => {}
}))
vi.mock("$lib/server/pipelines/entities/sessionGenres", async (orig) => {
	const real = (await orig()) as Record<string, unknown>
	return {
		...real,
		getSessionGenre: async (_db: unknown, genreId: string) =>
			genreId === "test:genre/scenes-visibility" ? { genreId, name: "Scenes visibility", shape: SHAPE } : null,
		sessionGenreAvailable: async () => ({ available: true })
	}
})

let db: TestDb
let dataDir: string

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-scenes-visibility-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
}, 120_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

type Who = "owner" | "guest" | "member"
type Table = Awaited<ReturnType<typeof table>>

const norm = (x: unknown): any => JSON.parse(JSON.stringify(x === undefined ? null : x))
const quietIo = () => ({
	sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => undefined, values: () => [].values() } },
	to: () => ({ emit: () => {} })
})
const fakeSocket = (uid: number, io: unknown = quietIo()) => ({ user: { id: uid, isAdmin: false }, io }) as any

/** Three sockets, each in its user's room and each holding the four scene keys of the session. */
function recordingIo(sessionId: number, people: Array<{ who: Who; id: number }>) {
	const log: Array<{ room: string; event: string; payload: any }> = []
	const sockets = new Map(
		people.map((m) => [
			`socket-${m.who}`,
			{
				id: `socket-${m.who}`,
				user: { id: m.id, isAdmin: false },
				interest: new Set(["list", "cues", "scenedMessageIds", "openScenes"].map((k) => `scenes:${k}#${sessionId}`))
			}
		])
	)
	const toWho = (room: string): Who | null => people.find((m) => room === `user_${m.id}` || room === `socket-${m.who}`)?.who ?? null
	const io = {
		sockets: {
			adapter: {
				rooms: {
					get: (room: string) => {
						const m = people.find((x) => room === `user_${x.id}`)
						return m ? new Set([`socket-${m.who}`]) : undefined
					}
				}
			},
			sockets: { get: (id: string) => sockets.get(id), values: () => sockets.values() }
		},
		to: (room: string) => ({
			emit: (event: string, payload: any) => {
				log.push({ room, event, payload: norm(payload) })
			}
		})
	}
	const pushes = () => log.filter((e) => e.event.startsWith("scenes:")).map((e) => ({ to: toWho(e.room), event: e.event, payload: e.payload }))
	return { io: io as any, pushes }
}

async function makeUser(name: string) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	return createTestUser(db, `${name}-${Math.random().toString(36).slice(2, 7)}`)
}

const CHANNELS = ["main", "side", "sanctum", "parley:2", "parley:3"] as const
type Chan = (typeof CHANNELS)[number]

/**
 * Owner, a guest with no lane, a member on `parley:2`, another on `parley:3`;
 * a line, a scene opened there by the real handler and a later line with an
 * open cue, on each of five channels. `onlyMain` opens a scene on `main` alone.
 */
async function table(onlyMain = false) {
	const owner = await makeUser("owner")
	const guest = await makeUser("guest")
	const member = await makeUser("member")
	const other = await makeUser("other")
	const { forgetLaneShapes } = await import("$lib/server/channels/lanes")
	forgetLaneShapes()
	const [book] = await db.insert(schema.lorebooks).values({ userId: owner.id, name: "The Mill" }).returning()
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId: owner.id, isGroup: true, genreId: "test:genre/scenes-visibility", lorebookId: book!.id } as any)
		.returning()
	const sessionId = session!.id
	await db.insert(schema.sessionGuests).values([
		{ sessionId, userId: guest.id },
		{ sessionId, userId: member.id },
		{ sessionId, userId: other.id }
	])
	await db.insert(schema.channelLanes).values([
		{ sessionId, slug: "parley", lane: 2, userId: member.id },
		{ sessionId, slug: "parley", lane: 3, userId: other.id }
	] as any)
	const { insertLegacy } = await import("$lib/server/messages/store")
	const { sceneOpenHandler } = await import("$lib/server/sockets/scenes")
	const firstLine = {} as Record<Chan, number>
	const laterLine = {} as Record<Chan, number>
	const sceneId = {} as Record<Chan, number>
	const names = {} as Record<Chan, string>
	for (const channel of onlyMain ? (["main"] as const) : CHANNELS) {
		const line = async (content: string) =>
			(await insertLegacy(db as any, { sessionId, role: "user", userId: owner.id, content, channel } as any)).id
		firstLine[channel] = await line(`First line on ${channel}`)
		laterLine[channel] = await line(`Later line on ${channel}`)
		const opened: any = await sceneOpenHandler.handler(
			fakeSocket(owner.id),
			{ sessionId, channel, atMessageId: firstLine[channel] } as any,
			() => {}
		)
		sceneId[channel] = opened.scene.id
		names[channel] = `Secret-scene-${channel.replace(":", "-")}-${sessionId}`
		await db.update(schema.scenes).set({ name: names[channel] }).where(eq(schema.scenes.id, sceneId[channel]))
		await db.insert(schema.sceneCues).values({ sessionId, channel, atMessageId: laterLine[channel], trigger: "dayCrossed", state: "open" })
	}
	const cueId = {} as Record<Chan, number>
	for (const c of await db.select().from(schema.sceneCues).where(eq(schema.sceneCues.sessionId, sessionId)))
		cueId[c.channel as Chan] = c.id
	const people: Array<{ who: Who; id: number }> = [
		{ who: "owner", id: owner.id },
		{ who: "guest", id: guest.id },
		{ who: "member", id: member.id }
	]
	return { sessionId, owner, guest, member, other, bookId: book!.id, firstLine, laterLine, sceneId, cueId, names, people }
}

/** The channels each person may read, and so every scene, cue and scened line they are told of. */
const MAY: Record<Who, readonly Chan[]> = {
	owner: CHANNELS,
	guest: ["main", "side"],
	member: ["main", "side", "parley:2"]
}

const userOf = (t: Table, who: Who) => t[who].id

async function reply(handler: { handler: (...a: any[]) => any }, t: Table, who: Who) {
	return norm(await handler.handler(fakeSocket(userOf(t, who)), { sessionId: t.sessionId }, () => {}))
}

function channelsIn(payload: any): string[] {
	const rows = payload.sceneList ?? payload.cues ?? payload.scenes ?? []
	return rows.map((r: { channel: string }) => r.channel).sort()
}

function expectedScened(t: Table, who: Who): number[] {
	return MAY[who].flatMap((c) => [t.firstLine[c], t.laterLine[c]]).sort((a, b) => a - b)
}

/** Nothing of the channels `who` cannot read: no name, no channel string, no row id, no line id. */
function expectNothingOfHidden(t: Table, who: Who, payloads: any[]) {
	const hidden = CHANNELS.filter((c) => !MAY[who].includes(c))
	for (const p of payloads) {
		const text = JSON.stringify(p)
		expect(text).not.toContain("scenedLanes")
		for (const c of hidden) {
			expect(text, `${who} must not see ${c}`).not.toContain(t.names[c])
			expect(text, `${who} must not see the channel ${c}`).not.toContain(`"${c}"`)
		}
		for (const row of [...(p.sceneList ?? []), ...(p.cues ?? []), ...(p.scenes ?? [])])
			for (const c of hidden) {
				expect(row.id).not.toBe(t.sceneId[c])
				expect(row.id).not.toBe(t.cueId[c])
			}
		for (const c of hidden)
			for (const id of [t.firstLine[c], t.laterLine[c]]) expect(p.scenedMessageIds ?? [], `${who} must not see line ${id}`).not.toContain(id)
	}
}

describe("the four scene exits as replies", () => {
	it("owner, guest and lane member each read only the scenes, cues and lines of their channels", async () => {
		const t = await table()
		const h = await import("$lib/server/sockets/scenes")
		for (const who of ["owner", "guest", "member"] as const) {
			const list = await reply(h.sceneListHandler, t, who)
			const cues = await reply(h.sceneCuesHandler, t, who)
			const scened = await reply(h.scenedMessageIdsHandler, t, who)
			const open = await reply(h.sceneOpenScenesHandler, t, who)
			const want = [...MAY[who]].sort()
			expect(channelsIn(list), `${who} list`).toEqual(want)
			expect(channelsIn(cues), `${who} cues`).toEqual(want)
			expect(channelsIn(open), `${who} open scenes`).toEqual(want)
			expect(scened.scenedMessageIds, `${who} scened`).toEqual(expectedScened(t, who))
			expectNothingOfHidden(t, who, [list, cues, scened, open])
		}
	})
})

describe("the pushes, through the real broadcast path", () => {
	it("pushSceneList, pushSceneCues and afterBoundaryPlaced send each member only what they may read", async () => {
		const t = await table()
		const rec = recordingIo(t.sessionId, t.people)
		const { pushSceneList, afterBoundaryPlaced } = await import("$lib/server/sockets/scenes")
		const { pushSceneCues } = await import("$lib/server/scenes/boundaryWatcher")
		await pushSceneList(rec.io, { sessionId: t.sessionId, userId: t.owner.id })
		await pushSceneCues(rec.io, t.sessionId)
		await afterBoundaryPlaced(rec.io, { sessionId: t.sessionId, userId: t.owner.id, lorebookId: null, closedSceneIds: [] })
		const pushes = rec.pushes()
		for (const p of pushes) expect(JSON.stringify(p.payload)).not.toContain("scenedLanes")
		for (const who of ["owner", "guest", "member"] as const) {
			const mine = pushes.filter((p) => p.to === who)
			const of = (event: string) => mine.filter((p) => p.event === event).map((p) => p.payload)
			expect(of("scenes:list").length, `${who} list pushes`).toBeGreaterThan(0)
			expect(of("scenes:scenedMessageIds").length, `${who} scened pushes`).toBeGreaterThan(0)
			const want = [...MAY[who]].sort()
			for (const p of of("scenes:list")) expect(channelsIn(p)).toEqual(want)
			for (const p of of("scenes:scenedMessageIds")) expect(p.scenedMessageIds).toEqual(expectedScened(t, who))
			if (who !== "owner") expect(of("scenes:cues").length, `${who} cue pushes`).toBeGreaterThan(0)
			for (const p of of("scenes:cues")) expect(channelsIn(p)).toEqual(want)
			expectNothingOfHidden(t, who, mine.map((p) => p.payload))
		}
	})
})

/** The SQL text of every statement `db` sends while `work` runs. */
async function statementsOf(work: () => Promise<void>): Promise<string[]> {
	const client = (db as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client
	const original = client.query
	const bound = original.bind(client)
	const seen: string[] = []
	client.query = (...args: unknown[]) => {
		const q = args[0]
		seen.push(typeof q === "string" ? q : String((q as { text?: unknown } | null)?.text ?? q))
		return bound(...args)
	}
	try {
		await work()
	} finally {
		client.query = original
	}
	return seen
}

describe("a session whose scenes are all on main", () => {
	it("reads no lane for a guest and returns the same payloads as before", async () => {
		const t = await table(true)
		const h = await import("$lib/server/sockets/scenes")
		const rec = recordingIo(t.sessionId, t.people)
		let list: any, cues: any, scened: any, open: any
		const sql = await statementsOf(async () => {
			list = await reply(h.sceneListHandler, t, "guest")
			cues = await reply(h.sceneCuesHandler, t, "guest")
			scened = await reply(h.scenedMessageIdsHandler, t, "guest")
			open = await reply(h.sceneOpenScenesHandler, t, "guest")
			await h.pushSceneList(rec.io, { sessionId: t.sessionId, userId: t.owner.id })
			await (await import("$lib/server/scenes/boundaryWatcher")).pushSceneCues(rec.io, t.sessionId)
			await h.afterBoundaryPlaced(rec.io, { sessionId: t.sessionId, userId: t.owner.id, lorebookId: null, closedSceneIds: [] })
		})
		expect(sql.filter((s) => /channel_lanes/i.test(s))).toEqual([])
		expect(channelsIn(list)).toEqual(["main"])
		expect(channelsIn(cues)).toEqual(["main"])
		expect(channelsIn(open)).toEqual(["main"])
		expect(scened.scenedMessageIds).toEqual([t.firstLine.main, t.laterLine.main].sort((a, b) => a - b))
		const ownerList = await reply(h.sceneListHandler, t, "owner")
		expect(list.sceneList.map((s: any) => s.id)).toEqual(ownerList.sceneList.map((s: any) => s.id))
		for (const p of rec.pushes()) expect(JSON.stringify(p.payload)).not.toContain("scenedLanes")
	})
})

describe("a book's scene list, read by someone who reads the book", () => {
	it("holds no scene from a channel its reader cannot read; the owner gets all", async () => {
		const t = await table()
		await db.insert(schema.lorebookShares).values([
			{ lorebookId: t.bookId, userId: t.guest.id },
			{ lorebookId: t.bookId, userId: t.member.id }
		])
		const h = await import("$lib/server/sockets/scenes")
		const byBook = async (who: Who) =>
			norm(await h.sceneListByLorebookHandler.handler(fakeSocket(userOf(t, who)), { lorebookId: t.bookId } as any, () => {}))
		for (const who of ["owner", "guest", "member"] as const) {
			const res = await byBook(who)
			expect(channelsIn(res), `${who} book list`).toEqual([...MAY[who]].sort())
			expectNothingOfHidden(t, who, [res])
		}
		// A member on another personal lane gets their own lane's scene, not the first member's.
		await db.insert(schema.lorebookShares).values({ lorebookId: t.bookId, userId: t.other.id })
		const otherRes = norm(
			await h.sceneListByLorebookHandler.handler(fakeSocket(t.other.id), { lorebookId: t.bookId } as any, () => {})
		)
		expect(channelsIn(otherRes)).toEqual(["main", "parley:3", "side"])
		expect(JSON.stringify(otherRes)).not.toContain(t.names["parley:2"])
	})

	it("asks for a lane view only for a session with a scene off main", async () => {
		const t = await table(true)
		await db.insert(schema.lorebookShares).values({ lorebookId: t.bookId, userId: t.guest.id })
		const h = await import("$lib/server/sockets/scenes")
		const sql = await statementsOf(async () => {
			await h.sceneListByLorebookHandler.handler(fakeSocket(t.guest.id), { lorebookId: t.bookId } as any, () => {})
		})
		expect(sql.filter((s) => /channel_lanes/i.test(s))).toEqual([])
	})
})

describe("a scene push with a recipients memo", () => {
	it("still cuts per person: the guest gets the cut payload and never the scenedLanes key", async () => {
		const t = await table()
		const rec = recordingIo(t.sessionId, t.people)
		const { broadcastToSessionUsers } = await import("$lib/server/sockets/utils/broadcastHelpers")
		const payload = {
			sessionId: t.sessionId,
			scenedMessageIds: expectedScened(t, "owner"),
			scenedLanes: { sanctum: [t.firstLine.sanctum, t.laterLine.sanctum] }
		}
		const memo = { value: null }
		await broadcastToSessionUsers(rec.io, t.sessionId, "scenes:scenedMessageIds", payload, { recipients: memo })
		await broadcastToSessionUsers(rec.io, t.sessionId, "scenes:scenedMessageIds", payload, { recipients: memo })
		const guest = rec.pushes().filter((p) => p.to === "guest")
		expect(guest.length).toBe(2)
		for (const p of guest) {
			expect(JSON.stringify(p.payload)).not.toContain("scenedLanes")
			expect(p.payload.scenedMessageIds).not.toContain(t.firstLine.sanctum)
		}
	})
})

describe("the narrowing itself", () => {
	it("returns the very same object when nothing is removed", async () => {
		const { scenePayloadFor } = await import("$lib/server/channels/lanePush")
		const payload = { sessionId: 1, sceneList: [{ id: 1, channel: "main" }] }
		expect(scenePayloadFor(null, "scenes:list", payload)).toBe(payload)
		const scened = { sessionId: 1, scenedMessageIds: [1, 2] }
		expect(scenePayloadFor(null, "scenes:scenedMessageIds", scened)).toBe(scened)
	})
})

/** Every row a scene verb could change. */
async function stateOf(): Promise<string> {
	return JSON.stringify([
		await db.select().from(schema.scenes).orderBy(asc(schema.scenes.id)),
		await db.select().from(schema.sceneCues).orderBy(asc(schema.sceneCues.id))
	])
}

/** Runs a handler as `who`: what it threw and every payload it emitted. */
async function attempt(handler: { handler: (...a: any[]) => any }, uid: number, params: unknown) {
	const emitted: any[] = []
	const pending: Promise<void>[] = []
	const emit = (event: string, data: any) => {
		pending.push(
			(async () => {
				emitted.push({ event, payload: norm(typeof data === "function" ? await data() : data) })
			})().catch(() => {})
		)
	}
	let error: string | null = null
	let result: unknown
	try {
		result = await handler.handler(fakeSocket(uid), params, emit)
	} catch (e) {
		error = e instanceof Error ? e.message : String(e)
	}
	await Promise.all(pending)
	return { error, text: JSON.stringify({ result, emitted, error }) }
}

describe("the scene verbs by id", () => {
	for (const who of ["guest", "member"] as const) {
		it(`${who}: every verb on a hidden scene or cue is refused, changes no row and says nothing of the scene`, async () => {
			const t = await table()
			const h = await import("$lib/server/sockets/scenes")
			const hidden = CHANNELS.filter((c) => !MAY[who].includes(c))
			expect(hidden).toContain("sanctum")
			const uid = userOf(t, who)
			const verbs = (c: Chan): Array<[string, { handler: (...a: any[]) => any }, unknown]> => [
				[
					"scenes:create",
					h.sceneCreateHandler,
					{ scene: { lorebookId: t.bookId, sessionId: t.sessionId, name: "x", selectedMessageIds: [t.firstLine[c]] } }
				],
				["scenes:update", h.sceneUpdateHandler, { scene: { id: t.sceneId[c], name: "renamed", summary: "stolen" } }],
				["scenes:delete", h.sceneDeleteHandler, { id: t.sceneId[c] }],
				["scenes:open", h.sceneOpenHandler, { sessionId: t.sessionId, channel: c, atMessageId: t.laterLine[c] }],
				["scenes:close", h.sceneCloseHandler, { sceneId: t.sceneId[c] }],
				["scenes:moveBoundary", h.sceneMoveBoundaryHandler, { sceneId: t.sceneId[c], openedAt: t.laterLine[c] }],
				["scenes:merge", h.sceneMergeHandler, { sceneId: t.sceneId[c] }],
				["scenes:decideCue", h.sceneDecideCueHandler, { cueId: t.cueId[c], accept: true }],
				["scenes:decideCue (dismiss)", h.sceneDecideCueHandler, { cueId: t.cueId[c], accept: false }],
				["scenes:process", h.sceneProcessHandler, { sceneId: t.sceneId[c] }],
				["scenes:processAll", h.sceneProcessAllHandler, { sessionId: t.sessionId, sceneIds: [t.sceneId[c]] }]
			]
			for (const c of hidden) {
				for (const [verb, handler, params] of verbs(c)) {
					const before = await stateOf()
					const out = await attempt(handler, uid, params)
					expect(out.error, `${who} ${verb} on ${c} is refused`).not.toBeNull()
					expect(await stateOf(), `${who} ${verb} on ${c} changes no row`).toBe(before)
					expect(out.text, `${who} ${verb} on ${c} leaks nothing`).not.toContain(t.names[c])
					for (const h2 of CHANNELS.filter((x) => x !== "main" && x !== "side"))
						expect(out.text, `${who} ${verb} on ${c} names no channel`).not.toContain(`"${h2}"`)
				}
			}
		})
	}
})
