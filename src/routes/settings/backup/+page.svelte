<script lang="ts">
	import {
		DatabaseBackup,
		Download,
		FileArchive,
		Loader2,
		RotateCcw,
		TriangleAlert
	} from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import {
		applyRestore,
		downloadBackup,
		downloadMarkdownExport,
		prepareRestore
	} from '#lib/backup/backup';
	import { showNotice } from '#lib/stores/notice.svelte';

	let exporting = $state(false);
	let exportingMarkdown = $state(false);
	let restoring = $state(false);
	let error = $state('');
	let restored = $state<{ notes: number; attachments: number } | null>(null);

	async function handleExport() {
		if (exporting) return;
		exporting = true;
		error = '';
		try {
			await downloadBackup();
			showNotice('Full backup downloaded');
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			exporting = false;
		}
	}

	async function handleMarkdownExport() {
		if (exportingMarkdown) return;
		exportingMarkdown = true;
		error = '';
		try {
			await downloadMarkdownExport();
			showNotice('Markdown export downloaded');
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			exportingMarkdown = false;
		}
	}

	async function handleRestore(event: Event) {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;

		const confirmed = confirm(
			'Restoring replaces every note, journal entry, bookmark and attachment currently in this browser. A pre-restore backup will be downloaded first. Continue?'
		);
		if (!confirmed) return;

		restoring = true;
		error = '';
		restored = null;

		try {
			const prepared = await prepareRestore(file);
			await downloadBackup('my-notes-pre-restore');
			const result = await applyRestore(prepared);
			restored = { notes: result.notes, attachments: result.attachments };
			showNotice(
				result.whiteboards > 0
					? `Restored ${result.notes} notes, ${result.attachments} attachments and ${result.whiteboards} whiteboards`
					: `Restored ${result.notes} notes and ${result.attachments} attachments`
			);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			restoring = false;
		}
	}
</script>

<svelte:head>
	<title>Backup &amp; restore · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
		<a
			href={resolve('/settings')}
			class="text-xs text-stone-400 transition hover:text-stone-700 dark:hover:text-stone-200"
		>
			← Settings
		</a>
		<h1 class="mt-2 font-heading text-3xl font-semibold tracking-tight">Backup &amp; restore</h1>
		<p class="mt-2 max-w-2xl text-sm leading-relaxed text-stone-500 dark:text-stone-400">
			A full backup is a ZIP containing <code>database.json</code> and every attachment as a real file.
			It restores everything: notes, journal entries, tags, bookmarks, Trash and import history. The Markdown
			export is portable and readable outside the app.
		</p>

		<div class="mt-8 grid gap-3 sm:grid-cols-2">
			<section
				class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
			>
				<div
					class="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
				>
					<DatabaseBackup size={18} strokeWidth={1.7} />
				</div>
				<h2 class="mt-4 font-heading text-lg font-semibold">Download full backup</h2>
				<p class="mt-1 text-sm leading-relaxed text-stone-500 dark:text-stone-400">
					One ZIP file with the database and all attachments. Keep it somewhere outside this
					browser.
				</p>
				<button
					type="button"
					disabled={exporting}
					class="mt-4 inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2 text-sm font-medium text-stone-50 transition hover:bg-stone-700 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
					onclick={() => void handleExport()}
				>
					{#if exporting}
						<Loader2 class="animate-spin" size={15} strokeWidth={2} />
						Preparing…
					{:else}
						<Download size={15} strokeWidth={2} />
						Download backup
					{/if}
				</button>
			</section>

			<section
				class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
			>
				<div
					class="grid h-10 w-10 place-items-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
				>
					<RotateCcw size={18} strokeWidth={1.7} />
				</div>
				<h2 class="mt-4 font-heading text-lg font-semibold">Restore from backup</h2>
				<p class="mt-1 text-sm leading-relaxed text-stone-500 dark:text-stone-400">
					Replaces all current data. A pre-restore backup is downloaded automatically first.
				</p>
				<label
					for="restore-backup"
					class="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
				>
					{#if restoring}
						<Loader2 class="animate-spin" size={15} strokeWidth={2} />
						Restoring…
					{:else}
						<RotateCcw size={15} strokeWidth={2} />
						Choose backup ZIP
					{/if}
				</label>
				<input
					id="restore-backup"
					type="file"
					accept=".zip,application/zip"
					class="sr-only"
					onchange={handleRestore}
				/>
			</section>
		</div>

		<section
			class="mt-3 rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
		>
			<div
				class="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
			>
				<FileArchive size={18} strokeWidth={1.7} />
			</div>
			<h2 class="mt-4 font-heading text-lg font-semibold">Export Markdown ZIP</h2>
			<p class="mt-1 max-w-2xl text-sm leading-relaxed text-stone-500 dark:text-stone-400">
				Page Notes under <code>notes/</code>, Journal Entries under <code>journal/</code>,
				referenced attachments and a small metadata sidecar for bookmarks and timestamps.
			</p>
			<button
				type="button"
				disabled={exportingMarkdown}
				class="mt-4 inline-flex items-center gap-2 rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
				onclick={() => void handleMarkdownExport()}
			>
				{#if exportingMarkdown}
					<Loader2 class="animate-spin" size={15} strokeWidth={2} />
					Preparing…
				{:else}
					<FileArchive size={15} strokeWidth={2} />
					Export Markdown
				{/if}
			</button>
		</section>

		{#if error}
			<div
				class="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
			>
				<TriangleAlert size={16} strokeWidth={2} class="mt-0.5 shrink-0" />
				<span>{error}</span>
			</div>
		{/if}

		{#if restored}
			<div
				class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
			>
				Restored {restored.notes} notes and {restored.attachments} attachments.
				<a href={resolve('/notes')} class="ml-1 font-semibold underline">Open notes</a>
			</div>
		{/if}
	</div>
</div>
