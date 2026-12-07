<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { formatDistanceToNow } from 'date-fns';
	import { CalendarDays, FileText, Star, Tags } from '@lucide/svelte';
	import { notesState } from '#lib/stores/notes.svelte';
	import { readNote } from '#lib/noteSyntax';
	import type { Note } from '#lib/types';
	import { getNoteTitle } from '#lib/utils/search';
	import { normalizeTag } from '#lib/utils/tags';

	const tag = $derived(normalizeTag(page.params.tag ?? ''));
	const extraTags = $derived(
		(page.url.searchParams.get('tags') ?? '').split(',').map(normalizeTag).filter(Boolean)
	);
	const selectedTags = $derived([...new Set([tag, ...extraTags].filter(Boolean))]);
	const taggedNotes = $derived(
		notesState.notes.filter((note) => {
			const noteTags = readNote(note.markdown).tags;
			return selectedTags.every((item) => noteTags.includes(item));
		})
	);
	const relatedTags = $derived(
		[
			...new Set(
				notesState.notes
					.map((note) => readNote(note.markdown).tags)
					.filter((noteTags) => noteTags.includes(tag))
					.flat()
			)
		]
			.filter((item) => item !== tag)
			.sort()
	);

	function toggleRelatedTag(item: string) {
		const next = extraTags.includes(item)
			? extraTags.filter((tag) => tag !== item)
			: [...extraTags, item];
		const parts: string[] = [];
		if (next.length > 0) parts.push(`tags=${encodeURIComponent(next.join(','))}`);

		const suffix = parts.length > 0 ? `?${parts.join('&')}` : '';
		const target = `${resolve('/tags/[tag]', { tag })}${suffix}`;
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void goto(target, {
			replace: true,
			reset: false
		});
	}

	function noteHref(note: Note) {
		if (note.kind === 'journal' && note.journalDate) {
			return resolve('/journal/[date]', { date: note.journalDate });
		}
		if (note.slug) return resolve('/notes/[slug]', { slug: note.slug });
		return resolve('/notes');
	}
</script>

<svelte:head>
	<title>#{tag} · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
		<a
			href={resolve('/tags')}
			class="text-xs text-stone-400 transition hover:text-stone-700 dark:hover:text-stone-200"
		>
			← All tags
		</a>
		<div class="mt-3">
			<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Tag</p>
			<h1 class="mt-1 font-serif text-3xl font-semibold tracking-tight">#{tag}</h1>
			<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
				{taggedNotes.length}
				{taggedNotes.length === 1 ? 'note' : 'notes'}
				{#if selectedTags.length > 1}
					· also tagged {selectedTags
						.filter((item) => item !== tag)
						.map((item) => `#${item}`)
						.join(' · ')}
				{/if}
			</p>
		</div>

		{#if relatedTags.length > 0}
			<div class="mt-5 flex flex-wrap items-center gap-1.5">
				<span class="text-[10px] font-semibold tracking-[0.12em] text-stone-400 uppercase">
					Narrow by
				</span>
				{#each relatedTags as item (item)}
					<button
						type="button"
						aria-pressed={extraTags.includes(item)}
						class="rounded-full px-2.5 py-1 text-[11px] font-medium transition {extraTags.includes(
							item
						)
							? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
							: 'border border-stone-200 text-stone-500 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-900'}"
						onclick={() => toggleRelatedTag(item)}
					>
						#{item}
					</button>
				{/each}
			</div>
		{/if}

		<div class="mt-8">
			{#if notesState.loading}
				<div
					class="rounded-2xl border border-dashed border-stone-200 px-6 py-10 text-sm text-stone-400 dark:border-stone-800"
				>
					Loading notes…
				</div>
			{:else if taggedNotes.length === 0}
				<div
					class="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700"
				>
					<div
						class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
					>
						<Tags size={20} strokeWidth={1.7} />
					</div>
					<h2 class="mt-4 font-serif text-xl font-semibold">No matching notes</h2>
					<p class="mx-auto mt-1 max-w-sm text-sm text-stone-500 dark:text-stone-400">
						Nothing is tagged with this combination yet.
					</p>
					<a
						href={resolve('/tags')}
						class="mt-4 inline-flex rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-900"
					>
						Back to tags
					</a>
				</div>
			{:else}
				<ul class="grid gap-3 sm:grid-cols-2">
					{#each taggedNotes as note (note.id)}
						{@const syntax = readNote(note.markdown)}
						{@const title =
							note.kind === 'journal' ? getNoteTitle(note) : (syntax.title ?? 'Untitled Note')}
						{@const excerpt = syntax.plainText.slice(0, 180)}
						{@const tags = syntax.tags}
						<li>
							<a
								href={noteHref(note)}
								class="group block h-full rounded-2xl border border-stone-200/90 bg-white/70 p-5 transition hover:border-stone-300 hover:bg-white hover:shadow-sm dark:border-stone-800 dark:bg-stone-900/50 dark:hover:border-stone-700 dark:hover:bg-stone-900"
							>
								<div class="flex items-baseline justify-between gap-3">
									<div class="flex min-w-0 items-center gap-2">
										{#if note.kind === 'journal'}
											<CalendarDays
												size={15}
												strokeWidth={1.7}
												class="shrink-0 text-stone-400 group-hover:text-stone-600 dark:group-hover:text-stone-300"
											/>
										{:else}
											<FileText
												size={15}
												strokeWidth={1.7}
												class="shrink-0 text-stone-400 group-hover:text-stone-600 dark:group-hover:text-stone-300"
											/>
										{/if}
										<h2 class="truncate font-serif text-lg font-semibold tracking-tight">
											{title}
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

								{#if excerpt}
									<p
										class="mt-2 line-clamp-2 text-[13px] leading-relaxed text-stone-500 dark:text-stone-400"
									>
										{excerpt}
									</p>
								{/if}

								<div class="mt-3 flex flex-wrap gap-1.5">
									{#each tags as item (item)}
										<span
											class="rounded-full px-2 py-0.5 text-[10px] {selectedTags.includes(item)
												? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
												: 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'}"
										>
											#{item}
										</span>
									{/each}
								</div>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>
</div>
