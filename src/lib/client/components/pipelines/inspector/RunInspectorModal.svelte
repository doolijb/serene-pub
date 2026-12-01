<script lang="ts">
	/**
	 * The inspector, over whatever the reader was looking at.
	 *
	 * Mounted once in the app shell and driven by `runInspector`, so a message
	 * menu and a finished progress card open the same surface without either
	 * screen owning a copy of it.
	 */
	import * as Icons from "@lucide/svelte"
	import { runInspector } from "$lib/client/stores/runInspector.svelte"
	import LoadingState from "$lib/client/components/LoadingState.svelte"
	import { lineFailure } from "./lineFailure.svelte"

	const runId = $derived(runInspector.runId)
	// Drawn only beside the run it was stored for (both null: no run recorded),
	// so a run opened from anywhere else never shows a stale one.
	const failure = $derived(
		lineFailure.current && lineFailure.current.runId === runId ? lineFailure.current.connection : null
	)
	const open = $derived(!!runId || lineFailure.current?.runId === null)
	const failureHead = $derived(failure ? [failure.name, failure.model].filter(Boolean).join(" · ") : "")

	function close() {
		runInspector.close()
		lineFailure.clear()
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === "Escape" && open) close()
	}
</script>

<svelte:window on:keydown={onKeydown} />

{#if open}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-surface-950/60 p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Run inspector"
	>
		<div
			class="bg-surface-100-900 flex max-h-[88vh] w-full max-w-5xl flex-col gap-3 overflow-y-auto rounded-xl p-4 shadow-xl"
		>
			<div class="flex items-start gap-2">
				<Icons.Receipt size={20} class="mt-0.5 shrink-0" />
				<div class="min-w-0 flex-1">
					{#if runId}
						<p class="font-semibold">What this run did</p>
						<p class="text-surface-600-400 text-xs">
							Every step in the order it ran, and what each one was
							given and produced.
						</p>
					{:else}
						<p class="font-semibold">Why this reply failed</p>
						<p class="text-surface-600-400 text-xs">
							No run is recorded as writing this message.
						</p>
					{/if}
				</div>
				<button
					type="button"
					class="btn btn-sm preset-tonal-surface"
					onclick={close}
					aria-label="Close the run inspector"
				>
					<Icons.X size={14} />
				</button>
			</div>

			{#if failure}
				<div class="flex flex-col gap-1">
					{#if runId}
						<p class="text-sm font-semibold">Why this reply failed</p>
					{/if}
					{#if failureHead}
						<p class="text-surface-600-400 text-xs">{failureHead}</p>
					{/if}
					{#if failure.detail}
						<p class="text-surface-600-400 max-h-40 overflow-auto text-xs whitespace-pre-wrap">{failure.detail}</p>
					{/if}
				</div>
			{/if}

			{#if runId}
				{#await import("./RunInspector.svelte")}
					<LoadingState />
				{:then { default: RunInspector }}
					<RunInspector {runId} />
				{/await}
			{/if}
		</div>
	</div>
{/if}
