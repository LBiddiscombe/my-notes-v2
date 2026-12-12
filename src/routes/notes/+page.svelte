<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { formatDistanceToNow } from 'date-fns';
	import { FileText, Plus, Sparkles, Star, X } from '@lucide/svelte';
	import NewNoteDialog from '#lib/components/NewNoteDialog.svelte';
	import { library } from '#lib/stores/library.svelte';
	import { noteHref, summariseNote } from '#lib/utils/noteSummary';
	import { searchNotes } from '#lib/utils/search';
	import { filterNotesByTags, normalizeTag } from '#lib/utils/tags';

	let showNewNote = $state(false);

	const searchQuery = $derived(page.url.searchParams.get('q')?.trim() ?? '');
	const activeTags = $derived(
		(page.url.searchParams.get('tags') ?? '').split(',').map(normalizeTag).filter(Boolean)
	);
	const pageNotes = $derived(library.pageNotes);
	const allTags = $derived(
		[...new Set(pageNotes.flatMap((note) => library.syntaxFor(note).tags))].sort()
	);
	const tagOptions = $derived([...new Set([...allTags, ...activeTags])].sort());
	const visibleCards = $derived.by(() => {
		if (searchQuery) {
			return searchNotes(pageNotes, searchQuery, activeTags, library.syntaxFor).map((result) => ({
				note: result.note,
				title: result.title,
				excerpt: result.snippet,
				tags: result.matchedTags.length > 0 ? result.matchedTags : result.tags
			}));
		}

		return filterNotesByTags(pageNotes, activeTags, library.syntaxFor).map((note) => {
			const summary = summariseNote(note, {
				syntax: library.syntaxFor(note),
				excerptLength: 180
			});
			return {
				note,
				title: summary.title,
				excerpt: summary.excerpt,
				tags: summary.tags
			};
		});
	});

	function updateFilters(tags: string[], query = searchQuery) {
		const parts: string[] = [];
		if (query.trim()) parts.push(`q=${encodeURIComponent(query.trim())}`);
		if (tags.length > 0) parts.push(`tags=${encodeURIComponent(tags.join(','))}`);

		const suffix = parts.length > 0 ? `?${parts.join('&')}` : '';
		const target = `${resolve('/notes')}${suffix}`;
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void goto(target, {
			replace: true,
			reset: false
		});
	}

	function toggleTag(tag: string) {
		const next = activeTags.includes(tag)
			? activeTags.filter((item) => item !== tag)
			: [...activeTags, tag];
		updateFilters(next);
	}
</script>

<svelte:head>
	<title>Notes · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-[var(--list-max-width)] px-5 py-8 sm:px-8 sm:py-10">
		<div class="flex items-end justify-between gap-4">
			<div>
				<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">
					{searchQuery ? 'Search' : activeTags.length > 0 ? 'Filtered' : 'Library'}
				</p>
				<h1 class="mt-1 font-heading text-3xl font-semibold tracking-tight">
					{#if searchQuery}
						Results for “{searchQuery}”
					{:else if activeTags.length > 0}
						Tagged notes
					{:else}
						All notes
					{/if}
				</h1>
				<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
					{visibleCards.length}
					{visibleCards.length === 1 ? 'note' : 'notes'}
					{#if searchQuery}
						· matching Page Notes
					{:else}
						· Markdown, stored locally
					{/if}
				</p>
			</div>
			<div class="flex shrink-0 items-center gap-2">
				{#if searchQuery}
					<button
						type="button"
						class="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-2 text-xs font-medium text-stone-600 transition hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-900"
						onclick={() => updateFilters(activeTags, '')}
					>
						<X size={13} strokeWidth={2} />
						Clear search
					</button>
				{/if}
				<button
					type="button"
					class="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-stone-50 shadow-sm transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
					onclick={() => (showNewNote = true)}
				>
					<Plus size={16} strokeWidth={2.2} />
					New Note
				</button>
			</div>
		</div>

		{#if tagOptions.length > 0}
			<div class="mt-6 flex flex-wrap items-center gap-1.5">
				<button
					type="button"
					class="rounded-full px-2.5 py-1 text-[11px] font-medium transition {activeTags.length ===
					0
						? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
						: 'border border-stone-200 text-stone-500 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-900'}"
					onclick={() => updateFilters([])}
				>
					All
				</button>
				{#each tagOptions as tag (tag)}
					<button
						type="button"
						aria-pressed={activeTags.includes(tag)}
						class="rounded-full px-2.5 py-1 text-[11px] font-medium transition {activeTags.includes(
							tag
						)
							? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
							: 'border border-stone-200 text-stone-500 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-900'}"
						onclick={() => toggleTag(tag)}
					>
						#{tag}
					</button>
				{/each}
			</div>
		{/if}

		<div class="mt-8">
			{#if library.loading}
				<div
					class="rounded-2xl border border-dashed border-stone-200 px-6 py-10 text-sm text-stone-400 dark:border-stone-800"
				>
					Loading your notes…
				</div>
			{:else if pageNotes.length === 0}
				<div
					class="rounded-3xl border border-dashed border-stone-300 bg-white/50 px-6 py-14 text-center dark:border-stone-700 dark:bg-stone-900/40"
				>
					<div
						class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
					>
						<Sparkles size={20} strokeWidth={1.7} />
					</div>
					<h2 class="mt-4 font-heading text-xl font-semibold">Your library is empty</h2>
					<p class="mx-auto mt-1 max-w-sm text-sm text-stone-500 dark:text-stone-400">
						Create a Page Note to start writing. Everything is stored in this browser.
					</p>
					<button
						type="button"
						class="mt-5 inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-stone-50 transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
						onclick={() => (showNewNote = true)}
					>
						<Plus size={16} strokeWidth={2.2} />
						Create your first note
					</button>
				</div>
			{:else if visibleCards.length === 0}
				<div
					class="rounded-2xl border border-dashed border-stone-200 px-6 py-10 text-center text-sm text-stone-400 dark:border-stone-800"
				>
					{#if searchQuery}
						No Page Notes match “{searchQuery}”
						{#if activeTags.length > 0}
							with {activeTags.map((tag) => `#${tag}`).join(' · ')}
						{/if}.
					{:else}
						No notes tagged
						<span class="font-medium text-stone-600 dark:text-stone-300">
							{activeTags.map((tag) => `#${tag}`).join(' · ')}
						</span>.
					{/if}
					<button
						type="button"
						class="mt-3 block w-full text-xs font-medium text-stone-500 underline-offset-2 hover:underline dark:text-stone-400"
						onclick={() => updateFilters([], '')}
					>
						Clear filters
					</button>
				</div>
			{:else}
				<ul class="grid gap-3 sm:grid-cols-2">
					{#each visibleCards as card (card.note.id)}
						{@const note = card.note}
						<li>
							<a
								href={noteHref(note)}
								class="group block h-full rounded-2xl border border-stone-200/90 bg-white/70 p-5 transition hover:border-stone-300 hover:bg-white hover:shadow-sm dark:border-stone-800 dark:bg-stone-900/50 dark:hover:border-stone-700 dark:hover:bg-stone-900"
							>
								<div
									class="flex flex-col items-start gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3"
								>
									<div class="flex max-w-full min-w-0 items-center gap-2">
										<FileText
											size={15}
											strokeWidth={1.7}
											class="shrink-0 text-stone-400 group-hover:text-stone-600 dark:group-hover:text-stone-300"
										/>
										<h2 class="truncate font-heading text-lg font-semibold tracking-tight">
											{card.title}
										</h2>
										{#if note.bookmarked}
											<Star
												size={13}
												strokeWidth={1.8}
												fill="currentColor"
												class="shrink-0 text-amber-500"
											/>
										{/if}
									</div>
									<time
										class="shrink-0 text-[10px] text-stone-400 dark:text-stone-500"
										datetime={note.updatedAt.toISOString()}
									>
										{formatDistanceToNow(note.updatedAt, { addSuffix: true })}
									</time>
								</div>

								{#if card.excerpt}
									<p
										class="mt-2 line-clamp-2 text-[13px] leading-relaxed text-stone-500 dark:text-stone-400"
									>
										{card.excerpt}
									</p>
								{:else}
									<p class="mt-2 text-[13px] text-stone-400 italic dark:text-stone-500">
										Empty note
									</p>
								{/if}

								{#if card.tags.length > 0}
									<div class="mt-3 flex flex-wrap gap-1.5">
										{#each card.tags as tag (tag)}
											<span
												class="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] text-stone-500 dark:bg-stone-800 dark:text-stone-400"
											>
												#{tag}
											</span>
										{/each}
									</div>
								{/if}
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>
</div>

{#if showNewNote}
	<NewNoteDialog onclose={() => (showNewNote = false)} />
{/if}
