import { describe, expect, it } from 'vitest';
import { insertMarkdownBlock, tsvToMarkdownTable } from './tablePaste';

describe('tsvToMarkdownTable', () => {
	it('converts spreadsheet rows into a GFM table with a header row', () => {
		expect(tsvToMarkdownTable('Name\tScore\r\nAda\t42\r\n')).toBe(
			['| Name | Score |', '| --- | --- |', '| Ada | 42 |'].join('\n')
		);
	});

	it('handles quoted cells containing tabs, quotes, newlines and pipes', () => {
		expect(tsvToMarkdownTable('"Line 1\nLine 2"\t"a|b"\t"say ""hi"""')).toBe(
			['| Line 1<br>Line 2 | a\\|b | say "hi" |', '| --- | --- | --- |'].join('\n')
		);
	});

	it('supports a single spreadsheet row', () => {
		expect(tsvToMarkdownTable('One\tTwo\tThree')).toBe(
			['| One | Two | Three |', '| --- | --- | --- |'].join('\n')
		);
	});

	it('ignores clipped trailing newlines', () => {
		expect(tsvToMarkdownTable('A\tB\n1\t2\n\n')).toBe(
			['| A | B |', '| --- | --- |', '| 1 | 2 |'].join('\n')
		);
	});

	it('leaves plain text and non-rectangular text alone', () => {
		expect(tsvToMarkdownTable('just some text')).toBeUndefined();
		expect(tsvToMarkdownTable('A\tB\n1\t2\t3')).toBeUndefined();
		expect(tsvToMarkdownTable('\t\t')).toBeUndefined();
	});
});

describe('insertMarkdownBlock', () => {
	const block = '| A | B |\n| --- | --- |\n| 1 | 2 |';

	it('adds a trailing newline at the end of a note', () => {
		const result = insertMarkdownBlock('', 0, 0, block);
		expect(result.changes).toEqual({ from: 0, to: 0, insert: `${block}\n` });
		expect(result.anchor).toBe(block.length + 1);
	});

	it('separates the table from surrounding paragraphs with blank lines', () => {
		expect(insertMarkdownBlock('Hello', 5, 5, block).changes.insert).toBe(`\n\n${block}\n`);
		expect(insertMarkdownBlock('Before\nAfter', 7, 7, block).changes.insert).toBe(`\n${block}\n\n`);
		expect(insertMarkdownBlock('Before\n\nAfter', 8, 8, block).changes.insert).toBe(`${block}\n\n`);
		expect(insertMarkdownBlock('After', 0, 0, block).changes.insert).toBe(`${block}\n\n`);
	});

	it('replaces a selection with the table', () => {
		const result = insertMarkdownBlock('Before selected after', 7, 15, block);
		expect(result.changes).toEqual({
			from: 7,
			to: 15,
			insert: `\n\n${block}\n\n`
		});
	});
});
