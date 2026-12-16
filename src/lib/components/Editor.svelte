<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { EditorState } from '@codemirror/state';
	import { EditorView, placeholder as cmPlaceholder } from '@codemirror/view';
	import WhiteboardDialog from '#lib/components/WhiteboardDialog.svelte';
	import { attachmentPath, saveAttachment } from '#lib/db/attachments';
	import { attachmentId } from '#lib/attachments/path';
	import { extensions } from '#lib/editor/extensions';
	import { theme } from '#lib/editor/extensions/wysiwygMarkdown/theme';
	import {
		insertAttachment,
		readNote,
		replaceAttachmentPath,
		setTaskDueDate
	} from '#lib/noteSyntax';
	import { minimalChange } from '#lib/noteSyntax/changes';
	import { isInlineImageMime } from '#lib/utils/attachmentTypes';
	import { focusTrap } from '#lib/utils/focusTrap';

	interface Props {
		content: string;
		autofocus?: boolean;
		/** Viewport coordinates of the click that opened the editor, used to place the caret. */
		caretPoint?: { x: number; y: number } | null;
		startAtBody?: boolean;
		autoHeight?: boolean;
		placeholder?: string;
		onchange?: (value: string) => void;
		oncommit?: (value: string) => void;
		onblur?: () => void;
	}

	let {
		content,
		autofocus = false,
		caretPoint = null,
		startAtBody = false,
		autoHeight = false,
		placeholder = 'Start writing…',
		onchange,
		oncommit,
		onblur
	}: Props = $props();

	let host: HTMLDivElement;
	let fileInput: HTMLInputElement;
	let view: EditorView | undefined;
	let focusFrame: number | undefined;
	let attachHandler: ((event: Event) => void) | undefined;
	let dueHandler: ((event: Event) => void) | undefined;
	let repairHandler: ((event: Event) => void) | undefined;
	let whiteboardHandler: ((event: Event) => void) | undefined;
	let openWhiteboardHandler: ((event: Event) => void) | undefined;
	let pendingRepairPath: string | null = null;

	let whiteboardState = $state<
		{ mode: 'new'; at: number } | { mode: 'existing'; attachmentId: string } | null
	>(null);
	let dueRange = $state<{ from: number; to: number } | null>(null);
	let dueDate = $state('');
	let dueInput = $state<HTMLInputElement | undefined>(undefined);

	async function insertFiles(files: File[], position?: number) {
		if (!view || files.length === 0) return;
		let at = Math.min(position ?? view.state.selection.main.head, view.state.doc.length);

		for (const file of files) {
			const attachment = await saveAttachment(file, file.name || 'attachment');
			const path = attachmentPath(attachment);
			const image = isInlineImageMime(attachment.mime);
			const label = image
				? attachment.filename.replace(/\.[^.]+$/, '') || attachment.filename
				: attachment.filename;

			if (!view) return;
			at = Math.min(at, view.state.doc.length);
			const result = insertAttachment(view.state.doc.toString(), at, {
				path,
				kind: image ? 'image' : 'file',
				label
			});
			const inserted = result.changes[0]?.insert ?? '';

			view.dispatch({
				changes: result.changes,
				selection: { anchor: at + inserted.length }
			});
			at += inserted.length;
		}

		if (!view) return;
		view.focus();
	}

	function handleFileInput(event: Event) {
		const input = event.target as HTMLInputElement;
		const files = [...(input.files ?? [])];
		input.value = '';

		if (pendingRepairPath) {
			const path = pendingRepairPath;
			pendingRepairPath = null;
			const file = files[0];
			if (file) void repairAttachment(path, file);
			return;
		}

		void insertFiles(files);
	}

	async function repairAttachment(path: string, file: File) {
		if (!view) return;

		try {
			const attachment = await saveAttachment(file, file.name || 'attachment');
			const result = replaceAttachmentPath(
				view.state.doc.toString(),
				path,
				attachmentPath(attachment)
			);
			if (result.changes.length === 0) return;

			view.dispatch({ changes: result.changes });
			view.focus();
		} catch (error) {
			console.error('Unable to replace the attachment', error);
		}
	}

	function openFilePicker(accept = '*/*', repairPath: string | null = null) {
		pendingRepairPath = repairPath;
		if (!fileInput) return;
		fileInput.accept = accept;
		fileInput.value = '';
		fileInput.click();
	}

	export function pickFiles(accept = '*/*') {
		openFilePicker(accept);
	}

	function insertWhiteboard(path: string, at: number) {
		if (!view) return;
		const result = insertAttachment(view.state.doc.toString(), at, {
			path,
			kind: 'image',
			label: 'Whiteboard'
		});
		const inserted = result.changes[0]?.insert ?? '';
		const anchor = Math.min(at + inserted.length, view.state.doc.length);
		view.dispatch({ changes: result.changes, selection: { anchor } });
		view.focus();
	}

	function openDuePicker(range: { from: number; to: number }) {
		dueRange = range;
		dueDate = '';
		void tick().then(() => dueInput?.focus());
	}

	function closeDuePicker(removeTrigger = false) {
		if (removeTrigger && view && dueRange) {
			view.dispatch({
				changes: { from: dueRange.from, to: dueRange.to, insert: '' },
				selection: { anchor: dueRange.from }
			});
			view.focus();
		}

		dueRange = null;
		dueDate = '';
	}

	function applyDueDate() {
		if (!view || !dueRange || !dueDate) return;

		const range = dueRange;
		const current = view.state.doc.toString();
		const line = view.state.doc.lineAt(range.from).number - 1;
		const task = readNote(current).tasks.find((candidate) => candidate.line === line);
		const token = `@due(${dueDate})`;
		let next = `${current.slice(0, range.from)}${token}${current.slice(range.to)}`;

		if (task) {
			const withoutTrigger = current.slice(0, range.from) + current.slice(range.to);
			const result = setTaskDueDate(withoutTrigger, task.index, dueDate);
			if (result.changes.length > 0) next = result.markdown;
		}

		const change = minimalChange(current, next);
		view.dispatch({
			changes: change,
			selection: { anchor: change.from + change.insert.length }
		});
		dueRange = null;
		dueDate = '';
		view.focus();
	}

	onMount(() => {
		const root = document.documentElement;
		const setModifier = () => root.setAttribute('data-modifier-key', '');
		const clearModifier = () => root.removeAttribute('data-modifier-key');
		const update = (event: KeyboardEvent) => {
			if (event.key === 'Meta' || event.key === 'Control') {
				if (event.type === 'keyup') clearModifier();
				else setModifier();
				return;
			}

			if (event.metaKey || event.ctrlKey) setModifier();
			else clearModifier();
		};

		window.addEventListener('keydown', update);
		window.addEventListener('keyup', update);
		window.addEventListener('blur', clearModifier);

		return () => {
			window.removeEventListener('keydown', update);
			window.removeEventListener('keyup', update);
			window.removeEventListener('blur', clearModifier);
			clearModifier();
		};
	});

	onMount(() => {
		view = new EditorView({
			parent: host,
			state: EditorState.create({
				doc: content,
				extensions: [
					...extensions,
					theme,
					cmPlaceholder(placeholder),
					EditorView.lineWrapping,
					EditorView.contentAttributes.of({ spellcheck: 'true' }),
					EditorView.theme(
						autoHeight
							? {
									'&': { height: 'auto', minHeight: 'auto' },
									'.cm-scroller': { overflow: 'visible', minHeight: 'auto' },
									'.cm-content': { paddingBottom: '1.5rem', minHeight: 'auto' }
								}
							: {
									'&': { height: '100%' },
									'.cm-scroller': { overflow: 'auto' }
								}
					),
					EditorView.updateListener.of((update) => {
						if (update.docChanged) onchange?.(update.state.doc.toString());

						if (oncommit && update.selectionSet) {
							const previousLine = update.startState.doc.lineAt(
								update.startState.selection.main.head
							).number;
							const nextLine = update.state.doc.lineAt(update.state.selection.main.head).number;
							if (previousLine === 1 && nextLine !== 1) {
								oncommit(update.state.doc.toString());
							}
						}
					}),
					EditorView.domEventHandlers({
						paste: (event, editorView) => {
							const files = [...(event.clipboardData?.files ?? [])];
							if (files.length === 0) return false;
							event.preventDefault();
							void insertFiles(files, editorView.state.selection.main.head);
							return true;
						},
						drop: (event, editorView) => {
							const files = [...(event.dataTransfer?.files ?? [])];
							if (files.length === 0) return false;
							event.preventDefault();
							const position =
								editorView.posAtCoords({ x: event.clientX, y: event.clientY }) ??
								editorView.state.selection.main.head;
							void insertFiles(files, position);
							return true;
						},
						dragover: (event) => {
							if (!event.dataTransfer?.types.includes('Files')) return false;
							event.preventDefault();
							return true;
						},
						blur: (_event, editorView) => {
							oncommit?.(editorView.state.doc.toString());
							onblur?.();
							return false;
						}
					})
				]
			})
		});

		if (autofocus) {
			view.focus();

			if (caretPoint) {
				const point = caretPoint;
				focusFrame = requestAnimationFrame(() => {
					if (!view) return;
					const position = view.posAtCoords({ x: point.x, y: point.y });
					view.dispatch({
						selection: { anchor: position ?? view.state.doc.length }
					});
				});
			} else {
				view.dispatch({
					selection: { anchor: view.state.doc.length }
				});
			}
		} else if (startAtBody) {
			const firstLineEnd = content.indexOf('\n');
			let position = firstLineEnd === -1 ? content.length : firstLineEnd + 1;
			while (position < content.length && content[position] === '\n') position++;
			view.dispatch({ selection: { anchor: position } });
		}

		attachHandler = (event) => {
			const detail = (event as CustomEvent<string>).detail;
			pickFiles(detail === 'image' ? 'image/*' : '*/*');
		};
		host.addEventListener('my-notes:attach', attachHandler);

		dueHandler = (event) => {
			const detail = (event as CustomEvent<{ from: number; to: number }>).detail;
			if (detail) openDuePicker(detail);
		};
		host.addEventListener('my-notes:due-date', dueHandler);

		repairHandler = (event) => {
			const path = (event as CustomEvent<{ path?: string }>).detail?.path;
			if (path) openFilePicker('*/*', path);
		};
		host.addEventListener('my-notes:repair-attachment', repairHandler);

		whiteboardHandler = (event) => {
			const at = (event as CustomEvent<{ at?: number }>).detail?.at;
			whiteboardState = {
				mode: 'new',
				at: at ?? view?.state.selection.main.head ?? 0
			};
		};
		host.addEventListener('my-notes:whiteboard', whiteboardHandler);

		openWhiteboardHandler = (event) => {
			const path = (event as CustomEvent<{ path?: string }>).detail?.path;
			const id = path ? attachmentId(path) : undefined;
			if (id) whiteboardState = { mode: 'existing', attachmentId: id };
		};
		host.addEventListener('my-notes:open-whiteboard', openWhiteboardHandler);
	});

	onDestroy(() => {
		if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
		if (attachHandler) host.removeEventListener('my-notes:attach', attachHandler);
		if (dueHandler) host.removeEventListener('my-notes:due-date', dueHandler);
		if (repairHandler) host.removeEventListener('my-notes:repair-attachment', repairHandler);
		if (whiteboardHandler) host.removeEventListener('my-notes:whiteboard', whiteboardHandler);
		if (openWhiteboardHandler) {
			host.removeEventListener('my-notes:open-whiteboard', openWhiteboardHandler);
		}
		view?.destroy();
	});

	export function focus() {
		view?.focus();
	}

	export function getContent() {
		return view?.state.doc.toString() ?? '';
	}
</script>

<svelte:window
	onkeydown={(event: KeyboardEvent) => {
		if (dueRange && event.key === 'Escape') {
			event.preventDefault();
			closeDuePicker(true);
		}
	}}
/>

<input
	bind:this={fileInput}
	type="file"
	multiple
	class="sr-only"
	aria-hidden="true"
	tabindex="-1"
	onchange={handleFileInput}
/>
<div class={autoHeight ? 'cm-auto-height' : 'h-full'} bind:this={host}></div>

{#if whiteboardState}
	{#if whiteboardState.mode === 'new'}
		<WhiteboardDialog
			mode="new"
			onclose={() => (whiteboardState = null)}
			oninsert={(path: string) => {
				if (whiteboardState?.mode === 'new') insertWhiteboard(path, whiteboardState.at);
			}}
		/>
	{:else}
		<WhiteboardDialog
			mode="existing"
			attachmentId={whiteboardState.attachmentId}
			onclose={() => (whiteboardState = null)}
		/>
	{/if}
{/if}

{#if dueRange}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-stone-950/25 p-4 backdrop-blur-sm sm:items-start sm:pt-[20vh]"
		role="presentation"
		onclick={(event) => {
			if (event.target === event.currentTarget) closeDuePicker(true);
		}}
	>
		<div
			class="max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl dark:border-stone-800 dark:bg-stone-900"
			role="dialog"
			aria-modal="true"
			aria-labelledby="due-date-title"
			use:focusTrap
		>
			<h2 id="due-date-title" class="font-sans text-lg font-semibold tracking-tight">Due date</h2>
			<p class="mt-1 text-sm text-stone-500 dark:text-stone-400">Choose when this task is due.</p>

			<form
				onsubmit={(event) => {
					event.preventDefault();
					applyDueDate();
				}}
			>
				<input
					bind:this={dueInput}
					type="date"
					bind:value={dueDate}
					aria-label="Due date"
					class="mt-4 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm transition outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-500/15 dark:border-stone-700 dark:bg-stone-950 dark:focus:border-stone-500"
				/>

				<div class="mt-5 flex items-center justify-end gap-2">
					<button
						type="button"
						class="rounded-xl px-4 py-2 text-sm font-medium text-stone-600 transition hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
						onclick={() => closeDuePicker(true)}
					>
						Cancel
					</button>
					<button
						type="submit"
						disabled={!dueDate}
						class="rounded-xl bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
					>
						Set due date
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
