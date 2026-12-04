<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { CalendarDays } from '@lucide/svelte';
	import JournalDay from '#lib/components/JournalDay.svelte';
	import { notesState } from '#lib/stores/notes.svelte';
	import { eachISODate, shiftISODate, todayISO } from '#lib/utils/date';

	interface Props {
		focusDate: string;
	}

	let { focusDate }: Props = $props();

	const WINDOW_DAYS = 14;
	const LOAD_DAYS = 30;

	let container: HTMLDivElement;
	let activeDate = $state(untrack(() => focusDate));
	let windowStart = $state(untrack(() => shiftISODate(focusDate, -WINDOW_DAYS)));
	let windowEnd = $state(untrack(() => shiftISODate(focusDate, WINDOW_DAYS)));
	let initialized = $state(false);
	let loadingOlder = false;
	let loadingNewer = false;

	const today = todayISO();
	const days = $derived(eachISODate(windowStart, windowEnd));
	const journalByDate = $derived.by(() => {
		const map: Record<string, (typeof notesState.notes)[number]> = {};
		for (const note of notesState.notes) {
			if (note.kind === 'journal' && note.journalDate) map[note.journalDate] = note;
		}
		return map;
	});
	const earliestEntry = $derived.by(() => {
		const dates = notesState.notes
			.filter((note) => note.kind === 'journal' && note.journalDate)
			.map((note) => note.journalDate as string)
			.sort();
		return dates[0];
	});
	const minStart = $derived(shiftISODate(earliestEntry ?? focusDate, -LOAD_DAYS));
	const maxEnd = $derived(shiftISODate(today, 365));

	function scrollToDate(date: string, behavior: ScrollBehavior = 'auto') {
		const element = document.getElementById(`journal-day-${date}`);
		if (!element || !container) return;
		container.scrollTo({ top: element.offsetTop - 56, behavior });
	}

	async function activate(date: string) {
		if (date === activeDate) return;

		const element = document.getElementById(`journal-day-${date}`);
		const beforeTop = element?.getBoundingClientRect().top ?? 0;
		activeDate = date;
		await tick();

		requestAnimationFrame(() => {
			const afterTop = element?.getBoundingClientRect().top ?? 0;
			if (container) container.scrollTop += afterTop - beforeTop;
		});
	}

	async function loadOlder() {
		if (loadingOlder || windowStart <= minStart) return;

		loadingOlder = true;
		const beforeHeight = container.scrollHeight;
		const beforeTop = container.scrollTop;
		windowStart = shiftISODate(windowStart, -LOAD_DAYS);
		await tick();

		requestAnimationFrame(() => {
			container.scrollTop = beforeTop + (container.scrollHeight - beforeHeight);
			loadingOlder = false;
		});
	}

	async function loadNewer() {
		if (loadingNewer || windowEnd >= maxEnd) return;

		loadingNewer = true;
		windowEnd = shiftISODate(windowEnd, LOAD_DAYS);
		await tick();
		loadingNewer = false;
	}

	function handleScroll() {
		if (!initialized || !container) return;

		if (container.scrollTop < 320) {
			void loadOlder();
			return;
		}

		const remaining = container.scrollHeight - container.scrollTop - container.clientHeight;
		if (remaining < 640) void loadNewer();
	}

	$effect(() => {
		if (notesState.loading || initialized) return;

		void tick().then(() => {
			scrollToDate(focusDate);
			initialized = true;
		});
	});
</script>

<div
	bind:this={container}
	class="relative h-full overflow-y-auto"
	onscroll={handleScroll}
	role="presentation"
>
	<div
		class="sticky top-0 z-20 border-b border-stone-200/80 bg-stone-50/90 px-4 py-2 backdrop-blur dark:border-stone-800/80 dark:bg-stone-950/90"
	>
		<div class="mx-auto flex max-w-[52rem] items-center justify-between">
			<div class="flex items-center gap-2 text-sm font-semibold tracking-tight">
				<CalendarDays size={16} strokeWidth={1.8} class="text-stone-400" />
				Journal
			</div>
			<a
				href={resolve('/journal/[date]', { date: today })}
				class="rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-stone-600 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
			>
				Today
			</a>
		</div>
	</div>

	{#if notesState.loading}
		<div class="mx-auto max-w-[52rem] px-4 py-8 text-sm text-stone-400">Loading journal…</div>
	{:else}
		<div class="pb-32">
			{#each days as date (date)}
				<JournalDay
					{date}
					note={journalByDate[date]}
					active={date === activeDate}
					autofocus={date === focusDate}
					onactivate={() => {
						void activate(date);
					}}
				/>
			{/each}
		</div>
	{/if}
</div>
