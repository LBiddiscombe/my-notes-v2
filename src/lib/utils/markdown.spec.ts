import { describe, expect, it } from 'vitest';
import { getExcerpt, getTags, getTitle } from './markdown';

describe('markdown helpers', () => {
	it('reads the first H1 as the title', () => {
		expect(getTitle('# Hello\n\nBody')).toBe('Hello');
	});

	it('falls back when there is no H1', () => {
		expect(getTitle('Body only', 'Fallback')).toBe('Fallback');
	});

	it('extracts inline tags but not headings', () => {
		expect(getTags('# Heading\n\nText #work and #personal')).toEqual(['work', 'personal']);
	});

	it('ignores tags in code and link destinations', () => {
		const markdown = '`#inline`\n\n```\n#code\n```\n\n[link](https://example.com/#anchor) #real';
		expect(getTags(markdown)).toEqual(['real']);
	});

	it('builds a plain excerpt without the title', () => {
		expect(getExcerpt('# Title\n\nA **short** note.')).toBe('A short note.');
	});
});
