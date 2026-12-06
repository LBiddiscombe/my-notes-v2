import { describe, expect, it } from 'vitest';
import {
	getExcerpt,
	getTags,
	getTitle,
	rewriteInternalLinks,
	setTitle,
	toggleTaskAtIndex
} from './markdown';

describe('markdown helpers', () => {
	it('reads the first H1 as the title', () => {
		expect(getTitle('# Hello\n\nBody')).toBe('Hello');
	});

	it('falls back when there is no H1', () => {
		expect(getTitle('Body only', 'Fallback')).toBe('Fallback');
	});

	it('sets the first H1', () => {
		expect(setTitle('# Old\n\nBody', 'New')).toBe('# New\n\nBody');
	});

	it('prepends an H1 when missing', () => {
		expect(setTitle('Body', 'New')).toBe('# New\n\nBody\n');
	});

	it('rewrites internal links without touching similar slugs', () => {
		const markdown =
			'[A](/notes/old-slug) [B](/notes/old-slug#section) [C](/notes/old-slug-2) [D](/notes/other)';
		expect(rewriteInternalLinks(markdown, 'old-slug', 'new-slug')).toBe(
			'[A](/notes/new-slug) [B](/notes/new-slug#section) [C](/notes/old-slug-2) [D](/notes/other)'
		);
	});

	it('extracts inline tags but not headings', () => {
		expect(getTags('# Heading\n\nText #work and #personal')).toEqual(['work', 'personal']);
	});

	it('toggles the nth task and manages the completed date', () => {
		const markdown = '- [ ] First\n- [ ] Second';
		const checked = toggleTaskAtIndex(markdown, 1);
		expect(checked).toMatch(/- \[x\] Second @completed\(\d{4}-\d{2}-\d{2}\)/);
		expect(toggleTaskAtIndex(checked, 1)).toBe('- [ ] First\n- [ ] Second');
	});

	it('counts + tasks alongside - and * tasks', () => {
		const markdown = '+ [ ] First\n* [ ] Second';
		expect(toggleTaskAtIndex(markdown, 1)).toMatch(/\* \[x\] Second/);
	});

	it('ignores tags in code and link destinations', () => {
		const markdown = '`#inline`\n\n```\n#code\n```\n\n[link](https://example.com/#anchor) #real';
		expect(getTags(markdown)).toEqual(['real']);
	});

	it('builds a plain excerpt without the title', () => {
		expect(getExcerpt('# Title\n\nA **short** note.')).toBe('A short note.');
	});
});
