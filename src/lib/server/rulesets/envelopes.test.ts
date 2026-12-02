/**
 * 🚧 What a stored script body is handed, pinned byte for byte. A body never
 * sees the ruleset document: it sees fields the host derives, and pubs hold
 * scripts written against them — so each field,
 * and the order of the keys (a script may iterate them), stays as it is.
 *
 *  · module bodies (`functionRun.ts` `envelopeOf`): a value function at `derived`
 *    (Rungs), a changing function at `effects` (Reduce), a deciding function at
 *    `decide` (Compare's shipped body under an id of its own: core's own ways run
 *    natively and are never handed an envelope);
 *  · legacy bodies (`scripts.ts`): Vis Itineris's seeded scripts, `derived` and `pre-roll`.
 *
 * The seam is the narrowest one that sees the exact object a body receives: a
 * sandbox (`FunctionRunDeps.sandbox`) and a script runner (`RulesetScriptDeps.run`)
 * that record it and answer nothing. Nothing is stripped: no field is random.
 */

import { describe, expect, it } from "vitest"
import "@serene-pub/core-catalog"
import {
	compareFunction,
	levelSlot,
	reduceFunction,
	rungsFunction
} from "@serene-pub/core-catalog"
import {
	defineRuleset,
	getRepertoire,
	getRuleset,
	type FunctionDecl
} from "@serene-pub/sdk"
import {
	newLedger,
	runDecideFunction,
	runDerivedFunctions,
	runEffectsFunctions
} from "./functionRun"
import { checkScriptDriver, runDerivedScripts } from "./scripts"
import type { RulesSandbox } from "./sandbox"
import type { CheckAskContext, EngineInput, OwnerView } from "./types"

const SESSION = {
	turn: 3,
	round: 1,
	lastSpeaker: "character:1",
	turnsBy: { "character:1": 2 }
}

/** A sandbox that records every envelope it is handed, and answers nothing. */
function recordingSandbox() {
	const seen: { handler: string; envelope: unknown }[] = []
	const sandbox: RulesSandbox = {
		load: async () => ({ ok: true, key: "k" }),
		call: async (_key, handler, envelope) => {
			seen.push({
				handler,
				envelope: JSON.parse(JSON.stringify(envelope))
			})
			return { ok: true, value: null, logs: [], ms: 0 }
		},
		remaining: () => 1000,
		spent: () => ({ ms: 0, calls: 0, loads: 0 }),
		close: async () => {}
	}
	return { sandbox, seen }
}

const owner = (
	key: string,
	name: string,
	over: Partial<OwnerView> = {}
): OwnerView => ({
	key,
	owner: { kind: "session_cast", id: Number(key.split(":")[1]) } as never,
	name,
	stats: [],
	repertoires: [],
	custom: [],
	bag: {},
	...over
})

const inputOf = (
	ruleset: EngineInput["ruleset"],
	owners: OwnerView[]
): EngineInput =>
	({
		ruleset,
		rigour: "mechanics",
		owners,
		actions: {},
		deltas: [],
		elapsed: 0,
		ties: [],
		turn: 1
	}) as unknown as EngineInput

describe("a module body's envelope", () => {
	it("a value function at derived: Rungs", async () => {
		const { sandbox, seen } = recordingSandbox()
		const ruleset = defineRuleset("test:ruleset/env-value@1", {
			name: { en: "Envelope: value" },
			attributes: [
				{
					id: "trust",
					name: { en: "Trust" },
					kind: "tally",
					prose: "How far they trust."
				}
			],
			functions: [
				{
					ref: rungsFunction.id,
					key: "trust-rungs",
					bindings: { what: "trust" },
					options: {
						rungs: [
							{ from: 0, words: "Stranger" },
							{ from: 3, words: "Friend" }
						]
					}
				}
			]
		})
		const input = inputOf(ruleset, [owner("character:1", "Wren")])
		await runDerivedFunctions(
			input,
			{
				sandbox,
				seed: "env",
				session: SESSION,
				settings: { mode: "plain" }
			},
			newLedger(),
			() => ({ trust: 4 }) as never
		)
		expect(seen.map((s) => s.handler)).toEqual(["derived"])
		expect(JSON.stringify(seen[0]!.envelope)).toBe(
			JSON.stringify({
				phase: "derived",
				function: {
					id: "core:function/rungs@1",
					key: "trust-rungs",
					kind: "value"
				},
				ruleset: "test:ruleset/env-value@1",
				rigour: "mechanics",
				options: {
					rungs: [
						{
							from: 0,
							words: "Stranger"
						},
						{
							from: 3,
							words: "Friend"
						}
					]
				},
				owner: {
					key: "character:1",
					name: "Wren",
					kind: "cast"
				},
				bindings: {
					what: {
						to: "attribute",
						ids: ["trust"],
						values: {
							trust: 4
						},
						bounds: {
							trust: {
								min: 0,
								start: 0
							}
						},
						writtenAgo: {
							trust: {
								minutes: null
							}
						}
					}
				},
				event: null,
				session: {
					turn: 3,
					round: 1,
					lastSpeaker: "character:1",
					turnsBy: {
						"character:1": 2
					}
				},
				settings: {
					mode: "plain"
				}
			})
		)
	}, 60_000)

	it("a changing function at effects: Reduce", async () => {
		const { sandbox, seen } = recordingSandbox()
		const ruleset = defineRuleset("test:ruleset/env-changing@1", {
			name: { en: "Envelope: changing" },
			attributes: [
				{
					id: "stamina",
					name: { en: "Stamina" },
					kind: "pool",
					bounds: { max: 5 },
					prose: "How much they have left."
				}
			],
			functions: [
				{
					ref: reduceFunction.id,
					key: "tire",
					bindings: { what: "stamina" },
					options: { by: 2, on: "test:event/env-tired@1" }
				}
			]
		})
		const input = inputOf(ruleset, [owner("character:1", "Wren")])
		await runEffectsFunctions(
			input,
			{
				sandbox,
				seed: "env",
				session: SESSION,
				settings: { mode: "plain" },
				event: {
					id: "test:event/env-tired@1",
					payload: { why: "a long road" }
				}
			},
			newLedger(),
			() => ({ stamina: 4 }) as never
		)
		expect(seen.map((s) => s.handler)).toEqual(["effects"])
		expect(JSON.stringify(seen[0]!.envelope)).toBe(
			JSON.stringify({
				phase: "effects",
				function: {
					id: "core:function/reduce@1",
					key: "tire",
					kind: "changing"
				},
				ruleset: "test:ruleset/env-changing@1",
				rigour: "mechanics",
				options: {
					by: 2,
					on: "test:event/env-tired@1"
				},
				owner: {
					key: "character:1",
					name: "Wren",
					kind: "cast"
				},
				bindings: {
					what: {
						to: "attribute",
						ids: ["stamina"],
						values: {
							stamina: 4
						},
						bounds: {
							stamina: {
								min: 0,
								max: 5,
								start: 5
							}
						},
						writtenAgo: {
							stamina: {
								minutes: null
							}
						}
					}
				},
				event: {
					id: "test:event/env-tired@1",
					payload: {
						why: "a long road"
					}
				},
				session: {
					turn: 3,
					round: 1,
					lastSpeaker: "character:1",
					turnsBy: {
						"character:1": 2
					}
				},
				settings: {
					mode: "plain"
				}
			})
		)
	}, 60_000)

	it("a deciding function at decide: Compare's body under an id of its own", async () => {
		const { sandbox, seen } = recordingSandbox()
		const decider: FunctionDecl = {
			...compareFunction,
			id: "test:function/env-decide@1"
		} as FunctionDecl
		const ruleset = defineRuleset("test:ruleset/env-deciding@1", {
			name: { en: "Envelope: deciding" },
			attributes: [
				{
					id: "grit",
					name: { en: "Grit" },
					kind: "tally",
					prose: "How hard they are."
				}
			],
			functions: [{ ref: decider.id, module: decider, key: "contest" }]
		})
		const input = inputOf(ruleset, [owner("character:1", "Wren")])
		const check = {
			op: "check",
			by: "character:1",
			selector: "grit",
			label: "Grit",
			method: { key: "contest", kind: "compare", options: {} },
			against: 4,
			terms: [],
			edge: 0,
			aimedAt: "character:2",
			rolled: 5,
			margin: 1
		}
		await runDecideFunction(
			input,
			"contest",
			input.owners[0]!,
			check,
			{ grit: 2 } as never,
			1,
			{ sandbox, seed: "env", session: SESSION, settings: {} },
			newLedger()
		)
		expect(seen.map((s) => s.handler)).toEqual(["decide"])
		expect(JSON.stringify(seen[0]!.envelope)).toBe(
			JSON.stringify({
				phase: "decide",
				function: {
					id: "test:function/env-decide@1",
					key: "contest",
					kind: "deciding"
				},
				ruleset: "test:ruleset/env-deciding@1",
				rigour: "mechanics",
				options: {},
				owner: {
					key: "character:1",
					name: "Wren",
					kind: "cast"
				},
				bindings: {},
				event: null,
				session: {
					turn: 3,
					round: 1,
					lastSpeaker: "character:1",
					turnsBy: {
						"character:1": 2
					}
				},
				settings: {},
				check: {
					op: "check",
					by: "character:1",
					selector: "grit",
					label: "Grit",
					method: {
						key: "contest",
						kind: "compare",
						options: {}
					},
					against: 4,
					terms: [],
					edge: 0,
					aimedAt: "character:2",
					rolled: 5,
					margin: 1
				},
				degrees: {
					bands: [
						{
							id: "failure",
							label: {
								en: "Failure"
							},
							five: "fail"
						},
						{
							id: "success",
							label: {
								en: "Success"
							},
							five: "success",
							from: 0
						}
					]
				},
				aimedAt: "character:2"
			})
		)
	}, 60_000)
})

describe("a legacy body's envelope", () => {
	const vis = () => getRuleset("core:ruleset/vis-itineris@1")!
	/** A fighter at level 3 holding a longsword: one value and one repertoire's pieces for a body to read. */
	const fighter = (): OwnerView => {
		const props = {
			name: "Longsword",
			description: "A long, straight blade.",
			category: "martial",
			damage: { dice: 1, die: "d8", type: "slashing" },
			traits: ["versatile"]
		}
		return owner("character:1", "Ser Ana", {
			stats: [
				{
					slotId: levelSlot.id,
					selector: "level",
					type: "integer",
					value: 3,
					label: "Level"
				}
			] as never,
			repertoires: [
				{
					slotId: "test:slot/env-gear@1",
					repertoire: getRepertoire(
						"core:ruleset/vis-itineris@1#weapons"
					)!,
					pieces: [
						{
							key: "longsword",
							props,
							count: 1,
							form: "inline",
							item: { kind: "inline", ...props }
						}
					]
				}
			] as never
		})
	}
	/** A runner that records each body's source and the exact `value` it is handed, and answers nothing. */
	const record = () => {
		const seen: { source: string; value: unknown }[] = []
		const run = async (req: { source: string; value: unknown }) => {
			seen.push({
				source: req.source,
				value: JSON.parse(JSON.stringify(req.value))
			})
			return { ok: true as const, value: null }
		}
		return { seen, run }
	}

	it("derived: core:script/vis-itineris-derive", async () => {
		const { seen, run } = record()
		const input = inputOf(vis(), [fighter()])
		await runDerivedScripts(null, input, {
			loadSource: async (k) => k,
			run: run as never,
			seed: "env",
			settings: { casting: "points" },
			session: SESSION
		})
		// The source is the seed key here: `loadSource` hands it back. The bulk script is handed the same envelope.
		expect(seen.map((s) => s.source)).toEqual([
			"core:script/vis-itineris-derive",
			"core:script/vis-itineris-bulk"
		])
		const expected = JSON.stringify({
			phase: "derived",
			ruleset: "core:ruleset/vis-itineris@1",
			rigour: "mechanics",
			settings: {
				casting: "points"
			},
			session: {
				turn: 3,
				round: 1,
				lastSpeaker: "character:1",
				turnsBy: {
					"character:1": 2
				}
			},
			owner: {
				key: "character:1",
				name: "Ser Ana"
			},
			values: {
				level: 3
			},
			pieces: {
				weapons: [
					{
						name: "Longsword",
						description: "A long, straight blade.",
						category: "martial",
						damage: {
							dice: 1,
							die: "d8",
							type: "slashing"
						},
						traits: ["versatile"],
						count: 1
					}
				]
			}
		})
		expect(JSON.stringify(seen[0]!.value)).toBe(expected)
		expect(JSON.stringify(seen[1]!.value)).toBe(expected)
	}, 60_000)

	it("pre-roll: core:script/vis-itineris-heighten-spell, with check.method", async () => {
		const { seen, run } = record()
		const input = inputOf(vis(), [fighter()])
		const driver = await checkScriptDriver(null, input, {
			loadSource: async (k) => k,
			run: run as never,
			seed: "env",
			settings: { casting: "points" },
			session: SESSION
		})
		const check: CheckAskContext = {
			op: "check",
			by: "character:1",
			selector: "attack.melee",
			label: "Melee attack",
			method: { key: "d20", kind: "die-target", options: { sides: 20 } },
			against: 15,
			base: { selector: "strength-mod", value: 2 },
			terms: [{ label: "Proficiency", value: 2 }],
			edge: 0
		}
		await driver.answer({
			phase: "pre-roll",
			owner: "character:1",
			values: { "strength-mod": 2 } as never,
			check
		})
		expect(seen.map((s) => s.source)).toEqual([
			"core:script/vis-itineris-heighten-spell"
		])
		expect(JSON.stringify(seen[0]!.value)).toBe(
			JSON.stringify({
				phase: "pre-roll",
				ruleset: "core:ruleset/vis-itineris@1",
				rigour: "mechanics",
				settings: {
					casting: "points"
				},
				session: {
					turn: 3,
					round: 1,
					lastSpeaker: "character:1",
					turnsBy: {
						"character:1": 2
					}
				},
				owner: {
					key: "character:1",
					name: "Ser Ana"
				},
				values: {
					"strength-mod": 2
				},
				pieces: {
					weapons: [
						{
							name: "Longsword",
							description: "A long, straight blade.",
							category: "martial",
							damage: {
								dice: 1,
								die: "d8",
								type: "slashing"
							},
							traits: ["versatile"],
							count: 1
						}
					]
				},
				check: {
					op: "check",
					by: "character:1",
					selector: "attack.melee",
					label: "Melee attack",
					method: {
						key: "d20",
						kind: "die-target",
						options: {
							sides: 20
						}
					},
					against: 15,
					base: {
						selector: "strength-mod",
						value: 2
					},
					terms: [
						{
							label: "Proficiency",
							value: 2
						}
					],
					edge: 0
				}
			})
		)
	}, 60_000)
})
