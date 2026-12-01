<script lang="ts">
	/**
	 * Admin › Prompts › Add prompt: the add form. A prompt's fields are its
	 * step's, so a new one always starts as a copy of an existing prompt —
	 * pick it (grouped by step) and name the new one. The text is written on
	 * the change form the create lands on: "Save and continue editing" is the
	 * usual press.
	 *
	 * `?from=<id>` preselects the prompt to start from: the change form's
	 * Duplicate and "Save and add another" land here. The server makes the
	 * copy (`pipelines:libraryClonePrompt`, which answers with `createdId`)
	 * and keeps the name unique within the step.
	 */
	import * as Icons from "@lucide/svelte"
	import { useTypedSocket } from "$lib/client/sockets/typedSocket"
	import {
		requestWithInterest,
		useInterest
	} from "$lib/client/sockets/interest.svelte"
	import {
		adminGoto,
		adminPage,
		adminUnsavedEdits
	} from "$lib/client/admin/adminRouter.svelte"
	import { notify } from "$lib/client/utils/notify"
	import Select from "$lib/client/components/inputs/Select.svelte"
	import { pipelineChoices } from "./promptsAdmin"
	import AdminChangeForm, {
		type AdminSaveIntent
	} from "$lib/client/components/admin/AdminChangeForm.svelte"
	import AdminFieldset from "$lib/client/components/admin/AdminFieldset.svelte"
	import AdminField, {
		describedBy
	} from "$lib/client/components/admin/AdminField.svelte"

	type Prompt = Sockets.Pipelines.Library.LibraryPrompt
	type Pipeline = Sockets.Pipelines.Library.LibraryPipeline

	const socket = useTypedSocket()

	let prompts = $state<Prompt[]>([])
	let pipelines = $state<Pipeline[]>([])
	let loading = $state(true)
	let name = $state("")
	let startFrom = $state("")
	/** The Pipeline picker's value: a spec id, or "" for none. */
	let pipeline = $state("")
	$effect(() =>
		requestWithInterest("pipelines:library", {}, (res) => {
			prompts = (res.prompts ?? []) as Prompt[]
			pipelines = (res.pipelines ?? []) as Pipeline[]
			if (loading) {
				loading = false
				const from = adminPage.url.searchParams.get("from")
				if (from && prompts.some((p) => String(p.id) === from))
					baseStartFrom = startFrom = from
			}
		})
	)

	const source = $derived(prompts.find((p) => String(p.id) === startFrom))
	const options = $derived(
		[...prompts]
			.sort(
				(a, b) =>
					a.poolLabel.localeCompare(b.poolLabel) ||
					a.name.localeCompare(b.name)
			)
			.map((p) => ({
				value: String(p.id),
				label: p.name,
				group: p.poolLabel,
				hint: p.isImmutable ? "Built-in" : undefined
			}))
	)
	const choices = $derived(source ? pipelineChoices(source, pipelines) : [])
	// A pipeline is offered only for the pool it fits: another source resets it.
	$effect(() => {
		if (!choices.some((o) => o.value === pipeline)) pipeline = ""
	})
	/** The choices the page was left with: the preselected prompt, or what the last save left in place. Only a change from these is unsaved. */
	let baseStartFrom = $state("")
	let basePipeline = $state("")
	const dirty = $derived(
		!!name.trim() ||
			pipeline !== basePipeline ||
			startFrom !== baseStartFrom
	)
	/** True from the save's answer until the move it asks for has settled: the draft is the server's now, so leaving asks nothing. */
	let handedOff = $state(false)
	adminUnsavedEdits(() => dirty && !saving && !handedOff)

	let saving = $state(false)
	let pendingIntent: AdminSaveIntent | null = null
	let sourceError = $state<string | null>(null)
	let pipelineError = $state<string | null>(null)
	let formErrors = $state<string[]>([])

	function save(intent: AdminSaveIntent) {
		sourceError = source ? null : "Pick the prompt to start from."
		formErrors = []
		pipelineError = null
		if (!source) return
		saving = true
		pendingIntent = intent
		socket.emit("pipelines:libraryClonePrompt", {
			id: source.id,
			...(name.trim() ? { name: name.trim() } : {}),
			...(pipeline ? { createdForSpecId: Number(pipeline) } : {})
		})
	}
	useInterest<"pipelines:libraryClonePrompt">(
		"pipelines:libraryClonePrompt",
		(res) => {
			const intent = pendingIntent
			if (!intent) return
			pendingIntent = null
			saving = false
			const made = ((res.library?.prompts ?? []) as Prompt[]).find(
				(p) => p.id === res.createdId
			)
			notify.success({ title: `Added ${made?.name ?? "the prompt"}` })
			name = ""
			baseStartFrom = startFrom
			basePipeline = pipeline
			handedOff = true
			const moved =
				intent === "save"
					? adminGoto("/admin/prompts")
					: intent === "continue" && res.createdId
						? adminGoto(`/admin/prompts/${res.createdId}`, {
								replaceState: true
							})
						: adminGoto(
								`/admin/prompts/new${startFrom ? `?from=${startFrom}` : ""}`
							)
			void moved.finally(() => (handedOff = false))
		}
	)
	useInterest<"pipelines:libraryClonePrompt:error">(
		"pipelines:libraryClonePrompt:error",
		(res) => {
			if (!pendingIntent) return
			pendingIntent = null
			saving = false
			const error = res.error ?? "The prompt was not added."
			// The server's pipeline refusals (`assertPipelineUsesPool`), never a sentence that merely mentions pipelines.
			if (
				/no step that uses this prompt|pipeline is not installed|Pick a pipeline/.test(
					error
				)
			)
				pipelineError = error
			else formErrors = [error]
		}
	)
</script>

<AdminChangeForm
	mode="add"
	title="Add prompt"
	purpose="A new prompt starts as a copy of one already written for the same step; you change its text next."
	noun="prompt"
	changelistHref="/admin/prompts"
	changelistLabel="Prompts"
	dirty={dirty && !handedOff}
	{saving}
	errors={formErrors}
	fieldErrors={{
		"prompt-new-source": sourceError,
		"prompt-new-pipeline": pipelineError
	}}
	onSave={save}
>
	<AdminFieldset title="Prompt">
		<div class="grid gap-4 @min-[36rem]/content:grid-cols-2">
			<AdminField
				id="prompt-new-source"
				label="Start from"
				required
				error={sourceError}
				help="Its step decides where the new prompt is offered; its text is copied."
			>
				<Select
					label="Start from"
					labelHidden
					{options}
					bind:value={startFrom}
					placeholder={loading ? "Loading prompts…" : "Pick a prompt"}
					invalid={!!sourceError}
					describedBy={describedBy(
						"prompt-new-source",
						!!sourceError
					)}
				/>
			</AdminField>
			<AdminField
				id="prompt-new-name"
				label="Name"
				help={source
					? `Left empty: "${source.name} (copy)".`
					: "Unique within its step."}
			>
				<input
					id="prompt-new-name"
					class="input"
					type="text"
					bind:value={name}
					aria-describedby={describedBy("prompt-new-name", false)}
				/>
			</AdminField>
			{#if source}
				<AdminField
					id="prompt-new-pipeline"
					label="Pipeline"
					error={pipelineError}
					help="Offered to session owners on this pipeline's steps; other pipelines stop offering it."
				>
					<Select
						label="Pipeline"
						labelHidden
						options={choices}
						bind:value={pipeline}
						invalid={!!pipelineError}
						describedBy={describedBy(
							"prompt-new-pipeline",
							!!pipelineError
						)}
					/>
				</AdminField>
			{/if}
		</div>
		{#if source}
			<p class="text-surface-600-400 flex items-center gap-1.5 text-xs">
				<Icons.Info size={14} aria-hidden="true" />
				Step: {source.poolLabel}
			</p>
		{/if}
	</AdminFieldset>
</AdminChangeForm>
