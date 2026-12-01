<script lang="ts">
	/**
	 * A lorebook's lines drawn against its dates, oldest first: each line a rail
	 * in its drawing column, dots for dated points, a ring for its present, a
	 * dashed tail; each fork leaves its parent at the date it forked; a date
	 * ruler behind. Drawing is reading only: the host owns the selection and
	 * this reports a pick. The flow library is set up as the pipeline map sets
	 * it up (editing behaviours off, controls, minimap); the layout engine is
	 * never loaded. It opens at `openingViewport` (the whole drawing, never
	 * zoomed out past the readable floor) and the Fit control keeps to the same
	 * floor. Every line stays in the DOM so Tab reaches each one.
	 */
	import { onMount, setContext, untrack } from "svelte"
	import {
		SvelteFlow,
		Controls,
		MiniMap,
		ViewportPortal,
		type ColorMode,
		type Edge,
		type Node,
		type Viewport
	} from "@xyflow/svelte"
	import "@xyflow/svelte/dist/style.css"
	import {
		formatDate,
		type StoryCalendar,
		type StoryDate
	} from "$lib/shared/lorebooks/storyDate"
	import type { LineColumns } from "$lib/shared/lorebooks/lineColumns"
	import type { LineNode as TreeLine } from "./lineTree"
	import type { PlayedDate } from "$lib/shared/lorebooks/playedOrder"
	import type { MemoryDrawing } from "$lib/shared/lorebooks/castMemoryBands"
	import type { CastMemory } from "$lib/shared/lorebooks/castMemory"
	import type { LineBranch } from "$lib/shared/lorebooks/lineReading"
	import LineNode from "./LineNode.svelte"
	import PlayedOrderOverlay from "./PlayedOrderOverlay.svelte"
	import CastMemoryOverlay from "./CastMemoryOverlay.svelte"
	import ForkEdge from "./ForkEdge.svelte"
	import {
		DRAWING_COLUMN_PX,
		DRAWING_CONTEXT_KEY,
		MINIMAP_HEIGHT,
		MINIMAP_WIDTH,
		OPENING_CEILING,
		OPENING_FLOOR,
		ROW_PX,
		TICK_PX,
		boundsOf,
		cursorAt,
		fitPadding,
		focusPointOf,
		lineDrawing,
		minimapNodeClass,
		openingViewport,
		thinTicks,
		type DrawingOrientation,
		type ForkEdgeData,
		type LineDrawingContext,
		type LineNodeData
	} from "./lineDrawing"

	/** The Memory drawing part's props beyond the model and the orientation. */
	interface MemoryDrawingProps {
		branches: readonly LineBranch[]
		drawing: MemoryDrawing
		drawn: readonly number[]
		chosen: number | null
		onchoose: (castId: number) => void
		calendar: StoryCalendar | null
		lineName: (id: number | null) => string
		onsave?: (part: Partial<CastMemory>) => Promise<boolean>
	}

	interface Props {
		model: LineColumns
		/** The tree's lines (`linesOf(tree)`), for each node's name and label. */
		lines: readonly TreeLine[]
		/** The selected line's id (null is main); undefined when none is selected. */
		selected: number | null | undefined
		inUse: number | null
		calendar: StoryCalendar | null
		onselect: (id: number | null) => void
		orientation?: DrawingOrientation
		/** The date the date cursor marks (Left to right only); none draws no cursor. */
		cursor?: StoryDate | null
		/** Played order drawn over the lines; none draws nothing. */
		played?: {
			dates: PlayedDate[]
			line: number | null
			chosen: number | null
			onchoose: (n: number) => void
		} | null
		/** Cast members' Memory drawn over the lines; none draws nothing. */
		memory?: MemoryDrawingProps | null
	}

	let {
		model,
		lines,
		selected,
		inUse,
		calendar,
		onselect,
		orientation = "vertical",
		cursor = null,
		played = null,
		memory = null
	}: Props = $props()

	const drawn = $derived(
		lineDrawing(model, {
			orientation,
			lines,
			inUse,
			spell: (d) => formatDate(d, calendar)
		})
	)
	let nodes = $state.raw<Node<LineNodeData, "line">[]>([])
	let edges = $state.raw<Edge<ForkEdgeData, "fork">[]>([])
	$effect.pre(() => {
		nodes = drawn.nodes
		edges = drawn.edges
	})
	/** The shape of the drawing: a change re-mounts the flow so it fits again. */
	const shapeKey = $derived(
		orientation +
			drawn.nodes
				.map((n) => `${n.id}@${n.position.x},${n.position.y}`)
				.join("|")
	)

	let viewport = $state<Viewport>({ x: 0, y: 0, zoom: 1 })
	const zoom = $derived(viewport.zoom || 1)

	setContext<LineDrawingContext>(DRAWING_CONTEXT_KEY, {
		get selected() {
			return selected
		},
		get inUse() {
			return inUse
		},
		get zoom() {
			return zoom
		},
		get viewportX() {
			return viewport.x
		},
		get viewportY() {
			return viewport.y
		},
		onselect: (id) => onselect(id)
	})

	const nodeTypes = { line: LineNode }
	const edgeTypes = { fork: ForkEdge }

	/** The app forces its own theme; the drawing follows it, not the OS. */
	let colorMode = $state<ColorMode>("dark")
	onMount(() => {
		const read = () =>
			(colorMode =
				document.documentElement.getAttribute("data-mode") === "light"
					? "light"
					: "dark")
		read()
		const mo = new MutationObserver(read)
		mo.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["data-mode"]
		})
		return () => mo.disconnect()
	})

	const vertical = $derived(orientation === "vertical")
	const padding = $derived(fitPadding(orientation))
	/** Fit everything, never past the readable floor or beyond 1:1. */
	const fitOptions = $derived({
		padding,
		minZoom: OPENING_FLOOR,
		maxZoom: OPENING_CEILING
	})

	let host = $state<HTMLDivElement | null>(null)
	/** The drawing's box, measured once mounted; the opening view needs it. */
	let box = $state({ width: 0, height: 0 })
	let measured = $state(false)
	onMount(() => {
		if (!host) return
		const read = () => {
			box = { width: host!.clientWidth, height: host!.clientHeight }
		}
		read()
		measured = true
		const ro = new ResizeObserver(read)
		ro.observe(host)
		return () => ro.disconnect()
	})
	/** Undefined while the box has no size (the flow then fits itself). Read once per mount of the flow. */
	const opening = $derived(
		box.width > 0 && box.height > 0
			? openingViewport({
					bounds: boundsOf(drawn.nodes),
					box,
					padding,
					focus: focusPointOf(drawn.nodes, selected)
				})
			: undefined
	)
	/** A bound viewport outranks `initialViewport`, so the opening view is written to it as the flow (re)mounts. */
	$effect.pre(() => {
		void shapeKey
		if (!measured) return
		viewport = untrack(() => opening) ?? { x: 0, y: 0, zoom: 1 }
	})
	/** The drawing's extent across its columns, for the ruler's rules. */
	const span = $derived(
		model.columnCount * (vertical ? DRAWING_COLUMN_PX : ROW_PX)
	)
	const cursorPx = $derived(vertical ? null : cursorAt(model.axis, cursor))
	const kept = $derived(
		vertical
			? thinTicks(
					drawn.ticks.map((t) => t.at),
					TICK_PX / zoom
				)
			: thinTicks(
					drawn.ticks.map((t) => t.at),
					TICK_PX / zoom,
					drawn.ticks.map((t) => t.label)
				)
	)

	/** The rail's own stop for each node, light and dark, the selected line in the stronger one. */
	const minimapClass = (n: Node) => {
		const d = n.data as LineNodeData | undefined
		return minimapNodeClass(d?.depth ?? 0, d?.lineId === selected)
	}
</script>

<div
	class="line-drawing relative h-full min-h-0 w-full"
	data-testid="line-drawing"
	bind:this={host}
>
	{#if measured}
		{#key shapeKey}
			<!-- An empty key list binds no key; null becomes a trigger with no key, which the shortcut library warns about on every key press. -->
			<SvelteFlow
				bind:nodes
				bind:edges
				bind:viewport
				{nodeTypes}
				{edgeTypes}
				{colorMode}
				fitView={untrack(() => opening) === undefined}
				fitViewOptions={fitOptions}
				minZoom={0.15}
				nodesDraggable={false}
				nodesConnectable={false}
				elementsSelectable={false}
				edgesFocusable={false}
				nodesFocusable={false}
				deleteKey={[]}
				selectionKey={[]}
				multiSelectionKey={[]}
				panActivationKey={[]}
				disableKeyboardA11y
				proOptions={{ hideAttribution: false }}
			>
				<ViewportPortal target="back">
					<div aria-hidden="true" class="pointer-events-none">
						{#each kept as index (index)}
							{@const tick = drawn.ticks[index]}
							{#if vertical}
								<div
									class="border-surface-300-700 absolute border-t border-dashed"
									style="left: 0; top: {tick.at}px; width: {span}px;"
								></div>
								<span
									class="text-surface-600-400 text-meta absolute w-24 -translate-y-1/2 text-right font-mono"
									style="left: -104px; top: {tick.at}px;"
								>
									{tick.label}
								</span>
							{:else}
								<div
									class="border-surface-300-700 absolute border-l border-dashed"
									style="top: 0; left: {tick.at}px; height: {span}px;"
								></div>
								<span
									class="text-surface-600-400 text-meta absolute -translate-x-1/2 font-mono whitespace-nowrap"
									style="top: -24px; left: {tick.at}px;"
								>
									{tick.label}
								</span>
							{/if}
						{/each}
						{#if cursorPx != null && cursor}
							<div
								data-testid="line-drawing-cursor"
								aria-hidden="true"
							>
								<div
									class="border-primary-500 absolute border-l-2"
									style="top: 0; left: {cursorPx}px; height: {span}px;"
								></div>
								<span
									class="text-meta text-primary-ink absolute -translate-x-1/2 font-mono whitespace-nowrap"
									style="top: {span +
										4}px; left: {cursorPx}px;"
								>
									{formatDate(cursor, calendar)}
								</span>
							</div>
						{/if}
					</div>
				</ViewportPortal>
				{#if played || memory}
					<ViewportPortal target="front">
						{#if played}
							<PlayedOrderOverlay
								part="drawing"
								dates={played.dates}
								chosen={played.chosen}
								onchoose={played.onchoose}
								{model}
								{orientation}
								line={played.line}
							/>
						{/if}
						{#if memory}
							<CastMemoryOverlay
								part="drawing"
								{model}
								{orientation}
								{...memory}
							/>
						{/if}
					</ViewportPortal>
				{/if}
				<Controls showLock={false} fitViewOptions={fitOptions} />
				<MiniMap
					pannable
					zoomable
					width={MINIMAP_WIDTH}
					height={MINIMAP_HEIGHT}
					nodeClass={minimapClass}
				/>
			</SvelteFlow>
		{/key}
	{/if}
</div>

<style>
	.line-drawing :global(.svelte-flow) {
		--xy-background-color: transparent;
		background-color: transparent !important;
		--xy-edge-stroke: light-dark(
			var(--color-surface-600),
			var(--color-surface-400)
		);
		--xy-edge-stroke-width: 1.5;
	}
	.line-drawing :global(.svelte-flow__attribution) {
		background: transparent;
		opacity: 0.5;
	}
</style>
