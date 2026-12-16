import { describe, expect, it } from 'vitest';
import {
	attachmentFilename,
	attachmentId,
	attachmentMarkdownLink,
	findReferencedAttachmentIds,
	formatAttachmentPath,
	isAttachmentPath,
	parseAttachmentReference
} from './reference';

describe('attachment references', () => {
	it('parses stable attachment paths and ignores query or hash', () => {
		expect(parseAttachmentReference('attachments/abc/pic.png')).toEqual({
			id: 'abc',
			filename: 'pic.png',
			path: 'attachments/abc/pic.png'
		});
		expect(parseAttachmentReference('attachments/abc/pic.png?size=large#preview')).toEqual({
			id: 'abc',
			filename: 'pic.png',
			path: 'attachments/abc/pic.png'
		});
	});

	it('returns undefined for malformed attachment paths', () => {
		expect(parseAttachmentReference('notes/abc/pic.png')).toBeUndefined();
		expect(parseAttachmentReference('attachments/abc')).toBeUndefined();
		expect(parseAttachmentReference('attachments//pic.png')).toBeUndefined();
		expect(parseAttachmentReference('https://example.com/attachments/abc/pic.png')).toBeUndefined();
	});

	it('formats a path from an id and filename', () => {
		expect(formatAttachmentPath({ id: 'abc', filename: 'pic.png' })).toBe(
			'attachments/abc/pic.png'
		);
	});

	it('reads ids and decoded filenames', () => {
		expect(attachmentId('attachments/abc/my%20file.pdf')).toBe('abc');
		expect(attachmentFilename('attachments/abc/my%20file.pdf')).toBe('my file.pdf');
		expect(attachmentFilename('not-an-attachment')).toBe('not-an-attachment');
	});

	it('recognises attachment paths only', () => {
		expect(isAttachmentPath('attachments/abc/pic.png')).toBe(true);
		expect(isAttachmentPath('/attachments/abc/pic.png')).toBe(false);
		expect(isAttachmentPath('attachments/abc')).toBe(true);
		expect(isAttachmentPath('https://example.com')).toBe(false);
	});
});

describe('referenced attachment ids', () => {
	it('collects Markdown, HTML, reference and duplicate references', () => {
		const markdown = [
			'![Image](attachments/a/pic.png)',
			'[File](attachments/b/doc.pdf)',
			'<img src="attachments/c/pic.png" width="10">',
			'',
			'[ref]: attachments/d/doc.pdf',
			'',
			'![Duplicate](attachments/a/other.png)',
			'`![Ignored](attachments/ignored/pic.png)`'
		].join('\n');

		expect([...findReferencedAttachmentIds(markdown)]).toEqual(['a', 'b', 'c', 'd']);
	});

	it('returns no ids for ordinary Markdown', () => {
		expect(findReferencedAttachmentIds('# Note\n\nNo files here.')).toEqual(new Set());
	});
});

describe('attachment Markdown links', () => {
	it('builds paste-ready Markdown for images and files', () => {
		expect(attachmentMarkdownLink({ id: 'abc', filename: 'diagram.png', mime: 'image/png' })).toBe(
			'![diagram](attachments/abc/diagram.png)'
		);
		expect(
			attachmentMarkdownLink({ id: 'abc', filename: 'report.pdf', mime: 'application/pdf' })
		).toBe('[report.pdf](attachments/abc/report.pdf)');
	});
});
