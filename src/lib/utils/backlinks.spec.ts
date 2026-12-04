import { describe, expect, it } from 'vitest';
import type { Note } from '#lib/types';
import { getBacklinks, getInternalLinks } from './backlinks';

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

describe('internal links', () => {
	it('extracts page and journal links', () => {
		const links = getInternalLinks(
			'[A](/notes/alpha) [B](/journal/2026-12-04) [C](/notes/beta#section)'
		);
		expect(links.map((link) => [link.label, link.path])).toEqual([
			['A', '/notes/alpha'],
			['B', '/journal/2026-12-04'],
			['C', '/notes/beta']
		]);
	});

	it('ignores links in code', () => {
		expect(getInternalLinks('`[A](/notes/a)`\n\n```\n[B](/notes/b)\n```')).toEqual([]);
	});

	it('finds backlinks and excludes the target note', () => {
		const target = note({ id: 1, slug: 'target', markdown: '# Target' });
		const linking = note({ id: 2, slug: 'source', markdown: '[Target](/notes/target)' });
		const self = note({ id: 1, slug: 'target', markdown: '# Target\n\n[Self](/notes/target)' });

		expect(getBacklinks([target, linking, self], target).map((item) => item.id)).toEqual([2]);
	});

	it('finds journal backlinks', () => {
		const target = note({
			id: 1,
			kind: 'journal',
			slug: undefined,
			journalDate: '2026-12-04',
			markdown: 'Journal'
		});
		const linking = note({ id: 2, markdown: '[Friday](/journal/2026-12-04)' });
		expect(getBacklinks([target, linking], target).map((item) => item.id)).toEqual([2]);
	});
});
