<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import {
		add,
		eachDayOfInterval,
		endOfMonth,
		endOfWeek,
		format,
		isSameMonth,
		isToday,
		startOfMonth,
		startOfWeek,
		sub
	} from 'date-fns';
	import { ChevronLeft, ChevronRight } from '@lucide/svelte';
	import { todayISO } from '#lib/utils/date';

	interface Props {
		journalDates?: string[];
		onNavigate?: () => void;
	}

	let { journalDates = [], onNavigate }: Props = $props();

	let month = $state(startOfMonth(new Date()));

	const days = $derived(
		eachDayOfInterval({
			start: startOfWeek(month, { weekStartsOn: 1 }),
			end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 })
		})
	);
	const journalSet = $derived(new Set(journalDates));
	const selectedDate = $derived(
		page.url.pathname.startsWith('/journal/') ? page.url.pathname.slice('/journal/'.length) : ''
	);
</script>

<div
	class="mx-3 mt-4 rounded-xl border border-stone-200/80 bg-white/60 p-2.5 dark:border-stone-700/70 dark:bg-stone-950/40"
>
	<div class="flex items-center justify-between">
		<button
			type="button"
			class="rounded-md p-1 text-stone-400 transition hover:bg-stone-200/60 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
			onclick={() => (month = sub(month, { months: 1 }))}
			aria-label="Previous month"
		>
			<ChevronLeft size={14} strokeWidth={2} />
		</button>
		<span class="text-[11px] font-semibold tracking-wide text-stone-600 dark:text-stone-300">
			{format(month, 'MMMM yyyy')}
		</span>
		<button
			type="button"
			class="rounded-md p-1 text-stone-400 transition hover:bg-stone-200/60 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
			onclick={() => (month = add(month, { months: 1 }))}
			aria-label="Next month"
		>
			<ChevronRight size={14} strokeWidth={2} />
		</button>
	</div>

	<div
		class="mt-2 grid grid-cols-7 text-center text-[9px] font-medium tracking-wide text-stone-400 uppercase"
	>
		<span>M</span>
		<span>T</span>
		<span>W</span>
		<span>T</span>
		<span>F</span>
		<span>S</span>
		<span>S</span>
	</div>

	<div class="mt-1 grid grid-cols-7 gap-0.5">
		{#each days as day (day.toISOString())}
			{@const date = todayISO(day)}
			<a
				href={resolve('/journal/[date]', { date })}
				onclick={() => onNavigate?.()}
				class="calendar-day relative grid h-7 place-items-center rounded-md text-[11px] transition {date ===
				selectedDate
					? 'bg-stone-900 font-semibold text-stone-50 dark:bg-stone-100 dark:text-stone-900'
					: isToday(day)
						? 'font-semibold text-stone-900 hover:bg-stone-200/60 dark:text-stone-100 dark:hover:bg-stone-800'
						: isSameMonth(day, month)
							? 'text-stone-600 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800'
							: 'text-stone-300 hover:bg-stone-100 dark:text-stone-700 dark:hover:bg-stone-900'}"
				aria-label={format(day, 'd MMMM yyyy')}
			>
				{format(day, 'd')}
				{#if journalSet.has(date)}
					<span class="absolute bottom-0.5 h-0.5 w-0.5 rounded-full bg-current opacity-60"></span>
				{/if}
			</a>
		{/each}
	</div>

	<a
		href={resolve('/journal/[date]', { date: todayISO() })}
		onclick={() => onNavigate?.()}
		class="mt-2 block rounded-md border border-stone-200 py-1 text-center text-[10px] font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 dark:border-stone-700 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
	>
		Today
	</a>
</div>
