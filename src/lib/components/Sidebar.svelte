<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import {
		BookOpen,
		CalendarDays,
		CheckSquare,
		FileText,
		Keyboard,
		Paperclip,
		Plus,
		Search,
		Settings,
		Star,
		Tags,
		Trash2,
		TriangleAlert,
		X
	} from '@lucide/svelte';
	import { library } from '#lib/stores/library.svelte';
	import { settingsState } from '#lib/stores/settings.svelte';
	import { isBackupStale } from '#lib/utils/backupStatus';
	import { openSearchPalette } from '#lib/utils/searchPalette';
	import { detectPlatform, formatKeyCombo } from '#lib/utils/shortcuts';
	import { openShortcutsPanel } from '#lib/utils/shortcutsPanel';
	import NewNoteDialog from '#lib/components/NewNoteDialog.svelte';
	import Calendar from '#lib/components/Calendar.svelte';

	interface Props {
		onNavigate?: () => void;
	}

	let { onNavigate }: Props = $props();

	let showNewNote = $state(false);

	const navItems = [
		{ title: 'Journal', href: '/journal' as const, icon: CalendarDays },
		{ title: 'Notes', href: '/notes' as const, icon: FileText },
		{ title: 'Tasks', href: '/tasks' as const, icon: CheckSquare },
		{ title: 'Tags', href: '/tags' as const, icon: Tags },
		{ title: 'Bookmarks', href: '/bookmarks' as const, icon: Star },
		{ title: 'Attachments', href: '/attachments' as const, icon: Paperclip },
		{ title: 'Trash', href: '/trash' as const, icon: Trash2 }
	];

	const searchShortcutLabel = formatKeyCombo(['Mod', 'K'], detectPlatform());
	const needsBackup = $derived(!settingsState.loading && isBackupStale(settingsState.lastBackupAt));
	const journalDates = $derived(library.journalNotes.map((note) => note.journalDate as string));

	function isActive(href: string) {
		return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
	}

	function closeAfterNavigate() {
		onNavigate?.();
	}

	function openSearch() {
		onNavigate?.();
		openSearchPalette();
	}

	function openShortcuts() {
		onNavigate?.();
		openShortcutsPanel();
	}

	function handleShortcut(event: KeyboardEvent) {
		if (event.key === 'Escape' && onNavigate) {
			onNavigate();
			return;
		}

		if (!(event.metaKey || event.ctrlKey)) return;

		if (event.key.toLowerCase() !== 'n') return;
		event.preventDefault();
		if (showNewNote || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
		showNewNote = true;
	}
</script>

<svelte:window onkeydown={handleShortcut} />

<div class="flex h-full flex-col bg-stone-100/80 dark:bg-stone-900/80">
	<header class="flex items-center gap-2.5 px-4 pt-4 pb-3">
		<a
			href={resolve('/')}
			onclick={closeAfterNavigate}
			class="flex min-w-0 items-center gap-2.5 rounded-xl transition hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-500"
		>
			<div
				class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stone-900 text-stone-50 shadow-sm dark:bg-stone-100 dark:text-stone-900"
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
		</a>
		<div class="ml-auto flex items-center gap-1">
			<button
				type="button"
				class="rounded-lg p-2 text-stone-400 transition hover:bg-stone-200/60 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
				onclick={openShortcuts}
				aria-label="Keyboard shortcuts"
				title="Keyboard shortcuts"
			>
				<Keyboard size={17} strokeWidth={1.8} />
			</button>
			{#if onNavigate}
				<button
					type="button"
					class="rounded-lg p-2 text-stone-400 transition hover:bg-stone-200/60 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					onclick={onNavigate}
					aria-label="Close menu"
				>
					<X size={18} strokeWidth={1.8} />
				</button>
			{/if}
		</div>
	</header>

	<div class="space-y-2 px-3">
		<button
			type="button"
			class="relative flex w-full items-center gap-2 rounded-xl border border-stone-200 bg-white/80 py-2 pr-3 pl-9 text-left text-sm text-stone-400 transition hover:border-stone-300 hover:bg-white dark:border-stone-700 dark:bg-stone-950/70 dark:hover:border-stone-600"
			onclick={openSearch}
			aria-label="Search notes"
		>
			<Search
				size={15}
				strokeWidth={1.8}
				class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-stone-400"
			/>
			<span class="truncate">Search notes…</span>
			<kbd
				class="ml-auto rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-sans text-[10px] whitespace-nowrap text-stone-400 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-500"
			>
				{searchShortcutLabel}
			</kbd>
		</button>

		<button
			type="button"
			class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-stone-900 px-3 py-2 text-sm font-medium text-stone-50 shadow-sm transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
			onclick={() => (showNewNote = true)}
		>
			<Plus size={16} strokeWidth={2.2} />
			New Note
		</button>
	</div>

	<nav class="sidebar-nav mt-4 min-h-0 flex-1 overflow-y-auto px-2" aria-label="Main">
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

	<div class="mt-auto border-t border-stone-200/70 pt-1 dark:border-stone-800">
		<div class="sidebar-calendar">
			<Calendar {journalDates} {onNavigate} />
		</div>

		<footer class="px-4 py-3">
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
</div>

{#if showNewNote}
	<NewNoteDialog
		onclose={() => {
			showNewNote = false;
			onNavigate?.();
		}}
	/>
{/if}
