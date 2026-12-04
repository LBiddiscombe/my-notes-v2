import path from 'node:path';
import { expect, test } from '@playwright/test';

const myNotesBackup = path.resolve('e2e/fixtures/v1-my-notes-backup.json');
const workBackup = path.resolve('e2e/fixtures/v1-work-backup.json');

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
	await expect(page.getByText(/Restored 5 notes/).first()).toBeVisible();

	await page.goto('/notes');
	await expect(page.getByText('Project Alpha').first()).toBeVisible();
	await expect(page.getByText('After Backup')).toHaveCount(0);

	await page.goto('/notes/welcome-note');
	await expect(page.locator('.cm-renderBlock img').first()).toHaveAttribute('src', /^blob:/);
});
