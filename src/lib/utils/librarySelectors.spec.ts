import { describe, expect, it } from 'vitest';
import { readNote } from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import {
	activeNotesOf,
	bookmarksOf,
	journalByDateOf,
	journalNotesOf,
	pageNotesOf,
	tagSummariesOf,
	tasksOf,
	trashedNotesOf
} from './librarySelectors';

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

const notes = [
	note({
		id: 1,
		slug: 'one',
		bookmarked: true,
		updatedAt: new Date(2026, 0, 3),
		markdown: '# One\n\n#work'
	}),
	note({
		id: 2,
		slug: 'two',
		updatedAt: new Date(2026, 0, 2),
		markdown: '# Two\n\n#work #home'
	}),
	note({
		id: 3,
		kind: 'journal',
		slug: undefined,
		journalDate: '2026-12-04',
		updatedAt: new Date(2026, 0, 1),
		markdown: '- [ ] Ship it #work'
	}),
	note({
		id: 4,
		slug: 'trashed',
		deletedAt: new Date(2026, 0, 4),
		markdown: '# Trash\n\n#ignored\n\n- [ ] Old task'
	}),
	note({
		id: 5,
		slug: 'newer-trash',
		deletedAt: new Date(2026, 0, 5),
		markdown: '# Newer Trash'
	})
];

describe('library selectors', () => {
	it('derives active, page, journal and bookmark buckets', () => {
		expect(activeNotesOf(notes).map((item) => item.id)).toEqual([1, 2, 3]);
		expect(pageNotesOf(notes).map((item) => item.id)).toEqual([1, 2]);
		expect(journalNotesOf(notes).map((item) => item.id)).toEqual([3]);
		expect(bookmarksOf(notes).map((item) => item.id)).toEqual([1]);
	});

	it('orders Trash by deletion time, newest first', () => {
		expect(trashedNotesOf(notes).map((item) => item.id)).toEqual([5, 4]);
	});

	it('indexes Journal Entries by date', () => {
		const byDate = journalByDateOf(notes);

		expect(byDate.get('2026-12-04')?.id).toBe(3);
		expect(byDate.size).toBe(1);
	});

	it('summarises Tags from active Notes only', () => {
		expect(tagSummariesOf(notes, (note) => readNote(note.markdown))).toEqual([
			{ tag: 'work', count: 3 },
			{ tag: 'home', count: 1 }
		]);
	});

	it('collects Tasks from active Notes only', () => {
		const tasks = tasksOf(notes, (note) => readNote(note.markdown));

		expect(tasks.map((task) => task.text)).toEqual(['Ship it #work']);
		expect(tasks[0].note.id).toBe(3);
	});
});
