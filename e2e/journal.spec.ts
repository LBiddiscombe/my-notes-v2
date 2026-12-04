import { expect, test } from '@playwright/test';

function todayISO() {
	const date = new Date();
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function shiftDate(iso: string, days: number) {
	const [year, month, day] = iso.split('-').map(Number);
	const date = new Date(year, month - 1, day);
	date.setDate(date.getDate() + days);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

test('a Journal Entry persists by date and clears when empty', async ({ page }) => {
	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toBeVisible();

	await page.locator('.cm-content').click();
	await page.keyboard.type('Journal entry from Playwright');
	await page.waitForTimeout(900);

	const today = todayISO();
	await page.goto(`/journal/${today}`);
	await expect(page.locator('.cm-content')).toContainText('Journal entry from Playwright');

	await page.reload();
	await expect(page.locator('.cm-content')).toContainText('Journal entry from Playwright');

	await page.locator('.cm-content').click();
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.press('Backspace');
	await page.waitForTimeout(900);

	await page.reload();
	await expect(page.locator('.cm-placeholder')).toContainText('Write about this day…');
});

test('the windowed journal has one live editor and read-only neighbours', async ({ page }) => {
	const today = todayISO();
	const yesterday = shiftDate(today, -1);

	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.locator(`#journal-day-${yesterday} header button`).first().click();
	await expect(page.locator(`#journal-day-${yesterday} .cm-content`)).toHaveCount(1);
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.locator(`#journal-day-${yesterday} .cm-content`).click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('Yesterday windowed entry');
	await page.waitForTimeout(900);

	await page.goto('/journal');
	await expect(page.locator(`#journal-day-${today} .cm-content`)).toHaveCount(1);
	await expect(page.locator(`#journal-day-${yesterday} .cm-content`)).toHaveCount(0);
	await expect(page.locator(`#journal-day-${yesterday} .prose`)).toContainText(
		'Yesterday windowed entry'
	);
});
