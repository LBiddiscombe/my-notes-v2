import type { KeyBinding } from '@codemirror/view';
import {
	EditorSelection,
	countColumn,
	type EditorState,
	type StateCommand
} from '@codemirror/state';
import { getIndentUnit, indentString, indentUnit, syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import { readNote, setTaskCompletedDate, toggleTask } from '#lib/noteSyntax';

export const cycleListType: StateCommand = ({ state, dispatch }) => {
	if (state.readOnly) return false;

	const { from } = state.selection.main;
	const line = state.doc.lineAt(from);
	const match = line.text.match(/^(\s*)([-*])(?: \[([ xX])\])? (.*)$/);
	if (!match) return false;

	const [, indent, bullet, stateMarker, content] = match;
	const isBullet = stateMarker === undefined;
	const isChecked = stateMarker?.toLowerCase() === 'x';
	const doc = state.doc.toString();
	const task = isBullet
		? undefined
		: readNote(doc).tasks.find((candidate) => candidate.line === line.number - 1);

	if (!isBullet && !task) return false;

	let changes: readonly { from: number; to: number; insert: string }[] | undefined;
	let nextPrefix: string;
	let nextContent: string;

	if (isBullet) {
		nextPrefix = `${indent}${bullet} [ ] `;
		nextContent = content;
	} else if (!isChecked) {
		const result = toggleTask(doc, task!.index);
		const lineText = result.markdown.split(/\r?\n/)[line.number - 1] ?? '';
		const toggled = lineText.match(/^(\s*[-*]) \[[ xX]\] (.*)$/);

		if (!toggled) return false;
		nextPrefix = `${toggled[1]} [x] `;
		nextContent = toggled[2];
		changes = result.changes;
	} else {
		const cleared = setTaskCompletedDate(doc, task!.index, null).markdown;
		const lineText = cleared.split(/\r?\n/)[line.number - 1] ?? '';
		const clearedTask = lineText.match(/^(\s*)([-*]) \[[ xX]\] (.*)$/);

		if (!clearedTask) return false;
		nextPrefix = `${clearedTask[1]}${clearedTask[2]} `;
		nextContent = clearedTask[3];
	}

	changes ??= [{ from: line.from, to: line.to, insert: `${nextPrefix}${nextContent}` }];

	const oldPrefixLength = indent.length + (isBullet ? 2 : 6);
	const cursorInContent = Math.max(0, Math.min(from - line.from - oldPrefixLength, content.length));
	const newContentStart = line.from + nextPrefix.length;

	dispatch(
		state.update({
			changes,
			selection: EditorSelection.cursor(
				newContentStart + Math.min(cursorInContent, nextContent.length)
			)
		})
	);

	return true;
};

const cycleTextEmphasis: StateCommand = ({ state, dispatch }) => {
	if (state.readOnly) return false;

	const emphasisMarkers = ['', '**', '*', '***'];

	const transaction = state.changeByRange(({ from, to }) => {
		if (from === to) return { range: EditorSelection.range(from, to) };

		let start = from;
		let end = to;

		while (start > 0 && state.doc.sliceString(start - 1, start) === '*') start--;
		while (end < state.doc.length && state.doc.sliceString(end, end + 1) === '*') end++;

		const text = state.doc.sliceString(start, end);
		const match = text.match(/^(\*{0,3})(.*?)(\*{0,3})$/);

		if (!match) return { range: EditorSelection.range(from, to) };

		const [, startMarker, core, endMarker] = match;
		const currentMarker = startMarker === endMarker ? startMarker : '';
		const nextMarker =
			emphasisMarkers[(emphasisMarkers.indexOf(currentMarker) + 1) % emphasisMarkers.length];

		const newText = `${nextMarker}${core}${nextMarker}`;

		return {
			changes: { from: start, to: end, insert: newText },
			range: EditorSelection.range(
				start + nextMarker.length,
				start + core.length + nextMarker.length
			)
		};
	});

	if (transaction.changes.empty) return false;
	dispatch(state.update(transaction));

	return true;
};

function fencedCodeAt(state: EditorState, pos: number): SyntaxNode | null {
	const find = (at: number, side: -1 | 1) => {
		let node: SyntaxNode | null = syntaxTree(state).resolveInner(at, side);
		while (node && node.name !== 'FencedCode') node = node.parent;
		return node;
	};

	const atPos = find(pos, 1);
	if (atPos) return atPos;

	// The cursor at the very end of a closing fence resolves outside the node.
	if (pos === 0) return null;
	const before = find(pos - 1, -1);
	return before?.to === pos ? before : null;
}

const selectFencedCode: StateCommand = ({ state, dispatch }) => {
	const range = state.selection.main;
	if (state.selection.ranges.length !== 1) return false;

	const fenced = fencedCodeAt(state, range.from);
	if (!fenced || range.to > fenced.to) return false;

	const openLine = state.doc.lineAt(fenced.from);
	const contentFrom =
		openLine.number < state.doc.lines ? state.doc.line(openLine.number + 1).from : openLine.to;

	let closeFrom: number | null = null;
	for (let child = fenced.firstChild; child; child = child.nextSibling) {
		if (child.name === 'CodeMark' && child.from > fenced.from) closeFrom = child.from;
	}
	const closeLine = closeFrom === null ? null : state.doc.lineAt(closeFrom);
	const contentTo =
		closeLine && closeLine.number > openLine.number + 1
			? state.doc.line(closeLine.number - 1).to
			: closeFrom === null
				? fenced.to
				: contentFrom;

	// An empty fenced block has no inner range to select first.
	const content = contentFrom < contentTo ? { from: contentFrom, to: contentTo } : null;

	if (content && range.from === content.from && range.to === content.to) {
		dispatch(state.update({ selection: EditorSelection.single(fenced.from, fenced.to) }));
		return true;
	}

	if (range.from === fenced.from && range.to === fenced.to) {
		dispatch(state.update({ selection: EditorSelection.single(0, state.doc.length) }));
		return true;
	}

	if (range.from === 0 && range.to === state.doc.length) return true;

	const target = content ?? { from: fenced.from, to: fenced.to };
	dispatch(state.update({ selection: EditorSelection.single(target.from, target.to) }));
	return true;
};

function listItemAt(state: EditorState, pos: number): SyntaxNode | null {
	const tree = syntaxTree(state);
	const candidates: SyntaxNode[] = [];

	for (const side of [-1, 1] as const) {
		let node: SyntaxNode | null = tree.resolveInner(pos, side);
		while (node && node.name !== 'ListItem') node = node.parent;
		if (node) candidates.push(node);
	}

	let best: SyntaxNode | null = null;
	let bestSpan = Infinity;
	for (const item of candidates) {
		const startLine = state.doc.lineAt(item.from);
		const endLine = state.doc.lineAt(item.to);
		if (pos < startLine.from || pos > endLine.to) continue;
		const span = endLine.to - startLine.from;
		if (span < bestSpan) {
			best = item;
			bestSpan = span;
		}
	}

	return best;
}

const moveListItem = (direction: -1 | 1): StateCommand => {
	return ({ state, dispatch }) => {
		if (state.readOnly) return false;
		if (state.selection.ranges.length !== 1) return false;

		const range = state.selection.main;
		const item = listItemAt(state, range.head);
		if (!item) return false;

		const blockFrom = state.doc.lineAt(item.from).from;
		const blockTo = state.doc.lineAt(item.to).to;
		if (range.from < blockFrom || range.to > blockTo) return false;

		const sibling = direction < 0 ? item.prevSibling : item.nextSibling;
		if (!sibling || sibling.name !== 'ListItem') return true;

		const siblingFrom = state.doc.lineAt(sibling.from).from;
		const siblingTo = state.doc.lineAt(sibling.to).to;
		const itemText = state.doc.sliceString(blockFrom, blockTo);
		const siblingText = state.doc.sliceString(siblingFrom, siblingTo);

		let changes: { from: number; to: number; insert: string };
		let delta: number;

		if (direction < 0) {
			const gap = state.doc.sliceString(siblingTo, blockFrom);
			changes = { from: siblingFrom, to: blockTo, insert: itemText + gap + siblingText };
			delta = siblingFrom - blockFrom;
		} else {
			const gap = state.doc.sliceString(blockTo, siblingFrom);
			changes = { from: blockFrom, to: siblingTo, insert: siblingText + gap + itemText };
			delta = siblingText.length + gap.length;
		}

		dispatch(
			state.update({
				changes,
				selection: EditorSelection.single(range.anchor + delta, range.head + delta),
				scrollIntoView: true,
				userEvent: 'move.line'
			})
		);
		return true;
	};
};

const moveListItemUp = moveListItem(-1);
const moveListItemDown = moveListItem(1);

function leadingWhitespace(text: string): string {
	return /^[ \t]*/.exec(text)?.[0] ?? '';
}

type DocLine = ReturnType<EditorState['doc']['lineAt']>;

function replaceLineIndent(line: DocLine, columns: number) {
	const leading = leadingWhitespace(line.text);
	return {
		from: line.from,
		to: line.from + leading.length,
		insert: ' '.repeat(columns)
	};
}

/** Finds the list item whose marker starts on this line, independent of caret position. */
function listItemMarkerOnLine(state: EditorState, line: DocLine): SyntaxNode | null {
	let item: SyntaxNode | null = null;

	syntaxTree(state).iterate({
		from: line.from,
		to: line.to,
		enter(node) {
			if (item || node.name !== 'ListMark') return;

			const parent = node.node.parent;
			const list = parent?.parent;
			if (
				parent?.name === 'ListItem' &&
				(list?.name === 'BulletList' || list?.name === 'OrderedList') &&
				state.doc.lineAt(node.from).from === line.from
			) {
				item = parent;
				return false;
			}
		}
	});

	return item;
}

/** Continuation lines belong to a list item even though they have no marker on the line. */
function listItemContainingLine(state: EditorState, line: DocLine): SyntaxNode | null {
	let node: SyntaxNode | null = syntaxTree(state).resolveInner(line.from, 1);
	while (node && node.name !== 'ListItem') node = node.parent;
	if (!node) return null;
	return line.from >= node.from && line.from <= node.to ? node : null;
}

function selectedLines(state: EditorState): DocLine[] {
	const lines = new Map<number, DocLine>();

	for (const range of state.selection.ranges) {
		for (let pos = range.from; pos <= range.to;) {
			const line = state.doc.lineAt(pos);
			if (range.empty || range.to > line.from) lines.set(line.number, line);
			if (line.to >= range.to) break;
			pos = line.to + 1;
		}
	}

	return [...lines.values()].sort((a, b) => a.number - b.number);
}

function structuralDelta(
	state: EditorState,
	item: SyntaxNode,
	line: DocLine,
	direction: 1 | -1
): number {
	const currentColumns = countColumn(leadingWhitespace(line.text), state.tabSize);

	if (direction > 0) {
		const previous = item.prevSibling;
		if (!previous || previous.name !== 'ListItem') return 0;

		const marker = previous.getChild('ListMark');
		if (!marker) return 0;

		const previousLine = state.doc.lineAt(previous.from);
		const markerEnd = marker.to - previousLine.from;
		const gap = leadingWhitespace(previousLine.text.slice(markerEnd));
		const targetColumns = countColumn(
			previousLine.text.slice(0, markerEnd + gap.length),
			state.tabSize
		);
		return Math.max(0, targetColumns - currentColumns);
	}

	const parentItem = item.parent?.parent;
	if (!parentItem || parentItem.name !== 'ListItem') return 0;

	const parentLine = state.doc.lineAt(parentItem.from);
	const targetColumns = countColumn(leadingWhitespace(parentLine.text), state.tabSize);
	return Math.min(0, targetColumns - currentColumns);
}

function defaultIndentChange(state: EditorState, line: DocLine, direction: 1 | -1) {
	if (direction > 0) {
		return { from: line.from, insert: state.facet(indentUnit) };
	}

	const space = leadingWhitespace(line.text);
	if (!space) return null;

	const columns = countColumn(space, state.tabSize);
	const insert = indentString(state, Math.max(0, columns - getIndentUnit(state)));
	let keep = 0;
	while (
		keep < space.length &&
		keep < insert.length &&
		space.charCodeAt(keep) === insert.charCodeAt(keep)
	) {
		keep++;
	}
	if (keep === space.length) return null;
	return {
		from: line.from + keep,
		to: line.from + space.length,
		insert: insert.slice(keep)
	};
}

const adjustListIndent =
	(direction: 1 | -1): StateCommand =>
	({ state, dispatch }) => {
		if (state.readOnly) return false;

		const selected = selectedLines(state).map((line) => ({
			line,
			marker: listItemMarkerOnLine(state, line)
		}));

		let hasListLine = false;
		for (const { line, marker } of selected) {
			if (marker || listItemContainingLine(state, line)) hasListLine = true;
		}
		if (!hasListLine) return false;

		const itemDeltas: { item: SyntaxNode; delta: number }[] = [];
		for (const { line, marker } of selected) {
			if (!marker) continue;
			const delta = structuralDelta(state, marker, line, direction);
			if (delta !== 0) itemDeltas.push({ item: marker, delta });
		}

		// Moving an item moves its whole subtree by the same delta so nested
		// content keeps its relative indentation. Selected items add their own
		// delta, which lets a selected parent and child both move one level.
		const deltaByLine = new Map<number, number>();
		for (const { item, delta } of itemDeltas) {
			const first = state.doc.lineAt(item.from).number;
			const last = state.doc.lineAt(Math.min(item.to, state.doc.length)).number;
			for (let number = first; number <= last; number += 1) {
				deltaByLine.set(number, (deltaByLine.get(number) ?? 0) + delta);
			}
		}

		const changes: { from: number; to?: number; insert: string }[] = [];
		for (const [number, delta] of deltaByLine) {
			const line = state.doc.line(number);
			if (!line.text.trim()) continue;

			const currentColumns = countColumn(leadingWhitespace(line.text), state.tabSize);
			const nextColumns = Math.max(0, currentColumns + delta);
			if (nextColumns === currentColumns) continue;
			changes.push(replaceLineIndent(line, nextColumns));
		}

		for (const { line, marker } of selected) {
			if (marker || deltaByLine.has(line.number)) continue;
			if (listItemContainingLine(state, line)) continue;

			const change = defaultIndentChange(state, line, direction);
			if (change) changes.push(change);
		}

		if (changes.length === 0) return true;

		changes.sort((a, b) => a.from - b.from);
		const changeSet = state.changes(changes);
		dispatch(
			state.update({
				changes: changeSet,
				selection: state.selection.map(changeSet, 1),
				userEvent: direction > 0 ? 'input.indent' : 'delete.dedent',
				scrollIntoView: true
			})
		);
		return true;
	};

export const indentListItem = adjustListIndent(1);
export const dedentListItem = adjustListIndent(-1);

export const wysiwygKeymap: readonly KeyBinding[] = [
	{ key: 'Mod-a', run: selectFencedCode },
	{ key: 'Alt-ArrowUp', run: moveListItemUp },
	{ key: 'Alt-ArrowDown', run: moveListItemDown },
	{ key: 'Tab', run: indentListItem },
	{ key: 'Shift-Tab', run: dedentListItem },
	{ key: 'Mod-Enter', run: cycleListType },
	{ key: 'Mod-b', run: cycleTextEmphasis }
];
