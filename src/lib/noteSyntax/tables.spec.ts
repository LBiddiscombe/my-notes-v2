import { describe, expect, it } from 'vitest';
import {
	applyChanges,
	deleteTableColumn,
	deleteTableRow,
	duplicateTableRow,
	insertTableColumn,
	insertTableRow,
	moveTableColumn,
	moveTableRow,
	setTableColumnAlignment,
	tableAt,
	type EditResult
} from './index';

function apply(markdown: string, result: EditResult): string {
	expect(applyChanges(markdown, result.changes)).toBe(result.markdown);
	return result.markdown;
}

function offsetOf(markdown: string, text: string, occurrence = 0): number {
	let from = 0;
	let index = -1;
	for (let count = 0; count <= occurrence; count += 1) {
		index = markdown.indexOf(text, from);
		if (index === -1) throw new Error(`Missing text: ${text}`);
		from = index + 1;
	}
	return index;
}

function caretTarget(markdown: string, caret: number | undefined) {
	expect(caret).toBeTypeOf('number');
	const target = tableAt(markdown, caret!);
	expect(target).not.toBeNull();
	return {
		lineKind: target!.lineKind,
		bodyRow: target!.bodyRow,
		column: target!.column
	};
}

const padded = ['| Name | Value |', '| :--- | ---: |', '| a \\| b | `x` |', '| c | d |'].join('\n');

describe('tableAt', () => {
	it('reads header, delimiter, body, alignments and escaped cell content', () => {
		const header = tableAt(padded, offsetOf(padded, 'Value'));
		expect(header?.lineKind).toBe('header');
		expect(header?.column).toBe(1);
		expect(header?.table.columns).toBe(2);
		expect(header?.table.alignments).toEqual(['left', 'right']);
		expect(header?.table.body).toHaveLength(2);
		expect(header?.table.body[0].cells.map((cell) => cell.content)).toEqual(['a \\| b', '`x`']);

		const delimiter = tableAt(padded, offsetOf(padded, ':---'));
		expect(delimiter?.lineKind).toBe('delimiter');
		expect(delimiter?.bodyRow).toBeNull();
		expect(delimiter?.column).toBe(0);

		const body = tableAt(padded, offsetOf(padded, 'c | d'));
		expect(body?.lineKind).toBe('body');
		expect(body?.bodyRow).toBe(1);
		expect(body?.column).toBe(0);
	});

	it('returns null outside a table', () => {
		const withContext = `# Title\n\n${padded}\n\nafter`;
		expect(tableAt(withContext, 0)).toBeNull();
		expect(tableAt(withContext, withContext.length - 1)).toBeNull();
	});

	it('recognises compact and empty cells', () => {
		const compact = '|a|b|\n|-|-|\n|||';
		const target = tableAt(compact, offsetOf(compact, 'b'));
		expect(target?.table.columns).toBe(2);
		expect(target?.table.delimiter.padded).toBe(false);
		expect(target?.table.body[0].cells.map((cell) => cell.content)).toEqual(['', '']);

		const second = tableAt(compact, compact.length - 1);
		expect(second?.lineKind).toBe('body');
		expect(second?.column).toBe(1);
	});
});

describe('row operations', () => {
	it('inserts an empty body row below the header and keeps padded style', () => {
		const target = offsetOf(padded, 'Value');
		const result = insertTableRow(padded, target, 'below');
		expect(apply(padded, result)).toBe(
			['| Name | Value |', '| :--- | ---: |', '|  |  |', '| a \\| b | `x` |', '| c | d |'].join(
				'\n'
			)
		);
		expect(caretTarget(result.markdown, result.caret)).toEqual({
			lineKind: 'body',
			bodyRow: 0,
			column: 1
		});
	});

	it('does not insert above the header or delete or duplicate it', () => {
		const header = offsetOf(padded, 'Name');
		expect(apply(padded, insertTableRow(padded, header, 'above'))).toBe(padded);
		expect(apply(padded, deleteTableRow(padded, header))).toBe(padded);
		expect(apply(padded, duplicateTableRow(padded, header))).toBe(padded);
		expect(apply(padded, insertTableRow(padded, offsetOf(padded, ':---'), 'above'))).toBe(padded);
	});

	it('inserts above and below body rows and matches compact style', () => {
		const compact = '|a|b|\n|-|-|\n|c|d|';
		const above = insertTableRow(compact, offsetOf(compact, 'd'), 'above');
		expect(apply(compact, above)).toBe('|a|b|\n|-|-|\n|||\n|c|d|');
		expect(caretTarget(above.markdown, above.caret).bodyRow).toBe(0);

		const below = insertTableRow(compact, offsetOf(compact, 'd'), 'below');
		expect(apply(compact, below)).toBe('|a|b|\n|-|-|\n|c|d|\n|||');
	});

	it('inserts at the end of a table without a trailing newline', () => {
		const result = insertTableRow(padded, offsetOf(padded, 'd'), 'below');
		expect(apply(padded, result)).toBe(`${padded}\n|  |  |`);
		expect(result.caret).toBeTypeOf('number');
	});

	it('deletes a body row and places the caret in the next or previous row', () => {
		const first = deleteTableRow(padded, offsetOf(padded, 'a \\| b'));
		expect(apply(padded, first)).toBe('| Name | Value |\n| :--- | ---: |\n| c | d |');
		expect(caretTarget(first.markdown, first.caret)).toEqual({
			lineKind: 'body',
			bodyRow: 0,
			column: 0
		});

		const last = deleteTableRow(padded, offsetOf(padded, 'c | d'));
		expect(caretTarget(last.markdown, last.caret)).toEqual({
			lineKind: 'body',
			bodyRow: 0,
			column: 0
		});

		const only = '| a | b |\n| --- | --- |';
		const none = deleteTableRow(`${only}\n| c | d |`, offsetOf(`${only}\n| c | d |`, 'd'));
		expect(apply(`${only}\n| c | d |`, none)).toBe(only);
		expect(caretTarget(none.markdown, none.caret).lineKind).toBe('header');
	});

	it('deletes the last line without leaving a trailing newline behind', () => {
		const result = deleteTableRow(padded, offsetOf(padded, 'c | d'));
		expect(apply(padded, result)).toBe('| Name | Value |\n| :--- | ---: |\n| a \\| b | `x` |');
	});

	it('duplicates a row byte for byte and moves rows inside the body', () => {
		const duplicated = duplicateTableRow(padded, offsetOf(padded, 'c | d'));
		expect(apply(padded, duplicated)).toBe(
			'| Name | Value |\n| :--- | ---: |\n| a \\| b | `x` |\n| c | d |\n| c | d |'
		);
		expect(caretTarget(duplicated.markdown, duplicated.caret).bodyRow).toBe(2);

		const moved = moveTableRow(padded, offsetOf(padded, 'c | d'), -1);
		expect(apply(padded, moved)).toBe(
			'| Name | Value |\n| :--- | ---: |\n| c | d |\n| a \\| b | `x` |'
		);
		expect(caretTarget(moved.markdown, moved.caret).bodyRow).toBe(0);

		expect(apply(padded, moveTableRow(padded, offsetOf(padded, 'a \\| b'), -1))).toBe(padded);
		expect(apply(padded, moveTableRow(padded, offsetOf(padded, 'c | d'), 1))).toBe(padded);
		expect(apply(padded, moveTableRow(padded, offsetOf(padded, 'Name'), 1))).toBe(padded);
	});
});

describe('column operations', () => {
	it('inserts columns left and right while preserving cell content and row style', () => {
		const right = insertTableColumn(padded, offsetOf(padded, 'Name'), 'right');
		expect(apply(padded, right)).toBe(
			['| Name |  | Value |', '| :--- | --- | ---: |', '| a \\| b |  | `x` |', '| c |  | d |'].join(
				'\n'
			)
		);
		expect(caretTarget(right.markdown, right.caret)).toEqual({
			lineKind: 'header',
			bodyRow: null,
			column: 1
		});

		const left = insertTableColumn(padded, offsetOf(padded, 'd'), 'left');
		expect(apply(padded, left)).toBe(
			['| Name |  | Value |', '| :--- | --- | ---: |', '| a \\| b |  | `x` |', '| c |  | d |'].join(
				'\n'
			)
		);
		expect(caretTarget(left.markdown, left.caret).bodyRow).toBe(1);
	});

	it('keeps compact delimiter and row style when inserting columns', () => {
		const compact = '|a|b|\n|-|-|\n|c|d|';
		const result = insertTableColumn(compact, offsetOf(compact, 'b'), 'right');
		expect(apply(compact, result)).toBe('|a|b||\n|-|-|---|\n|c|d||');
	});

	it('pads ragged rows when a column operation needs a uniform width', () => {
		const ragged = '| a | b |\n| --- | --- |\n| c |';
		const result = insertTableColumn(ragged, offsetOf(ragged, 'a'), 'right');
		expect(apply(ragged, result)).toBe('| a |  | b |\n| --- | --- | --- |\n| c |  |  |');
		const deleted = deleteTableColumn(ragged, offsetOf(ragged, 'a'));
		expect(apply(ragged, deleted)).toBe('| b |\n| --- |\n|  |');
	});

	it('deletes a column, moves the caret right or left, and refuses the last column', () => {
		const first = deleteTableColumn(padded, offsetOf(padded, 'Name'));
		expect(apply(padded, first)).toBe('| Value |\n| ---: |\n| `x` |\n| d |');
		expect(caretTarget(first.markdown, first.caret)).toEqual({
			lineKind: 'header',
			bodyRow: null,
			column: 0
		});

		const last = deleteTableColumn(padded, offsetOf(padded, 'Value'));
		expect(apply(padded, last)).toBe('| Name |\n| :--- |\n| a \\| b |\n| c |');
		expect(caretTarget(last.markdown, last.caret).column).toBe(0);

		const single = '| a |\n| --- |';
		expect(apply(single, deleteTableColumn(single, offsetOf(single, 'a')))).toBe(single);
	});

	it('moves columns together with their delimiter alignment', () => {
		const result = moveTableColumn(padded, offsetOf(padded, 'Name'), 1);
		expect(apply(padded, result)).toBe(
			['| Value | Name |', '| ---: | :--- |', '| `x` | a \\| b |', '| d | c |'].join('\n')
		);
		expect(caretTarget(result.markdown, result.caret).column).toBe(1);

		expect(apply(padded, moveTableColumn(padded, offsetOf(padded, 'Name'), -1))).toBe(padded);
		expect(apply(padded, moveTableColumn(padded, offsetOf(padded, 'Value'), 1))).toBe(padded);
	});

	it('sets only the target alignment delimiter token', () => {
		const result = setTableColumnAlignment(padded, offsetOf(padded, 'Value'), 'center');
		expect(apply(padded, result)).toBe(
			'| Name | Value |\n| :--- | :---: |\n| a \\| b | `x` |\n| c | d |'
		);
		expect(result.changes).toEqual([
			{
				from: offsetOf(padded, '---:'),
				to: offsetOf(padded, '---:') + 4,
				insert: ':---:'
			}
		]);

		const canonical = '| a | b |\n| :- | ---: |\n| c | d |';
		expect(apply(canonical, setTableColumnAlignment(canonical, 0, 'left'))).toBe(canonical);
		expect(
			apply(canonical, setTableColumnAlignment(canonical, offsetOf(canonical, '---:'), 'default'))
		).toBe('| a | b |\n| :- | --- |\n| c | d |');
	});

	it('preserves CRLF line endings when inserting rows', () => {
		const crlf = '| a | b |\r\n| --- | --- |\r\n| c | d |';
		const result = insertTableRow(crlf, offsetOf(crlf, 'a'), 'below');
		expect(apply(crlf, result)).toBe('| a | b |\r\n| --- | --- |\r\n|  |  |\r\n| c | d |');
	});
});
