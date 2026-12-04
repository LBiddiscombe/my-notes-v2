<script lang="ts">
	import { CheckSquare } from '@lucide/svelte';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<svelte:head>
	<title>Tasks · My Notes</title>
</svelte:head>

<ComingSoon
	title="Tasks"
	description="Tasks are indexed from Markdown checkboxes. The Today / Upcoming / No date / Completed view, due dates and planned days arrive in the Tasks milestone."
	icon={CheckSquare}
/>
