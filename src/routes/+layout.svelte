<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import { Menu, Search } from '@lucide/svelte';
	import type { LayoutProps } from './$types';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import CommandPalette from '#lib/components/CommandPalette.svelte';
	import ShortcutsPanel from '#lib/components/ShortcutsPanel.svelte';
	import { openSearchPalette } from '#lib/utils/searchPalette';
	import { library, startLibrary } from '#lib/stores/library.svelte';
	import { startSettings } from '#lib/stores/settings.svelte';
	import { startInstallPrompt } from '#lib/stores/install.svelte';
	import { seedIfEmpty } from '#lib/db/seed';
	import { purgeExpiredTrash } from '#lib/db/notes';
	import { cleanupOrphanWhiteboardSources } from '#lib/db/whiteboards';
	import { ensurePersistentStorageRequested } from '#lib/utils/storage';

	let { children }: LayoutProps = $props();
	let mobileOpen = $state(false);

	onMount(async () => {
		startInstallPrompt();

		try {
			await seedIfEmpty();
		} catch (error) {
			console.error('Unable to seed the first note', error);
		}
		try {
			await purgeExpiredTrash();
		} catch (error) {
			console.error('Unable to purge expired Trash', error);
		}
		try {
			await cleanupOrphanWhiteboardSources();
		} catch (error) {
			console.error('Unable to clean up orphan Whiteboard Sources', error);
		}
		void ensurePersistentStorageRequested();
		startLibrary();
		startSettings();
	});
</script>

<svelte:head>
	<title>My Notes</title>
</svelte:head>

<div
	class="app-shell flex h-dvh overflow-hidden print:block print:h-auto print:overflow-visible"
	data-library-ready={library.loading ? 'false' : 'true'}
	data-library-warm={import.meta.env.DEV ? (library.warm ? 'true' : 'false') : undefined}
>
	<aside
		class="app-sidebar hidden w-72 shrink-0 border-r border-stone-200/80 md:block dark:border-stone-800/80 print:hidden"
		aria-label="Navigation"
	>
		<Sidebar />
	</aside>

	<div class="app-content flex min-w-0 flex-1 flex-col print:block">
		<header
			class="app-mobile-header flex items-center gap-3 border-b border-stone-200/80 px-3 py-2 md:hidden dark:border-stone-800/80 print:hidden"
		>
			<button
				type="button"
				class="rounded-lg p-2 text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
				onclick={() => (mobileOpen = true)}
				aria-label="Open navigation"
			>
				<Menu size={19} strokeWidth={1.8} />
			</button>
			<span class="text-sm font-semibold tracking-tight">My Notes</span>
			<button
				type="button"
				class="ml-auto rounded-lg p-2 text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
				onclick={() => openSearchPalette()}
				aria-label="Search notes"
			>
				<Search size={18} strokeWidth={1.8} />
			</button>
		</header>

		{#if library.error}
			<div
				class="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300 print:hidden"
				role="alert"
			>
				Unable to load your library. {library.error}
			</div>
		{/if}

		<main class="app-main min-h-0 flex-1 overflow-hidden print:block print:overflow-visible">
			{@render children()}
		</main>
	</div>
</div>

{#if mobileOpen}
	<div class="fixed inset-0 z-40 md:hidden print:hidden">
		<button
			type="button"
			class="absolute inset-0 h-full w-full cursor-default bg-stone-950/25 backdrop-blur-sm"
			onclick={() => (mobileOpen = false)}
			aria-label="Close navigation"
		></button>
		<aside
			class="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-stone-200 bg-stone-100 shadow-2xl dark:border-stone-800 dark:bg-stone-900"
			aria-label="Navigation"
		>
			<Sidebar onNavigate={() => (mobileOpen = false)} />
		</aside>
	</div>
{/if}

<Notice />

<CommandPalette onNavigate={() => (mobileOpen = false)} />

<ShortcutsPanel />
