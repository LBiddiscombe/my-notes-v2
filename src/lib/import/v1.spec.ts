import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '#lib/db/db';
import { applyV1Import, prepareV1Import } from './v1';
import { buildV1ImportReport } from './report';
import type { V1ImportPreview } from './v1-types';

function v1Export(notes: unknown[], extras: Array<{ tableName: string; rows: unknown[] }> = []) {
	return JSON.stringify({
		formatName: 'dexie',
		formatVersion: 1,
		data: {
			databaseName: 'myNotesDB',
			databaseVersion: 2,
			data: [{ tableName: 'notes', rows: notes }, ...extras]
		}
	});
}

function note(overrides: Record<string, unknown> = {}) {
	return {
		id: 1,
		subject: 'Imported Note',
		text: 'Imported body',
		createdDate: '2026-01-01T12:00:00',
		lastUpdated: '2026-01-02T12:00:00',
		...overrides
	};
}

function preparedPreview(notes: V1ImportPreview['notes']): V1ImportPreview {
	return {
		sources: [
			{
				fileName: 'duplicate.json',
				databaseName: 'dup_db',
				spaceName: 'Dup',
				defaultTag: '',
				pageCount: notes.length,
				journalCount: 0,
				skippedEmpty: 0,
				skippedDuplicate: 0,
				failed: 0
			}
		],
		notes,
		attachments: [],
		skipped: [],
		failures: [],
		slugCollisions: [],
		warnings: []
	};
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

describe('v1 import validation', () => {
	it('rejects a malformed Dexie manifest with a clear filename', async () => {
		await expect(
			prepareV1Import([
				{
					name: 'broken.json',
					text: JSON.stringify({ formatName: 'dexie', data: { databaseName: 'broken_db' } })
				}
			])
		).rejects.toThrow('broken.json: The backup manifest has no table data.');
	});

	it('rejects a notes table without rows', async () => {
		await expect(
			prepareV1Import([
				{
					name: 'broken.json',
					text: JSON.stringify({
						formatName: 'dexie',
						data: { databaseName: 'broken_db', tables: [{ name: 'notes' }] }
					})
				}
			])
		).rejects.toThrow('missing its rows');
	});

	it('reports malformed note rows without rejecting valid notes', async () => {
		const preview = await prepareV1Import([
			{
				name: 'mixed.json',
				text: v1Export([note(), note({ id: 'not-a-number', subject: 'Broken' })])
			}
		]);

		expect(preview.notes).toHaveLength(1);
		expect(preview.notes[0].title).toBe('Imported Note');
		expect(preview.sources[0].failed).toBe(1);
		expect(preview.failures).toHaveLength(1);
		expect(preview.failures[0]).toMatchObject({
			sourceFileName: 'mixed.json',
			item: 'Broken (row 2)'
		});
		expect(preview.failures[0].message).toContain('"id" must be a whole number');
	});

	it('skips a second Journal Entry for the same day', async () => {
		const preview = await prepareV1Import([
			{
				name: 'journals.json',
				text: v1Export([
					note({ id: 1, subject: 'First', dailyNoteDate: '2026-12-04T12:00:00' }),
					note({ id: 2, subject: 'Second', dailyNoteDate: '2026-12-04T12:00:00' })
				])
			}
		]);

		expect(preview.notes).toHaveLength(1);
		expect(preview.notes[0].journalDate).toBe('2026-12-04');
		expect(preview.skipped).toEqual([
			expect.objectContaining({ reason: 'duplicate-date', title: 'Journal 2026-12-04' })
		]);
		expect(preview.sources[0].skippedDuplicate).toBe(1);
	});

	it('reports slug collisions with the resolved slug', async () => {
		const preview = await prepareV1Import([
			{
				name: 'collisions.json',
				text: v1Export([
					note({ id: 1, subject: 'Shared', slug: 'shared' }),
					note({ id: 2, subject: 'Shared', slug: 'shared' })
				])
			}
		]);

		expect(preview.notes).toHaveLength(2);
		expect(preview.slugCollisions).toEqual([
			{
				sourceFileName: 'collisions.json',
				title: 'Shared',
				requestedSlug: 'shared',
				resolvedSlug: 'shared-2'
			}
		]);
	});

	it('treats a Dexie-undefined daily date as a Page Note rather than epoch 1970', async () => {
		const preview = await prepareV1Import([
			{
				name: 'pages.json',
				text: v1Export([
					note({
						id: 1,
						subject: 'Getting Started',
						dailyNoteDate: 0,
						$types: { dailyNoteDate: 'undef' }
					})
				])
			}
		]);

		expect(preview.notes).toHaveLength(1);
		expect(preview.notes[0]).toMatchObject({
			kind: 'page',
			title: 'Getting Started',
			slug: 'getting-started'
		});
		expect(preview.notes[0].journalDate).toBeUndefined();
	});

	it('warns about skipped Streaks and includes warnings in the report', async () => {
		const preview = await prepareV1Import([
			{
				name: 'with-streaks.json',
				text: v1Export([note()], [{ tableName: 'streaks', rows: [{ id: 1 }] }])
			}
		]);

		expect(preview.warnings).toEqual([
			expect.stringContaining('Streaks from My Notes were not imported')
		]);

		const report = buildV1ImportReport(preview);
		expect(report).toContain('## Warnings');
		expect(report).toContain('Streaks from My Notes were not imported');
	});
});

describe('v1 import report and transaction', () => {
	it('writes imported, skipped, warning and failure sections', async () => {
		const preview = await prepareV1Import([
			{
				name: 'report.json',
				text: v1Export(
					[
						note({ id: 1, subject: 'Keep Me' }),
						note({ id: 2, subject: 'Empty Me', text: '  ', html: '' }),
						note({ id: 'bad', subject: 'Broken' })
					],
					[{ tableName: 'streaks', rows: [{ id: 1 }] }]
				)
			}
		]);

		const result = await applyV1Import(preview, { 0: 'imported' });
		const report = buildV1ImportReport(preview, result);

		expect(result.imported).toBe(1);
		expect(result.importedNotes[0]).toMatchObject({ title: 'Keep Me', kind: 'page' });
		expect(result.skippedNotes).toEqual([
			expect.objectContaining({ title: 'Empty Me', reason: 'empty' })
		]);
		expect(report).toContain('Status: Imported');
		expect(report).toContain('## Imported');
		expect(report).toContain('Keep Me');
		expect(report).toContain('## Skipped');
		expect(report).toContain('Empty Me');
		expect(report).toContain('## Failures');
		expect(report).toContain('Broken');
	});

	it('rolls the batch back when a write fails', async () => {
		const preview = preparedPreview([
			{
				legacyId: 'dup_db:1',
				sourceIndex: 0,
				kind: 'page',
				title: 'One',
				slug: 'same-slug',
				markdown: '# One',
				bookmarked: false,
				createdAt: new Date(),
				updatedAt: new Date()
			},
			{
				legacyId: 'dup_db:2',
				sourceIndex: 0,
				kind: 'page',
				title: 'Two',
				slug: 'same-slug',
				markdown: '# Two',
				bookmarked: false,
				createdAt: new Date(),
				updatedAt: new Date()
			}
		]);

		await expect(applyV1Import(preview, { 0: '' })).rejects.toThrow();

		expect(await db.notes.count()).toBe(0);
		expect(await db.importBatches.count()).toBe(0);
	});
});
