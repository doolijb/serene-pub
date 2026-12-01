<script lang="ts">
	import { Dialog, Portal } from "@skeletonlabs/skeleton-svelte"
	import Select from "./Select.svelte"

	let { modal = true }: { modal?: boolean } = $props()
	let value = $state("jan")
	const options = [
		{ value: "jan", label: "January" },
		{ value: "feb", label: "February", hint: "Short month" },
		{ value: "mar", label: "March" }
	]
</script>

<Dialog open {modal}>
	<Portal>
		<Dialog.Backdrop />
		<Dialog.Positioner>
			<Dialog.Content>
				<Dialog.Title>Pick</Dialog.Title>
				<Select label="Month" {options} bind:value />
			</Dialog.Content>
		</Dialog.Positioner>
	</Portal>
</Dialog>
