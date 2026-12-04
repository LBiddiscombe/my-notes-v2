import { expect, test } from '@playwright/test';

test('global search finds a body match and opens the note', async ({ page }) => {
	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	const search = page.locator('aside input[type="search"]').first();
	await search.fill('WYSIWYG');

	const result = page.locator('aside a', { hasText: 'Welcome to My Notes' }).first();
	await expect(result).toBeVisible();
	await expect(page.locator('aside')).toContainText('WYSIWYG decorations');

	await result.click();
	await expect(page).toHaveURL(/\/notes\/welcome-to-my-notes$/);
	await expect(page.locator('.cm-content')).toContainText('WYSIWYG decorations');
});

test('the Tags view counts, filters and renames tags', async ({ page }) => {
	await page.goto('/tags');

	const tagLink = page.locator('a[href="/tags/getting-started"]');
	await expect(tagLink).toBeVisible();
	await expect(tagLink).toContainText('1 note');

	await tagLink.click();
	await expect(page).toHaveURL(/\/tags\/getting-started$/);
	await expect(page.locator('h1')).toContainText('#getting-started');
	await expect(
		page.locator('main').getByRole('link', { name: /Welcome to My Notes/ })
	).toBeVisible();

	await page.goto('/notes?tags=getting-started');
	await expect(page.locator('h1')).toContainText('Tagged notes');
	await expect(
		page.locator('main').getByRole('link', { name: /Welcome to My Notes/ })
	).toBeVisible();

	await page.goto('/tags');
	await page.locator('button[aria-label="Rename #getting-started"]').click();
	await page.getByLabel('New tag name').fill('welcome');
	await page.getByRole('button', { name: 'Rename', exact: true }).click();

	await expect(page.locator('a[href="/tags/welcome"]')).toBeVisible();
	await expect(page.locator('a[href="/tags/getting-started"]')).toHaveCount(0);

	await page.locator('button[aria-label="Delete #welcome"]').click();
	await page.getByRole('button', { name: 'Delete tag', exact: true }).click();

	await expect(page.locator('a[href="/tags/welcome"]')).toHaveCount(0);
	await expect(page.getByText('No tags yet')).toBeVisible();
});
