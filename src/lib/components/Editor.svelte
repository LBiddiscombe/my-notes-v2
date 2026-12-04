<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { EditorState } from '@codemirror/state';
	import { EditorView, placeholder as cmPlaceholder } from '@codemirror/view';
	import { attachmentPath, saveAttachment } from '#lib/db/attachments';
	import { extensions } from '#lib/editor/extensions';
	import { theme } from '#lib/editor/extensions/wysiwygMarkdown/theme';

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
	}

	let {
		content,
		autofocus = false,
		caretPoint = null,
		startAtBody = false,
		autoHeight = false,
		placeholder = 'Start writing…',
		onchange,
		oncommit
	}: Props = $props();

	let host: HTMLDivElement;
	let fileInput: HTMLInputElement;
	let view: EditorView | undefined;
	let focusFrame: number | undefined;
	let attachHandler: ((event: Event) => void) | undefined;

	async function insertFiles(files: File[], position?: number) {
		if (!view || files.length === 0) return;
		let at = Math.min(position ?? view.state.selection.main.head, view.state.doc.length);

		for (const file of files) {
			const attachment = await saveAttachment(file, file.name || 'attachment');
			const path = attachmentPath(attachment);
			const alt = attachment.filename.replace(/\.[^.]+$/, '') || attachment.filename;
			const markdown = attachment.mime.startsWith('image/')
				? `![${alt}](${path})`
				: `[${attachment.filename}](${path})`;

			if (!view) return;
			at = Math.min(at, view.state.doc.length);
			view.dispatch({
				changes: { from: at, insert: markdown },
				selection: { anchor: at + markdown.length }
			});
			at += markdown.length;
		}
	}

	function handleFileInput(event: Event) {
		const input = event.target as HTMLInputElement;
		const files = [...(input.files ?? [])];
		input.value = '';
		void insertFiles(files);
	}

	export function pickFiles(accept = '*/*') {
		if (!fileInput) return;
		fileInput.accept = accept;
		fileInput.value = '';
		fileInput.click();
	}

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
	});

	onDestroy(() => {
		if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
		if (attachHandler) host.removeEventListener('my-notes:attach', attachHandler);
		view?.destroy();
	});

	export function focus() {
		view?.focus();
	}

	export function getContent() {
		return view?.state.doc.toString() ?? '';
	}
</script>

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
