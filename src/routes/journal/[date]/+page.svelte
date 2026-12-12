<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { FileQuestion } from '@lucide/svelte';
	import JournalView from '#lib/components/JournalView.svelte';
	import { isValidJournalDate } from '#lib/utils/date';

	const date = $derived(page.params.date ?? '');
	const valid = $derived(isValidJournalDate(date));
</script>

{#if valid}
	{#key date}
		<JournalView focusDate={date} />
	{/key}
{:else}
	<div class="grid h-full place-items-center px-6">
		<div class="max-w-sm text-center">
			<div
				class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
			>
				<FileQuestion size={20} strokeWidth={1.7} />
			</div>
			<h1 class="mt-4 font-heading text-2xl font-semibold">Invalid journal date</h1>
			<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
				Journal dates use the format YYYY-MM-DD.
			</p>
			<a
				href={resolve('/journal')}
				class="mt-5 inline-flex rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-900"
			>
				Back to today
			</a>
		</div>
	</div>
{/if}
