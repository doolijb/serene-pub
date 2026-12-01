<script lang="ts">
	/**
	 * 🚧 The lorebook's lines as a tree (Skeleton Tree View): one row per line
	 * indented by fork depth, a point row for each dated point on a line when
	 * the lorebook keeps a timeline. Arrow keys, Home / End and type-to-find
	 * are the tree's own; Enter or a click picks a row.
	 *
	 * Picking is reading only: the host decides what a pick means. The chip
	 * and the sentences on a row are text, never buttons.
	 */
	import { untrack } from "svelte"
	import {
		TreeView,
		createTreeViewCollection
	} from "@skeletonlabs/skeleton-svelte"
	import {
		formatDate,
		type StoryCalendar
	} from "$lib/shared/lorebooks/storyDate"
	import ListGroupLabel from "$lib/client/components/panels/ListGroupLabel.svelte"
	import {
		linesOf,
		withoutPoints,
		type LineNode,
		type LineTreeNode,
		type UndatedLine
	} from "./lineTree"

	interface RootNode {
		type: "root"
		value: "root"
		children: LineNode[]
	}
	type Node = LineTreeNode | RootNode

	interface Props {
		root: LineNode
		/** The value being read: a line's or a point's. */
		selected: string | null
		/** The committed line's id; main is null. */
		inUse: number | null
		/** Values that start open; read once, at mount. */
		expanded: string[]
		calendar: StoryCalendar | null
		timeline: boolean
		/** Lines the drawing cannot place, listed under Undated with their parents named. */
		undated?: UndatedLine[]
		onselect: (node: LineTreeNode) => void
	}

	let {
		root,
		selected,
		inUse,
		expanded,
		calendar,
		timeline,
		undated = [],
		onselect
	}: Props = $props()

	/**
	 * The open set is held here: it starts as `expanded`; when lines are
	 * added, the ancestors of each new line open and nothing else the person
	 * opened or closed changes; lines that are gone drop out.
	 */
	let open = $state<string[]>(untrack(() => [...expanded]))
	let known: Set<string> | null = null
	$effect(() => {
		const lines = linesOf(root)
		const present = new Set(lines.map((l) => l.value))
		const byId = new Map(lines.map((l) => [l.branchId, l]))
		untrack(() => {
			const before = known
			known = present
			if (!before) return
			const next = open.filter((v) => !v.startsWith("line:") || present.has(v))
			for (const line of lines) {
				if (before.has(line.value)) continue
				let parent =
					line.parentId == null ? undefined : byId.get(line.parentId)
				while (parent) {
					if (!next.includes(parent.value)) next.push(parent.value)
					parent =
						parent.parentId == null
							? undefined
							: byId.get(parent.parentId)
				}
			}
			if (
				next.length !== open.length ||
				next.some((v, i) => v !== open[i])
			)
				open = next
		})
	})

	const spell = (d: Parameters<typeof formatDate>[0]) =>
		formatDate(d, calendar)
	const shown = $derived(timeline ? root : withoutPoints(root))

	const collection = $derived(
		createTreeViewCollection<Node>({
			nodeToValue: (node) => node.value,
			nodeToString: (node) =>
				node.type === "line"
					? node.name
					: node.type === "point"
						? `${spell(node.date)} · ${node.label}`
						: "",
			rootNode: { type: "root", value: "root", children: [shown] }
		})
	)

	/** Rail colours by fork depth: never an action or signal colour. */
	const RAILS = [
		"bg-surface-400-600",
		"bg-secondary-500",
		"bg-tertiary-500"
	] as const
	const railOf = (depth: number) =>
		depth === 0 ? RAILS[0] : RAILS[depth % 2 === 1 ? 1 : 2]

	const untitled = (name: string | null) => name?.trim() || "Untitled session"

	function picked(details: { selectedNodes: Node[] }) {
		const node = details.selectedNodes[0]
		if (node && node.type !== "root") onselect(node)
	}

	const rowClass = (value: string) =>
		`min-h-11 data-selected:bg-surface-200-800! data-selected:text-inherit! ${
			selected === value ? "sidebar-row-active" : ""
		}`
</script>

<TreeView
	{collection}
	selectionMode="single"
	selectedValue={selected ? [selected] : []}
	expandedValue={open}
	onExpandedChange={(details) => (open = details.expandedValue)}
	expandOnClick={false}
	onSelectionChange={picked}
>
	<TreeView.Label class="sr-only">Lines</TreeView.Label>
	<TreeView.Tree class="w-full" data-testid="line-list">
		{#each [shown] as node, index (node.value)}
			{@render treeNode(node, [index])}
		{/each}
	</TreeView.Tree>
</TreeView>

{#if undated.length}
	<section class="mt-2 flex flex-col gap-1" data-testid="line-undated-group">
		<ListGroupLabel label="Undated" />
		{#each undated as { line, parentName } (line.value)}
			<button
				type="button"
				class="hover:preset-tonal focus-visible:outline-primary-500 flex min-h-11 flex-col justify-center rounded-md px-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2"
				data-testid="line-undated-row"
				aria-current={selected === line.value ? "true" : undefined}
				onclick={() => onselect(line)}
			>
				<span class="flex flex-wrap items-center gap-2">
					<span
						class="text-sm {selected === line.value
							? 'sidebar-row-active rounded-full px-2 font-semibold'
							: 'font-semibold'}"
					>
						{line.name}
					</span>
					{#if line.branchId === inUse}
						<span class="chip preset-tonal text-xs">In use</span>
					{/if}
				</span>
				{#if parentName}
					<span class="text-surface-700-300 text-xs">
						Forked from {parentName}
					</span>
				{/if}
			</button>
		{/each}
	</section>
{/if}

{#snippet lineText(node: LineNode)}
	<span class="flex min-w-0 flex-col py-0.5 text-left">
		<span class="flex flex-wrap items-center gap-2">
			<span class="font-semibold">{node.name}</span>
			{#if node.branchId === inUse}
				<span class="chip preset-tonal text-xs">In use</span>
			{/if}
		</span>
		{#if timeline && node.present}
			<span class="text-surface-700-300 text-xs">
				present {spell(node.present)}
			</span>
		{:else if timeline && node.forkDate}
			<span class="text-surface-700-300 text-xs">
				forked {spell(node.forkDate)}
			</span>
		{/if}
		{#each node.sessions as session (session.id)}
			<span class="text-surface-700-300 text-xs">
				Your session {untitled(session.name)} reads this line
			</span>
		{/each}
	</span>
{/snippet}

{#snippet rail(node: LineNode)}
	<span
		class="w-1 self-stretch rounded-full {railOf(node.depth)}"
		aria-hidden="true"
	></span>
{/snippet}

{#snippet treeNode(node: Node, indexPath: number[])}
	<TreeView.NodeProvider value={{ node, indexPath }}>
		{#if node.type === "point"}
			<TreeView.Item
				class={rowClass(node.value)}
				aria-current={selected === node.value ? "true" : undefined}
				data-testid="line-point"
			>
				<span class="text-sm">
					{spell(node.date)} · {node.label}
				</span>
			</TreeView.Item>
		{:else if node.type === "line" && node.children.length > 0}
			<TreeView.Branch>
				<TreeView.BranchControl
					class={rowClass(node.value)}
					aria-current={selected === node.value ? "true" : undefined}
					data-testid="line-row"
				>
					<TreeView.BranchIndicator />
					{@render rail(node)}
					{@render lineText(node)}
				</TreeView.BranchControl>
				<TreeView.BranchContent>
					{#each node.children as child, childIndex (child.value)}
						{@render treeNode(child, [...indexPath, childIndex])}
					{/each}
				</TreeView.BranchContent>
			</TreeView.Branch>
		{:else if node.type === "line"}
			<TreeView.Item
				class={rowClass(node.value)}
				aria-current={selected === node.value ? "true" : undefined}
				data-testid="line-row"
			>
				{@render rail(node)}
				{@render lineText(node)}
			</TreeView.Item>
		{/if}
	</TreeView.NodeProvider>
{/snippet}
