<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatDistanceToNow } from 'date-fns';
	import { FileText, Plus, Sparkles } from '@lucide/svelte';
	import NewNoteDialog from '#lib/components/NewNoteDialog.svelte';
	import { notesState } from '#lib/stores/notes.svelte';
	import { getExcerpt, getTags, getTitle } from '#lib/utils/markdown';

	let showNewNote = $state(false);
</script>

<svelte:head>
	<title>Notes · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
		<div class="flex items-end justify-between gap-4">
			<div>
				<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Library</p>
				<h1 class="mt-1 font-serif text-3xl font-semibold tracking-tight">All notes</h1>
				<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
					{notesState.notes.length}
					{notesState.notes.length === 1 ? 'note' : 'notes'} · Markdown, stored locally
				</p>
			</div>
			<button
				type="button"
				class="inline-flex shrink-0 items-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-stone-50 shadow-sm transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
				onclick={() => (showNewNote = true)}
			>
				<Plus size={16} strokeWidth={2.2} />
				New Note
			</button>
		</div>

		<div class="mt-8">
			{#if notesState.loading}
				<div
					class="rounded-2xl border border-dashed border-stone-200 px-6 py-10 text-sm text-stone-400 dark:border-stone-800"
				>
					Loading your notes…
				</div>
			{:else if notesState.notes.length === 0}
				<div
					class="rounded-3xl border border-dashed border-stone-300 bg-white/50 px-6 py-14 text-center dark:border-stone-700 dark:bg-stone-900/40"
				>
					<div
						class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
					>
						<Sparkles size={20} strokeWidth={1.7} />
					</div>
					<h2 class="mt-4 font-serif text-xl font-semibold">Your library is empty</h2>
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
			{:else}
				<ul class="grid gap-3 sm:grid-cols-2">
					{#each notesState.notes as note (note.id)}
						{@const title = getTitle(note.markdown)}
						{@const excerpt = getExcerpt(note.markdown, 180)}
						{@const tags = getTags(note.markdown)}
						<li>
							<a
								href={note.slug ? resolve('/notes/[slug]', { slug: note.slug }) : resolve('/notes')}
								class="group block h-full rounded-2xl border border-stone-200/90 bg-white/70 p-5 transition hover:border-stone-300 hover:bg-white hover:shadow-sm dark:border-stone-800 dark:bg-stone-900/50 dark:hover:border-stone-700 dark:hover:bg-stone-900"
							>
								<div class="flex items-baseline justify-between gap-3">
									<div class="flex min-w-0 items-center gap-2">
										<FileText
											size={15}
											strokeWidth={1.7}
											class="shrink-0 text-stone-400 group-hover:text-stone-600 dark:group-hover:text-stone-300"
										/>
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
