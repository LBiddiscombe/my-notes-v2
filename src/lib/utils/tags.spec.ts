import { describe, expect, it } from 'vitest';
import type { Note } from '#lib/types';
import {
	activeTagsFromUrl,
	filterNotesByTags,
	getTagSummaries,
	normalizeTag,
	removeTagFromMarkdown,
	renameTagInMarkdown
} from './tags';

function note(markdown: string, id = 1): Note {
	return {
		id,
		kind: 'page',
		slug: `note-${id}`,
		markdown,
		createdAt: new Date(2026, 0, id),
		updatedAt: new Date(2026, 0, id)
	};
}

describe('tag helpers', () => {
	it('normalizes tags', () => {
		expect(normalizeTag('  #Work ')).toBe('work');
	});

	it('counts tags across notes and sorts by count', () => {
		const notes = [note('# A\n\n#work #home', 1), note('# B\n\n#work', 2), note('# C\n\n#home', 3)];
		expect(getTagSummaries(notes)).toEqual([
			{ tag: 'home', count: 2 },
			{ tag: 'work', count: 2 }
		]);
	});

	it('filters with AND semantics', () => {
		const notes = [note('# A\n\n#work #home', 1), note('# B\n\n#work', 2), note('# C\n\n#home', 3)];
		expect(filterNotesByTags(notes, ['work', 'home']).map((item) => item.id)).toEqual([1]);
	});

	it('renames tags only outside code and links', () => {
		const markdown = '#work `#work`\n\n```\n#work\n```\n\n#work [link](/x#work) https://x/#work';
		expect(renameTagInMarkdown(markdown, 'work', 'job')).toBe(
			'#job `#work`\n\n```\n#work\n```\n\n#job [link](/x#work) https://x/#work'
		);
	});

	it('removes tags and leaves readable spacing', () => {
		expect(removeTagFromMarkdown('One #work two', 'work')).toBe('One two');
		expect(removeTagFromMarkdown('One\n#work\nTwo', 'work')).toBe('One\n\nTwo');
	});

	it('reads active tags from a tag route and query string', () => {
		expect(activeTagsFromUrl('/tags/Work', new URLSearchParams('tags=home,work'))).toEqual([
			'work',
			'home'
		]);
	});
});
