<script lang="ts">
	import { Settings } from '@lucide/svelte';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<svelte:head>
	<title>Settings · My Notes</title>
</svelte:head>

<ComingSoon
	title="Settings"
	description="Backup, restore, v1 import, storage status and appearance settings will live here. For this slice, notes are already persisted in IndexedDB."
	icon={Settings}
/>
