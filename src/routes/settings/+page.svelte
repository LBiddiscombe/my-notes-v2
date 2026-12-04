<script lang="ts">
	import { resolve } from '$app/paths';
	import { DatabaseBackup, FileUp, HardDrive, ShieldCheck } from '@lucide/svelte';
</script>

<svelte:head>
	<title>Settings · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
		<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">My Notes</p>
		<h1 class="mt-1 font-serif text-3xl font-semibold tracking-tight">Settings</h1>

		<div class="mt-8 grid gap-3 sm:grid-cols-2">
			<a
				href={resolve('/settings/import')}
				class="group rounded-2xl border border-stone-200 bg-white/70 p-5 transition hover:border-stone-300 hover:bg-white hover:shadow-sm dark:border-stone-800 dark:bg-stone-900/40 dark:hover:border-stone-700 dark:hover:bg-stone-900"
			>
				<div
					class="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
				>
					<FileUp size={18} strokeWidth={1.7} />
				</div>
				<h2 class="mt-4 font-serif text-lg font-semibold">Import from v1</h2>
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
				<h2 class="mt-4 font-serif text-lg font-semibold">Backup &amp; restore</h2>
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
				</div>
				<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
					All notes live in IndexedDB in this browser. Persistence status and quota arrive with the
					PWA and polish milestone.
				</p>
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
	</div>
</div>
