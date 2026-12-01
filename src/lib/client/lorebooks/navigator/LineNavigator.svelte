<script lang="ts">
	/**
	 * The full view of a lorebook's lines: the drawing beside the same list and
	 * reading side the picker shows, with one selection between them. Lines the
	 * drawing cannot place are listed under Undated. The view measures its own
	 * box: unless the drawing's own share (the box less the side column and the
	 * gap) is at least the drawing's minimum width, it shows the list and the
	 * reading side only, and the drawing is never mounted.
	 */
	import type { Snippet } from "svelte"
	import ListGroupLabel from "$lib/client/components/panels/ListGroupLabel.svelte"
	import * as Icons from "@lucide/svelte"
	import {
		formatDate,
		type StoryCalendar,
		type StoryDate
	} from "$lib/shared/lorebooks/storyDate"
	import { lineColumns } from "$lib/shared/lorebooks/lineColumns"
	import LineDrawing from "./LineDrawing.svelte"
	import PlayedOrderOverlay from "./PlayedOrderOverlay.svelte"
	import CastMemoryOverlay from "./CastMemoryOverlay.svelte"
	import type { MemoryDrawing } from "$lib/shared/lorebooks/castMemoryBands"
	import {
		castMemoryRefusal,
		type CastMemory
	} from "$lib/shared/lorebooks/castMemory"
	import { readDirection, rememberDirection } from "./direction"
	import {
		drawingFits,
		rowLabel,
		type DrawingOrientation
	} from "./lineDrawing"
	import type { LineNode as TreeLine } from "./lineTree"

	interface Props {
		branches: readonly Sockets.Amendments.Branch[]
		presents: Sockets.Lorebooks.BookStoryTime["presents"] | null
		spans: Sockets.Lorebooks.LineSpans.Response | null
		calendar: StoryCalendar | null
		lines: readonly TreeLine[]
		/** The line being read. */
		selected: number | null
		inUse: number | null
		/** The date the date cursor marks, Left to right only. */
		cursor: StoryDate | null
		onselect: (id: number | null) => void
		/** Told whether the list must carry the Undated group: it does when the drawing is not shown. */
		list: Snippet<[boolean]>
		panel: Snippet
		/** The session's played dates, when the navigator is opened from a session; the Played order toggle shows only with some. */
		played?: Sockets.Sessions.PlayedDates.Response | null
		/** The line the session reads now; the played dates are drawn on it. */
		playedLine?: number | null
		/** The cast workspace's Memory drawing; the line picker passes it only when opened from a Memory fold. */
		memoryDrawing?: MemoryDrawing | null
	}

	let {
		branches,
		presents,
		spans,
		calendar,
		lines,
		selected,
		inUse,
		cursor,
		onselect,
		list,
		panel,
		played = null,
		playedLine = null,
		memoryDrawing = null
	}: Props = $props()

	/** Read synchronously: this view is only loaded on the client, so the drawing never mounts in the wrong direction first. */
	let orientation = $state<DrawingOrientation>(readDirection())
	function choose(next: DrawingOrientation) {
		orientation = next
		rememberDirection(next)
	}

	let width = $state(0)
	let rem = $state(16)
	$effect(() => {
		const size = parseFloat(
			getComputedStyle(document.documentElement).fontSize
		)
		if (size > 0) rem = size
	})
	const wide = $derived(drawingFits(width, rem))

	/** Played order: off by default, never remembered; `chosen` is the `n` of the chosen played date. */
	let showPlayed = $state(false)
	let chosen = $state<number | null>(null)
	const present = $derived(wide && !!played && played.dates.length > 0)
	const showing = $derived(present && showPlayed)

	const model = $derived(
		lineColumns(
			branches,
			spans?.lines ?? null,
			presents,
			calendar,
			showing && played ? played.dates.map((d) => d.date) : null
		)
	)
	const spell = (d: Parameters<typeof formatDate>[0]) =>
		formatDate(d, calendar)
	const playedLineName = $derived(
		lines.find((l) => l.branchId === playedLine)?.name ?? "Main"
	)

	/** Memory: the other members drawn are off at every mount and never remembered; the opened member is always drawn. */
	let toggled = $state<number[]>([])
	let chosenMember = $state<number | null>(null)
	let memoryRefusal = $state<string | null>(null)
	const chosenCast = $derived(
		chosenMember ?? memoryDrawing?.opened.castId ?? null
	)
	const drawnCast = $derived(
		memoryDrawing
			? [
					memoryDrawing.opened.castId,
					...toggled.filter((id) =>
						memoryDrawing.others.some((m) => m.castId === id)
					)
				]
			: []
	)
	const lineName = (id: number | null) =>
		lines.find((l) => l.branchId === id)?.name ?? "Main"
	const toggleCast = (castId: number) => {
		toggled = toggled.includes(castId)
			? toggled.filter((id) => id !== castId)
			: [...toggled, castId]
	}
	async function saveMemory(part: Partial<CastMemory>): Promise<boolean> {
		const drawing = memoryDrawing
		if (!drawing?.onSave) return false
		const refused = castMemoryRefusal({ ...drawing.opened.memory, ...part })
		if (refused) {
			memoryRefusal = refused
			return false
		}
		try {
			await drawing.onSave(part)
		} catch (err) {
			memoryRefusal = err instanceof Error ? err.message : String(err)
			return false
		}
		memoryRefusal = null
		return true
	}
	const memoryProps = $derived(
		memoryDrawing
			? {
					branches,
					drawing: memoryDrawing,
					drawn: drawnCast,
					chosen: chosenCast,
					onchoose: (castId: number) => (chosenMember = castId),
					calendar,
					lineName,
					...(memoryDrawing.onSave ? { onsave: saveMemory } : {})
				}
			: null
	)

	const undated = $derived(
		model.undated.flatMap((id) => {
			const line = lines.find((l) => l.branchId === id)
			return line ? [line] : []
		})
	)
</script>

<div
	class="@container/line-navigator h-full min-h-0"
	bind:clientWidth={width}
	data-testid="line-navigator"
>
	<div class="flex h-full min-h-0 gap-4 {wide ? 'flex-row' : 'flex-col'}">
		{#if wide}
			<div class="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
				<div class="flex shrink-0 justify-end gap-2">
					{#if present}
						<button
							type="button"
							class="btn btn-sm min-h-11 {showPlayed
								? 'preset-pressed'
								: 'preset-tonal-surface'}"
							aria-pressed={showPlayed}
							data-testid="played-order-toggle"
							onclick={() => (showPlayed = !showPlayed)}
						>
							<Icons.Route size={15} aria-hidden="true" />
							Played order
						</button>
					{/if}
					<div
						class="border-surface-200-800 flex overflow-hidden rounded-md border"
						role="group"
						aria-label="Drawing direction"
						data-testid="line-direction"
					>
						<button
							type="button"
							class="btn btn-sm min-h-11 min-w-11 rounded-none {orientation ===
							'vertical'
								? 'preset-pressed'
								: 'preset-tonal-surface'}"
							aria-pressed={orientation === "vertical"}
							title="Top to bottom"
							aria-label="Top to bottom"
							onclick={() => choose("vertical")}
						>
							<Icons.ArrowDown size={15} aria-hidden="true" />
						</button>
						<button
							type="button"
							class="btn btn-sm min-h-11 min-w-11 rounded-none {orientation ===
							'horizontal'
								? 'preset-pressed'
								: 'preset-tonal-surface'}"
							aria-pressed={orientation === "horizontal"}
							title="Left to right"
							aria-label="Left to right"
							onclick={() => choose("horizontal")}
						>
							<Icons.ArrowRight size={15} aria-hidden="true" />
						</button>
					</div>
				</div>
				<div class="min-h-0 flex-1">
					<LineDrawing
						{model}
						{lines}
						{selected}
						{inUse}
						{calendar}
						{onselect}
						{orientation}
						{cursor}
						played={showing && played
							? {
									dates: played.dates,
									line: playedLine,
									chosen,
									onchoose: (n) => (chosen = n)
								}
							: null}
						memory={memoryProps}
					/>
				</div>
				{#if showing && played}
					<PlayedOrderOverlay
						part="list"
						dates={played.dates}
						{chosen}
						onchoose={(n) => (chosen = n)}
						{calendar}
						lineName={playedLineName}
						total={played.total}
						undated={played.undated}
						placed={model.columns.some((c) => c.id === playedLine)}
					/>
				{/if}
				{#if undated.length}
					<section
						class="flex max-h-48 shrink-0 flex-col gap-1 overflow-y-auto"
					>
						<ListGroupLabel label="Undated" />
						<p class="text-surface-600-400 px-3 text-xs">
							Nothing on these lines is dated, so the drawing has
							no place for them.
						</p>
						{#each undated as line (line.value)}
							<button
								type="button"
								class="hover:preset-tonal focus-visible:outline-primary-500 flex min-h-11 items-center gap-2 rounded-md px-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2"
								data-testid="line-undated-row"
								aria-label={rowLabel(line, {
									inUse,
									timeline: true,
									spell
								})}
								aria-current={selected === line.branchId
									? "true"
									: undefined}
								onclick={() => onselect(line.branchId)}
							>
								<span
									class="truncate text-sm {selected ===
									line.branchId
										? 'sidebar-row-active rounded-full px-2 font-semibold'
										: ''}"
								>
									{line.name}
								</span>
								{#if line.branchId === inUse}
									<span
										class="chip preset-tonal shrink-0 text-xs"
									>
										In use
									</span>
								{/if}
							</button>
						{/each}
					</section>
				{/if}
			</div>
		{/if}
		<div
			class="flex flex-col gap-4 {wide
				? 'min-h-0 w-[24rem] shrink-0 overflow-y-auto'
				: ''}"
		>
			{#if memoryDrawing}
				<CastMemoryOverlay
					part="list"
					{branches}
					drawing={memoryDrawing}
					{calendar}
					{lineName}
					toggles={wide}
					drawn={drawnCast}
					ontoggle={toggleCast}
					chosen={chosenCast}
					onchoose={(castId) => (chosenMember = castId)}
					refusal={memoryRefusal}
				/>
			{/if}
			{@render list(!wide)}
			{@render panel()}
		</div>
	</div>
</div>
