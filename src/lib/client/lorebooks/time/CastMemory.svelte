<!--
	@component
	CastMemory — the **Memory** fold of a cast version: *Remembers as of* (a
	line of the lorebook and a story date on it) and *Nothing before* (a story
	date). Both are empty by default; then the character reads as the session
	does. The fold edits the version it is given: Save sends the values a person
	set, Clear sends `null` for one value at once. A value with nothing stored
	shows no date, never the present or any default.

	The host mounts it only for an owner's lorebook that keeps a timeline, with
	advanced controls on, and keys it by the version shown. A refusal, the
	server's or the pure check's, reads once as its sentence; this view never
	toasts.
-->
<script lang="ts">
	import { untrack } from "svelte"
	import * as Icons from "@lucide/svelte"
	import FieldHelp from "$lib/client/components/FieldHelp.svelte"
	import InlineError from "$lib/client/components/InlineError.svelte"
	import Select, {
		type SelectOption
	} from "$lib/client/components/inputs/Select.svelte"
	import StoryDateField from "$lib/client/components/inputs/StoryDateField.svelte"
	import {
		castMemoryRefusal,
		type CastMemory
	} from "$lib/shared/lorebooks/castMemory"
	import type {
		StoryCalendar,
		StoryClock,
		StoryDate
	} from "$lib/shared/lorebooks/storyDate"

	interface Props {
		/** The shown version's stored Memory. */
		memory: CastMemory
		/** The lorebook's lines, main first; `id` null is main. */
		lines: readonly { id: number | null; name: string }[]
		calendar: StoryCalendar | null
		/** A shared or provided lorebook: values are shown, nothing is saved. */
		readOnly?: boolean
		/** The shown version is the one in force at the lorebook's present. */
		inForce: boolean
		/** Saves the given keys of the Memory; rejects with the server's sentence. */
		onSave: (memory: Partial<CastMemory>) => Promise<unknown>
		/** Opens the lines dialog with this Memory drawn; absent, no button. */
		onShowOnLines?: () => void
	}

	let {
		memory,
		lines,
		calendar,
		readOnly = false,
		inForce,
		onSave,
		onShowOnLines
	}: Props = $props()

	const uid = $props.id()

	const MAIN = "main"
	const lineValue = (id: number | null) => (id == null ? MAIN : String(id))
	const branchOf = (value: string | null | undefined): number | null =>
		!value || value === MAIN ? null : Number(value)

	const options = $derived<SelectOption[]>(
		lines.map((l) => ({ value: lineValue(l.id), label: l.name }))
	)

	const stored = $derived(memory)
	// svelte-ignore state_referenced_locally
	let asLine = $state<string>(
		lineValue(memory.remembersAsOf?.branchId ?? null)
	)
	// svelte-ignore state_referenced_locally
	let asDate = $state.raw<StoryClock | null>(
		memory.remembersAsOf?.date ?? null
	)
	let asProblem = $state<string | null>(null)
	let asTouched = $state(false)
	// svelte-ignore state_referenced_locally
	let barDate = $state.raw<StoryClock | null>(memory.nothingBefore ?? null)
	let barProblem = $state<string | null>(null)
	let barTouched = $state(false)
	let busy = $state(false)
	let error = $state<string | null>(null)

	/** The line the box shows: a line that is gone reads as main. */
	const lineShown = $derived(
		options.some((o) => o.value === asLine) ? asLine : MAIN
	)

	const same = (a: StoryDate | null, b: StoryDate | null) =>
		a === b ||
		(!!a &&
			!!b &&
			a.year === b.year &&
			(a.month ?? null) === (b.month ?? null) &&
			(a.day ?? null) === (b.day ?? null))
	const dateOf = (c: StoryClock): StoryDate => ({
		year: c.year,
		month: c.month ?? null,
		day: c.day ?? null
	})

	/** A person changed it: typed in it, picked a line, or moved off what it showed. */
	const asDirty = $derived(
		asTouched ||
			(stored.remembersAsOf
				? asLine !== lineValue(stored.remembersAsOf.branchId) ||
					!same(asDate, stored.remembersAsOf.date)
				: false)
	)
	const barDirty = $derived(
		barTouched ||
			(stored.nothingBefore
				? !same(barDate, stored.nothingBefore)
				: false)
	)
	const canSave = $derived(
		!readOnly &&
			!busy &&
			(asDirty || barDirty) &&
			!(asDirty && (asProblem || !asDate)) &&
			!(barDirty && (barProblem || !barDate))
	)

	// A stored Memory that changes on the wire (a save, a delete of a line) is
	// what the fields show; nothing typed outlives it.
	// svelte-ignore state_referenced_locally
	let seeded = JSON.stringify(memory)
	$effect(() => {
		const key = JSON.stringify(memory)
		untrack(() => {
			if (key === seeded) return
			seeded = key
			asLine = lineValue(memory.remembersAsOf?.branchId ?? null)
			asDate = memory.remembersAsOf?.date ?? null
			barDate = memory.nothingBefore ?? null
			asTouched = false
			barTouched = false
		})
	})

	// A line the box names that is absent from the lorebook's lines reads as main.
	$effect(() => {
		const known = options.some((o) => o.value === untrack(() => asLine))
		if (!known) untrack(() => (asLine = MAIN))
	})

	async function send(part: Partial<CastMemory>) {
		busy = true
		error = null
		try {
			await onSave(part)
			// A cleared value leaves no draft behind, valid or not.
			if (part.remembersAsOf === null) {
				asDate = null
				asLine = MAIN
			}
			if (part.nothingBefore === null) barDate = null
			asTouched = false
			barTouched = false
		} catch (err) {
			error = err instanceof Error ? err.message : String(err)
		} finally {
			busy = false
		}
	}

	function save() {
		if (!canSave) return
		const part: Partial<CastMemory> = {}
		if (asDirty && asDate)
			part.remembersAsOf = {
				branchId: branchOf(asLine),
				date: dateOf(asDate)
			}
		if (barDirty && barDate) part.nothingBefore = dateOf(barDate)
		const refusal = castMemoryRefusal({ ...stored, ...part })
		if (refusal) {
			error = refusal
			return
		}
		void send(part)
	}
</script>

<details class="min-w-0" data-cast-memory>
	<summary class="cursor-pointer text-sm font-semibold">Memory</summary>
	<div class="mt-2 flex min-w-0 flex-col gap-4">
		{#if !inForce}
			<!-- 🚧 ★ Provisional copy: the owner has not seen this sentence. -->
			<FieldHelp data-cast-memory-not-in-force>
				This version is not the one in force at the story's present; its
				Memory applies when it is.
			</FieldHelp>
		{/if}

		{#if onShowOnLines}
			<div>
				<!-- 🚧 ★ Provisional copy: the owner has not seen this label. -->
				<button
					type="button"
					class="btn btn-sm preset-tonal-surface min-h-11"
					data-cast-memory-lines
					onclick={onShowOnLines}
				>
					<Icons.GitBranch size={15} aria-hidden="true" />
					Show on the lines
				</button>
			</div>
		{/if}

		<fieldset
			class="flex min-w-0 flex-col gap-2"
			disabled={readOnly}
			data-cast-memory-remembers
		>
			<div
				class="flex min-w-0 flex-col gap-2"
				oninput={() => (asTouched = true)}
				onchange={() => (asTouched = true)}
			>
				<Select
					label="Line"
					class="w-56 text-sm"
					{options}
					value={lineShown}
					disabled={readOnly}
					onValueChange={(v) => {
						if (!v) return
						asLine = v
						asTouched = true
					}}
				/>
				<StoryDateField
					bind:value={asDate}
					bind:problem={asProblem}
					{calendar}
					legend="Remembers as of"
					describedBy="{uid}-as-help"
				/>
			</div>
			<!-- 🚧 ★ Provisional copy: the owner has not seen this sentence. -->
			<FieldHelp id="{uid}-as-help">
				When this character speaks, they read the lorebook on this line
				as of this date.
			</FieldHelp>
			{#if stored.remembersAsOf && !readOnly}
				<div>
					<button
						type="button"
						class="btn btn-sm preset-tonal-surface"
						disabled={busy}
						data-cast-memory-clear="remembers"
						onclick={() => void send({ remembersAsOf: null })}
					>
						Clear
					</button>
				</div>
			{/if}
		</fieldset>

		<fieldset
			class="flex min-w-0 flex-col gap-2"
			disabled={readOnly}
			data-cast-memory-nothing-before
		>
			<div
				class="min-w-0"
				oninput={() => (barTouched = true)}
				onchange={() => (barTouched = true)}
			>
				<StoryDateField
					bind:value={barDate}
					bind:problem={barProblem}
					{calendar}
					legend="Nothing before"
					describedBy="{uid}-bar-help"
				/>
			</div>
			<!-- 🚧 ★ Provisional copy: the owner has not seen this sentence. -->
			<FieldHelp id="{uid}-bar-help">
				When this character speaks, events before this date are left out of
				what they read.
			</FieldHelp>
			{#if stored.nothingBefore && !readOnly}
				<div>
					<button
						type="button"
						class="btn btn-sm preset-tonal-surface"
						disabled={busy}
						data-cast-memory-clear="nothing-before"
						onclick={() => void send({ nothingBefore: null })}
					>
						Clear
					</button>
				</div>
			{/if}
		</fieldset>

		{#if error}
			<InlineError data-cast-memory-error>{error}</InlineError>
		{/if}
		{#if !readOnly}
			<div>
				<button
					type="button"
					class="btn btn-sm preset-filled-primary-500"
					disabled={!canSave}
					data-cast-memory-save
					onclick={save}
				>
					Save
				</button>
			</div>
		{/if}
	</div>
</details>
