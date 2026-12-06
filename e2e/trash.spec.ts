import { expect, test } from '@playwright/test';

async function createNote(page: import('@playwright/test').Page, title: string, body: string) {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.getByLabel('Title').fill(title);
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page.locator('.cm-content')).toBeVisible();

	if (body) {
		await page.locator('.cm-content').click();
		await page.keyboard.press('ControlOrMeta+End');
		await page.keyboard.type(body);
		await page.waitForTimeout(900);
	}
}

async function attachmentCount(page: import('@playwright/test').Page): Promise<number> {
	return page.evaluate(
		() =>
			new Promise<number>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('attachments', 'readonly');
					const count = transaction.objectStore('attachments').count();
					count.onsuccess = () => resolve(count.result);
					count.onerror = () => reject(count.error ?? new Error('Could not count attachments'));
				};
			})
	);
}

test('a deleted Note waits in Trash and can be restored', async ({ page }) => {
	await createNote(page, 'Trash Test Note', 'Recover me');
	await expect(page).toHaveURL(/\/notes\/trash-test-note/);

	await page.getByRole('button', { name: 'Move note to Trash' }).click();
	await expect(page).toHaveURL(/\/notes$/);

	await page.goto('/trash');
	await expect(page.getByText('Trash Test Note').first()).toBeVisible();

	await page.getByRole('button', { name: 'Restore Trash Test Note' }).click();
	await expect(page.getByText('Trash is empty')).toBeVisible();

	await page.goto('/notes/trash-test-note');
	await expect(page.locator('.cm-content')).toContainText('Recover me');
});

test('a Note can be permanently deleted from Trash', async ({ page }) => {
	await createNote(page, 'Permanent Delete Test', 'Gone for good');
	await expect(page).toHaveURL(/\/notes\/permanent-delete-test/);

	await page.getByRole('button', { name: 'Move note to Trash' }).click();
	await expect(page).toHaveURL(/\/notes$/);

	await page.goto('/trash');
	await page.getByRole('button', { name: 'Delete Permanent Delete Test forever' }).click();

	const dialog = page.getByRole('dialog');
	await expect(dialog).toContainText('Permanent Delete Test');
	await dialog.getByRole('button', { name: 'Delete forever' }).click();

	await expect(page.getByText('Trash is empty')).toBeVisible();

	await page.goto('/notes/permanent-delete-test');
	await expect(page.getByRole('heading', { name: 'Note not found' })).toBeVisible();
});

test('permanently deleting a Note cleans up its unreferenced Attachments', async ({ page }) => {
	await page.goto('/notes');
	await expect(page.getByText('Welcome to My Notes').first()).toBeVisible();
	const baseline = await attachmentCount(page);

	await createNote(page, 'Attachment GC Test', '');
	await page
		.locator('input[type="file"]')
		.first()
		.setInputFiles({
			name: 'gc-file.txt',
			mimeType: 'text/plain',
			buffer: Buffer.from('attachment garbage collection test')
		});
	await expect.poll(() => attachmentCount(page)).toBe(baseline + 1);
	await expect(page.locator('.cm-content')).toContainText('gc-file.txt');
	await page.waitForTimeout(700);

	await page.getByRole('button', { name: 'Move note to Trash' }).click();
	await expect(page).toHaveURL(/\/notes$/);

	await page.goto('/trash');
	await page.getByRole('button', { name: 'Delete Attachment GC Test forever' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete forever' }).click();
	await expect(page.getByText('Trash is empty')).toBeVisible();

	await expect.poll(() => attachmentCount(page)).toBe(baseline);
});

test('a Journal entry can be deleted and restored from Trash', async ({ page }) => {
	const date = new Date();
	const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

	await page.goto(`/journal/${iso}`);
	const editor = page.locator('.cm-content');
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.insertText('A journal thought worth keeping');
	await page.waitForTimeout(900);

	await page.getByRole('button', { name: 'Move journal entry to Trash' }).click();
	await expect(page.locator('.cm-content')).not.toContainText('A journal thought worth keeping');

	await page.goto('/trash');
	await page
		.getByRole('button', { name: /^Restore / })
		.first()
		.click();
	await expect(page.getByText('Trash is empty')).toBeVisible();

	await page.goto(`/journal/${iso}`);
	await expect(page.locator('.cm-content')).toContainText('A journal thought worth keeping');
});
