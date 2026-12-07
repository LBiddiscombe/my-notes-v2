import { readNote } from '#lib/noteSyntax';

const ATTACHMENT_PATH_RE = /^attachments\/([^/]+)\/([^/]+)$/;

export interface AttachmentReference {
	id: string;
	filename: string;
	path: string;
}

/** True when a Markdown or HTML target points into the attachment space. */
export function isAttachmentPath(path: string): boolean {
	return path.startsWith('attachments/');
}

/** Reads a stable `attachments/<id>/<filename>` path, ignoring query and hash. */
export function parseAttachmentReference(path: string): AttachmentReference | undefined {
	const clean = path.split(/[?#]/)[0];
	const match = ATTACHMENT_PATH_RE.exec(clean);
	if (!match) return undefined;

	const [, id, filename] = match;
	if (!id || !filename) return undefined;

	return { id, filename, path: clean };
}

/** Formats an attachment id and filename as its stable Markdown path. */
export function formatAttachmentPath(
	reference: Pick<AttachmentReference, 'id' | 'filename'>
): string {
	return `attachments/${reference.id}/${reference.filename}`;
}

/** The attachment id embedded in a stable path. */
export function attachmentId(path: string): string | undefined {
	return parseAttachmentReference(path)?.id;
}

/** The display filename for a path, decoded when possible. */
export function attachmentFilename(path: string): string {
	const filename =
		parseAttachmentReference(path)?.filename ?? path.split('/').pop() ?? 'attachment';

	try {
		return decodeURIComponent(filename);
	} catch {
		return filename;
	}
}

/** Every attachment id referenced by a Note's Markdown. */
export function findReferencedAttachmentIds(markdown: string): Set<string> {
	const ids = new Set<string>();

	for (const attachment of readNote(markdown).attachments) {
		const id = attachmentId(attachment.path);
		if (id) ids.add(id);
	}

	return ids;
}
