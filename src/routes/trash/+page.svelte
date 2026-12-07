<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { liveQuery } from 'dexie';
	import { formatDistanceToNow } from 'date-fns';
	import { CalendarDays, FileText, Loader2, RotateCcw, Trash2, X } from '@lucide/svelte';
	import { db } from '#lib/db/db';
	import { emptyTrash, permanentlyDeleteNote, restoreNote } from '#lib/db/notes';
	import { showNotice } from '#lib/stores/notice.svelte';
	import type { Note } from '#lib/types';
	import { formatJournalDate } from '#lib/utils/date';
	import { focusTrap } from '#lib/utils/focusTrap';
	import { readNote } from '#lib/noteSyntax';
	import { getNoteTitle } from '#lib/utils/search';

	const RETENTION_DAYS = 30;

	let notes = $state<Note[]>([]);
	let loading = $state(true);
	let busy = $state<number | 'all' | null>(null);
	let confirmState = $state<{ mode: 'one' | 'all'; note?: Note } | null>(null);
	let error = $state('');
	let subscription: { unsubscribe: () => void } | undefined;

	const total = $derived(notes.length);

	onMount(() => {
		subscription = liveQuery(async () => {
			const all = await db.notes.toArray();
			return all
				.filter((note) => note.deletedAt)
				.sort((a, b) => b.deletedAt!.getTime() - a.deletedAt!.getTime());
		}).subscribe({
			next: (next) => {
				notes = next;
				loading = false;
			},
			error: (cause) => {
				error = cause instanceof Error ? cause.message : String(cause);
				loading = false;
			}
		});
	});

	onDestroy(() => subscription?.unsubscribe());

	function noteLabel(note: Note): string {
		if (note.kind === 'journal' && note.journalDate) return formatJournalDate(note.journalDate);
		return getNoteTitle(note);
	}

	function noteIcon(note: Note) {
		return note.kind === 'journal' ? CalendarDays : FileText;
	}

	async function restore(note: Note) {
		if (!note.id || busy !== null) return;

		busy = note.id;
		error = '';
		try {
			await restoreNote(note.id);
			showNotice(`Restored “${noteLabel(note)}”`);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			busy = null;
		}
	}

	async function confirmPurge() {
		if (!confirmState || busy !== null) return;

		const target = confirmState;
		busy = target.mode === 'all' ? 'all' : (target.note?.id ?? null);
		error = '';

		try {
			if (target.mode === 'all') {
				const result = await emptyTrash();
				showNotice(
					`Permanently removed ${result.notes} ${result.notes === 1 ? 'note' : 'notes'}${attachmentSummary(result.attachments)}`
				);
			} else if (target.note?.id) {
				const removed = await permanentlyDeleteNote(target.note.id);
				showNotice(`Permanently removed “${noteLabel(target.note)}”${attachmentSummary(removed)}`);
			}
			confirmState = null;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			busy = null;
		}
	}

	function attachmentSummary(count: number): string {
		if (count === 0) return '';
		return ` · ${count} ${count === 1 ? 'attachment' : 'attachments'} cleaned up`;
	}
</script>

<svelte:head>
	<title>Trash · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div>
				<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Library</p>
				<h1 class="mt-1 font-serif text-3xl font-semibold tracking-tight">Trash</h1>
				<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
					{total}
					{total === 1 ? 'note' : 'notes'}. Deleted notes are removed permanently after {RETENTION_DAYS}
					days.
				</p>
			</div>

			{#if total > 0}
				<button
					type="button"
					class="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:border-red-900 dark:hover:bg-red-950/50 dark:hover:text-red-300"
					onclick={() => (confirmState = { mode: 'all' })}
					disabled={busy !== null}
				>
					<Trash2 size={14} strokeWidth={1.8} />
					Empty Trash
				</button>
			{/if}
		</div>

		{#if error}
			<p
				class="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300"
			>
				{error}
			</p>
		{/if}

		<div class="mt-8">
			{#if loading}
				<div
					class="rounded-2xl border border-dashed border-stone-200 px-6 py-10 text-sm text-stone-400 dark:border-stone-800"
				>
					Loading Trash…
				</div>
			{:else if notes.length === 0}
				<div
					class="rounded-3xl border border-dashed border-stone-300 bg-white/50 px-6 py-14 text-center dark:border-stone-700 dark:bg-stone-900/40"
				>
					<div
						class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
					>
						<Trash2 size={20} strokeWidth={1.7} />
					</div>
					<h2 class="mt-4 font-serif text-xl font-semibold">Trash is empty</h2>
					<p class="mx-auto mt-1 max-w-sm text-sm text-stone-500 dark:text-stone-400">
						Deleted notes wait here for {RETENTION_DAYS} days, and can be restored at any time.
					</p>
				</div>
			{:else}
				<ul class="space-y-2">
					{#each notes as note (note.id)}
						{@const Icon = noteIcon(note)}
						{@const label = noteLabel(note)}
						<li
							class="rounded-2xl border border-stone-200/90 bg-white/70 p-4 dark:border-stone-800 dark:bg-stone-900/50"
						>
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div class="flex min-w-0 items-start gap-3">
									<div
										class="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
									>
										<Icon size={17} strokeWidth={1.7} />
									</div>
									<div class="min-w-0">
										<p class="truncate font-serif text-base font-semibold">{label}</p>
										<p
											class="mt-1 line-clamp-2 text-[13px] leading-relaxed text-stone-500 dark:text-stone-400"
										>
											{readNote(note.markdown).plainText.slice(0, 140)}
										</p>
										<p class="mt-1.5 text-[11px] text-stone-400 dark:text-stone-500">
											{note.kind === 'journal' ? 'Journal entry' : 'Page note'} · deleted
											{formatDistanceToNow(note.deletedAt ?? note.updatedAt, { addSuffix: true })}
										</p>
									</div>
								</div>

								<div class="flex shrink-0 items-center gap-2">
									<button
										type="button"
										class="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
										onclick={() => void restore(note)}
										disabled={busy !== null}
										aria-label={`Restore ${label}`}
									>
										{#if busy === note.id}
											<Loader2 class="animate-spin" size={14} strokeWidth={2} />
										{:else}
											<RotateCcw size={14} strokeWidth={1.8} />
										{/if}
										Restore
									</button>
									<button
										type="button"
										class="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:border-red-900 dark:hover:bg-red-950/50 dark:hover:text-red-300"
										onclick={() => (confirmState = { mode: 'one', note })}
										disabled={busy !== null}
										aria-label={`Delete ${label} forever`}
									>
										<Trash2 size={14} strokeWidth={1.8} />
										Delete forever
									</button>
								</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>
</div>

{#if confirmState}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button
			type="button"
			class="absolute inset-0 h-full w-full cursor-default bg-stone-950/30 backdrop-blur-sm"
			onclick={() => (confirmState = null)}
			aria-label="Close delete dialog"
		></button>
		<div
			class="relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-stone-50 p-5 shadow-2xl dark:border-stone-700 dark:bg-stone-900"
			role="dialog"
			aria-modal="true"
			aria-labelledby="trash-delete-title"
			use:focusTrap
		>
			<div class="flex items-start justify-between gap-4">
				<div>
					<h2 id="trash-delete-title" class="font-serif text-xl font-semibold">
						{confirmState.mode === 'all' ? 'Empty Trash?' : 'Delete forever?'}
					</h2>
					<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
						{#if confirmState.mode === 'all'}
							Permanently remove all {total}
							{total === 1 ? 'note' : 'notes'} in Trash? This cannot be undone.
						{:else}
							Permanently remove
							<span class="font-medium text-stone-700 dark:text-stone-200">
								“{confirmState.note ? noteLabel(confirmState.note) : ''}”
							</span>
							and any attachments no other note uses? This cannot be undone.
						{/if}
					</p>
				</div>
				<button
					type="button"
					class="rounded-md p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={() => (confirmState = null)}
					aria-label="Close"
				>
					<X size={16} strokeWidth={2} />
				</button>
			</div>

			<div class="mt-5 flex justify-end gap-2">
				<button
					type="button"
					class="rounded-xl border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
					onclick={() => (confirmState = null)}
					disabled={busy !== null}
				>
					Cancel
				</button>
				<button
					type="button"
					class="inline-flex items-center gap-2 rounded-xl bg-red-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-red-500 disabled:opacity-50"
					onclick={() => void confirmPurge()}
					disabled={busy !== null}
				>
					{#if busy !== null}
						<Loader2 class="animate-spin" size={14} strokeWidth={2} />
					{/if}
					{confirmState.mode === 'all' ? 'Empty Trash' : 'Delete forever'}
				</button>
			</div>
		</div>
	</div>
{/if}
