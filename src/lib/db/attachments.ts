import {
	attachmentId,
	findReferencedAttachmentIds,
	formatAttachmentPath
} from '#lib/attachments/reference';
import { replaceAttachmentReferences } from '#lib/noteSyntax';
import { db } from './db';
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
	return formatAttachmentPath(attachment);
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

/**
 * Stores a Whiteboard preview under a preallocated id. Unlike saveAttachment it
 * never deduplicates by content hash, because the id is also the source key.
 */
export async function saveWhiteboardAttachment(
	id: string,
	blob: Blob,
	filename = 'whiteboard.png'
): Promise<Attachment> {
	if (await db.attachments.get(id)) {
		throw new Error('An attachment with this id already exists.');
	}

	const attachment: Attachment = {
		id,
		filename: sanitizeFilename(filename),
		mime: normalizeAttachmentMime(blob.type, filename),
		size: blob.size,
		hash: await hashBlob(blob),
		blob,
		createdAt: new Date()
	};

	await db.attachments.add(attachment);
	return attachment;
}

const attachmentUrlCache = new Map<string, { hash: string; url: string }>();

function invalidateAttachmentUrl(id: string): void {
	const cached = attachmentUrlCache.get(id);
	if (!cached) return;
	URL.revokeObjectURL(cached.url);
	attachmentUrlCache.delete(id);
}

/** Resolves a stable attachments/<id>/<filename> path to a local Blob URL. */
export async function resolveAttachmentUrl(path: string): Promise<string | undefined> {
	const id = attachmentId(path);
	if (!id) return undefined;

	const attachment = await db.attachments.get(id);
	if (!attachment) return undefined;

	const cached = attachmentUrlCache.get(id);
	if (cached?.hash === attachment.hash) return cached.url;
	if (cached) URL.revokeObjectURL(cached.url);

	const url = URL.createObjectURL(attachment.blob);
	attachmentUrlCache.set(id, { hash: attachment.hash, url });
	return url;
}

export async function getAttachmentByPath(path: string): Promise<Attachment | undefined> {
	const id = attachmentId(path);
	if (!id) return undefined;
	return db.attachments.get(id);
}

export function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
	return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

/** Deletes attachments that no remaining Note references. */
export async function cleanupOrphanAttachments(): Promise<number> {
	const orphans = await db.transaction('rw', db.notes, db.attachments, db.whiteboards, async () => {
		const [notes, attachments] = await Promise.all([db.notes.toArray(), db.attachments.toArray()]);
		const referenced = new Set<string>();

		for (const note of notes) {
			for (const id of findReferencedAttachmentIds(note.markdown)) {
				referenced.add(id);
			}
		}

		const removed = attachments.filter((attachment) => !referenced.has(attachment.id));
		if (removed.length > 0) {
			const ids = removed.map((attachment) => attachment.id);
			await db.attachments.bulkDelete(ids);
			await db.whiteboards.bulkDelete(ids);
		}
		return removed;
	});

	for (const orphan of orphans) invalidateAttachmentUrl(orphan.id);
	return orphans.length;
}

export interface ReplaceAttachmentResult {
	attachment: Attachment;
	previousFilename: string;
	changedNotes: number;
	sameContent: boolean;
}

/**
 * Replaces an Attachment's stored content while keeping its id. When the
 * filename changes, every reference to the id is rewritten to the new stable
 * path across active and trashed Notes.
 */
export async function replaceAttachmentContent(
	id: string,
	blob: Blob,
	filename: string,
	options: { keepWhiteboardSource?: boolean } = {}
): Promise<ReplaceAttachmentResult> {
	const hash = await hashBlob(blob);

	return db.transaction('rw', db.notes, db.attachments, db.whiteboards, async () => {
		const existing = await db.attachments.get(id);
		if (!existing) throw new Error('This attachment is no longer stored.');

		if (existing.hash === hash) {
			return {
				attachment: existing,
				previousFilename: existing.filename,
				changedNotes: 0,
				sameContent: true
			};
		}

		const nextFilename = sanitizeFilename(filename || existing.filename);
		const next: Attachment = {
			...existing,
			filename: nextFilename,
			mime: normalizeAttachmentMime(blob.type, nextFilename),
			size: blob.size,
			hash,
			blob,
			updatedAt: new Date()
		};
		const newPath = formatAttachmentPath(next);
		const notes = await db.notes.toArray();
		const changed = notes.flatMap((note) => {
			const result = replaceAttachmentReferences(note.markdown, id, newPath);
			if (result.changes.length === 0) return [];
			return [{ ...note, markdown: result.markdown, updatedAt: new Date() }];
		});

		await db.attachments.put(next);
		if (changed.length > 0) await db.notes.bulkPut(changed);
		if (!options.keepWhiteboardSource) await db.whiteboards.delete(id);

		return {
			attachment: next,
			previousFilename: existing.filename,
			changedNotes: changed.length,
			sameContent: false
		};
	});
}

/** Permanently removes a stored Attachment only when no Note references it. */
export async function deleteUnreferencedAttachment(id: string): Promise<Attachment | undefined> {
	const deleted = await db.transaction('rw', db.notes, db.attachments, db.whiteboards, async () => {
		const existing = await db.attachments.get(id);
		if (!existing) return undefined;

		const notes = await db.notes.toArray();
		const referenced = notes.some((note) => findReferencedAttachmentIds(note.markdown).has(id));
		if (referenced) {
			throw new Error('This attachment is used by a Note and cannot be deleted.');
		}

		await db.attachments.delete(id);
		await db.whiteboards.delete(id);
		return existing;
	});

	if (deleted) invalidateAttachmentUrl(id);
	return deleted;
}
