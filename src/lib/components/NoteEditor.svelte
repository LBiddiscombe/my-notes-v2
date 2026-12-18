<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Check, CircleAlert, Loader2, Paperclip, Printer, Star, Trash2 } from '@lucide/svelte';
	import Editor from '#lib/components/Editor.svelte';
	import MarkdownPreview from '#lib/components/MarkdownPreview.svelte';
	import { mermaidHelper } from '#lib/editor/extensions/wysiwygMarkdown/widgets/mermaidHelper';
	import {
		renamePageNote,
		restoreNote,
		saveNoteMarkdown,
		setNoteBookmarked,
		softDeleteNote,
		undoPageNoteRename
	} from '#lib/db/notes';
	import { library } from '#lib/stores/library.svelte';
	import { showNotice } from '#lib/stores/notice.svelte';
	import { readNote } from '#lib/noteSyntax';
	import type { Note } from '#lib/types';
	import { getBacklinks } from '#lib/utils/backlinks';
	import { noteHref, noteTitle } from '#lib/utils/noteSummary';
	import { perfEnd, perfStart } from '#lib/utils/perf';
	import { waitForPrintableContent } from '#lib/utils/print';

	interface Props {
		note: Note;
		autofocus?: boolean;
	}

	let { note, autofocus = false }: Props = $props();

	let markdown = $state(untrack(() => note.markdown));
	let status = $state<'saved' | 'dirty' | 'saving' | 'error'>('saved');
	let error = $state('');
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let committedTitle = untrack(() => readNote(note.markdown).title ?? 'Untitled Note');
	let renaming = $state(false);
	let bookmarked = $state(untrack(() => note.bookmarked ?? false));
	let bookmarking = $state(false);
	let deleting = $state(false);
	let printing = $state(false);
	let printMarkdown = $state<string | null>(null);
	let printRoot = $state<HTMLElement>();
	let editorRef = $state<{ pickFiles: (accept?: string) => void }>();

	const syntax = $derived(readNote(markdown));
	const title = $derived(syntax.title ?? 'Untitled Note');
	const tags = $derived(syntax.tags);
	const backlinks = $derived(getBacklinks(library.activeNotes, note, library.syntaxFor));
	const statusLabel = $derived(
		status === 'saving'
			? 'Saving…'
			: status === 'dirty'
				? 'Unsaved changes'
				: status === 'error'
					? 'Save failed'
					: 'Saved'
	);

	async function save() {
		if (!note.id) return;
		const save = perfStart('editor:save');
		status = 'saving';
		error = '';

		try {
			await saveNoteMarkdown(note.id, markdown);
			status = 'saved';
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
			status = 'error';
		} finally {
			perfEnd('editor:save', save);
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

	async function toggleBookmark() {
		if (!note.id || bookmarking) return;

		bookmarking = true;
		const next = !bookmarked;
		try {
			await setNoteBookmarked(note.id, next);
			bookmarked = next;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			bookmarking = false;
		}
	}

	async function printNote() {
		if (printing) return;

		printing = true;
		printMarkdown = markdown;
		await tick();
		// Print views are always light, so only their diagrams switch palette.
		if (printRoot) await mermaidHelper.renderForPrint(printRoot);
		if (printRoot) await waitForPrintableContent(printRoot);

		const cleanup = () => {
			clearTimeout(timer);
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

	async function moveToTrash() {
		if (!note.id || deleting) return;

		const id = note.id;
		const slug = note.slug;
		const removedTitle = title;
		clearTimeout(saveTimer);
		deleting = true;
		error = '';

		try {
			if (status === 'dirty') await save();
			await softDeleteNote(id);
			showNotice(`Moved “${removedTitle}” to Trash`, 'Undo', async () => {
				try {
					await restoreNote(id);
					if (slug) await goto(resolve('/notes/[slug]', { slug }), { replace: true });
				} catch (cause) {
					showNotice(cause instanceof Error ? cause.message : String(cause));
				}
			});
			await goto(resolve('/notes'));
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
			deleting = false;
		}
	}

	async function handleTitleCommit(value: string) {
		if (renaming || !note.id) return;

		const nextTitle = readNote(value).title;
		if (!nextTitle || nextTitle === committedTitle) return;

		const id = note.id;
		clearTimeout(saveTimer);
		renaming = true;
		markdown = value;
		status = 'saving';
		error = '';

		try {
			const result = await renamePageNote(id, value, nextTitle);
			committedTitle = result.newTitle;
			status = 'saved';

			if (result.newSlug !== result.oldSlug) {
				const { oldSlug, oldTitle, newSlug, updatedNotes } = result;
				const linkSummary =
					updatedNotes > 0
						? ` · ${updatedNotes} ${updatedNotes === 1 ? 'note' : 'notes'} updated`
						: '';

				showNotice(`URL changed to /notes/${newSlug}${linkSummary}`, 'Undo', async () => {
					try {
						await undoPageNoteRename(id, oldSlug, oldTitle);
						await goto(resolve('/notes/[slug]', { slug: oldSlug }), { replace: true });
					} catch (cause) {
						showNotice(cause instanceof Error ? cause.message : String(cause));
					}
				});

				await goto(resolve('/notes/[slug]', { slug: newSlug }), { replace: true });
			}
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
			status = 'error';
		} finally {
			renaming = false;
		}
	}

	beforeNavigate(() => {
		flushPendingSave();
	});

	onMount(() => {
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

	onDestroy(() => {
		clearTimeout(saveTimer);
		flushPendingSave();
	});
</script>

<svelte:head>
	<title>{title} · My Notes</title>
</svelte:head>

<div class="flex h-full flex-col print:block" class:note-printing={printMarkdown !== null}>
	<header
		class="shrink-0 border-b border-stone-200/80 bg-white/60 px-4 py-2.5 backdrop-blur sm:px-6 dark:border-stone-800/80 dark:bg-stone-950/60 print:hidden"
	>
		<div class="mx-auto flex max-w-[var(--content-max-width)] items-center justify-between gap-4">
			<div class="min-w-0">
				<nav class="flex min-w-0 items-center gap-1.5 text-[11px] text-stone-400">
					<a
						class="shrink-0 transition hover:text-stone-700 dark:hover:text-stone-200"
						href={resolve('/notes')}
					>
						Notes
					</a>
					<span class="hidden text-stone-300 sm:inline dark:text-stone-700">/</span>
					<span class="hidden truncate text-stone-600 sm:inline dark:text-stone-300">{title}</span>
				</nav>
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

			<div class="flex shrink-0 items-center gap-2 text-[11px] text-stone-400">
				<button
					type="button"
					class="rounded-md p-1.5 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={() => editorRef?.pickFiles()}
					aria-label="Insert image or file"
					title="Insert image or file"
				>
					<Paperclip size={15} strokeWidth={1.8} />
				</button>
				<button
					type="button"
					class="rounded-md p-1.5 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={() => void printNote()}
					disabled={printing}
					aria-label="Print note"
					title="Print note"
				>
					<Printer size={15} strokeWidth={1.8} />
				</button>
				<button
					type="button"
					class="rounded-md p-1.5 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={() => void toggleBookmark()}
					aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark note'}
					aria-pressed={bookmarked}
				>
					<Star
						size={15}
						strokeWidth={1.8}
						fill={bookmarked ? 'currentColor' : 'none'}
						class={bookmarked ? 'text-amber-500' : ''}
					/>
				</button>
				<button
					type="button"
					class="rounded-md p-1.5 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/50 dark:hover:text-red-300"
					onclick={() => void moveToTrash()}
					disabled={deleting}
					aria-label="Move note to Trash"
					title="Move note to Trash"
				>
					<Trash2 size={15} strokeWidth={1.8} />
				</button>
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
			</div>
		</div>
	</header>

	<div class="note-editor-live min-h-0 flex-1 print:block">
		<Editor
			bind:this={editorRef}
			content={note.markdown}
			{autofocus}
			noteTitle={title}
			startAtBody={note.kind === 'page'}
			onchange={handleChange}
			oncommit={handleTitleCommit}
			onblur={flushPendingSave}
		/>
	</div>

	{#if backlinks.length > 0}
		<section
			class="shrink-0 border-t border-stone-200/80 bg-white/50 px-4 py-3 dark:border-stone-800/80 dark:bg-stone-950/40 print:hidden"
			aria-label="Backlinks"
		>
			<div class="mx-auto max-w-[var(--content-max-width)]">
				<h2 class="text-[10px] font-semibold tracking-[0.16em] text-stone-400 uppercase">
					Backlinks
					<span class="ml-1 font-normal tracking-normal normal-case">{backlinks.length}</span>
				</h2>
				<ul class="mt-2 flex flex-wrap gap-1.5">
					{#each backlinks as source (source.id)}
						<li>
							<a
								href={noteHref(source)}
								class="inline-flex max-w-[16rem] items-center gap-1.5 rounded-full border border-stone-200 px-2.5 py-1 text-[11px] text-stone-600 transition hover:border-stone-300 hover:bg-stone-100 hover:text-stone-900 dark:border-stone-800 dark:text-stone-400 dark:hover:border-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-100"
							>
								{#if source.kind === 'journal'}
									<span class="text-stone-400">Journal</span>
								{:else}
									<span class="text-stone-400">Note</span>
								{/if}
								<span class="truncate">{noteTitle(source)}</span>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		</section>
	{/if}

	{#if error}
		<div
			class="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300 print:hidden"
		>
			Could not save: {error}
		</div>
	{/if}

	{#if printMarkdown !== null}
		<div class="print-document" bind:this={printRoot} aria-hidden="true">
			<MarkdownPreview markdown={printMarkdown} />
		</div>
	{/if}
</div>
