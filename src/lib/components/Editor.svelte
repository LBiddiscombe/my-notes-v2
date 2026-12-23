<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { EditorState } from '@codemirror/state';
	import { EditorView, placeholder as cmPlaceholder } from '@codemirror/view';
	import MermaidPreviewPanel from '#lib/components/MermaidPreviewPanel.svelte';
	import SelectionPopover from '#lib/components/SelectionPopover.svelte';
	import TableToolbar from '#lib/components/TableToolbar.svelte';
	import WhiteboardDialog from '#lib/components/WhiteboardDialog.svelte';
	import {
		attachmentPath,
		dataUrlToBlob,
		mimeExtension,
		sanitizeFilename,
		saveAttachment
	} from '#lib/db/attachments';
	import { attachmentId } from '#lib/attachments/path';
	import {
		convertPreparedClipboardHtml,
		prepareClipboardHtml
	} from '#lib/editor/clipboard/clipboardHtml';
	import {
		insertClipboardMarkdown,
		isCodePasteContext
	} from '#lib/editor/clipboard/pasteInsertion';
	import { tsvToMarkdownTable } from '#lib/editor/clipboard/tablePaste';
	import { extensions } from '#lib/editor/extensions';
	import { copySelectionAsRichText } from '#lib/editor/selectionPopover/richCopy';
	import {
		getSelectionPopoverInfo,
		setBulletList,
		setNumberedList,
		setTaskList,
		toggleBold,
		toggleHighlight,
		toggleInlineCode,
		toggleItalic,
		type InlineFormat,
		type ListType,
		type SelectionPopoverInfo
	} from '#lib/editor/selectionPopover/selectionCommands';
	import {
		activeMermaidBlock,
		type ActiveMermaidBlock
	} from '#lib/editor/extensions/wysiwygMarkdown/mermaidPreview';
	import { theme } from '#lib/editor/extensions/wysiwygMarkdown/theme';
	import { applyTableAction, type TableAction } from '#lib/editor/tableActions';
	import {
		insertAttachment,
		readNote,
		removeAttachmentReferences,
		replaceAttachmentPath,
		setTaskDueDate,
		tableAt,
		type TableTarget
	} from '#lib/noteSyntax';
	import { minimalChange } from '#lib/noteSyntax/changes';
	import { showNotice } from '#lib/stores/notice.svelte';
	import { isInlineImageMime } from '#lib/utils/attachmentTypes';
	import { focusTrap } from '#lib/utils/focusTrap';
	import type { StateCommand } from '@codemirror/state';

	interface Props {
		content: string;
		autofocus?: boolean;
		/** Viewport coordinates of the click that opened the editor, used to place the caret. */
		caretPoint?: { x: number; y: number } | null;
		startAtBody?: boolean;
		autoHeight?: boolean;
		placeholder?: string;
		/** Title shown in the Whiteboard dialog opened from this editor. */
		noteTitle?: string;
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
		noteTitle = '',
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
	let plainPasteShortcut = false;
	let pendingPastes: { from: number; to: number }[] = [];
	let pasteQueue: Promise<void> = Promise.resolve();

	let whiteboardState = $state<
		{ mode: 'new'; at: number } | { mode: 'existing'; attachmentId: string } | null
	>(null);
	let dueRange = $state<{ from: number; to: number } | null>(null);
	let dueDate = $state('');
	let dueInput = $state<HTMLInputElement | undefined>(undefined);

	let mermaidBlock = $state<ActiveMermaidBlock | null>(null);
	let popoverInfo = $state<SelectionPopoverInfo | null>(null);
	let popoverPos = $state<{ left: number; top: number } | null>(null);
	let popoverEl = $state<HTMLDivElement | undefined>();
	let copying = $state(false);
	let copied = $state(false);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;
	let popoverTimer: ReturnType<typeof setTimeout> | undefined;
	let suppressedSelection: string | null = null;
	let tableToolbarInfo = $state<TableTarget | null>(null);
	let tableToolbarPos = $state<{ left: number; top: number } | null>(null);
	let tableToolbarEl = $state<HTMLDivElement | undefined>();
	let tableToolbarTimer: ReturnType<typeof setTimeout> | undefined;
	let tableToolbarRequest = 0;
	let suppressedTableToolbar: string | null = null;
	let copyRequest = 0;

	const formatCommands: Record<InlineFormat, StateCommand> = {
		bold: toggleBold,
		italic: toggleItalic,
		code: toggleInlineCode,
		highlight: toggleHighlight
	};

	const listCommands: Record<ListType, StateCommand> = {
		bullet: setBulletList,
		numbered: setNumberedList,
		task: setTaskList
	};

	function selectionSignature(state: {
		doc: { length: number };
		selection: { ranges: readonly { from: number; to: number }[] };
	}): string {
		const ranges = state.selection.ranges.map((range) => `${range.from}:${range.to}`).join('|');
		return `${ranges}@${state.doc.length}`;
	}

	function clearCopyTimer() {
		if (copyTimer) {
			clearTimeout(copyTimer);
			copyTimer = undefined;
		}
	}

	function hidePopover(suppress = false) {
		if (suppress && view) suppressedSelection = selectionSignature(view.state);
		if (
			popoverInfo === null &&
			popoverPos === null &&
			!copying &&
			!copied &&
			popoverTimer === undefined &&
			copyTimer === undefined
		) {
			return;
		}
		if (popoverTimer) {
			clearTimeout(popoverTimer);
			popoverTimer = undefined;
		}
		copyRequest += 1;
		clearCopyTimer();
		copying = false;
		copied = false;
		popoverInfo = null;
		popoverPos = null;
	}

	function selectionRect(editorView: EditorView) {
		const ranges = editorView.state.selection.ranges.filter((range) => range.from !== range.to);
		let left = Infinity;
		let right = -Infinity;
		let top = Infinity;
		let bottom = -Infinity;

		for (const range of ranges) {
			const start = editorView.coordsAtPos(range.from, 1);
			const end = editorView.coordsAtPos(range.to, -1);
			if (!start || !end) continue;
			left = Math.min(left, start.left, end.left);
			right = Math.max(right, start.right, end.right);
			top = Math.min(top, start.top, end.top);
			bottom = Math.max(bottom, start.bottom, end.bottom);
		}

		if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
		return { left, right, top, bottom };
	}

	function positionPopover(editorView: EditorView) {
		const rect = selectionRect(editorView);
		if (!rect) {
			hidePopover();
			return;
		}

		const width = popoverEl?.offsetWidth ?? 340;
		const height = popoverEl?.offsetHeight ?? 40;
		const margin = 8;
		const gap = 8;
		const viewportWidth = window.innerWidth;
		const viewportHeight = window.innerHeight;

		let left = rect.left + (rect.right - rect.left) / 2 - width / 2;
		left = Math.min(Math.max(left, margin), Math.max(margin, viewportWidth - width - margin));

		let top = rect.top - height - gap;
		if (top < margin) top = rect.bottom + gap;
		top = Math.min(Math.max(top, margin), Math.max(margin, viewportHeight - height - margin));

		popoverPos = { left, top };
	}

	async function presentPopover(editorView: EditorView, info: SelectionPopoverInfo) {
		const wasOpen = popoverInfo !== null;
		popoverInfo = info;
		if (!wasOpen) popoverPos = null;
		await tick();
		if (!popoverInfo) return;
		if (!editorView.hasFocus) {
			hidePopover();
			return;
		}
		positionPopover(editorView);
	}

	function schedulePopoverCheck(editorView: EditorView) {
		if (popoverTimer) clearTimeout(popoverTimer);
		popoverTimer = setTimeout(() => {
			popoverTimer = undefined;
			if (!editorView.hasFocus) {
				hidePopover();
				return;
			}

			const signature = selectionSignature(editorView.state);
			if (suppressedSelection) {
				if (signature === suppressedSelection) return;
				suppressedSelection = null;
			}

			const info = getSelectionPopoverInfo(editorView.state);
			if (!info) {
				hidePopover();
				return;
			}
			void presentPopover(editorView, info);
		}, 0);
	}

	function syncOpenPopover(editorView: EditorView) {
		if (!popoverInfo) return;
		const info = getSelectionPopoverInfo(editorView.state);
		if (!info) {
			hidePopover();
			return;
		}
		popoverInfo = info;
		void tick().then(() => {
			if (popoverInfo) positionPopover(editorView);
		});
	}

	function tableToolbarSignature(state: {
		selection: { ranges: readonly { from: number; to: number }[] };
	}): string {
		return state.selection.ranges.map((range) => `${range.from}:${range.to}`).join('|');
	}

	function hideTableToolbar() {
		if (tableToolbarTimer) {
			clearTimeout(tableToolbarTimer);
			tableToolbarTimer = undefined;
		}
		tableToolbarRequest += 1;
		tableToolbarInfo = null;
		tableToolbarPos = null;
	}

	function positionTableToolbar(editorView: EditorView) {
		if (!tableToolbarInfo) return;
		const start = editorView.coordsAtPos(tableToolbarInfo.table.from, 1);
		if (!start) {
			hideTableToolbar();
			return;
		}
		const end = editorView.coordsAtPos(tableToolbarInfo.table.to, -1) ?? start;

		const width = tableToolbarEl?.offsetWidth ?? 320;
		const height = tableToolbarEl?.offsetHeight ?? 40;
		const margin = 8;
		const gap = 8;
		const viewportWidth = window.innerWidth;
		const viewportHeight = window.innerHeight;

		let left = start.left;
		left = Math.min(Math.max(left, margin), Math.max(margin, viewportWidth - width - margin));

		let top = start.top - height - gap;
		if (top < margin) {
			const below = end.bottom + gap;
			top = below + height <= viewportHeight - margin ? below : start.bottom + gap;
		}
		top = Math.min(Math.max(top, margin), Math.max(margin, viewportHeight - height - margin));

		tableToolbarPos = { left, top };
	}

	async function presentTableToolbar(editorView: EditorView, info: TableTarget) {
		const request = ++tableToolbarRequest;
		const wasOpen = tableToolbarInfo !== null;
		tableToolbarInfo = info;
		if (!wasOpen) tableToolbarPos = null;
		await tick();
		if (request !== tableToolbarRequest) return;
		if (!editorView.hasFocus) {
			hideTableToolbar();
			return;
		}
		positionTableToolbar(editorView);
	}

	function syncTableToolbar(editorView: EditorView) {
		if (!editorView.hasFocus) {
			hideTableToolbar();
			return;
		}
		const signature = tableToolbarSignature(editorView.state);
		if (suppressedTableToolbar) {
			if (signature === suppressedTableToolbar) {
				hideTableToolbar();
				return;
			}
			suppressedTableToolbar = null;
		}

		const state = editorView.state;
		if (state.selection.ranges.length !== 1 || !state.selection.main.empty) {
			hideTableToolbar();
			return;
		}
		const info = tableAt(state.doc.toString(), state.selection.main.head);
		if (!info) {
			hideTableToolbar();
			return;
		}
		void presentTableToolbar(editorView, info);
	}

	function scheduleTableToolbarCheck(editorView: EditorView) {
		if (tableToolbarTimer) clearTimeout(tableToolbarTimer);
		tableToolbarTimer = setTimeout(() => {
			tableToolbarTimer = undefined;
			syncTableToolbar(editorView);
		}, 0);
	}

	function applyTableToolbarAction(action: TableAction) {
		if (!view) return;
		applyTableAction(view, action);
		view.focus();
	}

	function syncMermaidPreview(editorView: EditorView) {
		if (!editorView.hasFocus) {
			if (mermaidBlock) mermaidBlock = null;
			return;
		}

		const next = activeMermaidBlock(editorView.state);
		if (next?.key === mermaidBlock?.key && next?.code === mermaidBlock?.code) return;
		mermaidBlock = next;
	}

	function runEditorCommand(command: StateCommand) {
		if (!view) return;
		command({
			state: view.state,
			dispatch(transaction) {
				view?.dispatch(transaction);
			}
		});
	}

	function applyInlineFormat(format: InlineFormat) {
		runEditorCommand(formatCommands[format]);
	}

	function applyListType(type: ListType) {
		runEditorCommand(listCommands[type]);
	}

	async function copyAsRichText() {
		if (!view || copying) return;
		const request = ++copyRequest;
		const snapshot = view.state;
		copying = true;
		copied = false;

		try {
			await copySelectionAsRichText(snapshot);
			if (request !== copyRequest) return;
			copying = false;
			copied = true;
			clearCopyTimer();
			copyTimer = setTimeout(() => {
				if (request !== copyRequest) return;
				copied = false;
				hidePopover();
				view?.focus();
			}, 1500);
		} catch (cause) {
			if (request !== copyRequest) return;
			copying = false;
			copied = false;
			console.error('Unable to copy as rich text', cause);
			showNotice('Could not copy as rich text');
		}
	}

	async function saveClipboardDataImage(dataUrl: string, alt: string): Promise<string | undefined> {
		const decoded = dataUrlToBlob(dataUrl);
		if (!decoded) return undefined;
		const filename = sanitizeFilename(`${alt || 'image'}.${mimeExtension(decoded.mime)}`);
		const attachment = await saveAttachment(decoded.blob, filename);
		return attachmentPath(attachment);
	}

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

	function removeWhiteboardReference(id: string) {
		if (!view) return;
		const result = removeAttachmentReferences(view.state.doc.toString(), id);
		if (result.changes.length === 0) return;
		view.dispatch({ changes: result.changes });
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
						if (update.docChanged) {
							for (const pending of pendingPastes) {
								if (pending.from === pending.to) {
									const position = update.changes.mapPos(pending.from, 1);
									pending.from = position;
									pending.to = position;
								} else {
									pending.from = update.changes.mapPos(pending.from, -1);
									pending.to = update.changes.mapPos(pending.to, 1);
								}
							}
							onchange?.(update.state.doc.toString());
						}

						if (oncommit && update.selectionSet) {
							const previousLine = update.startState.doc.lineAt(
								update.startState.selection.main.head
							).number;
							const nextLine = update.state.doc.lineAt(update.state.selection.main.head).number;
							if (previousLine === 1 && nextLine !== 1) {
								oncommit(update.state.doc.toString());
							}
						}

						if (update.docChanged || update.selectionSet) {
							syncOpenPopover(update.view);
							syncMermaidPreview(update.view);
							scheduleTableToolbarCheck(update.view);
						}
					}),
					EditorView.domEventHandlers({
						mousedown: () => {
							suppressedSelection = null;
							suppressedTableToolbar = null;
							plainPasteShortcut = false;
							hidePopover();
							return false;
						},
						mouseup: (_event, editorView) => {
							schedulePopoverCheck(editorView);
							scheduleTableToolbarCheck(editorView);
							return false;
						},
						touchend: (_event, editorView) => {
							schedulePopoverCheck(editorView);
							scheduleTableToolbarCheck(editorView);
							return false;
						},
						keydown: (event, editorView) => {
							if (
								(event.metaKey || event.ctrlKey) &&
								event.shiftKey &&
								!event.altKey &&
								(event.key.toLowerCase() === 'v' || event.code === 'KeyV')
							) {
								plainPasteShortcut = true;
							}
							if (event.key === 'Escape' && popoverInfo) {
								event.preventDefault();
								hidePopover(true);
								return true;
							}
							if (event.key === 'Escape' && tableToolbarInfo) {
								event.preventDefault();
								suppressedTableToolbar = tableToolbarSignature(editorView.state);
								hideTableToolbar();
								return true;
							}
							hidePopover();
							return false;
						},
						keyup: (event, editorView) => {
							if (event.key.toLowerCase() === 'v' || event.code === 'KeyV') {
								plainPasteShortcut = false;
							}
							if (event.key === 'Escape') return false;
							schedulePopoverCheck(editorView);
							scheduleTableToolbarCheck(editorView);
							return false;
						},
						paste: (event, editorView) => {
							const clipboard = event.clipboardData;
							if (!clipboard) return false;
							const plainPaste = plainPasteShortcut;
							plainPasteShortcut = false;
							if (plainPaste) return false;

							const files = [...(clipboard.files ?? [])];
							const html = clipboard.getData('text/html');
							const text = clipboard.getData('text/plain');
							const state = editorView.state;
							const from = state.selection.main.from;
							const to = state.selection.main.to;
							const markdown = state.doc.toString();
							const codeContext = isCodePasteContext(markdown, from, to);

							if (!codeContext && html) {
								const prepared = prepareClipboardHtml(html, {
									plainText: text,
									hasImageFile: files.length > 0
								});

								if (prepared?.meaningful) {
									event.preventDefault();
									const pending = { from, to };
									pendingPastes.push(pending);
									const task = pasteQueue.then(async () => {
										try {
											const result = await convertPreparedClipboardHtml(prepared, {
												saveImage: saveClipboardDataImage
											});
											if (!view || !view.dom.isConnected) return;

											const current = view.state.doc.toString();
											const start = Math.min(Math.max(0, pending.from), current.length);
											const end = Math.min(Math.max(start, pending.to), current.length);

											if (!result.markdown.trim()) {
												if (text) {
													view.dispatch({
														changes: { from: start, to: end, insert: text },
														selection: { anchor: start + text.length }
													});
												} else {
													showNotice('Nothing to paste');
												}
											} else {
												const insertion = insertClipboardMarkdown(
													current,
													start,
													end,
													result.markdown
												);
												view.dispatch({
													changes: insertion.changes,
													selection: { anchor: insertion.anchor }
												});
												if (result.failedImages > 0) {
													showNotice('Some pasted images could not be saved.');
												}
											}
											view.focus();
										} catch (error) {
											console.error('Unable to paste rich text', error);
											if (!view || !view.dom.isConnected) return;
											const current = view.state.doc.toString();
											const start = Math.min(Math.max(0, pending.from), current.length);
											const end = Math.min(Math.max(start, pending.to), current.length);
											if (text) {
												view.dispatch({
													changes: { from: start, to: end, insert: text },
													selection: { anchor: start + text.length }
												});
											}
											showNotice('Could not convert pasted content; pasted as plain text.');
											view.focus();
										} finally {
											const index = pendingPastes.indexOf(pending);
											if (index >= 0) pendingPastes.splice(index, 1);
										}
									});
									pasteQueue = task.catch(() => {});
									return true;
								}
							}

							const hasInlineImageFile = files.some((file) => isInlineImageMime(file.type));
							if (files.length > 0 && (hasInlineImageFile || !text.trim())) {
								event.preventDefault();
								void insertFiles(files, from);
								return true;
							}

							if (!codeContext && text) {
								const table = tsvToMarkdownTable(text);
								if (table) {
									event.preventDefault();
									const insertion = insertClipboardMarkdown(markdown, from, to, table);
									editorView.dispatch({
										changes: insertion.changes,
										selection: { anchor: insertion.anchor }
									});
									editorView.focus();
									return true;
								}
							}

							return false;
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
						focus: (_event, editorView) => {
							queueMicrotask(() => {
								syncMermaidPreview(editorView);
								scheduleTableToolbarCheck(editorView);
							});
							return false;
						},
						blur: (_event, editorView) => {
							plainPasteShortcut = false;
							mermaidBlock = null;
							hideTableToolbar();
							queueMicrotask(() => hidePopover());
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

		const handleScrollOrResize = () => {
			if (popoverInfo) hidePopover(true);
			if (tableToolbarInfo && view) positionTableToolbar(view);
		};
		window.addEventListener('scroll', handleScrollOrResize, true);
		window.addEventListener('resize', handleScrollOrResize);

		return () => {
			window.removeEventListener('scroll', handleScrollOrResize, true);
			window.removeEventListener('resize', handleScrollOrResize);
		};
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
		if (popoverTimer) clearTimeout(popoverTimer);
		if (tableToolbarTimer) clearTimeout(tableToolbarTimer);
		clearCopyTimer();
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

{#if mermaidBlock}
	{#key mermaidBlock.key}
		<MermaidPreviewPanel block={mermaidBlock} />
	{/key}
{/if}

{#if popoverInfo}
	<div
		bind:this={popoverEl}
		class="fixed z-40 print:hidden"
		class:invisible={!popoverPos}
		style={popoverPos ? `left:${popoverPos.left}px; top:${popoverPos.top}px;` : 'left:0; top:0;'}
	>
		<SelectionPopover
			info={popoverInfo}
			{copying}
			{copied}
			onformat={applyInlineFormat}
			onlist={applyListType}
			oncopy={() => void copyAsRichText()}
		/>
	</div>
{/if}

{#if tableToolbarInfo}
	<div
		bind:this={tableToolbarEl}
		class="fixed z-40 print:hidden"
		class:invisible={!tableToolbarPos}
		style={tableToolbarPos
			? `left:${tableToolbarPos.left}px; top:${tableToolbarPos.top}px;`
			: 'left:0; top:0;'}
	>
		<TableToolbar info={tableToolbarInfo} onaction={applyTableToolbarAction} />
	</div>
{/if}

{#if whiteboardState}
	{#if whiteboardState.mode === 'new'}
		<WhiteboardDialog
			mode="new"
			title={noteTitle}
			onclose={() => (whiteboardState = null)}
			oninsert={(path: string) => {
				if (whiteboardState?.mode === 'new') insertWhiteboard(path, whiteboardState.at);
			}}
		/>
	{:else}
		<WhiteboardDialog
			mode="existing"
			attachmentId={whiteboardState.attachmentId}
			title={noteTitle}
			onclose={() => (whiteboardState = null)}
			onremove={removeWhiteboardReference}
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
