import { describe, expect, it } from 'vitest';
import type { Attachment, Note } from '#lib/types';
import { computeLibraryStats } from './libraryStats';

function makeNote(overrides: Partial<Note> = {}): Note {
	return {
		kind: 'page',
		slug: 'note',
		markdown: '# Note',
		createdAt: new Date('2026-01-01T12:00:00.000Z'),
		updatedAt: new Date('2026-01-01T12:00:00.000Z'),
		...overrides
	};
}

function makeAttachment(overrides: Partial<Attachment> = {}): Attachment {
	return {
		id: 'a1',
		filename: 'dish.png',
		mime: 'image/png',
		size: 10,
		hash: 'hash-a',
		blob: new Blob(['dish'], { type: 'image/png' }),
		createdAt: new Date('2026-01-01T12:00:00.000Z'),
		...overrides
	};
}

describe('computeLibraryStats', () => {
	it('summarises Notes, Tasks, Tags, Links and Attachments without content', () => {
		const alpha = makeNote({
			id: 1,
			slug: 'alpha',
			bookmarked: true,
			createdAt: new Date('2026-01-01T12:00:00.000Z'),
			updatedAt: new Date('2026-01-04T12:00:00.000Z'),
			markdown: `# Alpha

#dinner #quick

See [Beta](/notes/beta) and [Missing](/notes/missing) and [Site](https://example.com).

- [ ] Prep @due(2026-01-01)
- [x] Cook @completed(2026-01-02)

| step | time |
| --- | --- |
| prep | 10 |

![dish](attachments/a1/dish.png)
`
		});
		const beta = makeNote({
			id: 2,
			slug: 'beta',
			createdAt: new Date('2025-12-20T12:00:00.000Z'),
			updatedAt: new Date('2025-12-21T12:00:00.000Z'),
			markdown: `# Beta

#dinner

\`\`\`mermaid
graph TD
A --> B
\`\`\`

- [ ] Buy basil
`
		});
		const journal = makeNote({
			id: 3,
			kind: 'journal',
			slug: undefined,
			journalDate: '2026-01-02',
			createdAt: new Date('2026-01-02T12:00:00.000Z'),
			updatedAt: new Date('2026-01-02T12:00:00.000Z'),
			markdown: `#dinner #quick

Made [Alpha](/notes/alpha).

- [ ] Eat
`
		});
		const trashed = makeNote({
			id: 4,
			slug: 'old',
			deletedAt: new Date('2026-01-03T12:00:00.000Z'),
			createdAt: new Date('2025-11-01T12:00:00.000Z'),
			updatedAt: new Date('2025-11-02T12:00:00.000Z'),
			markdown: '# Old\n\n#dinner\n'
		});
		const notes = [alpha, beta, journal, trashed];
		const attachments = [
			makeAttachment({ id: 'a1', size: 10, hash: 'hash-a' }),
			makeAttachment({ id: 'a2', filename: 'other.png', size: 20, hash: 'hash-a' })
		];

		const stats = computeLibraryStats(notes, attachments, {
			today: '2026-01-05',
			importBatches: 2
		});

		expect(stats.schemaVersion).toBe(1);
		expect(stats.notes).toMatchObject({
			total: 4,
			pages: 2,
			journals: 1,
			active: 3,
			trashed: 1,
			bookmarked: 1,
			importBatches: 2
		});
		expect(stats.notes.markdownChars.count).toBe(4);
		expect(stats.notes.markdownChars.sum).toBe(
			notes.reduce((total, note) => total + note.markdown.length, 0)
		);
		expect(stats.notes.pageMarkdownChars.count).toBe(2);
		expect(stats.notes.pageMarkdownChars.sum).toBe(alpha.markdown.length + beta.markdown.length);
		expect(stats.notes.journalMarkdownChars.count).toBe(1);
		expect(stats.notes.journalMarkdownChars.sum).toBe(journal.markdown.length);

		expect(stats.dates).toMatchObject({
			earliestCreatedAt: '2025-11-01T12:00:00.000Z',
			latestCreatedAt: '2026-01-02T12:00:00.000Z',
			earliestUpdatedAt: '2025-11-02T12:00:00.000Z',
			latestUpdatedAt: '2026-01-04T12:00:00.000Z',
			earliestJournalDate: '2026-01-02',
			latestJournalDate: '2026-01-02',
			journalSpanDays: 1,
			journalCoverage: 1
		});

		expect(stats.tasks).toMatchObject({
			total: 4,
			open: 3,
			completed: 1,
			withDueDate: 1,
			withCompletedDate: 1,
			withPlannedDay: 1,
			openOverdue: 1,
			openCarriedOver: 1,
			notesWithTasks: 3
		});
		expect(stats.tasks.perNote).toMatchObject({ count: 3, sum: 4, max: 2, p50: 1, p90: 2 });

		expect(stats.tags).toMatchObject({
			unique: 2,
			notesWithTags: 3,
			assignments: 5,
			singleUse: 0,
			topCounts: [3, 2]
		});
		expect(stats.tags.perNote).toMatchObject({ count: 3, sum: 5, max: 2, p50: 2 });
		expect(stats.tags.usage).toMatchObject({ count: 2, sum: 5, max: 3, p50: 2, p90: 3 });

		expect(stats.links).toMatchObject({
			internal: 3,
			external: 1,
			unresolved: 1,
			notesWithLinks: 2,
			uniqueTargets: 3,
			resolvedTargets: 2,
			notesWithBacklinks: 2,
			topTargetCounts: [1, 1]
		});
		expect(stats.links.targetFanout).toMatchObject({ count: 2, sum: 2, max: 1, p50: 1 });
		expect(stats.links.perNote).toMatchObject({ count: 2, sum: 3, max: 2, p50: 1, p90: 2 });

		expect(stats.attachments).toMatchObject({
			count: 2,
			totalBytes: 30,
			uniqueHashes: 1,
			duplicateHashes: 1,
			referenced: 1,
			referencedBytes: 10,
			orphaned: 1,
			missingReferences: 0,
			notesWithAttachments: 1
		});
		expect(stats.attachments.sizes).toMatchObject({
			count: 2,
			sum: 30,
			min: 10,
			max: 20,
			mean: 15,
			p50: 10,
			p90: 20
		});

		expect(stats.content).toEqual({
			notesWithFencedCode: 1,
			notesWithTables: 1,
			notesWithMermaid: 1,
			notesWithImages: 1,
			notesWithHtml: 0
		});
	});

	it('returns zeroed summaries for an empty Library', () => {
		const stats = computeLibraryStats([], []);

		expect(stats.notes.total).toBe(0);
		expect(stats.notes.markdownChars).toEqual({
			count: 0,
			sum: 0,
			min: 0,
			max: 0,
			mean: 0,
			p50: 0,
			p90: 0,
			p99: 0
		});
		expect(stats.tasks.total).toBe(0);
		expect(stats.tags.unique).toBe(0);
		expect(stats.links.uniqueTargets).toBe(0);
		expect(stats.attachments.count).toBe(0);
		expect(stats.dates.journalSpanDays).toBe(0);
		expect(stats.dates.earliestCreatedAt).toBeNull();
	});

	it('does not count a Note linking to itself as a Backlink', () => {
		const self = makeNote({
			id: 1,
			slug: 'self',
			markdown: '# Self\n\n[Self](/notes/self)\n'
		});

		const stats = computeLibraryStats([self], []);

		expect(stats.links.internal).toBe(1);
		expect(stats.links.resolvedTargets).toBe(1);
		expect(stats.links.notesWithBacklinks).toBe(0);
	});
});
