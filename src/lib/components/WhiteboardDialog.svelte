<script lang="ts">
	import { Loader2, X } from '@lucide/svelte';
	import { onMount, tick, untrack } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { refreshAttachmentRenders } from '#lib/attachments/render';
	import {
		getAttachmentByPath,
		replaceAttachmentContent,
		saveWhiteboardAttachment,
		attachmentPath
	} from '#lib/db/attachments';
	import { deleteWhiteboardSource, getWhiteboard, saveWhiteboardSource } from '#lib/db/whiteboards';
	import { focusTrap } from '#lib/utils/focusTrap';
	import {
		currentWhiteboardTheme,
		createEmptySource,
		parseWhiteboardSource,
		type WhiteboardSource,
		type WhiteboardTheme
	} from '#lib/whiteboards';
	import WhiteboardEditor from './WhiteboardEditor.svelte';

	interface Props {
		mode: 'new' | 'existing';
		attachmentId?: string;
		/** Title of the Note the dialog was opened from, when available. */
		title?: string;
		onclose: () => void;
		oninsert?: (path: string) => void;
		onremove?: (attachmentId: string) => void;
	}

	interface EditorHandle {
		getSource(): WhiteboardSource;
		hasContent(): boolean;
		exportPreview(): Promise<Blob | null>;
		focus(): void;
	}

	let { mode, attachmentId: existingId, title, onclose, oninsert, onremove }: Props = $props();
	const heading = $derived(title ? `Whiteboard - ${title}` : 'Whiteboard');

	const attachmentId = untrack(() => existingId ?? crypto.randomUUID());

	let editor = $state<EditorHandle | undefined>(undefined);
	let editorSource = $state<WhiteboardSource | undefined>(undefined);
	let editorTheme = $state<WhiteboardTheme>('light');
	let phase = $state<'loading' | 'ready' | 'error'>('loading');
	let error = $state('');
	let saving = $state(false);
	let dirty = $state(false);
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let existingFilename = 'whiteboard.png';
	let destroyed = false;
	let visibilityHandler: (() => void) | undefined;
	let pageHideHandler: (() => void) | undefined;

	async function initialize() {
		try {
			let source: WhiteboardSource;

			if (mode === 'existing') {
				const record = await getWhiteboard(attachmentId);
				if (!record) throw new Error('This Whiteboard Source is no longer stored.');
				source = parseWhiteboardSource(record.source);

				const attachment = await getAttachmentByPath(`attachments/${attachmentId}/whiteboard.png`);
				if (!attachment) throw new Error('This Whiteboard preview is missing.');

				existingFilename = attachment.filename;
			} else {
				source = createEmptySource();
			}

			if (destroyed) return;
			editorSource = source;
			editorTheme = currentWhiteboardTheme();
			phase = 'ready';
			await tick();
			if (destroyed) return;
			editor?.focus();
		} catch (cause) {
			phase = 'error';
			error = cause instanceof Error ? cause.message : String(cause);
		}
	}

	function scheduleSourceSave() {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => {
			saveTimer = undefined;
			void persistSource().catch((cause) => {
				error = cause instanceof Error ? cause.message : String(cause);
			});
		}, 500);
	}

	async function persistSource() {
		if (!editor) return;
		await saveWhiteboardSource(attachmentId, editor.getSource());
	}

	function flushSourceQuietly() {
		if (!dirty || !editor) return;
		clearTimeout(saveTimer);
		saveTimer = undefined;
		void saveWhiteboardSource(attachmentId, editor.getSource()).catch((cause) => {
			console.error('Unable to save the Whiteboard Source', cause);
		});
	}

	async function requestClose() {
		if (saving || phase === 'loading') return;
		if (phase === 'error') {
			onclose();
			return;
		}

		saving = true;
		error = '';

		try {
			clearTimeout(saveTimer);
			saveTimer = undefined;

			if (!editor) {
				onclose();
				return;
			}

			if (!dirty) {
				onclose();
				return;
			}

			if (!editor.hasContent()) {
				await deleteWhiteboardSource(attachmentId);
				if (mode === 'existing') onremove?.(attachmentId);
				onclose();
				return;
			}

			const source = editor.getSource();
			const blob = await editor.exportPreview();
			if (!blob) {
				error = 'Add at least one element before closing this Whiteboard.';
				return;
			}

			await saveWhiteboardSource(attachmentId, source);

			if (mode === 'new') {
				const attachment = await saveWhiteboardAttachment(attachmentId, blob, 'whiteboard.png');
				refreshAttachmentRenders(attachment.id);
				oninsert?.(attachmentPath(attachment));
			} else {
				await replaceAttachmentContent(attachmentId, blob, existingFilename, {
					keepWhiteboardSource: true
				});
				refreshAttachmentRenders(attachmentId);
			}

			onclose();
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			saving = false;
		}
	}

	beforeNavigate(() => {
		flushSourceQuietly();
	});

	onMount(() => {
		void initialize();

		visibilityHandler = () => {
			if (document.visibilityState === 'hidden') flushSourceQuietly();
		};
		pageHideHandler = () => flushSourceQuietly();
		document.addEventListener('visibilitychange', visibilityHandler);
		window.addEventListener('pagehide', pageHideHandler);

		return () => {
			destroyed = true;
			clearTimeout(saveTimer);
			if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler);
			if (pageHideHandler) window.removeEventListener('pagehide', pageHideHandler);
		};
	});
</script>

<div
	class="fixed inset-0 z-[60] flex flex-col bg-stone-100 dark:bg-stone-950"
	role="dialog"
	aria-modal="true"
	aria-label="Whiteboard"
	use:focusTrap
>
	<header
		class="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200/80 bg-white/80 px-4 py-2.5 backdrop-blur dark:border-stone-800/80 dark:bg-stone-950/80"
	>
		<div class="min-w-0">
			<h2 class="truncate font-heading text-base font-semibold tracking-tight">{heading}</h2>
		</div>
		<div class="flex shrink-0 items-center gap-2 text-[11px] text-stone-500 dark:text-stone-400">
			{#if saving}
				<span class="inline-flex items-center gap-1.5">
					<Loader2 class="animate-spin" size={13} strokeWidth={2} />
					Saving…
				</span>
			{/if}
			<button
				type="button"
				class="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 disabled:opacity-40 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
				onclick={() => void requestClose()}
				disabled={saving || phase === 'loading'}
				aria-label="Close whiteboard"
				title="Close whiteboard"
			>
				<X size={18} strokeWidth={1.8} />
			</button>
		</div>
	</header>

	{#if error && phase !== 'error'}
		<p
			class="mx-4 mt-3 shrink-0 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
			role="alert"
		>
			{error}
		</p>
	{/if}

	<div class="relative min-h-0 flex-1">
		{#if phase === 'ready' && editorSource}
			<WhiteboardEditor
				bind:this={editor}
				source={editorSource}
				theme={editorTheme}
				onchange={() => {
					dirty = true;
					scheduleSourceSave();
				}}
			/>
		{/if}
		{#if phase === 'loading'}
			<div
				class="absolute inset-0 grid place-items-center text-sm text-stone-500 dark:text-stone-400"
			>
				<span class="inline-flex items-center gap-2">
					<Loader2 class="animate-spin" size={16} strokeWidth={2} />
					Loading whiteboard…
				</span>
			</div>
		{/if}
		{#if phase === 'error'}
			<div class="absolute inset-0 grid place-items-center bg-stone-100 px-6 dark:bg-stone-950">
				<div class="max-w-sm text-center">
					<h3 class="font-heading text-lg font-semibold">Unable to open this Whiteboard</h3>
					<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">{error}</p>
					<button
						type="button"
						class="mt-4 rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
						onclick={onclose}
					>
						Close
					</button>
				</div>
			</div>
		{/if}
	</div>
</div>
