import { parser, GFM } from '@lezer/markdown';
import type { SyntaxNode } from '@lezer/common';
import { editResult } from './changes';
import { documentLineEnding, lineBreakEnd, lineContentEnd, lineStartAt } from './lines';
import type { EditResult, TextChange } from './types';

export type TableAlignment = 'default' | 'left' | 'center' | 'right';
export type TableLineKind = 'header' | 'delimiter' | 'body';

export interface TableCellInfo {
	/** Trimmed raw Markdown cell content, without letter re-escaping. */
	content: string;
	/** Start of the trimmed content. */
	from: number;
	/** End of the trimmed content. */
	to: number;
	/** Raw slot between the surrounding cell boundaries. */
	segmentFrom: number;
	segmentTo: number;
}

export interface TableRowInfo {
	lineKind: TableLineKind;
	bodyRow?: number;
	lineFrom: number;
	lineContentTo: number;
	lineBreakTo: number;
	indent: string;
	leadingPipe: boolean;
	trailingPipe: boolean;
	padded: boolean;
	cells: TableCellInfo[];
}

export interface TableInfo {
	from: number;
	to: number;
	columns: number;
	header: TableRowInfo;
	delimiter: TableRowInfo;
	body: TableRowInfo[];
	alignments: TableAlignment[];
}

export interface TableTarget {
	table: TableInfo;
	lineKind: TableLineKind;
	bodyRow: number | null;
	column: number;
}

export interface TableEditResult extends EditResult {
	/** Caret offset in the resulting Markdown. Omitted when selection should stay put. */
	caret?: number;
}

interface TableCaretTarget {
	lineKind: TableLineKind;
	bodyRow: number | null;
	column: number;
}

interface LineStyle {
	indent: string;
	leadingPipe: boolean;
	trailingPipe: boolean;
	padded: boolean;
}

const markdownParser = parser.configure(GFM);

const ALIGNMENT_TOKENS: Record<TableAlignment, string> = {
	default: '---',
	left: ':---',
	center: ':---:',
	right: '---:'
};

function noop(markdown: string): TableEditResult {
	return { markdown, changes: [] };
}

function alignmentOf(token: string): TableAlignment {
	const value = token.trim();
	const left = value.startsWith(':');
	const right = value.endsWith(':');
	if (left && right) return 'center';
	if (left) return 'left';
	if (right) return 'right';
	return 'default';
}

function trimmedCell(markdown: string, segmentFrom: number, segmentTo: number): TableCellInfo {
	const raw = markdown.slice(segmentFrom, segmentTo);
	let leading = 0;
	while (leading < raw.length && /\s/.test(raw[leading])) leading += 1;
	let trailing = 0;
	while (trailing < raw.length - leading && /\s/.test(raw[raw.length - 1 - trailing])) {
		trailing += 1;
	}
	const content = raw.slice(leading, raw.length - trailing);
	if (!content) {
		const middle = segmentFrom + Math.floor(raw.length / 2);
		return { content: '', from: middle, to: middle, segmentFrom, segmentTo };
	}
	return {
		content,
		from: segmentFrom + leading,
		to: segmentTo - trailing,
		segmentFrom,
		segmentTo
	};
}

function readRow(
	markdown: string,
	node: SyntaxNode,
	lineKind: TableLineKind,
	bodyRow?: number
): TableRowInfo {
	const lineFrom = lineStartAt(markdown, node.from);
	const lineContentTo = lineContentEnd(markdown, lineFrom);
	const lineBreakTo = lineBreakEnd(markdown, lineFrom);
	const lineText = markdown.slice(lineFrom, lineContentTo);
	const indent = /^[ \t]*/.exec(lineText)?.[0] ?? '';
	const trimmedEnd = lineText.replace(/[ \t]+$/, '');
	const body = trimmedEnd.slice(indent.length);
	const leadingPipe = body.startsWith('|');
	const trailingPipe = body.length > 0 && body.endsWith('|');
	const bodyStart = lineFrom + indent.length;
	const bodyEnd = lineFrom + trimmedEnd.length;

	const pipes = node.getChildren('TableDelimiter').map((delimiter) => ({
		from: delimiter.from,
		to: delimiter.to
	}));

	let cursor = bodyStart;
	let end = bodyEnd;
	if (leadingPipe) {
		const first = pipes.shift();
		if (first) cursor = first.to;
	}
	if (trailingPipe) {
		const last = pipes.pop();
		if (last) end = last.from;
	}

	const segments: { from: number; to: number }[] = [];
	let segmentStart = cursor;
	for (const pipe of pipes) {
		segments.push({ from: segmentStart, to: pipe.from });
		segmentStart = pipe.to;
	}
	segments.push({ from: segmentStart, to: end });

	const cells = segments.map((segment) => trimmedCell(markdown, segment.from, segment.to));
	const padded = segments.some((segment) => {
		const raw = markdown.slice(segment.from, segment.to);
		return raw.length > 0 && raw !== raw.trim();
	});

	return {
		lineKind,
		bodyRow,
		lineFrom,
		lineContentTo,
		lineBreakTo,
		indent,
		leadingPipe,
		trailingPipe,
		padded,
		cells
	};
}

function readDelimiterRow(markdown: string, node: SyntaxNode): TableRowInfo {
	const lineFrom = lineStartAt(markdown, node.from);
	const lineContentTo = lineContentEnd(markdown, lineFrom);
	const lineBreakTo = lineBreakEnd(markdown, lineFrom);
	const lineText = markdown.slice(lineFrom, lineContentTo);
	const indent = /^[ \t]*/.exec(lineText)?.[0] ?? '';
	const trimmedEnd = lineText.replace(/[ \t]+$/, '');
	const body = trimmedEnd.slice(indent.length);
	const leadingPipe = body.startsWith('|');
	const trailingPipe = body.length > 0 && body.endsWith('|');
	const contentStart = lineFrom + indent.length + (leadingPipe ? 1 : 0);
	const contentEnd = lineFrom + trimmedEnd.length - (trailingPipe ? 1 : 0);
	const inner = markdown.slice(contentStart, contentEnd);

	const segments: { from: number; to: number }[] = [];
	let cursor = contentStart;
	for (let index = 0; index < inner.length; index += 1) {
		if (inner[index] !== '|') continue;
		const boundary = contentStart + index;
		segments.push({ from: cursor, to: boundary });
		cursor = boundary + 1;
	}
	segments.push({ from: cursor, to: contentEnd });

	const cells = segments.map((segment) => trimmedCell(markdown, segment.from, segment.to));
	const padded = segments.some((segment) => {
		const raw = markdown.slice(segment.from, segment.to);
		return raw.length > 0 && raw !== raw.trim();
	});

	return {
		lineKind: 'delimiter',
		lineFrom,
		lineContentTo,
		lineBreakTo,
		indent,
		leadingPipe,
		trailingPipe,
		padded,
		cells
	};
}

function buildTable(markdown: string, node: SyntaxNode): TableInfo | null {
	const headerNode = node.getChild('TableHeader');
	const delimiterNode = node.getChild('TableDelimiter');
	if (!headerNode || !delimiterNode) return null;

	const header = readRow(markdown, headerNode, 'header');
	const delimiter = readDelimiterRow(markdown, delimiterNode);
	const body = node
		.getChildren('TableRow')
		.map((rowNode, index) => readRow(markdown, rowNode, 'body', index));
	const columns = Math.max(
		header.cells.length,
		delimiter.cells.length,
		...body.map((row) => row.cells.length)
	);
	const alignments = Array.from({ length: columns }, (_, index) =>
		alignmentOf(delimiter.cells[index]?.content ?? '---')
	);

	return {
		from: node.from,
		to: node.to,
		columns,
		header,
		delimiter,
		body,
		alignments
	};
}

function nearestColumn(row: TableRowInfo, offset: number, columns: number): number {
	if (row.cells.length === 0) return 0;
	let best = 0;
	let bestDistance = Infinity;
	for (let index = 0; index < row.cells.length; index += 1) {
		const cell = row.cells[index];
		const distance =
			offset < cell.segmentFrom
				? cell.segmentFrom - offset
				: offset > cell.segmentTo
					? offset - cell.segmentTo
					: 0;
		if (distance < bestDistance) {
			best = index;
			bestDistance = distance;
		}
	}
	return Math.min(best, Math.max(0, columns - 1));
}

interface NormalizedMarkdown {
	text: string;
	toOriginal: (normalizedOffset: number) => number;
}

/**
 * The GFM table grammar does not accept CRLF line endings, so parse a
 * normalized copy and map AST offsets back to the original document.
 */
function normalizeForParse(markdown: string): NormalizedMarkdown {
	if (!markdown.includes('\r\n')) {
		return { text: markdown, toOriginal: (offset) => offset };
	}
	const text = markdown.replace(/\r\n/g, '\n');
	const newlinesBefore = new Uint32Array(text.length + 1);
	for (let index = 0; index < text.length; index += 1) {
		newlinesBefore[index + 1] = newlinesBefore[index] + (text[index] === '\n' ? 1 : 0);
	}
	return {
		text,
		toOriginal: (offset) => offset + newlinesBefore[offset]
	};
}

function offsetInNormalized(
	markdown: string,
	normalized: NormalizedMarkdown,
	offset: number
): number {
	if (normalized.text === markdown) return offset;
	let carriageReturns = 0;
	for (let index = 0; index < offset; index += 1) {
		if (markdown[index] === '\r') carriageReturns += 1;
	}
	return offset - carriageReturns;
}

function mapRow(row: TableRowInfo, toOriginal: (offset: number) => number): TableRowInfo {
	return {
		...row,
		lineFrom: toOriginal(row.lineFrom),
		lineContentTo: toOriginal(row.lineContentTo),
		lineBreakTo: toOriginal(row.lineBreakTo),
		cells: row.cells.map((cell) => ({
			...cell,
			from: toOriginal(cell.from),
			to: toOriginal(cell.to),
			segmentFrom: toOriginal(cell.segmentFrom),
			segmentTo: toOriginal(cell.segmentTo)
		}))
	};
}

function mapTable(table: TableInfo, toOriginal: (offset: number) => number): TableInfo {
	return {
		...table,
		from: toOriginal(table.from),
		to: toOriginal(table.to),
		header: mapRow(table.header, toOriginal),
		delimiter: mapRow(table.delimiter, toOriginal),
		body: table.body.map((row) => mapRow(row, toOriginal))
	};
}

/** Reads the GFM table containing `offset`, including its target row and column. */
export function tableAt(markdown: string, offset: number): TableTarget | null {
	if (offset < 0 || offset > markdown.length) return null;

	const normalized = normalizeForParse(markdown);
	const normalizedOffset = offsetInNormalized(markdown, normalized, offset);

	let tableNode: SyntaxNode | undefined;
	markdownParser.parse(normalized.text).iterate({
		enter(node) {
			if (node.name !== 'Table') return;
			if (normalizedOffset < node.from || normalizedOffset > node.to) return;
			tableNode = node.node;
			return false;
		}
	});
	if (!tableNode) return null;

	const parsed = buildTable(normalized.text, tableNode);
	if (!parsed) return null;

	let lineKind: TableLineKind = 'header';
	let bodyRow: number | null = null;
	let column: number;

	if (
		normalizedOffset >= parsed.delimiter.lineFrom &&
		normalizedOffset <= parsed.delimiter.lineContentTo
	) {
		lineKind = 'delimiter';
		column = nearestColumn(parsed.delimiter, normalizedOffset, parsed.columns);
	} else {
		const bodyIndex = parsed.body.findIndex(
			(row) => normalizedOffset >= row.lineFrom && normalizedOffset <= row.lineContentTo
		);
		if (bodyIndex >= 0) {
			lineKind = 'body';
			bodyRow = bodyIndex;
			column = nearestColumn(parsed.body[bodyIndex], normalizedOffset, parsed.columns);
		} else {
			column = nearestColumn(parsed.header, normalizedOffset, parsed.columns);
		}
	}

	return {
		table: mapTable(parsed, normalized.toOriginal),
		lineKind,
		bodyRow,
		column
	};
}

function styleOf(row: TableRowInfo): LineStyle {
	return {
		indent: row.indent,
		leadingPipe: row.leadingPipe,
		trailingPipe: row.trailingPipe,
		padded: row.padded
	};
}

function renderLine(style: LineStyle, cells: string[]): string {
	const joined = style.padded ? cells.join(' | ') : cells.join('|');
	const body = style.padded
		? `${style.leadingPipe ? '| ' : ''}${joined}${style.trailingPipe ? ' |' : ''}`
		: `${style.leadingPipe ? '|' : ''}${joined}${style.trailingPipe ? '|' : ''}`;
	return `${style.indent}${body}`;
}

function padCells(cells: string[], length: number, fill: string): string[] {
	if (cells.length >= length) return [...cells];
	return [...cells, ...Array.from({ length: length - cells.length }, () => fill)];
}

function rowFor(
	table: TableInfo,
	lineKind: TableLineKind,
	bodyRow: number | null
): TableRowInfo | undefined {
	if (lineKind === 'header') return table.header;
	if (lineKind === 'delimiter') return table.delimiter;
	return bodyRow === null ? undefined : table.body[bodyRow];
}

function cellEndOffset(
	markdown: string,
	tableFrom: number,
	target: TableCaretTarget
): number | undefined {
	const found = tableAt(markdown, tableFrom);
	if (!found) return undefined;
	const row = rowFor(found.table, target.lineKind, target.bodyRow);
	if (!row) return undefined;
	if (row.cells.length === 0) return row.lineContentTo;
	const column = Math.max(0, Math.min(target.column, row.cells.length - 1));
	return row.cells[column].to;
}

function withCaret(
	result: TableEditResult,
	tableFrom: number,
	target: TableCaretTarget
): TableEditResult {
	if (result.changes.length === 0) return result;
	const caret = cellEndOffset(result.markdown, tableFrom, target);
	return caret === undefined ? result : { ...result, caret };
}

function lineChange(markdown: string, row: TableRowInfo, nextLine: string): TextChange | null {
	if (markdown.slice(row.lineFrom, row.lineContentTo) === nextLine) return null;
	return { from: row.lineFrom, to: row.lineContentTo, insert: nextLine };
}

function rewriteColumnLines(
	markdown: string,
	table: TableInfo,
	transform: (cells: string[], kind: 'cell' | 'delimiter') => string[]
): TextChange[] {
	const changes: TextChange[] = [];

	const headerLine = renderLine(
		styleOf(table.header),
		transform(
			padCells(
				table.header.cells.map((cell) => cell.content),
				table.columns,
				''
			),
			'cell'
		)
	);
	const headerChange = lineChange(markdown, table.header, headerLine);
	if (headerChange) changes.push(headerChange);

	const delimiterLine = renderLine(
		styleOf(table.delimiter),
		transform(
			padCells(
				table.delimiter.cells.map((cell) => cell.content),
				table.columns,
				'---'
			),
			'delimiter'
		)
	);
	const delimiterChange = lineChange(markdown, table.delimiter, delimiterLine);
	if (delimiterChange) changes.push(delimiterChange);

	for (const row of table.body) {
		const nextLine = renderLine(
			styleOf(row),
			transform(
				padCells(
					row.cells.map((cell) => cell.content),
					table.columns,
					''
				),
				'cell'
			)
		);
		const change = lineChange(markdown, row, nextLine);
		if (change) changes.push(change);
	}

	return changes;
}

function insertLineAfter(markdown: string, row: TableRowInfo, line: string): TextChange {
	const eol = documentLineEnding(markdown);
	if (row.lineBreakTo > row.lineContentTo) {
		return { from: row.lineBreakTo, to: row.lineBreakTo, insert: `${line}${eol}` };
	}
	return { from: row.lineContentTo, to: row.lineContentTo, insert: `${eol}${line}` };
}

function insertLineBefore(markdown: string, row: TableRowInfo, line: string): TextChange {
	const eol = documentLineEnding(markdown);
	return { from: row.lineFrom, to: row.lineFrom, insert: `${line}${eol}` };
}

function deleteLine(markdown: string, row: TableRowInfo): TextChange {
	if (row.lineBreakTo > row.lineContentTo) {
		return { from: row.lineFrom, to: row.lineBreakTo, insert: '' };
	}
	if (row.lineFrom > 0) {
		const before = markdown.slice(0, row.lineFrom);
		const from = before.endsWith('\r\n')
			? row.lineFrom - 2
			: before.endsWith('\n')
				? row.lineFrom - 1
				: row.lineFrom;
		return { from, to: row.lineContentTo, insert: '' };
	}
	return { from: row.lineFrom, to: row.lineContentTo, insert: '' };
}

export function insertTableRow(
	markdown: string,
	offset: number,
	where: 'above' | 'below'
): TableEditResult {
	const target = tableAt(markdown, offset);
	if (!target) return noop(markdown);
	const { table, lineKind, bodyRow, column } = target;
	const newCells = Array.from({ length: table.columns }, () => '');
	const newLine = renderLine(styleOf(table.header), newCells);

	let change: TextChange;
	let newBodyRow: number;

	if (where === 'above') {
		if (lineKind !== 'body' || bodyRow === null) return noop(markdown);
		change = insertLineBefore(markdown, table.body[bodyRow], newLine);
		newBodyRow = bodyRow;
	} else if (lineKind === 'body' && bodyRow !== null) {
		change = insertLineAfter(markdown, table.body[bodyRow], newLine);
		newBodyRow = bodyRow + 1;
	} else {
		change = insertLineAfter(markdown, table.delimiter, newLine);
		newBodyRow = 0;
	}

	const result = editResult(markdown, [change]);
	return withCaret(result, table.from, { lineKind: 'body', bodyRow: newBodyRow, column });
}

export function deleteTableRow(markdown: string, offset: number): TableEditResult {
	const target = tableAt(markdown, offset);
	if (!target) return noop(markdown);
	const { table, lineKind, bodyRow, column } = target;
	if (lineKind !== 'body' || bodyRow === null) return noop(markdown);

	const result = editResult(markdown, [deleteLine(markdown, table.body[bodyRow])]);
	const remaining = table.body.length - 1;
	const caretTarget: TableCaretTarget =
		remaining === 0
			? { lineKind: 'header', bodyRow: null, column }
			: { lineKind: 'body', bodyRow: Math.min(bodyRow, remaining - 1), column };
	return withCaret(result, table.from, caretTarget);
}

export function duplicateTableRow(markdown: string, offset: number): TableEditResult {
	const target = tableAt(markdown, offset);
	if (!target) return noop(markdown);
	const { table, lineKind, bodyRow, column } = target;
	if (lineKind !== 'body' || bodyRow === null) return noop(markdown);

	const row = table.body[bodyRow];
	const raw = markdown.slice(row.lineFrom, row.lineContentTo);
	const result = editResult(markdown, [insertLineAfter(markdown, row, raw)]);
	return withCaret(result, table.from, {
		lineKind: 'body',
		bodyRow: bodyRow + 1,
		column
	});
}

export function moveTableRow(markdown: string, offset: number, direction: -1 | 1): TableEditResult {
	const target = tableAt(markdown, offset);
	if (!target) return noop(markdown);
	const { table, lineKind, bodyRow, column } = target;
	if (lineKind !== 'body' || bodyRow === null) return noop(markdown);

	const otherIndex = bodyRow + direction;
	if (otherIndex < 0 || otherIndex >= table.body.length) return noop(markdown);

	const current = table.body[bodyRow];
	const other = table.body[otherIndex];
	const currentText = markdown.slice(current.lineFrom, current.lineContentTo);
	const otherText = markdown.slice(other.lineFrom, other.lineContentTo);
	const result = editResult(markdown, [
		{ from: current.lineFrom, to: current.lineContentTo, insert: otherText },
		{ from: other.lineFrom, to: other.lineContentTo, insert: currentText }
	]);
	return withCaret(result, table.from, { lineKind: 'body', bodyRow: otherIndex, column });
}

export function insertTableColumn(
	markdown: string,
	offset: number,
	side: 'left' | 'right'
): TableEditResult {
	const target = tableAt(markdown, offset);
	if (!target) return noop(markdown);
	const { table, lineKind, bodyRow, column } = target;
	const insertAt = side === 'left' ? column : column + 1;

	const changes = rewriteColumnLines(markdown, table, (cells, kind) => {
		const next = [...cells];
		next.splice(insertAt, 0, kind === 'delimiter' ? '---' : '');
		return next;
	});
	const result = editResult(markdown, changes);
	return withCaret(result, table.from, { lineKind, bodyRow, column: insertAt });
}

export function deleteTableColumn(markdown: string, offset: number): TableEditResult {
	const target = tableAt(markdown, offset);
	if (!target) return noop(markdown);
	const { table, lineKind, bodyRow, column } = target;
	if (table.columns <= 1) return noop(markdown);

	const removeAt = Math.min(column, table.columns - 1);
	const changes = rewriteColumnLines(markdown, table, (cells) =>
		cells.filter((_, index) => index !== removeAt)
	);
	const result = editResult(markdown, changes);
	return withCaret(result, table.from, {
		lineKind,
		bodyRow,
		column: Math.min(column, table.columns - 2)
	});
}

export function moveTableColumn(
	markdown: string,
	offset: number,
	direction: -1 | 1
): TableEditResult {
	const target = tableAt(markdown, offset);
	if (!target) return noop(markdown);
	const { table, lineKind, bodyRow, column } = target;
	const destination = column + direction;
	if (destination < 0 || destination >= table.columns) return noop(markdown);

	const changes = rewriteColumnLines(markdown, table, (cells) => {
		const next = [...cells];
		[next[column], next[destination]] = [next[destination], next[column]];
		return next;
	});
	const result = editResult(markdown, changes);
	return withCaret(result, table.from, {
		lineKind,
		bodyRow,
		column: destination
	});
}

export function setTableColumnAlignment(
	markdown: string,
	offset: number,
	alignment: TableAlignment
): TableEditResult {
	const target = tableAt(markdown, offset);
	if (!target) return noop(markdown);
	const { table, column } = target;
	const cell = table.delimiter.cells[Math.min(column, table.columns - 1)];
	if (!cell) return noop(markdown);
	if (alignmentOf(cell.content) === alignment) return noop(markdown);

	const token = ALIGNMENT_TOKENS[alignment];
	if (token === cell.content) return noop(markdown);
	return editResult(markdown, [{ from: cell.from, to: cell.to, insert: token }]);
}
