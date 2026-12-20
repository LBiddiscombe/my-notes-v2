import { describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, type StateCommand } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { tableNextCell, tablePreviousCell } from './tableKeymap';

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
