<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { FileQuestion, Loader2 } from '@lucide/svelte';
	import NoteEditor from '#lib/components/NoteEditor.svelte';
	import { library } from '#lib/stores/library.svelte';

	const slug = $derived(page.params.slug ?? '');
	const focus = $derived(page.url.searchParams.has('focus'));
	const loading = $derived(library.loading);
	const note = $derived(library.noteBySlug(slug));
</script>

{#if loading}
	<div class="grid h-full place-items-center px-6">
		<p class="flex items-center gap-2 text-sm text-stone-400">
			<Loader2 class="animate-spin" size={15} strokeWidth={2} />
			Loading note…
		</p>
	</div>
{:else if note}
	{#key note.id}
		<NoteEditor {note} autofocus={focus} />
	{/key}
{:else}
	<div class="grid h-full place-items-center px-6">
		<div class="max-w-sm text-center">
			<div
				class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
			>
				<FileQuestion size={20} strokeWidth={1.7} />
			</div>
			<h1 class="mt-4 font-heading text-2xl font-semibold">Note not found</h1>
			<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
				This note may have been deleted, or the link is out of date.
			</p>
			<a
				href={resolve('/notes')}
				class="mt-5 inline-flex rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-stone-50 transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
			>
				Back to notes
			</a>
		</div>
	</div>
{/if}
