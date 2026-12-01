<!--
	🚧 The session's **preset** in its settings (PLAN-genre-restructure §3-5,
	§5-3, ruled 2026-10-19): which of its genre's presets it runs, or
	**Custom** once a choice the preset pins (Chat's tools) differs from the
	preset's. Picking a preset — or **Back to** the
	session's own — applies at once and clears those choices, so the preset's
	pins apply again. Shown only when the genre offers more than one preset.
-->
<script lang="ts">
	import { requestWithInterest } from "$lib/client/sockets/interest.svelte"
	import { notify } from "$lib/client/utils/notify"
	import { getContext } from "svelte"

	type PresetRow = Sockets.SessionAdmin.PresetRow

	interface Props {
		sessionId: number
		genreId: string
		presetId: number | null
		/** The form's genre fields, as edited (unsaved choices count). */
		fields: Record<string, unknown>
		/** The genre's field that carries its tool kinds (`provisos.toolKinds`); null: the genre names none. */
		toolKindsField: string | null
		presets: PresetRow[]
		disabled?: boolean
		/** After a switch: the form drops its own copies of the pinned choices. */
		onapplied: (presetId: number) => void
	}
	let {
		sessionId,
		genreId,
		presetId,
		fields,
		toolKindsField,
		presets,
		disabled = false,
		onapplied
	}: Props = $props()

	/** The cost line is for an administrator; absent in a test that mounts the control alone. */
	const userCtx = getContext<UserCtx | undefined>("userCtx")
	const isAdmin = $derived(!!userCtx?.user?.isAdmin)

	const options = $derived(
		presets.filter(
			(p) => p.genreId === genreId && p.enabled && !(p as any).withdrawnAt
		)
	)
	const current = $derived(options.find((p) => p.id === presetId) ?? null)

	/** Does anything the preset pins differ from what the session holds? */
	const custom = $derived.by(() => {
		if (!current) return presetId == null
		const pins = (current.settings ?? {}) as Record<string, unknown>
		if (
			toolKindsField !== null &&
			fields[toolKindsField] !== undefined &&
			pins[toolKindsField] !== undefined
		) {
			const a = [...((fields[toolKindsField] as string[]) ?? [])].sort().join(",")
			const b = [...((pins[toolKindsField] as string[]) ?? [])].sort().join(",")
			if (a !== b) return true
		}
		return false
	})

	let busy = $state(false)
	function apply(id: number) {
		if (disabled || busy) return
		busy = true
		const release = requestWithInterest(
			"sessions:setSessionPreset",
			{ sessionId, presetId: id },
			(res) => {
				release()
				busy = false
				if (res.error) {
					notify.error({
						source: "socket:sessions:setSessionPreset",
						title: "Preset",
						description: res.error
					})
					return
				}
				onapplied(id)
			}
		)
	}

	/** What a turn costs, derived from what the preset registers (lane 5b), ⏳ else its stored number. */
	const cost = (p: PresetRow) => {
		const n = p.derived?.callsPerTurn ?? p.callsPerTurn
		return typeof n === "number"
			? n === 1
				? "1 call per turn"
				: `${n} calls per turn`
			: ""
	}
</script>

{#if options.length > 1}
	<div class="mb-4 flex flex-col gap-2" data-testid="session-preset-control">
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<span class="text-sm font-medium" id="session-preset-heading">
				Preset · Applies at once
			</span>
			{#if custom}
				<span
					class="text-surface-600-400 text-xs"
					data-testid="session-preset-custom"
				>
					Custom
					{#if current}
						·
						<button
							type="button"
							class="anchor"
							onclick={() => apply(current.id)}
							{disabled}
						>
							Back to {current.name}
						</button>
					{/if}
				</span>
			{/if}
		</div>
		<div
			class="flex flex-wrap gap-2"
			role="radiogroup"
			aria-labelledby="session-preset-heading"
		>
			{#each options as p (p.id)}
				{@const selected = p.id === presetId && !custom}
				<button
					type="button"
					role="radio"
					aria-checked={selected}
					class="btn btn-sm min-h-11 flex-col items-start {selected
						? 'preset-filled-primary-500'
						: 'preset-tonal-surface'}"
					title={p.description ?? ""}
					onclick={() => apply(p.id)}
					disabled={disabled || busy}
					data-session-preset={p.id}
				>
					<span>{p.name}</span>
					{#if isAdmin && cost(p)}<span class="text-meta opacity-80">
							{cost(p)}
						</span>{/if}
				</button>
			{/each}
		</div>
	</div>
{/if}
