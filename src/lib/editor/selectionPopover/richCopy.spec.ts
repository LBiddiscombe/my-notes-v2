import { describe, expect, it } from 'vitest';
import { EditorSelection, EditorState } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { Mark, TaskDate } from '../extensions/wysiwygMarkdown/lezerExtensions';
import { expandSelectionToBlocks } from './richCopy';

function state(doc: string, from: number, to: number) {
	return EditorState.create({
		doc,
		selection: EditorSelection.single(from, to),
		extensions: [
			markdown({
				base: markdownLanguage,
				extensions: [Mark, TaskDate, { remove: ['SetextHeading'] }]
			})
		]
	});
}

function expanded(doc: string, selected: string) {
	const from = doc.indexOf(selected);
	if (from < 0) throw new Error(`Missing selection: ${selected}`);
	const range = expandSelectionToBlocks(state(doc, from, from + selected.length), {
		from,
		to: from + selected.length
	});
	return doc.slice(range.from, range.to);
}

describe('expandSelectionToBlocks', () => {
	it('expands a partial paragraph selection to the whole paragraph', () => {
		const doc = 'First paragraph.\n\nSecond paragraph with **bold**.';
		expect(expanded(doc, 'paragraph with')).toBe('Second paragraph with **bold**.');
	});

	it('expands to a whole list item including its marker and nested children', () => {
		const doc = '- one\n- two\n  - nested child\n- three';
		expect(expanded(doc, 'two')).toBe('- two\n  - nested child');
		expect(expanded(doc, 'nested')).toBe('- nested child');
	});

	it('includes intermediate blocks when the selection spans blocks', () => {
		const doc = 'First paragraph.\n\nSecond paragraph.\n\n- item';
		const to = doc.indexOf('item') + 1;
		const range = expandSelectionToBlocks(state(doc, 3, to), { from: 3, to });
		expect(doc.slice(range.from, range.to)).toBe('First paragraph.\n\nSecond paragraph.\n\n- item');
	});

	it('expands to the whole table or blockquote container', () => {
		const table = '| a | b |\n| - | - |\n| c | d |';
		expect(expanded(table, 'c')).toBe(table);

		const quote = '> first line\n> second **line**';
		expect(expanded(quote, 'second')).toBe(quote);
	});
});
