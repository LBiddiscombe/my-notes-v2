import { describe, expect, it } from 'vitest';
import {
	replaceAttachmentImageSize,
	replaceAttachmentImageWidth,
	replaceAttachmentPath
} from './markdownImages';

const path = 'attachments/abc123/diagram.png';

describe('attachment image Markdown', () => {
	it('rewrites a Markdown image to sized HTML with width and height', () => {
		expect(replaceAttachmentImageSize(`![Diagram](${path})`, path, 320, 180, 'Diagram')).toBe(
			`<img src="${path}" alt="Diagram" width="320" height="180">`
		);
	});

	it('rewrites an existing HTML image and escapes alt quotes', () => {
		expect(
			replaceAttachmentImageSize(
				`<img src="${path}" alt="old" width="100">`,
				path,
				240,
				120,
				'Say "hi"'
			)
		).toBe(`<img src="${path}" alt="Say &quot;hi&quot;" width="240" height="120">`);
	});

	it('keeps width-only output when no height is supplied', () => {
		expect(replaceAttachmentImageWidth(`![A](${path})`, path, 300, 'A')).toBe(
			`<img src="${path}" alt="A" width="300">`
		);
	});

	it('replaces every reference to an attachment path', () => {
		const markdown = [
			`![Image](${path})`,
			`[File](${path})`,
			`<img src="${path}" alt="Image" width="200">`
		].join('\n');
		const next = replaceAttachmentPath(markdown, path, 'attachments/new-id/new.png');

		expect(next).not.toContain(path);
		expect(next.match(/attachments\/new-id\/new\.png/g)).toHaveLength(3);
		expect(replaceAttachmentPath(markdown, path, path)).toBe(markdown);
	});
});
