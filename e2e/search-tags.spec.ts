import { expect, test } from '@playwright/test';

test('global search finds a body match and opens the note', async ({ page }) => {
	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	const trigger = page.locator('aside').first().getByRole('button', { name: 'Search notes' });
	await trigger.click();

	const dialog = page.getByRole('dialog', { name: 'Search notes' });
	await expect(dialog).toBeVisible();

	await dialog.getByPlaceholder('Search all notes…').fill('WYSIWYG');

	const result = dialog.locator('button', { hasText: 'Getting Started' }).first();
	await expect(result).toBeVisible();
	await expect(dialog).toContainText('WYSIWYG');

	await result.click();
	await expect(page).toHaveURL(/\/notes\/getting-started$/);
	await expect(page.locator('.cm-content')).toContainText('WYSIWYG');
});

test('the keyboard shortcut opens and closes the command palette', async ({ page }) => {
	await page.goto('/notes');
	await expect(page.getByText('Getting Started').first()).toBeVisible();

	await page.keyboard.press('ControlOrMeta+k');
	const dialog = page.getByRole('dialog', { name: 'Search notes' });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByPlaceholder('Search all notes…')).toBeFocused();

	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
});

test('the palette creates a Page Note from the query by default', async ({ page }) => {
	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.keyboard.press('ControlOrMeta+k');
	const dialog = page.getByRole('dialog', { name: 'Search notes' });
	await dialog.getByPlaceholder('Search all notes…').fill('Fresh Start');

	const create = dialog.getByRole('button', { name: /Create Page Note “Fresh Start”/ });
	await expect(create).toBeVisible();
	await expect(create).toHaveAttribute('data-active', 'true');

	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/notes\/fresh-start/);
	await expect(page.locator('.cm-content')).toContainText('Fresh Start');
	await expect(page.locator('.cm-content')).toBeFocused();
});

test('an exact Page Note title opens instead of creating', async ({ page }) => {
	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.keyboard.press('ControlOrMeta+k');

	const dialog = page.getByRole('dialog', { name: 'Search notes' });
	await dialog.getByPlaceholder('Search all notes…').fill('Getting Started');

	await expect(dialog.getByRole('button', { name: /Create Page Note/ })).toHaveCount(0);
	const existing = dialog.getByRole('button', { name: /Getting Started/ }).first();
	await expect(existing).toHaveAttribute('data-active', 'true');

	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/notes\/getting-started$/);
});

test('the Tags view counts, filters and renames tags', async ({ page }) => {
	await page.goto('/tags');

	const tagLink = page.locator('a[href="/tags/getting-started"]');
	await expect(tagLink).toBeVisible();
	await expect(tagLink).toContainText('1 note');

	await tagLink.click();
	await expect(page).toHaveURL(/\/tags\/getting-started$/);
	await expect(page.locator('h1')).toContainText('#getting-started');
	await expect(page.locator('main').getByRole('link', { name: /Getting Started/ })).toBeVisible();

	await page.goto('/notes?tags=getting-started');
	await expect(page.locator('h1')).toContainText('Tagged notes');
	await expect(page.locator('main').getByRole('link', { name: /Getting Started/ })).toBeVisible();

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
