<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatDistanceToNow } from 'date-fns';
	import { CalendarDays, FileText, Star, StarOff } from '@lucide/svelte';
	import { setNoteBookmarked } from '#lib/db/notes';
	import { notesState } from '#lib/stores/notes.svelte';
	import { showNotice } from '#lib/stores/notice.svelte';
	import type { Note } from '#lib/types';
	import { readNote } from '#lib/noteSyntax';
	import { getNoteTitle } from '#lib/utils/search';

	let removing = $state<number | null>(null);

	const bookmarks = $derived(
		notesState.notes
			.filter((note) => note.bookmarked)
			.sort((a, b) => {
				if (a.kind !== b.kind) return a.kind === 'page' ? -1 : 1;
				if (a.kind === 'journal') {
					return (b.journalDate ?? '').localeCompare(a.journalDate ?? '');
				}
				return getNoteTitle(a).localeCompare(getNoteTitle(b));
			})
	);

	function noteHref(note: Note) {
		if (note.kind === 'journal' && note.journalDate) {
			return resolve('/journal/[date]', { date: note.journalDate });
		}
		if (note.slug) return resolve('/notes/[slug]', { slug: note.slug });
		return resolve('/notes');
	}

	async function removeBookmark(note: Note) {
		if (!note.id || removing !== null) return;

		removing = note.id;
		try {
			await setNoteBookmarked(note.id, false);
			showNotice(`Removed “${getNoteTitle(note)}” from bookmarks`);
		} catch (cause) {
			showNotice(cause instanceof Error ? cause.message : String(cause));
		} finally {
			removing = null;
		}
	}
</script>

<svelte:head>
	<title>Bookmarks · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
		<div>
			<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Library</p>
			<h1 class="mt-1 font-serif text-3xl font-semibold tracking-tight">Bookmarks</h1>
			<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
				{bookmarks.length}
				{bookmarks.length === 1 ? 'bookmark' : 'bookmarks'} kept close
			</p>
		</div>

		<div class="mt-8">
			{#if notesState.loading}
				<div
					class="rounded-2xl border border-dashed border-stone-200 px-6 py-10 text-sm text-stone-400 dark:border-stone-800"
				>
					Loading bookmarks…
				</div>
			{:else if bookmarks.length === 0}
				<div
					class="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700"
				>
					<div
						class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
					>
						<Star size={20} strokeWidth={1.7} />
					</div>
					<h2 class="mt-4 font-serif text-xl font-semibold">No bookmarks yet</h2>
					<p class="mx-auto mt-1 max-w-sm text-sm text-stone-500 dark:text-stone-400">
						Use the star on a Page Note or Journal Entry to keep it here.
					</p>
					<a
						href={resolve('/notes')}
						class="mt-5 inline-flex rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-stone-50 transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
					>
						Browse notes
					</a>
				</div>
			{:else}
				<ul class="grid gap-3 sm:grid-cols-2">
					{#each bookmarks as note (note.id)}
						{@const syntax = readNote(note.markdown)}
						{@const title =
							note.kind === 'journal' ? getNoteTitle(note) : (syntax.title ?? 'Untitled Note')}
						{@const excerpt = syntax.plainText.slice(0, 180)}
						{@const tags = syntax.tags}
						<li
							class="group relative rounded-2xl border border-stone-200/90 bg-white/70 p-5 transition hover:border-stone-300 hover:bg-white hover:shadow-sm dark:border-stone-800 dark:bg-stone-900/50 dark:hover:border-stone-700 dark:hover:bg-stone-900"
						>
							<a href={noteHref(note)} class="block">
								<div class="flex items-baseline justify-between gap-3 pr-8">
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
								{:else}
									<p class="mt-2 text-[13px] text-stone-400 italic dark:text-stone-500">
										Empty note
									</p>
								{/if}

								{#if tags.length > 0}
									<div class="mt-3 flex flex-wrap gap-1.5">
										{#each tags as tag (tag)}
											<span
												class="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] text-stone-500 dark:bg-stone-800 dark:text-stone-400"
											>
												#{tag}
											</span>
										{/each}
									</div>
								{/if}
							</a>

							<button
								type="button"
								class="absolute top-3.5 right-3.5 rounded-md p-1.5 text-amber-500 transition hover:bg-stone-100 hover:text-stone-600 disabled:opacity-40 dark:hover:bg-stone-800 dark:hover:text-stone-300"
								onclick={() => void removeBookmark(note)}
								disabled={removing !== null}
								aria-label={`Remove bookmark from ${title}`}
								title="Remove bookmark"
							>
								<StarOff size={15} strokeWidth={1.8} />
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>
</div>
