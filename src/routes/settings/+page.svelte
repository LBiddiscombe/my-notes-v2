<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { formatDistanceToNow } from 'date-fns';
	import {
		ChartBar,
		DatabaseBackup,
		Download,
		FileUp,
		HardDrive,
		Info,
		Keyboard,
		Loader2,
		Monitor,
		Moon,
		ShieldCheck,
		Sun,
		Smartphone,
		TriangleAlert
	} from '@lucide/svelte';
	import { showNotice } from '#lib/stores/notice.svelte';
	import { installState, promptInstall } from '#lib/stores/install.svelte';
	import { setThemePreference, settingsState } from '#lib/stores/settings.svelte';
	import type { ThemePreference } from '#lib/types';
	import { BACKUP_REMINDER_DAYS, isBackupStale } from '#lib/utils/backupStatus';
	import { detectPlatform, modifierLabel } from '#lib/utils/shortcuts';
	import { openShortcutsPanel } from '#lib/utils/shortcutsPanel';
	import {
		formatBytes,
		getStorageStatus,
		requestPersistentStorage,
		type StorageStatus
	} from '#lib/utils/storage';

	const themeOptions = [
		{ value: 'system' as const, label: 'System', icon: Monitor },
		{ value: 'light' as const, label: 'Light', icon: Sun },
		{ value: 'dark' as const, label: 'Dark', icon: Moon }
	];

	let storage = $state<StorageStatus | null>(null);
	let storageError = $state('');
	let requesting = $state(false);
	let installing = $state(false);
	let installError = $state('');

	const modifier = modifierLabel(detectPlatform());
	const needsBackup = $derived(!settingsState.loading && isBackupStale(settingsState.lastBackupAt));

	onMount(() => {
		void refreshStorage();
	});

	async function refreshStorage() {
		storageError = '';
		try {
			storage = await getStorageStatus();
		} catch (cause) {
			storageError = cause instanceof Error ? cause.message : String(cause);
		}
	}

	async function handlePersist() {
		if (requesting) return;

		requesting = true;
		storageError = '';
		try {
			const persisted = await requestPersistentStorage();
			await refreshStorage();
			showNotice(
				persisted ? 'Persistent storage is on' : 'The browser did not grant persistent storage'
			);
		} catch (cause) {
			storageError = cause instanceof Error ? cause.message : String(cause);
		} finally {
			requesting = false;
		}
	}

	async function changeTheme(theme: ThemePreference) {
		if (settingsState.theme === theme) return;

		try {
			await setThemePreference(theme);
		} catch (cause) {
			showNotice(cause instanceof Error ? cause.message : String(cause));
		}
	}

	async function handleInstall() {
		if (installing) return;

		installing = true;
		installError = '';
		try {
			const outcome = await promptInstall();
			if (outcome === 'accepted') showNotice('My Notes installed');
		} catch (cause) {
			installError = cause instanceof Error ? cause.message : String(cause);
		} finally {
			installing = false;
		}
	}
</script>

<svelte:head>
	<title>Settings · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
		<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">My Notes</p>
		<h1 class="mt-1 font-heading text-3xl font-semibold tracking-tight">Settings</h1>

		<section
			class="mt-8 rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
		>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div>
					<div class="flex items-center gap-2 text-sm font-medium">
						<Sun size={16} strokeWidth={1.7} class="text-stone-400" />
						Appearance
					</div>
					<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
						System follows this device. Light and Dark stay fixed.
					</p>
				</div>

				<div
					class="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 dark:border-stone-700 dark:bg-stone-950/60"
					role="group"
					aria-label="Theme"
				>
					{#each themeOptions as option (option.value)}
						{@const active = settingsState.theme === option.value}
						<button
							type="button"
							aria-pressed={active}
							onclick={() => void changeTheme(option.value)}
							class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition {active
								? 'bg-stone-900 text-stone-50 shadow-sm dark:bg-stone-100 dark:text-stone-900'
								: 'text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-200'}"
						>
							<option.icon size={14} strokeWidth={1.8} />
							{option.label}
						</button>
					{/each}
				</div>
			</div>
		</section>

		<section
			class="mt-3 rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
		>
			<div class="flex flex-wrap items-start justify-between gap-4">
				<div class="min-w-0">
					<div class="flex flex-wrap items-center gap-2 text-sm font-medium">
						<Smartphone size={16} strokeWidth={1.7} class="text-stone-400" />
						Install app
						{#if installState.installed}
							<span
								class="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
							>
								installed
							</span>
						{/if}
					</div>
					<p class="mt-2 max-w-xl text-sm leading-relaxed text-stone-500 dark:text-stone-400">
						{#if !installState.ready}
							Checking install support…
						{:else if installState.installed}
							My Notes is installed on this device. It opens in its own window, and the app shell is
							cached so notes keep loading offline.
						{:else if installState.canInstall}
							Add My Notes to this device for a full-screen window and offline access. Your notes
							stay in this browser.
						{:else if installState.ios}
							In Safari, open the Share menu and choose Add to Home Screen to install My Notes.
						{:else}
							Use your browser's Install app command, or Add to Home Screen on mobile. The app shell
							is cached after the first visit, so notes keep loading offline.
						{/if}
					</p>
				</div>

				{#if installState.canInstall}
					<button
						type="button"
						class="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-2 text-xs font-medium text-stone-50 shadow-sm transition hover:bg-stone-700 disabled:opacity-60 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
						onclick={() => void handleInstall()}
						disabled={installing}
					>
						{#if installing}
							<Loader2 class="animate-spin" size={14} strokeWidth={2} />
						{:else}
							<Download size={14} strokeWidth={1.8} />
						{/if}
						Install My Notes
					</button>
				{/if}
			</div>

			{#if installError}
				<p class="mt-2 text-xs text-red-600 dark:text-red-300">{installError}</p>
			{/if}
		</section>

		<section
			class="mt-3 rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
		>
			<div class="flex flex-wrap items-center justify-between gap-4">
				<div class="min-w-0">
					<div class="flex items-center gap-2 text-sm font-medium">
						<Keyboard size={16} strokeWidth={1.7} class="text-stone-400" />
						Keyboard shortcuts
					</div>
					<p class="mt-2 max-w-xl text-sm leading-relaxed text-stone-500 dark:text-stone-400">
						Browse app and editor shortcuts. Hold {modifier} while working to peek at them, or open this
						list any time.
					</p>
				</div>
				<button
					type="button"
					class="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
					onclick={() => openShortcutsPanel()}
				>
					<Keyboard size={14} strokeWidth={1.8} />
					View shortcuts
				</button>
			</div>
		</section>

		<div class="mt-3 grid gap-3 sm:grid-cols-2">
			<a
				href={resolve('/settings/import')}
				class="group rounded-2xl border border-stone-200 bg-white/70 p-5 transition hover:border-stone-300 hover:bg-white hover:shadow-sm dark:border-stone-800 dark:bg-stone-900/40 dark:hover:border-stone-700 dark:hover:bg-stone-900"
			>
				<div
					class="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
				>
					<FileUp size={18} strokeWidth={1.7} />
				</div>
				<h2 class="mt-4 font-heading text-lg font-semibold">Import from v1</h2>
				<p class="mt-1 text-sm leading-relaxed text-stone-500 dark:text-stone-400">
					Bring in old Page Notes, Journals, tags, bookmarks and images from a v1 backup.
				</p>
			</a>

			<a
				href={resolve('/settings/backup')}
				class="group rounded-2xl border border-stone-200 bg-white/70 p-5 transition hover:border-stone-300 hover:bg-white hover:shadow-sm dark:border-stone-800 dark:bg-stone-900/40 dark:hover:border-stone-700 dark:hover:bg-stone-900"
			>
				<div
					class="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
				>
					<DatabaseBackup size={18} strokeWidth={1.7} />
				</div>
				<h2 class="mt-4 font-heading text-lg font-semibold">Backup &amp; restore</h2>
				<p class="mt-1 text-sm leading-relaxed text-stone-500 dark:text-stone-400">
					Export a full local backup or a portable Markdown ZIP. Restore replaces all data.
				</p>
			</a>
		</div>

		<div class="mt-3 grid gap-3 sm:grid-cols-2">
			<div
				class="rounded-2xl border border-stone-200/80 bg-white/40 p-5 dark:border-stone-800 dark:bg-stone-900/20"
			>
				<div class="flex items-center gap-2 text-sm font-medium">
					<HardDrive size={16} strokeWidth={1.7} class="text-stone-400" />
					Storage
					{#if storage?.persisted}
						<span
							class="ml-auto rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
						>
							persistent
						</span>
					{:else if storage?.supported}
						<span
							class="ml-auto rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
						>
							best effort
						</span>
					{/if}
				</div>

				{#if !storage}
					<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">Checking storage…</p>
				{:else if !storage.supported}
					<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
						This browser does not expose persistent storage or quota information. Notes still live
						in IndexedDB.
					</p>
				{:else}
					<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
						{#if storage.usage !== undefined && storage.quota !== undefined}
							Using {formatBytes(storage.usage)} of {formatBytes(storage.quota)} available.
						{:else}
							Usage is not reported by this browser.
						{/if}
					</p>
					<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
						{storage.persisted
							? 'This browser should keep your notes even when disk space is low.'
							: 'The browser may evict local data when disk space is low. Persistent storage asks it not to.'}
					</p>
					{#if !storage.persisted}
						<button
							type="button"
							class="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
							onclick={() => void handlePersist()}
							disabled={requesting}
						>
							{#if requesting}
								<Loader2 class="animate-spin" size={14} strokeWidth={2} />
							{:else}
								<HardDrive size={14} strokeWidth={1.8} />
							{/if}
							Keep data safe
						</button>
					{/if}
				{/if}

				{#if storageError}
					<p class="mt-2 text-xs text-red-600 dark:text-red-300">{storageError}</p>
				{/if}
			</div>
			<div
				class="rounded-2xl border border-stone-200/80 bg-white/40 p-5 dark:border-stone-800 dark:bg-stone-900/20"
			>
				<div class="flex items-center gap-2 text-sm font-medium">
					<ShieldCheck size={16} strokeWidth={1.7} class="text-stone-400" />
					Privacy
				</div>
				<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
					No accounts, no telemetry, no note data sent anywhere.
				</p>
			</div>
		</div>

		<section
			class="mt-3 rounded-2xl border border-stone-200/80 bg-white/40 p-5 dark:border-stone-800 dark:bg-stone-900/20"
		>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div class="flex items-center gap-2 text-sm font-medium">
					<DatabaseBackup size={16} strokeWidth={1.7} class="text-stone-400" />
					Last full backup
				</div>
				<a
					href={resolve('/settings/backup')}
					class="text-xs font-medium text-stone-500 underline-offset-2 transition hover:text-stone-800 hover:underline dark:text-stone-400 dark:hover:text-stone-100"
				>
					Back up now
				</a>
			</div>

			{#if settingsState.loading}
				<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">Checking backups…</p>
			{:else if settingsState.lastBackupAt}
				<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
					Last exported
					{formatDistanceToNow(settingsState.lastBackupAt, { addSuffix: true })}.
				</p>
			{:else}
				<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">No full backup yet.</p>
			{/if}

			{#if needsBackup}
				<div
					class="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
				>
					<TriangleAlert size={14} strokeWidth={2} class="mt-0.5 shrink-0" />
					<span>
						There has been no full backup in the last {BACKUP_REMINDER_DAYS} days. Download one to keep
						your notes recoverable outside this browser.
					</span>
				</div>
			{/if}
		</section>

		<section
			class="mt-3 rounded-2xl border border-stone-200/80 bg-white/40 p-5 dark:border-stone-800 dark:bg-stone-900/20"
		>
			<div class="flex items-start gap-2 text-sm font-medium">
				<Info size={16} strokeWidth={1.7} class="mt-0.5 shrink-0 text-stone-400" />
				<div>
					<h2 class="text-sm font-medium">Credits</h2>
					<p class="mt-2 text-sm leading-relaxed text-stone-500 dark:text-stone-400">
						The Whiteboard editor is adapted from
						<a
							href="https://github.com/nocodework/offline-whiteboard"
							target="_blank"
							rel="noopener noreferrer"
							class="font-medium text-stone-700 underline-offset-2 hover:underline dark:text-stone-200"
						>
							offline-whiteboard
						</a>
						by NoCodeWork (Mikołaj Brunka), used under the MIT License. See
						<code class="font-mono text-xs">THIRD_PARTY_NOTICES.md</code> for the full notice.
					</p>
				</div>
			</div>
		</section>

		<section
			class="mt-3 rounded-2xl border border-stone-200/80 bg-white/40 p-5 dark:border-stone-800 dark:bg-stone-900/20"
		>
			<div class="flex flex-wrap items-start justify-between gap-4">
				<div class="min-w-0">
					<div class="flex items-center gap-2 text-sm font-medium">
						<ChartBar size={16} strokeWidth={1.7} class="text-stone-400" />
						Library stats
					</div>
					<p class="mt-2 max-w-xl text-sm leading-relaxed text-stone-500 dark:text-stone-400">
						Aggregate counts and sizes for support and performance work. Reports never include note
						text, titles, tag names, link targets or attachment filenames.
					</p>
				</div>
				<a
					href={resolve('/settings/stats')}
					class="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
				>
					<ChartBar size={14} strokeWidth={1.8} />
					Open stats
				</a>
			</div>
		</section>
	</div>
</div>
