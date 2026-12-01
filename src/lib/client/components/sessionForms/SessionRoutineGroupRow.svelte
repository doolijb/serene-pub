<script lang="ts">
	/**
	 * 🚧 A declared routine group in a session's settings: the routines that
	 * come due together and count as one, drawn as one row holding them.
	 *
	 * The row carries what belongs to the group — when it runs in words (and
	 * the owner's choice of after each turn or after each round, when sent), and
	 * for an administrator, folded under one `<details>`, the cadence's options,
	 * **Allow stacking**, the run limit and **Run its routines**. Each routine
	 * inside keeps its own mode (Off · Review · Full) and nothing else: no
	 * stacking, no limits, no second _When it runs_.
	 *
	 * A control the server did not send is not drawn. A refusal is one
	 * `role="alert"` line under its field (STYLE-GUIDE §6.17).
	 */
	import { cadenceWords, jumpCeilingWords } from "$lib/shared/routines/cadenceWords"
	import { eventDisplayName } from "$lib/client/utils/eventName"
	import SessionSettingField from "./SessionSettingField.svelte"
	import SessionRoutineRow from "./SessionRoutineRow.svelte"
	import { fieldDomId, groupAdminFieldsOf, groupCadenceChoiceFieldOf } from "./sessionSettingsForm"

	type Routine = Sockets.Sessions.SettingsForm.Routine
	type RoutineGroup = Sockets.Sessions.SettingsForm.RoutineGroup
	type Field = Sockets.Sessions.SettingsForm.Field

	interface Props {
		group: RoutineGroup
		/** Its routines, in list order. */
		routines: Routine[]
		viewer: "owner" | "admin"
		/** How a routine stands now (`sessions:routines`). */
		statusOf: (registrationKey: string) => Sockets.Sessions.Routines.Routine | undefined
		busy: (field: Field) => boolean
		refusal: (field: Field) => string | null
		onwrite: (field: Field, value: unknown | null) => void
		/** A routine as drawn: a mode just chosen stands in for the stored one. */
		drawn: (routine: Routine) => Routine
	}

	let { group, routines, viewer, statusOf, busy, refusal, onwrite, drawn }: Props = $props()

	const cadenceField = $derived(groupCadenceChoiceFieldOf(group))
	const extra = $derived(viewer === "admin" ? groupAdminFieldsOf(group) : [])
	const when = $derived(cadenceWords(group.cadence, { eventName: eventDisplayName }))
	const ceiling = $derived(jumpCeilingWords(group.cadence))
	/** The first paused sentence among its routines, said once for the group. */
	const paused = $derived(routines.map((r) => statusOf(r.registrationKey)?.paused).find((p) => !!p) ?? null)
	const headingId = $derived(`routine-group-${fieldDomId({ id: group.key }, "g")}`)

	const isRun = (f: Field) => f.address.kind === "routineGroup" && f.address.field === "run"
</script>

<div
	class="flex flex-col gap-2 rounded-base border border-surface-200-800 p-3"
	role="group"
	aria-labelledby={headingId}
	data-routine-group={group.key}
>
	<div class="flex min-w-0 flex-col gap-0.5">
		<h4 id={headingId} class="text-sm font-medium">{group.label}</h4>
		<p class="text-surface-600-400 text-xs">These routines come due together and count as one.</p>
		<p class="text-surface-600-400 text-xs" data-testid="routine-group-when">
			When it runs: {when}{ceiling ? ` · ${ceiling}` : ""}
		</p>
		{#if paused}
			<p class="text-warning-700-300 text-xs" data-testid="routine-group-status" role="status">{paused}</p>
		{/if}
	</div>

	{#if cadenceField}
		<SessionSettingField
			field={cadenceField}
			{viewer}
			busy={busy(cadenceField)}
			refusal={refusal(cadenceField)}
			onwrite={(v) => onwrite(cadenceField!, v)}
		/>
	{/if}

	{#if extra.length}
		<details class="group">
			<summary class="text-surface-600-400 min-h-11 cursor-pointer text-xs pointer-fine:min-h-0">
				How they run · {group.cadence.name} · {extra.length === 1 ? "1 setting" : `${extra.length} settings`}
			</summary>
			<div class="mt-2 flex flex-col gap-3">
				{#each extra as f (f.id)}
					{#if isRun(f) && f.editable && f.members?.length}
						<!-- One of two ways, each with what it means: radios, so the meaning is read before the choice. -->
						<fieldset class="flex flex-col gap-1" data-setting={f.id} aria-describedby={f.description ? `${fieldDomId(f)}-help` : undefined}>
							<legend class="text-surface-600-400 mb-1 text-xs">{f.label}</legend>
							{#each f.members as m (m.key)}
								<label class="flex min-h-11 items-start gap-2 text-sm pointer-fine:min-h-0">
									<input
										type="radio"
										class="radio mt-0.5"
										name={fieldDomId(f)}
										value={m.key}
										checked={f.value === m.key}
										onchange={() => {
											if (f.value !== m.key) onwrite(f, m.key)
										}}
									/>
									<span class="flex flex-col">
										<span>{m.label}</span>
										{#if m.description}
											<span class="text-surface-600-400 text-xs">{m.description}</span>
										{/if}
									</span>
								</label>
							{/each}
						</fieldset>
						{#if f.description}
							<p id="{fieldDomId(f)}-help" class="text-surface-600-400 text-xs">{f.description}</p>
						{/if}
						{#if refusal(f)}
							<p class="text-error-600-400 text-xs" role="alert">{refusal(f)}</p>
						{/if}
					{:else}
						<SessionSettingField
							field={f}
							{viewer}
							busy={busy(f)}
							refusal={refusal(f)}
							onwrite={(v) => onwrite(f, v)}
						/>
					{/if}
				{/each}
			</div>
		</details>
	{/if}

	<div class="flex flex-col gap-2">
		{#each routines as r (r.registrationKey)}
			{@const shown = drawn(r)}
			{@const status = statusOf(r.registrationKey)}
			<SessionRoutineRow
				routine={shown}
				{viewer}
				status={status ? { ...status, paused: undefined } : undefined}
				{busy}
				{refusal}
				{onwrite}
				inGroup
			/>
		{/each}
	</div>
</div>
