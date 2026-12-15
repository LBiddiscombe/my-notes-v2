import type { KeyBinding } from '@codemirror/view';
import { EditorSelection, type EditorState, type StateCommand } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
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

	const emphasisMarkers = ['', '*', '**', '***'];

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

export const wysiwygKeymap: readonly KeyBinding[] = [
	{ key: 'Mod-a', run: selectFencedCode },
	{ key: 'Mod-Enter', run: cycleListType },
	{ key: 'Mod-b', run: cycleTextEmphasis }
];
