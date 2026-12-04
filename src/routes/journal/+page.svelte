<script lang="ts">
	import JournalEditor from '#lib/components/JournalEditor.svelte';
	import { todayISO } from '#lib/utils/date';

	const today = todayISO();
</script>

<JournalEditor date={today} />
