<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { formatDistanceToNow } from 'date-fns';
	import {
		CalendarDays,
		Check,
		Copy,
		Download,
		ExternalLink,
		FileText,
		Loader2,
		Pencil,
		RefreshCw,
		Trash2,
		X
	} from '@lucide/svelte';
	import AttachmentImage from '#lib/components/AttachmentImage.svelte';
	import { attachmentMarkdownLink, formatAttachmentPath } from '#lib/attachments/reference';
	import {
		deleteUnreferencedAttachment,
		formatFileSize,
		hashBlob,
		replaceAttachmentContent,
		resolveAttachmentUrl,
		sanitizeFilename
	} from '#lib/db/attachments';
	import { getWhiteboard } from '#lib/db/whiteboards';
	import { library } from '#lib/stores/library.svelte';
	import { showNotice } from '#lib/stores/notice.svelte';
	import {
		isAttachmentImage,
		isUnreferenced,
		type AttachmentEntry
	} from '#lib/utils/attachmentSelectors';
	import { canOpenAttachmentMime, normalizeAttachmentMime } from '#lib/utils/attachmentTypes';
	import { downloadBlob } from '#lib/utils/download';
	import { focusTrap } from '#lib/utils/focusTrap';
	import { noteHref, noteTitle } from '#lib/utils/noteSummary';

	interface Props {
		entry: AttachmentEntry;
		onclose: () => void;
		oneditwhiteboard?: (attachmentId: string) => void;
	}

	let { entry, onclose, oneditwhiteboard }: Props = $props();

	interface PendingReplacement {
		file: File;
		filename: string;
		mime: string;
		size: number;
	}

	let previewUrl = $state<string | undefined>(undefined);
	let error = $state('');
	let copied = $state(false);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;
	let fileInput = $state<HTMLInputElement | undefined>(undefined);
	let pendingReplace = $state<PendingReplacement | null>(null);
	let confirmDelete = $state(false);
	let dragging = $state(false);
	let busy = $state<'replace' | 'delete' | null>(null);
	let hasWhiteboard = $state(false);

	const attachment = $derived(entry.attachment);
	const image = $derived(isAttachmentImage(attachment));
	const unreferenced = $derived(isUnreferenced(entry));
	const canOpen = $derived(canOpenAttachmentMime(attachment.mime));
	const referencedNotes = $derived([
		...entry.activeNotes.map((note) => ({ note, trashed: false })),
		...entry.trashedNotes.map((note) => ({ note, trashed: true }))
	]);
	const totalUsed = $derived(referencedNotes.length);
	const usageDescription = $derived(
		totalUsed === 0
			? 'This attachment is not used by any Note.'
			: `Updates this attachment in ${totalUsed} ${totalUsed === 1 ? 'note' : 'notes'}${entry.trashedNotes.length > 0 ? ' (including Trash)' : ''}.`
	);

	$effect(() => {
		const id = attachment.id;
		const hash = attachment.hash;
		let cancelled = false;

		void hash;
		void getWhiteboard(id)
			.then((record) => {
				if (!cancelled) hasWhiteboard = Boolean(record);
			})
			.catch(() => {
				if (!cancelled) hasWhiteboard = false;
			});

		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		const path = formatAttachmentPath(attachment);
		const hash = attachment.hash;
		let cancelled = false;

		void hash;
		previewUrl = undefined;
		void resolveAttachmentUrl(path)
			.then((url) => {
				if (!cancelled) previewUrl = url;
			})
			.catch(() => {
				if (!cancelled) previewUrl = undefined;
			});

		return () => {
			cancelled = true;
		};
	});

	onDestroy(() => {
		if (copyTimer) clearTimeout(copyTimer);
	});

	function extensionLabel(filename: string): string {
		return filename.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE';
	}

	async function copyLink() {
		error = '';
		try {
			await navigator.clipboard.writeText(attachmentMarkdownLink(attachment));
			copied = true;
			if (copyTimer) clearTimeout(copyTimer);
			copyTimer = setTimeout(() => {
				copied = false;
			}, 2000);
		} catch {
			error = 'Could not copy the Markdown link.';
		}
	}

	function handleDownload() {
		downloadBlob(attachment.blob, attachment.filename);
	}

	function openPicker() {
		if (busy) return;
		error = '';
		if (fileInput) {
			fileInput.value = '';
			fileInput.click();
		}
	}

	async function chooseFile(file: File | null | undefined) {
		if (!file || busy) return;
		error = '';

		try {
			const hash = await hashBlob(file);
			if (hash === attachment.hash) {
				pendingReplace = null;
				confirmDelete = false;
				error = 'This file is identical to the current attachment.';
				return;
			}

			const filename = sanitizeFilename(file.name || attachment.filename);
			pendingReplace = {
				file,
				filename,
				mime: normalizeAttachmentMime(file.type, filename),
				size: file.size
			};
			confirmDelete = false;
			await tick();
		} catch {
			error = 'Could not read that file.';
		}
	}

	function handleFileChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		void chooseFile(file);
	}

	function handleDragOver(event: DragEvent) {
		if (busy) return;
		if (!event.dataTransfer?.types.includes('Files')) return;
		event.preventDefault();
		dragging = true;
	}

	function handleDragLeave(event: DragEvent) {
		const related = event.relatedTarget;
		if (
			related instanceof Node &&
			event.currentTarget instanceof Node &&
			event.currentTarget.contains(related)
		) {
			return;
		}
		dragging = false;
	}

	function handleDrop(event: DragEvent) {
		event.preventDefault();
		dragging = false;
		void chooseFile(event.dataTransfer?.files?.[0]);
	}

	function handlePaste(event: ClipboardEvent) {
		if (busy) return;
		const items = [...(event.clipboardData?.items ?? [])];
		const item = items.find((candidate) => candidate.kind === 'file');
		const file = item?.getAsFile();
		if (!file) return;
		event.preventDefault();
		void chooseFile(file);
	}

	function cancelReplace() {
		if (busy) return;
		pendingReplace = null;
		error = '';
	}

	async function confirmReplacement() {
		if (!pendingReplace || busy) return;
		const pending = pendingReplace;
		busy = 'replace';
		error = '';

		try {
			const result = await replaceAttachmentContent(attachment.id, pending.file, pending.filename);
			pendingReplace = null;
			if (result.sameContent) {
				showNotice('Nothing changed — this attachment already has that content');
				return;
			}

			showNotice(
				result.changedNotes > 0
					? `Replaced attachment “${result.attachment.filename}” · ${result.changedNotes} ${result.changedNotes === 1 ? 'note' : 'notes'} updated`
					: `Replaced attachment “${result.attachment.filename}”`
			);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			busy = null;
		}
	}

	function askDelete() {
		if (busy) return;
		error = '';
		confirmDelete = true;
		pendingReplace = null;
	}

	function cancelDelete() {
		if (busy) return;
		confirmDelete = false;
		error = '';
	}

	async function confirmDeletion() {
		if (busy) return;
		busy = 'delete';
		error = '';

		try {
			const deleted = await deleteUnreferencedAttachment(attachment.id);
			confirmDelete = false;
			showNotice(
				deleted
					? `Deleted unused attachment “${deleted.filename}”`
					: 'This attachment was already removed'
			);
			onclose();
		} catch (cause) {
			confirmDelete = false;
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			busy = null;
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || busy) return;
		event.preventDefault();
		if (pendingReplace) {
			cancelReplace();
			return;
		}
		if (confirmDelete) {
			cancelDelete();
			return;
		}
		onclose();
	}
</script>

<svelte:window onkeydown={handleKeydown} onpaste={handlePaste} />

<div
	class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-stone-950/30 p-4 backdrop-blur-sm"
	role="presentation"
	onclick={(event) => {
		if (event.target === event.currentTarget && !busy) onclose();
	}}
	ondragover={handleDragOver}
	ondragleave={handleDragLeave}
	ondrop={handleDrop}
>
	<div
		class="relative max-h-[calc(100dvh-2rem)] w-full max-w-5xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6 dark:border-stone-800 dark:bg-stone-900"
		role="dialog"
		aria-modal="true"
		aria-labelledby="attachment-detail-title"
		use:focusTrap
	>
		{#if dragging}
			<div
				class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-stone-400 bg-stone-50/90 text-sm font-medium text-stone-700 dark:border-stone-500 dark:bg-stone-900/90 dark:text-stone-200"
			>
				Drop to replace attachment
			</div>
		{/if}

		<div class="flex items-start justify-between gap-4">
			<div class="min-w-0">
				<h2
					id="attachment-detail-title"
					class="font-heading text-xl font-semibold tracking-tight break-all"
				>
					{attachment.filename}
				</h2>
				<p class="mt-0.5 text-xs text-stone-400 dark:text-stone-500">Attachment</p>
			</div>
			<button
				type="button"
				class="shrink-0 rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 disabled:opacity-40 dark:hover:bg-stone-800 dark:hover:text-stone-200"
				onclick={onclose}
				disabled={busy !== null}
				aria-label="Close"
			>
				<X size={18} strokeWidth={1.75} />
			</button>
		</div>

		{#if error}
			<p
				class="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
				role="alert"
			>
				{error}
			</p>
		{/if}

		<div class="mt-5 grid gap-5 sm:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
			<div class="space-y-3">
				<div
					class="flex min-h-48 items-center justify-center overflow-hidden rounded-xl border border-stone-200 bg-stone-100/70 p-3 dark:border-stone-800 dark:bg-stone-950/60"
				>
					{#if image}
						<AttachmentImage
							path={formatAttachmentPath(attachment)}
							alt={attachment.filename}
							version={attachment.hash}
							loading="eager"
							class="max-h-[28rem] w-auto max-w-full object-contain"
						/>
					{:else}
						<div
							class="grid h-20 w-16 place-items-center rounded-xl border border-stone-200 bg-white text-xs font-semibold tracking-wide text-stone-500 shadow-sm dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
						>
							{extensionLabel(attachment.filename)}
						</div>
					{/if}
				</div>

				<dl class="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
					<div>
						<dt class="text-stone-400 dark:text-stone-500">Type</dt>
						<dd class="mt-0.5 truncate text-stone-700 dark:text-stone-300" title={attachment.mime}>
							{attachment.mime}
						</dd>
					</div>
					<div>
						<dt class="text-stone-400 dark:text-stone-500">Size</dt>
						<dd class="mt-0.5 text-stone-700 dark:text-stone-300">
							{formatFileSize(attachment.size)}
						</dd>
					</div>
					<div>
						<dt class="text-stone-400 dark:text-stone-500">Added</dt>
						<dd class="mt-0.5 text-stone-700 dark:text-stone-300">
							<time datetime={attachment.createdAt.toISOString()}>
								{formatDistanceToNow(attachment.createdAt, { addSuffix: true })}
							</time>
						</dd>
					</div>
					{#if attachment.updatedAt}
						<div>
							<dt class="text-stone-400 dark:text-stone-500">Updated</dt>
							<dd class="mt-0.5 text-stone-700 dark:text-stone-300">
								<time datetime={attachment.updatedAt.toISOString()}>
									{formatDistanceToNow(attachment.updatedAt, { addSuffix: true })}
								</time>
							</dd>
						</div>
					{/if}
				</dl>
			</div>

			<div class="space-y-4">
				{#if pendingReplace}
					<div
						class="rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-stone-700 dark:bg-stone-950/50"
					>
						<h3 class="text-sm font-semibold">Replace attachment?</h3>
						<dl class="mt-3 space-y-2 text-xs">
							<div class="flex gap-2">
								<dt class="w-14 shrink-0 text-stone-400 dark:text-stone-500">Current</dt>
								<dd class="min-w-0 break-all text-stone-600 dark:text-stone-300">
									{attachment.filename} · {formatFileSize(attachment.size)} · {attachment.mime}
								</dd>
							</div>
							<div class="flex gap-2">
								<dt class="w-14 shrink-0 text-stone-400 dark:text-stone-500">New</dt>
								<dd class="min-w-0 font-medium break-all text-stone-700 dark:text-stone-200">
									{pendingReplace.filename} · {formatFileSize(pendingReplace.size)} ·
									{pendingReplace.mime}
								</dd>
							</div>
						</dl>
						{#if hasWhiteboard}
							<p
								class="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
							>
								Replacing this image permanently removes its editable Whiteboard Source.
							</p>
						{/if}
						<p class="mt-2 text-xs text-stone-500 dark:text-stone-400">{usageDescription}</p>
						<div class="mt-3 flex justify-end gap-2">
							<button
								type="button"
								class="rounded-lg px-3 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-100 disabled:opacity-50 dark:text-stone-300 dark:hover:bg-stone-800"
								onclick={cancelReplace}
								disabled={busy !== null}
							>
								Cancel
							</button>
							<button
								type="button"
								class="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-stone-50 transition hover:bg-stone-700 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
								onclick={() => void confirmReplacement()}
								disabled={busy !== null}
							>
								{#if busy === 'replace'}
									<Loader2 class="animate-spin" size={13} strokeWidth={2} />
								{/if}
								Replace attachment
							</button>
						</div>
					</div>
				{:else if confirmDelete}
					<div
						class="rounded-xl border border-red-200 bg-red-50/70 p-3 dark:border-red-900/70 dark:bg-red-950/30"
					>
						<h3 class="text-sm font-semibold text-red-800 dark:text-red-200">Delete attachment?</h3>
						<p class="mt-1 text-xs text-red-700 dark:text-red-300">
							Permanently delete “{attachment.filename}”? It isn't used by any Note. This cannot be
							undone.
						</p>
						<div class="mt-3 flex justify-end gap-2">
							<button
								type="button"
								class="rounded-lg px-3 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-100 disabled:opacity-50 dark:text-stone-300 dark:hover:bg-stone-800"
								onclick={cancelDelete}
								disabled={busy !== null}
							>
								Cancel
							</button>
							<button
								type="button"
								class="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
								onclick={() => void confirmDeletion()}
								disabled={busy !== null}
							>
								{#if busy === 'delete'}
									<Loader2 class="animate-spin" size={13} strokeWidth={2} />
								{/if}
								Delete attachment
							</button>
						</div>
					</div>
				{:else}
					<div class="grid grid-cols-2 gap-2">
						{#if hasWhiteboard && oneditwhiteboard}
							<button
								type="button"
								class="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
								onclick={() => oneditwhiteboard?.(attachment.id)}
							>
								<Pencil size={15} strokeWidth={1.8} />
								Edit whiteboard
							</button>
						{/if}
						<button
							type="button"
							class="inline-flex items-center justify-center gap-2 rounded-xl bg-stone-900 px-3 py-2.5 text-sm font-medium text-stone-50 transition hover:bg-stone-700 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
							onclick={() => void copyLink()}
						>
							{#if copied}
								<Check size={15} strokeWidth={2} />
								Copied
							{:else}
								<Copy size={15} strokeWidth={1.8} />
								Copy link
							{/if}
						</button>
						<button
							type="button"
							class="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
							onclick={openPicker}
						>
							<RefreshCw size={15} strokeWidth={1.8} />
							Replace attachment
						</button>

						{#if canOpen}
							<button
								type="button"
								disabled={!previewUrl}
								class="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
								onclick={() => {
									if (previewUrl) window.open(previewUrl, '_blank', 'noopener,noreferrer');
								}}
							>
								<ExternalLink size={15} strokeWidth={1.8} />
								Open
							</button>
						{/if}
						<button
							type="button"
							class="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 {canOpen
								? ''
								: 'col-span-2'}"
							onclick={handleDownload}
						>
							<Download size={15} strokeWidth={1.8} />
							Download
						</button>

						{#if unreferenced}
							<button
								type="button"
								class="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-3 py-2.5 text-sm font-medium text-red-700 transition hover:bg-red-50 dark:border-red-900/70 dark:text-red-300 dark:hover:bg-red-950/40"
								onclick={askDelete}
							>
								<Trash2 size={15} strokeWidth={1.8} />
								Delete attachment
							</button>
						{/if}
					</div>
					<p class="text-[11px] leading-relaxed text-stone-400 dark:text-stone-500">
						You can also drop a file onto this dialog or paste one from the clipboard to replace the
						attachment.
					</p>
				{/if}

				<div>
					<h3
						class="text-[11px] font-semibold tracking-[0.14em] text-stone-400 uppercase dark:text-stone-500"
					>
						Used in {totalUsed}
						{totalUsed === 1 ? 'note' : 'notes'}
					</h3>
					{#if totalUsed === 0}
						<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">
							No note references this attachment.
						</p>
					{:else}
						<ul class="mt-2 space-y-1">
							{#each referencedNotes as { note, trashed } (note.id ?? `${note.kind}-${note.slug ?? note.journalDate}`)}
								{@const Icon = note.kind === 'journal' ? CalendarDays : FileText}
								<li>
									<a
										href={noteHref(note)}
										onclick={onclose}
										class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-stone-700 transition hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
									>
										<Icon size={14} strokeWidth={1.8} class="shrink-0 text-stone-400" />
										<span class="min-w-0 flex-1 truncate">
											{noteTitle(note, library.syntaxFor(note))}
										</span>
										{#if trashed}
											<span
												class="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500 dark:bg-stone-800 dark:text-stone-400"
											>
												In Trash
											</span>
										{/if}
									</a>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</div>
		</div>

		<input
			bind:this={fileInput}
			type="file"
			class="sr-only"
			aria-hidden="true"
			tabindex="-1"
			onchange={handleFileChange}
		/>
	</div>
</div>
