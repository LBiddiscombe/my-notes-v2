import { describe, expect, it } from 'vitest';
import { autolinkHref, isExternalHref, isInternalHref } from './linkTargets';

describe('link targets', () => {
	it('treats app routes as internal', () => {
		expect(isInternalHref('/')).toBe(true);
		expect(isInternalHref('/notes/welcome-to-my-notes')).toBe(true);
		expect(isInternalHref('/journal/2026-12-07')).toBe(true);
		expect(isInternalHref('//example.com/notes')).toBe(false);
		expect(isInternalHref('https://example.com')).toBe(false);
	});

	it('treats http(s) URLs as external', () => {
		expect(isExternalHref('https://example.com')).toBe(true);
		expect(isExternalHref('http://example.com')).toBe(true);
		expect(isExternalHref('HTTPS://EXAMPLE.COM')).toBe(true);
		expect(isExternalHref('//example.com')).toBe(true);
		expect(isExternalHref('/notes/welcome-to-my-notes')).toBe(false);
		expect(isExternalHref('mailto:hello@example.com')).toBe(false);
	});

	it('expands bare GFM autolinks like marked does', () => {
		expect(autolinkHref('https://example.com/path')).toBe('https://example.com/path');
		expect(autolinkHref('www.example.com/path')).toBe('http://www.example.com/path');
		expect(autolinkHref('hello@example.com')).toBe('mailto:hello@example.com');
		expect(autolinkHref('mailto:hello@example.com')).toBe('mailto:hello@example.com');
	});
});
