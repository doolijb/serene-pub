<script lang="ts">
	import { untrack } from "svelte"
	import { bookReadOnly, bookTimeline } from "../bookData.svelte"
	import LinePickerDialog from "../navigator/LinePickerDialog.svelte"
	import { openBookTime } from "./bookTime.svelte"
	import * as Icons from "@lucide/svelte"
	import { Popover, Portal } from "@skeletonlabs/skeleton-svelte"
	import { useTypedSocket } from "$lib/client/sockets/typedSocket"
	import { useInterest } from "$lib/client/sockets/interest.svelte"
	import { notify } from "$lib/client/utils/notify"
	import { formatDate } from "../sections/historyDates"
	import { momentLabel, parseMoment } from "./moment"
	import { deleteLineWarning } from "./deleteLine"
	import { survivingLineOf } from "$lib/shared/lorebooks/lineReading"
	import StoryDateField from "$lib/client/components/inputs/StoryDateField.svelte"
	import type { StoryClock } from "$lib/shared/lorebooks/storyDate"

	/**
	 * Which line of the story is being read, the fork that makes another, and
	 * the button that opens the line picker to switch lines. Rename and Delete
	 * act on the line being read.
	 *
	 * ⚠ **`main` is not a branch.** It is the absence of one: the chip says
	 * "Main" when `branchId` is null, "main" is refused as a name, and
	 * switching to it clears the address rather than setting it. A row called
	 * main would make `branch_id IS NULL` ambiguous in every query in the book.
	 *
	 * ⚠ A fork takes its date from the moment being READ, so the date is never
	 * asked for twice. Forking while reading as of Y3 parts the two lines at
	 * Y3: from then on main's changes are not this line's (ruled 2026-09-23).
	 * On a lorebook that keeps a timeline a new fork always has a date: the
	 * moment being read, else where the line stands now (`forkAtNow`, the
	 * server's `forkDateFor`), else a date the person types in the form; the
	 * server refuses a fork without one. With no timeline a fork stores no
	 * date: that line keeps following the line it left, and the chip says so
	 * rather than calling it a fork "from the start".
	 *
	 * ⚠ A fork of a BRANCH reads through it (owner ruling 5, 2026-09-28):
	 * the parent's own rows and amendments up to this fork's date, and the
	 * grandparent's up to the earlier of the two cuts — `lineOf` in
	 * `$lib/shared/lorebooks/lineReading.ts`, which the server reads by too.
	 */
	interface Props {
		lorebookId: number
		/** The lines this book has. `main` is never among them. */
		branches: readonly Sockets.Amendments.Branch[]
		/** The line being read. NULL = main. */
		branchId: number | null
		/** The moment being read, as the route spells it. A fork's date. */
		moment?: string
		onSwitch: (branchId: number | undefined) => void
		/** Draw this line beside main. Absent on main, which has no other side. */
		onCompare?: () => void
		/** Whether the comparison is already open. */
		comparing?: boolean
		/** A narrower name, for the moment bar's one-line compact form. */
		short?: boolean
		/** Where the menu opens: above the chip when it sits at the foot. */
		placement?: "bottom-end" | "top-start"
		/** Whether the lines dialog is open; a host above a layout switch binds it so the dialog outlives a remount. */
		linesOpen?: boolean
	}

	let {
		lorebookId,
		branches,
		branchId,
		moment,
		onSwitch,
		onCompare,
		comparing = false,
		short = false,
		placement = "bottom-end",
		linesOpen = $bindable(false)
	}: Props = $props()

	const socket = useTypedSocket()

	let open = $state(false)
	let linesMounted = $state(untrack(() => linesOpen))
	/** Wraps the trigger so the line picker can hand focus back to it. */
	let triggerWrap = $state<HTMLElement | null>(null)
	const timeline = bookTimeline()
	let forking = $state(false)
	let newName = $state("")
	let renaming = $state<number | null>(null)
	let renameTo = $state("")
	let confirmingDelete = $state<number | null>(null)
	/** A shared book: lines are read and switched, never forked, renamed or deleted. */
	const readOnlyBook = bookReadOnly()
	let readOnly = $derived(readOnlyBook.value)

	let current = $derived(branches.find((b) => b.id === branchId) ?? null)
	let label = $derived(current?.name ?? "Main")
	let forkDate = $derived(parseMoment(moment))
	/** A lorebook that keeps a timeline: every new fork has a date. */
	let dated = $derived(timeline.value === true)
	/** Where the server says a fork made at now from this line starts. */
	let forkAtNow = $derived.by(() => {
		const known = openBookTime.forkAtNow
		if (!known) return null
		const at =
			branchId === null
				? known.main
				: (known.branches.find((b) => b.branchId === branchId)?.date ??
					null)
		return at ? { year: at.year, month: at.month, day: at.day } : null
	})
	/** The date a fork made here starts at, when one is known without asking. */
	let knownDate = $derived(forkDate ?? (dated ? forkAtNow : null))
	/** The date the person typed, for a dated book with no date known. */
	let typedDate = $state<StoryClock | null>(null)
	let typedProblem = $state<string | null>(null)
	let typedValid = $derived(typedDate !== null && typedProblem === null)
	/**
	 * The known date the open form shows and forks at. It follows `knownDate`
	 * (the date known when the form opens, then the answer to the form's own
	 * read) only while the person has typed no date; once they have, a later
	 * answer neither replaces their date nor removes the field.
	 */
	let formKnown = $state<typeof knownDate>(null)
	$effect.pre(() => {
		if (forking && typedDate === null) formKnown = knownDate
	})
	/** What the fork button and Fork it need besides a name. */
	let dateReady = $derived(!dated || formKnown !== null || typedValid)

	/**
	 * What a line says about where it left, and what that costs it.
	 *
	 * ⚠ The cut is by STORY DATE, not by when the fork was made (ruled
	 * 2026-09-23): a line forked at Year 3 never reads a change on main dated
	 * Year 4, whether that change was written before the fork or long after.
	 * A line with NO fork date was never cut off from anything, so it keeps
	 * following the line it left (main or, by ruling 5, a branch) — the
	 * opposite of "from the start", which is what this said until the ruling.
	 */
	function forkedAt(b: Sockets.Amendments.Branch): string {
		const from = leftFrom(b)
		if (b.forkYear == null) return `from ${from}, still following it`
		return `from ${from} at ${formatDate({
			year: b.forkYear,
			month: b.forkMonth,
			day: b.forkDay
		})}`
	}

	/** The name of the line a line left. */
	function leftFrom(b: Sockets.Amendments.Branch): string {
		return b.forkedFromBranchId
			? (branches.find((x) => x.id === b.forkedFromBranchId)?.name ??
					"a deleted line")
			: "Main"
	}

	/** Whether any line forked from this one (deleting it moves them). */
	function hasForks(b: Sockets.Amendments.Branch): boolean {
		return branches.some((x) => x.forkedFromBranchId === b.id)
	}

	function reset() {
		forking = false
		newName = ""
		formKnown = null
		typedDate = null
		typedProblem = null
		renaming = null
		renameTo = ""
		confirmingDelete = null
	}

	/**
	 * The fork waiting on the server, by name. The success toast waits for
	 * the reply — the new line arriving in `branches` — so a refused fork
	 * (a name clash, a date off the calendar) never announces itself as done.
	 * The refusal is toasted by the shell's `:error` listener.
	 */
	let pendingFork = $state<string | null>(null)

	$effect(() => {
		const name = pendingFork
		if (name && branches.some((b) => b.name === name)) {
			notify.success({ title: `Forked ${name}` })
			pendingFork = null
		}
	})

	useInterest<"amendments:fork:error">("amendments:fork:error", () => {
		pendingFork = null
	})

	function fork() {
		const name = newName.trim()
		if (!name || !dateReady) return
		const at = formKnown ?? (dated && typedValid ? typedDate : null)
		pendingFork = name
		socket.emit("amendments:fork", {
			lorebookId,
			name,
			forkedFromBranchId: branchId,
			forkYear: at?.year ?? null,
			forkMonth: at?.month ?? null,
			forkDay: at?.day ?? null
		} satisfies Sockets.Amendments.Fork.Params)
		reset()
		open = false
	}

	function rename(id: number) {
		const name = renameTo.trim()
		if (!name) return
		socket.emit("amendments:renameBranch", {
			lorebookId,
			id,
			name
		} satisfies Sockets.Amendments.RenameBranch.Params)
		reset()
	}

	function remove(id: number) {
		socket.emit("amendments:deleteBranch", {
			lorebookId,
			id
		} satisfies Sockets.Amendments.DeleteBranch.Params)
		// The line being read is going away; the reader follows to the line it
		// left, as its sessions do (`survivingLineOf`; main when none survives).
		if (branchId === id)
			onSwitch(
				survivingLineOf(
					id,
					branches,
					branches.filter((b) => b.id !== id)
				) ?? undefined
			)
		reset()
	}
</script>

<Popover
	{open}
	onOpenChange={(e) => {
		open = e.open
		if (!e.open) reset()
	}}
	positioning={{ placement }}
>
	<span class="contents" bind:this={triggerWrap}>
		<Popover.Trigger
			class="chip shrink-0 gap-1 text-xs {branchId === null
				? 'preset-tonal-surface'
				: 'preset-pressed'}"
			title="Which line of the story is being read"
			data-lore-branch={current?.name ?? "main"}
		>
			<Icons.GitBranch size={12} aria-hidden="true" />
			<!-- prettier-ignore -->
			<span class="truncate {short ? 'max-w-20' : 'max-w-28'}">{label}</span>
		</Popover.Trigger>
	</span>
	<Portal>
		<Popover.Positioner class="z-[1000]!">
			<Popover.Content
				aria-label={label}
				class="card bg-surface-100-900 flex w-[min(90vw,320px)] flex-col gap-3 p-4 shadow-xl"
			>
				<div class="flex flex-col gap-1">
					<span class="text-sm font-semibold">
						Lines of this story
					</span>
					<p class="text-surface-700-300 text-xs leading-relaxed">
						Before the fork date both lines read the same entries.
						After it, each keeps its own amendments, scenes and cast
						states — a change on one is not a change on the other,
						and a shared entry dated after the fork stays on the
						line it was written for. Undated shared entries read the
						same on every line. Nothing merges back.
					</p>
				</div>

				<button
					class="btn btn-sm preset-tonal-surface w-full justify-start"
					type="button"
					data-lore-open-lines
					onclick={() => {
						open = false
						reset()
						linesMounted = true
						linesOpen = true
					}}
				>
					<Icons.GitBranch size={14} aria-hidden="true" />
					Open lines
				</button>

				{#if current}
					<div class="flex flex-col gap-1">
						{#if renaming === current.id}
							<div class="flex items-center gap-1">
								<input
									class="input input-sm min-w-0 flex-1"
									bind:value={renameTo}
									aria-label="New name for {current.name}"
									onkeydown={(e) =>
										e.key === "Enter" && rename(current.id)}
								/>
								<button
									class="btn btn-sm preset-filled-primary-500 p-2"
									type="button"
									onclick={() => rename(current.id)}
									aria-label="Rename this line"
								>
									<Icons.Check size={14} />
								</button>
							</div>
						{:else if confirmingDelete === current.id}
							<div class="flex flex-col gap-1">
								<p
									class="text-surface-700-300 text-xs leading-relaxed"
								>
									Deleting <strong>{current.name}</strong>
									{deleteLineWarning(
										{
											name: current.name,
											leftFrom: leftFrom(current),
											forkDate:
												current.forkYear == null
													? null
													: {
															year: current.forkYear,
															month: current.forkMonth,
															day: current.forkDay
														},
											hasForks: hasForks(current),
											memoryCharacters:
												current.memoryCharacters ?? 0,
											memoryLaterThanFork:
												current.memoryLaterThanFork ??
												false
										},
										formatDate
									).join(" ")}
								</p>
								<div class="flex gap-1">
									<button
										class="btn btn-sm preset-tonal-error flex-1"
										type="button"
										onclick={() => remove(current.id)}
									>
										Delete {current.name}
									</button>
									<button
										class="btn btn-sm preset-tonal-surface"
										type="button"
										onclick={() =>
											(confirmingDelete = null)}
									>
										Cancel
									</button>
								</div>
							</div>
						{:else}
							<span class="text-surface-600-400 text-meta">
								{forkedAt(current)}
							</span>
							{#if !readOnly}
								<button
									class="btn btn-sm preset-tonal-surface w-full justify-start"
									type="button"
									onclick={() => {
										renaming = current.id
										renameTo = current.name
									}}
								>
									<Icons.PenLine
										size={14}
										aria-hidden="true"
									/>
									Rename {current.name}
								</button>
								<button
									class="btn btn-sm preset-tonal-error w-full justify-start"
									type="button"
									onclick={() =>
										(confirmingDelete = current.id)}
								>
									<Icons.Trash2
										size={14}
										aria-hidden="true"
									/>
									Delete {current.name}
								</button>
							{/if}
						{/if}
					</div>
				{/if}

				<hr class="border-surface-200-800" />

				{#if branchId !== null && onCompare && !comparing}
					<button
						class="btn btn-sm preset-tonal-surface w-full justify-start"
						type="button"
						onclick={() => {
							onCompare()
							open = false
						}}
					>
						<Icons.GitCompare size={14} aria-hidden="true" />
						Compare {label} with Main
					</button>
				{/if}

				{#if readOnly}
					<!-- A shared book: no new line. -->
				{:else if forking}
					<div class="flex flex-col gap-2">
						<label class="text-xs font-semibold" for="fork-name">
							Name the new line
						</label>
						<input
							id="fork-name"
							class="input input-sm"
							bind:value={newName}
							placeholder="marrow-stays"
							onkeydown={(e) => e.key === "Enter" && fork()}
						/>
						<!-- prettier-ignore -->
						<p class="text-surface-700-300 text-xs leading-relaxed">
							{#if forkDate}
								It leaves <strong>{label}</strong>
								at <strong>{momentLabel(moment)}</strong>, the moment you are reading. Everything {label}
								holds up to that date stays shared.
							{:else if dated && formKnown}
								It leaves <strong>{label}</strong>
								at <strong>{formatDate(formKnown)}</strong>, where {label} stands now. Everything {label}
								holds up to that date stays shared.
							{:else if dated}
								This lorebook keeps a timeline, so the new line needs the date it leaves
								<strong>{label}</strong>. Everything {label} holds up to that date stays shared.
							{:else}
								It leaves <strong>{label}</strong>
								<strong>with no fork date</strong>, so it keeps following {label}: a change made
								there reads on this line too.
							{/if}
						</p>
						{#if dated && !formKnown}
							<StoryDateField
								bind:value={typedDate}
								bind:problem={typedProblem}
								calendar={openBookTime.calendar}
								legend="Fork date"
								onenter={fork}
							/>
						{/if}
						<div class="flex gap-1">
							<button
								class="btn btn-sm preset-filled-primary-500 flex-1"
								type="button"
								onclick={fork}
								disabled={!newName.trim() || !dateReady}
							>
								Fork it
							</button>
							<button
								class="btn btn-sm preset-tonal-surface"
								type="button"
								onclick={reset}
							>
								Cancel
							</button>
						</div>
					</div>
				{:else}
					<button
						class="btn btn-sm preset-tonal-primary w-full justify-start"
						type="button"
						onclick={() => {
							forking = true
							// A fork at now reads the date the server holds for the line.
							if (dated && !forkDate)
								socket.emit("lorebooks:storyTime", { lorebookId })
						}}
					>
						<Icons.GitFork size={14} aria-hidden="true" />
						Fork {label}{forkDate
							? ` at ${momentLabel(moment)}`
							: dated
								? forkAtNow
									? ` at ${formatDate(forkAtNow)}`
									: " at a date…"
								: ""}
					</button>
				{/if}
			</Popover.Content>
		</Popover.Positioner>
	</Portal>
</Popover>

<!-- Mounted from the first Open lines on: a closed dialog still draws its
     list, so a chip that is never opened carries none of it. -->
{#if linesMounted}
	<LinePickerDialog
		open={linesOpen}
		opensFrom="workspace"
		{lorebookId}
		time={openBookTime}
		timeline={timeline.value}
		{branchId}
		clock={null}
		onpick={(choice) => onSwitch(choice.branchId ?? undefined)}
		onclose={() => (linesOpen = false)}
		finalFocus={() => triggerWrap?.querySelector("button") ?? null}
	/>
{/if}
