import { expect, test, type Page } from '@playwright/test';

async function modifierKey(page: Page) {
	return page.evaluate(() => (/mac/i.test(navigator.platform) ? 'Meta' : 'Control'));
}

test('sidebar icon opens the pinned shortcut panel and restores focus on close', async ({
	page
}) => {
	await page.goto('/notes');

	const trigger = page.getByRole('button', { name: 'Keyboard shortcuts' }).first();
	await trigger.click();

	const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByText('App & writing')).toBeVisible();
	await expect(dialog.getByText('Selection & multiple cursors')).toBeVisible();
	await expect(dialog.getByText('Lines & history')).toBeVisible();
	await expect(dialog.getByText('Bold', { exact: true })).toBeVisible();
	await expect(dialog.getByText('Italic', { exact: true })).toBeVisible();

	const close = dialog.getByRole('button', { name: 'Close shortcuts' });
	await expect(close).toBeFocused();

	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await expect(trigger).toBeFocused();
});

test('Settings opens the shortcut panel', async ({ page }) => {
	await page.goto('/settings');

	await page.getByRole('button', { name: 'View shortcuts' }).click();
	const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByText('Link or create a Note')).toBeVisible();

	await dialog.getByRole('button', { name: 'Close shortcuts' }).click();
	await expect(dialog).toHaveCount(0);
});

test('holding the modifier key peeks at shortcuts and releasing hides them', async ({ page }) => {
	await page.goto('/notes');
	await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();
	const modifier = await modifierKey(page);
	const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });

	await page.keyboard.down(modifier);
	await page.waitForTimeout(300);
	await expect(dialog).toHaveCount(0);

	await page.waitForTimeout(500);
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Close shortcuts' })).toHaveCount(0);

	await page.keyboard.up(modifier);
	await expect(dialog).toHaveCount(0);
});

test('peek cancels on another key and stays hidden after a short hold', async ({ page }) => {
	await page.goto('/notes');
	await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();
	const modifier = await modifierKey(page);
	const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });

	await page.keyboard.down(modifier);
	await page.waitForTimeout(200);
	await page.keyboard.press('ArrowDown');
	await page.waitForTimeout(700);
	await expect(dialog).toHaveCount(0);
	await page.keyboard.up(modifier);

	await page.keyboard.down(modifier);
	await page.waitForTimeout(700);
	await expect(dialog).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await page.keyboard.up(modifier);
});
