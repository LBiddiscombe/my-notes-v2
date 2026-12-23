import { GFM, parser } from '@lezer/markdown';
import type { SyntaxNode } from '@lezer/common';
import { tableAt } from '#lib/noteSyntax';
import { insertMarkdownBlock } from './tablePaste';

const markdownParser = parser.configure(GFM);

export interface ClipboardInsertion {
	changes: { from: number; to: number; insert: string };
	anchor: number;
}

interface LineInfo {
	start: number;
	end: number;
	text: string;
}

interface ContainerContext {
	/** Prefix for continuation lines with content, e.g. `> ` or list indentation. */
	containerPrefix: string;
	/** Prefix for internal blank lines, e.g. `>` inside a blockquote, otherwise empty. */
	blankPrefix: string;
}

function lineAt(markdown: string, offset: number): LineInfo {
	const clamped = Math.min(Math.max(0, offset), markdown.length);
	const start = clamped <= 0 ? 0 : markdown.lastIndexOf('\n', clamped - 1) + 1;
	const next = markdown.indexOf('\n', clamped);
	const end = next === -1 ? markdown.length : next;
	return { start, end, text: markdown.slice(start, end) };
}

function quoteInfo(text: string): { depth: number; afterQuote: string } {
	const match = /^(\s*)((?:>\s?)+)/.exec(text);
	if (!match) return { depth: 0, afterQuote: text };
	const depth = (match[2].match(/>/g) ?? []).length;
	return { depth, afterQuote: text.slice(match[0].length) };
}

function listIndentFromText(text: string): string {
	const { afterQuote } = quoteInfo(text);
	const match = /^([ \t]*)([-*+]|\d+[.)])([ \t]+)(\[[ xX]\][ \t]+)?/.exec(afterQuote);
	if (!match) return '';
	const width = match[1].length + match[2].length + match[3].length + (match[4]?.length ?? 0);
	return ' '.repeat(width);
}

function containerContextAt(markdown: string, offset: number): ContainerContext | null {
	const line = lineAt(markdown, offset);
	const fromLine = quoteInfo(line.text);

	let listItem: SyntaxNode | null = null;
	let quoteDepthFromTree = 0;
	markdownParser.parse(markdown).iterate({
		enter(node) {
			if (node.from > offset || node.to < offset) return;
			if (node.name === 'ListItem') {
				if (!listItem || node.from >= listItem.from) listItem = node.node;
			}
			if (node.name === 'Blockquote') quoteDepthFromTree += 1;
		}
	});

	const quoteDepth = Math.max(fromLine.depth, quoteDepthFromTree);
	const quotePrefix = quoteDepth > 0 ? '> '.repeat(quoteDepth) : '';
	let listIndent = listIndentFromText(line.text);

	if (!listIndent && listItem) {
		const leading = /^[ \t]*/.exec(fromLine.afterQuote)?.[0] ?? '';
		if (leading) {
			listIndent = leading;
		} else {
			const itemLine = lineAt(markdown, (listItem as SyntaxNode).from);
			listIndent = listIndentFromText(itemLine.text) || '  ';
		}
	}

	if (!quotePrefix && !listIndent) return null;
	return {
		containerPrefix: `${quotePrefix}${listIndent}`,
		blankPrefix: quotePrefix.trimEnd()
	};
}

/** True when the selection sits in a fenced or inline code construct. */
export function isCodePasteContext(markdown: string, from: number, to: number): boolean {
	let found = false;
	markdownParser.parse(markdown).iterate({
		enter(node) {
			if (found) return false;
			if (node.name === 'InlineCode') {
				if (from === to) {
					if (from > node.from && from < node.to) found = true;
				} else if (from < node.to && to > node.from) {
					found = true;
				}
				return;
			}
			if (node.name === 'FencedCode' || node.name === 'CodeBlock') {
				if (from <= node.to && to >= node.from) found = true;
			}
		}
	});
	return found;
}

const BLOCK_LINE =
	/^(?:#{1,6}\s|>\s?|[-*+]\s|\d+[.)]\s|`{3,}|~{3,}|\||(?:-{3,}|\*{3,}|_{3,})[ \t]*$)/;

/** Inline-only clips insert at the caret; anything block-shaped uses block separation. */
export function isInlineClipboardMarkdown(markdown: string): boolean {
	const value = markdown.trim();
	if (!value) return true;
	if (/\n[ \t]*\n/.test(value)) return false;
	return !value.split('\n').some((line) => BLOCK_LINE.test(line.replace(/^[ \t]+/, '')));
}

function escapePipes(value: string): string {
	let output = '';
	let backslashes = 0;
	for (const character of value) {
		if (character === '|' && backslashes % 2 === 0) output += '\\|';
		else output += character;
		if (character === '\\') backslashes += 1;
		else backslashes = 0;
	}
	return output;
}

/** Flattens markdown into inline table-cell content. */
export function flattenCellMarkdown(markdown: string): string {
	const value = markdown.trim();
	return escapePipes(value).replace(/\s*\r?\n+\s*/g, '<br>');
}

function afterHasText(markdown: string, offset: number): boolean {
	const lineEnd = markdown.indexOf('\n', offset);
	const rest = markdown.slice(offset, lineEnd === -1 ? markdown.length : lineEnd);
	return rest.trim().length > 0;
}

function formatInContainer(
	insert: string,
	container: ContainerContext,
	hasTrailingText: boolean
): string {
	const segments = insert.split('\n');
	return segments
		.map((segment, index) => {
			if (index === 0) return segment;
			if (!segment.trim()) {
				if (index === segments.length - 1) {
					return hasTrailingText ? container.containerPrefix : '';
				}
				return container.blankPrefix;
			}
			return `${container.containerPrefix}${segment}`;
		})
		.join('\n');
}

/**
 * Inserts converted clipboard Markdown at the current selection using the
 * surrounding Markdown context (table cells, list items, blockquotes).
 */
export function insertClipboardMarkdown(
	markdown: string,
	from: number,
	to: number,
	content: string
): ClipboardInsertion {
	const start = Math.min(Math.max(0, from), markdown.length);
	const end = Math.min(Math.max(start, to), markdown.length);

	const table = tableAt(markdown, start);
	if (table && end <= table.table.to) {
		let from = start;
		let to = end;
		if (start === end && table.lineKind !== 'delimiter') {
			const row =
				table.lineKind === 'header' ? table.table.header : table.table.body[table.bodyRow ?? -1];
			if (row?.cells.length) {
				const column = Math.min(Math.max(0, table.column), row.cells.length - 1);
				const cell = row.cells[column];
				from = to = Math.min(Math.max(start, cell.from), cell.to);
			}
		}
		const insert = flattenCellMarkdown(content);
		return {
			changes: { from, to, insert },
			anchor: from + insert.length
		};
	}

	const container = containerContextAt(markdown, start);
	const trailingText = afterHasText(markdown, end);

	if (isInlineClipboardMarkdown(content)) {
		const insert =
			container && content.includes('\n')
				? formatInContainer(content, container, trailingText)
				: content;
		return {
			changes: { from: start, to: end, insert },
			anchor: start + insert.length
		};
	}

	const block = insertMarkdownBlock(markdown, start, end, content);
	const insert = container
		? formatInContainer(block.changes.insert, container, trailingText)
		: block.changes.insert;
	return {
		changes: { ...block.changes, insert },
		anchor: block.changes.from + insert.length
	};
}
