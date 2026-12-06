import { expect, test } from '@playwright/test';

test('the [[ picker links notes and backlinks appear', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.locator('#note-title').fill('Link Target');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page).toHaveURL(/\/notes\/link-target\?focus=1$/);
	await expect(page.locator('.cm-content')).toBeVisible();

	await page.goto('/notes/welcome-to-my-notes?focus=1');
	await expect(page.locator('.cm-content')).toBeVisible();
	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\n\n[[Link Target');

	await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('Link Target');
	await page.keyboard.press('Enter');
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();

	await page.goto('/notes/link-target');
	await expect(page.locator('section[aria-label="Backlinks"]')).toContainText(
		'Welcome to My Notes'
	);
});
