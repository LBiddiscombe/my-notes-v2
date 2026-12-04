<script lang="ts">
	import { Trash2 } from '@lucide/svelte';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<svelte:head>
	<title>Trash · My Notes</title>
</svelte:head>

<ComingSoon
	title="Trash"
	description="Deleted Notes will wait here for 30 days and can be restored. The Trash view and soft-delete flow arrive in the Safety & Polish milestone."
	icon={Trash2}
/>
