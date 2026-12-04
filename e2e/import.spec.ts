import path from 'node:path';
import { expect, test } from '@playwright/test';

const myNotesBackup = path.resolve('e2e/fixtures/v1-my-notes-backup.json');
const workBackup = path.resolve('e2e/fixtures/v1-work-backup.json');

async function selectBackups(page: import('@playwright/test').Page) {
	await page.locator('#v1-files').setInputFiles([myNotesBackup, workBackup]);
	await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible();
}

test('imports v1 notes, journals, tags, images and supports undo', async ({ page }) => {
	await page.goto('/settings/import');
	await selectBackups(page);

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
