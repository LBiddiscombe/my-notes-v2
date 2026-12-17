import { describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, type StateCommand } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { Mark, TaskDate } from '../extensions/wysiwygMarkdown/lezerExtensions';
import {
	getSelectionPopoverInfo,
	setBulletList,
	setNumberedList,
	setTaskList,
	toggleBold,
	toggleHighlight,
	toggleInlineCode,
	toggleItalic
} from './selectionCommands';

function createState(doc: string, selection: EditorSelection): EditorState {
	return EditorState.create({
		doc,
		selection,
		extensions: [
			EditorState.allowMultipleSelections.of(true),
			markdown({
				base: markdownLanguage,
				extensions: [Mark, TaskDate, { remove: ['SetextHeading'] }]
			})
		]
	});
}

function apply(
	doc: string,
	selection: EditorSelection | { from: number; to: number },
	command: StateCommand
) {
	const range =
		selection instanceof EditorSelection
			? selection
			: EditorSelection.single(selection.from, selection.to);
	const state = createState(doc, range);
	let next = state;
	command({
		state,
		dispatch(transaction) {
			next = transaction.state;
		}
	});
	return {
		doc: next.doc.toString(),
		selection: next.selection,
		info: getSelectionPopoverInfo(next)
	};
}

function selectText(doc: string, text: string, occurrence = 0) {
	let index = -1;
	for (let count = 0; count <= occurrence; count += 1) {
		index = doc.indexOf(text, index + 1);
		if (index < 0) throw new Error(`Missing text: ${text}`);
	}
	return EditorSelection.single(index, index + text.length);
}

describe('inline formatting toggles', () => {
	it('toggles bold independently and composes with italic', () => {
		const doc = 'hello world';
		const bold = apply(doc, selectText(doc, 'world'), toggleBold);
		expect(bold.doc).toBe('hello **world**');
		expect(bold.info?.inline.bold).toBe(true);

		const italic = apply(bold.doc, bold.selection, toggleItalic);
		expect(italic.doc).toBe('hello ***world***');
		expect(italic.info?.inline).toMatchObject({ bold: true, italic: true });

		const unbold = apply(italic.doc, italic.selection, toggleBold);
		expect(unbold.doc).toBe('hello *world*');
		expect(unbold.info?.inline).toMatchObject({ bold: false, italic: true });
	});

	it('toggles inline code and highlight independently', () => {
		const doc = 'use values here';
		const highlight = apply(doc, selectText(doc, 'values'), toggleHighlight);
		expect(highlight.doc).toBe('use ==values== here');

		const code = apply(highlight.doc, highlight.selection, toggleInlineCode);
		expect(code.doc).toBe('use ==`values`== here');
		expect(code.info?.inline).toMatchObject({ code: true, highlight: true });

		const withoutCode = apply(code.doc, code.selection, toggleInlineCode);
		expect(withoutCode.doc).toBe('use ==values== here');
		expect(withoutCode.info?.inline).toMatchObject({ code: false, highlight: true });
	});

	it('removes existing emphasis markers when converting a mixed selection to one format', () => {
		const doc = '**a** plain';
		const result = apply(doc, EditorSelection.single(0, doc.length), toggleBold);
		expect(result.doc).toBe('**a plain**');
	});

	it('applies inline formatting per list item without touching markers', () => {
		const doc = '- one\n- two\n- three';
		const result = apply(doc, EditorSelection.single(0, doc.length), toggleBold);
		expect(result.doc).toBe('- **one**\n- **two**\n- **three**');
	});

	it('keeps leading and trailing whitespace outside markers', () => {
		const doc = 'a  word  b';
		const range = {
			from: doc.indexOf('word') - 1,
			to: doc.indexOf('word') + 'word '.length
		};
		const result = apply(doc, range, toggleItalic);
		expect(result.doc).toBe('a  *word*  b');
	});

	it('formats multiple discrete ranges using the first range state for toggling', () => {
		const doc = '**one** plain';
		const selection = EditorSelection.create([
			EditorSelection.range(2, 5),
			EditorSelection.range(8, 13)
		]);
		const result = apply(doc, selection, toggleBold);
		expect(result.doc).toBe('one plain');
	});
});

describe('list conversion', () => {
	it('sets bullet, numbered and task list types across selected lines', () => {
		const doc = 'one\ntwo\nthree';

		const bullet = apply(doc, { from: 0, to: doc.length }, setBulletList);
		expect(bullet.doc).toBe('- one\n- two\n- three');

		const numbered = apply(bullet.doc, { from: 0, to: bullet.doc.length }, setNumberedList);
		expect(numbered.doc).toBe('1. one\n2. two\n3. three');

		const task = apply(numbered.doc, { from: 0, to: numbered.doc.length }, setTaskList);
		expect(task.doc).toBe('- [ ] one\n- [ ] two\n- [ ] three');
	});

	it('clears lines to paragraphs when clicking the active list type again', () => {
		const doc = '- one\n- two';
		const result = apply(doc, { from: 0, to: doc.length }, setBulletList);
		expect(result.doc).toBe('one\ntwo');
	});

	it('preserves indentation and checks on already-task lines', () => {
		const doc = '  - [x] done\n  - [ ] open';
		const numbered = apply(doc, { from: 0, to: doc.length }, setNumberedList);
		expect(numbered.doc).toBe('  1. done\n  2. open');

		const mixed = '  - [x] done\n  plain';
		const tasks = apply(mixed, { from: 0, to: mixed.length }, setTaskList);
		expect(tasks.doc).toBe('  - [x] done\n  - [ ] plain');
	});

	it('ignores fenced code lines and blank lines when converting', () => {
		const doc = 'one\n\n```\ncode\n```\ntwo';
		const result = apply(doc, { from: 0, to: doc.length }, setBulletList);
		expect(result.doc).toBe('- one\n\n```\ncode\n```\n- two');
	});
});

describe('popover context', () => {
	it('offers only copy-oriented context inside fenced code blocks', () => {
		const doc = 'before\n\n```js\nconst a = 1;\n```';
		const range = { from: doc.indexOf('const'), to: doc.indexOf('1;') + 2 };
		const state = createState(doc, EditorSelection.single(range.from, range.to));
		const info = getSelectionPopoverInfo(state);
		expect(info).toMatchObject({ inCodeBlock: true, canInline: false });
	});

	it('hides list actions for table selections', () => {
		const doc = '| a | b |\n| - | - |\n| c | d |';
		const range = { from: doc.indexOf('c'), to: doc.indexOf('c') + 1 };
		const state = createState(doc, EditorSelection.single(range.from, range.to));
		const info = getSelectionPopoverInfo(state);
		expect(info).toMatchObject({ touchesTable: true, canInline: true });
		expect(apply(doc, range, setBulletList).doc).toBe(doc);
	});

	it('returns null for empty or whitespace-only selections', () => {
		const doc = 'hello   world';
		expect(getSelectionPopoverInfo(createState(doc, EditorSelection.single(0, 0)))).toBeNull();
		const spaces = createState(doc, EditorSelection.single(5, 8));
		expect(getSelectionPopoverInfo(spaces)).toBeNull();
	});

	it('derives active state from the first range for multiple selections', () => {
		const doc = '**one** and *two*';
		const selection = EditorSelection.create([
			EditorSelection.range(2, 5),
			EditorSelection.range(12, 15)
		]);
		const state = createState(doc, selection);
		expect(getSelectionPopoverInfo(state)).toMatchObject({
			singleRange: false,
			inline: { bold: true, italic: false }
		});
	});
});
