<script lang="ts">
	import { onDestroy } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		CalendarDays,
		Check,
		ChevronLeft,
		ChevronRight,
		CircleAlert,
		Loader2,
		Star
	} from '@lucide/svelte';
	import Editor from '#lib/components/Editor.svelte';
	import { getJournalEntry, saveJournalEntry, setNoteBookmarked } from '#lib/db/notes';
	import { getTags } from '#lib/utils/markdown';
	import { formatJournalDate, shiftISODate, todayISO } from '#lib/utils/date';

	interface Props {
		date: string;
	}

	let { date }: Props = $props();

	let markdown = $state('');
	let loading = $state(true);
	let status = $state<'saved' | 'dirty' | 'saving' | 'error'>('saved');
	let error = $state('');
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let entryId = $state<number | undefined>(undefined);
	let bookmarked = $state(false);
	let bookmarking = $state(false);

	const label = $derived(formatJournalDate(date));
	const previousDate = $derived(shiftISODate(date, -1));
	const nextDate = $derived(shiftISODate(date, 1));
	const isCurrentDay = $derived(date === todayISO());
	const tags = $derived(getTags(markdown));
	const statusLabel = $derived(
		status === 'saving'
			? 'Saving…'
			: status === 'dirty'
				? 'Unsaved changes'
				: status === 'error'
					? 'Save failed'
					: 'Saved'
	);

	$effect(() => {
		const currentDate = date;
		let cancelled = false;

		loading = true;
		markdown = '';
		error = '';
		status = 'saved';
		entryId = undefined;
		bookmarked = false;

		getJournalEntry(currentDate)
			.then((entry) => {
				if (cancelled) return;
				markdown = entry?.markdown ?? '';
				entryId = entry?.id;
				bookmarked = entry?.bookmarked ?? false;
				loading = false;
			})
			.catch((cause) => {
				if (cancelled) return;
				error = cause instanceof Error ? cause.message : String(cause);
				loading = false;
				status = 'error';
			});

		return () => {
			cancelled = true;
		};
	});

	async function save() {
		status = 'saving';
		error = '';
		try {
			const saved = await saveJournalEntry(date, markdown);
			if (saved?.id) entryId = saved.id;
			if (!saved) {
				entryId = undefined;
				bookmarked = false;
			}
			status = 'saved';
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
			status = 'error';
		}
	}

	async function toggleBookmark() {
		if (!entryId || bookmarking) return;

		bookmarking = true;
		const next = !bookmarked;
		try {
			await setNoteBookmarked(entryId, next);
			bookmarked = next;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			bookmarking = false;
		}
	}

	function handleChange(value: string) {
		markdown = value;
		status = 'dirty';
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => void save(), 600);
	}

	beforeNavigate(() => {
		if (status === 'dirty') void save();
	});

	onDestroy(() => {
		clearTimeout(saveTimer);
		if (status === 'dirty') void save();
	});
</script>

<svelte:head>
	<title>{label} · Journal · My Notes</title>
</svelte:head>

<div class="flex h-full flex-col">
	<header
		class="shrink-0 border-b border-stone-200/80 bg-white/60 px-4 py-3 backdrop-blur sm:px-6 dark:border-stone-800/80 dark:bg-stone-950/60"
	>
		<div class="mx-auto flex max-w-[52rem] flex-wrap items-center justify-between gap-3">
			<div class="flex min-w-0 items-center gap-2">
				<a
					href={resolve('/journal/[date]', { date: previousDate })}
					class="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					aria-label="Previous day"
				>
					<ChevronLeft size={18} strokeWidth={1.8} />
				</a>

				<div class="min-w-0">
					<p
						class="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.16em] text-stone-400 uppercase"
					>
						<CalendarDays size={12} strokeWidth={1.8} />
						{isCurrentDay ? 'Today' : 'Daily Journal'}
					</p>
					<h1 class="truncate font-serif text-xl font-semibold tracking-tight">{label}</h1>
					{#if tags.length > 0}
						<div class="mt-1 flex flex-wrap gap-1">
							{#each tags as tag (tag)}
								<a
									href={resolve('/tags/[tag]', { tag })}
									class="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500 transition hover:bg-stone-200 hover:text-stone-700 dark:bg-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-200"
								>
									#{tag}
								</a>
							{/each}
						</div>
					{/if}
				</div>

				<a
					href={resolve('/journal/[date]', { date: nextDate })}
					class="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					aria-label="Next day"
				>
					<ChevronRight size={18} strokeWidth={1.8} />
				</a>
			</div>

			<div class="flex items-center gap-3">
				<button
					type="button"
					disabled={!entryId}
					class="rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 disabled:opacity-30 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={() => void toggleBookmark()}
					aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark journal entry'}
					aria-pressed={bookmarked}
				>
					<Star
						size={15}
						strokeWidth={1.8}
						fill={bookmarked ? 'currentColor' : 'none'}
						class={bookmarked ? 'text-amber-500' : ''}
					/>
				</button>
				<div class="flex items-center gap-1.5 text-[11px] text-stone-400">
					{#if status === 'saving'}
						<Loader2 class="animate-spin" size={13} strokeWidth={2} />
					{:else if status === 'error'}
						<CircleAlert size={13} strokeWidth={2} />
					{:else}
						<Check size={13} strokeWidth={2} />
					{/if}
					<span>{statusLabel}</span>
				</div>
				<a
					href={resolve('/journal/[date]', { date: todayISO() })}
					class="rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-stone-600 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
				>
					Today
				</a>
			</div>
		</div>
	</header>

	<div class="min-h-0 flex-1">
		{#if loading}
			<div class="grid h-full place-items-center px-6">
				<p class="flex items-center gap-2 text-sm text-stone-400">
					<Loader2 class="animate-spin" size={15} strokeWidth={2} />
					Loading journal…
				</p>
			</div>
		{:else}
			<Editor
				content={markdown}
				autofocus={isCurrentDay}
				placeholder="Write about this day…"
				onchange={handleChange}
			/>
		{/if}
	</div>

	{#if error}
		<div
			class="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300"
		>
			Could not save: {error}
		</div>
	{/if}
</div>
