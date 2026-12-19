import { describe, expect, it } from 'vitest';
import kitchenSink from '#lib/db/seed/kitchen-sink.md?raw';
import {
	appendTask,
	applyChanges,
	insertAttachment,
	readNote,
	removeAttachmentReferences,
	removeTag,
	renameTag,
	replaceAttachmentPath,
	replaceAttachmentReferences,
	rewriteInternalLinks,
	setAttachmentImagePresentation,
	setMermaidPresentation,
	setTaskCompletedDate,
	setTaskDueDate,
	setTitle,
	takeTask,
	toggleTask,
	type EditResult
} from './index';

function apply(markdown: string, result: EditResult): string {
	expect(applyChanges(markdown, result.changes)).toBe(result.markdown);
	return result.markdown;
}

function rename(markdown: string, from: string, to: string): string {
	return apply(markdown, renameTag(markdown, from, to));
}

describe('readNote', () => {
	it('reads ATX and setext titles and ignores ATX closing marks', () => {
		expect(readNote('# Hello\n\nBody').title).toBe('Hello');
		expect(readNote('Title\n=====\n\nBody').title).toBe('Title');
		expect(readNote('# Hello ##\n\nBody').title).toBe('Hello');
		expect(readNote('Body only').title).toBeUndefined();
	});

	it('reads normalised tags outside code, URLs and HTML', () => {
		const markdown = [
			'# Heading #tag',
			'',
			'#work and #Home #work',
			'',
			'`#inline`',
			'',
			'```',
			'#fenced',
			'```',
			'',
			'~~~',
			'#tilde',
			'~~~',
			'',
			'[note text #label](/notes/a)',
			'',
			'<img src="x" alt="#html">',
			'',
			'https://example.com/#anchor'
		].join('\n');

		expect(readNote(markdown).tags).toEqual(['tag', 'work', 'home', 'label']);
	});

	it('reads note, journal and external links in document order', () => {
		const markdown = [
			'[Note](/notes/alpha) [Journal](/journal/2026-12-04?x=1#day)',
			'[External](https://example.com) <https://auto.test> www.bare.test',
			'![Image](attachments/abc/pic.png) [File](attachments/abc/doc.pdf)',
			'[Ref][target]',
			'',
			'[target]: /notes/ref'
		].join('\n');
		const syntax = readNote(markdown);

		expect(syntax.links).toEqual([
			{
				kind: 'note',
				label: 'Note',
				href: '/notes/alpha',
				path: '/notes/alpha'
			},
			{
				kind: 'journal',
				label: 'Journal',
				href: '/journal/2026-12-04?x=1#day',
				path: '/journal/2026-12-04'
			},
			{
				kind: 'external',
				label: 'External',
				href: 'https://example.com',
				path: undefined
			},
			{
				kind: 'external',
				label: 'https://auto.test',
				href: 'https://auto.test',
				path: undefined
			},
			{
				kind: 'external',
				label: 'www.bare.test',
				href: 'www.bare.test',
				path: undefined
			}
		]);
		expect(syntax.attachments).toEqual([
			{ path: 'attachments/abc/pic.png', kind: 'image' },
			{ path: 'attachments/abc/doc.pdf', kind: 'file' }
		]);
	});

	it('reads Markdown and HTML attachment references without duplicates', () => {
		const markdown = [
			'![Image](attachments/a/pic.png)',
			'[File](attachments/a/doc.pdf)',
			'<img src="attachments/a/pic.png" width="10">',
			'<a href="attachments/a/doc.pdf">doc</a>'
		].join('\n');

		expect(readNote(markdown).attachments).toEqual([
			{ path: 'attachments/a/pic.png', kind: 'image' },
			{ path: 'attachments/a/doc.pdf', kind: 'file' }
		]);
		expect(
			readNote(
				'<img src="attachments/a/pic.png" width="10">\n\n<a href="attachments/a/doc.pdf">doc</a>'
			).attachments
		).toEqual([
			{ path: 'attachments/a/pic.png', kind: 'image' },
			{ path: 'attachments/a/doc.pdf', kind: 'file' }
		]);
		expect(readNote('[file][ref]\n\n[ref]: attachments/a/doc.pdf').attachments).toEqual([
			{ path: 'attachments/a/doc.pdf', kind: 'file' }
		]);
	});

	it('reads bullet tasks, dates and nesting but ignores ordered and fenced tasks', () => {
		const markdown = [
			'- [ ] First @due(2026-12-10) @completed(2026-12-01)',
			'* [x] Second @due(bad)',
			'+ [ ] Third',
			'  - [ ] Nested',
			'1. [ ] Ordered',
			'- [ ] Invalid @due(2026-02-30)',
			'',
			'```',
			'- [ ] Fenced',
			'```'
		].join('\n');
		const tasks = readNote(markdown).tasks;

		expect(tasks).toHaveLength(5);
		expect(tasks[0]).toMatchObject({
			index: 0,
			line: 0,
			marker: '-',
			checked: false,
			text: 'First',
			dueDate: '2026-12-10',
			completedDate: '2026-12-01'
		});
		expect(tasks[1]).toMatchObject({
			marker: '*',
			checked: true,
			text: 'Second @due(bad)',
			dueDate: undefined
		});
		expect(tasks[2]).toMatchObject({ marker: '+', text: 'Third' });
		expect(tasks[3]).toMatchObject({ indent: '  ', text: 'Nested' });
		expect(tasks[4]).toMatchObject({ text: 'Invalid @due(2026-02-30)', dueDate: undefined });
		expect(tasks.some((task) => task.text.includes('Fenced'))).toBe(false);
		expect(tasks.some((task) => task.text.includes('Ordered'))).toBe(false);
		expect(readNote('> - [ ] Quoted').tasks).toHaveLength(0);
	});

	it('reads CRLF tasks', () => {
		expect(readNote('- [ ] CRLF task\r\n- [x] Second\r\n').tasks).toMatchObject([
			{ checked: false, text: 'CRLF task', line: 0 },
			{ checked: true, text: 'Second', line: 1 }
		]);
	});

	it('builds body-only plain text', () => {
		const markdown = [
			'# Title',
			'',
			'**Bold** and `code` with [label](/notes/a) and ![alt](attachments/x/y.png).',
			'',
			'#tag',
			'',
			'- [ ] Task @due(2026-12-10)',
			'',
			'> Quote',
			'',
			'```js',
			'const hidden = 1',
			'```'
		].join('\n');
		const plainText = readNote(markdown).plainText;

		expect(plainText).toContain('Bold and');
		expect(plainText).toContain('label');
		expect(plainText).toContain('tag');
		expect(plainText).toContain('Quote');
		expect(plainText).not.toContain('Title');
		expect(plainText).not.toContain('code');
		expect(plainText).not.toContain('alt');
		expect(plainText).not.toContain('hidden');
	});
});

describe('Note Syntax edits', () => {
	it('replaces ATX and setext titles and prepends a missing H1', () => {
		expect(apply('# Old\n\nBody', setTitle('# Old\n\nBody', 'New'))).toBe('# New\n\nBody');
		expect(apply('Title\n=====\n\nBody', setTitle('Title\n=====\n\nBody', 'New'))).toBe(
			'# New\n\nBody'
		);
		expect(apply('Body', setTitle('Body', 'New'))).toBe('# New\n\nBody');
		expect(apply('Body\r\n\r\nMore', setTitle('Body\r\n\r\nMore', 'New'))).toBe(
			'# New\r\n\r\nBody\r\n\r\nMore'
		);
	});

	it('toggles tasks and manages the completed date', () => {
		const markdown = '- [ ] First\n- [ ] Second';
		const checked = apply(markdown, toggleTask(markdown, 1));

		expect(checked).toMatch(/- \[ \] First\n- \[x\] Second @completed\(\d{4}-\d{2}-\d{2}\)/);
		expect(apply(checked, toggleTask(checked, 1))).toBe('- [ ] First\n- [ ] Second');
	});

	it('does not toggle a fenced task when toggling the real task', () => {
		const markdown = '```\n- [ ] Fenced\n```\n\n- [ ] Real';
		const toggled = apply(markdown, toggleTask(markdown, 0));

		expect(toggled).toContain('```\n- [ ] Fenced\n```');
		expect(toggled).toMatch(/- \[x\] Real @completed\(\d{4}-\d{2}-\d{2}\)/);
	});

	it('returns a no-op for an unknown task index', () => {
		const result = toggleTask('- [ ] One', 4);
		expect(result.markdown).toBe('- [ ] One');
		expect(result.changes).toEqual([]);
	});

	it('sets, replaces and clears task dates', () => {
		const markdown = '- [ ] Task';

		expect(apply(markdown, setTaskDueDate(markdown, 0, '2026-12-10'))).toBe(
			'- [ ] Task @due(2026-12-10)'
		);
		expect(
			apply(
				'- [ ] Task @due(2026-01-01)',
				setTaskDueDate('- [ ] Task @due(2026-01-01)', 0, '2026-12-10')
			)
		).toBe('- [ ] Task @due(2026-12-10)');
		expect(
			apply('- [ ] Task @due(2026-01-01)', setTaskDueDate('- [ ] Task @due(2026-01-01)', 0, null))
		).toBe('- [ ] Task');
		expect(setTaskDueDate(markdown, 0, '2026-02-30').changes).toEqual([]);
		expect(apply('- [x] Task', setTaskCompletedDate('- [x] Task', 0, '2026-12-01'))).toBe(
			'- [x] Task @completed(2026-12-01)'
		);
	});

	it('takes and appends task lines with minimal changes', () => {
		const taken = takeTask('- [ ] One\n- [ ] Two', 0);
		expect(taken.line).toBe('- [ ] One');
		expect(taken.changes).toHaveLength(1);
		expect(taken.changes[0].from).toBeGreaterThan(0);
		expect(apply('- [ ] One\n- [ ] Two', taken)).toBe('- [ ] Two');

		const crlf = takeTask('- [ ] One\r\n- [ ] Two\r\n', 0);
		expect(crlf.line).toBe('- [ ] One');
		expect(apply('- [ ] One\r\n- [ ] Two\r\n', crlf)).toBe('- [ ] Two');

		expect(apply('', appendTask('', '- [ ] New'))).toBe('- [ ] New\n');
		expect(apply('- [ ] One', appendTask('- [ ] One', '- [ ] Two'))).toBe(
			'- [ ] One\n\n- [ ] Two\n'
		);
		expect(apply('- [ ] One\r\n', appendTask('- [ ] One\r\n', '- [ ] Two'))).toBe(
			'- [ ] One\r\n\r\n- [ ] Two\r\n'
		);
		expect(takeTask('- [ ] One', 3).changes).toEqual([]);
	});

	it('renames and removes tags without touching code, URLs or link destinations', () => {
		const markdown = '#Work and #work\n\n`#work`\n\n[link](/notes/#work) https://example.com/#work';
		const renamed = rename(markdown, 'work', 'job');

		expect(renamed).toContain('#job and #job');
		expect(renamed).toContain('`#work`');
		expect(renamed).toContain('/notes/#work');
		expect(renamed).toContain('https://example.com/#work');
		expect(apply('Text\n#tag\nMore', removeTag('Text\n#tag\nMore', 'tag'))).toBe('Text\n\nMore');
		expect(apply('Text\r\n#tag\r\nMore', removeTag('Text\r\n#tag\r\nMore', 'tag'))).toBe(
			'Text\r\n\r\nMore'
		);
		expect(renameTag('#tag', 'tag', 'not valid').changes).toEqual([]);
	});

	it('rewrites only exact internal note links, preserving query and hash', () => {
		const markdown = '[A](/notes/old) [B](/notes/old#x) [C](/notes/old-2) [D](/notes/other?x=1)';
		const rewritten = apply(markdown, rewriteInternalLinks(markdown, 'old', 'new'));

		expect(rewritten).toBe(
			'[A](/notes/new) [B](/notes/new#x) [C](/notes/old-2) [D](/notes/other?x=1)'
		);
	});

	it('rewrites attachment paths in Markdown and HTML', () => {
		const markdown = [
			'![alt](attachments/old/pic.png)',
			'[file](attachments/old/pic.png)',
			'<img src="attachments/old/pic.png" width="10">',
			'<a href="attachments/old/pic.png">doc</a>'
		].join('\n');
		const rewritten = apply(
			markdown,
			replaceAttachmentPath(markdown, 'attachments/old/pic.png', 'attachments/new/pic.png')
		);

		expect(rewritten).not.toContain('attachments/old/pic.png');
		expect(rewritten.match(/attachments\/new\/pic\.png/g)).toHaveLength(4);

		const reference = '[file][ref]\n\n[ref]: attachments/old/pic.png';
		expect(
			apply(
				reference,
				replaceAttachmentPath(reference, 'attachments/old/pic.png', 'attachments/new/pic.png')
			)
		).toBe('[file][ref]\n\n[ref]: attachments/new/pic.png');
	});

	it('rewrites every reference to an attachment id, including stale filenames', () => {
		const markdown = [
			'![alt](attachments/abc/old.png?w=50&a=center)',
			'[file](attachments/abc/stale.png#frag)',
			'<img src="attachments/abc/old.png" width="10">',
			'',
			'[ref]: attachments/abc/old.png',
			'',
			'![other](attachments/other/old.png)',
			'`![ignored](attachments/abc/old.png)`'
		].join('\n');
		const rewritten = apply(
			markdown,
			replaceAttachmentReferences(markdown, 'abc', 'attachments/abc/new.pdf')
		);

		expect(rewritten).toContain('![alt](attachments/abc/new.pdf?w=50&a=center)');
		expect(rewritten).toContain('[file](attachments/abc/new.pdf#frag)');
		expect(rewritten).toContain('<img src="attachments/abc/new.pdf" width="10">');
		expect(rewritten).toContain('[ref]: attachments/abc/new.pdf');
		expect(rewritten).toContain('![other](attachments/other/old.png)');
		expect(rewritten).toContain('`![ignored](attachments/abc/old.png)`');
	});

	it('removes every reference to an attachment id without touching other content', () => {
		const markdown = [
			'# Note',
			'',
			'Before',
			'',
			'![Whiteboard](attachments/abc/whiteboard.png?w=50)',
			'',
			'Inline ![Whiteboard](attachments/abc/stale.png) text',
			'<img src="attachments/abc/old.png" width="10">',
			'[file](attachments/abc/old.pdf)',
			'',
			'[ref]: attachments/abc/old.png',
			'`![ignored](attachments/abc/old.png)`',
			'![other](attachments/other/whiteboard.png)',
			'After'
		].join('\n');
		const cleaned = apply(markdown, removeAttachmentReferences(markdown, 'abc'));

		expect(cleaned.match(/attachments\/abc\//g)).toHaveLength(1);
		expect(cleaned).toContain('`![ignored](attachments/abc/old.png)`');
		expect(cleaned).toContain('![other](attachments/other/whiteboard.png)');
		expect(cleaned).toContain('Inline  text');
		expect(cleaned).toContain('Before');
		expect(cleaned).toContain('After');
	});

	it('persists image presentation in the attachment query', () => {
		const markdown = '![alt](attachments/id/pic.png)';
		expect(
			apply(
				markdown,
				setAttachmentImagePresentation(markdown, 'attachments/id/pic.png', {
					width: '50',
					align: 'center'
				})
			)
		).toBe('![alt](attachments/id/pic.png?w=50&a=center)');

		const withTitle = '![alt](attachments/id/pic.png "caption")';
		expect(
			apply(
				withTitle,
				setAttachmentImagePresentation(withTitle, 'attachments/id/pic.png', {
					width: '100',
					align: 'left'
				})
			)
		).toBe('![alt](attachments/id/pic.png?w=100 "caption")');
	});

	it('removes presentation parameters when returning to actual size and left', () => {
		const markdown = '![alt](attachments/id/pic.png?w=50&a=center)';
		expect(
			apply(
				markdown,
				setAttachmentImagePresentation(markdown, 'attachments/id/pic.png', {
					width: 'actual',
					align: 'left'
				})
			)
		).toBe('![alt](attachments/id/pic.png)');
	});

	it('preserves unrelated query parameters and the hash', () => {
		const markdown = '![alt](attachments/id/pic.png?x=1#frag)';
		expect(
			apply(
				markdown,
				setAttachmentImagePresentation(markdown, 'attachments/id/pic.png', {
					width: '25',
					align: 'right'
				})
			)
		).toBe('![alt](attachments/id/pic.png?x=1&w=25&a=right#frag)');
	});

	it('rewrites mermaid fence presentation without touching its code', () => {
		const markdown = ['```mermaid', 'graph LR', 'A --> B', '```'].join('\n');
		const sized = apply(
			markdown,
			setMermaidPresentation(markdown, 0, { width: '25', align: 'right' })
		);
		expect(sized).toBe(['```mermaid {w=25 a=right}', 'graph LR', 'A --> B', '```'].join('\n'));

		const rightOnly = apply(
			sized,
			setMermaidPresentation(sized, 0, { width: 'actual', align: 'right' })
		);
		expect(rightOnly).toBe(['```mermaid {a=right}', 'graph LR', 'A --> B', '```'].join('\n'));

		const reset = apply(
			rightOnly,
			setMermaidPresentation(rightOnly, 0, { width: 'actual', align: 'center' })
		);
		expect(reset).toBe(markdown);
	});

	it('targets the mermaid fence at the given position and ignores other fences', () => {
		const markdown = [
			'```js',
			'const x = 1;',
			'```',
			'',
			'```mermaid',
			'A --> B',
			'```',
			'',
			'```mermaid {x=1}',
			'C --> D',
			'```'
		].join('\n');
		const first = markdown.indexOf('```mermaid');

		expect(
			apply(markdown, setMermaidPresentation(markdown, 0, { width: '25', align: 'right' })).split(
				'\n'
			)[0]
		).toBe('```js');

		const updated = apply(
			markdown,
			setMermaidPresentation(markdown, first, { width: '50', align: 'left' })
		);
		expect(updated).toContain('```mermaid {w=50 a=left}');
		expect(updated).toContain('```mermaid {x=1}');

		const second = updated.indexOf('```mermaid {x=1}');
		const secondUpdated = apply(
			updated,
			setMermaidPresentation(updated, second, { width: '10', align: 'center' })
		);
		expect(secondUpdated).toContain('```mermaid {x=1 w=10}');
	});

	it('preserves image presentation when an attachment path is replaced', () => {
		const markdown = '![alt](attachments/old/pic.png?w=50&a=center)';
		expect(
			apply(
				markdown,
				replaceAttachmentPath(markdown, 'attachments/old/pic.png', 'attachments/new/pic.png')
			)
		).toBe('![alt](attachments/new/pic.png?w=50&a=center)');
	});

	it('inserts image and file attachments with a trailing line break at the caret end', () => {
		expect(
			apply(
				'Hello',
				insertAttachment('Hello', 5, {
					path: 'attachments/id/pic.png',
					kind: 'image',
					label: 'pic'
				})
			)
		).toBe('Hello![pic](attachments/id/pic.png)\n');
		expect(
			apply(
				'Hello world',
				insertAttachment('Hello world', 5, {
					path: 'attachments/id/doc.pdf',
					kind: 'file',
					label: 'doc.pdf'
				})
			)
		).toBe('Hello[doc.pdf](attachments/id/doc.pdf) world');
	});
});

describe('Kitchen Sink golden', () => {
	it('reads the seeded renderer tour consistently', () => {
		const source = kitchenSink
			.replaceAll('{{imagePath}}', 'attachments/seed/pic.svg')
			.replaceAll('{{filePath}}', 'attachments/seed/doc.txt')
			.replaceAll('{{dueDate}}', '2026-12-10')
			.replaceAll('{{completedDate}}', '2026-12-01');
		const syntax = readNote(source);

		expect(syntax.title).toBe('Kitchen Sink');
		expect(syntax.tasks).toHaveLength(6);
		expect(syntax.attachments).toEqual([
			{ path: 'attachments/seed/pic.svg', kind: 'image' },
			{ path: 'attachments/seed/doc.txt', kind: 'file' }
		]);
		expect(syntax.links.some((link) => link.kind === 'note')).toBe(true);
		expect(syntax.links.some((link) => link.kind === 'external')).toBe(true);
	});
});
