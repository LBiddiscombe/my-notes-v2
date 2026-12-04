<script lang="ts">
	import { Tags } from '@lucide/svelte';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<svelte:head>
	<title>Tags · My Notes</title>
</svelte:head>

<ComingSoon
	title="Tags"
	description="The Tags view will list every inline #tag with a Note count. Selecting tags will narrow the Notes list using AND filtering."
	icon={Tags}
/>
