import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { db } from '#lib/db/db';
import { restoreBackup } from '#lib/backup/backup';
import { validateBackupManifest } from '#lib/backup/manifest';
import { buildDataset } from './model.mjs';
import { smokeProfile } from './profiles.mjs';

function asFile(bytes) {
	return {
		arrayBuffer: () =>
			Promise.resolve(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
	};
}

function manifestFor(dataset) {
	return {
		version: 1,
		exportedAt: '2026-12-12T09:19:24.486Z',
		notes: dataset.notes,
		attachments: dataset.attachments.map(({ bytes: _bytes, ...record }) => record),
		importBatches: dataset.importBatches
	};
}

function zipFor(dataset) {
	const manifest = manifestFor(dataset);
	const files = {
		'database.json': strToU8(JSON.stringify(manifest))
	};

	for (const attachment of dataset.attachments) {
		files[`attachments/${attachment.id}/${attachment.filename}`] = new Uint8Array(attachment.bytes);
	}

	return zipSync(files);
}

beforeEach(async () => {
	await db.notes.clear();
	await db.attachments.clear();
	await db.importBatches.clear();
});

afterEach(async () => {
	await db.notes.clear();
	await db.attachments.clear();
	await db.importBatches.clear();
});

describe('synthetic dataset factory', () => {
	it('emits a manifest the app validates', () => {
		const dataset = buildDataset(smokeProfile, 7);
		const manifest = manifestFor(dataset);

		expect(() => validateBackupManifest(manifest)).not.toThrow();
		expect(manifest.notes).toHaveLength(smokeProfile.notes.pages + smokeProfile.notes.journals);
		expect(manifest.notes.filter((note) => note.kind === 'page')).toHaveLength(
			smokeProfile.notes.pages
		);
		expect(manifest.notes.filter((note) => note.kind === 'journal')).toHaveLength(
			smokeProfile.notes.journals
		);

		expect(dataset.summary.tasks.total).toBe(smokeProfile.tasks.total);
		expect(dataset.summary.tasks.open).toBe(smokeProfile.tasks.open);
		expect(dataset.summary.tasks.openCarriedOver).toBe(smokeProfile.tasks.openCarriedOver);
		expect(dataset.summary.tags.assignments).toBe(
			smokeProfile.tags.definitions.reduce((total, [, count]) => total + count, 0)
		);
		expect(dataset.summary.links.internal).toBe(
			smokeProfile.links.targetFanout.reduce((total, count) => total + count, 0) +
				smokeProfile.links.selfLinks +
				smokeProfile.links.duplicateLinks
		);
		expect(dataset.summary.attachments.totalBytes).toBe(smokeProfile.attachments.totalBytes);
	});

	it('restores a generated smoke backup through the real backup path', async () => {
		const dataset = buildDataset(smokeProfile, 7);
		const result = await restoreBackup(asFile(zipFor(dataset)));

		expect(result).toEqual({
			notes: smokeProfile.notes.pages + smokeProfile.notes.journals,
			attachments: smokeProfile.attachments.count,
			whiteboards: 0,
			batches: 1
		});

		const notes = await db.notes.toArray();
		expect(notes).toHaveLength(smokeProfile.notes.pages + smokeProfile.notes.journals);
		expect(notes.filter((note) => note.kind === 'page')).toHaveLength(smokeProfile.notes.pages);
		expect(notes.filter((note) => note.kind === 'journal')).toHaveLength(
			smokeProfile.notes.journals
		);
		expect(notes.find((note) => note.kind === 'page')?.markdown.startsWith('# ')).toBe(true);

		const attachments = await db.attachments.toArray();
		expect(attachments).toHaveLength(smokeProfile.attachments.count);
		expect(attachments.reduce((total, attachment) => total + attachment.size, 0)).toBe(
			smokeProfile.attachments.totalBytes
		);
		expect(attachments.every((attachment) => attachment.blob.size === attachment.size)).toBe(true);
	});
});
