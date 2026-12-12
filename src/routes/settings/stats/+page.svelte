<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		ChartBar,
		Check,
		ClipboardCopy,
		Download,
		Loader2,
		RefreshCw,
		TriangleAlert
	} from '@lucide/svelte';
	import { db } from '#lib/db/db';
	import { library } from '#lib/stores/library.svelte';
	import { showNotice } from '#lib/stores/notice.svelte';
	import { todayISO } from '#lib/utils/date';
	import { downloadBlob } from '#lib/utils/download';
	import {
		computeLibraryStats,
		type LibraryStats,
		type NumericSummary
	} from '#lib/utils/libraryStats';
	import { formatBytes, getStorageStatus, type StorageStatus } from '#lib/utils/storage';

	interface StatsEnvironment {
		userAgent: string;
		language: string;
		timezone: string;
		hardwareConcurrency: number | null;
		deviceMemoryGb: number | null;
	}

	let stats = $state<LibraryStats | null>(null);
	let storage = $state<StorageStatus | null>(null);
	let loading = $state(true);
	let error = $state('');
	let copied = $state(false);

	onMount(() => {
		void calculate();
	});

	async function calculate() {
		loading = true;
		error = '';
		copied = false;
		await tick();

		try {
			const [notes, attachments, importBatches, storageStatus] = await Promise.all([
				db.notes.toArray(),
				db.attachments.toArray(),
				db.importBatches.count(),
				getStorageStatus()
			]);

			stats = computeLibraryStats(notes, attachments, {
				today: todayISO(),
				importBatches,
				syntaxFor: library.syntaxFor
			});
			storage = storageStatus;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			loading = false;
		}
	}

	function readEnvironment(): StatsEnvironment {
		const navigatorWithMemory = navigator as Navigator & { deviceMemory?: number };

		return {
			userAgent: navigator.userAgent,
			language: navigator.language,
			timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
			hardwareConcurrency: navigator.hardwareConcurrency ?? null,
			deviceMemoryGb: navigatorWithMemory.deviceMemory ?? null
		};
	}

	function buildReport() {
		if (!stats) return null;

		return {
			...stats,
			storage,
			environment: readEnvironment()
		};
	}

	async function copyReport() {
		const report = buildReport();
		if (!report) return;

		try {
			await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
			copied = true;
			showNotice('Stats report copied');
			setTimeout(() => (copied = false), 2000);
		} catch {
			error = 'Could not copy to the clipboard. Download the JSON report instead.';
		}
	}

	function downloadReport() {
		const report = buildReport();
		if (!report) return;

		const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
		downloadBlob(blob, `my-notes-stats-${todayISO()}.json`);
	}

	function count(value: number): string {
		return Math.round(value).toLocaleString();
	}

	function decimal(value: number): string {
		return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
	}

	function percentage(value: number): string {
		return `${(value * 100).toFixed(1)}%`;
	}

	function shortDate(iso: string | null): string {
		if (!iso) return '—';

		const value = iso.length === 10 ? `${iso}T12:00:00` : iso;
		return new Date(value).toLocaleDateString(undefined, {
			year: 'numeric',
			month: 'short',
			day: 'numeric'
		});
	}

	function distribution(summary: NumericSummary, unit: string): string {
		return `p50 ${count(summary.p50)} · p90 ${count(summary.p90)} · max ${count(summary.max)} ${unit}`;
	}
</script>

<svelte:head>
	<title>Library stats · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
		<a
			href={resolve('/settings')}
			class="text-xs text-stone-400 transition hover:text-stone-700 dark:hover:text-stone-200"
		>
			← Settings
		</a>

		<div class="mt-2 flex flex-wrap items-start justify-between gap-4">
			<div class="min-w-0">
				<h1 class="font-heading text-3xl font-semibold tracking-tight">Library stats</h1>
				<p class="mt-2 max-w-2xl text-sm leading-relaxed text-stone-500 dark:text-stone-400">
					Aggregate counts and sizes from this browser, for support and performance work. No note
					text, titles, tag names, link targets or attachment filenames are included. It scans the
					whole library once, so a very large library can take a moment.
				</p>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<button
					type="button"
					class="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
					onclick={() => void calculate()}
					disabled={loading}
				>
					<RefreshCw class={loading ? 'animate-spin' : ''} size={14} strokeWidth={1.8} />
					Recalculate
				</button>
				<button
					type="button"
					class="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-2 text-xs font-medium text-stone-50 shadow-sm transition hover:bg-stone-700 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
					onclick={() => void copyReport()}
					disabled={!stats || loading}
				>
					{#if copied}
						<Check size={14} strokeWidth={2} />
						Copied
					{:else}
						<ClipboardCopy size={14} strokeWidth={1.8} />
						Copy JSON
					{/if}
				</button>
				<button
					type="button"
					class="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
					onclick={downloadReport}
					disabled={!stats || loading}
				>
					<Download size={14} strokeWidth={1.8} />
					Download
				</button>
			</div>
		</div>

		{#if error}
			<div
				class="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
			>
				<TriangleAlert size={16} strokeWidth={2} class="mt-0.5 shrink-0" />
				<span>{error}</span>
			</div>
		{/if}

		{#if loading}
			<div
				class="mt-12 flex items-center justify-center gap-2 text-sm text-stone-500 dark:text-stone-400"
			>
				<Loader2 class="animate-spin" size={16} strokeWidth={2} />
				Reading the library…
			</div>
		{:else if stats}
			{#snippet metric(label: string, value: string, hint?: string, wide = false)}
				<div
					class="rounded-xl bg-stone-50 px-3 py-2.5 dark:bg-stone-950/40 {wide
						? 'sm:col-span-2'
						: ''}"
				>
					<dt class="text-[11px] font-medium tracking-wide text-stone-400 uppercase">
						{label}
					</dt>
					<dd class="mt-0.5 text-lg font-semibold text-stone-800 tabular-nums dark:text-stone-100">
						{value}
					</dd>
					{#if hint}
						<p class="mt-0.5 text-[11px] leading-relaxed text-stone-400">{hint}</p>
					{/if}
				</div>
			{/snippet}

			<div class="mt-8 grid gap-3 sm:grid-cols-2">
				<section
					class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
				>
					<div class="flex items-center gap-2 text-sm font-medium">
						<ChartBar size={16} strokeWidth={1.7} class="text-stone-400" />
						Notes
					</div>
					<dl class="mt-4 grid grid-cols-2 gap-2">
						{@render metric('Total', count(stats.notes.total))}
						{@render metric('Active', count(stats.notes.active))}
						{@render metric('Page Notes', count(stats.notes.pages))}
						{@render metric('Journal Entries', count(stats.notes.journals))}
						{@render metric('Trashed', count(stats.notes.trashed))}
						{@render metric('Bookmarked', count(stats.notes.bookmarked))}
						{@render metric('Import batches', count(stats.notes.importBatches))}
					</dl>
				</section>

				<section
					class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
				>
					<div class="text-sm font-medium">Note sizes</div>
					<p class="mt-1 text-xs text-stone-400">Markdown characters, including Tags and Tasks.</p>
					<dl class="mt-4 grid grid-cols-1 gap-2">
						{@render metric(
							'All Notes',
							count(stats.notes.markdownChars.sum),
							`mean ${count(stats.notes.markdownChars.mean)} · ${distribution(
								stats.notes.markdownChars,
								'chars'
							)}`,
							true
						)}
						{@render metric(
							'Page Notes',
							count(stats.notes.pageMarkdownChars.sum),
							`mean ${count(stats.notes.pageMarkdownChars.mean)} · ${distribution(
								stats.notes.pageMarkdownChars,
								'chars'
							)}`,
							true
						)}
						{@render metric(
							'Journal Entries',
							count(stats.notes.journalMarkdownChars.sum),
							`mean ${count(stats.notes.journalMarkdownChars.mean)} · ${distribution(
								stats.notes.journalMarkdownChars,
								'chars'
							)}`,
							true
						)}
					</dl>
				</section>

				<section
					class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
				>
					<div class="text-sm font-medium">Dates</div>
					<dl class="mt-4 grid grid-cols-1 gap-2">
						{@render metric(
							'Created span',
							`${shortDate(stats.dates.earliestCreatedAt)} → ${shortDate(
								stats.dates.latestCreatedAt
							)}`,
							undefined,
							true
						)}
						{@render metric(
							'Updated span',
							`${shortDate(stats.dates.earliestUpdatedAt)} → ${shortDate(
								stats.dates.latestUpdatedAt
							)}`,
							undefined,
							true
						)}
						{@render metric(
							'Journal span',
							`${shortDate(stats.dates.earliestJournalDate)} → ${shortDate(
								stats.dates.latestJournalDate
							)}`,
							`${count(stats.dates.journalSpanDays)} days · ${percentage(
								stats.dates.journalCoverage
							)} coverage`,
							true
						)}
					</dl>
				</section>

				<section
					class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
				>
					<div class="text-sm font-medium">Tasks</div>
					<dl class="mt-4 grid grid-cols-2 gap-2">
						{@render metric('Total', count(stats.tasks.total))}
						{@render metric('Open', count(stats.tasks.open))}
						{@render metric('Completed', count(stats.tasks.completed))}
						{@render metric('Overdue open', count(stats.tasks.openOverdue))}
						{@render metric('With due date', count(stats.tasks.withDueDate))}
						{@render metric('With completed date', count(stats.tasks.withCompletedDate))}
						{@render metric('In Journal', count(stats.tasks.withPlannedDay))}
						{@render metric('Carried-over open', count(stats.tasks.openCarriedOver))}
						{@render metric(
							'Per Note',
							`p50 ${count(stats.tasks.perNote.p50)} · p90 ${count(stats.tasks.perNote.p90)}`,
							`mean ${decimal(stats.tasks.perNote.mean)} · max ${count(
								stats.tasks.perNote.max
							)} · ${count(stats.tasks.notesWithTasks)} Notes with Tasks`,
							true
						)}
					</dl>
				</section>

				<section
					class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
				>
					<div class="text-sm font-medium">Tags</div>
					<dl class="mt-4 grid grid-cols-2 gap-2">
						{@render metric('Unique', count(stats.tags.unique))}
						{@render metric('Assignments', count(stats.tags.assignments))}
						{@render metric('Notes with Tags', count(stats.tags.notesWithTags))}
						{@render metric('Single-use', count(stats.tags.singleUse))}
						{@render metric(
							'Per Note',
							`p50 ${count(stats.tags.perNote.p50)} · p90 ${count(stats.tags.perNote.p90)}`,
							`mean ${decimal(stats.tags.perNote.mean)} · max ${count(stats.tags.perNote.max)}`,
							true
						)}
						{@render metric(
							'Notes per Tag',
							`p50 ${count(stats.tags.usage.p50)} · p90 ${count(stats.tags.usage.p90)}`,
							`mean ${decimal(stats.tags.usage.mean)} · max ${count(
								stats.tags.usage.max
							)} · top ${stats.tags.topCounts.join(', ')}`,
							true
						)}
					</dl>
				</section>

				<section
					class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
				>
					<div class="text-sm font-medium">Links</div>
					<dl class="mt-4 grid grid-cols-2 gap-2">
						{@render metric('Internal', count(stats.links.internal))}
						{@render metric('External', count(stats.links.external))}
						{@render metric('Unresolved', count(stats.links.unresolved))}
						{@render metric('Unique targets', count(stats.links.uniqueTargets))}
						{@render metric('Resolved targets', count(stats.links.resolvedTargets))}
						{@render metric('With Backlinks', count(stats.links.notesWithBacklinks))}
						{@render metric(
							'Per Note',
							`p50 ${count(stats.links.perNote.p50)} · p90 ${count(stats.links.perNote.p90)}`,
							`mean ${decimal(stats.links.perNote.mean)} · max ${count(
								stats.links.perNote.max
							)} · ${count(stats.links.notesWithLinks)} Notes with links`,
							true
						)}
						{@render metric(
							'Backlinks per target',
							`p50 ${count(stats.links.targetFanout.p50)} · p90 ${count(
								stats.links.targetFanout.p90
							)}`,
							`mean ${decimal(stats.links.targetFanout.mean)} · max ${count(
								stats.links.targetFanout.max
							)} · top ${stats.links.topTargetCounts.join(', ')}`,
							true
						)}
					</dl>
				</section>

				<section
					class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
				>
					<div class="text-sm font-medium">Attachments</div>
					<dl class="mt-4 grid grid-cols-2 gap-2">
						{@render metric('Count', count(stats.attachments.count))}
						{@render metric('Total size', formatBytes(stats.attachments.totalBytes))}
						{@render metric('Referenced', count(stats.attachments.referenced))}
						{@render metric('Referenced size', formatBytes(stats.attachments.referencedBytes))}
						{@render metric('Unique hashes', count(stats.attachments.uniqueHashes))}
						{@render metric('Duplicate hashes', count(stats.attachments.duplicateHashes))}
						{@render metric('Orphaned', count(stats.attachments.orphaned))}
						{@render metric('Missing references', count(stats.attachments.missingReferences))}
						{@render metric(
							'Size distribution',
							`p50 ${formatBytes(stats.attachments.sizes.p50)} · p90 ${formatBytes(
								stats.attachments.sizes.p90
							)}`,
							`mean ${formatBytes(stats.attachments.sizes.mean)} · max ${formatBytes(
								stats.attachments.sizes.max
							)} · ${count(stats.attachments.notesWithAttachments)} Notes with Attachments`,
							true
						)}
					</dl>
				</section>

				<section
					class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
				>
					<div class="text-sm font-medium">Content features</div>
					<p class="mt-1 text-xs text-stone-400">Notes containing each construct.</p>
					<dl class="mt-4 grid grid-cols-2 gap-2">
						{@render metric('Fenced code', count(stats.content.notesWithFencedCode))}
						{@render metric('Tables', count(stats.content.notesWithTables))}
						{@render metric('Mermaid', count(stats.content.notesWithMermaid))}
						{@render metric('Images', count(stats.content.notesWithImages))}
						{@render metric('HTML tags', count(stats.content.notesWithHtml))}
					</dl>
				</section>

				<section
					class="rounded-2xl border border-stone-200 bg-white/70 p-5 dark:border-stone-800 dark:bg-stone-900/40"
				>
					<div class="text-sm font-medium">Storage</div>
					<dl class="mt-4 grid grid-cols-1 gap-2">
						{@render metric(
							'Browser usage',
							storage?.usage !== undefined && storage.quota !== undefined
								? `${formatBytes(storage.usage)} of ${formatBytes(storage.quota)}`
								: 'Not reported',
							storage?.persisted ? 'Persistent storage is on.' : 'Best-effort storage.',
							true
						)}
						{@render metric(
							'Generated',
							new Date(stats.generatedAt).toLocaleString(),
							undefined,
							true
						)}
					</dl>
				</section>
			</div>

			<p class="mt-4 text-xs leading-relaxed text-stone-400">
				Copy or download the JSON report to share these numbers. Counts and dates only; no Note
				content is included.
			</p>
		{/if}
	</div>
</div>
