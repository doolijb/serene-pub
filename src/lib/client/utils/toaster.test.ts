import { afterEach, describe, expect, test, vi } from "vitest"

const calls = vi.hoisted(() => [] as Array<{ data: any }>)

vi.mock("@skeletonlabs/skeleton-svelte", () => {
	const record = (data: any) => {
		calls.push({ data })
		return data.id ?? "toast:1"
	}
	const store = {
		attrs: {},
		subscribe: () => () => {},
		create: record,
		error: (data: any) => record({ ...data, type: "error" }),
		warning: (data: any) => record({ ...data, type: "warning" }),
		success: (data: any) => record({ ...data, type: "success" }),
		info: (data: any) => record({ ...data, type: "info" }),
		remove: () => {}
	}
	return { createToaster: () => store }
})

async function toasterAt(matches: boolean) {
	vi.stubGlobal("window", {
		matchMedia: () => ({ matches, addEventListener: () => {} })
	})
	vi.resetModules()
	return (await import("./toaster")).toaster
}

afterEach(() => {
	calls.length = 0
	vi.unstubAllGlobals()
})

describe("toaster error duration by width (WK8A)", () => {
	test("on a phone an error lasts as long as a success; the rest are unchanged", async () => {
		const toaster = await toasterAt(false)
		toaster.error({ title: "a" })
		toaster.create({ title: "b", type: "error" })
		toaster.warning({ title: "c" })
		toaster.success({ title: "d" })
		toaster.info({ title: "e" })
		expect(calls.map((c) => [c.data.type, c.data.duration])).toEqual([
			["error", 4000],
			["error", 4000],
			["warning", 8000],
			["success", 4000],
			["info", 4000]
		])
	})

	test("on a phone an explicit duration on an error is kept", async () => {
		const toaster = await toasterAt(false)
		toaster.error({ title: "kept", duration: 12000 })
		expect(calls[0]!.data.duration).toBe(12000)
	})

	test("at desk width an error stays 8s", async () => {
		const toaster = await toasterAt(true)
		toaster.error({ title: "a" })
		expect(calls[0]!.data.duration).toBe(8000)
	})
})
