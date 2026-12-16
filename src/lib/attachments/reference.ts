import { readNote } from '#lib/noteSyntax';
import type { Attachment } from '#lib/types';
import { isInlineImageMime } from '#lib/utils/attachmentTypes';
import {
	attachmentFilename,
	attachmentId,
	formatAttachmentPath,
	isAttachmentPath,
	parseAttachmentReference,
	type AttachmentReference
} from './path';

export {
	attachmentFilename,
	attachmentId,
	formatAttachmentPath,
	isAttachmentPath,
	parseAttachmentReference,
	type AttachmentReference
};

/** Every attachment id referenced by a Note's Markdown. */
export function findReferencedAttachmentIds(markdown: string): Set<string> {
	const ids = new Set<string>();

	for (const attachment of readNote(markdown).attachments) {
		const id = attachmentId(attachment.path);
		if (id) ids.add(id);
	}

	return ids;
}

/** The paste-ready Markdown reference for an Attachment. */
export function attachmentMarkdownLink(
	attachment: Pick<Attachment, 'id' | 'filename' | 'mime'>
): string {
	const path = formatAttachmentPath(attachment);
	const image = isInlineImageMime(attachment.mime);
	const label = image
		? attachment.filename.replace(/\.[^.]+$/, '') || attachment.filename
		: attachment.filename;

	return image ? `![${label}](${path})` : `[${label}](${path})`;
}
