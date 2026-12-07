import { db } from './db';
import { readNote } from '#lib/noteSyntax';
import type { Attachment } from '#lib/types';
import { normalizeAttachmentMime } from '#lib/utils/attachmentTypes';

export function mimeExtension(mime: string): string {
	const map: Record<string, string> = {
		'image/png': 'png',
		'image/jpeg': 'jpg',
		'image/gif': 'gif',
		'image/webp': 'webp',
		'image/svg+xml': 'svg',
		'application/pdf': 'pdf',
		'text/plain': 'txt',
		'text/markdown': 'md'
	};
	return map[mime] ?? 'bin';
}

export function sanitizeFilename(filename: string): string {
	const trimmed = filename.trim().replace(/\s+/g, '-');
	const cleaned = trimmed.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-');
	return cleaned.replace(/^-+|-+$/g, '') || 'file';
}

export function attachmentPath(attachment: Pick<Attachment, 'id' | 'filename'>): string {
	return `attachments/${attachment.id}/${attachment.filename}`;
}

export async function hashBlob(blob: Blob): Promise<string> {
	const buffer = await blob.arrayBuffer();
	const digest = await crypto.subtle.digest('SHA-256', buffer);
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function dataUrlToBlob(dataUrl: string): { blob: Blob; mime: string } | undefined {
	const match = dataUrl.match(/^data:([^;,]+)?(;base64)?,(.*)$/);
	if (!match) return undefined;

	const mime = match[1] || 'application/octet-stream';
	const isBase64 = Boolean(match[2]);
	const data = match[3];

	if (isBase64) {
		const binary = atob(data);
		const bytes = new Uint8Array(binary.length);
		for (let index = 0; index < binary.length; index += 1) {
			bytes[index] = binary.charCodeAt(index);
		}
		return { blob: new Blob([bytes], { type: mime }), mime };
	}

	return { blob: new Blob([decodeURIComponent(data)], { type: mime }), mime };
}

export async function saveAttachment(blob: Blob, filename: string): Promise<Attachment> {
	const hash = await hashBlob(blob);
	const existing = await db.attachments.where('hash').equals(hash).first();
	if (existing) return existing;

	const attachment: Attachment = {
		id: crypto.randomUUID(),
		filename: sanitizeFilename(filename),
		mime: normalizeAttachmentMime(blob.type, filename),
		size: blob.size,
		hash,
		blob,
		createdAt: new Date()
	};

	await db.attachments.add(attachment);
	return attachment;
}

const attachmentUrlCache = new Map<string, string>();

/** Resolves a stable attachments/<id>/<filename> path to a local Blob URL. */
export async function resolveAttachmentUrl(path: string): Promise<string | undefined> {
	const cached = attachmentUrlCache.get(path);
	if (cached) return cached;

	const attachment = await getAttachmentByPath(path);
	if (!attachment) return undefined;

	const url = URL.createObjectURL(attachment.blob);
	attachmentUrlCache.set(path, url);
	return url;
}

export async function getAttachmentByPath(path: string): Promise<Attachment | undefined> {
	const match = path.match(/^attachments\/([^/]+)\//);
	if (!match) return undefined;
	return db.attachments.get(match[1]);
}

export function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
	return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

/** Deletes attachments that no remaining Note references. */
export async function cleanupOrphanAttachments(): Promise<number> {
	const [notes, attachments] = await Promise.all([db.notes.toArray(), db.attachments.toArray()]);
	const referenced = new Set<string>();

	for (const note of notes) {
		for (const attachment of readNote(note.markdown).attachments) {
			const id = attachment.path.split('/')[1];
			if (id) referenced.add(id);
		}
	}

	const orphans = attachments.filter((attachment) => !referenced.has(attachment.id));
	if (orphans.length > 0) {
		await db.attachments.bulkDelete(orphans.map((attachment) => attachment.id));
	}

	return orphans.length;
}
