import { describe, expect, it } from 'vitest';
import {
	canOpenAttachmentMime,
	isInlineImageMime,
	normalizeAttachmentMime
} from './attachmentTypes';

describe('attachment MIME handling', () => {
	it('normalises declared MIME types', () => {
		expect(normalizeAttachmentMime('IMAGE/PNG; charset=binary', 'photo.png')).toBe('image/png');
	});

	it('infers a MIME type from the filename when the Blob has none', () => {
		expect(normalizeAttachmentMime('', 'report.pdf')).toBe('application/pdf');
		expect(normalizeAttachmentMime(undefined, 'notes.md')).toBe('text/markdown');
	});

	it('falls back to a safe binary type for unknown files', () => {
		expect(normalizeAttachmentMime('', 'archive.unknown')).toBe('application/octet-stream');
		expect(normalizeAttachmentMime('not a mime', 'archive.unknown')).toBe(
			'application/octet-stream'
		);
	});

	it('only renders a safe image allowlist inline', () => {
		expect(isInlineImageMime('image/png')).toBe(true);
		expect(isInlineImageMime('image/svg+xml')).toBe(true);
		expect(isInlineImageMime('text/html')).toBe(false);
		expect(isInlineImageMime('application/octet-stream')).toBe(false);
	});

	it('opens only known-safe files directly and makes everything else download-only', () => {
		expect(canOpenAttachmentMime('application/pdf')).toBe(true);
		expect(canOpenAttachmentMime('text/plain')).toBe(true);
		expect(canOpenAttachmentMime('image/png')).toBe(true);
		expect(canOpenAttachmentMime('image/svg+xml')).toBe(false);
		expect(canOpenAttachmentMime('text/html')).toBe(false);
		expect(canOpenAttachmentMime('application/octet-stream')).toBe(false);
	});
});
