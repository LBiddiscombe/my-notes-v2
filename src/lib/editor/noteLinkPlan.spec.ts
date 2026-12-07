import { describe, expect, it } from 'vitest';
import type { Note } from '#lib/types';
import { planNoteLink } from './noteLinkPlan';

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

function page(id: number, title: string, slug: string): Note {
	return note({ id, slug, markdown: `# ${title}\n\n` });
}

function titleOf(note: Note): string {
	return note.markdown.replace(/^# /, '').split('\n')[0];
}

describe('note link plan', () => {
	it('offers only Create when nothing matches', () => {
		const plan = planNoteLink([page(1, 'Kitchen Sink', 'kitchen-sink')], 'Kitchen Plan', titleOf);

		expect(plan.candidates).toEqual([]);
		expect(plan.createTitle).toBe('Kitchen Plan');
		expect(plan.filter).toBe(true);
	});

	it('offers matching Notes and a trailing Create for a partial Title', () => {
		const plan = planNoteLink([page(1, 'Kitchen Sink', 'kitchen-sink')], 'Kitchen', titleOf);

		expect(plan.candidates.map((candidate) => candidate.note.slug)).toEqual(['kitchen-sink']);
		expect(plan.createTitle).toBe('Kitchen');
	});

	it('suppresses Create for an exact Title, ignoring case and surrounding whitespace', () => {
		const existing = page(1, 'Kitchen Sink', 'legacy-kitchen');
		const plan = planNoteLink([existing], '  kitchen sink  ', titleOf);

		expect(plan.candidates[0].note.slug).toBe('legacy-kitchen');
		expect(plan.createTitle).toBeUndefined();
		expect(plan.filter).toBe(true);
	});

	it('treats a slug-equivalent Title as the existing Page Note', () => {
		const plan = planNoteLink([page(1, 'Kitchen Sink', 'kitchen-sink')], 'Kitchen Sink!', titleOf);

		expect(plan.candidates[0].note.slug).toBe('kitchen-sink');
		expect(plan.createTitle).toBeUndefined();
		expect(plan.filter).toBe(false);
	});

	it('does not let a Journal Entry suppress Create', () => {
		const journal = note({
			id: 2,
			kind: 'journal',
			slug: undefined,
			journalDate: '2026-12-07',
			markdown: '# Kitchen\n\n'
		});
		const plan = planNoteLink([journal], 'Kitchen', titleOf);

		expect(plan.candidates.map((candidate) => candidate.note.kind)).toEqual(['journal']);
		expect(plan.createTitle).toBe('Kitchen');
	});

	it('pins the exact Page Note even when the match list is capped', () => {
		const notes = Array.from({ length: 45 }, (_, index) =>
			page(index + 10, `Kitchen ${index}`, `kitchen-${index}`)
		);
		notes.push(page(99, 'Kitchen', 'kitchen'));

		const plan = planNoteLink(notes, 'Kitchen', titleOf);

		expect(plan.candidates).toHaveLength(40);
		expect(plan.candidates[0].note.slug).toBe('kitchen');
		expect(plan.createTitle).toBeUndefined();
	});

	it('returns nothing for an empty query', () => {
		const plan = planNoteLink([page(1, 'Kitchen Sink', 'kitchen-sink')], '   ', titleOf);

		expect(plan.candidates).toEqual([]);
		expect(plan.createTitle).toBeUndefined();
	});
});
