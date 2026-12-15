import { markdownLanguage } from '@codemirror/lang-markdown';
import { ChangeSet, EditorState, StateEffect, Transaction } from '@codemirror/state';
import type { SyntaxNode, Tree } from '@lezer/common';

export interface OrderedListNumberChange {
	from: number;
	to: number;
	insert: string;
}

export interface OrderedListMarkInfo {
	number: number;
	delimiter: '.' | ')';
	label: string;
	digitsFrom: number;
	digitsTo: number;
	markerFrom: number;
	markerTo: number;
}

function listItemIndex(item: SyntaxNode): number {
	let index = 1;
	for (let previous = item.prevSibling; previous; previous = previous.prevSibling) {
		if (previous.name === 'ListItem') index += 1;
	}
	return index;
}

function orderedAncestorPath(list: SyntaxNode): number[] {
	const path: number[] = [];
	for (let ancestor = list.parent; ancestor; ancestor = ancestor.parent) {
		if (ancestor.name === 'ListItem' && ancestor.parent?.name === 'OrderedList') {
			path.unshift(listItemIndex(ancestor));
		}
	}
	return path;
}

function parseMarker(markerText: string): { digitCount: number; delimiter: '.' | ')' } | null {
	const match = /^(\d+)([.)])$/.exec(markerText);
	if (!match) return null;
	return {
		digitCount: match[1].length,
		delimiter: match[2] as '.' | ')'
	};
}

/** Resolves the local number and hierarchical display label for one ListMark. */
export function orderedListMarkInfo(
	mark: SyntaxNode,
	markerText: string
): OrderedListMarkInfo | null {
	if (mark.name !== 'ListMark') return null;
	const item = mark.parent;
	const list = item?.parent;
	if (!item || item.name !== 'ListItem' || list?.name !== 'OrderedList') return null;

	const marker = parseMarker(markerText);
	if (!marker) return null;

	const number = listItemIndex(item);
	const path = [...orderedAncestorPath(list), number];

	return {
		number,
		delimiter: marker.delimiter,
		label: `${path.join('.')}${marker.delimiter}`,
		digitsFrom: mark.from,
		digitsTo: mark.from + marker.digitCount,
		markerFrom: mark.from,
		markerTo: mark.to
	};
}

function orderedListMarks(tree: Tree, source: string): OrderedListMarkInfo[] {
	const marks: OrderedListMarkInfo[] = [];

	tree.iterate({
		enter(node) {
			if (node.name !== 'OrderedList') return;
			for (const item of node.node.getChildren('ListItem')) {
				const mark = item.getChild('ListMark');
				if (!mark) continue;
				const info = orderedListMarkInfo(mark, source.slice(mark.from, mark.to));
				if (info) marks.push(info);
			}
		}
	});

	marks.sort((a, b) => a.markerFrom - b.markerFrom);
	return marks;
}

/**
 * Markdown keeps ordered-list source sequential within each list. Nested list
 * labels are derived for display, so only the local number is rewritten here.
 */
export function normalizeOrderedListChanges(source: string): OrderedListNumberChange[] {
	const tree = markdownLanguage.parser.parse(source);
	const changes: OrderedListNumberChange[] = [];

	for (const info of orderedListMarks(tree, source)) {
		const current = source.slice(info.digitsFrom, info.digitsTo);
		const expected = String(info.number);
		if (current !== expected) {
			changes.push({ from: info.digitsFrom, to: info.digitsTo, insert: expected });
		}
	}

	return changes;
}

/**
 * Renumbers every ordered list after each document change. The normalization
 * is composed into the same transaction so it shares undo history and keeps
 * selection positions mapped.
 */
export const orderedListNumbering = EditorState.transactionFilter.of((transaction) => {
	if (!transaction.docChanged) return transaction;
	if (transaction.isUserEvent('undo') || transaction.isUserEvent('redo')) return transaction;

	const source = transaction.newDoc.toString();
	const changes = normalizeOrderedListChanges(source);
	if (changes.length === 0) return transaction;

	const normalization = ChangeSet.of(changes, transaction.newDoc.length);
	const userEvent = transaction.annotation(Transaction.userEvent);
	const time = transaction.annotation(Transaction.time);
	const addToHistory = transaction.annotation(Transaction.addToHistory);

	return {
		changes: transaction.changes.compose(normalization),
		selection: transaction.newSelection.map(normalization),
		effects: StateEffect.mapEffects(transaction.effects, normalization),
		annotations: [
			...(userEvent === undefined ? [] : [Transaction.userEvent.of(userEvent)]),
			...(time === undefined ? [] : [Transaction.time.of(time)]),
			...(addToHistory === undefined ? [] : [Transaction.addToHistory.of(addToHistory)])
		],
		scrollIntoView: transaction.scrollIntoView
	};
});
