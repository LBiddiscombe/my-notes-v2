import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 320, height: 568 } });

async function expectNoHorizontalOverflow(page: Page) {
	const widths = await page.evaluate(() => ({
		document: document.documentElement.scrollWidth,
		body: document.body.scrollWidth,
		viewport: window.innerWidth
	}));

	expect(widths.document).toBeLessThanOrEqual(widths.viewport);
	expect(widths.body).toBeLessThanOrEqual(widths.viewport);
}

function expectInsideViewport(
	box: { x: number; y: number; width: number; height: number } | null,
	width: number,
	height: number
) {
	expect(box).not.toBeNull();
	if (!box) return;

	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.y).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(width);
	expect(box.y + box.height).toBeLessThanOrEqual(height);
}

async function seedTrashedNote(page: Page) {
	await page.evaluate(
		() =>
			new Promise<void>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('notes', 'readwrite');
					transaction.objectStore('notes').add({
						kind: 'page',
						slug: 'mobile-trash-note',
						markdown: '# Mobile Trash Note',
						createdAt: new Date(),
						updatedAt: new Date(),
						deletedAt: new Date()
					});
					transaction.oncomplete = () => {
						database.close();
						resolve();
					};
					transaction.onerror = () => {
						database.close();
						reject(transaction.error ?? new Error('Could not seed a trashed note'));
					};
				};
			})
	);
}

test('main pages fit a narrow mobile viewport', async ({ page }) => {
	await page.goto('/notes');
	await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();
	await expectNoHorizontalOverflow(page);
	await seedTrashedNote(page);

	await page.goto('/notes/welcome-to-my-notes');
	await expect(page.locator('.cm-content')).toBeVisible();
	await expectNoHorizontalOverflow(page);

	await page.goto('/journal');
	await expect(page.locator('.journal-day').first()).toBeVisible();
	await expectNoHorizontalOverflow(page);

	await page.goto('/tasks');
	await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible();
	await expectNoHorizontalOverflow(page);

	await page.goto('/trash');
	await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible();
	await expect(page.getByText('Mobile Trash Note')).toBeVisible();
	await expectNoHorizontalOverflow(page);

	await page.goto('/settings');
	await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
	await expectNoHorizontalOverflow(page);

	await page.goto('/settings/import');
	await expect(page.getByRole('heading', { name: 'Import My Notes v1' })).toBeVisible();
	await expectNoHorizontalOverflow(page);

	await page.goto('/settings/backup');
	await expect(page.getByRole('heading', { name: 'Backup & restore' })).toBeVisible();
	await expectNoHorizontalOverflow(page);
});

test('the mobile drawer and dialogs fit and close correctly', async ({ page }) => {
	await page.goto('/notes');
	await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();

	await page.getByRole('button', { name: 'Open navigation' }).click();
	const navigation = page.getByRole('complementary', { name: 'Navigation' });
	await expect(navigation).toBeVisible();
	await expect(navigation.getByRole('button', { name: 'Close menu' })).toBeVisible();
	await expectNoHorizontalOverflow(page);

	await page.keyboard.press('Escape');
	await expect(navigation).toHaveCount(0);

	await page.getByRole('button', { name: 'Open navigation' }).click();
	await expect(navigation).toBeVisible();

	// Creating a note from the drawer closes the drawer as the dialog closes.
	await navigation.getByRole('button', { name: 'New Note' }).click();
	const drawerDialog = page.getByRole('dialog');
	await expect(drawerDialog).toBeVisible();
	await drawerDialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(drawerDialog).toHaveCount(0);
	await expect(navigation).toHaveCount(0);

	await page.getByRole('button', { name: 'New Note' }).first().click();
	const newNoteDialog = page.getByRole('dialog');
	await expect(newNoteDialog).toBeVisible();
	expectInsideViewport(await newNoteDialog.boundingBox(), 320, 568);
	await page.keyboard.press('Escape');
	await expect(newNoteDialog).toHaveCount(0);

	// A short viewport simulates an open phone keyboard: the dialog stays inside and scrolls.
	await page.setViewportSize({ width: 320, height: 400 });
	await page.goto('/tasks');
	await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible();
	await page.getByRole('button', { name: 'Add task' }).click();
	const addTaskDialog = page.getByRole('dialog');
	await expect(addTaskDialog).toBeVisible();
	expectInsideViewport(await addTaskDialog.boundingBox(), 320, 400);
	await page.keyboard.press('Escape');

	await page.goto('/tasks');
	await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible();
	const editDates = page.getByRole('button', { name: /Edit dates/ }).first();
	if ((await editDates.count()) > 0) {
		await editDates.click();
		await expectNoHorizontalOverflow(page);
	}
});
