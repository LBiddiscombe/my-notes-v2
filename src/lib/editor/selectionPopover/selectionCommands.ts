import { EditorSelection, type EditorState, type StateCommand, type Text } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode, Tree } from '@lezer/common';
import type { TextChange } from '#lib/noteSyntax';

export type InlineFormat = 'bold' | 'italic' | 'code' | 'highlight';
export type ListType = 'bullet' | 'numbered' | 'task';

export interface SelectionPopoverInfo {
	singleRange: boolean;
	inCodeBlock: boolean;
	touchesTable: boolean;
	canInline: boolean;
	inline: Record<InlineFormat, boolean>;
	list: ListType | null;
}

interface Range {
	from: number;
	to: number;
}

const FORMAT_NODE_NAMES: Record<InlineFormat, string> = {
	bold: 'StrongEmphasis',
	italic: 'Emphasis',
	code: 'InlineCode',
	highlight: 'Mark'
};

const FORMAT_MARK_NAMES: Record<InlineFormat, string> = {
	bold: 'EmphasisMark',
	italic: 'EmphasisMark',
	code: 'CodeMark',
	highlight: 'MarkMark'
};

const HEADING_NAME = /^ATXHeading[1-6]$/;
const CODE_BLOCK_NAMES = new Set(['FencedCode', 'CodeBlock']);
const PROTECTED_LINE_NAMES = new Set([
	'FencedCode',
	'CodeBlock',
	'HTMLBlock',
	'Table',
	'LinkReference'
]);

function intersects(a: Range, b: Range): boolean {
	return a.from < b.to && a.to > b.from;
}

function trimRange(doc: Text, range: Range): Range | null {
	let from = range.from;
	let to = range.to;
	while (from < to && /\s/.test(doc.sliceString(from, from + 1))) from += 1;
	while (to > from && /\s/.test(doc.sliceString(to - 1, to))) to -= 1;
	return from < to ? { from, to } : null;
}

/** The inline text regions of the document, excluding fenced code and metadata. */
function getTextBlocks(tree: Tree): Range[] {
	const blocks: Range[] = [];

	tree.iterate({
		enter(node) {
			if (node.name === 'Paragraph' || node.name === 'TableCell') {
				blocks.push({ from: node.from, to: node.to });
				return;
			}

			if (node.name === 'Task') {
				const marker = node.node.getChild('TaskMarker');
				blocks.push({ from: marker?.to ?? node.from, to: node.to });
				return;
			}

			if (HEADING_NAME.test(node.name)) {
				const marks = node.node.getChildren('HeaderMark');
				const from = marks[0]?.to ?? node.from;
				const to = marks.length > 1 ? marks[marks.length - 1].from : node.to;
				blocks.push({ from, to });
			}
		}
	});

	return blocks.sort((a, b) => a.from - b.from || a.to - b.to);
}

function getNodesNamed(tree: Tree, predicate: (name: string) => boolean): SyntaxNode[] {
	const nodes: SyntaxNode[] = [];
	tree.iterate({
		enter(node) {
			if (predicate(node.name)) nodes.push(node.node);
		}
	});
	return nodes;
}

function selectedPieces(doc: Text, blocks: Range[], range: Range): Range[] {
	const pieces: Range[] = [];

	for (const block of blocks) {
		const from = Math.max(range.from, block.from);
		const to = Math.min(range.to, block.to);
		if (from >= to) continue;

		const trimmed = trimRange(doc, { from, to });
		if (trimmed) pieces.push(trimmed);
	}

	return pieces;
}

function delimiterMarks(node: SyntaxNode, format: InlineFormat): Range[] {
	const marks = node.getChildren(FORMAT_MARK_NAMES[format]);
	if (marks.length < 2) return [];
	return [
		{ from: marks[0].from, to: marks[0].to },
		{ from: marks[marks.length - 1].from, to: marks[marks.length - 1].to }
	];
}

function containingNode(nodes: SyntaxNode[], piece: Range): SyntaxNode | undefined {
	let best: SyntaxNode | undefined;
	for (const node of nodes) {
		if (node.from > piece.from || node.to < piece.to) continue;
		if (!best || node.to - node.from < best.to - best.from) best = node;
	}
	return best;
}

function isFormatActive(doc: Text, blocks: Range[], nodes: SyntaxNode[], range: Range): boolean {
	const pieces = selectedPieces(doc, blocks, range);
	return pieces.length > 0 && pieces.every((piece) => containingNode(nodes, piece) !== undefined);
}

function codeDelimiter(content: string): { open: string; close: string } {
	let longestRun = 0;
	for (const match of content.matchAll(/`+/g)) {
		longestRun = Math.max(longestRun, match[0].length);
	}

	const fence = '`'.repeat(longestRun + 1);
	const pad =
		content.startsWith('`') ||
		content.endsWith('`') ||
		content.startsWith(' ') ||
		content.endsWith(' ')
			? ' '
			: '';
	return { open: `${fence}${pad}`, close: `${pad}${fence}` };
}

function delimiterFor(format: InlineFormat, content: string): { open: string; close: string } {
	switch (format) {
		case 'bold':
			return { open: '**', close: '**' };
		case 'italic':
			return { open: '*', close: '*' };
		case 'highlight':
			return { open: '==', close: '==' };
		case 'code':
			return codeDelimiter(content);
	}
}

function stripInnerMarks(
	content: string,
	range: Range,
	nodes: SyntaxNode[],
	format: InlineFormat
): string {
	const marks = new Map<string, Range>();
	for (const node of nodes) {
		if (node.from < range.from || node.to > range.to) continue;
		for (const mark of delimiterMarks(node, format)) {
			if (mark.from >= range.from && mark.to <= range.to) {
				marks.set(`${mark.from}:${mark.to}`, mark);
			}
		}
	}

	let result = content;
	for (const mark of [...marks.values()].sort((a, b) => b.from - a.from)) {
		const from = mark.from - range.from;
		const to = mark.to - range.from;
		result = result.slice(0, from) + result.slice(to);
	}
	return result;
}

function parseListLine(text: string): {
	indent: string;
	kind: ListType | null;
	checked: boolean;
	body: string;
} {
	const indent = /^[ \t]*/.exec(text)?.[0] ?? '';
	const rest = text.slice(indent.length);
	const marker = /^([-*+]|\d+[.)])(?:[ \t]+|$)/.exec(rest);

	if (!marker) return { indent, kind: null, checked: false, body: rest };

	const after = rest.slice(marker[0].length);
	if (/^\d/.test(marker[1])) {
		return { indent, kind: 'numbered', checked: false, body: after };
	}

	const task = /^\[([ xX])\](?:[ \t]+|$)/.exec(after);
	if (task) {
		return {
			indent,
			kind: 'task',
			checked: task[1].toLowerCase() === 'x',
			body: after.slice(task[0].length)
		};
	}

	return { indent, kind: 'bullet', checked: false, body: after };
}

function selectedLines(doc: Text, range: Range) {
	const first = doc.lineAt(range.from);
	let lastNumber = first.number;

	if (range.to > range.from) {
		const endLine = doc.lineAt(range.to);
		lastNumber =
			endLine.from === range.to && endLine.number > first.number
				? endLine.number - 1
				: endLine.number;
	}

	const lines = [];
	for (let number = first.number; number <= lastNumber; number += 1) {
		lines.push(doc.line(number));
	}
	return lines;
}

function lineOverlapsProtected(line: Range, protectedRanges: Range[]): boolean {
	return protectedRanges.some((range) => intersects(range, line));
}

function activeListTypeForRange(doc: Text, tree: Tree, range: Range): ListType | null {
	const protectedRanges = getNodesNamed(tree, (name) => PROTECTED_LINE_NAMES.has(name)).map(
		(node) => ({ from: node.from, to: node.to })
	);
	const lines = selectedLines(doc, range).filter(
		(line) => line.text.trim().length > 0 && !lineOverlapsProtected(line, protectedRanges)
	);
	if (lines.length === 0) return null;

	const parsed = lines.map((line) => parseListLine(line.text));
	const first = parsed[0].kind;
	if (!first || parsed.some((entry) => entry.kind !== first)) return null;
	return first;
}

/** Analyses the current selection for the popover toolbar. */
export function getSelectionPopoverInfo(state: EditorState): SelectionPopoverInfo | null {
	const ranges = state.selection.ranges.filter((range) => range.from !== range.to);
	if (ranges.length === 0) return null;
	if (ranges.every((range) => !state.doc.sliceString(range.from, range.to).trim())) return null;

	const tree = syntaxTree(state);
	const blocks = getTextBlocks(tree);
	const codeBlocks = getNodesNamed(tree, (name) => CODE_BLOCK_NAMES.has(name));
	const tables = getNodesNamed(tree, (name) => name === 'Table');

	const inCodeBlock = ranges.every((range) =>
		codeBlocks.some((node) => node.from <= range.from && node.to >= range.to)
	);
	const touchesTable = ranges.some((range) =>
		tables.some((node) => intersects(range, { from: node.from, to: node.to }))
	);
	const canInline = ranges.some((range) => selectedPieces(state.doc, blocks, range).length > 0);

	const firstRange = ranges[0];
	const inline = {} as Record<InlineFormat, boolean>;
	for (const format of Object.keys(FORMAT_NODE_NAMES) as InlineFormat[]) {
		const nodes = getNodesNamed(tree, (name) => name === FORMAT_NODE_NAMES[format]);
		inline[format] = isFormatActive(state.doc, blocks, nodes, firstRange);
	}

	const singleRange = ranges.length === 1;
	const list =
		singleRange && !inCodeBlock && !touchesTable
			? activeListTypeForRange(state.doc, tree, firstRange)
			: null;

	return { singleRange, inCodeBlock, touchesTable, canInline, inline, list };
}

/** Toggles one inline format independently across every selected range. */
export function toggleInlineFormat(format: InlineFormat): StateCommand {
	return ({ state, dispatch }) => {
		const ranges = state.selection.ranges.filter((range) => range.from !== range.to);
		if (ranges.length === 0) return false;

		const tree = syntaxTree(state);
		const blocks = getTextBlocks(tree);
		const nodes = getNodesNamed(tree, (name) => name === FORMAT_NODE_NAMES[format]);
		const firstPieces = selectedPieces(state.doc, blocks, ranges[0]);
		if (firstPieces.length === 0) return false;

		const active = isFormatActive(state.doc, blocks, nodes, ranges[0]);
		const changes: TextChange[] = [];
		const wraps: { from: number; to: number; openLength: number; closeLength: number }[] = [];

		if (active) {
			const removals = new Map<string, TextChange>();
			for (const range of ranges) {
				for (const piece of selectedPieces(state.doc, blocks, range)) {
					const node = containingNode(nodes, piece);
					if (!node) continue;
					for (const mark of delimiterMarks(node, format)) {
						removals.set(`${mark.from}:${mark.to}`, { ...mark, insert: '' });
					}
				}
			}
			changes.push(...removals.values());
		} else {
			for (const range of ranges) {
				for (const piece of selectedPieces(state.doc, blocks, range)) {
					const content = stripInnerMarks(
						state.doc.sliceString(piece.from, piece.to),
						piece,
						nodes,
						format
					);
					if (!content) continue;
					const delimiter = delimiterFor(format, content);
					changes.push({
						from: piece.from,
						to: piece.to,
						insert: `${delimiter.open}${content}${delimiter.close}`
					});
					wraps.push({
						from: piece.from,
						to: piece.to,
						openLength: delimiter.open.length,
						closeLength: delimiter.close.length
					});
				}
			}
		}

		if (changes.length === 0) return false;
		changes.sort((a, b) => a.from - b.from || a.to - b.to);

		const changeSet = state.changes(changes);
		const mapped = ranges.map((range) => {
			let from = changeSet.mapPos(range.from, 1);
			let to = changeSet.mapPos(range.to, -1);
			for (const wrap of wraps) {
				if (range.from === wrap.from) from += wrap.openLength;
				if (range.to === wrap.to) to -= wrap.closeLength;
			}
			return EditorSelection.range(Math.min(from, to), Math.max(from, to));
		});

		dispatch(
			state.update({
				changes: changeSet,
				selection: EditorSelection.create(
					mapped,
					Math.min(state.selection.mainIndex, mapped.length - 1)
				)
			})
		);
		return true;
	};
}

export const toggleBold = toggleInlineFormat('bold');
export const toggleItalic = toggleInlineFormat('italic');
export const toggleInlineCode = toggleInlineFormat('code');
export const toggleHighlight = toggleInlineFormat('highlight');

/** Sets or clears one list type across the selected lines of a single range. */
export function setListType(type: ListType): StateCommand {
	return ({ state, dispatch }) => {
		const ranges = state.selection.ranges.filter((range) => range.from !== range.to);
		if (ranges.length !== 1) return false;

		const range = ranges[0];
		const tree = syntaxTree(state);
		const protectedRanges = getNodesNamed(tree, (name) => PROTECTED_LINE_NAMES.has(name)).map(
			(node) => ({ from: node.from, to: node.to })
		);
		const selected = selectedLines(state.doc, range).filter(
			(line) => line.text.trim().length > 0 && !lineOverlapsProtected(line, protectedRanges)
		);
		if (selected.length === 0) return false;

		const parsed = selected.map((line) => parseListLine(line.text));
		const firstKind = parsed[0].kind;
		const active = firstKind !== null && parsed.every((entry) => entry.kind === firstKind);
		const clearToParagraph = active && firstKind === type;

		const changes: TextChange[] = [];
		let counter = 1;

		for (let index = 0; index < selected.length; index += 1) {
			const line = selected[index];
			const entry = parsed[index];
			let next: string;

			if (clearToParagraph) {
				next = `${entry.indent}${entry.body}`;
			} else if (type === 'bullet') {
				next = `${entry.indent}- ${entry.body}`;
			} else if (type === 'task') {
				const checked = entry.kind === 'task' && entry.checked;
				next = `${entry.indent}- [${checked ? 'x' : ' '}] ${entry.body}`;
			} else {
				next = `${entry.indent}${counter}. ${entry.body}`;
				counter += 1;
			}

			if (next !== line.text) {
				changes.push({ from: line.from, to: line.to, insert: next });
			}
		}

		if (changes.length === 0) return false;

		const changeSet = state.changes(changes);
		dispatch(
			state.update({
				changes: changeSet,
				selection: state.selection.map(changeSet, 1)
			})
		);
		return true;
	};
}

export const setBulletList = setListType('bullet');
export const setNumberedList = setListType('numbered');
export const setTaskList = setListType('task');
