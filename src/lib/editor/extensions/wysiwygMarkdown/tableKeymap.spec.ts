import { describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, type StateCommand } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { selectTable, tableNextCell, tablePreviousCell } from './tableKeymap';

function press(
	doc: string,
	selection: EditorSelection,
	command: StateCommand
): { state: EditorState; handled: boolean } {
	let state = EditorState.create({
		doc,
		selection,
		extensions: [EditorState.allowMultipleSelections.of(true), markdown({ base: markdownLanguage })]
	});

	const handled = command({
		state,
		dispatch(transaction) {
			state = transaction.state;
		}
	});

	return { state, handled };
}

function caretAt(doc: string, text: string): EditorSelection {
	const position = doc.indexOf(text);
	if (position < 0) throw new Error(`Missing text: ${text}`);
	return EditorSelection.single(position);
}

const table = '| a | b |\n| --- | --- |\n| c | d |';

describe('table Tab and Shift-Tab', () => {
	it('moves across header and body cells in document order', () => {
		const first = press(table, caretAt(table, 'a'), tableNextCell);
		expect(first.handled).toBe(true);
		expect(first.state.sliceDoc(first.state.selection.main.head)).toMatch(/^\s*\|/);
		expect(first.state.selection.main.head).toBe(table.indexOf('b') + 'b'.length);

		const body = press(
			table,
			EditorSelection.single(first.state.selection.main.head),
			tableNextCell
		);
		expect(body.state.selection.main.head).toBe(table.indexOf('| c |') + 3);

		const next = press(table, EditorSelection.single(table.indexOf(' d ') + 2), tableNextCell);
		expect(next.state.doc.toString()).toBe(`${table}\n|  |  |`);
		expect(next.state.selection.main.head).toBe(
			next.state.doc.toString().lastIndexOf('|  |  |') + 2
		);
	});

	it('inserts the first body row from a header-only table', () => {
		const header = '| a | b |\n| --- | --- |';
		const result = press(header, EditorSelection.single(header.indexOf('b') + 1), tableNextCell);
		expect(result.state.doc.toString()).toBe(`${header}\n|  |  |`);
		expect(result.state.selection.main.head).toBe(
			result.state.doc.toString().lastIndexOf('|  |  |') + 2
		);
	});

	it('inserts a row when tabbing from the delimiter row of a header-only table', () => {
		const header = '| a | b |\n| --- | --- |';
		const result = press(header, caretAt(header, '---'), tableNextCell);
		expect(result.state.doc.toString()).toBe(`${header}\n|  |  |`);
	});

	it('moves backwards and stays on the first cell', () => {
		const backwards = press(
			table,
			EditorSelection.single(table.indexOf(' d ') + 2),
			tablePreviousCell
		);
		expect(backwards.state.selection.main.head).toBe(table.indexOf('| c |') + 3);

		const delimiter = press(table, caretAt(table, '---'), tablePreviousCell);
		expect(delimiter.state.selection.main.head).toBe(table.indexOf('b') + 1);

		const delimiterForward = press(table, caretAt(table, '---'), tableNextCell);
		expect(delimiterForward.state.selection.main.head).toBe(table.indexOf('| c |') + 3);

		const first = press(table, caretAt(table, 'a'), tablePreviousCell);
		expect(first.handled).toBe(true);
		expect(first.state.selection.main.head).toBe(table.indexOf('a'));
	});

	it('leaves the command unhandled outside tables', () => {
		const doc = '- item';
		expect(press(doc, caretAt(doc, 'item'), tableNextCell).handled).toBe(false);
	});
});

function selectedText(state: EditorState): string {
	return state.sliceDoc(state.selection.main.from, state.selection.main.to);
}

describe('table Mod-A expansion', () => {
	it('expands cell content to row, table, whole note and then stays', () => {
		const doc = 'before\n\n| Name | Value |\n| --- | --- |\n| Ada | 42 |\n\nafter';

		let result = press(doc, caretAt(doc, 'Ada'), selectTable);
		expect(result.handled).toBe(true);
		expect(selectedText(result.state)).toBe('Ada');

		result = press(doc, result.state.selection, selectTable);
		expect(selectedText(result.state)).toBe('| Ada | 42 |');

		result = press(doc, result.state.selection, selectTable);
		expect(selectedText(result.state)).toBe('| Name | Value |\n| --- | --- |\n| Ada | 42 |');

		result = press(doc, result.state.selection, selectTable);
		expect(selectedText(result.state)).toBe(doc);

		result = press(doc, result.state.selection, selectTable);
		expect(result.handled).toBe(true);
		expect(selectedText(result.state)).toBe(doc);
	});

	it('resets an inner selection to its cell content first', () => {
		const doc = '| Name | Value |\n| --- | --- |\n| Ada | 42 |';
		const start = doc.indexOf('Ada');
		const result = press(doc, EditorSelection.single(start + 1, start + 2), selectTable);
		expect(selectedText(result.state)).toBe('Ada');
	});

	it('skips an empty cell and selects its row first', () => {
		const doc = 'before\n\n| A | B |\n| --- | --- |\n|  | x |\n\nafter';
		const rowStart = doc.indexOf('|  | x |');
		let result = press(doc, EditorSelection.single(rowStart + 2), selectTable);
		expect(selectedText(result.state)).toBe('|  | x |');

		result = press(doc, result.state.selection, selectTable);
		expect(selectedText(result.state)).toBe('| A | B |\n| --- | --- |\n|  | x |');

		result = press(doc, result.state.selection, selectTable);
		expect(selectedText(result.state)).toBe(doc);
	});

	it('expands from a delimiter token to its line, table and whole note', () => {
		const doc = '| A | B |\n| --- | --- |\n| x | y |';
		let result = press(doc, caretAt(doc, '---'), selectTable);
		expect(selectedText(result.state)).toBe('---');

		result = press(doc, result.state.selection, selectTable);
		expect(selectedText(result.state)).toBe('| --- | --- |');

		result = press(doc, result.state.selection, selectTable);
		expect(selectedText(result.state)).toBe(doc);
	});

	it('leaves the command unhandled for a collapsed caret outside a table', () => {
		const doc = 'before\n\n| A | B |\n| --- | --- |';
		expect(press(doc, caretAt(doc, 'before'), selectTable).handled).toBe(false);
	});
});
