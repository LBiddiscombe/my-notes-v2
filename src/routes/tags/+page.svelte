<script lang="ts">
	import { resolve } from '$app/paths';
	import { Loader2, Pencil, Tag, Tags, Trash2, X } from '@lucide/svelte';
	import { deleteTag, renameTag } from '#lib/db/tags';
	import { notesState } from '#lib/stores/notes.svelte';
	import { focusTrap } from '#lib/utils/focusTrap';
	import { showNotice } from '#lib/stores/notice.svelte';
	import { readNote } from '#lib/noteSyntax';
	import { getNoteTitle } from '#lib/utils/search';
	import { getTagSummaries, isValidTag, normalizeTag } from '#lib/utils/tags';

	let renameTarget = $state<string | null>(null);
	let renameValue = $state('');
	let deleteTarget = $state<string | null>(null);
	let busy = $state(false);
	let error = $state('');

	const tags = $derived(getTagSummaries(notesState.notes));
	const renameAffected = $derived(
		renameTarget
			? notesState.notes.filter((note) => readNote(note.markdown).tags.includes(renameTarget!))
			: []
	);
	const deleteAffected = $derived(
		deleteTarget
			? notesState.notes.filter((note) => readNote(note.markdown).tags.includes(deleteTarget!))
			: []
	);
	const renameDestination = $derived(normalizeTag(renameValue));
	const renameMerges = $derived(
		renameDestination !== '' &&
			renameDestination !== renameTarget &&
			tags.some((item) => item.tag === renameDestination)
	);

	function openRename(tag: string) {
		renameTarget = tag;
		renameValue = tag;
		error = '';
	}

	function closeRename() {
		if (busy) return;
		renameTarget = null;
		error = '';
	}

	async function confirmRename() {
		if (!renameTarget || busy) return;

		const target = normalizeTag(renameValue);
		if (!target || !isValidTag(target)) {
			error = 'Tags can use letters, numbers, hyphens and underscores only.';
			return;
		}

		if (target === renameTarget) {
			renameTarget = null;
			return;
		}

		busy = true;
		error = '';

		try {
			const count = await renameTag(renameTarget, target);
			showNotice(
				`Renamed #${renameTarget} to #${target} in ${count} ${count === 1 ? 'note' : 'notes'}`
			);
			renameTarget = null;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			busy = false;
		}
	}

	function openDelete(tag: string) {
		deleteTarget = tag;
		error = '';
	}

	function closeDelete() {
		if (busy) return;
		deleteTarget = null;
		error = '';
	}

	async function confirmDelete() {
		if (!deleteTarget || busy) return;

		busy = true;
		error = '';

		try {
			const count = await deleteTag(deleteTarget);
			showNotice(`Removed #${deleteTarget} from ${count} ${count === 1 ? 'note' : 'notes'}`);
			deleteTarget = null;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Tags · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
		<div>
			<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Library</p>
			<h1 class="mt-1 font-serif text-3xl font-semibold tracking-tight">Tags</h1>
			<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
				{tags.length}
				{tags.length === 1 ? 'tag' : 'tags'} across {notesState.notes.length}
				{notesState.notes.length === 1 ? 'note' : 'notes'}
			</p>
		</div>

		<div class="mt-8">
			{#if notesState.loading}
				<div
					class="rounded-2xl border border-dashed border-stone-200 px-6 py-10 text-sm text-stone-400 dark:border-stone-800"
				>
					Loading tags…
				</div>
			{:else if tags.length === 0}
				<div
					class="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700"
				>
					<div
						class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
					>
						<Tags size={20} strokeWidth={1.7} />
					</div>
					<h2 class="mt-4 font-serif text-xl font-semibold">No tags yet</h2>
					<p class="mx-auto mt-1 max-w-sm text-sm text-stone-500 dark:text-stone-400">
						Write <code class="rounded bg-stone-100 px-1 dark:bg-stone-800">#tag</code> inside any note
						to see it here.
					</p>
				</div>
			{:else}
				<ul class="grid gap-3 sm:grid-cols-2">
					{#each tags as item (item.tag)}
						<li
							class="group flex items-center justify-between gap-3 rounded-2xl border border-stone-200/90 bg-white/70 p-4 transition hover:border-stone-300 hover:bg-white dark:border-stone-800 dark:bg-stone-900/50 dark:hover:border-stone-700 dark:hover:bg-stone-900"
						>
							<a
								href={resolve('/tags/[tag]', { tag: item.tag })}
								class="flex min-w-0 items-center gap-3"
							>
								<div
									class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
								>
									<Tag size={16} strokeWidth={1.8} />
								</div>
								<div class="min-w-0">
									<p class="truncate font-medium tracking-tight">#{item.tag}</p>
									<p class="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
										{item.count}
										{item.count === 1 ? 'note' : 'notes'}
									</p>
								</div>
							</a>
							<div
								class="flex shrink-0 items-center gap-1 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100"
							>
								<button
									type="button"
									class="rounded-md p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
									onclick={() => openRename(item.tag)}
									aria-label={`Rename #${item.tag}`}
								>
									<Pencil size={14} strokeWidth={1.8} />
								</button>
								<button
									type="button"
									class="rounded-md p-1.5 text-stone-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-300"
									onclick={() => openDelete(item.tag)}
									aria-label={`Delete #${item.tag}`}
								>
									<Trash2 size={14} strokeWidth={1.8} />
								</button>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>
</div>

{#if renameTarget}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button
			type="button"
			class="absolute inset-0 h-full w-full cursor-default bg-stone-950/30 backdrop-blur-sm"
			onclick={closeRename}
			aria-label="Close rename dialog"
		></button>
		<div
			class="relative w-full max-w-md rounded-2xl border border-stone-200 bg-stone-50 p-5 shadow-2xl dark:border-stone-700 dark:bg-stone-900"
			role="dialog"
			aria-modal="true"
			aria-labelledby="rename-tag-title"
			use:focusTrap
		>
			<div class="flex items-start justify-between gap-4">
				<div>
					<h2 id="rename-tag-title" class="font-serif text-xl font-semibold">Rename tag</h2>
					<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
						Affects {renameAffected.length}
						{renameAffected.length === 1 ? 'note' : 'notes'}.
					</p>
				</div>
				<button
					type="button"
					class="rounded-md p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={closeRename}
					aria-label="Close"
				>
					<X size={16} strokeWidth={2} />
				</button>
			</div>

			<label class="mt-4 block">
				<span class="text-xs font-medium text-stone-500 dark:text-stone-400">New name</span>
				<div
					class="mt-1 flex items-center rounded-xl border border-stone-300 bg-white dark:border-stone-700 dark:bg-stone-950"
				>
					<span class="pl-3 text-sm text-stone-400">#</span>
					<input
						bind:value={renameValue}
						class="w-full rounded-xl bg-transparent px-1.5 py-2 text-sm outline-none"
						aria-label="New tag name"
						onkeydown={(event) => {
							if (event.key === 'Enter') void confirmRename();
						}}
					/>
				</div>
			</label>

			{#if renameMerges}
				<p class="mt-2 text-xs text-amber-700 dark:text-amber-300">
					#{renameDestination} already exists. Both tags will merge into it.
				</p>
			{/if}

			{#if renameAffected.length > 0}
				<ul
					class="mt-3 max-h-36 space-y-1 overflow-y-auto rounded-xl border border-stone-200 bg-white/70 p-2 dark:border-stone-800 dark:bg-stone-950/40"
				>
					{#each renameAffected as note (note.id)}
						<li class="truncate px-1.5 py-1 text-xs text-stone-600 dark:text-stone-300">
							{getNoteTitle(note)}
						</li>
					{/each}
				</ul>
			{/if}

			{#if error}
				<p class="mt-3 text-xs text-red-600 dark:text-red-300">{error}</p>
			{/if}

			<div class="mt-5 flex justify-end gap-2">
				<button
					type="button"
					class="rounded-xl border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
					onclick={closeRename}
					disabled={busy}
				>
					Cancel
				</button>
				<button
					type="button"
					class="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-3 py-2 text-sm font-medium text-stone-50 transition hover:bg-stone-700 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
					onclick={() => void confirmRename()}
					disabled={busy}
				>
					{#if busy}
						<Loader2 class="animate-spin" size={14} strokeWidth={2} />
					{/if}
					Rename
				</button>
			</div>
		</div>
	</div>
{/if}

{#if deleteTarget}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button
			type="button"
			class="absolute inset-0 h-full w-full cursor-default bg-stone-950/30 backdrop-blur-sm"
			onclick={closeDelete}
			aria-label="Close delete dialog"
		></button>
		<div
			class="relative w-full max-w-md rounded-2xl border border-stone-200 bg-stone-50 p-5 shadow-2xl dark:border-stone-700 dark:bg-stone-900"
			role="dialog"
			aria-modal="true"
			aria-labelledby="delete-tag-title"
			use:focusTrap
		>
			<div class="flex items-start justify-between gap-4">
				<div>
					<h2 id="delete-tag-title" class="font-serif text-xl font-semibold">Delete tag</h2>
					<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
						Remove <span class="font-medium text-stone-700 dark:text-stone-200">
							#{deleteTarget}
						</span>
						from {deleteAffected.length}
						{deleteAffected.length === 1 ? 'note' : 'notes'}? The Markdown text stays, only the tag
						is removed.
					</p>
				</div>
				<button
					type="button"
					class="rounded-md p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={closeDelete}
					aria-label="Close"
				>
					<X size={16} strokeWidth={2} />
				</button>
			</div>

			{#if deleteAffected.length > 0}
				<ul
					class="mt-3 max-h-36 space-y-1 overflow-y-auto rounded-xl border border-stone-200 bg-white/70 p-2 dark:border-stone-800 dark:bg-stone-950/40"
				>
					{#each deleteAffected as note (note.id)}
						<li class="truncate px-1.5 py-1 text-xs text-stone-600 dark:text-stone-300">
							{getNoteTitle(note)}
						</li>
					{/each}
				</ul>
			{/if}

			{#if error}
				<p class="mt-3 text-xs text-red-600 dark:text-red-300">{error}</p>
			{/if}

			<div class="mt-5 flex justify-end gap-2">
				<button
					type="button"
					class="rounded-xl border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
					onclick={closeDelete}
					disabled={busy}
				>
					Cancel
				</button>
				<button
					type="button"
					class="inline-flex items-center gap-2 rounded-xl bg-red-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-red-500 disabled:opacity-50"
					onclick={() => void confirmDelete()}
					disabled={busy}
				>
					{#if busy}
						<Loader2 class="animate-spin" size={14} strokeWidth={2} />
					{/if}
					Delete tag
				</button>
			</div>
		</div>
	</div>
{/if}
