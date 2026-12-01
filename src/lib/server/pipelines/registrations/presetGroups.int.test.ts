/**
 * 🚧 A preset's routine groups (lane rg-1e, RG1, RGN2): the wire read and
 * refused by name, the save and its read back, a routine placed in a routine
 * group the preset declares, a preset's change to a genre's routine group,
 * the door, a clone, and the preset editor's read.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { and, eq } from "drizzle-orm"
import { everyNTurns, routineGroup } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 })

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	const db = await createTestDb()
	return { db, getCryptoSecretKey: () => "preset-groups-test-secret" }
})

const STORY = "core:genre/story"
const SWEEP = "every-n-turns→story-sweep"

let db: TestDb
let dataDir: string
let ownerId: number

const admin = () => ({ user: { id: 1, isAdmin: true }, io: { to: () => ({ emit: () => {} }) } }) as any
const quiet = () => {}

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-preset-groups-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	db = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	await bootstrapPipelines(db as any)
	const { createTestUser } = await import("$lib/server/utils/testDb")
	ownerId = (await createTestUser(db, "preset-groups-owner")).id
})

afterAll(async () => {
	await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {})
})

async function makePreset(name: string): Promise<number> {
	const res: any = await (await import("$lib/server/sockets/sessionAdmin")).sessionPresetsCreate.handler(
		admin(),
		{ name, genreId: STORY } as any,
		quiet
	)
	expect(res.error, res.error).toBeUndefined()
	return res.preset.id as number
}

async function save(id: number, registrations: Record<string, unknown>) {
	return (await import("$lib/server/sockets/sessionAdmin")).sessionPresetsUpdate.handler(
		admin(),
		{ id, registrations } as any,
		quiet
	) as Promise<any>
}

async function sessionOn(presetId: number): Promise<number> {
	const [s] = await db
		.insert(schema.sessions)
		.values({ userId: ownerId, isGroup: false, name: `On ${presetId}`, genreId: STORY, presetId } as any)
		.returning()
	return s!.id
}

const groupRows = async (presetId: number) =>
	(await import("./groupRows")).groupRowsAt(db as any, { kind: "preset", presetId })

describe("the wire", () => {
	it("1 · normalize reads groups, changeGroups and group; refuses each malformed shape by name", async () => {
		const { normalizePresetChanges } = await import("./presetRows")
		const ok = normalizePresetChanges({
			groups: [{ key: "scenes", cadence: { id: "core:cadence/every-n-turns@1", options: { n: 4 } }, run: "parallel", ignored: 1 }],
			changeGroups: [{ key: "world", caps: { maxRunsInRow: 2 } }],
			change: [{ key: SWEEP, group: "scenes" }]
		} as any)
		expect(ok).toEqual({
			ok: true,
			statesGroups: true,
			changes: {
				change: [{ key: SWEEP, group: "scenes" }],
				groups: [{ key: "scenes", cadence: { id: "core:cadence/every-n-turns@1", options: { n: 4 } }, run: "parallel" }],
				changeGroups: [{ key: "world", caps: { maxRunsInRow: 2 } }]
			}
		})
		expect(normalizePresetChanges({ register: [] } as any)).toMatchObject({ ok: true, statesGroups: false })
		expect(normalizePresetChanges({ groups: [] } as any)).toMatchObject({ ok: true, statesGroups: true })
		expect(normalizePresetChanges({ groups: [{ key: "a" }] } as any)).toEqual({
			ok: false,
			error: "routine group 1 needs a key and a cadence."
		})
		expect(normalizePresetChanges({ groups: [{ key: "", cadence: { id: "x" } }] } as any)).toMatchObject({ ok: false })
		expect(normalizePresetChanges({ groups: [{ key: "a", cadence: { id: "x", options: 3 } }] } as any)).toMatchObject({ ok: false })
		expect(normalizePresetChanges({ changeGroups: [{}] } as any)).toEqual({
			ok: false,
			error: "routine group change 1 names no routine group key."
		})
		expect(normalizePresetChanges({ changeGroups: [{ key: "a", cadence: "every" }] } as any)).toMatchObject({ ok: false })
	})
})

describe("the save", () => {
	it("2 · groups are stored as admin rows, read back, kept by a save that states none, removed by groups: []", async () => {
		const id = await makePreset("Saves groups")
		const { presetChangesOfPreset } = await import("./presetRows")
		const cadence = { id: everyNTurns({ n: 4 }).id, options: { n: 4 } }
		const res = await save(id, {
			groups: [{ key: "scenes", cadence, label: "Scenes" }],
			changeGroups: [{ key: "ghost", allowStacking: true }]
		})
		expect(res.error, res.error).toBeUndefined()
		expect((await groupRows(id)).map((r) => [r.key, r.isChange, r.origin])).toEqual([
			["scenes", false, "admin"],
			["ghost", true, "admin"]
		])
		const read = await presetChangesOfPreset(db as any, id)
		expect(read.groups).toEqual([{ key: "scenes", cadence, label: "Scenes" }])
		expect(read.changeGroups).toEqual([{ key: "ghost", allowStacking: true }])

		const kept = await save(id, { register: [] })
		expect(kept.error, kept.error).toBeUndefined()
		expect(await groupRows(id)).toHaveLength(2)

		const cleared = await save(id, { groups: [], changeGroups: [] })
		expect(cleared.error, cleared.error).toBeUndefined()
		expect(await groupRows(id)).toHaveLength(0)
	})

	it("5 · the door: a routine naming an unknown routine group is refused in a sentence; an empty routine group saves", async () => {
		const id = await makePreset("Door")
		const refused = await save(id, { change: [{ key: SWEEP, group: "nowhere" }] })
		expect(refused.error).toMatch(/routine group 'nowhere'.*not declared/)
		expect(await groupRows(id)).toHaveLength(0)
		const empty = await save(id, { groups: [{ key: "idle", cadence: { id: everyNTurns({ n: 2 }).id, options: { n: 2 } } }] })
		expect(empty.error, empty.error).toBeUndefined()
		expect((await groupRows(id)).map((r) => r.key)).toEqual(["idle"])
		const bad = await save(id, { groups: [{ key: "Bad Key", cadence: { id: everyNTurns({ n: 2 }).id, options: { n: 2 } } }] })
		expect(bad.error).toMatch(/routine group 'Bad Key'/)
	})
})

describe("what a session on the preset runs", () => {
	it("3 · a preset declares a routine group and places a genre routine in it", async () => {
		const id = await makePreset("Places")
		const cadence = { id: everyNTurns({ n: 7 }).id, options: { n: 7 } }
		const res = await save(id, { groups: [{ key: "scenes", cadence }], change: [{ key: SWEEP, group: "scenes" }] })
		expect(res.error, res.error).toBeUndefined()
		const sessionId = await sessionOn(id)
		const { effectiveRegistrations, sessionRoutineGroups } = await import("./resolve")
		const regs = await effectiveRegistrations(db as any, sessionId)
		expect(regs!.effective.find((r) => r.key === SWEEP)).toMatchObject({ key: SWEEP, group: "scenes" })
		const groups = await sessionRoutineGroups(db as any, sessionId)
		expect(groups!.groups.find((g) => g.key === "scenes")).toMatchObject({ origin: "preset", cadence: { id: cadence.id, options: { n: 7 } } })
	})

	it("4 · changeGroups changes a genre-level routine group's cadence options, caps and run", async () => {
		const { upsertGroupRow, rowOfGroupDecl } = await import("./groupRows")
		const world = routineGroup(everyNTurns({ n: 5 }), { key: "genre-world", caps: { maxRunsInRow: 9 }, run: "sequential" })
		await upsertGroupRow(db as any, rowOfGroupDecl(world, { kind: "genre", genreId: STORY }, "genre"))
		try {
			const id = await makePreset("Changes a genre group")
			const res = await save(id, {
				changeGroups: [
					{
						key: "genre-world",
						cadence: { id: everyNTurns({ n: 1 }).id, options: { n: 2 } },
						caps: { maxRunsInRow: 1 },
						run: "parallel"
					}
				]
			})
			expect(res.error, res.error).toBeUndefined()
			const sessionId = await sessionOn(id)
			const { sessionRoutineGroups } = await import("./resolve")
			const g = (await sessionRoutineGroups(db as any, sessionId))!.groups.find((x) => x.key === "genre-world")!
			expect(g).toMatchObject({ origin: "genre", cadence: { options: { n: 2 } }, caps: { maxRunsInRow: 1 }, run: "parallel" })
			expect(g.changedBy).toContain("preset")
			const other = await sessionOn(await makePreset("Plain"))
			const plain = (await sessionRoutineGroups(db as any, other))!.groups.find((x) => x.key === "genre-world")!
			expect(plain).toMatchObject({ cadence: { options: { n: 5 } }, caps: { maxRunsInRow: 9 }, run: "sequential" })
		} finally {
			await db
				.delete(schema.routineGroups)
				.where(and(eq(schema.routineGroups.scopeKind, "genre"), eq(schema.routineGroups.key, "genre-world")))
			;(await import("./resolve")).invalidateRegistrations()
		}
	})
})

describe("a clone", () => {
	it("6 · sessionPresets:create with fromPresetId copies the routine groups once, as admin rows", async () => {
		const from = await makePreset("Clone source")
		const cadence = { id: everyNTurns({ n: 3 }).id, options: { n: 3 } }
		expect((await save(from, { groups: [{ key: "scenes", cadence }], changeGroups: [{ key: "x", run: "parallel" }] })).error).toBeUndefined()
		const res: any = await (await import("$lib/server/sockets/sessionAdmin")).sessionPresetsCreate.handler(
			admin(),
			{ name: "Clone", genreId: STORY, fromPresetId: from } as any,
			quiet
		)
		expect(res.error, res.error).toBeUndefined()
		const rows = await groupRows(res.preset.id)
		expect(rows.map((r) => [r.key, r.isChange, r.origin])).toEqual([
			["scenes", false, "admin"],
			["x", true, "admin"]
		])
		expect(res.preset.registrations.groups).toEqual([{ key: "scenes", cadence }])
	})
})

describe("a shipped preset", () => {
	it("7 · refuses a routine group save in a sentence and writes no row", async () => {
		const id = await makePreset("Shipped fixture")
		await db.update(schema.sessionPresets).set({ isImmutable: true } as any).where(eq(schema.sessionPresets.id, id))
		const cadence = { id: everyNTurns({ n: 3 }).id, options: { n: 3 } }
		const res = await save(id, { groups: [{ key: "scenes", cadence }], changeGroups: [{ key: "x", run: "parallel" }] })
		expect(res.error).toBe("Shipped presets stay as shipped — duplicate one to change what it registers.")
		expect(await groupRows(id)).toEqual([])
	})
})

describe("the preset editor's read", () => {
	it("8 · carries groups with their origin, the genre's alone, and a member's group", async () => {
		const id = await makePreset("Editor read")
		const cadence = { id: everyNTurns({ n: 6 }).id, options: { n: 6 } }
		expect((await save(id, { groups: [{ key: "scenes", cadence, label: "Scenes" }], change: [{ key: SWEEP, group: "scenes" }] })).error).toBeUndefined()
		const { presetEditorView } = await import("$lib/server/sessions/presetEditor")
		const view = (await presetEditorView(db as any, id))!
		expect(view.groups!.find((g) => g.key === "scenes")).toMatchObject({ label: "Scenes", origin: "preset", cadence })
		expect(view.defaultGroups!.map((g) => g.key)).not.toContain("scenes")
		expect(view.effective!.find((r) => r.key === SWEEP)).toMatchObject({ group: "scenes" })
		expect(view.defaults!.find((r) => r.key === SWEEP)!.group).toBeUndefined()
	})
})
