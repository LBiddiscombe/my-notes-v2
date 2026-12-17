import type { EditorState } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import { getAttachmentByPath } from '#lib/db/attachments';
import { mermaidHelper } from '#lib/editor/extensions/wysiwygMarkdown/widgets/mermaidHelper';
import { buildRichCopy } from '#lib/utils/richCopyHtml';

const COPY_BLOCK_NAMES = new Set([
	'Paragraph',
	'ATXHeading1',
	'ATXHeading2',
	'ATXHeading3',
	'ATXHeading4',
	'ATXHeading5',
	'ATXHeading6',
	'FencedCode',
	'CodeBlock',
	'Table',
	'HTMLBlock',
	'HorizontalRule'
]);

function copyUnitForNode(node: SyntaxNode | null): { from: number; to: number } | null {
	let listItem: SyntaxNode | null = null;
	let quote: SyntaxNode | null = null;
	let block: SyntaxNode | null = null;

	for (let current: SyntaxNode | null = node; current; current = current.parent) {
		if (!listItem && current.name === 'ListItem') listItem = current;
		if (!quote && current.name === 'Blockquote') quote = current;
		if (!block && COPY_BLOCK_NAMES.has(current.name)) block = current;
	}

	const unit = listItem ?? quote ?? block;
	return unit ? { from: unit.from, to: unit.to } : null;
}

/**
 * Expands a selection to the whole Markdown blocks it touches so the copied
 * fragment renders cleanly. A partial paragraph copies the whole paragraph;
 * a list item includes its marker and nested children.
 */
export function expandSelectionToBlocks(
	state: EditorState,
	range: { from: number; to: number }
): { from: number; to: number } {
	const tree = syntaxTree(state);
	const start = copyUnitForNode(tree.resolveInner(range.from, 1));
	const endPos = range.to > range.from ? range.to - 1 : range.to;
	const end = copyUnitForNode(tree.resolveInner(endPos, -1)) ?? start;

	if (!start && !end) return { from: range.from, to: range.to };
	if (!start) return end!;
	if (!end) return start;
	return { from: Math.min(start.from, end.from), to: Math.max(start.to, end.to) };
}

function bytesToBase64(bytes: Uint8Array): string {
	let binary = '';
	const chunkSize = 0x8000;
	for (let index = 0; index < bytes.length; index += chunkSize) {
		binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
	}
	return btoa(binary);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
	const mime = blob.type || 'application/octet-stream';
	const bytes = new Uint8Array(await blob.arrayBuffer());
	return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

function encodeSvgDataUrl(svg: string): string {
	const bytes = new TextEncoder().encode(svg);
	return `data:image/svg+xml;base64,${bytesToBase64(bytes)}`;
}

export async function writeRichClipboard(html: string, text: string): Promise<void> {
	if (
		typeof ClipboardItem === 'undefined' ||
		typeof navigator === 'undefined' ||
		!navigator.clipboard?.write
	) {
		throw new Error('Rich clipboard writes are not supported in this browser.');
	}

	await navigator.clipboard.write([
		new ClipboardItem({
			'text/html': new Blob([html], { type: 'text/html' }),
			'text/plain': new Blob([text], { type: 'text/plain' })
		})
	]);
}

export interface RichCopyOptions {
	resolveImageDataUrl?: (path: string) => Promise<string | undefined>;
	renderMermaidDataUrl?: (code: string) => Promise<string | undefined>;
	writeClipboard?: (html: string, text: string) => Promise<void>;
}

/** Copies the whole blocks touched by the primary selection as rendered rich text. */
export async function copySelectionAsRichText(
	state: EditorState,
	options: RichCopyOptions = {}
): Promise<void> {
	const selection = state.selection.main;
	const range = expandSelectionToBlocks(state, { from: selection.from, to: selection.to });
	const markdown = state.doc.sliceString(range.from, range.to);

	const resolveImageDataUrl =
		options.resolveImageDataUrl ??
		(async (path: string) => {
			const attachment = await getAttachmentByPath(path);
			if (!attachment) return undefined;
			return blobToDataUrl(attachment.blob);
		});
	const renderMermaidDataUrl =
		options.renderMermaidDataUrl ??
		(async (code: string) => {
			const svg = await mermaidHelper.renderToSvg(code).catch(() => undefined);
			return svg ? encodeSvgDataUrl(svg) : undefined;
		});
	const writeClipboard = options.writeClipboard ?? writeRichClipboard;

	const { html, text } = await buildRichCopy(markdown, {
		resolveImageDataUrl,
		renderMermaidDataUrl
	});
	await writeClipboard(html, text);
}
