<script lang="ts">
	/**
	 * `/admin/...` are the Admin view's addresses, not pages (ruled
	 * 2026-09-27: admin is purely the sidebar view and Focus). Loading one
	 * renders nothing here: the shell opens the Admin view in Focus at that
	 * section (`Layout.svelte`, "Focus has an address"; `adminRouter`).
	 *
	 * A member at the address gets the not-found state from the shell
	 * (`Layout.svelte`, `addressNotFound`), which never renders this; every
	 * admin socket handler checks again, and that is the boundary.
	 */
	let { children } = $props()
</script>

{@render children?.()}
