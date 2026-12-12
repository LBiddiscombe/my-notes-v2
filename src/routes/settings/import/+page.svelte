<script lang="ts">
	import { onMount } from 'svelte';
	import { Download, FileJson, FileUp, Loader2, RotateCcw, TriangleAlert } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import {
		applyV1Import,
		getLatestImportBatch,
		prepareV1Import,
		undoImportBatch
	} from '#lib/import/v1';
	import { downloadV1ImportReport } from '#lib/import/report';
	import type { V1ImportPreview, V1ImportResult } from '#lib/import/v1-types';
	import { showNotice } from '#lib/stores/notice.svelte';
	import type { ImportBatch } from '#lib/types';

	let preview = $state<V1ImportPreview | null>(null);
	let tagBySource = $state<Record<number, string>>({});
	let preparing = $state(false);
	let importing = $state(false);
	let error = $state('');
	let result = $state<V1ImportResult | null>(null);
	let lastBatch = $state<ImportBatch | undefined>(undefined);
	let undone = $state(false);

	onMount(async () => {
		lastBatch = await getLatestImportBatch();
	});

	const totals = $derived.by(() => {
		if (!preview)
			return { pages: 0, journals: 0, bookmarks: 0, attachments: 0, skipped: 0, failed: 0 };
		return {
			pages: preview.sources.reduce((sum, source) => sum + source.pageCount, 0),
			journals: preview.sources.reduce((sum, source) => sum + source.journalCount, 0),
			bookmarks: preview.notes.filter((note) => note.bookmarked).length,
			attachments: preview.attachments.length,
			skipped: preview.skipped.length,
			failed: preview.failures.length
		};
	});

	async function handleFiles(event: Event) {
		const input = event.target as HTMLInputElement;
		const files = [...(input.files ?? [])];
		if (files.length === 0) return;

		preparing = true;
		error = '';
		result = null;
		undone = false;
		preview = null;

		try {
			const sources = await Promise.all(
				files.map(async (file) => ({ name: file.name, text: await file.text() }))
			);
			const prepared = await prepareV1Import(sources);
			preview = prepared;
			tagBySource = Object.fromEntries(
				prepared.sources.map((source, index) => [index, source.defaultTag])
			);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			preparing = false;
			input.value = '';
		}
	}

	async function handleImport() {
		if (!preview || importing) return;

		importing = true;
		error = '';

		try {
			const applied = await applyV1Import(preview, tagBySource);
			result = applied;
			lastBatch = await getLatestImportBatch();

			const parts = [`Imported ${applied.imported} ${applied.imported === 1 ? 'note' : 'notes'}`];
			if (applied.skipped) parts.push(`skipped ${applied.skipped} already imported`);
			if (applied.failures.length) parts.push(`${applied.failures.length} failed`);
			showNotice(parts.join(' · '));
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			importing = false;
		}
	}

	function handleDownloadReport() {
		if (!preview) return;
		downloadV1ImportReport(preview, result ?? undefined);
	}

	async function handleUndo() {
		if (!result || importing) return;

		importing = true;
		try {
			const removed = await undoImportBatch(result.batchId);
			result = null;
			lastBatch = undefined;
			undone = true;
			showNotice(`Removed ${removed} imported ${removed === 1 ? 'note' : 'notes'}`);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			importing = false;
		}
	}

	async function handleUndoLast() {
		if (!lastBatch || importing) return;

		importing = true;
		try {
			const removed = await undoImportBatch(lastBatch.id);
			lastBatch = undefined;
			undone = true;
			showNotice(`Removed ${removed} imported ${removed === 1 ? 'note' : 'notes'}`);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			importing = false;
		}
	}
</script>

<svelte:head>
	<title>Import v1 · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
		<a
			href={resolve('/settings')}
			class="text-xs text-stone-400 transition hover:text-stone-700 dark:hover:text-stone-200"
		>
			← Settings
		</a>
		<h1 class="mt-2 font-heading text-3xl font-semibold tracking-tight">Import My Notes v1</h1>
		<p class="mt-2 max-w-2xl text-sm leading-relaxed text-stone-500 dark:text-stone-400">
			Export each v1 Space from <strong>Settings → Backup</strong> in the old app, then add the JSON files
			here. Page Notes, Journal Entries, tags, bookmarks, task state and images are converted. Streaks,
			Kanban interactivity and v1 timer/snippet data are not imported.
		</p>

		<label
			for="v1-files"
			class="mt-6 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300 bg-white/60 px-6 py-10 text-center transition hover:border-stone-400 hover:bg-white dark:border-stone-700 dark:bg-stone-900/40 dark:hover:border-stone-600 dark:hover:bg-stone-900"
		>
			<FileUp size={22} strokeWidth={1.7} class="text-stone-400" />
			<span class="mt-3 text-sm font-medium">Choose v1 backup JSON files</span>
			<span class="mt-1 text-xs text-stone-400">
				One file per Space. Multiple files are allowed.
			</span>
		</label>
		<input
			id="v1-files"
			type="file"
			accept=".json,application/json"
			multiple
			class="sr-only"
			onchange={handleFiles}
		/>

		{#if preparing}
			<p class="mt-4 flex items-center gap-2 text-sm text-stone-500">
				<Loader2 class="animate-spin" size={15} strokeWidth={2} />
				Reading and converting the backup…
			</p>
		{/if}

		{#if error}
			<div
				class="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
			>
				<TriangleAlert size={16} strokeWidth={2} class="mt-0.5 shrink-0" />
				<span>{error}</span>
			</div>
		{/if}

		{#if lastBatch && !result}
			<div
				class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white/70 px-4 py-3 dark:border-stone-800 dark:bg-stone-900/40"
			>
				<div class="text-sm text-stone-600 dark:text-stone-300">
					Last import: {lastBatch.counts.imported} notes
					<span class="text-stone-400">· {lastBatch.createdAt.toLocaleString()}</span>
				</div>
				<button
					type="button"
					disabled={importing}
					class="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
					onclick={() => void handleUndoLast()}
				>
					{#if importing}
						<Loader2 class="animate-spin" size={13} strokeWidth={2} />
					{:else}
						<RotateCcw size={13} strokeWidth={2} />
					{/if}
					Undo last import
				</button>
			</div>
		{/if}

		{#if undone && !lastBatch && !result}
			<div
				class="mt-4 rounded-xl border border-stone-200 bg-stone-100/60 px-4 py-3 text-sm text-stone-600 dark:border-stone-800 dark:bg-stone-900/60 dark:text-stone-300"
			>
				Import undone. The imported notes and unused attachments were removed.
			</div>
		{/if}

		{#if preview}
			<section class="mt-8">
				<h2 class="font-heading text-xl font-semibold">Preview</h2>
				<div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
					{#each [{ label: 'Page Notes', value: totals.pages }, { label: 'Journal Entries', value: totals.journals }, { label: 'Bookmarks', value: totals.bookmarks }, { label: 'Attachments', value: totals.attachments }, { label: 'Skipped', value: totals.skipped }, { label: 'Failures', value: totals.failed }] as item (item.label)}
						<div
							class="rounded-xl border border-stone-200 bg-white/70 px-4 py-3 dark:border-stone-800 dark:bg-stone-900/40"
						>
							<p class="text-[10px] font-semibold tracking-[0.12em] text-stone-400 uppercase">
								{item.label}
							</p>
							<p class="mt-1 font-heading text-2xl font-semibold tabular-nums">{item.value}</p>
						</div>
					{/each}
				</div>

				<div class="mt-5 space-y-3">
					{#each preview.sources as source, index (source.fileName)}
						<div
							class="rounded-2xl border border-stone-200 bg-white/70 p-4 dark:border-stone-800 dark:bg-stone-900/40"
						>
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div class="flex min-w-0 items-start gap-2.5">
									<FileJson size={17} strokeWidth={1.7} class="mt-0.5 shrink-0 text-stone-400" />
									<div class="min-w-0">
										<p class="truncate text-sm font-medium">{source.fileName}</p>
										<p class="mt-0.5 text-xs text-stone-400">
											{source.databaseName} · {source.pageCount} pages · {source.journalCount} journal
											{source.skippedEmpty ? ` · ${source.skippedEmpty} empty skipped` : ''}
											{source.skippedDuplicate
												? ` · ${source.skippedDuplicate} already imported`
												: ''}
											{source.failed ? ` · ${source.failed} failed` : ''}
										</p>
									</div>
								</div>

								<label class="flex items-center gap-1.5 text-xs text-stone-500">
									<span class="shrink-0">Space tag</span>
									<span
										class="flex items-center rounded-lg border border-stone-200 bg-white px-2 py-1 dark:border-stone-700 dark:bg-stone-950"
									>
										<span class="text-stone-400">#</span>
										<input
											bind:value={tagBySource[index]}
											class="w-28 bg-transparent px-1 text-sm outline-none placeholder:text-stone-300 dark:placeholder:text-stone-700"
											placeholder="none"
											aria-label={`Tag for ${source.spaceName}`}
										/>
									</span>
								</label>
							</div>
						</div>
					{/each}
				</div>

				{#if preview.slugCollisions.length > 0}
					<div
						class="mt-4 rounded-xl border border-stone-200 bg-stone-100/60 px-4 py-3 text-xs text-stone-700 dark:border-stone-800 dark:bg-stone-900/60 dark:text-stone-300"
					>
						<p class="font-semibold">Slug collisions ({preview.slugCollisions.length})</p>
						<ul class="mt-1 list-disc space-y-1 pl-4">
							{#each preview.slugCollisions as collision (collision.sourceFileName + collision.requestedSlug + collision.resolvedSlug)}
								<li>
									<span class="font-medium">{collision.title}</span>
									— <code>{collision.requestedSlug}</code> → <code>{collision.resolvedSlug}</code>
									<span class="text-stone-400">({collision.sourceFileName})</span>
								</li>
							{/each}
						</ul>
					</div>
				{/if}

				{#if preview.warnings.length > 0}
					<div
						class="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200"
					>
						<p class="font-semibold">Conversion notes</p>
						<ul class="mt-1 list-disc space-y-1 pl-4">
							{#each preview.warnings as warning (warning)}
								<li>{warning}</li>
							{/each}
						</ul>
					</div>
				{/if}

				{#if preview.failures.length > 0}
					<div
						class="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
					>
						<p class="font-semibold">Failed notes ({preview.failures.length})</p>
						<ul class="mt-1 list-disc space-y-1 pl-4">
							{#each preview.failures as failure, index (index)}
								<li>
									<span class="font-medium">{failure.item}</span> — {failure.message}
									<span class="text-red-500 dark:text-red-400">({failure.sourceFileName})</span>
								</li>
							{/each}
						</ul>
					</div>
				{/if}

				<div class="mt-6 flex items-center gap-3">
					<button
						type="button"
						disabled={importing || preview.notes.length === 0}
						class="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-stone-50 transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
						onclick={() => void handleImport()}
					>
						{#if importing}
							<Loader2 class="animate-spin" size={16} strokeWidth={2} />
							Importing…
						{:else}
							<FileUp size={16} strokeWidth={2} />
							Import {preview.notes.length}
							{preview.notes.length === 1 ? 'note' : 'notes'}
						{/if}
					</button>
					<button
						type="button"
						class="inline-flex items-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
						onclick={handleDownloadReport}
					>
						<Download size={16} strokeWidth={2} />
						Download report
					</button>
					<span class="text-xs text-stone-400"> Nothing is written until you press Import. </span>
				</div>

				{#if result}
					<div
						class="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 dark:border-emerald-900/60 dark:bg-emerald-950/30"
					>
						<div class="text-sm text-emerald-800 dark:text-emerald-200">
							{undone
								? 'Import undone.'
								: `Imported ${result.imported} notes · ${result.attachments} attachments` +
									(result.skippedNotes.length ? ` · ${result.skippedNotes.length} skipped` : '') +
									(result.failures.length ? ` · ${result.failures.length} failed` : '') +
									'.'}
						</div>
						{#if !undone}
							<button
								type="button"
								disabled={importing}
								class="inline-flex items-center gap-2 rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-950"
								onclick={() => void handleUndo()}
							>
								{#if importing}
									<Loader2 class="animate-spin" size={13} strokeWidth={2} />
								{:else}
									<RotateCcw size={13} strokeWidth={2} />
								{/if}
								Undo import
							</button>
						{/if}
					</div>
				{/if}
			</section>
		{/if}
	</div>
</div>
