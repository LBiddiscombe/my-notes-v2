<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		BookOpen,
		CalendarDays,
		CheckSquare,
		FileText,
		Plus,
		Search,
		Settings,
		Star,
		Tags,
		Trash2,
		TriangleAlert,
		X
	} from '@lucide/svelte';
	import { formatDistanceToNow } from 'date-fns';
	import { notesState } from '#lib/stores/notes.svelte';
	import { settingsState } from '#lib/stores/settings.svelte';
	import type { Note } from '#lib/types';
	import { isBackupStale } from '#lib/utils/backupStatus';
	import { getNoteTitle, searchNotes } from '#lib/utils/search';
	import { activeTagsFromUrl } from '#lib/utils/tags';
	import { readNote } from '#lib/noteSyntax';
	import NewNoteDialog from '#lib/components/NewNoteDialog.svelte';
	import Calendar from '#lib/components/Calendar.svelte';

	interface Props {
		onNavigate?: () => void;
	}

	let { onNavigate }: Props = $props();

	let query = $state('');
	let debouncedQuery = $state('');
	let searchInput = $state<HTMLInputElement>();
	let showNewNote = $state(false);

	const navItems = [
		{ title: 'Journal', href: '/journal' as const, icon: CalendarDays },
		{ title: 'Notes', href: '/notes' as const, icon: FileText },
		{ title: 'Tasks', href: '/tasks' as const, icon: CheckSquare },
		{ title: 'Tags', href: '/tags' as const, icon: Tags },
		{ title: 'Bookmarks', href: '/bookmarks' as const, icon: Star },
		{ title: 'Trash', href: '/trash' as const, icon: Trash2 }
	];

	const pageNotes = $derived(notesState.notes.filter((note) => note.kind === 'page'));
	const bookmarks = $derived(notesState.notes.filter((note) => note.bookmarked));
	const filterTags = $derived(activeTagsFromUrl(page.url.pathname, page.url.searchParams));
	const searchResults = $derived(searchNotes(notesState.notes, debouncedQuery, filterTags));
	const isSearching = $derived(debouncedQuery.trim().length > 0);
	const needsBackup = $derived(!settingsState.loading && isBackupStale(settingsState.lastBackupAt));

	$effect(() => {
		const value = query;
		const timer = setTimeout(() => {
			debouncedQuery = value;
		}, 140);
		return () => clearTimeout(timer);
	});

	const journalDates = $derived(
		notesState.notes
			.filter((note) => note.kind === 'journal' && note.journalDate)
			.map((note) => note.journalDate as string)
	);

	function isActive(href: string) {
		return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
	}

	function closeAfterNavigate() {
		onNavigate?.();
	}

	function openResult(note: Note) {
		query = '';
		debouncedQuery = '';
		onNavigate?.();
		void goto(noteHref(note));
	}

	function noteHref(note: Note) {
		if (note.kind === 'journal' && note.journalDate) {
			return resolve('/journal/[date]', { date: note.journalDate });
		}
		if (note.slug) return resolve('/notes/[slug]', { slug: note.slug });
		return resolve('/notes');
	}

	function handleSearchKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			query = '';
			debouncedQuery = '';
			searchInput?.blur();
			return;
		}

		if (event.key === 'Enter' && searchResults[0]) {
			event.preventDefault();
			openResult(searchResults[0].note);
		}
	}

	function handleShortcut(event: KeyboardEvent) {
		if (event.key === 'Escape' && onNavigate) {
			onNavigate();
			return;
		}

		if (!(event.metaKey || event.ctrlKey)) return;

		const key = event.key.toLowerCase();
		if (key === 'n') {
			event.preventDefault();
			if (showNewNote || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
			showNewNote = true;
			return;
		}

		if (key !== 'k') return;
		const input = searchInput;
		if (!input || input.offsetParent === null) return;
		event.preventDefault();
		input.focus();
		input.select();
	}
</script>

<svelte:window onkeydown={handleShortcut} />

<div class="flex h-full flex-col bg-stone-100/80 dark:bg-stone-900/80">
	<header class="flex items-center gap-2.5 px-4 pt-4 pb-3">
		<div
			class="grid h-9 w-9 place-items-center rounded-xl bg-stone-900 text-stone-50 shadow-sm dark:bg-stone-100 dark:text-stone-900"
		>
			<BookOpen size={17} strokeWidth={1.9} />
		</div>
		<div class="min-w-0">
			<p class="truncate text-sm font-semibold tracking-tight">My Notes</p>
			<p
				class="text-[10px] font-medium tracking-[0.18em] text-stone-400 uppercase dark:text-stone-500"
			>
				local-first
			</p>
		</div>
		{#if onNavigate}
			<button
				type="button"
				class="ml-auto rounded-lg p-2 text-stone-400 transition hover:bg-stone-200/60 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
				onclick={onNavigate}
				aria-label="Close menu"
			>
				<X size={18} strokeWidth={1.8} />
			</button>
		{/if}
	</header>

	<div class="space-y-2 px-3">
		<label class="relative block">
			<span class="sr-only">Search notes</span>
			<Search
				size={15}
				strokeWidth={1.8}
				class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-stone-400"
			/>
			<input
				bind:this={searchInput}
				bind:value={query}
				onkeydown={handleSearchKeydown}
				type="search"
				placeholder="Search notes…"
				class="w-full rounded-xl border border-stone-200 bg-white/80 py-2 pr-3 pl-9 text-sm transition outline-none placeholder:text-stone-400 focus:border-stone-400 focus:ring-2 focus:ring-stone-400/15 dark:border-stone-700 dark:bg-stone-950/70 dark:placeholder:text-stone-600 dark:focus:border-stone-500"
			/>
		</label>

		<button
			type="button"
			class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-stone-900 px-3 py-2 text-sm font-medium text-stone-50 shadow-sm transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
			onclick={() => (showNewNote = true)}
		>
			<Plus size={16} strokeWidth={2.2} />
			New Note
		</button>
	</div>

	<nav class="mt-4 px-2" aria-label="Main">
		<ul class="space-y-0.5">
			{#each navItems as item (item.href)}
				<li>
					<a
						href={resolve(item.href)}
						onclick={closeAfterNavigate}
						class="group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition {isActive(
							item.href
						)
							? 'bg-stone-200/70 font-medium text-stone-900 dark:bg-stone-800 dark:text-stone-100'
							: 'text-stone-600 hover:bg-stone-200/50 dark:text-stone-400 dark:hover:bg-stone-800/60'}"
					>
						<item.icon size={16} strokeWidth={1.8} />
						<span>{item.title}</span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>

	{#if !isSearching}
		<div class="sidebar-calendar">
			<Calendar {journalDates} {onNavigate} />
		</div>
	{/if}

	{#if !isSearching && bookmarks.length > 0}
		<div class="mt-4 px-3">
			<div class="mb-1.5 flex items-center justify-between px-1">
				<p
					class="text-[10px] font-semibold tracking-[0.16em] text-stone-400 uppercase dark:text-stone-500"
				>
					Bookmarks
				</p>
				<a
					href={resolve('/bookmarks')}
					onclick={closeAfterNavigate}
					class="text-[10px] text-stone-400 transition hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-200"
				>
					All
				</a>
			</div>
			<ul class="space-y-0.5">
				{#each bookmarks.slice(0, 3) as note (note.id)}
					<li>
						<a
							href={noteHref(note)}
							onclick={closeAfterNavigate}
							class="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] transition hover:bg-stone-200/60 dark:hover:bg-stone-800/60"
						>
							<Star
								size={11}
								strokeWidth={1.8}
								fill="currentColor"
								class="shrink-0 text-amber-500"
							/>
							<span class="truncate">{getNoteTitle(note)}</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	<div class="mt-5 flex min-h-0 flex-1 flex-col px-3">
		<div class="mb-1.5 flex items-center justify-between px-1">
			<p
				class="text-[10px] font-semibold tracking-[0.16em] text-stone-400 uppercase dark:text-stone-500"
			>
				{isSearching ? 'Search' : 'Notes'}
			</p>
			<span class="text-[10px] text-stone-400 tabular-nums dark:text-stone-500">
				{isSearching ? searchResults.length : pageNotes.length}
			</span>
		</div>

		<div class="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-4">
			{#if notesState.loading}
				<p class="px-2 py-3 text-sm text-stone-400">Loading notes…</p>
			{:else if isSearching}
				{#if filterTags.length > 0}
					<p class="mb-1 px-2 text-[10px] text-stone-400 dark:text-stone-500">
						Filtered by {filterTags.map((tag) => `#${tag}`).join(' · ')}
					</p>
				{/if}
				{#if searchResults.length === 0}
					<p class="px-2 py-3 text-sm text-stone-400">No matches for “{debouncedQuery}”.</p>
				{:else}
					<ul class="space-y-0.5">
						{#each searchResults as result (result.note.id)}
							{@const tags =
								result.matchedTags.length > 0 ? result.matchedTags : result.tags.slice(0, 3)}
							<li>
								<a
									href={noteHref(result.note)}
									onclick={(event) => {
										event.preventDefault();
										openResult(result.note);
									}}
									class="block rounded-lg px-2.5 py-2 transition hover:bg-stone-200/60 dark:hover:bg-stone-800/60"
								>
									<div class="flex items-baseline justify-between gap-2">
										<span class="flex min-w-0 items-center gap-1.5">
											{#if result.note.kind === 'journal'}
												<CalendarDays size={12} strokeWidth={1.8} class="shrink-0 text-stone-400" />
											{:else}
												<FileText size={12} strokeWidth={1.8} class="shrink-0 text-stone-400" />
											{/if}
											<span class="truncate text-[13px] font-medium">{result.title}</span>
										</span>
										<span class="shrink-0 text-[10px] text-stone-400 dark:text-stone-500">
											{formatDistanceToNow(result.note.updatedAt, { addSuffix: true })}
										</span>
									</div>
									{#if result.snippet}
										<p class="mt-0.5 line-clamp-2 text-[11px] text-stone-500 dark:text-stone-500">
											{result.snippet}
										</p>
									{/if}
									{#if tags.length > 0}
										<div class="mt-1 flex flex-wrap gap-1">
											{#each tags as tag (tag)}
												<span
													class="rounded-full bg-stone-200/80 px-1.5 py-0.5 text-[10px] text-stone-500 dark:bg-stone-800 dark:text-stone-400"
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
			{:else if pageNotes.length === 0}
				<p class="px-2 py-3 text-sm text-stone-400">No notes yet.</p>
			{:else}
				<ul class="space-y-0.5">
					{#each pageNotes as note (note.id)}
						{@const syntax = readNote(note.markdown)}
						{@const title = syntax.title ?? 'Untitled Note'}
						{@const excerpt = syntax.plainText.slice(0, 90)}
						{@const tags = syntax.tags.slice(0, 3)}
						<li>
							<a
								href={note.slug ? resolve('/notes/[slug]', { slug: note.slug }) : resolve('/notes')}
								onclick={closeAfterNavigate}
								class="block rounded-lg px-2.5 py-2 transition {page.url.pathname ===
								`/notes/${note.slug}`
									? 'bg-stone-200/70 dark:bg-stone-800'
									: 'hover:bg-stone-200/60 dark:hover:bg-stone-800/60'}"
							>
								<div class="flex items-baseline justify-between gap-2">
									<span class="truncate text-[13px] font-medium">{title}</span>
									<span class="shrink-0 text-[10px] text-stone-400 dark:text-stone-500">
										{formatDistanceToNow(note.updatedAt, { addSuffix: true })}
									</span>
								</div>
								{#if excerpt}
									<p class="mt-0.5 truncate text-[11px] text-stone-500 dark:text-stone-500">
										{excerpt}
									</p>
								{/if}
								{#if tags.length > 0}
									<div class="mt-1 flex flex-wrap gap-1">
										{#each tags as tag (tag)}
											<span
												class="rounded-full bg-stone-200/80 px-1.5 py-0.5 text-[10px] text-stone-500 dark:bg-stone-800 dark:text-stone-400"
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

	<footer class="border-t border-stone-200/70 px-4 py-3 dark:border-stone-800">
		{#if needsBackup}
			<a
				href={resolve('/settings/backup')}
				onclick={closeAfterNavigate}
				class="mb-2 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 transition hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200 dark:hover:bg-amber-950/50"
			>
				<TriangleAlert size={13} strokeWidth={2} class="shrink-0" />
				Back up your notes
			</a>
		{/if}
		<a
			href={resolve('/settings')}
			onclick={closeAfterNavigate}
			class="flex items-center gap-2 text-xs text-stone-500 transition hover:text-stone-800 dark:text-stone-500 dark:hover:text-stone-200"
		>
			<Settings size={14} strokeWidth={1.8} />
			Settings
			<span class="ml-auto inline-flex items-center gap-1 text-[10px] text-stone-400">
				<span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
				local
			</span>
		</a>
	</footer>
</div>

{#if showNewNote}
	<NewNoteDialog
		onclose={() => {
			showNewNote = false;
			onNavigate?.();
		}}
	/>
{/if}
