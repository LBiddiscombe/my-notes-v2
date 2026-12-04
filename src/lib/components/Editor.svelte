<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { EditorState } from '@codemirror/state';
	import { EditorView, placeholder as cmPlaceholder } from '@codemirror/view';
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
	let view: EditorView | undefined;
	let focusFrame: number | undefined;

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
	});

	onDestroy(() => {
		if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
		view?.destroy();
	});

	export function focus() {
		view?.focus();
	}

	export function getContent() {
		return view?.state.doc.toString() ?? '';
	}
</script>

<div class={autoHeight ? 'cm-auto-height' : 'h-full'} bind:this={host}></div>
