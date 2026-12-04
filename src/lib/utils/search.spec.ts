import { describe, expect, it } from 'vitest';
import type { Note } from '#lib/types';
import { searchNotes } from './search';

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

describe('search helpers', () => {
	it('ranks title matches above body matches', () => {
		const notes = [
			note({ id: 1, slug: 'body', markdown: '# Other\n\nA body about lanterns.' }),
			note({ id: 2, slug: 'title', markdown: '# Lantern guide\n\nBody.' })
		];
		const results = searchNotes(notes, 'lantern');
		expect(results.map((result) => result.note.id)).toEqual([2, 1]);
	});

	it('finds journal entries by display date and ISO date', () => {
		const journal = note({
			id: 3,
			kind: 'journal',
			slug: undefined,
			journalDate: '2026-12-04',
			markdown: 'Journal body'
		});
		expect(searchNotes([journal], 'December')).toHaveLength(1);
		expect(searchNotes([journal], '2026-12-04')).toHaveLength(1);
	});

	it('matches tags and applies selected tags with AND', () => {
		const notes = [
			note({ id: 1, markdown: '# Work\n\n#work #home' }),
			note({ id: 2, markdown: '# Home\n\n#home' })
		];
		expect(searchNotes(notes, '#work').map((result) => result.note.id)).toEqual([1]);
		expect(searchNotes(notes, 'home', ['work']).map((result) => result.note.id)).toEqual([1]);
	});

	it('builds a snippet around the match', () => {
		const long = 'A'.repeat(100);
		const notes = [note({ markdown: `# Title\n\n${long} lantern ${long}` })];
		const result = searchNotes(notes, 'lantern')[0];
		expect(result.snippet).toContain('lantern');
		expect(result.snippet.startsWith('…')).toBe(true);
	});

	it('returns nothing for an empty query', () => {
		expect(searchNotes([note({ markdown: '# Title' })], '  ')).toEqual([]);
	});
});
