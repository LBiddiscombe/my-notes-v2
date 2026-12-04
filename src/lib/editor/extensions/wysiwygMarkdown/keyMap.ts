import type { KeyBinding } from '@codemirror/view';
import { EditorSelection, type StateCommand } from '@codemirror/state';
import { todayISO } from '#lib/utils/date';

const COMPLETED_RE = /\s*@completed\(\d{4}-\d{2}-\d{2}\)/g;

export const cycleListType: StateCommand = ({ state, dispatch }) => {
	if (state.readOnly) return false;

	const { from } = state.selection.main;
	const line = state.doc.lineAt(from);
	const match = line.text.match(/^(\s*)([-*])(?: \[([ xX])\])? (.*)$/);
	if (!match) return false;

	const [, indent, bullet, stateMarker, content] = match;
	const isBullet = stateMarker === undefined;
	const isChecked = stateMarker?.toLowerCase() === 'x';

	const nextPrefix = isBullet ? `${bullet} [ ] ` : isChecked ? `${bullet} ` : `${bullet} [x] `;

	let nextContent = content.replace(COMPLETED_RE, '');
	if (!isBullet && !isChecked) {
		nextContent = `${nextContent.trimEnd()} @completed(${todayISO()})`.trimEnd();
	}

	const markerStart = line.from + indent.length;
	const oldPrefixLength = isBullet ? 2 : 6;
	const cursorInContent = Math.max(
		0,
		Math.min(from - (markerStart + oldPrefixLength), content.length)
	);
	const newContentStart = markerStart + nextPrefix.length;
	const insert = `${indent}${nextPrefix}${nextContent}`;

	dispatch(
		state.update({
			changes: { from: line.from, to: line.to, insert },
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

export const wysiwygKeymap: readonly KeyBinding[] = [
	{ key: 'Mod-Enter', run: cycleListType },
	{ key: 'Mod-b', run: cycleTextEmphasis }
];
