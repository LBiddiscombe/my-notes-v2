import { describe, expect, it } from 'vitest';
import type { Note } from '#lib/types';
import {
	collectTasks,
	getNoteTasks,
	getTaskBucket,
	isCarriedOver,
	isOverdue,
	parseTaskLines,
	type Task
} from './tasks';

function note(overrides: Partial<Note> & Pick<Note, 'markdown'>): Note {
	return {
		id: 1,
		kind: 'page',
		slug: 'note',
		createdAt: new Date(2026, 0, 1),
		updatedAt: new Date(2026, 0, 1),
		...overrides
	};
}

function task(overrides: Partial<Task> = {}): Task {
	return {
		key: 'note:1:0',
		note: note({ markdown: '' }),
		line: 0,
		taskIndex: 0,
		indent: '',
		marker: '-',
		checked: false,
		text: 'A task',
		tags: [],
		...overrides
	};
}

describe('task parser', () => {
	it('parses checked, unchecked and nested task lines', () => {
		const tasks = parseTaskLines(
			['- [ ] First', '  - [x] Nested', '* [X] Star', '+ [ ] Plus'].join('\n')
		);

		expect(tasks).toHaveLength(4);
		expect(tasks[0]).toMatchObject({
			line: 0,
			taskIndex: 0,
			indent: '',
			marker: '-',
			checked: false,
			text: 'First'
		});
		expect(tasks[1]).toMatchObject({
			line: 1,
			taskIndex: 1,
			indent: '  ',
			marker: '-',
			checked: true,
			text: 'Nested'
		});
		expect(tasks[2]).toMatchObject({ marker: '*', checked: true, text: 'Star' });
		expect(tasks[3]).toMatchObject({ marker: '+', checked: false, text: 'Plus' });
	});

	it('extracts Due and Completed Dates and removes them from the text', () => {
		const [parsed] = parseTaskLines('- [x] Ship release @due(2026-12-11) @completed(2026-12-09)');

		expect(parsed.text).toBe('Ship release');
		expect(parsed.dueDate).toBe('2026-12-11');
		expect(parsed.completedDate).toBe('2026-12-09');
	});

	it('reads date tokens at the start of a task', () => {
		const [parsed] = parseTaskLines('- [ ] @due(2026-12-11) Send the report');

		expect(parsed.text).toBe('Send the report');
		expect(parsed.dueDate).toBe('2026-12-11');
	});

	it('leaves invalid date tokens visible and unparsed', () => {
		const [parsed] = parseTaskLines('- [ ] Wait @due(2026-13-40)');

		expect(parsed.dueDate).toBeUndefined();
		expect(parsed.text).toBe('Wait @due(2026-13-40)');
	});

	it('ignores task lines inside fenced code blocks', () => {
		const markdown = [
			'- [ ] Real',
			'```md',
			'- [ ] Backtick fake',
			'```',
			'~~~',
			'- [ ] Tilde fake',
			'~~~',
			'- [ ] After'
		].join('\n');
		const tasks = parseTaskLines(markdown);

		expect(tasks.map((parsed) => parsed.text)).toEqual(['Real', 'After']);
		expect(tasks.map((parsed) => parsed.line)).toEqual([0, 7]);
		expect(tasks.map((parsed) => parsed.taskIndex)).toEqual([0, 1]);
	});

	it('parses Windows line endings', () => {
		const tasks = parseTaskLines('- [ ] First\r\n- [x] Second');

		expect(tasks.map((parsed) => parsed.text)).toEqual(['First', 'Second']);
		expect(tasks.map((parsed) => parsed.line)).toEqual([0, 1]);
	});

	it('ignores ordered lists, plain bullets and inline checkboxes', () => {
		const tasks = parseTaskLines(
			['1. [ ] Ordered', '- Plain bullet', 'Text with - [ ] inline', '- [ ] Real'].join('\n')
		);

		expect(tasks.map((parsed) => parsed.text)).toEqual(['Real']);
	});
});

describe('tasks derived from Notes', () => {
	it('gives Journal tasks a Planned Day and both kinds their Tags', () => {
		const journal = note({
			id: 7,
			kind: 'journal',
			slug: undefined,
			journalDate: '2026-12-04',
			markdown: '#journal\n\n- [ ] Write the report @due(2026-12-05)'
		});

		const [derived] = getNoteTasks(journal);

		expect(derived).toMatchObject({
			key: 'note:7:2',
			line: 2,
			plannedDay: '2026-12-04',
			tags: ['journal'],
			dueDate: '2026-12-05'
		});
		expect(derived.note).toBe(journal);
	});

	it('does not give Page Note tasks a Planned Day', () => {
		const page = note({ markdown: '# Work\n\n- [ ] Email the team' });

		expect(getNoteTasks(page)[0].plannedDay).toBeUndefined();
	});

	it('collects tasks from active Notes only', () => {
		const notes = [
			note({ id: 1, markdown: '- [ ] Page' }),
			note({ id: 2, markdown: '- [ ] Deleted', deletedAt: new Date(2026, 0, 2) }),
			note({ id: 3, kind: 'journal', journalDate: '2026-12-04', markdown: '- [ ] Journal' })
		];

		const tasks = collectTasks(notes);

		expect(tasks.map((derived) => derived.text)).toEqual(['Page', 'Journal']);
		expect(tasks.map((derived) => derived.note.id)).toEqual([1, 3]);
	});
});

describe('task classification', () => {
	it('buckets tasks by completion, Due Date and Planned Day', () => {
		const today = '2026-12-06';

		expect(getTaskBucket(task({ checked: true, dueDate: today }), today)).toBe('completed');
		expect(getTaskBucket(task({ dueDate: today }), today)).toBe('today');
		expect(getTaskBucket(task({ dueDate: '2026-12-01' }), today)).toBe('today');
		expect(getTaskBucket(task({ dueDate: '2026-12-07' }), today)).toBe('upcoming');
		expect(getTaskBucket(task({ plannedDay: today }), today)).toBe('today');
		expect(getTaskBucket(task({ plannedDay: '2026-12-07' }), today)).toBe('upcoming');
		expect(getTaskBucket(task(), today)).toBe('no-date');
	});

	it('flags only incomplete tasks past their Due Date as overdue', () => {
		expect(isOverdue(task({ dueDate: '2026-12-05' }), '2026-12-06')).toBe(true);
		expect(isOverdue(task({ dueDate: '2026-12-06' }), '2026-12-06')).toBe(false);
		expect(isOverdue(task({ dueDate: '2026-12-05', checked: true }), '2026-12-06')).toBe(false);
		expect(isOverdue(task(), '2026-12-06')).toBe(false);
	});

	it('treats dated-past Journal tasks without a Due Date as carried over', () => {
		expect(isCarriedOver(task({ plannedDay: '2026-12-05' }), '2026-12-06')).toBe(true);
		expect(
			isCarriedOver(task({ plannedDay: '2026-12-05', dueDate: '2026-12-05' }), '2026-12-06')
		).toBe(false);
		expect(isCarriedOver(task({ plannedDay: '2026-12-06' }), '2026-12-06')).toBe(false);
		expect(isCarriedOver(task({ plannedDay: '2026-12-05', checked: true }), '2026-12-06')).toBe(
			false
		);
	});
});
