import { describe, expect, it } from 'vitest';
import { slugify } from './slug';

describe('slugify', () => {
	it('creates a clean slug', () => {
		expect(slugify('  My Great Note!  ')).toBe('my-great-note');
	});

	it('collapses spaces, underscores and repeated hyphens', () => {
		expect(slugify('A__B   C--D')).toBe('a-b-c-d');
	});

	it('falls back to untitled', () => {
		expect(slugify('!!!')).toBe('untitled');
	});
});
