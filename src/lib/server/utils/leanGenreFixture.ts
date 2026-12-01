/**
 * Test-only helper — not used by the running app.
 *
 * A minimal genre built through the calls a plugin author has (`genre`,
 * `spec`, `compile`, then the store's publish door the host runs a plugin's
 * specs through): one create spec, one reply pipeline and nothing else. No
 * routines, no ruleset, no scenes, no turn order, no registrations of its own;
 * the lorebook it reads has its timeline off. The statement baseline for "a
 * setup that uses almost nothing" runs a reply on it.
 */
import { compile, coreEvents, genre, handlebars, sessionEvents, slot, spec } from "@serene-pub/sdk"
import * as C from "@serene-pub/contracts"
import { CORE_LOADOUT } from "@serene-pub/core-catalog"

export const LEAN_GENRE_ID = "test:genre/lean"
export const LEAN_REPLY_SPEC_ID = "test:spec/lean-respond"
const LEAN_CREATE_SPEC_ID = "test:spec/lean-create"

/** One block of instructions, then the conversation. */
const LEAN_TEMPLATE = `{{#systemBlock}}
You answer plainly.
{{/systemBlock}}
{{#each sessionMessages}}
{{#if (eq role "assistant")}}
{{#assistantBlock}}
{{{message}}}
{{/assistantBlock}}
{{/if}}
{{#if (eq role "user")}}
{{#userBlock}}
{{{message}}}
{{/userBlock}}
{{/if}}
{{/each}}`

export const leanGenre = genre(LEAN_GENRE_ID, {
	name: { en: "Lean" },
	family: "fixture",
	shape: {
		characters: { min: 0, max: 0 },
		personas: { min: 0, max: 0 },
		lorebook: "optional",
		composer: "text",
		voice: "narrator",
		greeting: { enabled: false }
	} as never,
	events: { [sessionEvents.messageRespond]: { required: true } }
})

const createSpec = () =>
	compile(
		spec(LEAN_CREATE_SPEC_ID, {
			version: "1.0.0",
			taxonomy: { role: "create" },
			genre: {
				name: leanGenre.name,
				family: leanGenre.family,
				shape: leanGenre.shape,
				events: leanGenre.events as Record<string, { required?: boolean; open?: boolean }>
			}
		})
			.inlet("input", C.sessionCreated.v1(), {
				genre: leanGenre,
				event: sessionEvents.sessionCreated
			})
			.query("collect", ($) => C.sessionGreetings.v1({ scope: $.input.sessionScope }))
			.outlet("seed", ($) => C.seedGreetings.v1({ greetings: $.collect.greetings, channel: "main" }))
			.build()
	)

/** The reply: the history window, one assembled prompt, one model call, the line saved. */
const replySpec = () =>
	compile(
		spec(LEAN_REPLY_SPEC_ID, { version: "1.0.0", taxonomy: { role: "primary" } })
			.inlet("input", C.userMessage.v1(), {
				suits: [coreEvents.messageRespond],
				genre: leanGenre,
				event: sessionEvents.messageRespond
			} as never)
			.outlet("placeholder", ($) =>
				C.createMessage.v1({
					generating: true,
					characterId: $.input.characterId,
					speaker: $.input.speaker,
					row: $.input.messageId
				})
			)
			.task("contextBudget", ($) =>
				C.contextBudget.v1({
					sampling: slot.samplingOf("generate"),
					connection: slot.connectionOf("generate"),
					params: slot.params()
				})
			)
			.query("history", ($) =>
				C.sessionHistory.v1({
					scope: $.input.sessionScope,
					budget: $.contextBudget.available,
					params: slot.params()
				})
			)
			.query("cast", ($) => C.sessionCast.v1({ scope: $.input.sessionScope }))
			.task("context", ($) =>
				C.buildTemplateContext.v1({
					cast: $.cast.cast,
					currentCharacterId: $.input.characterId,
					speaker: $.input.speaker,
					prompts: slot.prompts(),
					variables: slot.variables()
				})
			)
			.task("lines", ($) =>
				C.processMessages.v1({
					messages: $.history.messages,
					cast: $.cast.cast,
					templateContext: $.context.templateContext,
					seedName: $.context.seedName,
					continuationPrefill: $.input.continuationPrefill
				})
			)
			.task("prompt", ($) =>
				C.assemble.v2({
					messages: $.lines.messages,
					templateContext: $.context.templateContext,
					prompts: slot.prompts($.context),
					variables: slot.variables(),
					budget: $.contextBudget.available,
					template: slot.template(),
					params: slot.params(),
					connection: slot.connectionOf("generate")
				} as never)
			)
			.oracle(
				"generate",
				($) =>
					C.generateText.v1({
						context: $.prompt.context,
						currentCharacterId: $.input.characterId,
						connection: slot.connection(),
						sampling: slot.sampling(),
						speechSampling: slot.speechSampling(),
						params: slot.params()
					}),
				{ expose: { stream: true, status: "{speaker} is typing" } }
			)
			.outlet("save", ($) =>
				C.updateMessage.v1({
					target: $.placeholder.messageId,
					text: $.generate.text,
					reasoning: $.generate.reasoning,
					parts: $.generate.parts
				})
			)
			.defaults((p) =>
				p
					.template("prompt", { source: LEAN_TEMPLATE, engine: handlebars.id })
					.loadout("generate", slot.loadout(CORE_LOADOUT.reply))
			)
			.build()
	)

/** Publish the lean genre's two specs; call once per database. */
export async function publishLeanGenre(db: unknown): Promise<void> {
	const { saveDocument } = await import("$lib/server/pipelines/boot/store")
	await saveDocument(db as never, createSpec(), { publish: true })
	await saveDocument(db as never, replySpec(), { publish: true })
}
