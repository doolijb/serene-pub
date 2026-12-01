<script lang="ts">
	/** Test fixture: a detail with local state that counts its creations. */
	import { detailMounts } from "./panelSplitModeMounts"

	detailMounts.count++
	let typed = $state("")
</script>

<input data-test-detail bind:value={typed} />
