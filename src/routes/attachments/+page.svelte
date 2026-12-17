<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { CalendarDays, FileText, Paperclip, Search, TriangleAlert, X } from '@lucide/svelte';
	import AttachmentDetailDialog from '#lib/components/AttachmentDetailDialog.svelte';
	import AttachmentImage from '#lib/components/AttachmentImage.svelte';
	import WhiteboardDialog from '#lib/components/WhiteboardDialog.svelte';
	import { formatAttachmentPath } from '#lib/attachments/reference';
	import { formatFileSize } from '#lib/db/attachments';
	import { attachmentsStore, startAttachments } from '#lib/stores/attachments.svelte';
	import { library } from '#lib/stores/library.svelte';
	import {
		buildAttachmentsIndex,
		filterMissingAttachments,
		filterStoredAttachments,
		isAttachmentImage,
		isTrashOnly,
		isUnreferenced,
		type AttachmentEntry,
		type AttachmentKindFilter,
		type AttachmentSort
	} from '#lib/utils/attachmentSelectors';
	import { noteHref, noteTitle } from '#lib/utils/noteSummary';

	const kindOptions: Array<{ id: AttachmentKindFilter; label: string }> = [
		{ id: 'all', label: 'All' },
		{ id: 'images', label: 'Images' },
		{ id: 'files', label: 'Files' }
	];

	let query = $state('');
	let kind = $state<AttachmentKindFilter>('all');
	let sharedOnly = $state(false);
	let sort = $state<AttachmentSort>('recent');
	let selectedId = $state<string | null>(null);
	let editingWhiteboardId = $state<string | null>(null);

	onMount(() => startAttachments());

	const loading = $derived(attachmentsStore.loading || library.loading);
	const index = $derived(
		buildAttachmentsIndex(attachmentsStore.attachments, library.notes, library.syntaxFor)
	);
	const counts = $derived.by(() => ({
		total: attachmentsStore.attachments.length,
		shared: index.active.filter((entry) => entry.shared).length,
		inactive: index.inactive.length,
		missing: index.missing.length
	}));
	const summary = $derived.by(() => {
		const parts = [`${counts.total} ${counts.total === 1 ? 'attachment' : 'attachments'}`];
		if (counts.shared > 0) parts.push(`${counts.shared} shared`);
		if (counts.inactive > 0) parts.push(`${counts.inactive} not in active notes`);
		if (counts.missing > 0) parts.push(`${counts.missing} missing`);
		return parts.join(' · ');
	});

	const filters = $derived({
		query,
		kind,
		sharedOnly,
		sort,
		syntaxFor: library.syntaxFor
	});
	const activeEntries = $derived(filterStoredAttachments(index.active, filters));
	const inactiveEntries = $derived(filterStoredAttachments(index.inactive, filters));
	const missingEntries = $derived(filterMissingAttachments(index.missing, filters));
	const hasAny = $derived(
		index.active.length > 0 || index.inactive.length > 0 || index.missing.length > 0
	);
	const hasMatches = $derived(
		activeEntries.length > 0 || inactiveEntries.length > 0 || missingEntries.length > 0
	);
	const filtersActive = $derived(query.trim() !== '' || kind !== 'all' || sharedOnly);

	const allEntries = $derived([...index.active, ...index.inactive]);
	const selectedEntry = $derived(
		selectedId ? (allEntries.find((entry) => entry.attachment.id === selectedId) ?? null) : null
	);

	function extensionLabel(filename: string): string {
		return filename.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE';
	}

	function clearFilters() {
		query = '';
		kind = 'all';
		sharedOnly = false;
	}
</script>

{#snippet attachmentCard(entry: AttachmentEntry)}
	{@const attachment = entry.attachment}
	{@const image = isAttachmentImage(attachment)}
	{@const trashOnly = isTrashOnly(entry)}
	{@const unreferenced = isUnreferenced(entry)}
	<button
		type="button"
		data-attachment-id={attachment.id}
		class="group flex w-full flex-col overflow-hidden rounded-2xl border border-stone-200/90 bg-white/70 text-left transition hover:border-stone-300 hover:bg-white hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-500 dark:border-stone-800 dark:bg-stone-900/50 dark:hover:border-stone-700 dark:hover:bg-stone-900"
		onclick={() => (selectedId = attachment.id)}
	>
		<div
			class="flex aspect-[4/3] items-center justify-center overflow-hidden bg-stone-100/80 dark:bg-stone-950/50"
		>
			{#if image}
				<AttachmentImage
					path={formatAttachmentPath(attachment)}
					alt={attachment.filename}
					version={attachment.hash}
					class="h-full w-full object-cover"
				/>
			{:else}
				<div
					class="grid h-16 w-14 place-items-center rounded-xl border border-stone-200 bg-white text-[11px] font-semibold tracking-wide text-stone-500 shadow-sm dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
				>
					{extensionLabel(attachment.filename)}
				</div>
			{/if}
		</div>
		<div class="flex flex-1 flex-col gap-2 p-3">
			<div class="min-w-0">
				<p
					class="truncate text-sm font-medium text-stone-800 dark:text-stone-100"
					title={attachment.filename}
				>
					{attachment.filename}
				</p>
				<p class="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
					{formatFileSize(attachment.size)}
				</p>
			</div>
			<div class="flex flex-wrap items-center gap-1.5">
				{#if trashOnly}
					<span
						class="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
					>
						Only in Trash
					</span>
				{:else if unreferenced}
					<span
						class="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-500 dark:bg-stone-800 dark:text-stone-400"
					>
						Unreferenced
					</span>
				{:else}
					<span
						class="rounded-full px-2 py-0.5 text-[10px] font-medium {entry.shared
							? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
							: 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'}"
					>
						{entry.shared ? `Shared · used in ${entry.activeNotes.length} notes` : 'Used in 1 note'}
					</span>
				{/if}
				{#if entry.activeNotes.length > 0 && entry.trashedNotes.length > 0}
					<span
						class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950/30 dark:text-amber-300"
					>
						Also in Trash
					</span>
				{/if}
			</div>
		</div>
	</button>
{/snippet}

<svelte:head>
	<title>Attachments · My Notes</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto max-w-[var(--list-max-width)] px-5 py-8 sm:px-8 sm:py-10">
		<div>
			<p class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Library</p>
			<h1 class="mt-1 font-heading text-3xl font-semibold tracking-tight">Attachments</h1>
			<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
				{loading && !hasAny ? 'Loading attachments…' : summary}
			</p>
		</div>

		{#if attachmentsStore.error}
			<p
				class="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300"
				role="alert"
			>
				Unable to load attachments. {attachmentsStore.error}
			</p>
		{/if}

		{#if loading}
			<div
				class="mt-8 rounded-2xl border border-dashed border-stone-200 px-6 py-10 text-sm text-stone-400 dark:border-stone-800"
			>
				Loading attachments…
			</div>
		{:else if !hasAny}
			<div
				class="mt-8 rounded-3xl border border-dashed border-stone-300 bg-white/50 px-6 py-14 text-center dark:border-stone-700 dark:bg-stone-900/40"
			>
				<div
					class="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
				>
					<Paperclip size={20} strokeWidth={1.7} />
				</div>
				<h2 class="mt-4 font-heading text-xl font-semibold">No attachments yet</h2>
				<p class="mx-auto mt-1 max-w-sm text-sm text-stone-500 dark:text-stone-400">
					Images and files attached to your notes will appear here.
				</p>
				<a
					href={resolve('/notes')}
					class="mt-5 inline-flex rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-stone-50 transition hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
				>
					Browse notes
				</a>
			</div>
		{:else}
			<div
				class="mt-6 flex flex-col gap-3 rounded-2xl border border-stone-200/90 bg-white/60 p-3 sm:flex-row sm:flex-wrap sm:items-center dark:border-stone-800 dark:bg-stone-900/40"
			>
				<div class="relative min-w-0 flex-1 sm:min-w-52">
					<Search
						size={15}
						strokeWidth={1.8}
						class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-stone-400"
					/>
					<input
						type="search"
						bind:value={query}
						placeholder="Search attachments, notes…"
						aria-label="Search attachments"
						class="w-full rounded-xl border border-stone-200 bg-white py-2 pr-8 pl-9 text-sm text-stone-700 transition outline-none placeholder:text-stone-400 focus:border-stone-400 focus:ring-2 focus:ring-stone-500/10 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-200 dark:placeholder:text-stone-600"
					/>
					{#if query}
						<button
							type="button"
							class="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
							onclick={() => (query = '')}
							aria-label="Clear search"
						>
							<X size={13} strokeWidth={2} />
						</button>
					{/if}
				</div>

				<div
					class="flex flex-wrap items-center gap-1.5"
					role="group"
					aria-label="Attachment type filter"
				>
					{#each kindOptions as option (option.id)}
						<button
							type="button"
							aria-pressed={kind === option.id}
							class="rounded-full px-2.5 py-1 text-[11px] font-medium transition {kind === option.id
								? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
								: 'border border-stone-200 text-stone-500 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-900'}"
							onclick={() => (kind = option.id)}
						>
							{option.label}
						</button>
					{/each}
				</div>

				<button
					type="button"
					aria-pressed={sharedOnly}
					class="rounded-full border px-2.5 py-1 text-[11px] font-medium transition {sharedOnly
						? 'border-stone-900 bg-stone-900 text-stone-50 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
						: 'border-stone-200 text-stone-500 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-900'}"
					onclick={() => (sharedOnly = !sharedOnly)}
				>
					Shared only
				</button>

				<label class="ml-auto flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
					<span class="sr-only">Sort attachments</span>
					<select
						bind:value={sort}
						class="rounded-xl border border-stone-200 bg-white px-2.5 py-2 text-xs text-stone-600 transition outline-none focus:border-stone-400 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-300"
					>
						<option value="recent">Recently updated</option>
						<option value="oldest">Oldest</option>
						<option value="name">Name A–Z</option>
						<option value="used">Most used</option>
					</select>
				</label>
			</div>

			{#if !hasMatches}
				<div
					class="mt-8 rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700"
				>
					<h2 class="font-heading text-lg font-semibold">No attachments match these filters</h2>
					<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">
						Try a different search, or clear the filters to see everything.
					</p>
					{#if filtersActive}
						<button
							type="button"
							class="mt-4 rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
							onclick={clearFilters}
						>
							Clear filters
						</button>
					{/if}
				</div>
			{:else}
				{#if activeEntries.length > 0}
					<section class="mt-8" aria-labelledby="attachments-in-notes">
						<div class="flex items-baseline justify-between gap-3">
							<h2
								id="attachments-in-notes"
								class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase dark:text-stone-500"
							>
								In notes
							</h2>
							<span class="text-[11px] text-stone-400 dark:text-stone-500">
								{activeEntries.length}
								{activeEntries.length === 1 ? 'attachment' : 'attachments'}
							</span>
						</div>
						<div class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
							{#each activeEntries as entry (entry.attachment.id)}
								{@render attachmentCard(entry)}
							{/each}
						</div>
					</section>
				{/if}

				{#if inactiveEntries.length > 0}
					<section class="mt-10" aria-labelledby="attachments-not-in-active-notes">
						<div class="flex items-baseline justify-between gap-3">
							<h2
								id="attachments-not-in-active-notes"
								class="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase dark:text-stone-500"
							>
								Not in active notes
							</h2>
							<span class="text-[11px] text-stone-400 dark:text-stone-500">
								{inactiveEntries.length}
								{inactiveEntries.length === 1 ? 'attachment' : 'attachments'}
							</span>
						</div>
						<div class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
							{#each inactiveEntries as entry (entry.attachment.id)}
								{@render attachmentCard(entry)}
							{/each}
						</div>
					</section>
				{/if}

				{#if missingEntries.length > 0}
					<section class="mt-10" aria-labelledby="attachments-missing">
						<div class="flex items-baseline justify-between gap-3">
							<h2
								id="attachments-missing"
								class="text-[11px] font-semibold tracking-[0.16em] text-amber-600 uppercase dark:text-amber-400"
							>
								Missing references
							</h2>
							<span class="text-[11px] text-stone-400 dark:text-stone-500">
								{missingEntries.length}
								{missingEntries.length === 1 ? 'reference' : 'references'}
							</span>
						</div>
						<ul class="mt-3 space-y-2">
							{#each missingEntries as entry (entry.id)}
								<li
									class="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-4 dark:border-amber-900/50 dark:bg-amber-950/20"
								>
									<div class="flex min-w-0 items-start gap-3">
										<div
											class="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
										>
											<TriangleAlert size={16} strokeWidth={1.8} />
										</div>
										<div class="min-w-0">
											<p class="truncate font-heading text-sm font-semibold">{entry.filename}</p>
											<p
												class="mt-0.5 truncate font-mono text-[11px] text-stone-400 dark:text-stone-500"
											>
												{entry.paths[0]}
											</p>
											{#if entry.paths.length > 1}
												<p class="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
													Referenced with {entry.paths.length} path spellings
												</p>
											{/if}
										</div>
									</div>
									<div class="mt-3 flex flex-wrap gap-1.5">
										{#each entry.notes as note (note.id ?? `${note.kind}-${note.slug ?? note.journalDate}`)}
											{@const Icon = note.kind === 'journal' ? CalendarDays : FileText}
											<a
												href={noteHref(note)}
												class="inline-flex max-w-full items-center gap-1.5 rounded-full border border-stone-200 bg-white/70 px-2.5 py-1 text-[11px] text-stone-600 transition hover:border-stone-300 hover:bg-white dark:border-stone-800 dark:bg-stone-900/60 dark:text-stone-300 dark:hover:border-stone-700"
											>
												<Icon size={12} strokeWidth={1.8} class="shrink-0 text-stone-400" />
												<span class="truncate">{noteTitle(note, library.syntaxFor(note))}</span>
											</a>
										{/each}
									</div>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			{/if}
		{/if}
	</div>
</div>

{#if selectedEntry}
	<AttachmentDetailDialog
		entry={selectedEntry}
		onclose={() => (selectedId = null)}
		oneditwhiteboard={(id: string) => (editingWhiteboardId = id)}
	/>
{/if}

{#if editingWhiteboardId}
	<WhiteboardDialog
		mode="existing"
		attachmentId={editingWhiteboardId}
		onclose={() => (editingWhiteboardId = null)}
	/>
{/if}
