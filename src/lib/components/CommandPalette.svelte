<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { formatDistanceToNow } from 'date-fns';
	import { CalendarDays, CornerDownLeft, FileText, Plus, Search, X } from '@lucide/svelte';
	import { createPageNote } from '#lib/db/notes';
	import { library } from '#lib/stores/library.svelte';
	import { showNotice } from '#lib/stores/notice.svelte';
	import { focusTrap } from '#lib/utils/focusTrap';
	import { noteHref, noteTitle } from '#lib/utils/noteSummary';
	import { SEARCH_PALETTE_OPEN_EVENT } from '#lib/utils/searchPalette';
	import { searchNotes, type NoteSearchResult } from '#lib/utils/search';
	import { slugify } from '#lib/utils/slug';

	interface Props {
		onNavigate?: () => void;
	}

	let { onNavigate }: Props = $props();

	type PaletteItem = { kind: 'note'; result: NoteSearchResult } | { kind: 'create'; title: string };

	/**
	 * A whole-library scan costs ~37ms on the work library, so only run it once
	 * typing pauses. Enter flushes the pending query first.
	 */
	const SEARCH_DEBOUNCE_MS = 120;

	let open = $state(false);
	let query = $state('');
	// The query the results were computed for. Keeping it separate from `query`
	// lets keystrokes coalesce while the previous results stay on screen.
	let searchedQuery = $state('');
	let activeIndex = $state(0);
	let creating = $state(false);
	let inputEl = $state<HTMLInputElement>();
	let itemEls = $state<(HTMLButtonElement | undefined)[]>([]);
	let pointerX = Number.NaN;
	let pointerY = Number.NaN;
	// Browsers re-evaluate hover under a still pointer shortly after a scroll.
	// Keyboard navigation owns the selection for a moment so that cannot steal it.
	let pointerGraceUntil = 0;
	let searchTimer: ReturnType<typeof setTimeout> | undefined;

	const results = $derived(searchNotes(library.activeNotes, searchedQuery, [], library.syntaxFor));
	const trimmedQuery = $derived(query.trim());

	/** A typed title or slug that already names a Page Note opens it instead. */
	const directMatch = $derived.by(() => {
		if (!trimmedQuery) return undefined;
		const lowerQuery = trimmedQuery.toLowerCase();
		const typedSlug = slugify(trimmedQuery);

		return library.activeNotes.find((note) => {
			if (note.kind !== 'page') return false;
			const title = noteTitle(note, library.syntaxFor(note)).trim().toLowerCase();
			return title === lowerQuery || note.slug === typedSlug;
		});
	});

	const createTitle = $derived(
		trimmedQuery && !trimmedQuery.startsWith('#') && !library.loading && !directMatch
			? trimmedQuery
			: undefined
	);

	const items = $derived.by<PaletteItem[]>(() => {
		const noteItems: PaletteItem[] = results.map((result) => ({ kind: 'note', result }));
		const createItem: PaletteItem | undefined = createTitle
			? { kind: 'create', title: createTitle }
			: undefined;

		if (directMatch) {
			const index = noteItems.findIndex(
				(item) => item.kind === 'note' && item.result.note.id === directMatch.id
			);
			if (index > 0) {
				const [pinned] = noteItems.splice(index, 1);
				noteItems.unshift(pinned);
			} else if (index === -1) {
				// A slug-only match may not score in the body search; still offer it.
				noteItems.unshift({
					kind: 'note',
					result: {
						note: directMatch,
						title: noteTitle(directMatch, library.syntaxFor(directMatch)),
						href: noteHref(directMatch),
						snippet: '',
						tags: library.syntaxFor(directMatch).tags,
						matchedTags: [],
						score: 0
					}
				});
			}
		}

		if (createItem) noteItems.unshift(createItem);
		return noteItems;
	});

	const active = $derived(Math.min(activeIndex, Math.max(items.length - 1, 0)));

	// Keep the selected result visible when arrowing through a long list.
	$effect(() => {
		if (!open) return;
		itemEls[active]?.scrollIntoView({ block: 'nearest' });
	});

	async function openPalette() {
		if (open) return;
		if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
		open = true;
		query = '';
		searchedQuery = '';
		activeIndex = 0;
		await tick();
		inputEl?.focus();
	}

	function close() {
		clearTimeout(searchTimer);
		open = false;
	}

	/** Runs the pending search now, so Enter never acts on stale results. */
	function flushSearch() {
		if (query === searchedQuery) return;
		clearTimeout(searchTimer);
		searchedQuery = query;
	}

	function handleInput() {
		activeIndex = 0;
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => {
			searchedQuery = query;
		}, SEARCH_DEBOUNCE_MS);
	}

	async function choose(index: number) {
		const item = items[index];
		if (!item) return;

		open = false;
		onNavigate?.();

		if (item.kind === 'note') {
			void goto(noteHref(item.result.note));
			return;
		}

		if (creating) return;
		creating = true;
		try {
			const note = await createPageNote(item.title);
			if (!note.slug) throw new Error('The new note has no slug');
			await goto(resolve('/notes/[slug]?focus=1', { slug: note.slug }));
		} catch (cause) {
			showNotice(
				`Could not create “${item.title}”: ${cause instanceof Error ? cause.message : String(cause)}`
			);
		} finally {
			creating = false;
		}
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			if (open) close();
			else void openPalette();
			return;
		}

		if (open && event.key === 'Escape') {
			event.preventDefault();
			close();
		}
	}

	function handleInputKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			if (items.length > 0) activeIndex = (active + 1) % items.length;
			pointerGraceUntil = performance.now() + 300;
			return;
		}
		if (event.key === 'ArrowUp') {
			event.preventDefault();
			if (items.length > 0) activeIndex = (active - 1 + items.length) % items.length;
			pointerGraceUntil = performance.now() + 300;
			return;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			flushSearch();
			void choose(active);
		}
	}

	function selectFromPointer(event: MouseEvent, index: number) {
		if (performance.now() < pointerGraceUntil) return;
		if (event.clientX === pointerX && event.clientY === pointerY) return;
		pointerX = event.clientX;
		pointerY = event.clientY;
		activeIndex = index;
	}

	onMount(() => {
		const handler = () => void openPalette();
		window.addEventListener(SEARCH_PALETTE_OPEN_EVENT, handler);
		return () => window.removeEventListener(SEARCH_PALETTE_OPEN_EVENT, handler);
	});
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if open}
	<div
		class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-stone-950/30 p-4 pt-[12vh] backdrop-blur-sm"
		role="presentation"
		onclick={(event) => {
			if (event.target === event.currentTarget) close();
		}}
	>
		<div
			class="w-full max-w-xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900"
			role="dialog"
			aria-modal="true"
			aria-label="Search notes"
			use:focusTrap
		>
			<div class="flex items-center gap-3 border-b border-stone-200 px-4 dark:border-stone-800">
				<Search size={18} strokeWidth={1.8} class="shrink-0 text-stone-400" />
				<input
					bind:this={inputEl}
					bind:value={query}
					oninput={handleInput}
					onkeydown={handleInputKeydown}
					type="text"
					placeholder="Search all notes…"
					class="h-14 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-stone-400"
					autocomplete="off"
					spellcheck="false"
				/>
				<button
					type="button"
					class="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={close}
					aria-label="Close search"
				>
					<X size={16} strokeWidth={1.8} />
				</button>
			</div>

			<div class="max-h-[55vh] overflow-y-auto p-2">
				{#if query.trim().length === 0}
					<p class="px-3 py-8 text-center text-sm text-stone-400">
						Type to search titles, body text and tags, or name a new Page Note.
					</p>
				{:else if library.loading}
					<p class="px-3 py-8 text-center text-sm text-stone-400">Loading notes…</p>
				{:else if items.length === 0}
					<p class="px-3 py-8 text-center text-sm text-stone-400">
						No matches for “{query}”.
					</p>
				{:else}
					<ul class="space-y-0.5">
						{#each items as item, index (item.kind === 'create' ? 'create' : item.result.note.id)}
							<li>
								{#if item.kind === 'create'}
									<button
										type="button"
										bind:this={itemEls[index]}
										data-active={index === active}
										class="flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left transition {index ===
										active
											? 'bg-stone-100 dark:bg-stone-800'
											: ''}"
										onmousemove={(event) => selectFromPointer(event, index)}
										onclick={() => void choose(index)}
									>
										<Plus size={15} strokeWidth={1.8} class="mt-0.5 shrink-0 text-stone-400" />
										<span class="min-w-0 flex-1">
											<span class="flex items-baseline justify-between gap-3">
												<span class="truncate text-sm font-medium">
													Create Page Note “{item.title}”
												</span>
												<span class="shrink-0 text-[10px] text-stone-400">New page</span>
											</span>
											<span class="mt-0.5 block text-xs text-stone-500">
												Start writing straight away
											</span>
										</span>
										<span class="mt-1 grid w-4 shrink-0 place-items-center">
											<CornerDownLeft
												size={13}
												strokeWidth={1.8}
												class="text-stone-400 transition-opacity {index === active
													? 'opacity-100'
													: 'opacity-0'}"
											/>
										</span>
									</button>
								{:else}
									{@const result = item.result}
									{@const tags =
										result.matchedTags.length > 0 ? result.matchedTags : result.tags.slice(0, 3)}
									<button
										type="button"
										bind:this={itemEls[index]}
										data-active={index === active}
										class="flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left transition {index ===
										active
											? 'bg-stone-100 dark:bg-stone-800'
											: ''}"
										onmousemove={(event) => selectFromPointer(event, index)}
										onclick={() => void choose(index)}
									>
										{#if result.note.kind === 'journal'}
											<CalendarDays
												size={15}
												strokeWidth={1.8}
												class="mt-0.5 shrink-0 text-stone-400"
											/>
										{:else}
											<FileText
												size={15}
												strokeWidth={1.8}
												class="mt-0.5 shrink-0 text-stone-400"
											/>
										{/if}
										<span class="min-w-0 flex-1">
											<span class="flex items-baseline justify-between gap-3">
												<span class="truncate text-sm font-medium">{result.title}</span>
												<span class="shrink-0 text-[10px] text-stone-400">
													{formatDistanceToNow(result.note.updatedAt, { addSuffix: true })}
												</span>
											</span>
											{#if result.snippet}
												<span class="mt-0.5 line-clamp-1 block text-xs text-stone-500">
													{result.snippet}
												</span>
											{/if}
											{#if tags.length > 0}
												<span class="mt-1 flex flex-wrap gap-1">
													{#each tags as tag (tag)}
														<span
															class="rounded-full bg-stone-200/70 px-1.5 py-0.5 text-[10px] text-stone-500 dark:bg-stone-800 dark:text-stone-400"
														>
															#{tag}
														</span>
													{/each}
												</span>
											{/if}
										</span>
										<span class="mt-1 grid w-4 shrink-0 place-items-center">
											<CornerDownLeft
												size={13}
												strokeWidth={1.8}
												class="text-stone-400 transition-opacity {index === active
													? 'opacity-100'
													: 'opacity-0'}"
											/>
										</span>
									</button>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			<div
				class="flex items-center gap-3 border-t border-stone-200 px-4 py-2 text-[10px] text-stone-400 dark:border-stone-800"
			>
				<span><kbd class="font-sans font-medium">↑↓</kbd> navigate</span>
				<span><kbd class="font-sans font-medium">↵</kbd> open / create</span>
				<span><kbd class="font-sans font-medium">esc</kbd> close</span>
				<span class="ml-auto tabular-nums">
					{items.length}
					{items.length === 1 ? 'option' : 'options'}
				</span>
			</div>
		</div>
	</div>
{/if}
