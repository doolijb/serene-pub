/**
 * AdminChangelist › targets: every control in the table is at least 24px
 * tall and the rows keep their heights (36px header, 40px body rows): a
 * target is its content plus block padding, cancelled by an equal negative
 * block margin, so the cell's height is the content's alone.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false }))
vi.mock("$lib/client/admin/adminRouter.svelte", () => ({
	adminGoto: () => {},
	adminPage: { url: new URL("http://localhost/admin/pipelines") },
	adminRouter: { setQuery: () => {}, path: "/admin/pipelines" },
	interceptAdminLink: () => {}
}))

import AdminChangelist from "./AdminChangelist.svelte"

interface Row {
	id: string
	name: string
	kind: string
}
const rows: Row[] = [
	{ id: "a", name: "Alpha", kind: "one" },
	{ id: "b", name: "Beta", kind: "two" },
	{ id: "c", name: "Gamma", kind: "three" }
]

let app: ReturnType<typeof mount> | null = null

afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

async function render() {
	const host = document.createElement("div")
	document.body.append(host)
	app = mount(AdminChangelist, {
		target: host,
		props: {
			rows,
			rowKey: (r: unknown) => (r as Row).id,
			noun: { singular: "thing", plural: "things" },
			rowHref: (r: unknown) => `/admin/things/${(r as Row).id}`,
			syncQuery: false,
			columns: [
				{
					key: "name",
					label: "Name",
					primary: true,
					sortValue: (r: unknown) => (r as Row).name
				},
				{
					key: "kind",
					label: "Kind",
					sortValue: (r: unknown) => (r as Row).kind
				}
			]
		}
	})
	flushSync()
	await tick()
	return host
}

const classes = (els: Element[]) =>
	els.map((e) => e.getAttribute("class") ?? "")

const has = (el: Element, ...names: string[]) => {
	const l = (el.getAttribute("class") ?? "").split(/\s+/)
	return names.every((n) => l.includes(n))
}

describe("AdminChangelist targets", () => {
	test("sortable header: 16px line + 2 × 4px padding = 24px target, -8px margin, cell keeps py-2.5 (36px)", async () => {
		const host = await render()
		const buttons = [...host.querySelectorAll("thead button")]
		expect(buttons.length).toBe(2)
		expect(buttons.every((b) => has(b, "py-1", "-my-1"))).toBe(true)
		expect(buttons.some((b) => has(b, "min-h-6"))).toBe(false)
		const ths = [...host.querySelectorAll("thead th")]
		expect(ths.length).toBe(2)
		expect(ths.every((t) => has(t, "py-2.5"))).toBe(true)
	})

	test("body link: 20px line + 2 × 2px padding = 24px target, -4px margin, cell keeps py-2.5 (40px)", async () => {
		const host = await render()
		const links = [...host.querySelectorAll("tbody a")]
		expect(links.length).toBe(3)
		expect(
			links.every((a) => has(a, "inline-flex", "py-0.5", "-my-0.5"))
		).toBe(true)
		const tds = [...host.querySelectorAll("tbody td")]
		expect(tds.length).toBe(6)
		expect(tds.every((t) => has(t, "py-2.5"))).toBe(true)
	})

	test("stacked title: 21px line + 2 × 1.5px padding = 24px target, -3px margin", async () => {
		const host = await render()
		const links = [...host.querySelectorAll("ul a")]
		expect(links.length).toBe(3)
		expect(
			links.every((a) => has(a, "py-[1.5px]", "-my-[1.5px]"))
		).toBe(true)
		expect(links.some((a) => has(a, "min-h-6"))).toBe(false)
	})
})
