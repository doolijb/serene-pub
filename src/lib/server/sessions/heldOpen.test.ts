/**
 * `acceptPlayingReport` (RGN10, RGN11): which `sessions:playing` reports are
 * kept. Pure: fake sockets, fake time, no database.
 */
import { afterEach, describe, expect, it, vi } from "vitest"
import { acceptPlayingReport, PLAYING_PROP, installHeldOpen, sessionHeldOpen } from "./heldOpen"

const KEY = (id: number) => `sessions:attendance#${id}`
const mayAlways = async () => true
const mayNever = async () => false

const socketWith = (keys: string[], userId = 1) =>
	({ id: "s", user: { id: userId }, interest: new Set(keys), emit: vi.fn() }) as any

const reportsOf = (socket: any): Map<number, { visible: boolean; actedAt: number | null }> | undefined =>
	socket[PLAYING_PROP]?.reports

afterEach(() => {
	vi.restoreAllMocks()
	installHeldOpen(null)
})

describe("acceptPlayingReport", () => {
	it("keeps a well-formed report from a holder who may open the session, and never emits", async () => {
		const socket = socketWith([KEY(5)])
		await acceptPlayingReport(socket, { sessionId: 5, visible: true, acted: true }, mayAlways)
		const r = reportsOf(socket)!.get(5)!
		expect(r.visible).toBe(true)
		expect(r.actedAt).not.toBeNull()
		expect(socket.emit).not.toHaveBeenCalled()
	})

	it.each([
		["not an object", "x"],
		["null", null],
		["a missing field", { sessionId: 5, visible: true }],
		["a string visible", { sessionId: 5, visible: "true", acted: true }],
		["a string acted", { sessionId: 5, visible: true, acted: 1 }],
		["a string id", { sessionId: "5", visible: true, acted: true }],
		["a negative id", { sessionId: -5, visible: true, acted: true }],
		["a zero id", { sessionId: 0, visible: true, acted: true }],
		["a fractional id", { sessionId: 5.5, visible: true, acted: true }]
	])("ignores %s", async (_name, raw) => {
		const socket = socketWith([KEY(5), KEY(-5), KEY(0)])
		await expect(acceptPlayingReport(socket, raw, mayAlways)).resolves.toBeUndefined()
		expect(reportsOf(socket)?.size ?? 0).toBe(0)
		expect(socket.emit).not.toHaveBeenCalled()
	})

	it("ignores a socket that does not hold the session's key", async () => {
		const socket = socketWith([KEY(6)])
		await acceptPlayingReport(socket, { sessionId: 5, visible: true, acted: true }, mayAlways)
		expect(reportsOf(socket)?.size ?? 0).toBe(0)
	})

	it("ignores a user who may not open the session", async () => {
		const socket = socketWith([KEY(5)])
		await acceptPlayingReport(socket, { sessionId: 5, visible: true, acted: true }, mayNever)
		expect(reportsOf(socket)?.size ?? 0).toBe(0)
	})

	it("ignores a second report within 10 seconds and takes one after", async () => {
		const real = Date.now.bind(Date)
		let offset = 0
		vi.spyOn(Date, "now").mockImplementation(() => real() + offset)
		const socket = socketWith([KEY(5)])
		await acceptPlayingReport(socket, { sessionId: 5, visible: true, acted: true }, mayAlways)
		offset = 9_000
		await acceptPlayingReport(socket, { sessionId: 5, visible: false, acted: false }, mayAlways)
		expect(reportsOf(socket)!.get(5)!.visible).toBe(true)
		offset = 10_500
		await acceptPlayingReport(socket, { sessionId: 5, visible: false, acted: false }, mayAlways)
		const r = reportsOf(socket)!.get(5)!
		expect(r.visible).toBe(false)
		// Not acting keeps the earlier time of acting.
		expect(r.actedAt).not.toBeNull()
	})

	it("never throws when the verdict read fails", async () => {
		const socket = socketWith([KEY(5)])
		await expect(
			acceptPlayingReport(socket, { sessionId: 5, visible: true, acted: true }, async () => {
				throw new Error("db down")
			})
		).resolves.toBeUndefined()
		expect(reportsOf(socket)?.size ?? 0).toBe(0)
	})

	it("a report on the socket makes the session held open only while visible and recent", async () => {
		const socket = socketWith([KEY(5)])
		const io = { sockets: { adapter: { rooms: { get: () => undefined } }, sockets: { get: () => socket, values: () => [socket].values() } } }
		installHeldOpen({ io: io as never, mayOpen: async () => true })
		await acceptPlayingReport(socket, { sessionId: 5, visible: true, acted: true })
		expect(sessionHeldOpen(5)).toBe(true)
		const real = Date.now.bind(Date)
		vi.spyOn(Date, "now").mockImplementation(() => real() + 11 * 60_000)
		expect(sessionHeldOpen(5)).toBe(false)
	})
})
