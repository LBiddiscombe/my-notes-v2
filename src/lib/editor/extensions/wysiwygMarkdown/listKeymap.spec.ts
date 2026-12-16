import { describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, type StateCommand } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { dedentListItem, indentListItem } from './keyMap';
import { orderedListNumbering } from './orderedLists';

function press(doc: string, selection: EditorSelection, command: StateCommand): EditorState {
	let state = EditorState.create({
		doc,
		selection,
		extensions: [
			EditorState.allowMultipleSelections.of(true),
			markdown({ base: markdownLanguage }),
			orderedListNumbering
		]
	});

	command({
		state,
		dispatch(transaction) {
			state = transaction.state;
		}
	});

	return state;
}

function caretAt(doc: string, text: string): EditorSelection {
	const position = doc.indexOf(text);
	if (position < 0) throw new Error(`Missing text: ${text}`);
	return EditorSelection.single(position);
}

describe('list Tab and Shift-Tab', () => {
	it('nests from the start of the line before the marker and no-ops on repeat', () => {
		const doc = '1. one\n2. two\n3. three';
		const afterIndent = press(doc, caretAt(doc, '2. two'), indentListItem);
		expect(afterIndent.doc.toString()).toBe('1. one\n   1. two\n2. three');

		const afterSecondIndent = press(
			afterIndent.doc.toString(),
			EditorSelection.single(afterIndent.selection.main.from),
			indentListItem
		);
		expect(afterSecondIndent.doc.toString()).toBe('1. one\n   1. two\n2. three');

		const afterDedent = press(
			afterSecondIndent.doc.toString(),
			EditorSelection.single(afterSecondIndent.selection.main.from),
			dedentListItem
		);
		expect(afterDedent.doc.toString()).toBe(doc);
	});

	it('leaves first and top-level items unchanged instead of raw-indenting them', () => {
		const doc = '1. one\n- bullet';
		for (const command of [indentListItem, dedentListItem]) {
			const afterTab = press(doc, caretAt(doc, '1. one'), command);
			expect(afterTab.doc.toString()).toBe(doc);

			const afterBullet = press(doc, caretAt(doc, '- bullet'), command);
			expect(afterBullet.doc.toString()).toBe(doc);
		}
	});

	it('moves the whole subtree with an item and renumbers', () => {
		const doc = '1. a\n2. b\n   1. child\n3. c';
		const afterIndent = press(doc, caretAt(doc, '2. b'), indentListItem);
		expect(afterIndent.doc.toString()).toBe('1. a\n   1. b\n      1. child\n2. c');

		const afterDedent = press(
			afterIndent.doc.toString(),
			EditorSelection.single(afterIndent.selection.main.from),
			dedentListItem
		);
		expect(afterDedent.doc.toString()).toBe(doc);
	});

	it('applies structural indentation to list lines and default indentation to plain lines', () => {
		const doc = '1. one\n2. two\n\nparagraph';
		const selection = EditorSelection.single(0, doc.length);
		const afterIndent = press(doc, selection, indentListItem);
		expect(afterIndent.doc.toString()).toBe('1. one\n   1. two\n  \n  paragraph');

		const afterDedent = press(
			afterIndent.doc.toString(),
			EditorSelection.single(0, afterIndent.doc.length),
			dedentListItem
		);
		expect(afterDedent.doc.toString()).toBe(doc);
	});

	it('moves a selected parent and child one level each', () => {
		const doc = '1. a\n2. b\n   1. child';
		const selection = EditorSelection.single(doc.indexOf('2. b'), doc.length);
		const afterIndent = press(doc, selection, indentListItem);
		expect(afterIndent.doc.toString()).toBe('1. a\n   1. b\n      1. child');
	});

	it('treats list continuation lines as structural no-ops', () => {
		const doc = '- item\n  continuation';
		expect(press(doc, caretAt(doc, '  continuation'), indentListItem).doc.toString()).toBe(doc);
		expect(press(doc, caretAt(doc, '  continuation'), dedentListItem).doc.toString()).toBe(doc);
	});
});
