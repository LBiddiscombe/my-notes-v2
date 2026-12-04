<script lang="ts">
	import { CalendarDays } from '@lucide/svelte';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<svelte:head>
	<title>Journal · My Notes</title>
</svelte:head>

<ComingSoon
	title="Daily Journal"
	description="The date-ordered, windowed journal is the next slice. This route will show one continuous document with a single live editor and read-only neighbouring days."
	icon={CalendarDays}
/>
