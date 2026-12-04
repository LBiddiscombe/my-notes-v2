import { expect, test } from '@playwright/test';

test('bookmarks view lists starred notes and can remove them', async ({ page }) => {
	await page.goto('/bookmarks');

	await expect(page.locator('h1')).toContainText('Bookmarks');
	const noteLink = page.locator('main a[href="/notes/welcome-to-my-notes"]').first();
	await expect(noteLink).toBeVisible();

	await page.getByRole('button', { name: /Remove bookmark from Welcome to My Notes/ }).click();

	await expect(page.getByText('No bookmarks yet')).toBeVisible();
	await expect(noteLink).toHaveCount(0);
});
