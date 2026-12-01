/** `inspect-run` opens the run that wrote a line — for admins only. */
import { beforeEach, describe, expect, test, vi } from "vitest"
import { WIDGET_REQUEST_ASKERS } from "@serene-pub/sdk"
import { lineFailure } from "$lib/client/components/pipelines/inspector/lineFailure.svelte"
import { answerInspectRun } from "./inspectRun"
import { guardWidgetRequests } from "./askers"
import type { WidgetRequestHandler } from "$lib/shared/widgets/context"

// The open session's rows are not seeded: `storedFailureOf` is answered here.
const stored = vi.hoisted(() => new Map<number, { name?: string; detail?: string }>())
vi.mock("$lib/client/components/pipelines/inspector/lineFailure.svelte", async (orig) => ({
	...(await orig<typeof import("$lib/client/components/pipelines/inspector/lineFailure.svelte")>()),
	storedFailureOf: (id: number) => stored.get(id) ?? null
}))

beforeEach(() => {
	stored.clear()
	lineFailure.clear()
})

function page(isAdmin = true) {
	const opened: string[] = []
	const looked: number[] = []
	return {
		opened,
		looked,
		deps: {
			isAdmin,
			runOfMessage: async (id: number) => (looked.push(id), id === 1 ? "run-1" : null),
			openRun: (runId: string) => opened.push(runId)
		}
	}
}

describe("answerInspectRun", () => {
	test("opens the run recorded as writing the line", async () => {
		const { opened, deps } = page()
		await answerInspectRun({ messageId: 1 }, deps)
		expect(opened).toEqual(["run-1"])
	})

	test("🚧 opens one run by its id (While you were away, lane 7), looking nothing up", async () => {
		const { opened, looked, deps } = page()
		await answerInspectRun({ runId: "run-9" }, deps)
		expect(opened).toEqual(["run-9"])
		expect(looked).toEqual([])
		const viewer = page(false)
		await expect(answerInspectRun({ runId: "run-9" }, viewer.deps)).rejects.toThrow("runs are for admins")
		expect(viewer.opened).toEqual([])
	})

	test("refuses a viewer who is not an admin, in words, before looking anything up", async () => {
		const { opened, looked, deps } = page(false)
		await expect(answerInspectRun({ messageId: 1 }, deps)).rejects.toThrow("runs are for admins")
		expect(looked).toEqual([])
		expect(opened).toEqual([])
	})

	test("refuses a line no run wrote, in words", async () => {
		const { opened, deps } = page()
		await expect(answerInspectRun({ messageId: 2 }, deps)).rejects.toThrow(
			"no run is recorded as writing that message"
		)
		expect(opened).toEqual([])
	})

	test("a failed line's stored failure is shown with its run", async () => {
		stored.set(1, { name: "Local", detail: "boom" })
		const { opened, deps } = page()
		await answerInspectRun({ messageId: 1 }, deps)
		expect(opened).toEqual(["run-1"])
		expect(lineFailure.current).toEqual({ runId: "run-1", connection: { name: "Local", detail: "boom" } })
	})

	test("a run with nothing stored clears a stale failure", async () => {
		lineFailure.show({ runId: "old", connection: { name: "x" } })
		const { deps } = page()
		await answerInspectRun({ messageId: 1 }, deps)
		expect(lineFailure.current).toBeNull()
	})

	test("no run but a stored failure shows it alone, without throwing", async () => {
		stored.set(2, { detail: "boom" })
		const { opened, deps } = page()
		await answerInspectRun({ messageId: 2 }, deps)
		expect(opened).toEqual([])
		expect(lineFailure.current).toEqual({ runId: null, connection: { detail: "boom" } })
	})

	test("a non-admin is refused before anything is read, and nothing is shown", async () => {
		stored.set(2, { detail: "boom" })
		const { looked, deps } = page(false)
		await expect(answerInspectRun({ messageId: 2 }, deps)).rejects.toThrow("runs are for admins")
		expect(looked).toEqual([])
		expect(lineFailure.current).toBeNull()
	})

	test("opening a run by id clears a shown failure", async () => {
		lineFailure.show({ runId: null, connection: { name: "x" } })
		const { deps } = page()
		await answerInspectRun({ runId: "run-9" }, deps)
		expect(lineFailure.current).toBeNull()
	})

	test("anyone may ask: a plugin's widget passes the askers guard", async () => {
		expect(WIDGET_REQUEST_ASKERS["inspect-run"]).toBe("any")
		const { opened, deps } = page()
		const ask = guardWidgetRequests((async (_k: string, p: unknown) => answerInspectRun(p, deps)) as WidgetRequestHandler)
		await ask("inspect-run", { messageId: 1 }, { widgetId: "acme:x", owner: "acme" })
		expect(opened).toEqual(["run-1"])
	})
})
