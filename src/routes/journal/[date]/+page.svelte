<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { CalendarDays } from '@lucide/svelte';
	import { formatJournalDate } from '#lib/utils/date';

	const date = $derived(page.params.date ?? '');
	const label = $derived.by(() => {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
		try {
			return formatJournalDate(date);
		} catch {
			return date;
		}
	});
</script>

<svelte:head>
	<title>{label} · Journal · My Notes</title>
</svelte:head>

<div class="grid h-full place-items-center px-6 py-10">
	<div class="max-w-md text-center">
		<div
			class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-900 dark:text-stone-400"
		>
			<CalendarDays size={23} strokeWidth={1.7} />
		</div>
		<p class="mt-5 text-[10px] font-semibold tracking-[0.16em] text-stone-400 uppercase">
			Daily Journal
		</p>
		<h1 class="mt-2 font-serif text-3xl font-semibold tracking-tight">{label}</h1>
		<p class="mt-3 text-sm leading-relaxed text-stone-500 dark:text-stone-400">
			This date is wired up and ready for the windowed journal editor. The editor itself is the next
			slice; the calendar navigation, date routes and marks for existing entries are already here.
		</p>
		<a
			href={resolve('/notes')}
			class="mt-6 inline-flex rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-900"
		>
			Back to notes
		</a>
	</div>
</div>
