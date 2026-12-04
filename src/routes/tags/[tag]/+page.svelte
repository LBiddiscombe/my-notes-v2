<script lang="ts">
	import { page } from '$app/state';
	import { Tags } from '@lucide/svelte';
	import ComingSoon from '#lib/components/ComingSoon.svelte';

	const tag = $derived(page.params.tag ?? '');
</script>

<svelte:head>
	<title>#{tag} · My Notes</title>
</svelte:head>

<ComingSoon
	title={`#${tag}`}
	description="Tag filtering is part of the next slice. For now, tags are written inline and visible in the sidebar and note header."
	icon={Tags}
/>
