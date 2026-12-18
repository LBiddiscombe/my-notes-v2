<script lang="ts">
	import { onDestroy, tick, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { Check, CircleAlert, Loader2, Paperclip, Printer, Star, Trash2 } from '@lucide/svelte';
	import Editor from '#lib/components/Editor.svelte';
	import MarkdownPreview from '#lib/components/MarkdownPreview.svelte';
	import { mermaidHelper } from '#lib/editor/extensions/wysiwygMarkdown/widgets/mermaidHelper';
	import {
		restoreNote,
		saveJournalEntry,
		saveNoteMarkdown,
		setNoteBookmarked,
		softDeleteNote
	} from '#lib/db/notes';
	import { showNotice } from '#lib/stores/notice.svelte';
	import type { Note } from '#lib/types';
	import { formatJournalDate, todayISO } from '#lib/utils/date';
	import { readNote } from '#lib/noteSyntax';
	import { waitForPrintableContent } from '#lib/utils/print';

	interface Props {
		date: string;
		note: Note | undefined;
		active: boolean;
		autofocus: boolean;
		activationPoint?: { x: number; y: number } | null;
		onactivate: (point?: { x: number; y: number }) => void;
	}

	let { date, note, active, autofocus, activationPoint = null, onactivate }: Props = $props();

	let markdown = $state(untrack(() => note?.markdown ?? ''));
	let status = $state<'saved' | 'dirty' | 'saving' | 'error'>('saved');
	let error = $state('');
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let entryId = $state(untrack(() => note?.id));
	let bookmarked = $state(untrack(() => note?.bookmarked ?? false));
	let bookmarking = $state(false);
	let deleting = $state(false);
	let editorVersion = $state(0);
	let printing = $state(false);
	let printMarkdown = $state<string | null>(null);
	let printRoot = $state<HTMLElement>();
	let editorRef = $state<{ pickFiles: (accept?: string) => void }>();
	let wasActive = untrack(() => active);

	const label = $derived(formatJournalDate(date));
	const isToday = $derived(date === todayISO());
	const tags = $derived(readNote(active ? markdown : (note?.markdown ?? '')).tags);
	const statusLabel = $derived(
		status === 'saving'
			? 'Saving…'
			: status === 'dirty'
				? 'Unsaved'
				: status === 'error'
					? 'Save failed'
					: 'Saved'
	);

	$effect(() => {
		if (note?.id) entryId = note.id;
		if (note?.bookmarked !== undefined && !bookmarking) bookmarked = note.bookmarked;
	});

	$effect(() => {
		const isActive = active;
		if (!isActive && wasActive && status === 'dirty') {
			flushPendingSave();
		}
		wasActive = isActive;
	});

	$effect(() => {
		if (!active) return;

		const handleVisibilityChange = () => {
			if (document.visibilityState === 'hidden') flushPendingSave();
		};

		document.addEventListener('visibilitychange', handleVisibilityChange);
		window.addEventListener('pagehide', flushPendingSave);

		return () => {
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			window.removeEventListener('pagehide', flushPendingSave);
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

	function handleChange(value: string) {
		markdown = value;
		status = 'dirty';
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => void save(), 500);
	}

	function flushPendingSave() {
		if (status !== 'dirty') return;
		clearTimeout(saveTimer);
		void save();
	}

	async function handlePreviewChange(next: string) {
		if (!note?.id) return;
		await saveNoteMarkdown(note.id, next);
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

	async function moveToTrash() {
		if (!entryId || deleting) return;

		const id = entryId;
		const removedLabel = label;
		clearTimeout(saveTimer);
		deleting = true;
		error = '';

		try {
			if (status === 'dirty') await save();
			await softDeleteNote(id);
			entryId = undefined;
			markdown = '';
			bookmarked = false;
			status = 'saved';
			editorVersion += 1;

			showNotice(`Moved ${removedLabel} to Trash`, 'Undo', async () => {
				try {
					const restored = await restoreNote(id);
					if (!restored) return;
					entryId = restored.id;
					markdown = restored.markdown;
					bookmarked = restored.bookmarked ?? false;
					editorVersion += 1;
				} catch (cause) {
					showNotice(cause instanceof Error ? cause.message : String(cause));
				}
			});
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			deleting = false;
		}
	}

	async function printDay() {
		if (printing) return;

		const section = document.getElementById(`journal-day-${date}`);
		if (!section) return;

		printing = true;

		if (active) {
			printMarkdown = markdown;
			await tick();
			// Print views are always light, so only their diagrams switch palette.
			if (printRoot) await mermaidHelper.renderForPrint(printRoot);
			if (printRoot) await waitForPrintableContent(printRoot);
		} else {
			await mermaidHelper.renderForPrint(section);
			await waitForPrintableContent(section);
		}

		document.body.classList.add('printing-journal');
		section.classList.add('print-journal-day');

		const cleanup = () => {
			clearTimeout(timer);
			section.classList.remove('print-journal-day');
			document.body.classList.remove('printing-journal');
			printMarkdown = null;
			printing = false;
			window.removeEventListener('afterprint', cleanup);
			void mermaidHelper.restoreTheme();
		};

		let timer: ReturnType<typeof setTimeout>;
		window.addEventListener('afterprint', cleanup);
		window.print();
		// Fallback for browsers that do not fire afterprint; leave enough time
		// for slow print flows and tests.
		timer = setTimeout(cleanup, 10_000);
	}

	function handlePreviewClick(event: MouseEvent) {
		const target = event.target as HTMLElement | null;
		if (target?.closest('a, input, button')) return;
		onactivate({ x: event.clientX, y: event.clientY });
	}

	onDestroy(() => {
		clearTimeout(saveTimer);
		flushPendingSave();
	});
</script>

<section
	id={`journal-day-${date}`}
	class="journal-day scroll-mt-14 border-b border-stone-200/70 dark:border-stone-800/70"
	class:journal-day-active={active}
	class:journal-day-printing={printMarkdown !== null}
>
	<header
		class="mx-auto flex max-w-[var(--content-max-width)] items-start justify-between gap-3 px-4 pt-6 pb-2"
	>
		<div class="flex min-w-0 flex-wrap items-center gap-2">
			<button type="button" class="min-w-0 text-left" onclick={() => onactivate()}>
				<p class="text-[10px] font-semibold tracking-[0.16em] text-stone-400 uppercase">
					{isToday ? 'Today' : 'Journal entry'}
				</p>
				<h2 class="font-heading text-xl leading-tight font-semibold tracking-tight sm:text-2xl">
					{label}
				</h2>
			</button>
			{#if tags.length > 0}
				<div class="flex flex-wrap gap-1">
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

		<div class="flex shrink-0 items-center gap-2 text-[11px] text-stone-400 print:hidden">
			{#if active}
				<div class="flex items-center gap-1.5">
					{#if status === 'saving'}
						<Loader2 class="animate-spin" size={13} strokeWidth={2} />
					{:else if status === 'error'}
						<CircleAlert size={13} strokeWidth={2} />
					{:else}
						<Check size={13} strokeWidth={2} />
					{/if}
					<span class="sr-only sm:not-sr-only">{statusLabel}</span>
				</div>
				<button
					type="button"
					class="rounded-md p-1.5 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={() => editorRef?.pickFiles()}
					aria-label="Insert image or file"
					title="Insert image or file"
				>
					<Paperclip size={15} strokeWidth={1.8} />
				</button>
			{/if}
			<button
				type="button"
				disabled={!entryId}
				class="rounded-md p-1.5 transition hover:bg-stone-100 hover:text-stone-700 disabled:opacity-30 dark:hover:bg-stone-800 dark:hover:text-stone-200"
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
			{#if entryId}
				<button
					type="button"
					class="rounded-md p-1.5 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={() => void printDay()}
					aria-label="Print journal entry"
					title="Print journal entry"
				>
					<Printer size={15} strokeWidth={1.8} />
				</button>
				<button
					type="button"
					disabled={deleting}
					class="rounded-md p-1.5 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/50 dark:hover:text-red-300"
					onclick={() => void moveToTrash()}
					aria-label="Move journal entry to Trash"
					title="Move journal entry to Trash"
				>
					<Trash2 size={15} strokeWidth={1.8} />
				</button>
			{/if}
		</div>
	</header>

	{#if active}
		<div class="journal-day-editor">
			{#key editorVersion}
				<Editor
					bind:this={editorRef}
					content={note?.markdown ?? markdown}
					{autofocus}
					caretPoint={activationPoint}
					autoHeight
					noteTitle={label}
					placeholder="Write about this day…"
					onchange={handleChange}
					onblur={flushPendingSave}
				/>
			{/key}
		</div>
	{:else if note?.markdown}
		<div class="journal-day-body cursor-text" onclick={handlePreviewClick} role="presentation">
			<MarkdownPreview markdown={note.markdown} onchange={handlePreviewChange} />
		</div>
	{:else}
		<div class="journal-day-body mx-auto max-w-[var(--content-max-width)] px-4 pb-8">
			<button
				type="button"
				class="min-h-64 w-full rounded-lg border border-dashed border-stone-200 px-3 text-left text-sm text-stone-400 transition hover:border-stone-300 hover:bg-stone-100/50 hover:text-stone-600 dark:border-stone-800 dark:hover:border-stone-700 dark:hover:bg-stone-900/60 dark:hover:text-stone-300"
				onclick={(event) => onactivate({ x: event.clientX, y: event.clientY })}
			>
				Write about this day…
			</button>
		</div>
	{/if}

	{#if error}
		<div
			class="border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300 print:hidden"
		>
			Could not save: {error}
		</div>
	{/if}

	{#if printMarkdown !== null}
		<div class="print-document" bind:this={printRoot} aria-hidden="true">
			<MarkdownPreview markdown={printMarkdown} />
		</div>
	{/if}
</section>
