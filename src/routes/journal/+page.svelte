<script lang="ts">
	import JournalView from '#lib/components/JournalView.svelte';
	import { todayISO } from '#lib/utils/date';

	const today = todayISO();
</script>

<JournalView focusDate={today} />
