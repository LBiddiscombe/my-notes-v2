import { describe, expect, it } from 'vitest';
import {
	flattenCellMarkdown,
	insertClipboardMarkdown,
	isCodePasteContext,
	isInlineClipboardMarkdown
} from './pasteInsertion';

function inserted(markdown: string, selected: string, content: string, offsetInSelection = 0) {
	const from = markdown.indexOf(selected);
	if (from < 0) throw new Error(`Missing selection: ${selected}`);
	const at = from + offsetInSelection;
	const result = insertClipboardMarkdown(markdown, at, at + selected.length, content);
	return {
		markdown:
			markdown.slice(0, result.changes.from) +
			result.changes.insert +
			markdown.slice(result.changes.to),
		anchor: result.anchor
	};
}

describe('clipboard paste context', () => {
	it('detects fenced code and inline code contexts', () => {
		const markdown = 'Before `inline` after\n\n```js\nconst a = 1;\n```\n';
		const inlineStart = markdown.indexOf('inline');
		expect(isCodePasteContext(markdown, inlineStart, inlineStart)).toBe(true);
		expect(isCodePasteContext(markdown, 0, 0)).toBe(false);

		const fenced = markdown.indexOf('const');
		expect(isCodePasteContext(markdown, fenced, fenced)).toBe(true);
		expect(isCodePasteContext(markdown, markdown.length, markdown.length)).toBe(false);
	});

	it('distinguishes inline clips from block clips', () => {
		expect(isInlineClipboardMarkdown('**bold**')).toBe(true);
		expect(isInlineClipboardMarkdown('line one\nline two')).toBe(true);
		expect(isInlineClipboardMarkdown('## Heading')).toBe(false);
		expect(isInlineClipboardMarkdown('- item')).toBe(false);
		expect(isInlineClipboardMarkdown('> quote')).toBe(false);
		expect(isInlineClipboardMarkdown('| a | b |')).toBe(false);
		expect(isInlineClipboardMarkdown('```js\ncode\n```')).toBe(false);
		expect(isInlineClipboardMarkdown('First\n\nSecond')).toBe(false);
	});

	it('flattens content for a table cell, escaping pipes and breaking lines', () => {
		expect(flattenCellMarkdown('One | Two\nThree')).toBe('One \\| Two<br>Three');
		expect(flattenCellMarkdown('Already \\| escaped')).toBe('Already \\| escaped');
	});
});

describe('insertClipboardMarkdown', () => {
	it('inserts inline content at the caret without block spacing', () => {
		const result = inserted('Hello world', '', '**big** ', 6);
		expect(result.markdown).toBe('Hello **big** world');
		expect(result.anchor).toBe('Hello **big** '.length);
	});

	it('wraps block content in blank lines in ordinary body text', () => {
		expect(inserted('Hello', '', '## Heading', 5).markdown).toBe('Hello\n\n## Heading\n');
	});

	it('replaces a selection with converted content', () => {
		const result = inserted('Before selected after', 'selected', '**new**', 0);
		expect(result.markdown).toBe('Before **new** after');
		expect(result.anchor).toBe('Before **new**'.length);
	});

	it('flattens inserted content inside a table cell', () => {
		const table = '| A | B |\n| --- | --- |\n| x | y |';
		const at = table.indexOf('x') + 1;
		const result = insertClipboardMarkdown(table, at, at, 'One | Two\n\nThree');
		const markdown =
			table.slice(0, result.changes.from) + result.changes.insert + table.slice(result.changes.to);
		expect(markdown).toBe('| A | B |\n| --- | --- |\n| xOne \\| Two<br>Three | y |');
	});

	it('clamps a caret after a trailing table pipe into the last cell', () => {
		const table = '| A | B |\n| --- | --- |\n| x | y |';
		const result = insertClipboardMarkdown(table, table.length, table.length, '**One**');
		const markdown =
			table.slice(0, result.changes.from) + result.changes.insert + table.slice(result.changes.to);
		expect(markdown).toBe('| A | B |\n| --- | --- |\n| x | y**One** |');
	});

	it('keeps block content inside a bullet list item', () => {
		expect(inserted('- item', '', '## Head\n\nPara', 6).markdown).toBe(
			'- item\n\n  ## Head\n\n  Para\n'
		);
	});

	it('uses the marker width for ordered and task list continuation indentation', () => {
		expect(inserted('1. item', '', '## Head', 7).markdown).toBe('1. item\n\n   ## Head\n');
		expect(inserted('- [ ] item', '', '## Head', 10).markdown).toBe(
			'- [ ] item\n\n      ## Head\n'
		);
	});

	it('keeps block content inside a blockquote', () => {
		expect(inserted('> quote', '', '## Head\n\nPara', 7).markdown).toBe(
			'> quote\n>\n> ## Head\n>\n> Para\n'
		);
	});

	it('indents and quotes nested containers together', () => {
		expect(inserted('> - item', '', '## Head', 8).markdown).toBe('> - item\n>\n>   ## Head\n');
	});

	it('indents inline line breaks inside list items', () => {
		expect(inserted('- item', '', 'line1\nline2', 6).markdown).toBe('- itemline1\n  line2');
	});
});
