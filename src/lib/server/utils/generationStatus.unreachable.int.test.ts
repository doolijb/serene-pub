/**
 * A reply that fails because the model server cannot be reached says so in
 * plain words, and no text of the service's own reaches anyone's message body:
 * everyone who is not an administrator reads the member sentence, an
 * administrator reads the one that points at Admin › Connections, on the
 * broadcast and on every reload.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db }
})

vi.mock("$lib/server/sockets/utils/userPush", () => ({ pushToUser: vi.fn() }))

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-genstatus-unreachable-int-test-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	const dbModule = await import("$lib/server/db")
	testDb = dbModule.db as unknown as TestDb
}, 60_000)

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true })
})

async function makeUser(username: string, isAdmin = false) {
	const { createTestUser } = await import("$lib/server/utils/testDb")
	const user = await createTestUser(testDb, username)
	if (isAdmin)
		await testDb
			.update(schema.users)
			.set({ isAdmin: true })
			.where(eq(schema.users.id, user.id))
	return user
}

/** An io that records what each user room received; see the redaction test. */
function makeIoSpy(adminIds: readonly number[] = []) {
	const received: Record<string, any[]> = {}
	const watcher = (id: string) => ({
		id,
		user: {
			id: Number(id.slice("user_".length)),
			isAdmin: adminIds.includes(Number(id.slice("user_".length)))
		},
		interest: new Set(["sessionMessage"])
	})
	const io = {
		to: (room: string) => ({
			emit: (_event: string, data: any) => {
				received[room] = received[room] ?? []
				received[room].push(data)
			}
		}),
		sockets: {
			adapter: {
				rooms: {
					get: (room: string) =>
						room.startsWith("user_") ? new Set([room]) : undefined
				}
			},
			sockets: {
				get: (id: string) => watcher(id),
				values: () => [watcher("user_0")]
			}
		}
	}
	return { io, received }
}

async function scenario(tag: string) {
	const owner = await makeUser(`${tag}-owner`)
	const guest = await makeUser(`${tag}-guest`)
	const admin = await makeUser(`${tag}-admin`, true)
	const [session] = await testDb
		.insert(schema.sessions)
		.values({ userId: owner.id, isGroup: true })
		.returning()
	await testDb.insert(schema.sessionGuests).values([
		{ sessionId: session.id, userId: guest.id, isPlayer: true },
		{ sessionId: session.id, userId: admin.id, isPlayer: true }
	])
	const [message] = await testDb
		.insert(schema.sessionMessages)
		.values({
			sessionId: session.id,
			role: "assistant",
			isGenerating: true,
			content: ""
		})
		.returning()
	return { owner, guest, admin, session, message }
}

const refused = () =>
	new TypeError("fetch failed", {
		cause: Object.assign(
			new Error("connect ECONNREFUSED 127.0.0.1:11434"),
			{
				code: "ECONNREFUSED"
			}
		)
	})

describe("an unreachable model server", () => {
	test("is said in plain words per reader, on the broadcast and on every reload, with no service text", async () => {
		const {
			persistGenerationErrorRow,
			UNREACHABLE_ADMIN_MESSAGE,
			UNREACHABLE_MEMBER_MESSAGE
		} = await import("./generationStatus")
		const { withEmbeddingStateFor } = await import(
			"$lib/server/messages/debugMeta"
		)
		const { owner, guest, admin, session, message } =
			await scenario("unreachable")
		const { io, received } = makeIoSpy([admin.id])
		await persistGenerationErrorRow(io, session.id, message.id, refused())

		const sent = (id: number) => received[`user_${id}`]?.[0]
		expect(sent(admin.id).sessionMessage.error.message).toBe(
			UNREACHABLE_ADMIN_MESSAGE
		)
		for (const id of [owner.id, guest.id])
			expect(sent(id).sessionMessage.error.message).toBe(
				UNREACHABLE_MEMBER_MESSAGE
			)
		const forbidden = [
			"fetch failed",
			"ECONNREFUSED",
			"11434",
			'"connection"'
		]
		for (const id of [owner.id, guest.id, admin.id])
			for (const text of forbidden)
				expect(JSON.stringify(sent(id))).not.toContain(text)
		// The administrator's wording is the administrator's alone.
		for (const id of [owner.id, guest.id]) {
			expect(JSON.stringify(sent(id))).not.toContain("Admin › Connections")
			expect(sent(id).sessionMessage.error).not.toHaveProperty("plainMessage")
		}

		const [stored] = await testDb
			.select()
			.from(schema.sessionMessages)
			.where(eq(schema.sessionMessages.id, message.id))
		for (const text of forbidden)
			expect(JSON.stringify(stored.error)).not.toContain(text)
		expect(stored.error).not.toHaveProperty("code")

		const served = { sessionMessage: stored }
		expect(
			(await withEmbeddingStateFor(served, { isAdmin: true }))
				.sessionMessage.error?.message
		).toBe(UNREACHABLE_ADMIN_MESSAGE)
		expect(
			(await withEmbeddingStateFor(served, { isAdmin: false }))
				.sessionMessage.error?.message
		).toBe(UNREACHABLE_MEMBER_MESSAGE)
		const reloaded = JSON.stringify(
			await withEmbeddingStateFor(served, { isAdmin: false })
		)
		expect(reloaded).not.toContain("Admin › Connections")
		expect(reloaded).not.toContain("plainMessage")
	})

	test("a bare `fetch failed` is unreachable too", async () => {
		const { persistGenerationErrorRow, UNREACHABLE_MEMBER_MESSAGE } =
			await import("./generationStatus")
		const { owner, session, message } = await scenario("bare")
		const { io, received } = makeIoSpy()
		await persistGenerationErrorRow(
			io,
			session.id,
			message.id,
			new TypeError("fetch failed")
		)
		expect(
			received[`user_${owner.id}`][0].sessionMessage.error.message
		).toBe(UNREACHABLE_MEMBER_MESSAGE)
	})

	test("a reset after the server answered keeps the opaque sentence and the administrator's detail", async () => {
		const { persistGenerationErrorRow, UNREACHABLE_SENTENCE } =
			await import("./generationStatus")
		const { owner, admin, session, message } = await scenario("reset")
		const { io, received } = makeIoSpy([admin.id])
		await persistGenerationErrorRow(
			io,
			session.id,
			message.id,
			new TypeError("fetch failed", {
				cause: Object.assign(new Error("read ECONNRESET"), {
					code: "ECONNRESET"
				})
			})
		)
		const ownerError = received[`user_${owner.id}`][0].sessionMessage.error
		expect(ownerError.message).toBe(
			"Generation failed — the service reported an error. An administrator can see the details."
		)
		expect(ownerError.message).not.toContain(UNREACHABLE_SENTENCE)
		expect(
			received[`user_${admin.id}`][0].sessionMessage.error.connection
				.detail
		).toContain("fetch failed")
	})

	test("a ComposedError is unaffected", async () => {
		const { persistGenerationErrorRow, UNREACHABLE_SENTENCE } =
			await import("./generationStatus")
		const { ComposedError } = await import(
			"$lib/server/connections/visibility"
		)
		const { plainReplyFailure } = await import(
			"$lib/server/pipelines/runtime/haltExplanation"
		)
		const { owner, admin, session, message } = await scenario("composed")
		const { io, received } = makeIoSpy([admin.id])
		await persistGenerationErrorRow(
			io,
			session.id,
			message.id,
			new ComposedError("fetch failed", { id: 3, name: "Local" })
		)
		const ownerError = received[`user_${owner.id}`][0].sessionMessage.error
		expect(ownerError.message).toBe(plainReplyFailure())
		expect(ownerError.message).not.toContain(UNREACHABLE_SENTENCE)
		expect(
			received[`user_${admin.id}`][0].sessionMessage.error.connection.name
		).toBe("Local")
	})

	test("the reply-failed notification carries the text its presser may read", async () => {
		const {
			persistGenerationErrorRow,
			UNREACHABLE_ADMIN_MESSAGE,
			UNREACHABLE_MEMBER_MESSAGE
		} = await import("./generationStatus")
		const { owner, admin, session, message } = await scenario("notify")
		await persistGenerationErrorRow(
			null,
			session.id,
			message.id,
			refused(),
			{
				userId: admin.id
			}
		)
		const [second] = await testDb
			.insert(schema.sessionMessages)
			.values({
				sessionId: session.id,
				role: "assistant",
				isGenerating: true,
				content: ""
			})
			.returning()
		await persistGenerationErrorRow(
			null,
			session.id,
			second.id,
			refused(),
			{
				userId: owner.id
			}
		)
		const errorOf = async (userId: number) =>
			(
				await testDb
					.select()
					.from(schema.notifications)
					.where(eq(schema.notifications.userId, userId))
			)[0]?.vars as { error: string } | undefined
		expect((await errorOf(admin.id))?.error).toBe(UNREACHABLE_ADMIN_MESSAGE)
		expect((await errorOf(owner.id))?.error).toBe(
			UNREACHABLE_MEMBER_MESSAGE
		)
	})
})

describe("isUnreachableError", () => {
	test("each rule", async () => {
		const { isUnreachableError } = await import("./generationStatus")
		const coded = (message: string, code: string, cause?: unknown) =>
			Object.assign(new Error(message, { cause }), { code })

		for (const code of [
			"ECONNREFUSED",
			"ENOTFOUND",
			"EHOSTUNREACH",
			"ENETUNREACH",
			"EAI_AGAIN",
			"UND_ERR_CONNECT_TIMEOUT"
		])
			expect(isUnreachableError(coded("x", code))).toBe(true)
		// A code on the cause chain counts, to four levels and no deeper.
		expect(
			isUnreachableError(
				new Error("a", {
					cause: new Error("b", { cause: coded("c", "ENOTFOUND") })
				})
			)
		).toBe(true)
		const deep = new Error("1", {
			cause: new Error("2", {
				cause: new Error("3", {
					cause: new Error("4", { cause: coded("5", "ECONNREFUSED") })
				})
			})
		})
		expect(isUnreachableError(deep)).toBe(false)
		// Another network code: the server was reached, then dropped.
		expect(isUnreachableError(coded("read ECONNRESET", "ECONNRESET"))).toBe(
			false
		)
		expect(isUnreachableError(coded("x", "UND_ERR_SOCKET"))).toBe(false)
		expect(
			isUnreachableError(
				new TypeError("fetch failed", {
					cause: coded("socket", "UND_ERR_SOCKET")
				})
			)
		).toBe(false)
		// An unreachable code beats another code.
		expect(
			isUnreachableError(
				coded("x", "ECONNRESET", coded("y", "ECONNREFUSED"))
			)
		).toBe(true)
		// With no code: the message.
		expect(isUnreachableError(new TypeError("fetch failed"))).toBe(true)
		expect(isUnreachableError(new Error("  Fetch Failed "))).toBe(true)
		expect(
			isUnreachableError(new Error("connect ECONNREFUSED 1.2.3.4:5"))
		).toBe(true)
		expect(
			isUnreachableError(new Error("getaddrinfo ENOTFOUND host"))
		).toBe(true)
		expect(isUnreachableError(new Error("the fetch failed badly"))).toBe(
			false
		)
		expect(isUnreachableError(new Error("boom"))).toBe(false)
		// Never throws.
		expect(isUnreachableError(null)).toBe(false)
		expect(isUnreachableError(undefined)).toBe(false)
		expect(isUnreachableError("fetch failed")).toBe(false)
		expect(isUnreachableError(42)).toBe(false)
		const hostile = {
			get cause(): unknown {
				throw new Error("no")
			}
		}
		expect(isUnreachableError(hostile)).toBe(false)
	})
})
