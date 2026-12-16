import { describe, expect, it } from 'vitest';
import type { Note } from '#lib/types';
import {
	collectTasks,
	filterTasksByTags,
	getCompletedTasks,
	getNoteTasks,
	getNoDateTasks,
	getTaskBucket,
	getTaskDate,
	getTaskTags,
	groupTasksForToday,
	groupUpcomingTasks,
	isCarriedOver,
	isOverdue,
	mergeCoolingTasks,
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

describe('task filters', () => {
	const today = '2026-12-06';

	it('narrows by Tags with AND and normalises them', () => {
		const tasks = [
			task({ text: 'Both', tags: ['work', 'home'] }),
			task({ text: 'Work', tags: ['work'] }),
			task({ text: 'Home', tags: ['home'] })
		];

		expect(filterTasksByTags(tasks, ['work']).map((item) => item.text)).toEqual(['Both', 'Work']);
		expect(filterTasksByTags(tasks, ['#WORK', 'home']).map((item) => item.text)).toEqual(['Both']);
		expect(filterTasksByTags(tasks, [])).toEqual(tasks);
	});

	it('lists the distinct Tags of the containing Notes', () => {
		const tasks = [
			task({ tags: ['work', 'home'] }),
			task({ tags: ['work'] }),
			task({ tags: ['errand'] })
		];

		expect(getTaskTags(tasks)).toEqual(['errand', 'home', 'work']);
	});

	it('partitions the Today filter', () => {
		const tasks = [
			task({ text: 'Overdue', dueDate: '2026-12-05' }),
			task({ text: 'Due today', dueDate: today }),
			task({ text: 'Planned today', plannedDay: today }),
			task({ text: 'Carried', plannedDay: '2026-12-04' }),
			task({ text: 'Future', dueDate: '2026-12-08' }),
			task({ text: 'Undated' }),
			task({ text: 'Done', dueDate: today, checked: true })
		];

		const groups = groupTasksForToday(tasks, today);

		expect(groups.overdue.map((item) => item.text)).toEqual(['Overdue']);
		expect(groups.dueToday.map((item) => item.text)).toEqual(['Due today']);
		expect(groups.plannedToday.map((item) => item.text)).toEqual(['Planned today']);
		expect(groups.carriedOver.map((item) => item.text)).toEqual(['Carried']);
	});

	it('includes completed tasks in Today only when asked', () => {
		const tasks = [task({ text: 'Done', dueDate: today, checked: true })];

		expect(groupTasksForToday(tasks, today).dueToday).toEqual([]);
		expect(
			groupTasksForToday(tasks, today, { includeCompleted: true }).dueToday.map((item) => item.text)
		).toEqual(['Done']);
	});

	it('collects tasks completed today from other dates and undated tasks', () => {
		const tasks = [
			task({ text: 'Carried', plannedDay: '2026-12-04', checked: true, completedDate: today }),
			task({ text: 'Undated', checked: true, completedDate: today }),
			task({ text: 'Older', plannedDay: '2026-12-04', checked: true, completedDate: '2026-12-05' }),
			task({ text: 'No completion date', checked: true })
		];

		const groups = groupTasksForToday(tasks, today, { includeCompleted: true });

		expect(groups.completedToday.map((item) => item.text)).toEqual(['Carried', 'Undated']);
	});

	it('groups Upcoming by Due Date, falling back to the Planned Day', () => {
		const tasks = [
			task({ text: 'Planned', plannedDay: '2026-12-07' }),
			task({ text: 'Due later', dueDate: '2026-12-08' }),
			task({ text: 'Both', dueDate: '2026-12-08', plannedDay: '2026-12-01' }),
			task({ text: 'Today', dueDate: today }),
			task({ text: 'Done later', dueDate: '2026-12-09', checked: true })
		];

		const groups = groupUpcomingTasks(tasks, today);

		expect(groups.map((group) => group.date)).toEqual(['2026-12-07', '2026-12-08']);
		expect(groups[0].tasks.map((item) => item.text)).toEqual(['Planned']);
		expect(groups[1].tasks.map((item) => item.text)).toEqual(['Both', 'Due later']);

		const withCompleted = groupUpcomingTasks(tasks, today, { includeCompleted: true });
		expect(withCompleted.map((group) => group.date)).toEqual([
			'2026-12-07',
			'2026-12-08',
			'2026-12-09'
		]);
	});

	it('prefers the Due Date when choosing a task date', () => {
		expect(getTaskDate(task({ dueDate: '2026-12-08', plannedDay: '2026-12-01' }))).toBe(
			'2026-12-08'
		);
		expect(getTaskDate(task({ plannedDay: '2026-12-01' }))).toBe('2026-12-01');
		expect(getTaskDate(task())).toBeUndefined();
	});

	it('lists only incomplete undated tasks under No date', () => {
		const tasks = [
			task({ text: 'Undated' }),
			task({ text: 'Planned', plannedDay: today }),
			task({ text: 'Due', dueDate: today }),
			task({ text: 'Done', checked: true })
		];

		expect(getNoDateTasks(tasks).map((item) => item.text)).toEqual(['Undated']);
	});

	it('filters Completed by timeframe and sorts newest first', () => {
		const tasks = [
			task({ text: 'Today', checked: true, completedDate: today }),
			task({ text: 'Six days ago', checked: true, completedDate: '2026-11-30' }),
			task({ text: 'Seven days ago', checked: true, completedDate: '2026-11-29' }),
			task({ text: 'Old', checked: true, completedDate: '2026-10-01' }),
			task({ text: 'Unknown', checked: true }),
			task({ text: 'Open', completedDate: today })
		];

		expect(getCompletedTasks(tasks, 'any', today).map((item) => item.text)).toEqual([
			'Today',
			'Six days ago',
			'Seven days ago',
			'Old',
			'Unknown'
		]);
		expect(getCompletedTasks(tasks, '7', today).map((item) => item.text)).toEqual([
			'Today',
			'Six days ago'
		]);
		expect(getCompletedTasks(tasks, '30', today).map((item) => item.text)).toEqual([
			'Today',
			'Six days ago',
			'Seven days ago'
		]);
	});
});

describe('mergeCoolingTasks', () => {
	it('pins a cooling task in its original section position using its live state', () => {
		const live = [task({ key: 'a', text: 'A' }), task({ key: 'c', text: 'C' })];
		const byKey = new Map([
			['a', live[0]],
			['b', task({ key: 'b', text: 'B', checked: true, completedDate: '2026-12-16' })],
			['c', live[1]]
		]);

		const entries = mergeCoolingTasks(
			live,
			'due-today',
			[{ key: 'b', section: 'due-today', after: 'a', seq: 1 }],
			byKey
		);

		expect(entries.map((entry) => entry.task.key)).toEqual(['a', 'b', 'c']);
		expect(entries[1]).toMatchObject({ cooling: true, task: { checked: true } });
	});

	it('orders chained cooling rows after their anchor keys', () => {
		const byKey = new Map([
			['a', task({ key: 'a', text: 'A', checked: true })],
			['b', task({ key: 'b', text: 'B', checked: true })],
			['c', task({ key: 'c', text: 'C', checked: true })]
		]);

		const entries = mergeCoolingTasks(
			[],
			'section',
			[
				{ key: 'c', section: 'section', after: 'b', seq: 1 },
				{ key: 'a', section: 'section', after: null, seq: 2 },
				{ key: 'b', section: 'section', after: 'a', seq: 3 }
			],
			byKey
		);

		expect(entries.map((entry) => entry.task.key)).toEqual(['a', 'b', 'c']);
	});

	it('suppresses the live copy of a task cooling in another section and ignores missing rows', () => {
		const live = [task({ key: 'a', text: 'A' }), task({ key: 'c', text: 'C' })];
		const byKey = new Map([
			['a', live[0]],
			['c', live[1]]
		]);

		const entries = mergeCoolingTasks(
			live,
			'due-today',
			[
				{ key: 'a', section: 'other', after: null, seq: 1 },
				{ key: 'gone', section: 'due-today', after: null, seq: 2 }
			],
			byKey
		);

		expect(entries.map((entry) => entry.task.key)).toEqual(['c']);
		expect(
			mergeCoolingTasks(
				live,
				'other',
				[{ key: 'a', section: 'other', after: null, seq: 1 }],
				byKey
			).map((entry) => entry.task.key)
		).toEqual(['a', 'c']);
	});
});
