<script lang="ts">
	import { onMount } from "svelte"
	import { t } from "$lib/client/i18n/state.svelte"
	import type { ModelFacts } from "$lib/shared/connections/modelFacts"
	import {
		readStoredMemoryTier,
		type MemoryTier
	} from "$lib/client/components/connections/memoryTier"
	import { detectedMemoryTier } from "$lib/client/components/connections/hardwarePicks"
	import { useMachineHardware } from "$lib/client/components/connections/useMachineHardware.svelte"
	import {
		bestFitIndex,
		bestFitReason,
		detectedModelRow,
		scrollCue
	} from "./detectedModelRows"

	/**
	 * The onboarding step's model list: the short name and size of each model,
	 * and the largest one that fits the computer's memory marked Recommended.
	 * The stored memory tier is never written here. The marked model is
	 * preselected, once the mark exists, until the person picks a row
	 * themselves; their own pick is never replaced. With no mark the
	 * caller's own default (the first row) stays.
	 */
	interface Props {
		models: { model: string; name: string; facts?: ModelFacts | null }[]
		/** The chosen `model` string. */
		selected?: string
		disabled: boolean
	}

	let { models, selected = $bindable(""), disabled }: Props = $props()

	// The tier is read as the finder reads it (`ModelFinderView`): the
	// person's own answer wins; the detected one is proposed with its reason.
	// `localStorage` does not exist during SSR, so it is read in an effect.
	let pickedTier = $state<MemoryTier | null>(null)
	$effect(() => {
		pickedTier = readStoredMemoryTier()
	})
	const hardware = useMachineHardware()
	const detected = $derived(detectedMemoryTier(hardware.current))
	const tier = $derived<MemoryTier>(pickedTier ?? detected?.tier ?? "unsure")
	const tierReason = $derived(
		pickedTier == null ? (detected?.reason ?? null) : null
	)

	const rows = $derived(
		models.map((m) => ({ model: m.model, ...detectedModelRow(m) }))
	)
	const marked = $derived(bestFitIndex(models, tier))
	const markedModel = $derived(marked >= 0 ? models[marked].model : null)
	/** The person chose a row themselves: their pick stands over the mark. */
	let picked = $state(false)
	const REASON_ID = "wizard-detected-model-reason"

	// Same card as `+page.svelte` `CHOICE_CARD`. The list stands on the
	// wizard card (`preset-filled-surface-200-800`), so the scroll cue's fade
	// ends in that ground.
	const CHOICE_CARD =
		"bg-surface-50-950 border-surface-200-800 hover:bg-surface-100-900 flex w-full min-w-0 items-start gap-4 rounded-[14px] border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60"

	// Row height: p-3 is 12px twice (24), the name line `leading-5` is 20, the
	// fact line `leading-4` is 16, the border is 1px twice (2): 62px = 3.875rem.
	// Every row is that tall, marked or not: the Recommended chip is `h-5`, the
	// name line's own height, and the reason is said under the list (picker
	// rule: the reason stays visible, never in the row). Four rows and three 8px gaps are 248 + 24 = 272px, plus the list's
	// own 2px padding top and bottom: 276px = 17.25rem, the list's max height.
	let list = $state<HTMLDivElement | null>(null)
	let cue = $state({ overflows: false, atEnd: true })
	function measure() {
		if (list) cue = scrollCue(list)
	}
	onMount(() => {
		measure()
		if (typeof ResizeObserver === "undefined" || !list) return
		const observer = new ResizeObserver(measure)
		observer.observe(list)
		return () => observer.disconnect()
	})
	$effect(() => {
		void models.length
		void marked
		measure()
	})

	// The mark depends on hardware facts that arrive after the list, so the
	// preselect waits for it. It selects and scrolls to the marked row each
	// time the mark lands on a new model, until the person picks one.
	let scrolledTo: string | null = null
	$effect(() => {
		if (picked || markedModel == null) return
		if (selected !== markedModel) selected = markedModel
		if (scrolledTo === markedModel || !list) return
		scrolledTo = markedModel
		const row = list.querySelector<HTMLElement>(
			`[data-model-row="${CSS.escape(markedModel)}"]`
		)
		if (!row) return
		list.scrollTop +=
			row.getBoundingClientRect().top - list.getBoundingClientRect().top
		measure()
	})
</script>

<fieldset class="mx-auto flex w-full max-w-md flex-col gap-2" {disabled}>
	<legend class="mb-2 text-sm font-semibold">
		{t("Choose the model that writes the replies")}
	</legend>
	<div class="relative">
		<div
			bind:this={list}
			onscroll={measure}
			class="flex max-h-[17.25rem] flex-col gap-2 overflow-y-auto p-0.5"
		>
			{#each rows as row, i (row.model)}
				<label
					title={row.identifier}
					data-model-row={row.model}
					class="{CHOICE_CARD} has-[:checked]:border-primary-500 has-[:checked]:ring-primary-500 min-h-[3.875rem] cursor-pointer items-center !p-3 has-[:checked]:ring-1"
				>
					<input
						type="radio"
						class="radio shrink-0"
						name="wizard-detected-model"
						value={row.model}
						aria-describedby={i === marked && selected === markedModel
							? REASON_ID
							: undefined}
						bind:group={selected}
						onclick={() => (picked = true)}
					/>
					<span class="flex min-w-0 flex-1 flex-col">
						<span class="flex items-center gap-2">
							<span
								class="min-w-0 truncate text-sm leading-5 font-semibold"
							>
								{row.name}
							</span>
							{#if i === marked}
								<span
									class="chip preset-tonal-primary inline-flex h-5 shrink-0 items-center rounded-full !py-0 text-xs leading-5 font-normal"
								>
									{t("Recommended")}
								</span>
							{/if}
						</span>
						{#if row.factLine}
							<span
								class="text-surface-600-400 truncate text-xs leading-4"
							>
								{row.factLine}
							</span>
						{/if}
					</span>
				</label>
			{/each}
		</div>
		{#if cue.overflows && !cue.atEnd}
			<div
				aria-hidden="true"
				class="pointer-events-none absolute inset-x-0 bottom-0 h-8"
				style="background: linear-gradient(to bottom, transparent, light-dark(var(--color-surface-200), var(--color-surface-800)))"
			></div>
		{/if}
	</div>
	{#if marked >= 0 && selected === markedModel}
		<p id={REASON_ID} class="text-xs">
			{bestFitReason(tier, tierReason)}
		</p>
	{/if}
	{#if cue.overflows && !cue.atEnd}
		<p class="text-surface-600-400 text-xs">
			{t("{n} models. Scroll the list to see them all.").replace(
				"{n}",
				() => String(models.length)
			)}
		</p>
	{/if}
	<p class="text-surface-600-400 text-xs">
		{t("You can switch models later in Connections.")}
	</p>
</fieldset>
