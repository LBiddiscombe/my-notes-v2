import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, test } from '@playwright/test';

const myNotesBackup = path.resolve('e2e/fixtures/v1-my-notes-backup.json');
const workBackup = path.resolve('e2e/fixtures/v1-work-backup.json');

async function countNotes(page: import('@playwright/test').Page): Promise<number> {
	return page.evaluate(
		() =>
			new Promise<number>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('notes', 'readonly');
					const count = transaction.objectStore('notes').count();
					count.onsuccess = () => resolve(count.result);
					count.onerror = () => reject(count.error ?? new Error('Could not count notes'));
				};
			})
	);
}

async function createNote(page: import('@playwright/test').Page, title: string) {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.getByLabel('Title').fill(title);
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page.locator('.cm-content')).toBeVisible();
}

test('full backup restores notes and attachments over current data', async ({ page }) => {
	// Start with richer data, including an attachment.
	await page.goto('/settings/import');
	await page.locator('#v1-files').setInputFiles([myNotesBackup, workBackup]);
	await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible();
	await page.getByRole('button', { name: 'Import 4 notes' }).click();
	await expect(page.getByText(/Imported 4 notes/).first()).toBeVisible();

	await page.goto('/settings/backup');
	const downloadPromise = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download backup' }).click();
	const download = await downloadPromise;
	const backupPath = await download.path();
	expect(backupPath).toBeTruthy();

	await createNote(page, 'After Backup');

	page.on('dialog', (dialog) => void dialog.accept());
	const preRestorePromise = page.waitForEvent('download');
	await page.goto('/settings/backup');
	await page.locator('#restore-backup').setInputFiles(backupPath);
	await preRestorePromise;
	await expect(page.getByText(/Restored 6 notes/).first()).toBeVisible();

	await page.goto('/notes');
	await expect(page.getByText('Project Alpha').first()).toBeVisible();
	await expect(page.getByText('After Backup')).toHaveCount(0);

	await page.goto('/notes/welcome-note');
	await expect(page.locator('.cm-renderBlock img').first()).toHaveAttribute('src', /^blob:/);
});

test('markdown export writes notes and metadata', async ({ page }) => {
	await page.goto('/settings/backup');
	const downloadPromise = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Export Markdown' }).click();
	const download = await downloadPromise;
	const downloadPath = await download.path();
	expect(downloadPath).toBeTruthy();

	const files = unzipSync(new Uint8Array(await readFile(downloadPath)));
	const noteBytes = files['notes/welcome-to-my-notes.md'];
	const metadataBytes = files['mynotes-metadata.json'];
	expect(noteBytes).toBeTruthy();
	expect(metadataBytes).toBeTruthy();

	expect(strFromU8(noteBytes)).toContain('# Welcome to My Notes');
	const metadata = JSON.parse(strFromU8(metadataBytes)) as {
		notes: Array<{ kind: string; bookmarked: boolean }>;
	};
	expect(metadata.notes.some((note) => note.kind === 'page' && note.bookmarked)).toBe(true);
});

test('a malformed backup is rejected without changing the current notes', async ({ page }) => {
	await page.goto('/notes');
	await expect(page.getByText('Welcome to My Notes').first()).toBeVisible();
	const notesBefore = await countNotes(page);

	const bytes = zipSync({
		'database.json': strToU8(JSON.stringify({ version: 99, notes: [] }))
	});

	let downloaded = false;
	page.on('download', () => {
		downloaded = true;
	});
	page.on('dialog', (dialog) => void dialog.accept());

	await page.goto('/settings/backup');
	await page.locator('#restore-backup').setInputFiles({
		name: 'broken.zip',
		mimeType: 'application/zip',
		buffer: Buffer.from(bytes)
	});

	await expect(page.getByText(/This backup uses version 99/)).toBeVisible();
	expect(downloaded).toBe(false);
	expect(await countNotes(page)).toBe(notesBefore);

	await page.goto('/notes');
	await expect(page.getByText('Welcome to My Notes').first()).toBeVisible();
});
