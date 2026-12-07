import { describe, expect, it } from 'vitest';
import { readNote } from '#lib/noteSyntax';
import type { Note } from '#lib/types';
import { formatJournalDate } from './date';
import { noteHref, noteKindLabel, noteTitle, summariseNote } from './noteSummary';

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

describe('note summary', () => {
	it('uses the first H1 for a Page Note title and falls back when missing', () => {
		expect(noteTitle(note({ markdown: '# Hello\n\nBody' }))).toBe('Hello');
		expect(noteTitle(note({ markdown: 'Body only' }))).toBe('Untitled Note');
	});

	it('uses the formatted Journal Date as the title', () => {
		const journal = note({
			kind: 'journal',
			slug: undefined,
			journalDate: '2026-12-04',
			markdown: 'Body'
		});

		expect(noteTitle(journal)).toBe(formatJournalDate('2026-12-04'));
		expect(summariseNote(journal).title).toBe(formatJournalDate('2026-12-04'));
	});

	it('builds Page Note and Journal Entry hrefs', () => {
		expect(noteHref(note({ markdown: '', slug: 'alpha' }))).toBe('/notes/alpha');
		expect(noteHref(note({ markdown: '', slug: undefined }))).toBe('/notes');
		expect(
			noteHref(note({ kind: 'journal', slug: undefined, journalDate: '2026-12-04', markdown: '' }))
		).toBe('/journal/2026-12-04');
	});

	it('labels Page Notes and Journal Entries', () => {
		expect(noteKindLabel(note({ markdown: '' }))).toBe('Page note');
		expect(noteKindLabel(note({ kind: 'journal', markdown: '' }))).toBe('Journal entry');
	});

	it('summarises title, excerpt, tags and kind label', () => {
		const summary = summariseNote(
			note({ markdown: '# Hello\n\nA **short** note. #work\n\n- [ ] Task' })
		);

		expect(summary).toMatchObject({
			title: 'Hello',
			href: '/notes/note',
			kindLabel: 'Page note',
			tags: ['work']
		});
		expect(summary.excerpt).toContain('A short note.');
		expect(summary.excerpt).not.toContain('Hello');
	});

	it('honours an excerpt length', () => {
		const summary = summariseNote(note({ markdown: `# Title\n\n${'a'.repeat(40)}` }), {
			excerptLength: 10
		});

		expect(summary.excerpt).toBe('a'.repeat(10));
	});

	it('reuses a provided NoteSyntax instead of parsing the Note again', () => {
		const syntax = readNote('# Provided\n\nBody #tag');
		const summary = summariseNote(note({ markdown: '# Different\n\nIgnored' }), { syntax });

		expect(summary.title).toBe('Provided');
		expect(summary.tags).toEqual(['tag']);
	});
});
