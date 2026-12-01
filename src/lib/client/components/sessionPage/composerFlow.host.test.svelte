<script lang="ts">
	// Test host: runs `build` inside a component, where lifecycle hooks may register.
	let { build }: { build: () => void } = $props()
	build()
</script>
