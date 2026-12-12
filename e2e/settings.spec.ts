import { expect, test } from '@playwright/test';

const DAY_MS = 24 * 60 * 60 * 1000;

async function seedLastBackup(page: import('@playwright/test').Page, at: Date) {
	await page.evaluate(
		(value) =>
			new Promise<void>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('settings', 'readwrite');
					transaction.objectStore('settings').put({ key: 'lastBackupAt', value });
					transaction.oncomplete = () => resolve();
					transaction.onerror = () =>
						reject(transaction.error ?? new Error('Could not write the setting'));
				};
			}),
		at.toISOString()
	);
}

test('fresh install shows storage status, no backup and the reminder', async ({ page }) => {
	await page.goto('/settings');
	await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
	await expect(page.getByText(/persistent|best effort|does not expose/).first()).toBeVisible();
	await expect(page.getByText('No full backup yet.')).toBeVisible();
	await expect(page.getByText(/There has been no full backup/)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Open stats' })).toBeVisible();

	await page.goto('/notes');
	await expect(page.getByRole('link', { name: 'Back up your notes' })).toBeVisible();
});

test('a stale backup shows the reminder and a new backup clears it', async ({ page }) => {
	await page.goto('/notes');
	await expect(page.getByText('Getting Started').first()).toBeVisible();
	await seedLastBackup(page, new Date(Date.now() - 8 * DAY_MS));
	await page.reload();

	await expect(page.getByRole('link', { name: 'Back up your notes' })).toBeVisible();

	await page.goto('/settings');
	await expect(page.getByText(/Last exported/)).toBeVisible();
	await expect(page.getByText(/There has been no full backup/)).toBeVisible();

	await page.goto('/settings/backup');
	const downloadPromise = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download backup' }).click();
	await downloadPromise;

	await page.goto('/settings');
	await expect(page.getByText('No full backup yet.')).toHaveCount(0);
	await expect(page.getByText(/There has been no full backup/)).toHaveCount(0);

	await page.goto('/notes');
	await expect(page.getByRole('link', { name: 'Back up your notes' })).toHaveCount(0);
});

test('library stats reports aggregate counts without Note content', async ({ page }) => {
	await page.goto('/settings/stats');
	await expect(page.getByRole('heading', { name: 'Library stats' })).toBeVisible();
	await expect(page.getByText('Note sizes')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Copy JSON' })).toBeEnabled();
	await expect(page.getByText('Getting Started')).toHaveCount(0);
	await expect(page.getByText('Kitchen Sink')).toHaveCount(0);
});
