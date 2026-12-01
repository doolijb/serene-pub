import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
	beginStartupProgress,
	endStartupProgress,
	failStartupStep,
	failedStartupStep,
	finishStartupStep,
	isStartupInProgress,
	listStartupStep,
	markStartupFreshInstall,
	runningStartupStep,
	setStartupStepProgress,
	startStartupStep,
	startupProgress,
	startupStepLabel,
	whenStartupEnds
} from "./progress"

const KEY = Symbol.for("serene-pub.startup.progress")

function clear() {
	delete (globalThis as Record<symbol, unknown>)[KEY]
}

const keys = () => startupProgress()!.steps.map((s) => s.key)
const stateOf = (key: string) =>
	startupProgress()!.steps.find((s) => s.key === key)?.state

beforeEach(clear)
afterEach(clear)

describe("fresh install words and waiting", () => {
	test("update reads Setting up your pub only when the record says fresh", () => {
		beginStartupProgress()
		expect(startupStepLabel("update", startupProgress())).toBe(
			"Updating the database for this version"
		)
		markStartupFreshInstall()
		const record = startupProgress()
		expect(startupStepLabel("update", record)).toBe("Setting up your pub")
		expect(startupStepLabel("finish", record)).toBe("Getting things ready")
		startStartupStep("update")
		expect(runningStartupStep()!.label).toBe("Setting up your pub")
		beginStartupProgress()
		expect(startupProgress()!.freshInstall).toBe(false)
	})

	test("whenStartupEnds resolves at once with no attempt, and on the end of a running one", async () => {
		await whenStartupEnds()
		beginStartupProgress()
		let done = false
		void whenStartupEnds().then(() => {
			done = true
		})
		await Promise.resolve()
		expect(done).toBe(false)
		endStartupProgress("ok")
		await Promise.resolve()
		await Promise.resolve()
		expect(done).toBe(true)
	})
})

describe("the start-up progress record", () => {
	test("no record before the first start-up attempt", () => {
		expect(startupProgress()).toBeNull()
		expect(isStartupInProgress()).toBe(false)
		expect(runningStartupStep()).toBeNull()
		expect(failedStartupStep()).toBeNull()
	})

	test("beginStartupProgress lists finish", () => {
		beginStartupProgress()
		expect(startupProgress()).toMatchObject({
			phase: "running",
			outcome: null,
			endedAt: null
		})
		expect(keys()).toEqual(["finish"])
		expect(stateOf("finish")).toBe("pending")
		expect(isStartupInProgress()).toBe(true)
	})

	test("steps keep their order whatever order they are listed in", () => {
		beginStartupProgress()
		for (const key of [
			"old-data",
			"update",
			"lock",
			"backup",
			"engine"
		] as const)
			listStartupStep(key)
		expect(keys()).toEqual([
			"lock",
			"engine",
			"backup",
			"update",
			"old-data",
			"finish"
		])
	})

	test("a step never listed is absent, not skipped", () => {
		beginStartupProgress()
		listStartupStep("update")
		endStartupProgress("failed")
		expect(keys()).toEqual(["update", "finish"])
		expect(stateOf("lock")).toBeUndefined()
	})

	test("listing twice is a no-op", () => {
		beginStartupProgress()
		listStartupStep("update")
		listStartupStep("update")
		expect(keys()).toEqual(["update", "finish"])
	})

	test("startStartupStep lists an unknown step", () => {
		beginStartupProgress()
		startStartupStep("lock")
		expect(keys()).toEqual(["lock", "finish"])
		expect(stateOf("lock")).toBe("running")
		expect(startupProgress()!.steps[0].startedAt).not.toBeNull()
	})

	test("finish and fail act only on a running step", () => {
		beginStartupProgress()
		listStartupStep("update")
		finishStartupStep("update")
		failStartupStep("update")
		expect(stateOf("update")).toBe("pending")
		startStartupStep("update")
		finishStartupStep("update")
		expect(stateOf("update")).toBe("done")
		expect(startupProgress()!.steps[0].endedAt).not.toBeNull()
		failStartupStep("update")
		expect(stateOf("update")).toBe("done")
		startStartupStep("backup")
		failStartupStep("backup")
		expect(stateOf("backup")).toBe("failed")
		finishStartupStep("backup")
		expect(stateOf("backup")).toBe("failed")
	})

	test("a failed end fails the running step, skips the waiting ones", () => {
		beginStartupProgress()
		listStartupStep("engine")
		startStartupStep("update")
		finishStartupStep("update")
		startStartupStep("old-data")
		endStartupProgress("failed")
		expect(stateOf("engine")).toBe("skipped")
		expect(stateOf("update")).toBe("done")
		expect(stateOf("old-data")).toBe("failed")
		expect(stateOf("finish")).toBe("skipped")
		expect(failedStartupStep()).toBe("old-data")
		expect(startupProgress()).toMatchObject({
			phase: "ended",
			outcome: "failed"
		})
		expect(isStartupInProgress()).toBe(false)
	})

	test("an ok end leaves states alone and names no failed step", () => {
		beginStartupProgress()
		startStartupStep("finish")
		finishStartupStep("finish")
		endStartupProgress("ok")
		expect(startupProgress()).toMatchObject({
			phase: "ended",
			outcome: "ok"
		})
		expect(failedStartupStep()).toBeNull()
	})

	test("writers are no-ops after the start-up attempt ended", () => {
		beginStartupProgress()
		endStartupProgress("ok")
		const before = startupProgress()
		listStartupStep("update")
		startStartupStep("finish")
		finishStartupStep("finish")
		setStartupStepProgress("finish", 1, 2)
		endStartupProgress("failed")
		expect(startupProgress()).toEqual(before)
	})

	test("beginStartupProgress starts afresh", () => {
		beginStartupProgress()
		startStartupStep("engine")
		endStartupProgress("failed")
		expect(failedStartupStep()).toBe("engine")
		beginStartupProgress()
		expect(keys()).toEqual(["finish"])
		expect(startupProgress()).toMatchObject({
			phase: "running",
			outcome: null
		})
		expect(failedStartupStep()).toBeNull()
	})

	test("runningStartupStep gives index, count, label and progress", () => {
		beginStartupProgress()
		listStartupStep("update")
		startStartupStep("finish")
		setStartupStepProgress("finish", 2, 9)
		const step = runningStartupStep()!
		expect(step).toMatchObject({
			key: "finish",
			label: "Getting things ready",
			index: 2,
			count: 2,
			progress: { done: 2, total: 9 }
		})
		expect(step.startedAt).toBe(startupProgress()!.steps[1].startedAt)
		listStartupStep("lock")
		expect(runningStartupStep()).toMatchObject({ index: 3, count: 3 })
		finishStartupStep("finish")
		expect(runningStartupStep()).toBeNull()
	})

	test("progress is set on a running step only", () => {
		beginStartupProgress()
		setStartupStepProgress("finish", 1, 2)
		expect(startupProgress()!.steps[0].progress).toBeNull()
	})

	test("startupProgress returns a copy", () => {
		beginStartupProgress()
		startStartupStep("finish")
		setStartupStepProgress("finish", 1, 3)
		const copy = startupProgress()!
		copy.steps[0].state = "failed"
		copy.steps[0].progress!.done = 99
		copy.steps.push({
			key: "lock",
			state: "pending",
			startedAt: null,
			endedAt: null,
			progress: null
		})
		copy.phase = "ended"
		expect(startupProgress()).toMatchObject({ phase: "running" })
		expect(keys()).toEqual(["finish"])
		expect(stateOf("finish")).toBe("running")
		expect(startupProgress()!.steps[0].progress).toEqual({
			done: 1,
			total: 3
		})
	})

	test("survives a module reload", async () => {
		beginStartupProgress()
		startStartupStep("update")
		vi.resetModules()
		const again = await import("./progress")
		expect(again.startupProgress()?.steps.map((s) => s.key)).toEqual([
			"update",
			"finish"
		])
		expect(again.runningStartupStep()?.key).toBe("update")
	})
})
