import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { db } from '#lib/db/db';
import { createBackupBlob, restoreBackup } from './backup';
import { validateBackupManifest } from './manifest';

function baseManifest(overrides: Record<string, unknown> = {}) {
	return {
		version: 1,
		exportedAt: '2026-12-06T12:00:00.000Z',
		notes: [
			{
				id: 1,
				kind: 'page',
				slug: 'backup-note',
				markdown: '# Backup Note\n\nRestored body.',
				bookmarked: true,
				createdAt: '2026-01-01T12:00:00.000Z',
				updatedAt: '2026-01-02T12:00:00.000Z'
			}
		],
		attachments: [],
		importBatches: [],
		...overrides
	};
}

function zipFor(manifest: unknown, files: Record<string, Uint8Array> = {}): Uint8Array {
	return zipSync({
		'database.json': strToU8(JSON.stringify(manifest)),
		...files
	});
}

function asFile(bytes: Uint8Array): File {
	return {
		arrayBuffer: () =>
			Promise.resolve(
				bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
			)
	} as File;
}

beforeEach(async () => {
	await db.notes.clear();
	await db.attachments.clear();
	await db.whiteboards.clear();
	await db.importBatches.clear();
});

afterEach(async () => {
	await db.notes.clear();
	await db.attachments.clear();
	await db.whiteboards.clear();
	await db.importBatches.clear();
});

describe('backup manifest validation', () => {
	it('rejects an unsupported backup version', () => {
		expect(() => validateBackupManifest({ version: 2, notes: [] })).toThrow(
			'This backup uses version 2; this app supports version 1.'
		);
	});

	it('rejects a Page Note without a slug', () => {
		expect(() =>
			validateBackupManifest(
				baseManifest({
					notes: [
						{
							kind: 'page',
							markdown: '# Broken',
							createdAt: '2026-01-01T12:00:00.000Z',
							updatedAt: '2026-01-02T12:00:00.000Z'
						}
					]
				})
			)
		).toThrow('has no slug');
	});

	it('preserves optional attachment updated dates', () => {
		const manifest = validateBackupManifest(
			baseManifest({
				attachments: [
					{
						id: 'attachment-1',
						filename: 'report.pdf',
						mime: 'application/pdf',
						size: 10,
						hash: 'abc',
						createdAt: '2026-01-01T12:00:00.000Z',
						updatedAt: '2026-01-03T12:00:00.000Z'
					}
				]
			})
		);

		expect(manifest.attachments[0].createdAt).toBeInstanceOf(Date);
		expect(manifest.attachments[0].updatedAt).toBeInstanceOf(Date);
	});

	it('rejects duplicate slugs and Journal Dates', () => {
		const note = baseManifest().notes[0];
		expect(() =>
			validateBackupManifest(baseManifest({ notes: [note, { ...note, id: 2 }] }))
		).toThrow('more than one Note uses the slug "backup-note"');

		expect(() =>
			validateBackupManifest(
				baseManifest({
					notes: [
						{
							kind: 'journal',
							journalDate: '2026-12-04',
							markdown: 'One',
							createdAt: '2026-01-01T12:00:00.000Z',
							updatedAt: '2026-01-02T12:00:00.000Z'
						},
						{
							kind: 'journal',
							journalDate: '2026-12-04',
							markdown: 'Two',
							createdAt: '2026-01-01T12:00:00.000Z',
							updatedAt: '2026-01-02T12:00:00.000Z'
						}
					]
				})
			)
		).toThrow('more than one Journal Entry uses the date "2026-12-04"');
	});
});

describe('restore validation', () => {
	it('restores a valid backup', async () => {
		const result = await restoreBackup(asFile(zipFor(baseManifest())));

		expect(result).toEqual({ notes: 1, attachments: 0, whiteboards: 0, batches: 0 });
		const note = await db.notes.get(1);
		expect(note?.slug).toBe('backup-note');
		expect(note?.createdAt).toBeInstanceOf(Date);
		expect(note?.bookmarked).toBe(true);
	});

	it('rejects a non-ZIP file with a clear message', async () => {
		await expect(restoreBackup(asFile(strToU8('not a zip')))).rejects.toThrow(
			'This file is not a valid backup ZIP.'
		);
	});

	it('rejects a malformed note and leaves existing data untouched', async () => {
		await db.notes.add({
			id: 99,
			kind: 'page',
			slug: 'existing',
			markdown: '# Existing',
			createdAt: new Date(2026, 0, 1),
			updatedAt: new Date(2026, 0, 1)
		});

		await expect(
			restoreBackup(
				asFile(
					zipFor(
						baseManifest({
							notes: [
								{
									kind: 'page',
									slug: 'broken',
									markdown: 123,
									createdAt: '2026-01-01T12:00:00.000Z',
									updatedAt: '2026-01-02T12:00:00.000Z'
								}
							]
						})
					)
				)
			)
		).rejects.toThrow('markdown must be text');

		expect(await db.notes.count()).toBe(1);
		expect((await db.notes.get(99))?.slug).toBe('existing');
	});

	it('round-trips Whiteboard Sources in a full backup', async () => {
		const blob = new Blob(['preview'], { type: 'image/png' });
		await db.attachments.add({
			id: 'board-1',
			filename: 'whiteboard.png',
			mime: 'image/png',
			size: blob.size,
			hash: 'hash',
			blob,
			createdAt: new Date('2026-01-01T12:00:00.000Z')
		});
		const source = { version: 1, elements: [], connections: [] };
		await db.whiteboards.put({
			attachmentId: 'board-1',
			source,
			updatedAt: new Date('2026-01-02T12:00:00.000Z')
		});

		const backup = await createBackupBlob();
		const result = await restoreBackup(asFile(new Uint8Array(await backup.arrayBuffer())));

		expect(result.whiteboards).toBe(1);
		const stored = await db.whiteboards.get('board-1');
		expect(stored?.source).toEqual(source);
		expect(stored?.updatedAt).toBeInstanceOf(Date);
	});

	it('restores legacy Whiteboard entries whose manifest still has provider and version fields', async () => {
		const preview = strToU8('preview');
		const attachments = [
			{
				id: 'board-1',
				filename: 'whiteboard.png',
				mime: 'image/png',
				size: preview.byteLength,
				hash: 'hash',
				createdAt: '2026-01-01T12:00:00.000Z'
			}
		];
		const whiteboards = [
			{
				attachmentId: 'board-1',
				provider: 'legacy-provider',
				version: 1,
				updatedAt: '2026-01-02T12:00:00.000Z'
			}
		];
		const legacySource = strToU8(JSON.stringify({ document: { store: {} } }));

		const result = await restoreBackup(
			asFile(
				zipFor(baseManifest({ attachments, whiteboards }), {
					'attachments/board-1/whiteboard.png': preview,
					'whiteboards/board-1.json': legacySource
				})
			)
		);

		expect(result.whiteboards).toBe(1);
		expect((await db.whiteboards.get('board-1'))?.source).toEqual({
			document: { store: {} }
		});
	});

	it('drops Whiteboard Sources whose preview Attachment is missing from a backup', async () => {
		const manifest = baseManifest({
			whiteboards: [
				{
					attachmentId: 'missing-board',
					updatedAt: '2026-01-02T12:00:00.000Z'
				}
			]
		});

		const result = await restoreBackup(asFile(zipFor(manifest)));
		expect(result.whiteboards).toBe(0);
		expect(await db.whiteboards.count()).toBe(0);
	});

	it('rejects a backup that is missing an attachment file', async () => {
		const manifest = baseManifest({
			attachments: [
				{
					id: 'attachment-1',
					filename: 'note.txt',
					mime: 'text/plain',
					size: 4,
					hash: 'hash',
					createdAt: '2026-01-01T12:00:00.000Z'
				}
			]
		});

		await expect(restoreBackup(asFile(zipFor(manifest)))).rejects.toThrow(
			'The backup is missing attachment "note.txt".'
		);
		expect(await db.notes.count()).toBe(0);
	});
});
