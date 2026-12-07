<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { formatDistanceToNow } from 'date-fns';
	import { CalendarDays, CornerDownLeft, FileText, Search, X } from '@lucide/svelte';
	import { library } from '#lib/stores/library.svelte';
	import { focusTrap } from '#lib/utils/focusTrap';
	import { noteHref } from '#lib/utils/noteSummary';
	import { SEARCH_PALETTE_OPEN_EVENT } from '#lib/utils/searchPalette';
	import { searchNotes } from '#lib/utils/search';

	interface Props {
		onNavigate?: () => void;
	}

	let { onNavigate }: Props = $props();

	let open = $state(false);
	let query = $state('');
	let activeIndex = $state(0);
	let inputEl = $state<HTMLInputElement>();
	let itemEls = $state<(HTMLButtonElement | undefined)[]>([]);
	let pointerX = Number.NaN;
	let pointerY = Number.NaN;
	// Browsers re-evaluate hover under a still pointer shortly after a scroll.
	// Keyboard navigation owns the selection for a moment so that cannot steal it.
	let pointerGraceUntil = 0;

	const results = $derived(searchNotes(library.activeNotes, query, [], library.syntaxFor));
	const active = $derived(Math.min(activeIndex, Math.max(results.length - 1, 0)));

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
		activeIndex = 0;
		await tick();
		inputEl?.focus();
	}

	function close() {
		open = false;
	}

	function choose(index: number) {
		const result = results[index];
		if (!result) return;
		open = false;
		onNavigate?.();
		void goto(noteHref(result.note));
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
			if (results.length > 0) activeIndex = (active + 1) % results.length;
			pointerGraceUntil = performance.now() + 300;
			return;
		}
		if (event.key === 'ArrowUp') {
			event.preventDefault();
			if (results.length > 0) activeIndex = (active - 1 + results.length) % results.length;
			pointerGraceUntil = performance.now() + 300;
			return;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			choose(active);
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
					oninput={() => (activeIndex = 0)}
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
						Type to search titles, body text and tags.
					</p>
				{:else if library.loading}
					<p class="px-3 py-8 text-center text-sm text-stone-400">Loading notes…</p>
				{:else if results.length === 0}
					<p class="px-3 py-8 text-center text-sm text-stone-400">
						No matches for “{query}”.
					</p>
				{:else}
					<ul class="space-y-0.5">
						{#each results as result, index (result.note.id)}
							{@const tags =
								result.matchedTags.length > 0 ? result.matchedTags : result.tags.slice(0, 3)}
							<li>
								<button
									type="button"
									bind:this={itemEls[index]}
									class="flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left transition {index ===
									active
										? 'bg-stone-100 dark:bg-stone-800'
										: ''}"
									onmousemove={(event) => selectFromPointer(event, index)}
									onclick={() => choose(index)}
								>
									{#if result.note.kind === 'journal'}
										<CalendarDays
											size={15}
											strokeWidth={1.8}
											class="mt-0.5 shrink-0 text-stone-400"
										/>
									{:else}
										<FileText size={15} strokeWidth={1.8} class="mt-0.5 shrink-0 text-stone-400" />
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
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			<div
				class="flex items-center gap-3 border-t border-stone-200 px-4 py-2 text-[10px] text-stone-400 dark:border-stone-800"
			>
				<span><kbd class="font-sans font-medium">↑↓</kbd> navigate</span>
				<span><kbd class="font-sans font-medium">↵</kbd> open</span>
				<span><kbd class="font-sans font-medium">esc</kbd> close</span>
				<span class="ml-auto tabular-nums">{results.length} results</span>
			</div>
		</div>
	</div>
{/if}
