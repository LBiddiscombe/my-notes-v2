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

test('mermaid blocks render in read-only journal previews', async ({ page }) => {
	const today = todayISO();
	const yesterday = shiftDate(today, -1);

	await page.goto('/journal');
	await expect(page.locator('.cm-content')).toHaveCount(1);

	await page.locator(`#journal-day-${yesterday} header button`).first().click();
	await page.locator(`#journal-day-${yesterday} .cm-content`).click();
	await page.keyboard.type('```mermaid\ngraph LR\nA --> B\n```');
	await page.waitForTimeout(900);

	await page.locator(`#journal-day-${today} header button`).first().click();
	await expect(page.locator(`#journal-day-${yesterday} .mermaid-preview svg`)).toBeVisible({
		timeout: 10_000
	});
});
