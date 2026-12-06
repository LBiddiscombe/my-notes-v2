import { expect, test } from '@playwright/test';

test('dialogs trap Tab and restore focus to the opener', async ({ page }) => {
	await page.goto('/notes');

	const newNote = page.getByRole('button', { name: 'New Note' }).first();
	await newNote.click();

	const dialog = page.getByRole('dialog', { name: 'New Page Note' });
	await expect(dialog).toBeVisible();
	await expect(page.locator('#note-title')).toBeFocused();

	await page.keyboard.press('Shift+Tab');
	await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();

	await page.keyboard.press('Shift+Tab');
	await expect(dialog.getByRole('button', { name: 'Create note' })).toBeFocused();

	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await expect(newNote).toBeFocused();
});
