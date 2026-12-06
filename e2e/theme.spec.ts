import { expect, test } from '@playwright/test';

async function readThemeSetting(
	page: import('@playwright/test').Page
): Promise<string | undefined> {
	return page.evaluate(
		() =>
			new Promise<string | undefined>((resolve, reject) => {
				const request = indexedDB.open('my-notes-v2');
				request.onerror = () =>
					reject(request.error ?? new Error('Could not open the notes database'));
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('settings', 'readonly');
					const setting = transaction.objectStore('settings').get('theme');
					setting.onsuccess = () =>
						resolve((setting.result as { value?: string } | undefined)?.value);
					setting.onerror = () =>
						reject(setting.error ?? new Error('Could not read the theme setting'));
				};
			})
	);
}

test('theme choice applies, persists and system follows the device', async ({ page }) => {
	await page.goto('/settings');
	const root = page.locator('html');

	await expect(page.getByRole('group', { name: 'Theme' })).toBeVisible();

	const background = () =>
		page.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);
	const initialBackground = await background();

	await page.getByRole('button', { name: 'Dark' }).click();
	await expect(root).toHaveAttribute('data-theme', 'dark');
	await expect.poll(background).not.toBe(initialBackground);
	const darkBackground = await background();
	await expect(page.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
	await expect.poll(() => readThemeSetting(page)).toBe('dark');

	await page.reload();
	await expect(root).toHaveAttribute('data-theme', 'dark');
	await expect(page.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');

	await page.getByRole('button', { name: 'Light' }).click();
	await expect(root).toHaveAttribute('data-theme', 'light');
	await expect.poll(background).not.toBe(darkBackground);
	const lightBackground = await background();

	await page.emulateMedia({ colorScheme: 'dark' });
	await page.getByRole('button', { name: 'System' }).click();
	await expect(root).toHaveAttribute('data-theme', 'dark');
	await expect.poll(background).toBe(darkBackground);

	await page.emulateMedia({ colorScheme: 'light' });
	await expect(root).toHaveAttribute('data-theme', 'light');
	await expect.poll(background).toBe(lightBackground);
	await expect.poll(() => readThemeSetting(page)).toBe('system');

	await page.reload();
	await expect(root).toHaveAttribute('data-theme', 'light');
	await expect(page.getByRole('button', { name: 'System' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
});
