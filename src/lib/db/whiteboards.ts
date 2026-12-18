import type { Whiteboard } from '#lib/types';
import type { WhiteboardSource } from '#lib/whiteboards';
import { db } from './db';

export async function getWhiteboard(attachmentId: string): Promise<Whiteboard | undefined> {
	return db.whiteboards.get(attachmentId);
}

export async function saveWhiteboardSource(
	attachmentId: string,
	source: WhiteboardSource
): Promise<Whiteboard> {
	const record: Whiteboard = {
		attachmentId,
		source,
		updatedAt: new Date()
	};
	await db.whiteboards.put(record);
	return record;
}

export async function deleteWhiteboardSource(attachmentId: string): Promise<void> {
	await db.whiteboards.delete(attachmentId);
}

/** Removes sources whose preview Attachment no longer exists (safe at startup). */
export async function cleanupOrphanWhiteboardSources(): Promise<number> {
	const [whiteboards, attachments] = await Promise.all([
		db.whiteboards.toArray(),
		db.attachments.toArray()
	]);
	const attachmentIds = new Set(attachments.map((attachment) => attachment.id));
	const orphanIds = whiteboards
		.filter((whiteboard) => !attachmentIds.has(whiteboard.attachmentId))
		.map((whiteboard) => whiteboard.attachmentId);
	if (orphanIds.length > 0) await db.whiteboards.bulkDelete(orphanIds);
	return orphanIds.length;
}
