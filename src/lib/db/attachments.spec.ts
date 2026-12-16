import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Attachment, Note } from '#lib/types';
import {
	cleanupOrphanAttachments,
	deleteUnreferencedAttachment,
	hashBlob,
	replaceAttachmentContent,
	saveWhiteboardAttachment
} from './attachments';
import { db } from './db';

function makeNote(overrides: Partial<Note> = {}): Note {
	return {
		kind: 'page',
		slug: 'note',
		markdown: '# Note',
		createdAt: new Date(2026, 0, 1),
		updatedAt: new Date(2026, 0, 1),
		...overrides
	};
}

async function makeAttachment(
	id: string,
	content: string,
	overrides: Partial<Attachment> = {}
): Promise<Attachment> {
	const blob = new Blob([content], { type: overrides.mime ?? 'image/png' });
	return {
		id,
		filename: `${id}.png`,
		mime: 'image/png',
		size: blob.size,
		hash: await hashBlob(blob),
		blob,
		createdAt: new Date(2026, 0, 1),
		...overrides
	};
}

beforeEach(async () => {
	await db.notes.clear();
	await db.attachments.clear();
	await db.whiteboards.clear();
});

afterEach(async () => {
	await db.notes.clear();
	await db.attachments.clear();
	await db.whiteboards.clear();
});

describe('replacing Attachment content', () => {
	it('keeps the id and rewrites every reference to the new path in active and Trash Notes', async () => {
		const existing = await makeAttachment('target', 'old image', { filename: 'old.png' });
		await db.attachments.add(existing);

		const updatedAt = new Date(2025, 0, 1);
		const activeId = await db.notes.add(
			makeNote({
				slug: 'active',
				updatedAt,
				markdown: [
					'# Active',
					'',
					'![Image](attachments/target/old.png?w=50&a=center)',
					'[Again](attachments/target/old.png#frag)',
					'[Stale](attachments/target/stale.png)'
				].join('\n')
			})
		);
		const trashId = await db.notes.add(
			makeNote({
				slug: 'trashed',
				updatedAt,
				deletedAt: new Date(2025, 0, 2),
				markdown: '# Trashed\n\n[File](attachments/target/old.png)'
			})
		);
		const untouchedId = await db.notes.add(
			makeNote({
				slug: 'untouched',
				updatedAt,
				markdown: '# Untouched\n\nNo attachments here.'
			})
		);

		const replacement = new Blob(['%PDF-1.4 updated'], { type: 'application/pdf' });
		const result = await replaceAttachmentContent('target', replacement, 'report.pdf');

		expect(result.sameContent).toBe(false);
		expect(result.previousFilename).toBe('old.png');
		expect(result.changedNotes).toBe(2);
		expect(result.attachment.id).toBe('target');
		expect(result.attachment.filename).toBe('report.pdf');
		expect(result.attachment.mime).toBe('application/pdf');
		expect(result.attachment.size).toBe(replacement.size);
		expect(result.attachment.hash).toBe(await hashBlob(replacement));
		expect(result.attachment.createdAt).toEqual(existing.createdAt);
		expect(result.attachment.updatedAt).toBeInstanceOf(Date);

		const stored = await db.attachments.get('target');
		expect(stored?.filename).toBe('report.pdf');
		expect(await stored?.blob.text()).toBe('%PDF-1.4 updated');

		const active = await db.notes.get(activeId);
		expect(active?.markdown).toContain('![Image](attachments/target/report.pdf?w=50&a=center)');
		expect(active?.markdown).toContain('[Again](attachments/target/report.pdf#frag)');
		expect(active?.markdown).toContain('[Stale](attachments/target/report.pdf)');
		expect(active?.updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime());

		const trashed = await db.notes.get(trashId);
		expect(trashed?.markdown).toContain('[File](attachments/target/report.pdf)');
		expect(trashed?.deletedAt).toBeInstanceOf(Date);
		expect(trashed?.updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime());

		const untouched = await db.notes.get(untouchedId);
		expect(untouched?.markdown).toBe('# Untouched\n\nNo attachments here.');
		expect(untouched?.updatedAt).toEqual(updatedAt);
	});

	it('updates content without bumping Notes when the filename is unchanged', async () => {
		const existing = await makeAttachment('target', 'old image', { filename: 'photo.png' });
		await db.attachments.add(existing);

		const updatedAt = new Date(2025, 0, 1);
		const noteId = await db.notes.add(
			makeNote({
				slug: 'note',
				updatedAt,
				markdown: '# Note\n\n![Photo](attachments/target/photo.png?w=50)'
			})
		);

		const result = await replaceAttachmentContent(
			'target',
			new Blob(['new image bytes'], { type: 'image/png' }),
			'photo.png'
		);

		expect(result.sameContent).toBe(false);
		expect(result.changedNotes).toBe(0);
		expect(result.attachment.updatedAt).toBeInstanceOf(Date);

		const note = await db.notes.get(noteId);
		expect(note?.markdown).toBe('# Note\n\n![Photo](attachments/target/photo.png?w=50)');
		expect(note?.updatedAt).toEqual(updatedAt);
	});

	it('returns a no-op when the replacement has identical content', async () => {
		const blob = new Blob(['same bytes'], { type: 'image/png' });
		const existing = await makeAttachment('target', 'same bytes', { filename: 'photo.png' });
		await db.attachments.add(existing);
		await db.notes.add(
			makeNote({
				slug: 'note',
				markdown: '# Note\n\n![Photo](attachments/target/photo.png)'
			})
		);

		const result = await replaceAttachmentContent('target', blob, 'renamed.png');

		expect(result.sameContent).toBe(true);
		expect(result.changedNotes).toBe(0);
		expect(result.attachment.filename).toBe('photo.png');
		expect(result.attachment.updatedAt).toBeUndefined();

		const note = (await db.notes.toArray())[0];
		expect(note.markdown).toContain('attachments/target/photo.png');
	});

	it('allows two Attachments to share a content hash instead of merging ids', async () => {
		const target = await makeAttachment('target', 'old target', { filename: 'target.png' });
		const otherContent = new Blob(['shared bytes'], { type: 'image/png' });
		const other = await makeAttachment('other', 'shared bytes', {
			filename: 'other.png',
			hash: await hashBlob(otherContent),
			blob: otherContent
		});
		await db.attachments.bulkAdd([target, other]);

		const result = await replaceAttachmentContent('target', otherContent, 'target.png');

		expect(result.attachment.id).toBe('target');
		expect(result.attachment.hash).toBe(other.hash);
		expect(await db.attachments.get('other')).toBeDefined();
		expect(await db.attachments.count()).toBe(2);
	});
});

describe('deleting unused Attachments', () => {
	it('deletes an unreferenced Attachment', async () => {
		const file = await makeAttachment('unused', 'unused', { filename: 'unused.png' });
		await db.attachments.add(file);

		const deleted = await deleteUnreferencedAttachment('unused');

		expect(deleted?.filename).toBe('unused.png');
		expect(await db.attachments.get('unused')).toBeUndefined();
	});

	it('refuses to delete an Attachment referenced by an active Note or a Trash Note', async () => {
		const active = await makeAttachment('active', 'active', { filename: 'active.png' });
		const trashed = await makeAttachment('trashed', 'trashed', { filename: 'trashed.png' });
		await db.attachments.bulkAdd([active, trashed]);
		await db.notes.bulkAdd([
			makeNote({
				slug: 'active',
				markdown: '# Active\n\n![A](attachments/active/active.png)'
			}),
			makeNote({
				slug: 'trashed',
				deletedAt: new Date(),
				markdown: '# Trashed\n\n![T](attachments/trashed/trashed.png)'
			})
		]);

		await expect(deleteUnreferencedAttachment('active')).rejects.toThrow(
			'This attachment is used by a Note and cannot be deleted.'
		);
		await expect(deleteUnreferencedAttachment('trashed')).rejects.toThrow(
			'This attachment is used by a Note and cannot be deleted.'
		);
		expect(await db.attachments.get('active')).toBeDefined();
		expect(await db.attachments.get('trashed')).toBeDefined();
	});

	it('returns undefined when the Attachment is already gone', async () => {
		expect(await deleteUnreferencedAttachment('missing')).toBeUndefined();
	});
});

describe('Whiteboard Attachment lifecycle', () => {
	it('stores Whiteboard previews without content-hash deduplication', async () => {
		const blob = new Blob(['identical preview'], { type: 'image/png' });

		const first = await saveWhiteboardAttachment('whiteboard-1', blob);
		const second = await saveWhiteboardAttachment('whiteboard-2', blob);

		expect(first.hash).toBe(second.hash);
		expect(first.id).toBe('whiteboard-1');
		expect(second.id).toBe('whiteboard-2');
		expect(await db.attachments.count()).toBe(2);
	});

	it('removes the Whiteboard Source on a manual replacement but preserves it for preview updates', async () => {
		const attachment = await makeAttachment('board', 'old preview', {
			filename: 'whiteboard.png'
		});
		await db.attachments.add(attachment);
		const source = { document: { store: {} } };
		await db.whiteboards.put({
			attachmentId: 'board',
			provider: 'quickdraw',
			version: 1,
			source,
			updatedAt: new Date(2026, 0, 1)
		});

		await replaceAttachmentContent(
			'board',
			new Blob(['generated preview'], { type: 'image/png' }),
			'whiteboard.png',
			{ keepWhiteboardSource: true }
		);
		expect(await db.whiteboards.get('board')).toBeDefined();

		await replaceAttachmentContent(
			'board',
			new Blob(['manual replacement'], { type: 'image/png' }),
			'other.png'
		);
		expect(await db.whiteboards.get('board')).toBeUndefined();
	});

	it('cascades deletion of unused and orphaned Attachments to their Whiteboard Sources', async () => {
		await db.attachments.add(
			await makeAttachment('unused', 'unused', { filename: 'whiteboard.png' })
		);
		await db.attachments.add(
			await makeAttachment('orphan', 'orphan', { filename: 'whiteboard.png' })
		);
		await db.whiteboards.bulkPut([
			{
				attachmentId: 'unused',
				provider: 'quickdraw',
				version: 1,
				source: {},
				updatedAt: new Date()
			},
			{
				attachmentId: 'orphan',
				provider: 'quickdraw',
				version: 1,
				source: {},
				updatedAt: new Date()
			}
		]);

		await deleteUnreferencedAttachment('unused');
		expect(await db.whiteboards.get('unused')).toBeUndefined();

		expect(await cleanupOrphanAttachments()).toBe(1);
		expect(await db.whiteboards.get('orphan')).toBeUndefined();
	});
});
