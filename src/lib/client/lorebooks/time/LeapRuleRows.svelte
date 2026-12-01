<script lang="ts">
	import { tick } from "svelte"
	import * as Icons from "@lucide/svelte"
	import Select from "$lib/client/components/inputs/Select.svelte"
	import InlineError from "$lib/client/components/InlineError.svelte"
	import {
		MAX_LEAP_ROWS,
		leapRowProblems,
		leapRowsOf,
		leapRuleOfRows,
		leapRuleWords
	} from "$lib/shared/lorebooks/leapRule"
	import type { StoryLeapRule } from "@serene-pub/sdk"

	/**
	 * The leap rule as a chain of rows: every N years, except every N, unless
	 * every N, and so on up to eight rows. The rows write the rule only after
	 * an edit; opening changes nothing. The last row is the only one that can
	 * be removed.
	 */
	let {
		rule = $bindable(),
		months
	}: {
		rule?: StoryLeapRule | null
		months: readonly { name: string }[]
	} = $props()

	const uid = $props.id()
	let rows = $state<(number | null)[]>(leapRowsOf(rule))

	// The rule dropped from outside (its month was removed) leaves no rows.
	$effect(() => {
		if (!rule && rows.length) rows = []
	})

	const lead = (i: number) => (i === 0 ? "Every" : i % 2 === 1 ? "except every" : "unless every")
	const baseNames = [
		"Leap day every how many years",
		"Except every how many years",
		"Unless every how many years"
	]
	const inputName = (i: number) =>
		i < 3
			? baseNames[i]
			: `Row ${i + 1}: ${i % 2 === 1 ? "except" : "unless"} every how many years`
	const month = $derived(rule?.month ?? 1)
	const problems = $derived(leapRowProblems(rows))
	const anyProblem = $derived(problems.some((p) => p !== null))
	/** The read-back of the last rule with no problem; while a row is invalid it stays, beside the problem, never a half-valid rule. */
	let lastWords = $state("")
	$effect(() => {
		if (!rule) lastWords = ""
		else if (!anyProblem) lastWords = leapRuleWords(rule, months)
	})
	const inputId = (i: number) => `${uid}-row-${i}`
	const rowLabel = (i: number) => `${lead(i)} ${rows[i] ?? "…"} years`

	function write() {
		rule = leapRuleOfRows(rows, month)
	}
	async function focusId(id: string) {
		await tick()
		document.getElementById(id)?.focus()
	}
	function addLeapDay() {
		rows = [4]
		rule = { every: 4, month: 1 }
		focusId(inputId(0))
	}
	function addException() {
		const previous = rows[rows.length - 1]
		rows = [...rows, previous ? previous * 2 : 2]
		write()
		focusId(inputId(rows.length - 1))
	}
	function removeLast() {
		rows = rows.slice(0, -1)
		write()
		focusId(rows.length ? inputId(rows.length - 1) : `${uid}-add`)
	}
	function setRow(i: number, el: HTMLInputElement) {
		const v = el.valueAsNumber
		rows[i] = Number.isFinite(v) ? Math.trunc(v) : null
		write()
	}
</script>

<div class="@container space-y-2">
	{#if !rows.length}
		<button
			type="button"
			id="{uid}-add"
			class="btn btn-sm preset-tonal-surface"
			onclick={addLeapDay}
		>
			<Icons.Plus size={14} aria-hidden="true" /> Add a leap day
		</button>
	{:else}
		<Select
			label="The month that takes the leap day"
			class="w-40 text-sm"
			options={months.map((m, i) => ({
				value: String(i + 1),
				label: m.name || `Month ${i + 1}`
			}))}
			value={String(month)}
			onValueChange={(v) => {
				if (!v) return
				rule = leapRuleOfRows(rows, Number(v))
			}}
		/>
		<ol class="flex flex-col gap-1.5">
			{#each rows as n, i (i)}
				<li class="space-y-1">
					<div class="flex flex-wrap items-center gap-2 text-sm">
						<span>{lead(i)}</span>
						<input
							id={inputId(i)}
							class="input preset-filled-surface-200-800 min-h-11 w-24 rounded-lg text-sm"
							type="number"
							min="1"
							step="1"
							inputmode="numeric"
							aria-label={inputName(i)}
							aria-invalid={problems[i] ? "true" : undefined}
							aria-describedby={problems[i] ? `${uid}-problem-${i}` : undefined}
							value={n}
							oninput={(e) => setRow(i, e.currentTarget)}
						/>
						<span>years</span>
						{#if i === rows.length - 1}
							<button
								type="button"
								class="btn-icon btn-icon-sm preset-tonal-surface min-h-11 min-w-11"
								aria-label={`Remove "${rowLabel(i)}"`}
								onclick={removeLast}
							>
								<Icons.X size={14} aria-hidden="true" />
							</button>
						{/if}
					</div>
					{#if problems[i]}
						<InlineError id="{uid}-problem-{i}">{problems[i]}</InlineError>
					{/if}
				</li>
			{/each}
		</ol>
		{#if rows.length < MAX_LEAP_ROWS}
			<button
				type="button"
				class="btn btn-sm preset-tonal-surface"
				onclick={addException}
			>
				<Icons.Plus size={14} aria-hidden="true" /> Add an exception
			</button>
		{/if}
		<p class="text-surface-700-300 text-sm" aria-live="polite">
			{lastWords}
		</p>
	{/if}
</div>
