import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const myNotesBackup = path.resolve('e2e/fixtures/v1-my-notes-backup.json');
const workBackup = path.resolve('e2e/fixtures/v1-work-backup.json');
const malformedBackup = path.resolve('e2e/fixtures/v1-malformed-backup.json');

async function selectBackups(page: import('@playwright/test').Page) {
	await page.locator('#v1-files').setInputFiles([myNotesBackup, workBackup]);
	await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible();
}

async function countStore(
	page: import('@playwright/test').Page,
	store: 'notes' | 'importBatches'
): Promise<number> {
	return page.evaluate(
		(storeName) =>
			new Promise<number>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction(storeName, 'readonly');
					const count = transaction.objectStore(storeName).count();
					count.onsuccess = () => {
						const value = count.result;
						database.close();
						resolve(value);
					};
					count.onerror = () => {
						database.close();
						reject(count.error ?? new Error('Could not count database rows'));
					};
					transaction.onabort = () => {
						database.close();
						reject(transaction.error ?? new Error('Could not read the database'));
					};
				};
			}),
		store
	);
}

test('imports v1 notes, journals, tags, images and supports undo', async ({ page }) => {
	await page.goto('/settings/import');
	await selectBackups(page);

	await expect(
		page.locator('main').getByText('Bookmarks', { exact: true }).locator('..')
	).toContainText('1');
	await expect(page.getByRole('button', { name: 'Import 4 notes' })).toBeVisible();
	await page.getByRole('button', { name: 'Import 4 notes' }).click();
	await expect(page.getByText(/Imported 4 notes/).first()).toBeVisible();

	await page.goto('/notes');
	await expect(page.getByText('Project Alpha').first()).toBeVisible();
	await expect(page.getByText('Welcome Note').first()).toBeVisible();
	await expect(page.getByText('Work Note').first()).toBeVisible();
	await expect(page.getByText('Empty Note')).toHaveCount(0);

	await page.getByRole('button', { name: '#work' }).click();
	const notesMain = page.locator('main');
	await expect(notesMain.getByRole('heading', { name: 'Project Alpha', level: 2 })).toBeVisible();
	await expect(notesMain.getByRole('heading', { name: 'Work Note', level: 2 })).toBeVisible();
	await expect(notesMain.getByRole('heading', { name: 'Welcome Note', level: 2 })).toHaveCount(0);

	await page.goto('/journal/2026-12-04');
	await expect(page.locator('.cm-content')).toContainText('Journal task');
	await expect(page.locator('.cm-content a[href="/notes/project-alpha"]')).toBeVisible();

	await page.goto('/notes/welcome-note');
	const image = page.locator('.cm-renderBlock img').first();
	await expect(image).toBeVisible();
	await expect(image).toHaveAttribute('src', /^blob:/);

	await page.goto('/settings/import');
	await expect(page.getByRole('button', { name: 'Undo last import' })).toBeVisible();
	await page.getByRole('button', { name: 'Undo last import' }).click();
	await expect(page.getByText(/Import undone/)).toBeVisible();

	await page.goto('/notes');
	await expect(page.getByText('Project Alpha')).toHaveCount(0);
	await expect(page.getByText('Welcome Note')).toHaveCount(0);
});

test('the preview reports bookmark counts and slug collisions', async ({ page }) => {
	await page.goto('/settings/import');

	const backup = JSON.stringify({
		formatName: 'dexie',
		formatVersion: 1,
		data: {
			databaseName: 'collision_db',
			databaseVersion: 2,
			data: [
				{
					tableName: 'notes',
					rows: [
						{
							id: 1,
							subject: 'Shared',
							slug: 'shared',
							text: 'First body',
							bookmarked: true,
							createdDate: '2026-01-01T12:00:00',
							lastUpdated: '2026-01-02T12:00:00'
						},
						{
							id: 2,
							subject: 'Shared',
							slug: 'shared',
							text: 'Second body',
							bookmarked: false,
							createdDate: '2026-01-01T12:00:00',
							lastUpdated: '2026-01-02T12:00:00'
						}
					]
				}
			]
		}
	});

	await page.locator('#v1-files').setInputFiles({
		name: 'collisions.json',
		mimeType: 'application/json',
		buffer: Buffer.from(backup)
	});

	await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible();
	await expect(
		page.locator('main').getByText('Bookmarks', { exact: true }).locator('..')
	).toContainText('1');
	await expect(page.getByText('Slug collisions (1)')).toBeVisible();
	await expect(page.getByText('shared-2')).toBeVisible();
});

test('re-importing the same backup skips already imported notes', async ({ page }) => {
	await page.goto('/settings/import');
	await selectBackups(page);
	await page.getByRole('button', { name: 'Import 4 notes' }).click();
	await expect(page.getByText(/Imported 4 notes/).first()).toBeVisible();

	await selectBackups(page);
	await expect(page.getByRole('button', { name: 'Import 0 notes' })).toBeDisabled();
	await expect(page.getByText('3 already imported')).toBeVisible();
	await expect(page.getByText('1 already imported')).toBeVisible();
});

test('a malformed v1 backup is rejected without writing to the database', async ({ page }) => {
	await page.goto('/notes');
	await expect(page.getByText('Welcome to My Notes').first()).toBeVisible();
	const notesBefore = await countStore(page, 'notes');
	const batchesBefore = await countStore(page, 'importBatches');

	await page.goto('/settings/import');
	await page.locator('#v1-files').setInputFiles(malformedBackup);

	await expect(page.getByText(/missing its rows/)).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Preview' })).toHaveCount(0);

	expect(await countStore(page, 'notes')).toBe(notesBefore);
	expect(await countStore(page, 'importBatches')).toBe(batchesBefore);
});

test('downloads an import report with imported, skipped and warning details', async ({ page }) => {
	await page.goto('/settings/import');
	await selectBackups(page);
	await page.getByRole('button', { name: 'Import 4 notes' }).click();
	await expect(page.getByText(/Imported 4 notes/).first()).toBeVisible();

	const downloadPromise = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download report' }).click();
	const download = await downloadPromise;
	const reportPath = await download.path();
	expect(reportPath).toBeTruthy();

	const report = await readFile(reportPath, 'utf8');
	expect(report).toContain('# My Notes v1 import report');
	expect(report).toContain('Status: Imported');
	expect(report).toContain('## Imported');
	expect(report).toContain('Project Alpha');
	expect(report).toContain('## Skipped');
	expect(report).toContain('Empty Note');
	expect(report).toContain('## Warnings');
	expect(report).toContain('Streaks from My Notes were not imported');
});
