import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Attachment, Note } from '#lib/types';
import { db } from './db';
import {
	emptyTrash,
	listNotes,
	listTrashedNotes,
	permanentlyDeleteNote,
	purgeExpiredTrash,
	restoreNote,
	softDeleteNote
} from './notes';

const DAY_MS = 24 * 60 * 60 * 1000;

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

function makeAttachment(id: string): Attachment {
	return {
		id,
		filename: `${id}.txt`,
		mime: 'text/plain',
		size: 5,
		hash: `hash-${id}`,
		blob: new Blob(['hello'], { type: 'text/plain' }),
		createdAt: new Date(2026, 0, 1)
	};
}

function referencedMarkdown(...attachments: Attachment[]): string {
	return [
		'# Note',
		...attachments.map((file) => `[file](attachments/${file.id}/${file.filename})`)
	].join('\n');
}

beforeEach(async () => {
	await db.notes.clear();
	await db.attachments.clear();
});

afterEach(async () => {
	await db.notes.clear();
	await db.attachments.clear();
});

describe('Trash', () => {
	it('soft deletes a Note, hides it from active lists and restores it', async () => {
		const id = await db.notes.add(makeNote({ slug: 'restorable' }));

		await softDeleteNote(id);

		expect(await listNotes()).toHaveLength(0);
		expect(await listTrashedNotes()).toHaveLength(1);

		const restored = await restoreNote(id);

		expect(restored?.deletedAt).toBeUndefined();
		expect(await listNotes()).toHaveLength(1);
		expect(await listTrashedNotes()).toHaveLength(0);
	});

	it('permanently deletes a Note and only its unreferenced Attachments', async () => {
		const shared = makeAttachment('shared');
		const unique = makeAttachment('unique');
		await db.attachments.bulkAdd([shared, unique]);

		const keepId = await db.notes.add(
			makeNote({ slug: 'keep', markdown: referencedMarkdown(shared) })
		);
		const removeId = await db.notes.add(
			makeNote({ slug: 'remove', markdown: referencedMarkdown(shared, unique) })
		);

		const removed = await permanentlyDeleteNote(removeId);

		expect(removed).toBe(1);
		expect(await db.notes.get(removeId)).toBeUndefined();
		expect(await db.notes.get(keepId)).toBeDefined();
		expect(await db.attachments.get('shared')).toBeDefined();
		expect(await db.attachments.get('unique')).toBeUndefined();
	});

	it('purges Notes older than the retention window and cleans up their Attachments', async () => {
		const old = makeAttachment('old');
		const recent = makeAttachment('recent');
		await db.attachments.bulkAdd([old, recent]);

		const now = new Date(2026, 11, 6);
		await db.notes.add(
			makeNote({
				slug: 'expired',
				markdown: referencedMarkdown(old),
				deletedAt: new Date(now.getTime() - 31 * DAY_MS)
			})
		);
		await db.notes.add(
			makeNote({
				slug: 'recent',
				markdown: referencedMarkdown(recent),
				deletedAt: new Date(now.getTime() - 2 * DAY_MS)
			})
		);

		const result = await purgeExpiredTrash(30, now);

		expect(result).toEqual({ notes: 1, attachments: 1 });
		expect(await listTrashedNotes()).toHaveLength(1);
		expect(await db.attachments.get('old')).toBeUndefined();
		expect(await db.attachments.get('recent')).toBeDefined();
	});

	it('empties Trash and cleans up every unreferenced Attachment', async () => {
		const file = makeAttachment('trashed-file');
		await db.attachments.add(file);
		await db.notes.add(
			makeNote({
				slug: 'trashed',
				markdown: referencedMarkdown(file),
				deletedAt: new Date()
			})
		);

		const result = await emptyTrash();

		expect(result).toEqual({ notes: 1, attachments: 1 });
		expect(await listTrashedNotes()).toHaveLength(0);
		expect(await db.attachments.get('trashed-file')).toBeUndefined();
	});
});
