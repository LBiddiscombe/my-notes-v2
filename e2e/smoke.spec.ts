import { expect, test } from '@playwright/test';

test('create, edit, persist and list a Page Note', async ({ page }) => {
	await page.goto('/notes');

	await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();
	await expect(page.getByText('Welcome to My Notes').first()).toBeVisible();

	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.getByLabel('Title').fill('Smoke Test Note');
	await page.getByRole('button', { name: 'Create note' }).click();

	await expect(page).toHaveURL(/\/notes\/smoke-test-note/);

	const editor = page.locator('.cm-content');
	await editor.click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('Hello from Playwright');
	await page.waitForTimeout(900);

	await page.reload();
	await expect(page.locator('.cm-content')).toContainText('Hello from Playwright');

	await page.getByRole('button', { name: 'Bookmark note' }).click();
	await expect(page.getByRole('button', { name: 'Remove bookmark' })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('button', { name: 'Remove bookmark' })).toBeVisible();

	await page.goto('/notes');
	await expect(page.getByText('Smoke Test Note').first()).toBeVisible();
});

test('Cmd/Ctrl+N opens the New Note dialog', async ({ page }) => {
	await page.goto('/notes');
	await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible();

	await page.keyboard.press('ControlOrMeta+n');
	await expect(page.getByRole('dialog', { name: 'New Page Note' })).toBeVisible();
	await expect(page.locator('#note-title')).toBeFocused();

	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: 'New Page Note' })).toHaveCount(0);
});

test('autosave flushes on editor blur and tab hide', async ({ page }) => {
	await page.goto('/notes');
	await page.getByRole('button', { name: 'New Note' }).first().click();
	await page.getByLabel('Title').fill('Flush Test');
	await page.getByRole('button', { name: 'Create note' }).click();
	await expect(page).toHaveURL(/\/notes\/flush-test/);

	const editor = page.locator('.cm-content');
	await editor.click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('Blur flush');

	await editor.evaluate((element) => (element as HTMLElement).blur());
	await page.waitForTimeout(200);
	await page.reload();
	await expect(page.locator('.cm-content')).toContainText('Blur flush');

	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type(' · tab hide flush');
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', {
			configurable: true,
			get: () => 'hidden'
		});
		document.dispatchEvent(new Event('visibilitychange'));
	});
	await page.waitForTimeout(200);
	await page.reload();
	await expect(page.locator('.cm-content')).toContainText('tab hide flush');
});

test('a direct note URL loads the seeded note', async ({ page }) => {
	await page.goto('/notes/welcome-to-my-notes');
	await expect(page.locator('.cm-content')).toContainText('Welcome to My Notes');
	await expect(page.locator('.cm-content a[href="/notes/kitchen-sink"]')).toBeVisible();
});

test('the seeded Kitchen Sink note renders its samples', async ({ page }) => {
	await page.goto('/notes/kitchen-sink');

	const editor = page.locator('.cm-content');
	await expect(editor).toContainText('Kitchen Sink');
	await expect(editor).toContainText('An open task');

	await editor.click();
	await page.keyboard.press('ControlOrMeta+End');
	await expect(page.locator('.cm-renderBlock img').first()).toHaveAttribute('src', /^blob:/);
});
