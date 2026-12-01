/**
 * The receipt, projected into what a run inspector draws.
 *
 * Driven by three saved receipts rather than hand-built objects: a receipt is
 * an internal record whose shape grows, and a projection asserted against a
 * literal somebody typed is a projection that agrees with the test and not
 * with the executor. The fixtures are real runs with the operator's name
 * replaced.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
	blockRows,
	nodeRows,
	outputView,
	postHistoryView,
	authorsNoteView,
	layoutsView,
	promptView,
	refusedCount,
	refusedOf,
	scriptKindLabel,
	verdict,
	lastStatusOf,
	portrayalsLine,
	timedOutNotice,
	wireView,
	routineLineOf,
	routineLineWords,
	isRoutineLineNotARun,
	startedByOf,
	type InspectedRun,
	type NodeRow,
	type ReceiptNode
} from "./receiptView"

const fixture = (name: string): InspectedRun =>
	JSON.parse(readFileSync(join(__dirname, "__fixtures__", name), "utf8"))

/** A four-step adventure turn that ran to the end. */
const adventure = fixture("adventure-run.json")
/** The same spec stopped at its first provider, as a preview. */
const haltedPreview = fixture("halted-preview-run.json")
/** A chat turn stopped at `generate`, carrying the stop sequences. */
const chatHalt = fixture("chat-halt-run.json")

const rowOf = (rows: NodeRow[], nodeKey: string): NodeRow => {
	const row = rows.find((r) => r.nodeKey === nodeKey)
	if (!row) throw new Error(`no row for ${nodeKey}`)
	return row
}

describe("nodeRows", () => {
	it("is one row per node, in seq order", () => {
		const rows = nodeRows(adventure.receipt)
		expect(rows).toHaveLength(30)
		expect(rows.map((r) => r.seq)).toEqual(
			[...rows].map((_, i) => i).sort((a, b) => a - b)
		)
		expect(rows[0].nodeKey).toBe("input")
		expect(rows[29].nodeKey).toBe("commit.reviewed.propose")
	})

	it("sorts by seq even when the receipt does not", () => {
		const shuffled = {
			nodes: [...(adventure.receipt as any).nodes].reverse()
		}
		expect(nodeRows(shuffled).map((r) => r.seq)).toEqual(
			nodeRows(adventure.receipt).map((r) => r.seq)
		)
	})

	it("marks an oracle node and names the model the receipt recorded", () => {
		const scene = rowOf(nodeRows(adventure.receipt), "scene")
		expect(scene.isOracle).toBe(true)
		expect(scene.model).toBe("hf.co/bartowski/MN-12B-Lyra-v4-GGUF:Q4_K_M")
		// A receipt from before the 2026-09-16 rename, read as written: the
		// fixture says `provider` and `core:provider/…`, and so does the row.
		expect(scene.definitionId).toBe("core:provider/generate-text@1")
	})

	it("leaves the model null when the receipt carries none", () => {
		// What a non-admin gets: `connection` is removed at the egress, so the
		// marker says a model was called and nothing about which.
		const embed = rowOf(nodeRows(chatHalt.receipt), "semantic.arm.embed")
		expect(embed.isOracle).toBe(true)
		expect(embed.model).toBeNull()
	})

	it("carries a map iteration in the row's label", () => {
		const say = rowOf(nodeRows(adventure.receipt), "voices.item.say")
		expect(say.label).toBe("voices.item.say [0]")
		expect(rowOf(nodeRows(adventure.receipt), "scene").label).toBe("scene")
	})

	it("buckets a result into a badge and keeps the word", () => {
		const rows = nodeRows(chatHalt.receipt)
		expect(rowOf(rows, "prompt").badge).toBe("ok")
		const generate = rowOf(rows, "generate")
		expect(generate.result).toBe("halt")
		expect(generate.badge).toBe("halt")
		expect(generate.reason).toBe(
			"preview: stopped before generate, nothing sent"
		)
	})

	it("buckets every other outcome the executor can record", () => {
		const rows = nodeRows({
			nodes: [
				{ nodeKey: "a", seq: 0, kind: "task", result: "err" },
				{ nodeKey: "b", seq: 1, kind: "task", result: "cancelled" },
				{ nodeKey: "c", seq: 2, kind: "task", result: "skip" }
			]
		})
		expect(rows.map((r) => r.badge)).toEqual(["error", "halt", "skip"])
	})

	it("flags the nodes whose detail has a wire or a prompt to show", () => {
		const rows = nodeRows(chatHalt.receipt)
		expect(rowOf(rows, "generate").hasWire).toBe(true)
		expect(rowOf(rows, "generate").hasPrompt).toBe(true)
		expect(rowOf(rows, "prompt").hasWire).toBe(false)
		expect(rowOf(rows, "prompt").hasPrompt).toBe(true)
		expect(rowOf(rows, "speaker").hasPrompt).toBe(false)
	})

	it("answers with nothing for a receipt that has no nodes", () => {
		expect(nodeRows(null)).toEqual([])
		expect(nodeRows({})).toEqual([])
		expect(nodeRows({ nodes: "not an array" })).toEqual([])
	})
})

/**
 * F2 (2026-09-26): the receipt says which layer answered each config value
 * (`configLayers`) and whether the definition was the pin or a swap (`swap`).
 * The inspector reads both as written — and says nothing where a receipt from
 * before the fields carries neither.
 */
describe("where a node's values and definition came from", () => {
	const receipt = {
		nodes: [
			{
				seq: 1,
				nodeKey: "strategy",
				kind: "task",
				definitionId: "core:task/turn-random@1",
				result: "ok",
				swap: { pin: "core:task/turn-round-robin@1", by: "session" },
				configLayers: {
					prompts: { system: "session" },
					sampling: { temperature: "config", top_p: "defaults" },
					params: { maxTokens: "author" }
				}
			},
			{ seq: 2, nodeKey: "pinned", kind: "task", definitionId: "a:b/c@1", result: "ok", swap: null },
			{ seq: 3, nodeKey: "old", kind: "task", definitionId: "a:b/c@1", result: "ok" }
		]
	}
	const rows = nodeRows(receipt)

	it("labels each value with its layer, in the chain's order", () => {
		expect(rowOf(rows, "strategy").layers).toEqual([
			{ slot: "prompts", path: "system", layer: "session", label: "session override" },
			{ slot: "sampling", path: "temperature", layer: "config", label: "selected config" },
			{ slot: "sampling", path: "top_p", layer: "defaults", label: "pub defaults" },
			{ slot: "params", path: "maxTokens", layer: "author", label: "node default" }
		])
	})

	it("names a swap, the pin it replaced and who seated it", () => {
		expect(rowOf(rows, "strategy").swap).toEqual({
			pin: "core:task/turn-round-robin@1",
			by: "session"
		})
	})

	it("reads `swap: null` as the pin, and an absent field as nothing said", () => {
		expect(rowOf(rows, "pinned").swap).toBeNull()
		expect(rowOf(rows, "pinned").pinned).toBe(true)
		expect(rowOf(rows, "old").swap).toBeNull()
		expect(rowOf(rows, "old").pinned).toBe(false)
		expect(rowOf(rows, "old").layers).toEqual([])
	})

	it("reads the preset and genre layers of the value cascade (R38)", () => {
		const [row] = nodeRows({
			nodes: [{ seq: 1, nodeKey: "n", configLayers: { params: { k: "preset", g: "genre" } } }]
		})
		expect(row.layers).toEqual([
			{ slot: "params", path: "k", layer: "preset", label: "preset" },
			{ slot: "params", path: "g", layer: "genre", label: "genre default" }
		])
	})
})

/**
 * The same chat turn after `recordReplyOutcome` has had it: the adapter sent
 * the payload the run compiled, wrote the message, and the receipt says so.
 */
const sentReply = (): InspectedRun => {
	const run = JSON.parse(JSON.stringify(chatHalt)) as InspectedRun
	const receipt = run.receipt as any
	const node = receipt.nodes.find((n: any) => n.nodeKey === "generate")
	node.result = "ok"
	node.reason = "sent by the reply adapter"
	return {
		...run,
		outcome: "ok",
		haltNodeKey: null,
		haltReason: null
	}
}

describe("verdict", () => {
	it("says a run finished, and how much of it there was", () => {
		expect(verdict(adventure)).toBe("Ran all 30 nodes.")
	})

	it("names the adapter that sent a reply the pipeline only compiled", () => {
		// The reply road's `ok`: every node ran, the last one handed its prompt
		// over rather than sending it, and "Ran all 25 nodes." alone would leave
		// a reader asking which node produced the message.
		expect(verdict(sentReply())).toBe(
			"Ran all 25 nodes; the reply adapter sent generate's prompt and wrote the message."
		)
	})

	it("names a preview halt as a preview", () => {
		expect(verdict(chatHalt)).toBe(
			"Halted at generate as a preview: the adapter sent this prompt."
		)
		expect(verdict(haltedPreview)).toBe(
			"Halted at planWrite as a preview: the adapter sent this prompt."
		)
	})

	it("gives an ordinary halt its node and its reason", () => {
		expect(
			verdict({
				...adventure,
				outcome: "halt",
				haltNodeKey: "keeperWrite",
				haltReason: "the model returned nothing"
			})
		).toBe("Halted at keeperWrite: the model returned nothing.")
	})

	it("says where a failure happened", () => {
		expect(
			verdict({
				...adventure,
				outcome: "err",
				haltNodeKey: "scene",
				haltReason: "timeout after 120000ms"
			})
		).toBe("Failed at scene: timeout after 120000ms.")
	})

	it("separates a cancellation from a failure", () => {
		expect(
			verdict({
				...adventure,
				outcome: "cancelled",
				haltNodeKey: "scene",
				haltReason: null
			})
		).toBe("Stopped at scene on request.")
	})

	it("still answers when the halt names no node", () => {
		expect(
			verdict({
				...adventure,
				outcome: "halt",
				haltNodeKey: null,
				haltReason: "no connection is configured"
			})
		).toBe("Halted: no connection is configured.")
	})

	// The receipt's one status (R-19, R-21): what the run was doing when it
	// died, inside the sentence — and never on a run that finished.
	it("says what the run was doing when it was stopped, failed or halted", () => {
		const stopped = {
			...adventure,
			outcome: "cancelled",
			haltNodeKey: "generate",
			haltReason: null,
			receipt: {
				...(adventure.receipt as Record<string, unknown>),
				lastStatus: {
					nodeKey: "generate",
					text: {
						i18n: { en: "{speaker} is typing" },
						vars: { speaker: "Jasmine" }
					}
				}
			}
		}
		expect(lastStatusOf(stopped)).toEqual({
			nodeKey: "generate",
			text: {
				i18n: { en: "{speaker} is typing" },
				vars: { speaker: "Jasmine" }
			}
		})
		expect(verdict(stopped, { status: "Jasmine is typing" })).toBe(
			"Stopped at generate on request while Jasmine is typing."
		)
		expect(
			verdict(
				{
					...stopped,
					outcome: "err",
					haltReason: "the service fell over"
				},
				{ status: "Jasmine is typing" }
			)
		).toBe("Failed at generate while Jasmine is typing: the service fell over.")
		expect(
			verdict(
				{
					...stopped,
					outcome: "halt",
					haltReason: "the model returned nothing"
				},
				{ status: "Jasmine is typing" }
			)
		).toBe(
			"Halted at generate while Jasmine is typing: the model returned nothing."
		)
		// Absent on a finished run, and on a receipt from before statuses.
		expect(lastStatusOf(adventure)).toBeNull()
		expect(verdict({ ...stopped, outcome: "ok" }, { status: "Jasmine is typing" })).toBe(
			verdict({ ...stopped, outcome: "ok" })
		)
	})
})

/** A provider node carrying both an assembled payload and a recorded exchange. */
const nodeWithExchange = (): ReceiptNode => ({
	nodeKey: "generate",
	seq: 0,
	kind: "provider",
	typeId: "core:oracle/generate-text@1",
	result: "ok",
	request: {
		compiledPrompt: {
			messages: [{ role: "user", content: "who leads them?" }],
			blocks: [
				{
					source: "worldLore",
					name: "The Drowned Bell",
					tokens: 25,
					included: true
				}
			],
			promptFormat: "split_chat",
			totalTokens: 25
		}
	},
	output: {
		stops: {
			sent: [{ value: "\nRell:", kind: "speaker" }],
			dropped: [],
			wire: "chat"
		},
		wire: {
			request: {
				url: "http://localhost:11434/api/chat",
				method: "POST",
				body: {
					model: "lyra",
					messages: [
						{ role: "system", content: "You are Verity." },
						{ role: "user", content: "who leads them?" }
					],
					options: { stop: ["\nRell:"] }
				}
			},
			response: {
				raw: '{"message":{"content":"Captain Vell."}}',
				streamed: true,
				chunks: 3,
				durationMs: 812,
				truncated: true
			},
			redacted: ["body.api_key"]
		}
	}
})

describe("portrayalsLine", () => {
	/** The server's named list, as `pipelines:run` sends it beside the receipt. */
	const withPortrayals = (
		portrayals: InspectedRun["portrayals"]
	): InspectedRun => ({
		...adventure,
		portrayals
	})

	it("reads 'Tom · AI · Elara · you', in the receipt's order", () => {
		const chips = portrayalsLine(
			withPortrayals([
				{ ref: "character:12", name: "Tom", by: "ai" },
				{
					ref: "character:7",
					name: "Elara",
					by: "person",
					person: { name: "Jody", you: true }
				}
			])
		)
		expect(chips.map((c) => `${c.name} · ${c.portrayedBy}`)).toEqual([
			"Tom · AI",
			"Elara · you"
		])
	})

	it("names another member, and says nobody for a participant nobody portrays", () => {
		const chips = portrayalsLine(
			withPortrayals([
				{
					ref: "character:7",
					name: "Elara",
					by: "person",
					person: { name: "Sam", you: false }
				},
				// The server never names a `none` line — the reference is
				// all it sends, and all the chip shows.
				{ ref: "character:99", name: "character:99", by: "none" },
				{ ref: "envoy:mascot", name: "mascot", by: "ai" }
			])
		)
		expect(chips.map((c) => c.portrayedBy)).toEqual(["Sam", "nobody", "AI"])
		expect(chips[1]!.name).toBe("character:99")
	})

	it("keeps the roles off the line — they are on the receipt, not in the header", () => {
		const chips = portrayalsLine(
			withPortrayals([
				{ ref: "owner", name: "owner", by: "person", person: { name: "Jody", you: true } },
				{ ref: "run-owner", name: "run-owner", by: "person", person: { name: "Jody", you: true } },
				{ ref: "character:12", name: "Tom", by: "ai" }
			])
		)
		expect(chips.map((c) => c.ref)).toEqual(["character:12"])
	})

	it("is empty for a run that pinned nobody", () => {
		expect(portrayalsLine(adventure)).toEqual([])
		expect(portrayalsLine(withPortrayals([]))).toEqual([])
	})
})

describe("wireView", () => {
	it("lists what was sent and what the wire rule held back", () => {
		const generate = rowOf(nodeRows(chatHalt.receipt), "generate")
		const wire = wireView(generate.raw)
		expect(wire).not.toBeNull()
		expect(wire!.wire).toBe("chat")
		expect(wire!.sent).toEqual([])
		expect(wire!.dropped).toHaveLength(8)
		expect(wire!.dropped[0]).toEqual({
			value: "</s>",
			kind: "format",
			why: null
		})
		expect(wire!.dropped[7]).toEqual({
			value: "Ardan Kell:",
			kind: "speaker",
			why: null
		})
		expect(wire!.structured).toBeNull()
	})

	it("names the structured-output mode when the node asked for one", () => {
		const write = rowOf(nodeRows(adventure.receipt), "planWrite")
		const wire = wireView(write.raw)
		expect(wire!.structured).toEqual({
			mode: "schema",
			capability: "json_schema"
		})
		expect(wire!.wire).toBe("chat")
		expect(wire!.dropped).toHaveLength(8)
	})

	it("carries a stop's own explanation when the receipt has one", () => {
		const wire = wireView({
			output: {
				stops: {
					sent: [
						{
							value: "###",
							kind: "explicit",
							why: "the author's own list"
						}
					],
					dropped: [],
					wire: "completions"
				}
			}
		})
		expect(wire!.sent[0].why).toBe("the author's own list")
	})

	/**
	 * The exchange itself: what the adapter rendered the prompt into, and what
	 * came back before anything was parsed out of it.
	 */
	it("reads the request and the response the adapter recorded", () => {
		const wire = wireView(nodeWithExchange())
		expect(wire!.calls).toHaveLength(1)
		const call = wire!.calls[0]
		expect(call.url).toBe("http://localhost:11434/api/chat")
		expect(call.method).toBe("POST")
		// Pretty-printed, because the tab exists to be read.
		expect(call.body).toContain('"messages": [')
		expect(call.body).toContain('"stop": [')
		expect(call.raw).toContain("Captain Vell")
		expect(call.streamed).toBe(true)
		expect(call.chunks).toBe(3)
		expect(call.durationMs).toBe(812)
		expect(call.truncated).toBe(true)
		expect(call.redacted).toEqual(["body.api_key"])
	})

	it("lists every call a node made, where it made more than one", () => {
		const one = nodeWithExchange()
		const exchange = (one.output as any).wire
		const wire = wireView({
			...one,
			output: {
				...(one.output as any),
				wire: { calls: [exchange, exchange] }
			}
		})
		expect(wire!.calls).toHaveLength(2)
		expect(wire!.calls[1].url).toBe("http://localhost:11434/api/chat")
	})

	it("shows the stop lists with no exchange, as a non-admin receives them", () => {
		const node = nodeWithExchange()
		const output = { ...(node.output as any) }
		delete output.wire
		const wire = wireView({ ...node, output })
		expect(wire!.calls).toEqual([])
		expect(wire!.wire).toBe("chat")
	})

	it("answers with nothing for a node that never reached the wire", () => {
		const lines = rowOf(nodeRows(adventure.receipt), "lines")
		expect(wireView(lines.raw)).toBeNull()
		expect(wireView(null)).toBeNull()
	})
})

describe("blockRows", () => {
	it("is one row per allocated block", () => {
		const prompt = rowOf(nodeRows(adventure.receipt), "planPrompt")
		const rows = blockRows((prompt.raw as any).output.context)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toEqual({
			source: "worldLore",
			name: "The Drowned Bell",
			tokens: 25,
			included: true,
			why: ["scored 0.554, 25 tokens", "score 0.554", "filled_scored"]
		})
	})

	it("is empty for a prompt that allocated nothing", () => {
		const prompt = rowOf(nodeRows(chatHalt.receipt), "prompt")
		expect(blockRows((prompt.raw as any).output.context)).toEqual([])
		expect(blockRows(null)).toEqual([])
	})

	it("falls back to the block's own id when it carries no name", () => {
		expect(
			blockRows({
				blocks: [{ source: "history", id: 12, tokens: 4 }]
			})
		).toEqual([
			{
				source: "history",
				name: "history #12",
				tokens: 4,
				included: false,
				why: []
			}
		])
	})
})

describe("promptView", () => {
	it("reads the payload a provider actually sent", () => {
		const scene = rowOf(nodeRows(adventure.receipt), "scene")
		const view = promptView(scene.raw, adventure.receipt)
		expect(view).not.toBeNull()
		expect(view!.source).toBe("sent")
		expect(view!.messages.map((m) => m.role)).toEqual(["user"])
		expect(view!.totalTokens).toBe(25)
		expect(view!.blocks).toHaveLength(1)
	})

	it("reads what a halted preview would have sent", () => {
		const generate = rowOf(nodeRows(chatHalt.receipt), "generate")
		const view = promptView(generate.raw, chatHalt.receipt)
		expect(view!.source).toBe("prepared")
		expect(view!.messages.map((m) => m.role)).toEqual([
			"system",
			"assistant",
			"user",
			"assistant"
		])
	})

	it("reads an assemble node's own rendered context", () => {
		const prompt = rowOf(nodeRows(adventure.receipt), "planPrompt")
		const view = promptView(prompt.raw, adventure.receipt)
		expect(view!.source).toBe("assembled")
		expect(view!.messages.map((m) => m.role)).toEqual([
			"system",
			"assistant",
			"system",
			"user"
		])
		expect(view!.promptFormat).toBe("split_chat")
		expect(view!.budget).toEqual({ total: 7296, used: 25, remaining: 7271 })
	})

	it("prefers what the adapter sent over what the pipeline handed it", () => {
		const view = promptView(nodeWithExchange(), null)
		expect(view!.source).toBe("wire")
		// The turns as the adapter rendered them — the system turn is only ever
		// visible here.
		expect(view!.messages.map((m) => m.role)).toEqual(["system", "user"])
		// And the allocation stays on screen: it is the same request.
		expect(view!.blocks).toHaveLength(1)
		expect(view!.totalTokens).toBe(25)
	})

	it("reads a flat completion body as the one prompt it is", () => {
		const node = nodeWithExchange()
		const wire = (node.output as any).wire
		const view = promptView(
			{
				...node,
				output: {
					...(node.output as any),
					wire: {
						...wire,
						request: {
							...wire.request,
							url: "http://localhost:11434/api/generate",
							body: { prompt: "### Instruction:\nhi", raw: true }
						}
					}
				}
			},
			null
		)
		expect(view!.source).toBe("wire")
		expect(view!.messages).toEqual([
			{ role: "prompt", content: "### Instruction:\nhi" }
		])
	})

	it("falls back to the assembled payload when no exchange was recorded", () => {
		const node = nodeWithExchange()
		const output = { ...(node.output as any) }
		delete output.wire
		const view = promptView({ ...node, output }, null)
		expect(view!.source).toBe("sent")
	})

	it("answers with nothing for a node that never built one", () => {
		const rows = nodeRows(adventure.receipt)
		expect(
			promptView(rowOf(rows, "input").raw, adventure.receipt)
		).toBeNull()
		expect(
			promptView(rowOf(rows, "lines").raw, adventure.receipt)
		).toBeNull()
	})
})

describe("outputView", () => {
	it("shows a long string as text rather than as escaped JSON", () => {
		const scene = rowOf(nodeRows(adventure.receipt), "scene")
		const view = outputView((scene.raw as any).output)
		expect(view.texts.map((t) => t.key)).toEqual(["main", "text"])
		expect(view.texts[0].value).toContain("The Drowned Bell")
		expect(Object.keys(view.rest as object)).toEqual([
			"connection",
			"stops",
			"toolCall"
		])
	})

	it("leaves short values in the JSON half", () => {
		const generate = rowOf(nodeRows(chatHalt.receipt), "generate")
		const view = outputView((generate.raw as any).output)
		expect(view.texts).toEqual([])
		expect(Object.keys(view.rest as object)).toEqual(["stops"])
	})

	it("treats a multi-line string as text however short it is", () => {
		const view = outputView({ note: "one\ntwo", id: 4 })
		expect(view.texts).toEqual([{ key: "note", value: "one\ntwo" }])
		expect(view.rest).toEqual({ id: 4 })
	})

	it("handles an output that is not an object at all", () => {
		expect(outputView("a bare string").texts).toEqual([
			{ key: "output", value: "a bare string" }
		])
		expect(outputView(undefined).empty).toBe(true)
		expect(outputView(null).empty).toBe(true)
	})

	/**
	 * The generate node of a reply the adapter sent: the stop record the halt
	 * left, plus the reply `recordReplyOutcome` writes onto it.
	 */
	const replied = (reply: Record<string, unknown>) => ({
		...((rowOf(nodeRows(chatHalt.receipt), "generate").raw as any)
			.output as Record<string, unknown>),
		reply
	})

	it("shows the reply as text, whatever its length", () => {
		const view = outputView(
			replied({
				text: "Short.",
				finishReason: "stop",
				tokensPrompt: 1181,
				tokensCompletion: 78
			})
		)
		expect(view.texts).toEqual([
			{
				key: "reply",
				value: "Short.",
				note: "stopped on the model's end token · 1181 prompt · 78 completion"
			}
		])
		// What the line does not say stays where the rest of the output is.
		expect(Object.keys(view.rest as object)).toEqual(["stops"])
	})

	it("names the response limit as what ended a cut-off reply", () => {
		const view = outputView(
			replied({
				text: "The Ashguard ride at",
				finishReason: "length",
				tokensCompletion: 512
			})
		)
		expect(view.texts[0].note).toBe(
			"hit the response token limit · 512 completion"
		)
	})

	it("says the reasoning half of a completion count, after it", () => {
		// Said AFTER the completion count and never instead of it: this is a
		// breakdown of that number, so "480 completion · 412 reasoning" is one
		// cost read two ways rather than two costs.
		const view = outputView(
			replied({
				text: "Short.",
				tokensCompletion: 480,
				tokensReasoning: 412
			})
		)
		expect(view.texts[0].note).toBe("480 completion · 412 reasoning")
		// Said on the line, so it does not repeat in the JSON half.
		expect((view.rest as any)?.reply).toBeUndefined()
	})

	it("shows a finish reason it does not know in the service's own word", () => {
		const view = outputView(
			replied({ text: "…", finishReason: "tool_calls" })
		)
		expect(view.texts[0].note).toBe("tool_calls")
	})

	it("says nothing above a reply whose service reported nothing", () => {
		const view = outputView(replied({ text: "x", truncated: true }))
		expect(view.texts[0]).toEqual({ key: "reply", value: "x" })
		expect((view.rest as any).reply).toEqual({ truncated: true })
	})
})

describe("authorsNoteView (AN1)", () => {
	const decided = (authorsNote: Record<string, unknown>): ReceiptNode => ({
		nodeKey: "prompt",
		seq: 0,
		kind: "task",
		definitionId: "core:task/assemble@2",
		result: "ok",
		output: { authorsNote }
	})
	const base = { depth: 4, interval: 3, replyCount: 0, targetIndex: 8, role: "system" }

	it("says where an included note landed, how deep and as what", () => {
		expect(authorsNoteView(decided({ ...base, included: true, reason: "included" }))).toEqual({
			included: true,
			line: "Author's note: included at message 8 (4 from the end, as system)"
		})
	})

	it("says which reply an interval skipped", () => {
		expect(
			authorsNoteView(decided({ ...base, replyCount: 1, included: false, reason: "interval" }))
		).toEqual({
			included: false,
			line: "Author's note: skipped, reply 2 is not one of every 3"
		})
	})

	it("says an empty note added nothing, and reads no decision as none", () => {
		expect(authorsNoteView(decided({ ...base, included: false, reason: "empty" }))?.line).toBe(
			"Author's note: empty, nothing to add"
		)
		expect(authorsNoteView({ output: {} } as ReceiptNode)).toBeNull()
		expect(authorsNoteView(null)).toBeNull()
	})
})

describe("postHistoryView", () => {
	/** An assemble node with the decision its binding recorded. */
	const decided = (postHistory: Record<string, unknown>): ReceiptNode => ({
		nodeKey: "scenePrompt",
		seq: 0,
		kind: "task",
		typeId: "core:task/assemble@2",
		result: "ok",
		output: { postHistory }
	})

	it("says where an included reminder landed", () => {
		const view = postHistoryView(
			decided({
				included: true,
				reason: "included",
				trigger: 0,
				depth: 0,
				targetIndex: 12,
				hasCharInstructions: false,
				hasExampleDialogue: false
			})
		)
		expect(view).toEqual({
			source: "decision",
			included: true,
			line: "Post-history reminder: included at message 12",
			notes: []
		})
	})

	it("says which two numbers suppressed one", () => {
		const view = postHistoryView(
			decided({
				included: false,
				reason: "below_token_trigger",
				historyTokens: 278,
				trigger: 100000,
				depth: 0,
				targetIndex: 12,
				hasCharInstructions: false,
				hasExampleDialogue: false
			})
		)
		expect(view!.included).toBe(false)
		expect(view!.line).toBe(
			"Post-history reminder: suppressed, 278 tokens is below the 100000 trigger"
		)
	})

	it("names what a suppressed block took down with it", () => {
		const view = postHistoryView(
			decided({
				included: false,
				reason: "below_token_trigger",
				historyTokens: 278,
				trigger: 100000,
				depth: 0,
				targetIndex: 12,
				hasCharInstructions: true,
				hasExampleDialogue: true
			})
		)
		expect(view!.notes).toEqual([
			"Character reminder suppressed with it",
			"Example dialogue suppressed with it"
		])
	})

	it("names what an included block carries", () => {
		const view = postHistoryView(
			decided({
				included: true,
				reason: "included",
				historyTokens: 278,
				trigger: 100,
				depth: 0,
				targetIndex: 12,
				hasCharInstructions: true,
				hasExampleDialogue: true
			})
		)
		expect(view!.notes).toEqual([
			"Includes the character reminder",
			"Includes the example dialogue"
		])
	})

	it("separates a configuration with no reminder from a suppressed one", () => {
		const view = postHistoryView(
			decided({
				included: false,
				reason: "empty",
				trigger: 0,
				depth: 0,
				targetIndex: 12,
				hasCharInstructions: false,
				hasExampleDialogue: false
			})
		)
		expect(view!.line).toBe(
			"Post-history reminder: none in this configuration"
		)
	})

	it("labels the context node's copy as the one that has not been gated", () => {
		const view = postHistoryView({
			nodeKey: "sceneContext",
			seq: 0,
			kind: "task",
			typeId: "core:task/build-template-context@1",
			result: "ok",
			output: {
				templateContext: {
					postHistory: {
						targetIndex: 0,
						instructions: "Write one reply only.",
						hasContent: true,
						gatedBy: "assemble"
					}
				}
			}
		})
		expect(view).toEqual({
			source: "carried",
			included: true,
			line: "Post-history reminder: carried, gated at assemble",
			notes: []
		})
	})

	it("claims nothing about a receipt recorded before the decision was kept", () => {
		// The saved runs predate the field. An inspector that inferred a verdict
		// from the ungated copy beside it would report the opposite of what the
		// prompt shows.
		const rows = nodeRows(chatHalt.receipt)
		expect(postHistoryView(rowOf(rows, "prompt").raw)).toBeNull()
		expect(postHistoryView(rowOf(rows, "context").raw)).toBeNull()
		expect(
			postHistoryView(rowOf(nodeRows(adventure.receipt), "scene").raw)
		).toBeNull()
	})

	it("answers with nothing for a node that has no output at all", () => {
		expect(postHistoryView(null)).toBeNull()
		expect(postHistoryView({ nodeKey: "input", seq: 0 })).toBeNull()
	})
})

describe("refusals on an output that finished ok", () => {
	it("reads the refusal sentences off a set-state node that still said ok", () => {
		const row = nodeRows(adventure.receipt).find(
			(r) => r.nodeKey === "keeperResolve"
		)!
		expect(row.result).toBe("ok")
		expect(row.refused).toHaveLength(1)
		expect(row.refused[0]).toMatch(/there is no '' to set here/)
		expect(refusedCount(row.raw.output)).toBe(1)
	})

	it("is generic: any output carrying a refused list counts, top level or on main", () => {
		expect(refusedOf({ refused: ["a", "b"] })).toEqual(["a", "b"])
		expect(refusedCount({ main: { refused: ["only on main"] } })).toBe(1)
		expect(refusedCount({ refused: [" ", 3, "real"] })).toBe(1)
	})

	it("answers zero for no output, an empty list, or a list that is not one", () => {
		expect(refusedCount(null)).toBe(0)
		expect(refusedCount("text")).toBe(0)
		expect(refusedCount({ refused: [] })).toBe(0)
		expect(refusedCount({ refused: "no" })).toBe(0)
		expect(refusedOf({ applied: [1] })).toEqual([])
	})
})

/**
 * A lore read that ran out of time is recovered as empty and the run carries
 * on, so before 2026-10-03 its lore went missing from the reply with nothing
 * said outside that step's own detail. The run now says so at the top.
 */
describe("steps that ran out of time", () => {
	const node = (over: Record<string, unknown>) => ({
		seq: 1,
		nodeKey: "lore",
		definitionId: "core:query/world-lore@1",
		kind: "query",
		result: "ok",
		...over
	})

	it("reads timedOut onto the row", () => {
		const [row] = nodeRows({
			nodes: [node({ result: "err", timedOut: true, recoveredAsEmpty: true })]
		})
		expect(row!.timedOut).toBe(true)
		expect(nodeRows({ nodes: [node({})] })[0]!.timedOut).toBe(false)
	})

	it("names each late step with the limit it had, and says it added nothing", () => {
		const rows = nodeRows({
			nodes: [
				node({
					result: "err",
					timedOut: true,
					recoveredAsEmpty: true,
					timeoutMsApplied: 2000,
					reason: "timeout after 2000ms"
				}),
				node({ seq: 2, nodeKey: "history" }),
				node({
					seq: 3,
					nodeKey: "entities",
					result: "err",
					timedOut: true,
					recoveredAsEmpty: true,
					timeoutMsApplied: 250
				})
			]
		})
		expect(timedOutNotice(rows)).toBe(
			"2 steps ran out of time and added nothing to this run: lore (2 s), entities (250 ms)."
		)
	})

	it("does not claim nothing was added when a late step was not recovered", () => {
		const rows = nodeRows({
			nodes: [node({ result: "err", timedOut: true, timeoutMsApplied: 2000 })]
		})
		expect(timedOutNotice(rows)).toBe("1 step ran out of time: lore (2 s).")
	})

	it("says nothing when every step finished in time", () => {
		expect(timedOutNotice(nodeRows({ nodes: [node({})] }))).toBeNull()
	})
})

/**
 * The scripts a step ran (`NodeReceipt.scripts`), read onto the row for the
 * detail pane's *Scripts that ran* fold (plan 2026-10-10 D3).
 */
describe("scripts that ran at a step", () => {
	const node = (scripts: unknown) => ({
		seq: 1,
		nodeKey: "generate",
		definitionId: "core:oracle/generate@1",
		kind: "oracle",
		result: "ok",
		scripts
	})

	it("reads each record: seam, origin, result, reason, won, changed, duration", () => {
		const [row] = nodeRows({
			nodes: [
				node([
					{
						scriptId: 1,
						name: "Trim narration",
						scriptKind: "core:script:text/transform@1",
						phase: "after",
						appliedBy: "substrate",
						at: "out:text",
						result: "ok",
						changed: true,
						durationMs: 3
					},
					{
						scriptId: 2,
						name: "ChatML guard",
						scriptKind: "core:script:text/stop@1",
						phase: "after",
						port: "text",
						appliedBy: "substrate",
						via: "connection",
						connectionName: "KoboldCpp",
						result: "skip",
						reason: "no stop sequence in this text"
					},
					{
						scriptId: 3,
						name: "Old cutter",
						typeId: "core:script:text/stop@1",
						phase: "after",
						appliedBy: "binding",
						result: "err",
						reason: "TypeError: x is undefined",
						won: false
					}
				])
			]
		})
		expect(row!.scripts).toEqual([
			{
				name: "Trim narration",
				kind: "core:script:text/transform@1",
				kindLabel: "text / transform",
				at: "out:text",
				via: "pipeline",
				result: "ok",
				changed: true,
				durationMs: 3
			},
			{
				name: "ChatML guard",
				kind: "core:script:text/stop@1",
				kindLabel: "text / stop",
				at: "out:text",
				via: "connection",
				result: "skip",
				reason: "no stop sequence in this text"
			},
			{
				name: "Old cutter",
				kind: "core:script:text/stop@1",
				kindLabel: "text / stop",
				at: "binding",
				via: "binding",
				result: "err",
				reason: "TypeError: x is undefined",
				won: false
			}
		])
	})

	it("marks the stop that won, and reads the older connection:<name> spelling of via", () => {
		const [row] = nodeRows({
			nodes: [
				node([
					{
						name: "Guard",
						scriptKind: "core:script:text/stop@1",
						phase: "after",
						appliedBy: "substrate",
						via: "connection:KoboldCpp",
						result: "ok",
						verdict: 412,
						won: true
					}
				])
			]
		})
		expect(row!.scripts[0]).toMatchObject({
			via: "connection",
			won: true,
			at: "substrate"
		})
	})

	it("is empty on a step no script touched, and on a list that is not one", () => {
		expect(nodeRows({ nodes: [node(undefined)] })[0]!.scripts).toEqual([])
		expect(nodeRows({ nodes: [node("nope")] })[0]!.scripts).toEqual([])
		expect(nodeRows(adventure.receipt).every((r) => Array.isArray(r.scripts))).toBe(true)
	})

	it("labels a kind id by its content / operation, and leaves an unknown id as written", () => {
		expect(scriptKindLabel("core:script:text/stop@1")).toBe("text / stop")
		expect(scriptKindLabel("acme:script:cast/filter")).toBe("cast / filter")
		expect(scriptKindLabel("weird")).toBe("weird")
	})
})

describe("layoutsView (2026-10-13)", () => {
	const node = (output: unknown) => ({ nodeKey: "prompt", output }) as never

	it("names each placed key's variable and the row that laid it out, or the default", () => {
		const lines = layoutsView(
			node({
				context: {
					layouts: [
						{ key: "worldLore", variableId: "core:var/world-lore@1", layout: "Titled JSON block", origin: "shipped" },
						{ key: "characterLore", variableId: "acme:var/ranked-lore@1", layout: null, origin: null },
						{ key: "history", variableId: "core:var/history@1", layout: "Dated prose", origin: "own" }
					]
				}
			})
		)
		expect(lines).toEqual([
			{ key: "worldLore", variableId: "core:var/world-lore@1", line: "Titled JSON block (Serene Pub's)", floor: false, why: null, missingReference: null },
			{ key: "characterLore", variableId: "acme:var/ranked-lore@1", line: "built-in default", floor: true, why: null, missingReference: null },
			{ key: "history", variableId: "core:var/history@1", line: "Dated prose (made here)", floor: false, why: null, missingReference: null }
		])
	})

	it("says why each layout was used, in words", () => {
		const reasons = ["template", "leftover", "preset", "pub", "authored", "default", "automatic", "no-layout", null, "unheard-of"]
		const lines = layoutsView(
			node({
				context: {
					layouts: reasons.map((reason) => ({ key: "history", variableId: "core:var/history@1", layout: "Dated prose", origin: null, reason }))
				}
			})
		)
		expect(lines.map((l) => l.why)).toEqual([
			"named by the template",
			"leftover pick",
			"the preset's",
			"the pub's",
			"the pipeline's choice for this step",
			"the variable's default",
			"automatic",
			"no layout for it",
			null,
			null
		])
		// The same key may repeat — one line per layout call.
		expect(lines.map((l) => l.key)).toEqual(Array(10).fill("history"))
	})

	it("says a named reference that wasn't found, and what was used instead", () => {
		const lines = layoutsView(
			node({
				context: {
					layouts: [
						{ key: "a", variableId: "v", layout: "Dated prose", origin: "own", reason: "pub", missingReference: "acme:layout/gone@1" },
						{ key: "b", variableId: "v", layout: null, origin: null, reason: "default", missingReference: "acme:layout/gone@1" }
					]
				}
			})
		)
		expect(lines[0]).toMatchObject({
			line: "named acme:layout/gone@1, which wasn't found; used Dated prose",
			missingReference: "acme:layout/gone@1",
			why: "the pub's"
		})
		expect(lines[1]).toMatchObject({
			line: "named acme:layout/gone@1, which wasn't found; used built-in default",
			floor: true
		})
	})

	it("is empty for a receipt that recorded none", () => {
		expect(layoutsView(node({ main: { rendered: "x" } }))).toEqual([])
		expect(layoutsView(null)).toEqual([])
	})
})

/* 🚧 Routines in the inspector (PLAN-layering R9, R18, R19, R11; lane 7). */
describe("routine lines", () => {
	const ran = {
		...adventure,
		receipt: {
			...(adventure.receipt as object),
			triggerSource: "schedule",
			meta: {
				routine: {
					name: "Note what changed",
					for: "Ann",
					said: "routine Note what changed, for Ann",
					registrationKey: "after-each-round→story-reckoning",
					cadence: "core:cadence/after-each-round@1",
					mode: "full"
				}
			}
		}
	} as InspectedRun
	const skipped = (
		reason: string,
		kind: "skipped" | "paused" | "remarked" = "skipped"
	) =>
		({
			...adventure,
			outcome: "halt",
			haltNodeKey: null,
			haltReason: reason,
			receipt: {
				outcome: "halt",
				haltReason: reason,
				triggerSource: "schedule",
				meta: { routine: { [kind]: true, registrationKey: "every-n-turns→story-sweep" } },
				nodes: []
			}
		}) as unknown as InspectedRun

	it("a routine's run says whom it ran for", () => {
		expect(routineLineOf(ran.receipt)).toMatchObject({ kind: "ran", said: "routine Note what changed, for Ann" })
		expect(startedByOf(ran.receipt)).toBe("routine Note what changed, for Ann")
		const pressed = { ...(ran.receipt as any), meta: { routine: { ...(ran.receipt as any).meta.routine, runNow: true } } }
		expect(startedByOf(pressed)).toBe("routine Note what changed, for Ann (Run now)")
	})

	it("a skip and a pause are their own sentences", () => {
		expect(verdict(skipped("Skipped: already waiting"))).toBe("Skipped: already waiting.")
		expect(verdict(skipped("Skipped: the clock jumped 3 days (more than 12 hours)"))).toBe(
			"Skipped: the clock jumped 3 days (more than 12 hours)."
		)
		expect(verdict(skipped("Paused after 12 runs in a row", "paused"))).toBe("Paused after 12 runs in a row.")
		expect(routineLineOf(skipped("Skipped: already waiting").receipt)?.kind).toBe("skipped")
	})

	it("a note the pub wrote is a remarked line, never a run", () => {
		const sentence =
			"“Scene boundaries” and “Scene summaries” now run together, with the settings of “Scene boundaries”."
		const note = skipped(sentence, "remarked")
		const line = routineLineOf(note.receipt)
		expect(line?.kind).toBe("remarked")
		expect(line?.kind).not.toBe("ran")
		expect(line?.said).toBeNull()
		expect(verdict(note)).toBe(sentence)
		expect(startedByOf(note.receipt)).toBe("schedule")
	})

	it("any other run has no routine line, and keeps its trigger source", () => {
		expect(routineLineOf(adventure.receipt)).toBeNull()
		expect(startedByOf({ triggerSource: "user" })).toBe("user")
	})

	it("a skip, a pause and a note are not runs; a failure and a stop are", () => {
		for (const kind of ["skipped", "paused", "remarked"] as const)
			expect(isRoutineLineNotARun(kind)).toBe(true)
		for (const kind of ["ran", "failed", "stopped", null, undefined] as const)
			expect(isRoutineLineNotARun(kind)).toBe(false)
		expect(routineLineWords("skipped")).toBe("routine skipped")
		expect(routineLineWords("paused")).toBe("routine paused")
		expect(routineLineWords("remarked")).toBe("routine note")
	})
})
