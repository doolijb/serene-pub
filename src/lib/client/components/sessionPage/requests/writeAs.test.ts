/** `write-as` writes as another of the viewer's seats — core's widgets only. */
import { describe, expect, test } from "vitest"
import { WIDGET_REQUEST_ASKERS } from "@serene-pub/sdk"
import { answerWriteAs } from "./writeAs"
import { guardWidgetRequests } from "./askers"
import type { WidgetRequestHandler } from "$lib/shared/widgets/context"

describe("answerWriteAs", () => {
	test("passes the trimmed seat reference on; the page's own choice judges it", () => {
		const refs: string[] = []
		answerWriteAs({ seatRef: " player-seat:7 " }, { writeAs: (r) => refs.push(r) })
		expect(refs).toEqual(["player-seat:7"])
	})

	test("a missing, blank or non-string seatRef is refused", () => {
		const refs: string[] = []
		const deps = { writeAs: (r: string) => refs.push(r) }
		expect(() => answerWriteAs({}, deps)).toThrow()
		expect(() => answerWriteAs({ seatRef: "  " }, deps)).toThrow()
		expect(() => answerWriteAs({ seatRef: 4 }, deps)).toThrow()
		expect(() => answerWriteAs(undefined, deps)).toThrow()
		expect(refs).toEqual([])
	})

	test("core only: a plugin's widget is refused in words and no seat changes", async () => {
		expect(WIDGET_REQUEST_ASKERS["write-as"]).toBe("core")
		const refs: string[] = []
		const ask = guardWidgetRequests((async (_k: string, p: unknown) =>
			answerWriteAs(p, { writeAs: (r) => refs.push(r) })) as WidgetRequestHandler)
		await expect(ask("write-as", { seatRef: "player-seat:1" }, { widgetId: "acme:x", owner: "acme" })).rejects.toThrow(
			"only core's own widgets ask 'write-as'"
		)
		expect(refs).toEqual([])
		await ask("write-as", { seatRef: "player-seat:1" }, { widgetId: "composer", owner: "core" })
		expect(refs).toEqual(["player-seat:1"])
	})
})
