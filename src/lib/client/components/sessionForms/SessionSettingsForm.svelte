<script lang="ts">
	/**
	 * 🚧 **The session's settings, derived** (PLAN-layering §5, A9, A10, R1,
	 * R36, R37; lane 7, 2026-10-21) — `sessions:settingsForm` drawn as it
	 * arrives, never declared twice:
	 *
	 *  1. **the genre's settings** (and the rules the session plays, read-only
	 *     once fixed at start);
	 *  2. **one card per pipeline** the session's preset registers that offers
	 *     anything, headed by the pipeline's name — the reply first;
	 *  3. **Routines**: each with what it does, when it runs in words, what it
	 *     is doing now, and its mode (Off · Review · Full) for anyone with the
	 *     settings; an administrator also changes when it runs (R36).
	 *
	 * Who sees what is the server's: an owner sees a setting a layer above
	 * locked read-only with the layer's reason, as an administrator does; an
	 * administrator, in their own session, sees everything.
	 * A guest is answered with no groups (R1) and this draws nothing.
	 *
	 * Every control applies at once (`sessions:updateSetting`), settled on its
	 * own reply by request id; a refusal is said under the field, never a
	 * toast. The answer carries the form as it stands after, and the server
	 * re-sends it, so what is drawn is always the server's.
	 */
	import { SvelteMap } from "svelte/reactivity"
	import { declareInterest, requestWithInterest } from "$lib/client/sockets/interest.svelte"
	import { useTypedSocket } from "$lib/client/sockets/loadSockets.client"
	import SessionSettingField from "./SessionSettingField.svelte"
	import SessionRoutineRow from "./SessionRoutineRow.svelte"
	import SessionRoutineGroupRow from "./SessionRoutineGroupRow.svelte"
	import {
		drawnFields,
		groupedFields,
		humanizeFieldName,
		isLatestWrite,
		isPromptRow,
		keepRunningFieldsOf,
		modeFieldOf,
		routineItemsOf,
		splitAdvanced,
		withPending
	} from "./sessionSettingsForm"
	import PromptWordingDialog from "$lib/client/components/pipelines/PromptWordingDialog.svelte"
	import SpeechSettingsBlock from "./SpeechSettingsBlock.svelte"
	import { splitSpeechFields } from "./speechSettingsBlock"
	import { getContext } from "svelte"

	type Form = Sockets.Sessions.SettingsForm.Response
	type Group = Sockets.Sessions.SettingsForm.Group
	type Field = Sockets.Sessions.SettingsForm.Field
	type Routine = Sockets.Sessions.SettingsForm.Routine

	interface Props {
		sessionId: number
		/** The form's card class (the edit form's own). */
		cardClass?: string
		/** The genre's field declarations, for a control only they describe (an object field). */
		genreFieldDecls?: Record<string, unknown>
		/** What a value reads as, when the caller can say it better (the ruleset's name). */
		valueLabelOf?: (field: Field) => string | null | undefined
		/** The choices to offer, when the caller narrows them (How strict, by the rules played). */
		membersOf?: (field: Field) => Field["members"] | undefined
		/** Called after a setting landed (the edit form re-reads what it shows elsewhere). */
		onchanged?: (field: Field) => void
	}

	let { sessionId, cardClass = "", genreFieldDecls = {}, valueLabelOf, membersOf, onchanged }: Props = $props()

	const socket = useTypedSocket()
	let form = $state<Form | null>(null)
	let statuses = $state<Sockets.Sessions.Routines.Routine[]>([])
	/** Per field id: a refusal said under it. */
	const refusals = new SvelteMap<string, string>()
	/** Per field id: a write in flight. */
	const busyIds = new SvelteMap<string, boolean>()

	$effect(() =>
		requestWithInterest("sessions:settingsForm", { sessionId }, (res) => {
			if (res?.sessionId !== sessionId) return
			form = res
		})
	)
	$effect(() =>
		requestWithInterest("sessions:routines", { sessionId }, (res) => {
			if (res?.sessionId !== sessionId) return
			statuses = res.routines ?? []
		})
	)

	const viewer = $derived(form?.viewer ?? "owner")
	// The Read aloud settings are drawn once, as their own block (seam S7).
	const split = $derived(splitSpeechFields(form?.groups ?? []))
	const groups = $derived(split.rest)
	// A Read aloud field follows the same `showIf` rule as any genre field: the values as drawn decide.
	const speechFields = $derived.by(() => {
		const all = (form?.groups ?? []).filter((g) => g.kind === "genre").flatMap((g) => g.fields)
		const shown = new Set(drawnFields(all, pending, genreFieldDecls).map((f) => f.id))
		return Object.fromEntries(
			Object.entries(split.speech)
				.filter(([, f]) => shown.has(f.id))
				.map(([k, f]) => [k, withPending(f, pending)])
		) as typeof split.speech
	})
	/** The envoys' voice fields as drawn: a value just chosen stands in for the stored one until its write settles. */
	const speechEnvoys = $derived(
		(form?.speechEnvoys ?? []).map((e) => ({
			...e,
			voice: withPending(e.voice, pending),
			narrationVoice: withPending(e.narrationVoice, pending)
		}))
	)
	const hasSpeech = $derived(Object.keys(speechFields).length > 0)
	const userCtx: UserCtx = getContext("userCtx")
	const statusOf = (key: string) => statuses.find((s) => s.registrationKey === key)

	let asked = 0
	/**
	 * One write, settled on ITS reply (the request id the server echoes). The
	 * refusal rides the reply's `error`, so there is no `:error` event to hear.
	 */
	function ask(params: Sockets.Sessions.UpdateSetting.Params): Promise<Sockets.Sessions.UpdateSetting.Response> {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				release()
				reject(new Error("The setting was not saved: the server did not answer."))
			}, 15_000)
			const release = declareInterest<"sessions:updateSetting">("sessions:updateSetting", (res) => {
				if (res?.requestId !== params.requestId) return
				clearTimeout(timer)
				release()
				resolve(res)
			})
			socket.emit("sessions:updateSetting", params)
		})
	}

	/** Per field id: the value just chosen, drawn until the latest write for the field settles. */
	const pending = new SvelteMap<string, unknown>()
	/** Per field id: the request id of the latest write; only its reply settles the field. */
	const latest = new Map<string, string>()

	async function write(field: Field, value: unknown | null) {
		const requestId = `setting:${++asked}:${Math.random().toString(36).slice(2, 8)}`
		latest.set(field.id, requestId)
		refusals.delete(field.id)
		pending.set(field.id, value)
		busyIds.set(field.id, true)
		try {
			const reply = await ask({ sessionId, address: field.address, value, requestId })
			if (!isLatestWrite(latest, field.id, requestId)) return
			if (reply.error) refusals.set(field.id, reply.error)
			else {
				if (reply.form) form = reply.form
				onchanged?.(field)
				// A routine's mode or caps move what the routines say they are doing.
				// The standing interest above hears the answer.
				const kind = field.address.kind
				if (kind === "routine" || kind === "routineGroup" || kind === "idleRun") socket.emit("sessions:routines", { sessionId })
			}
		} catch (e) {
			if (isLatestWrite(latest, field.id, requestId)) refusals.set(field.id, e instanceof Error ? e.message : String(e))
		} finally {
			if (isLatestWrite(latest, field.id, requestId)) {
				pending.delete(field.id)
				busyIds.delete(field.id)
			}
		}
	}

	/** The prompt row being read (the owner's **Read the wording**, D58): its field, and the group it sits in. */
	let wording = $state<{ field: Field; group: Group } | null>(null)
	const wordingOption = $derived.by(() => {
		if (!wording) return null
		const { field } = wording
		const value = field.value == null || field.value === "" ? null : Number(field.value)
		return {
			id: field.id,
			value: Number.isNaN(value) ? null : value,
			choices: (field.members ?? []).map((m) => ({ id: Number(m.key), label: m.label }))
		}
	})

	/** A routine as drawn: a value just chosen stands in for the stored one (its mode too) until the write settles. */
	function drawnRoutine(r: Routine): Routine {
		const fields = r.fields.map((f) => withPending(f, pending))
		const modeField = modeFieldOf({ ...r, fields })
		const chosen = modeField?.value
		const mode = !modeField || !pending.has(modeField.id) ? r.mode : ((chosen ?? modeField.inherited) as Routine["mode"])
		return { ...r, fields, mode }
	}
	/** A routine group as drawn: its fields carry the value just chosen until the write settles. */
	function drawnRoutineGroup(rg: Sockets.Sessions.SettingsForm.RoutineGroup): Sockets.Sessions.SettingsForm.RoutineGroup {
		return { ...rg, fields: rg.fields.map((f) => withPending(f, pending)) }
	}
	const busy = (f: Field) => !!busyIds.get(f.id)
	const refusal = (f: Field) => refusals.get(f.id) ?? null
	const headingOf = (g: Group) => (g.kind === "genre" ? `${g.heading} settings` : g.heading)
	/** The card's heading when it holds one prompt row, else the heading and the row's label. */
	const wordingRowLabel = (g: Group, f: Field) =>
		g.fields.filter((x) => isPromptRow(x)).length > 1 ? `${headingOf(g)} · ${f.label}` : headingOf(g)
	const declOf = (f: Field) =>
		f.address.kind === "genre" ? ((genreFieldDecls[f.address.key] as Record<string, unknown> | undefined) ?? null) : null
</script>

{#snippet fieldRow(f: Field, g: Group)}
	<div class="flex flex-col gap-1">
		<SessionSettingField
			field={f}
			{viewer}
			busy={busy(f)}
			refusal={refusal(f)}
			decl={declOf(f)}
			valueLabel={valueLabelOf?.(f) ?? null}
			members={membersOf?.(f)}
			onwrite={(v) => write(f, v)}
		/>
		{#if g.pipeline && isPromptRow(f)}
			<button
				type="button"
				class="text-primary-ink w-fit text-xs underline"
				aria-label={`Read the wording: ${f.label}`}
				onclick={() => (wording = { field: f, group: g })}>
				Read the wording
			</button>
		{/if}
	</div>
{/snippet}

{#snippet fieldList(fields: Field[], g: Group)}
	{@const parts = splitAdvanced(drawnFields(fields, pending, genreFieldDecls))}
	{@const framed = g.kind === "genre" ? groupedFields(parts.front) : { ungrouped: parts.front, groups: [] }}
	<div class="flex flex-col gap-4">
		{#each framed.ungrouped as f (f.id)}
			{@render fieldRow(f, g)}
		{/each}
		{#each framed.groups as sub (sub.name)}
			<div class="flex flex-col gap-4" data-field-group={sub.name}>
				<h4 class="text-sm font-medium">{sub.name}</h4>
				{#each sub.fields as f (f.id)}
					{@render fieldRow(f, g)}
				{/each}
			</div>
		{/each}
		{#if parts.advanced.length}
			<details>
				<summary class="text-surface-600-400 min-h-11 cursor-pointer text-xs pointer-fine:min-h-0">
					Advanced · {parts.advanced.length === 1 ? "1 setting" : `${parts.advanced.length} settings`}
				</summary>
				<div class="mt-3 flex flex-col gap-4">
					{#each parts.advanced as f (f.id)}
						{@render fieldRow(f, g)}
					{/each}
				</div>
			</details>
		{/if}
	</div>
{/snippet}

{#if groups.length || hasSpeech}
	<div class="flex flex-col gap-3" data-testid="session-settings-form" data-viewer={viewer}>
		{#each groups as g (g.kind + ":" + g.id)}
			{@const headingId = `session-settings-${g.kind}-${g.id.replace(/[^a-z0-9]+/gi, "-")}`}
			<section class={cardClass} aria-labelledby={headingId} data-settings-group={g.kind}>
				<h3 id={headingId} class="mb-1 text-sm font-medium">{headingOf(g)}</h3>
				{#if g.kind === "routines"}
					<p class="text-surface-600-400 mb-3 text-xs">
						What runs on its own between turns. <strong class="font-medium">Off</strong> stops it,
						<strong class="font-medium">Review</strong> holds what it would change for you to accept,
						<strong class="font-medium">Full</strong> applies it. Applies at once.
					</p>
					<div class="flex flex-col gap-2">
						{#each routineItemsOf(g) as item (item.kind === "group" ? `group:${item.group.key}` : item.routine.registrationKey)}
							{#if item.kind === "group"}
								<SessionRoutineGroupRow
									group={drawnRoutineGroup(item.group)}
									routines={item.routines}
									{viewer}
									{statusOf}
									{busy}
									{refusal}
									onwrite={write}
									drawn={drawnRoutine}
								/>
							{:else}
								<SessionRoutineRow
									routine={drawnRoutine(item.routine)}
									{viewer}
									status={statusOf(item.routine.registrationKey)}
									{busy}
									{refusal}
									onwrite={write}
								/>
							{/if}
						{/each}
					</div>
					{@const keepRunning = keepRunningFieldsOf(g)}
					{#if keepRunning.on}
						<div class="mt-3 flex flex-col gap-3" data-testid="keep-running">
							{@render fieldRow(withPending(keepRunning.on, pending), g)}
							<!-- The minutes follow the switch as drawn, at once. -->
							{#if keepRunning.minutes && withPending(keepRunning.on, pending).value === true}
								{@render fieldRow(withPending(keepRunning.minutes, pending), g)}
							{/if}
						</div>
					{/if}
				{:else}
					<p class="text-surface-600-400 mb-3 text-xs">
						{#if g.description}{g.description}{/if}
						Applies at once.
					</p>
					{@render fieldList(g.fields, g)}
				{/if}
			</section>
		{/each}
		{#if hasSpeech}
			<section class={cardClass} aria-labelledby="session-settings-read-aloud" data-settings-group="speech">
				<h3 id="session-settings-read-aloud" class="mb-1 text-sm font-medium">Read aloud</h3>
				<p class="text-surface-600-400 mb-3 text-xs">
					Whether replies are spoken, and in what voice. Applies at once.
				</p>
				<SpeechSettingsBlock
					fields={speechFields}
					envoys={speechEnvoys}
					narratorLine={form?.speechNarrator}
					readAloudAbsent={form?.readAloudAbsent}
					isAdmin={viewer === "admin"}
					{sessionId}
					showSpokenLines={viewer === "owner" || !!userCtx?.user?.isAdmin}
					{refusal}
					onwrite={write}
				/>
			</section>
		{/if}
	</div>
{/if}

{#if wording && wordingOption && wording.group.pipeline}
	<PromptWordingDialog
		slug={wording.group.pipeline}
		{sessionId}
		option={wordingOption}
		fieldId={wording.field.id}
		rowLabel={wordingRowLabel(wording.group, wording.field)}
		fieldLabel={humanizeFieldName}
		canPick={wording.field.editable && !busy(wording.field)}
		onPick={(id) => write(wording!.field, String(id))}
		onClose={() => (wording = null)}
	/>
{/if}
