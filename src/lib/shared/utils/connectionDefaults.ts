import { CONNECTION_TYPE } from "../constants/ConnectionTypes"
import { PromptFormats } from "../constants/PromptFormats"
import { TokenCounterOptions } from "../constants/TokenCounters"

export const CONNECTION_DEFAULTS = {
	[CONNECTION_TYPE.OLLAMA]: {
		type: CONNECTION_TYPE.OLLAMA,
		baseUrl: "http://localhost:11434/",
		promptFormat: PromptFormats.VICUNA,
		tokenCounter: TokenCounterOptions.ESTIMATE,
		extraJson: {
			stream: true,
			think: false,
			// Ollama's own default. This said "300ms", which unloads the
			// weights after every turn — see OllamaAdapter.generateText().
			keepAlive: "5m"
		}
	},
	[CONNECTION_TYPE.OPENAI]: {
		type: CONNECTION_TYPE.OPENAI,
		baseUrl: "",
		promptFormat: PromptFormats.VICUNA,
		tokenCounter: TokenCounterOptions.ESTIMATE,
		extraJson: {
			stream: true,
			apiKey: ""
		}
	},
	[CONNECTION_TYPE.LM_STUDIO]: {
		type: CONNECTION_TYPE.LM_STUDIO,
		baseUrl: "ws://localhost:1234",
		promptFormat: PromptFormats.VICUNA,
		tokenCounter: TokenCounterOptions.ESTIMATE,
		extraJson: {
			stream: true,
			ttl: 60
		}
	},
	[CONNECTION_TYPE.LLAMACPP]: {
		type: CONNECTION_TYPE.LLAMACPP,
		baseUrl: "http://localhost:8080/",
		promptFormat: PromptFormats.VICUNA,
		tokenCounter: TokenCounterOptions.ESTIMATE,
		extraJson: {
			stream: true
		}
	},
	[CONNECTION_TYPE.KOBOLDCPP]: {
		type: CONNECTION_TYPE.KOBOLDCPP,
		baseUrl: "http://localhost:5001",
		apiKey: "",
		model: "koboldcpp",
		promptFormat: PromptFormats.VICUNA,
		tokenCounter: TokenCounterOptions.ESTIMATE,
		extraJson: {
			stream: true,
			useMemory: false,
			memory: "",
			// Must match KoboldCppForm.svelte's own extraJsonToExtraFields
			// defaults exactly — any mismatch makes a freshly-opened
			// connection look dirty before the user has touched anything (the
			// form's mount effect writes them into `connection`, while the
			// server-sourced `originalConnection` baseline never had them).
			// KoboldCppAdapter.ts sends each as its KoboldCPP request field.
			trimStop: true,
			renderSpecial: false,
			bypassEos: false,
			grammarRetainState: false,
			replaceInstructPlaceholders: false
		}
	},
	[CONNECTION_TYPE.KOBOLDCPP_MANAGED]: {
		type: CONNECTION_TYPE.KOBOLDCPP_MANAGED,
		baseUrl: "http://localhost:5001",
		apiKey: "",
		model: "",
		promptFormat: PromptFormats.VICUNA,
		tokenCounter: TokenCounterOptions.ESTIMATE,
		extraJson: {
			stream: true,
			useMemory: false,
			memory: "",
			// See CONNECTION_TYPE.KOBOLDCPP above — same fix, same reason,
			// matching KoboldCppManagedForm.svelte's own defaults.
			trimStop: true,
			renderSpecial: false,
			bypassEos: false,
			grammarRetainState: false,
			replaceInstructPlaceholders: false,
			// No sdModelFile here, deliberately — image models are this
			// endpoint's own `connection_models` rows (modality `image-gen`),
			// and the image load knobs live in `extraJson.profile`. What is
			// RESIDENT in the process at any moment is the model manager's
			// business (planResidency), not this row's.
			managedConfig: {
				gpuLayers: -1,
				flashAttention: false,
				batchSize: 512
			}
		}
	},
	[CONNECTION_TYPE.AUDIOCPP_MANAGED]: {
		type: CONNECTION_TYPE.AUDIOCPP_MANAGED,
		// Display only: where audio.cpp actually is comes from its own
		// settings (the port), never from this row.
		baseUrl: "http://127.0.0.1:5002",
		modality: "tts",
		model: "",
		extraJson: {}
	},
	[CONNECTION_TYPE.KOBOLDCPP_MANAGED_IMAGE]: {
		type: CONNECTION_TYPE.KOBOLDCPP_MANAGED_IMAGE,
		// Display only, and the same value the managed text type carries: this
		// type never reads its own baseUrl. The managed KoboldCPP's settings are
		// authoritative for where the process actually is, which is why both the
		// render path (dispatchImage.resolveBaseUrl) and the adapter's own
		// testConnection resolve it from there instead.
		baseUrl: "http://localhost:5001",
		// What `withConnectionDefaults` writes into `connections.modality`, which
		// is what shapeOfModality and the sidebar's Text/Image filter read.
		modality: "image-gen",
		// The image model this connection names. Empty until one is picked —
		// either in the managed KoboldCPP ("Use for image generation") or from the
		// Checkpoint list the form's Test button fills in.
		model: "",
		// No `profile` block, unlike managedConfig above — and the same choice
		// A1111 makes below. The image load knobs (sdThreads/sdQuant) live in
		// `extraJson.profile`, whose defaults are declared by the adapter
		// (KoboldCppManagedImageAdapter) and materialised into the row by
		// ImageConnectionForm, so a second copy here could only ever disagree
		// with the schema that renders it.
		extraJson: {
			apiKey: ""
		}
	},
	[CONNECTION_TYPE.ANTHROPIC]: {
		type: CONNECTION_TYPE.ANTHROPIC,
		baseUrl: "https://api.anthropic.com",
		model: "claude-sonnet-4-5",
		promptFormat: PromptFormats.OPENAI,
		tokenCounter: TokenCounterOptions.ANTHROPIC_CLAUDE,
		extraJson: {
			stream: true,
			apiKey: ""
		}
	},
	[CONNECTION_TYPE.A1111]: {
		type: CONNECTION_TYPE.A1111,
		// The port A1111, Forge and SD.Next all listen on. It was KoboldCPP's
		// :5001 until 2026-11-08, from before the managed KoboldCPP had an image
		// type of its own; by then every A1111-dialect user's first Test was an
		// instant "fetch failed". An image connection, so no prompt-format or
		// token-counter — those are text-only concerns.
		baseUrl: "http://localhost:7860",
		modality: "image-gen",
		extraJson: {
			apiKey: ""
		}
	},	/**
	 * ComfyUI's own port. No key: a ComfyUI behind a proxy that asks for one
	 * takes it in the same encrypted `apiKey` every connection has, sent in
	 * the profile's `authHeader`.
	 */
	[CONNECTION_TYPE.COMFYUI]: {
		type: CONNECTION_TYPE.COMFYUI,
		baseUrl: "http://localhost:8188",
		modality: "image-gen",
		extraJson: {
			apiKey: ""
		}
	},
	/** 🚧 The hosted image dialects: their public address, a key field. */
	[CONNECTION_TYPE.HORDE]: {
		type: CONNECTION_TYPE.HORDE,
		baseUrl: "https://aihorde.net/api",
		modality: "image-gen",
		extraJson: {
			apiKey: ""
		}
	},
	[CONNECTION_TYPE.NOVELAI]: {
		type: CONNECTION_TYPE.NOVELAI,
		baseUrl: "https://image.novelai.net",
		modality: "image-gen",
		model: "nai-diffusion-5-full",
		extraJson: {
			apiKey: ""
		}
	},
	[CONNECTION_TYPE.BFL]: {
		type: CONNECTION_TYPE.BFL,
		baseUrl: "https://api.bfl.ai",
		modality: "image-gen",
		model: "flux-2-pro",
		extraJson: {
			apiKey: ""
		}
	},
	[CONNECTION_TYPE.ELEVENLABS]: {
		type: CONNECTION_TYPE.ELEVENLABS,
		baseUrl: "https://api.elevenlabs.io",
		modality: "tts",
		model: "eleven_flash_v2_5",
		extraJson: {
			apiKey: ""
		}
	},
	[CONNECTION_TYPE.AUDIOCPP]: {
		type: CONNECTION_TYPE.AUDIOCPP,
		baseUrl: "http://127.0.0.1:8080",
		modality: "tts",
		model: "",
		extraJson: {}
	},

	/**
	 * The three embedding types.
	 *
	 * `modality: "embeddings"` is the load-bearing field — it is what
	 * `withConnectionDefaults` writes into `connections.modality`, which is what
	 * the sidebar filters on and what `shapeOfModality` turns into the shape a
	 * connection slot compares against. Without it a new embedding connection
	 * would be filed under Large Language Models.
	 *
	 * No `promptFormat` or `tokenCounter`: those are text-generation concerns,
	 * and an embedding request has neither a template nor a budget.
	 */
	[CONNECTION_TYPE.LOCAL_ONNX_EMBEDDINGS]: {
		type: CONNECTION_TYPE.LOCAL_ONNX_EMBEDDINGS,
		modality: "embeddings",
		// ⚠ Empty and not ABSENT. There is genuinely no host — the model runs in
		// this process and its weights live in the app data directory — but
		// omitting the key makes `baseUrl` optional across the whole union, and
		// every consumer of `CONNECTION_DEFAULTS[type].baseUrl` (the document
		// view's create form among them) then has to handle an undefined that
		// only one entry can produce. Empty is what OPENAI already says for
		// "nothing set yet", and the form below hides the field anyway.
		baseUrl: "",
		model: "",
		extraJson: {}
	},
	[CONNECTION_TYPE.OPENAI_EMBEDDINGS]: {
		type: CONNECTION_TYPE.OPENAI_EMBEDDINGS,
		modality: "embeddings",
		baseUrl: "",
		model: "",
		extraJson: {
			apiKey: ""
		}
	},
	[CONNECTION_TYPE.OLLAMA_EMBEDDINGS]: {
		type: CONNECTION_TYPE.OLLAMA_EMBEDDINGS,
		modality: "embeddings",
		baseUrl: "http://localhost:11434",
		model: "",
		extraJson: {}
	},
	/**
	 * The entity type, filed under its own modality for the same reason the
	 * three above are: `withConnectionDefaults` writes this into
	 * `connections.modality`, and a row without it lands in the LLM list and is
	 * offered for the chat star.
	 *
	 * `baseUrl` is empty rather than absent — see the local embeddings entry for
	 * why an omitted key is worse than an empty one here.
	 */
	[CONNECTION_TYPE.LOCAL_ONNX_NER]: {
		type: CONNECTION_TYPE.LOCAL_ONNX_NER,
		modality: "ner",
		baseUrl: "",
		model: "",
		extraJson: {}
	}
}

/**
 * OpenAI Chat presets used in ConnectionsSidebar.
 *
 * ## `slug`
 *
 * A stable key into `PRESET_CAPABILITIES` (connectionAdapters/manifest.ts), and
 * the only reason the preset layer of capability resolution ever fires. It is
 * NOT `value`: that is a display-order integer which would key nothing while
 * looking like it should, and it is not `name` either, which is a label people
 * rename.
 *
 * The slug is what stores "this connection is OpenRouter" on the row, which is
 * what lets its defaults be recomputed on edit and what "reset to preset
 * defaults" resets to. A preset with no capability entry needs no slug — absent
 * means "custom", which is the correct answer for a bare OpenAI-compatible URL
 * and for every row that predates this column.
 *
 * Adding a slug here without a matching key in `PRESET_CAPABILITIES` is
 * harmless; adding capabilities there without a slug here is what makes them
 * dead data, so add the pair together.
 */
export const OPENAI_COMPATIBLE_PRESETS = [
	{
		name: "Empty",
		value: 0,
		category: "custom",
		connectionDefaults: {
			baseUrl: "",
			promptFormat: PromptFormats.VICUNA,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Ollama",
		value: 1,
		category: "local",
		connectionDefaults: {
			baseUrl: "http://localhost:11434/v1/",
			promptFormat: PromptFormats.VICUNA,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "OpenRouter",
		slug: "openrouter",
		value: 3,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://openrouter.ai/api/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "OpenAI (Official)",
		slug: "openai-official",
		value: 4,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.openai.com/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.OPENAI_GPT4O,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "LocalAI",
		slug: "local-ai",
		value: 5,
		category: "local",
		connectionDefaults: {
			baseUrl: "http://localhost:8080/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "AnyScale",
		slug: "anyscale",
		value: 6,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.endpoints.anyscale.com/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Groq",
		slug: "groq",
		value: 7,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.groq.com/openai/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Together AI",
		slug: "together-ai",
		value: 8,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.together.xyz/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "DeepInfra",
		slug: "deepinfra",
		value: 9,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.deepinfra.com/v1/openai/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Fireworks AI",
		slug: "fireworks-ai",
		value: 10,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.fireworks.ai/inference/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Perplexity AI",
		slug: "perplexity-ai",
		value: 11,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.perplexity.ai/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "KoboldCPP",
		value: 12,
		category: "local",
		connectionDefaults: {
			baseUrl: "http://localhost:5001/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	// ── Experimental presets ──────────────────────────────────────────────
	// Added from their official OpenAI-compatibility endpoints, not yet
	// verified end-to-end against a live account/server by us — the request
	// shape and auth match the documented contract, but sampler param
	// support, streaming edge cases, etc. haven't been soak-tested the way
	// the presets above have. Report issues and we'll drop "Experimental".
	{
		name: "Mistral AI (Experimental)",
		slug: "mistral-ai",
		value: 13,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.mistral.ai/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "xAI Grok (Experimental)",
		slug: "xai-grok",
		value: 14,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.x.ai/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "DeepSeek (Experimental)",
		slug: "deepseek",
		value: 15,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.deepseek.com/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Google Gemini (Experimental)",
		slug: "google-gemini",
		value: 16,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Cohere (Experimental)",
		slug: "cohere",
		value: 17,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.cohere.ai/compatibility/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Novita AI (Experimental)",
		slug: "novita-ai",
		value: 18,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.novita.ai/openai/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Featherless AI (Experimental)",
		slug: "featherless-ai",
		value: 19,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://api.featherless.ai/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Morse",
		slug: "morse",
		value: 24,
		category: "cloud",
		connectionDefaults: {
			baseUrl: "https://inference.trymorse.ai/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "text-generation-webui (Experimental)",
		slug: "text-generation-webui",
		value: 20,
		category: "local",
		connectionDefaults: {
			baseUrl: "http://127.0.0.1:5000/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "vLLM (Experimental)",
		slug: "vllm",
		value: 21,
		category: "local",
		connectionDefaults: {
			baseUrl: "http://localhost:8000/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "SGLang (Experimental)",
		slug: "sglang",
		value: 22,
		category: "local",
		connectionDefaults: {
			baseUrl: "http://localhost:30000/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	},
	{
		name: "Aphrodite Engine (Experimental)",
		slug: "aphrodite-engine",
		value: 23,
		category: "local",
		connectionDefaults: {
			baseUrl: "http://localhost:2242/v1/",
			promptFormat: PromptFormats.OPENAI,
			tokenCounter: TokenCounterOptions.ESTIMATE,
			extraJson: {
				apiKey: ""
			}
		}
	}
]

/**
 * A preset slug's human name, for a sentence that has to say who decided
 * something — "The OpenRouter preset sets this", on the capability panel.
 *
 * Falls back to the slug itself rather than to an anonymous "a preset":
 * `PRESET_CAPABILITIES` can key a slug this list never offers (`anthropic` does
 * today, per the docblock above), and a name nobody recognises still answers
 * "who decided this" better than no name at all.
 */
export function presetLabel(slug: string | null | undefined): string {
	if (!slug) return "custom"
	return (
		OPENAI_COMPATIBLE_PRESETS.find(
			(p) => (p as { slug?: string }).slug === slug
		)?.name ?? slug
	)
}

// Helper function to get connection defaults by type
export function getConnectionDefaults(type: string): Record<string, any> {
	return CONNECTION_DEFAULTS[type] || {}
}

function isPlainObject(value: unknown): value is Record<string, any> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

function deepMerge<T>(base: T, override: Partial<T> | undefined | null): T {
	if (!isPlainObject(base) || !isPlainObject(override)) {
		return override === undefined ? base : (override as T)
	}
	const result: any = { ...base }
	for (const key of Object.keys(override)) {
		const overrideVal = (override as any)[key]
		if (overrideVal === undefined) continue
		result[key] =
			isPlainObject(overrideVal) && isPlainObject(result[key])
				? deepMerge(result[key], overrideVal)
				: overrideVal
	}
	return result
}

/**
 * Single source of truth for filling in a connection's missing fields with
 * its type's defaults (including nested extraJson/managedConfig fields).
 * Used both server-side, to persist backfilled defaults before a connection
 * is handed to the edit form, and by generation-time adapter code — so the
 * value a form displays always matches what generation actually falls back
 * to, instead of each side keeping its own separate copy of "the defaults."
 */
export function withConnectionDefaults<T extends { type: string }>(
	connection: T
): T {
	const defaults =
		CONNECTION_DEFAULTS[connection.type as keyof typeof CONNECTION_DEFAULTS]
	if (!defaults) return connection
	return deepMerge(defaults as any, connection as any)
}

/**
 * A JSON.stringify whose output doesn't depend on object key insertion
 * order — used to compare connection records for "did backfilling actually
 * change anything" (server) and "are there real unsaved changes" (client),
 * since plain JSON.stringify treats two logically-identical objects with
 * differently-ordered keys as different strings.
 */
export function stableStringify(value: any): string {
	if (value === null || typeof value !== "object")
		return JSON.stringify(value)
	if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`
	const keys = Object.keys(value).sort()
	return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`
}
